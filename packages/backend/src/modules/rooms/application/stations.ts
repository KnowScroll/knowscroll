import { ReadRoomStationsSchema, RoomStationsSchema } from '@knowscroll/contracts';
import type { z } from 'zod';
import type { PersonalAuthority } from '../../identity/public.js';
import { placementsOf } from '../domain/stations.js';
import { skyOf } from '../domain/sky.js';
import { ok, refuse, roomEnvelope, type Result, type RoomPorts, type SkyFigures } from './ports.js';
import { roomSummary } from './view.js';

/**
 * The room stations of the caller's own map (U01, U02): the rooms of topics their Geography has
 * established, each placed beside that system or planet. It reads the caller's own map through
 * Geography's public port and the room rows without locking any room. Only a room the caller is a member of has a station, so
 * nobody is told a room is there. It shows no member, count or activity, but carries the room's sky
 * (stars lit, finished constellations, the name), which names no person (D-176). A person with no map, or without the Universe
 * (D-522), has no stations, and no placement is stored: it is read afresh from the map each time, so it never drifts from it.
 */
export function makeStationReads(p: RoomPorts) {
  return {
    async stations(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomStationsSchema>>> {
      const parsed = ReadRoomStationsSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const result = await p.withScope(authority, async (scope) => {
        if (scope.authority.actor.kind !== 'account') return refuse('unavailable');
        const gate = await p.fenceOwn(scope);
        if (gate.kind !== 'active') return refuse('unavailable');
        const map = (await p.hasFeature(scope, 'universe')) ? await p.readGeography(scope) : undefined;
        const placements = map?.kind === 'read' ? placementsOf(map.input.objects) : [];
        const rooms =
          placements.length === 0
            ? []
            : await p.rooms.forTopics(
                scope,
                gate.owner.accountId,
                placements.map((place) => place.topic),
              );
        // Every station is a member's: the sky and a Reel watched together are for those who joined the room (D-174, D-268). The
        // station says only that a Reel is on, never who or how many.
        const roomIds = rooms.map((room) => room.roomId);
        const skies = await p.sky.figures(scope, roomIds);
        const watching = (await p.hasFeature(scope, 'reels'))
          ? await p.watches.liveRooms(scope, roomIds, p.now())
          : new Set<string>();
        const catalogue = await p.catalogue.current();
        const stations = rooms.flatMap((room) => {
          const place = placements.find(
            (candidate) => candidate.topic.kind === room.topic?.kind && candidate.topic.id === room.topic?.id,
          );
          if (place === undefined) return [];
          return [
            {
              room: roomSummary(room, catalogue),
              placement: {
                systemId: place.systemId,
                ...(place.planetId === undefined ? {} : { planetId: place.planetId }),
              },
              ...skyFor(skies.get(room.roomId)),
              ...(watching.has(room.roomId) ? { live: 'reel' as const } : {}),
            },
          ];
        });
        return ok(
          RoomStationsSchema.parse({ ...roomEnvelope(scope), readId: parsed.data.readId, status: 'ready', stations }),
        );
      });
      return result.kind === 'entered' ? result.value : refuse('unavailable');
    },
  };
}

const skyFor = (figures: SkyFigures | undefined) => (figures === undefined ? {} : { sky: skyOf(figures) });
