import type { Selectable } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { InviteRow } from '../application/ports.js';

/** An invitation row as the use cases read it; the row type stays inside this module's adapters. */
export function inviteOf(row: Selectable<Database['matchmaker.invites']>): InviteRow {
  return {
    inviteId: row.invite_id,
    roomId: row.room_id,
    accountId: row.account_id,
    universeId: row.universe_id,
    sentAt: new Date(row.sent_at),
    expiresAt: new Date(row.expires_at),
    answer: row.answer === 'yes' || row.answer === 'no' ? row.answer : undefined,
    answeredAt: row.answered_at === null ? undefined : new Date(row.answered_at),
    joinedAt: row.joined_at === null ? undefined : new Date(row.joined_at),
    topic:
      row.topic_kind === null || row.topic_id === null
        ? undefined
        : { kind: row.topic_kind === 'planet' ? 'planet' : 'system', id: row.topic_id },
  };
}
