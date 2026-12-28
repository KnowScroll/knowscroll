/**
 * A stored `scroll-document.v4` with the evidence it rests on, put in place by the stores' own paths. The words are the approved mock (a labelled
 * CI fixture, never product content); each test may give its own.
 */
import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { makeAdmissionStore } from '@knowscroll/backend/modules/content/nest-providers';
import { SCROLL_SCHEMA, type Scroll, type ScrollParts } from '@knowscroll/scroll-model';
import { compiledStory } from '../../../packages/backend/src/modules/content/adapters/story.fixture.js';
import type { EvidenceParts } from '../../../packages/backend/src/modules/content/adapters/compiled-scroll.js';
import { capabilitiesOf } from './scroll-v3.js';

/** A client that reads every Scroll format and draws the cover of the newest. */
export const storyClient = capabilitiesOf(
  'scroll-document.v1',
  'scroll-document.v2',
  'scroll-document.v3',
  SCROLL_SCHEMA,
  'offer-cover.v2',
  'offer-cover.v3',
);

export interface StoredStory {
  readonly assetId: string;
  readonly revision: number;
  readonly unit: string;
  readonly document: Scroll;
}

export async function storeStory(
  db: Kysely<Database>,
  options: {
    /** A later revision of this Scroll; without it the story is a new asset. */
    readonly replaces?: { readonly assetId: string; readonly revision: number; readonly unit: string };
    readonly assetId?: string;
    readonly unit?: string;
    /** Waits for a person at the review gate. */
    readonly held?: boolean;
    readonly topicId?: string;
    readonly parts?: Partial<Pick<ScrollParts, 'title' | 'dek' | 'paragraphs' | 'staging' | 'questions'>>;
    readonly evidence?: EvidenceParts;
  } = {},
): Promise<StoredStory> {
  const assetId = options.replaces?.assetId ?? options.assetId ?? randomUUID();
  const revision = (options.replaces?.revision ?? 0) + 1;
  const unit = options.replaces?.unit ?? options.unit ?? `ci-story-${assetId.slice(0, 8)}`;
  const compiled = compiledStory({ ...options.parts, assetId, revision, explanationUnitId: unit }, options.evidence);
  const store = makeAdmissionStore(db);
  await store.inAdmission((tx) =>
    store.storeRevision(tx, {
      assetId,
      revision,
      provenanceKind: 'authored_editorial',
      compiled,
      createsAsset: options.replaces === undefined,
      ...(options.held === true ? { held: true } : {}),
    }),
  );
  if (options.topicId !== undefined)
    await db
      .insertInto('content.encounter_topics')
      .values({ asset_id: assetId, asset_revision: revision, topic_id: options.topicId, role: 'primary', weight: 0.8 })
      .execute();
  return { assetId, revision, unit, document: compiled.document as unknown as Scroll };
}
