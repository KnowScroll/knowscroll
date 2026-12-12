import { sql } from 'kysely';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { MomentClaim, MomentRecord } from '../domain/galaxy-moment.js';
import type { GalaxyMomentStore } from '../application/ports.js';

interface Row {
  system_id: string;
  claim_id: string;
  device_token: string;
  claimed_at: Date;
  claim_expires_at: Date;
  disposition: 'shown' | 'skipped' | null;
  finished_at: Date | null;
}
const columns = sql`system_id, claim_id, device_token, claimed_at, claim_expires_at, disposition, finished_at`;
function record(row: Row): MomentRecord {
  return {
    systemId: row.system_id,
    claim: {
      claimId: row.claim_id,
      deviceToken: row.device_token,
      claimedAt: row.claimed_at.toISOString(),
      expiresAt: row.claim_expires_at.toISOString(),
    },
    ...(row.disposition
      ? { finished: { disposition: row.disposition, recordedAt: row.finished_at!.toISOString() } }
      : {}),
  };
}

/** `scenes.galaxy_moments` (migration 0138, D-493). Every statement is under the caller's locked personal scope and its epoch. */
export const galaxyMomentStore: GalaxyMomentStore = {
  async list(scope) {
    const rows = await sql<Row>`select ${columns} from scenes.galaxy_moments
      where universe_id = ${scope.authority.universeId}::uuid and privacy_epoch = ${scope.authority.privacyEpoch}
      order by claimed_at, system_id`.execute(transactionOf(scope));
    return rows.rows.map(record);
  },
  async find(scope, systemId) {
    const rows = await sql<Row>`select ${columns} from scenes.galaxy_moments
      where universe_id = ${scope.authority.universeId}::uuid and privacy_epoch = ${scope.authority.privacyEpoch}
        and system_id = ${systemId}::uuid`.execute(transactionOf(scope));
    return rows.rows[0] ? record(rows.rows[0]) : undefined;
  },
  async insert(scope, systemId, claim: MomentClaim) {
    await sql`insert into scenes.galaxy_moments (universe_id, privacy_epoch, system_id, claim_id, device_token, claimed_at, claim_expires_at)
      values (${scope.authority.universeId}::uuid, ${scope.authority.privacyEpoch}, ${systemId}::uuid, ${claim.claimId}::uuid,
        ${claim.deviceToken}::uuid, ${claim.claimedAt}::timestamptz, ${claim.expiresAt}::timestamptz)`.execute(
      transactionOf(scope),
    );
  },
  async takeOver(scope, systemId, previousClaimId, claim) {
    const result = await sql`update scenes.galaxy_moments
      set claim_id = ${claim.claimId}::uuid, device_token = ${claim.deviceToken}::uuid,
        claimed_at = ${claim.claimedAt}::timestamptz, claim_expires_at = ${claim.expiresAt}::timestamptz
      where universe_id = ${scope.authority.universeId}::uuid and privacy_epoch = ${scope.authority.privacyEpoch}
        and system_id = ${systemId}::uuid and claim_id = ${previousClaimId}::uuid and disposition is null`.execute(
      transactionOf(scope),
    );
    return result.numAffectedRows === 1n;
  },
  async finish(scope, systemId, claimId, disposition, recordedAt) {
    const result =
      await sql`update scenes.galaxy_moments set disposition = ${disposition}, finished_at = ${recordedAt}::timestamptz
      where universe_id = ${scope.authority.universeId}::uuid and privacy_epoch = ${scope.authority.privacyEpoch}
        and system_id = ${systemId}::uuid and claim_id = ${claimId}::uuid and disposition is null`.execute(
        transactionOf(scope),
      );
    return result.numAffectedRows === 1n;
  },
};
