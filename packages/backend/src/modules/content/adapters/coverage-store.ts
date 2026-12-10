import { sql, type Kysely, type Transaction } from 'kysely';
import { z } from 'zod';
import {
  admitDocument,
  canonicalJson,
  canonicalSha256,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  utf8ByteLength,
  walkBlocks,
} from '@knowscroll/scroll-model';
import { ScrollProvenance } from '@knowscroll/scroll-model/internal';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import type { AdmissionTx } from '../application/ports.js';
import type {
  CoverageAdmissionPorts,
  CoverageHead,
  CoverageRead,
  CoverageHeadPorts,
  LockCurrentCoverageAuthorities,
  ReadAdmittedCoverageMapping,
} from '../application/coverage-ports.js';
import { makeAdmitCoverage } from '../application/admit-coverage.js';
import type { CatalogueSnapshot } from '../domain/catalogue/snapshot.js';
import {
  CoverageAuthoritySchema,
  CoverageMappingSchema,
  CoverageRefSchema,
  currentCoverageMapping,
  type CoverageCatalogue,
  type CoverageRef,
  type CoverageTarget,
} from '../domain/coverage.js';
import { RELEASE_1_PLAN } from '../domain/catalogue/release-1.fixture.js';
import { seedSnapshot } from '../domain/catalogue/seed.js';
import { readCatalogueIn } from './catalogue-store.js';
import { admissionTransaction, makeAdmissionStore } from './postgres-store.js';
import { coverageTargetOfV2 } from './coverage-target-v2.js';
import { coverageTargetOfV3 } from './coverage-target-v3.js';
import { coverageTargetOfReel } from './coverage-target-reel.js';
import { ReelTwinOfProvenanceSchema } from '../domain/cutroom-v2/provenance.js';
import { notUnderReview } from './review-gate-sql.js';
import { readingFactsOf } from './scroll-compiler.js';

/**
 * The coverage catalogue of one release: its digest, the identity of each facet's wording, and which recorded identities still stand.
 * Fixtures decide coverage against release 1, the one a freshly migrated database holds (`planCoverageCatalogue`); the use cases
 * read the current release in their own transaction.
 */
export function coverageCatalogueOf(snapshot: CatalogueSnapshot): CoverageCatalogue {
  return {
    sha256: snapshot.digest,
    meaningSha256: (topicId, facetId) => snapshot.meaningSha256(topicId, facetId),
    acceptsMeaning: (topicId, facetId, sha256) => snapshot.acceptsMeaning(topicId, facetId, sha256),
  };
}

/**
 * Release 1, the seeded release, as a coverage catalogue: for fixtures that decide coverage against a freshly migrated database.
 * Built from the frozen copy of the plan release 1 was seeded with, not from the plan in code, so the plan growing never
 * changes the digest or the meaning identities these fixtures record.
 */
export const planCoverageCatalogue = (): CoverageCatalogue =>
  coverageCatalogueOf(seedSnapshot(RELEASE_1_PLAN, canonicalSha256));

/** The current release as a coverage catalogue, read through the given transaction or handle. */
async function currentCoverageCatalogue(db: Transaction<Database> | Kysely<Database>): Promise<CoverageCatalogue> {
  return coverageCatalogueOf(await readCatalogueIn(db));
}

/** No live semantic map has been reviewed/admitted by this foundation. Never consume request config. */
const SOURCE_REVIEWED_COMMANDS: readonly {
  readonly commandSha256: string;
  readonly semanticReviewReference: string;
}[] = [];

/**
 * `served`: the revision a reader may be given (admitted and not under review). `stored`: also a
 * revision the review gate holds, for deciding its coverage at publication and again after a plan change.
 */
type TargetScope = 'served' | 'stored';

/** The Reel's own revision and the twin Scroll revision its claims rest on, under the same reachability. */
async function readReelTarget(
  db: Transaction<Database>,
  ref: CoverageRef,
  reachable: ReturnType<typeof sql>,
): Promise<CoverageTarget | undefined> {
  const result = await sql<{
    document: unknown;
    document_sha256: string;
    explanation_unit_id: string;
    provenance_kind: string;
    provenance_version: string;
    provenance: unknown;
    reading_facts: unknown;
  }>`select r.document,r.document_sha256,r.explanation_unit_id,r.provenance_kind,p.provenance_version,p.provenance,r.reading_facts
    from content.assets a join content.asset_revisions r on r.asset_id=a.id
    join content.asset_provenance p on p.asset_id=r.asset_id and p.revision=r.revision
    where a.id=${ref.assetId}::uuid and a.kind='reel' and ${reachable}
      and r.revision=${ref.assetRevision}`.execute(db);
  const row = result.rows[0];
  const provenance = ReelTwinOfProvenanceSchema.safeParse(row?.provenance);
  if (!row || !provenance.success) return undefined;
  const { twin } = provenance.data;
  // The twin must be the Scroll as it is served now: a Reel cut from a Scroll that was corrected since rests on claims the
  // Scroll no longer makes, and one whose twin was withdrawn rests on nothing a reader may be shown.
  const twinRows = await sql<{
    explanation_unit_id: string;
    framing_kind: string | null;
    provenance: unknown;
  }>`select r.explanation_unit_id,r.document->'framing'->>'kind' as framing_kind,p.provenance
    from content.assets a join content.asset_revisions r on r.asset_id=a.id and r.revision=a.revision
    join content.asset_provenance p on p.asset_id=r.asset_id and p.revision=r.revision
    where a.id=${twin.assetId}::uuid and a.kind='scroll' and ${reachable} and r.revision=${twin.assetRevision}`.execute(
    db,
  );
  return coverageTargetOfReel(row, twinRows.rows[0], ref);
}

async function readTarget(
  db: Transaction<Database>,
  ref: CoverageRef,
  scope: TargetScope,
): Promise<CoverageTarget | undefined> {
  const reachable =
    scope === 'served'
      ? sql`a.status='admitted' and ${notUnderReview('r.asset_id', 'r.revision')}`
      : sql`a.status in ('admitted','held')`;
  const result = await sql<{
    document: unknown;
    document_sha256: string;
    explanation_unit_id: string;
    document_version: string;
    provenance_kind: string;
    provenance_version: string;
    provenance: unknown;
  }>`select r.document,r.document_sha256,r.explanation_unit_id,r.document_version,r.provenance_kind,p.provenance_version,p.provenance
    from content.assets a join content.asset_revisions r on r.asset_id=a.id
    join content.asset_provenance p on p.asset_id=r.asset_id and p.revision=r.revision
    where a.id=${ref.assetId}::uuid and a.kind='scroll' and ${reachable}
      and r.revision=${ref.assetRevision}`.execute(db);
  const row = result.rows[0];
  if (!row) return readReelTarget(db, ref, reachable);
  if (row.document_version === SCROLL_DOCUMENT_V2_SCHEMA_VERSION) return coverageTargetOfV2(row, ref);
  if (row.document_version === SCROLL_DOCUMENT_V3_SCHEMA_VERSION) return coverageTargetOfV3(row, ref);
  const parsed = admitDocument(row.document);
  const provenance = ScrollProvenance.safeParse(row.provenance);
  if (parsed.kind !== 'valid' || !provenance.success || provenance.data.production.kind === 'fixture') return undefined;
  const document = parsed.document;
  if (
    provenance.data.schemaVersion !== row.provenance_version ||
    !(
      (row.provenance_kind === 'authored_editorial' && provenance.data.production.kind === 'authored-editorial') ||
      (row.provenance_kind === 'generated' && provenance.data.production.kind === 'model')
    ) ||
    document.assetId !== ref.assetId ||
    document.revision !== ref.assetRevision ||
    document.schemaVersion !== row.document_version ||
    document.integrity.sha256 !== row.document_sha256 ||
    document.explanationUnitId !== row.explanation_unit_id ||
    provenance.data.assetId !== ref.assetId ||
    provenance.data.revision !== ref.assetRevision ||
    provenance.data.documentSha256 !== document.integrity.sha256 ||
    document.framing.kind !== 'factual'
  )
    return undefined;
  const facts = readingFactsOf(document);
  const truth = new Map(provenance.data.claims.map((claim) => [claim.claimId, claim.truthState]));
  return {
    documentSha256: document.integrity.sha256,
    provenanceSha256: canonicalSha256(provenance.data),
    explanationUnitId: document.explanationUnitId,
    framing: document.framing.kind,
    framingSha256: canonicalSha256(document.framing),
    readingFactsVersion: facts.v,
    readingFactsSha256: canonicalSha256(facts),
    blocks: [...walkBlocks(document.sections)].map((visit) => ({
      id: visit.block.id,
      type: visit.block.type,
      nested: visit.parent !== null,
      truthSupported: provenance.data.bindings
        .filter((binding) => 'blockId' in binding && binding.blockId === visit.block.id)
        .every((binding) => ['documented', 'synthesis'].includes(truth.get(binding.claimId) ?? 'unknown')),
    })),
  };
}

async function readHead(db: Transaction<Database>, ref: CoverageRef): Promise<CoverageHead | undefined> {
  const result = await sql<{
    revision: number;
    status: 'active' | 'retracted';
    mapping_sha256: string;
    command_sha256: string;
    semantic_review_reference: string;
    mapping: unknown;
  }>`select r.* from content.coverage_heads h join content.coverage_revisions r
    on r.asset_id=h.asset_id and r.asset_revision=h.asset_revision and r.revision=h.revision
    where h.asset_id=${ref.assetId}::uuid and h.asset_revision=${ref.assetRevision}`.execute(db);
  const row = result.rows[0];
  if (!row) return undefined;
  const mapping = CoverageMappingSchema.parse(row.mapping);
  if (canonicalSha256(mapping) !== row.mapping_sha256) throw new Error('CONTENT_COVERAGE_STORED_HASH_INVALID');
  return {
    authority: {
      assetId: ref.assetId,
      assetRevision: ref.assetRevision,
      headRevision: row.revision,
      mappingSha256: row.mapping_sha256,
    },
    status: row.status,
    mapping,
    commandSha256: row.command_sha256,
    semanticReviewReference: row.semantic_review_reference,
  };
}

/**
 * Coverage head reads and writes inside an admission transaction the caller already holds. Shared by
 * the standalone reviewed-command path and by generated-Scroll publication, which uses it in the
 * same transaction as the revision it describes.
 */
export const coverageHeadPorts: CoverageHeadPorts = {
  hash: canonicalSha256,
  bytes: (value) => utf8ByteLength(canonicalJson(value)),
  catalogue: (tx) => currentCoverageCatalogue(admissionTransaction(tx)),
  async lockTarget(tx: AdmissionTx, ref: CoverageRef) {
    const trx = admissionTransaction(tx);
    await sql`select pg_advisory_xact_lock(hashtextextended(${`content.coverage:${ref.assetId}:${String(ref.assetRevision)}`},0))`.execute(
      trx,
    );
    await sql`select id from content.assets where id=${ref.assetId}::uuid for share`.execute(trx);
    await sql`select revision from content.coverage_heads where asset_id=${ref.assetId}::uuid and asset_revision=${ref.assetRevision} for update`.execute(
      trx,
    );
    return readTarget(trx, ref, 'stored');
  },
  readHead: (tx, ref) => readHead(admissionTransaction(tx), ref),
  async append(tx, command, head) {
    const trx = admissionTransaction(tx);
    await sql`insert into content.coverage_revisions(asset_id,asset_revision,revision,status,mapping_sha256,command_sha256,semantic_review_reference,mapping)
      values(${command.assetId}::uuid,${command.assetRevision},${head.authority.headRevision},${head.status},${head.authority.mappingSha256},${head.commandSha256},${head.semanticReviewReference},${JSON.stringify(head.mapping)}::jsonb)`.execute(
      trx,
    );
    if (command.expectedHeadRevision === 0) {
      await sql`insert into content.coverage_heads(asset_id,asset_revision,revision) values(${command.assetId}::uuid,${command.assetRevision},${head.authority.headRevision})`.execute(
        trx,
      );
    } else {
      const changed =
        await sql`update content.coverage_heads set revision=${head.authority.headRevision} where asset_id=${command.assetId}::uuid and asset_revision=${command.assetRevision} and revision=${command.expectedHeadRevision} returning revision`.execute(
          trx,
        );
      if (changed.rows.length !== 1) throw new Error('CONTENT_COVERAGE_HEAD_STALE');
    }
  },
};

/** Standalone shared Content transaction. There is no authority-minting function on public.ts. */
export function makeCoverageAdmissionPorts(
  db: Kysely<Database>,
  reviewed: CoverageAdmissionPorts['reviewed'],
): CoverageAdmissionPorts {
  return { ...coverageHeadPorts, reviewed, inAdmission: makeAdmissionStore(db).inAdmission };
}

/** Composition-only, default-deny admission capability bound to source-reviewed command digests. */
export function coverageAdmissionUseCase(db: Kysely<Database>) {
  return makeAdmitCoverage(
    makeCoverageAdmissionPorts(db, (digest, reference) =>
      SOURCE_REVIEWED_COMMANDS.some(
        (review) => review.commandSha256 === digest && review.semanticReviewReference === reference,
      ),
    ),
  );
}

type MappingCatalogue = Pick<CoverageCatalogue, 'acceptsMeaning'>;

async function readMapping(
  trx: Transaction<Database>,
  ref: CoverageRef,
  catalogue: MappingCatalogue,
): Promise<CoverageRead> {
  const target = await readTarget(trx, ref, 'served');
  if (!target) return { kind: 'unavailable' };
  const head = await readHead(trx, ref);
  if (!head) return { kind: 'unmapped' };
  if (head.status === 'retracted') return { kind: 'retracted', authority: head.authority };
  return { kind: 'mapped', head: { ...head, mapping: currentCoverageMapping(head.mapping, target, catalogue) } };
}

/**
 * Reads one exact revision's current coverage in the caller's personal transaction. Bindings whose
 * facet meaning no longer matches the catalogue are dropped from the returned mapping (see
 * `currentCoverageMapping`); the head's authority is unchanged, so locks and certificates still bind
 * to the stored head. The catalogue is the release the transaction sees; a test passes its own to read against an edited one.
 */
export function makeReadAdmittedCoverageMapping(
  catalogue: (trx: Transaction<Database>) => Promise<MappingCatalogue> = currentCoverageCatalogue,
): ReadAdmittedCoverageMapping {
  return async (scope, input) => {
    const ref = CoverageRefSchema.parse(input);
    const trx = transactionOf(scope);
    return readMapping(trx, ref, await catalogue(trx));
  };
}
export const readAdmittedCoverageMapping = makeReadAdmittedCoverageMapping();

const Authorities = z.array(CoverageAuthoritySchema).min(1).max(100);

/**
 * Rechecks that each named authority is still the current mapping head, and, when `lock` is set, holds
 * the asset and head under a `SHARE` lock until the caller's transaction ends.
 */
function makeCurrentCoverageAuthorityCheck(lock: boolean): LockCurrentCoverageAuthorities {
  return async (scope, input) => {
    const expected = Authorities.parse(input);
    if (
      utf8ByteLength(canonicalJson(expected)) > 131072 ||
      new Set(expected.map((ref) => `${ref.assetId}@${String(ref.assetRevision)}`)).size !== expected.length
    )
      throw new Error('CONTENT_COVERAGE_AUTHORITY_LIMIT');
    expected.sort((a, b) =>
      a.assetId < b.assetId ? -1 : a.assetId > b.assetId ? 1 : a.assetRevision - b.assetRevision,
    );
    const trx = transactionOf(scope);
    const catalogue = await currentCoverageCatalogue(trx);
    // Personal root -> canonical assets -> canonical mapping heads. Admission never takes personal roots.
    if (lock)
      for (const ref of expected)
        await sql`select id from content.assets where id=${ref.assetId}::uuid for share`.execute(trx);
    for (const ref of expected) {
      if (lock)
        await sql`select revision from content.coverage_heads where asset_id=${ref.assetId}::uuid and asset_revision=${ref.assetRevision} for share`.execute(
          trx,
        );
      const current = await readMapping(trx, { assetId: ref.assetId, assetRevision: ref.assetRevision }, catalogue);
      if (
        current.kind !== 'mapped' ||
        current.head.authority.headRevision !== ref.headRevision ||
        current.head.authority.mappingSha256 !== ref.mappingSha256
      )
        return false;
    }
    return true;
  };
}

/** The check every apply path makes: the authorities are current and stay so until the transaction ends. */
export const lockCurrentCoverageAuthorities = makeCurrentCoverageAuthorityCheck(true);

/**
 * The same recheck without the row locks, for a read-only dry run (#674): PostgreSQL refuses a row lock
 * in a READ ONLY transaction, and a dry run applies nothing the locks would protect. Never use it before a write.
 */
export const readCurrentCoverageAuthorities = makeCurrentCoverageAuthorityCheck(false);
