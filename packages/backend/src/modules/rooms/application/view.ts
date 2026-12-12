import {
  AI_INHABITANT_BLURBS,
  AI_INHABITANT_LABELS,
  type RoomIdentity,
  type RoomInhabitant,
  type RoomLimits,
  type RoomSummary,
  type RoomYou,
} from '@knowscroll/contracts';
import type { CatalogueSnapshot } from '../../content/public.js';
import type { CastMember } from '../domain/cast.js';
import { PERSON_ASKS_PER_HOUR, ROOM_ASKS_PER_DAY } from '../domain/contribution.js';
import { FEED_RULES } from '../domain/feed.js';
import { RULES } from '../domain/kinds.js';
import { POST_RULES } from '../domain/posts.js';
import { UNPROMPTED_CAPS } from '../domain/router.js';
import { kitToShow } from './kit.js';
import type { MemberRow, RoomRow } from './ports.js';

/**
 * The face a room shows (D-170): its approved kit if it still validates, else the default its ID gives it. A stored
 * value never reaches a client unchecked.
 */
export function identityOf(room: RoomRow): RoomIdentity {
  return { kit: kitToShow(room.face.kit, room.roomId) };
}

/** A room as lists and previews name it. No member, activity or online count. */
export function roomSummary(room: RoomRow, catalogue: CatalogueSnapshot): RoomSummary {
  return {
    roomId: room.roomId,
    name: room.name,
    kind: room.kind,
    description: room.description,
    ...(room.topic === null
      ? {}
      : { topic: { kind: room.topic.kind, id: room.topic.id, label: catalogue.label(room.topic.id) } }),
    joinRule: RULES[room.kind].join === 'open' ? 'open' : 'invite_only',
    status: room.status,
    identity: identityOf(room),
  };
}

/** The labelled AI inhabitants a room has, with the names they go by. The label comes from the role, never from a message. */
export function inhabitantsOf(cast: readonly CastMember[]): RoomInhabitant[] {
  return cast.map(({ inhabitant, name }) => ({
    inhabitant,
    name,
    label: AI_INHABITANT_LABELS[inhabitant],
    blurb: AI_INHABITANT_BLURBS[inhabitant],
  }));
}

/** The caller's own settings in a room as the contract names them. */
export const youOf = (member: MemberRow, room: RoomRow): RoomYou => ({
  aiLevel: member.aiLevel,
  keepOut: member.keepOut,
  notify: member.notify,
  ...(member.noticeSeenAt === null ? {} : { noticeSeenAt: member.noticeSeenAt.toISOString() }),
  ...(room.makerAccountId === member.accountId ? { isMaker: true as const } : {}),
});

/**
 * What the room's AI may do, from the same constants the bounds and the router use, so the room menu can never say
 * one thing while the rules do another (D-068, D-167).
 */
export function limitsOf(): RoomLimits {
  return {
    asked: { perPersonPerHour: PERSON_ASKS_PER_HOUR, perRoomPerDay: ROOM_ASKS_PER_DAY },
    unprompted: {
      humanMessagesPerTurn: UNPROMPTED_CAPS.humanMessagesPerTurn,
      perHour: UNPROMPTED_CAPS.roomPerHour,
      perDay: UNPROMPTED_CAPS.roomPerDay,
      explainerPerHour: UNPROMPTED_CAPS.residentPerHour.explainer,
      skepticPerHour: UNPROMPTED_CAPS.residentPerHour.skeptic,
    },
    feed: {
      postsPerDay: FEED_RULES.postsPerDay,
      restHours: FEED_RULES.residentRestMs / 3_600_000,
      memberPostsPerDay: POST_RULES.perDay,
    },
  };
}
