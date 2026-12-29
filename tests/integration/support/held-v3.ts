import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { coverageHeadPorts, makeAdmissionStore } from '@knowscroll/backend/modules/content/nest-providers';
import type { ScrollDocumentV3 } from '@knowscroll/scroll-model';
import { compileEditorialSourceV3 } from '../../../packages/backend/src/modules/content/adapters/scroll-compiler-v3.js';
import { admitRecipeCoverage } from '../../../packages/backend/src/modules/content/application/admit-recipe-coverage.js';
import { RECIPES } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { documentV3Source } from './scroll.js';

/**
 * A model-written document v3 as the release policy meets it, put in place by the stores' own paths, with a labelled CI fixture in place of the
 * writer: the hand-written document v3 fixtures (invented, never product content) stored as a revision held for review, with its recipe's topic and
 * coverage. Nothing is
 * a model's output; this proves what the release policy reads and does with a v3, never what a model would write.
 */
export interface HeldV3 {
  readonly assetId: string;
  readonly revision: number;
  readonly document: ScrollDocumentV3;
  /** The library recipe's key and its planet, the topic the revision is attributed to. */
  readonly recipe: keyof typeof RECIPES;
  readonly topicId: string;
}

export type FixtureV3 = 'fence' | 'seasons' | 'broad-street';

/**
 * Stores a fixture as revision 1 of a new asset, held for review, or as `revision` of `existing` (a correction of an asset a reader is served).
 * `topic` puts the primary topic row in place (the production job's attribution), and `coverage` the active coverage head.
 */
export async function holdV3(
  db: Kysely<Database>,
  name: FixtureV3,
  options: {
    readonly existing?: { readonly assetId: string; readonly revision: number };
    readonly topic?: boolean;
    readonly coverage?: boolean;
  } = {},
): Promise<HeldV3> {
  const source = documentV3Source(name);
  const assetId = options.existing?.assetId ?? randomUUID();
  const revision = options.existing?.revision ?? 1;
  const compiled = compileEditorialSourceV3({ ...source, assetId }, revision);
  if (compiled.kind !== 'compiled') throw new Error(`CI fixture ${name} did not compile`);
  const store = makeAdmissionStore(db);
  await store.inAdmission((tx) =>
    store.storeRevision(tx, {
      assetId,
      revision,
      provenanceKind: 'authored_editorial',
      compiled,
      createsAsset: options.existing === undefined,
      held: true,
    }),
  );
  const recipe = source['recipe'] as keyof typeof RECIPES;
  const topicId = RECIPES[recipe].topicId;
  if (options.topic !== false)
    await db
      .insertInto('content.encounter_topics')
      .values({ asset_id: assetId, asset_revision: revision, topic_id: topicId, role: 'primary', weight: 0.8 })
      .execute();
  if (options.coverage !== false)
    await store.inAdmission((tx) =>
      admitRecipeCoverage(coverageHeadPorts, tx, RECIPES[recipe], { assetId, assetRevision: revision }),
    );
  const stored = await db
    .selectFrom('content.asset_revisions')
    .select('document')
    .where('asset_id', '=', assetId)
    .where('revision', '=', revision)
    .executeTakeFirstOrThrow();
  const held = { assetId, revision, document: stored.document as ScrollDocumentV3, recipe, topicId };
  return held;
}
