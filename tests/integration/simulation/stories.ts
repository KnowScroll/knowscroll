import { readFileSync } from 'node:fs';
import { SCROLL_SCHEMA, type ScrollParts } from '@knowscroll/scroll-model';
import { checkStaging, stagedParagraphs } from '@knowscroll/scroll-model/admission';
import {
  compileScroll,
  type EvidenceParts,
} from '../../../packages/backend/src/modules/content/adapters/compiled-scroll.js';
import type { Rng } from './rng.js';

/** One labelled CI fixture story: a whole `scroll-document.v4` but for the names the library gives it. */
export type FixtureStory = Pick<ScrollParts, 'title' | 'dek' | 'paragraphs' | 'staging' | 'questions'> & {
  readonly key: string;
  /** The paragraphs that state something, so cite a passage of the fixture evidence. */
  readonly cited: readonly string[];
};

/**
 * Six different stories of 360 to 445 words in 12 to 18 paragraphs, each with its own staging. A model wrote them once for
 * a trial; stages in a language that is gone were replaced by plain scenes at the same paragraphs; the names are made up, the pages they cited are replaced by CI passages, and nothing in them is product content.
 */
export const FIXTURE_STORIES = JSON.parse(
  readFileSync(new URL('./fixtures/stories.json', import.meta.url), 'utf8'),
) as readonly FixtureStory[];

/** Deals the stories out like cards: every one once before any of them a second time, in an order the seed decides. */
export function storyDealer(rng: Rng): () => FixtureStory {
  let hand: FixtureStory[] = [];
  return () => {
    if (hand.length === 0) hand = rng.shuffle(FIXTURE_STORIES);
    return hand.pop()!;
  };
}

/** A fixture story under a library identity, sealed and checked as admission would store it, with the evidence it rests on. */
export function compileFixtureStory(
  story: FixtureStory,
  identity: Pick<ScrollParts, 'assetId' | 'explanationUnitId' | 'title'>,
) {
  const { dek, paragraphs, questions } = story;
  // The staging as the check reads it, with every default written out: the hash is counted over the bytes as they will be read.
  const staged = checkStaging(story.staging, identity.title, stagedParagraphs(paragraphs));
  if (!staged.ok)
    throw new Error(`SIM_FIXTURE_STAGING_REFUSED ${story.key} ${JSON.stringify(staged.faults.slice(0, 3))}`);
  const { staging } = staged;
  const compiled = compileScroll(
    { schemaVersion: SCROLL_SCHEMA, revision: 1, language: 'en', dek, paragraphs, staging, questions, ...identity },
    evidenceOf(story),
  );
  if (compiled.kind === 'refused')
    throw new Error(`SIM_FIXTURE_STORY_REFUSED ${story.key} ${JSON.stringify(compiled.issues)}`);
  return compiled;
}

function evidenceOf(story: FixtureStory): EvidenceParts {
  const stating = story.paragraphs.filter((paragraph) => story.cited.includes(paragraph.id));
  return {
    claims: stating.map(({ id, text }) => ({
      claimId: `claim-${id}`,
      statement: text,
      quote: `CI fixture passage. ${text}`,
      sourceId: 'source-ci',
      truthState: 'documented',
    })),
    sources: [
      {
        sourceId: 'source-ci',
        title: 'CI simulation fixture page',
        url: 'https://example.org/ci-simulation',
        snapshotSha256: 'a'.repeat(64),
        retrievedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    citations: stating.map(({ id }) => ({ partId: id, claimIds: [`claim-${id}`] })),
    checks: [],
    production: { kind: 'authored-editorial', reference: 'ci-sim-story' },
  };
}
