import { sql } from 'kysely';
import { sharedTransactionOf, transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { LinkRow } from '../application/link-ports.js';
import type { LinkStore } from '../application/ports.js';
import { endedLinkCutoff } from '../domain/room-links.js';

interface LinkColumns {
  link_id: string;
  room_id: string;
  created_by_account_id: string;
  created_at: Date | string;
  expires_at: Date | string;
  revoked_at: Date | string | null;
}

const LINK_COLUMNS = ['link_id', 'room_id', 'created_by_account_id', 'created_at', 'expires_at', 'revoked_at'] as const;

const linkOf = (row: LinkColumns): LinkRow => ({
  linkId: row.link_id,
  roomId: row.room_id,
  createdByAccountId: row.created_by_account_id,
  createdAt: new Date(row.created_at),
  expiresAt: new Date(row.expires_at),
  revokedAt: row.revoked_at === null ? null : new Date(row.revoked_at),
});

/** The column holds the hash as bytes; the use cases name it in hex. */
const bytesOf = (hexHash: string): Buffer => Buffer.from(hexHash, 'hex');

/**
 * Postgres invite links (migration 0144). The use cases decide who may make, read or take back a link; this only runs queries. A link
 * is revoked, never updated in any other way, and a member has at most one in a room that has not been (a partial unique index).
 */
export const linkStore: LinkStore = {
  async byHash(scope, tokenHash) {
    const row = await transactionOf(scope)
      .selectFrom('rooms.invite_links')
      .select(LINK_COLUMNS)
      .where('token_hash', '=', bytesOf(tokenHash))
      .executeTakeFirst();
    return row === undefined ? undefined : linkOf(row);
  },

  async byHashIn(lock, tokenHash) {
    const row = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.invite_links')
      .select(LINK_COLUMNS)
      .where('room_id', '=', lock.roomId)
      .where('token_hash', '=', bytesOf(tokenHash))
      .executeTakeFirst();
    return row === undefined ? undefined : linkOf(row);
  },

  async active(lock) {
    const rows = await sharedTransactionOf(lock.shared)
      .selectFrom('rooms.invite_links')
      .select(LINK_COLUMNS)
      .where('room_id', '=', lock.roomId)
      .where('revoked_at', 'is', null)
      .orderBy('created_at')
      .execute();
    return rows.map(linkOf);
  },

  async replace(lock, link) {
    const trx = sharedTransactionOf(lock.shared);
    // `greatest` keeps the check `revoked_at >= created_at` true if a process's clock is a little behind the one that made the link.
    await sql`update rooms.invite_links set revoked_at = greatest(created_at, ${link.now})
      where room_id = ${lock.roomId}::uuid and created_by_account_id = ${link.createdByAccountId}::uuid and revoked_at is null`.execute(
      trx,
    );
    // An ended link is kept long enough to tell its holder that it ended (30 days from the moment it did).
    await sql`delete from rooms.invite_links
      where room_id = ${lock.roomId}::uuid and least(revoked_at, expires_at) < ${endedLinkCutoff(link.now)}`.execute(
      trx,
    );
    await trx
      .insertInto('rooms.invite_links')
      .values({
        link_id: link.linkId,
        room_id: lock.roomId,
        token_hash: bytesOf(link.tokenHash),
        created_by_account_id: link.createdByAccountId,
        created_at: link.now,
        expires_at: link.expiresAt,
      })
      .execute();
  },

  async revokeAll(lock, now) {
    const result = await sql`update rooms.invite_links set revoked_at = greatest(created_at, ${now})
      where room_id = ${lock.roomId}::uuid and revoked_at is null`.execute(sharedTransactionOf(lock.shared));
    return Number(result.numAffectedRows ?? 0) > 0;
  },

  async revokeMadeBy(lock, accountId, now) {
    const result = await sql`update rooms.invite_links set revoked_at = greatest(created_at, ${now})
      where room_id = ${lock.roomId}::uuid and created_by_account_id = ${accountId}::uuid and revoked_at is null`.execute(
      sharedTransactionOf(lock.shared),
    );
    return Number(result.numAffectedRows ?? 0) > 0;
  },
};
