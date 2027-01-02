/**
 * A stored Scroll in the format the app writes today, seen only as a reader sees it: a title, the one line under the
 * title, and paragraphs a person can point at. Promise tests use this, so a new Scroll format changes this file and
 * leaves what they assert alone.
 */
import type { Kysely } from 'kysely';
import type { SnippetAnchor } from '@knowscroll/contracts';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { momentAnchorOf } from '@knowscroll/scroll-model';
import { storyEvidence } from '../../../packages/backend/src/modules/content/adapters/story.fixture.js';
import { storeStory, type StoredStory } from './story.js';

export interface CurrentScroll {
  readonly assetId: string;
  readonly revision: number;
  readonly unit: string;
  readonly title: string;
  /** The line a card shows under the title. */
  readonly standfirst: string;
  readonly paragraphs: readonly { readonly id: string; readonly text: string }[];
  /** What the app sends to share one paragraph: its place and a hash, never its words. */
  readonly anchorOf: (paragraphId: string) => SnippetAnchor;
  /**
   * Stores the next revision of the same Scroll with one paragraph saying something else, and makes it the current one.
   * The paragraph keeps its id.
   */
  readonly rewrite: (paragraphId: string) => Promise<number>;
}

export async function storeCurrentScroll(db: Kysely<Database>): Promise<CurrentScroll> {
  const stored = await storeStory(db);
  const { assetId, revision, unit, document } = stored;
  const paragraphOf = (id: string) => {
    const paragraph = document.paragraphs.find((candidate) => candidate.id === id);
    if (paragraph === undefined) throw new Error(`CI Scroll has no paragraph ${id}`);
    return paragraph;
  };
  return {
    assetId,
    revision,
    unit,
    title: document.title,
    standfirst: document.dek,
    paragraphs: document.paragraphs.map(({ id, text }) => ({ id, text })),
    anchorOf: (paragraphId) => momentAnchorOf({ stopId: paragraphId, quote: paragraphOf(paragraphId).text }),
    rewrite: (paragraphId) => storeRewrite(db, stored, paragraphOf(paragraphId).id),
  };
}

/** One paragraph tells something else, from another passage; the others stay as they are. */
async function storeRewrite(db: Kysely<Database>, from: StoredStory, paragraphId: string): Promise<number> {
  const paragraphs = from.document.paragraphs.map((paragraph) =>
    paragraph.id === paragraphId
      ? {
          kind: 'told' as const,
          id: paragraph.id,
          text: 'Nobody remembers why the old bridge was painted green.',
          strong: [],
        }
      : paragraph,
  );
  const { revision } = await storeStory(db, {
    replaces: from,
    parts: { paragraphs },
    evidence: storyEvidence(paragraphs),
  });
  return revision;
}
