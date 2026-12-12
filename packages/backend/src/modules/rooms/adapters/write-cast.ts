import type { Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { withTransaction } from '../../../infrastructure/postgres/personal-scope.js';
import { planOperatorCast } from '../application/residents/operator-cast.js';
import type { CastMember, CastRefusal } from '../domain/residents/cast.js';

export type WriteCastOutcome =
  | { readonly kind: 'written'; readonly cast: readonly CastMember[] }
  | { readonly kind: 'unknown_room' }
  /** Only an engine room has a written cast: a library room keeps Nova and Halley, a private room has no residents. */
  | { readonly kind: 'wrong_kind' }
  /** The room's residents have already spoken: their IDs are on messages and turns, so the cast is not written again. */
  | { readonly kind: 'has_history' }
  | { readonly kind: 'refused'; readonly refusal: CastRefusal; readonly index?: number };

/**
 * Writes the cast of an engine room from the operator's fixed faces, through the same check a written cast goes through. It is the
 * operator's way to try the engine before the room writer exists (PR 7); the command is allowed in the operator worlds only (dev, stage,
 * ci, local), as the configuration the command reads says. The room's row is locked, so two writes cannot interleave. A room that
 * already has a cast may be written again only while no resident has spoken in it, so a resident ID on a message never changes
 * its meaning.
 */
export async function writeRoomCast(
  db: Kysely<Database>,
  input: { readonly roomId: string; readonly roles: readonly string[]; readonly now: Date },
): Promise<WriteCastOutcome> {
  return withTransaction(db, 'rooms.write-cast', async (trx): Promise<WriteCastOutcome> => {
    const room = await trx
      .selectFrom('rooms.rooms')
      .select('kind')
      .where('room_id', '=', input.roomId)
      .where('status', '<>', 'deleted')
      .forUpdate()
      .executeTakeFirst();
    if (room === undefined) return { kind: 'unknown_room' };
    if (room.kind !== 'engine') return { kind: 'wrong_kind' };
    const handles = await trx
      .selectFrom('rooms.members as member')
      .innerJoin('social.profiles as profile', 'profile.account_id', 'member.account_id')
      .select('profile.handle')
      .where('member.room_id', '=', input.roomId)
      .where('member.ended_at', 'is', null)
      .execute();
    const planned = planOperatorCast(
      input.roles,
      handles.map((row) => row.handle),
    );
    if (!planned.ok)
      return {
        kind: 'refused',
        refusal: planned.refusal,
        ...(planned.index === undefined ? {} : { index: planned.index }),
      };
    const spoke =
      (await trx
        .selectFrom('rooms.ai_turns')
        .select('turn_id')
        .where('room_id', '=', input.roomId)
        .limit(1)
        .executeTakeFirst()) !== undefined;
    if (spoke) return { kind: 'has_history' };
    await trx.deleteFrom('rooms.room_cast').where('room_id', '=', input.roomId).execute();
    await trx
      .insertInto('rooms.room_cast')
      .values(
        planned.cast.map((member, index) => ({
          room_id: input.roomId,
          resident_id: member.residentId,
          role: member.role,
          name: member.name,
          voice: member.voice,
          interests: [...member.interests],
          colour: member.colour,
          position: index + 1,
          written_by: 'operator',
          written_at: input.now,
        })),
      )
      .execute();
    return { kind: 'written', cast: planned.cast };
  });
}
