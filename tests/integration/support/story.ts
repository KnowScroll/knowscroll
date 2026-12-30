/**
 * A stored `scroll-document.v4` with the evidence it rests on, put in place by the stores' own paths. The words are the approved mock (a labelled
 * CI fixture, never product content); each test may give its own.
 */
import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { makeAdmissionStore, makeReviewGate } from '@knowscroll/backend/modules/content/nest-providers';
import type { Scroll, ScrollParts } from '@knowscroll/scroll-model';
import { MANCHESTER_PARTS } from '../../../packages/scroll-model/src/scroll/test-support/manchester.js';
import { compiledStory } from '../../../packages/backend/src/modules/content/adapters/story.fixture.js';
import { RECIPES, type RecipeKey } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import type { EvidenceParts } from '../../../packages/backend/src/modules/content/adapters/compiled-scroll.js';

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

/**
 * The approved mock, but its first picture is a sketch as heavy as a model draws them: 100 parts with 60 points each. Every example that was
 * written by hand is far smaller, so nothing else notices a limit that real pictures do not keep.
 */
export function startsWithHeavySketch(): Pick<ScrollParts, 'staging'> {
  const { staging } = MANCHESTER_PARTS;
  const [first, ...others] = staging.stages;
  if (first === undefined) throw new Error('CI: the mock has no picture');
  const wave = (mark: number): number[] =>
    Array.from({ length: 120 }, (_, at) => (at % 2 === 0 ? 100 + at * 5 : 100 + mark * 5 + ((at * 7) % 40)));
  const marks = Array.from({ length: 100 }, (_, mark) => ({
    ink: 'line' as const,
    tone: mark === 0 ? ('thread' as const) : ('ink' as const),
    width: 3,
    // It lies in every other paragraph of the stage where it lay in the first, but the first part moves.
    courses: first.beats.map((__, beat) => (beat === 0 ? [wave(mark)] : mark === 0 ? [wave(beat)] : 0)),
  }));
  const beats = first.beats.map(({ p }) => ({ p, shows: 'The threads of the loom lie side by side.' }));
  const drawing = { marks, names: beats.map(() => []) };
  const sketch = {
    kind: 'sketch' as const,
    sheet: 'paper' as const,
    words: 'the threads of a loom',
    thread: true,
    beats,
    drawing,
  };
  return { staging: { ...staging, stages: [sketch, ...others] } };
}

/** The story of a library recipe, released through the review gate, so that it is served with its topic and its coverage. */
export async function serveRecipe(db: Kysely<Database>, key: RecipeKey): Promise<StoredStory> {
  const { assetId, explanationUnitId, topicId } = RECIPES[key];
  const story = await storeStory(db, { assetId, unit: explanationUnitId, topicId, held: true });
  const released = await makeReviewGate(db).release({ assetId, revision: story.revision, decidedBy: 'cli:ci' });
  if (released.kind !== 'released') throw new Error(`CI: the story of ${key} was not released`);
  return story;
}
