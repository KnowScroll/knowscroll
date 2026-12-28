import { SCROLL_SCHEMA, type ScrollParts } from '@knowscroll/scroll-model';
import type { ResearchPage } from '../../../../infrastructure/research/public-pages.js';
import { compileScroll, type EvidenceParts } from '../../adapters/compiled-scroll.js';
import type { CompileOutcome } from '../../application/ports.js';
import type { EvidencePassage } from '../evidence.js';
import { paragraphsOf, type StagedStory, type ToldStory, type WrittenStory } from '../story/index.js';
import { strongIn } from '../story/story-writer.js';

export interface StoryIdentity {
  readonly assetId: string;
  readonly revision: number;
  readonly explanationUnitId: string;
}

/** The told and staged story as the Scroll that is stored, with what it rests on. A paragraph keeps the id its picture was made for. */
export function scrollOfStory(
  who: StoryIdentity,
  told: ToldStory,
  { staging }: StagedStory,
  research: { readonly passages: readonly EvidencePassage[]; readonly pages: readonly ResearchPage[] },
  production: EvidenceParts['production'],
): CompileOutcome {
  const { story } = told;
  const ids = paragraphsOf(story).map(({ id }) => id);
  const parts: ScrollParts = {
    schemaVersion: SCROLL_SCHEMA,
    assetId: who.assetId,
    revision: who.revision,
    language: 'en',
    explanationUnitId: who.explanationUnitId,
    title: story.title,
    dek: story.dek,
    paragraphs: story.paragraphs.map((paragraph, index) => paragraphOf(ids[index] ?? '', paragraph)),
    staging,
    questions: story.questions,
  };
  const passages = new Map(research.passages.map((passage) => [passage.handle, passage]));
  const cited = story.paragraphs.map(({ cites }) =>
    [...new Set(cites)].flatMap((handle) => {
      const passage = passages.get(handle);
      return passage === undefined ? [] : [passage];
    }),
  );
  const used = [...new Map(cited.flat().map((passage) => [passage.claimId, passage])).values()];
  const pages = new Set(used.map(({ pageId }) => pageId));
  return compileScroll(parts, {
    claims: used.map(({ claimId, text, pageId }) => ({
      claimId,
      statement: text,
      quote: text,
      sourceId: pageId,
      truthState: 'documented',
    })),
    sources: research.pages
      .filter(({ id }) => pages.has(id))
      .map(({ id, title, url, sha256, retrievedAt }) => ({
        sourceId: id,
        title,
        url,
        snapshotSha256: sha256,
        retrievedAt,
      })),
    citations: cited.flatMap((own, index) =>
      own.length === 0 ? [] : [{ partId: ids[index] ?? '', claimIds: own.map(({ claimId }) => claimId) }],
    ),
    checks: [],
    production,
  });
}

const paragraphOf = (id: string, paragraph: WrittenStory['paragraphs'][number]): ScrollParts['paragraphs'][number] =>
  'quote' in paragraph
    ? { kind: 'quote', id, text: paragraph.quote, by: paragraph.by }
    : { kind: 'told', id, text: paragraph.text, strong: strongIn(paragraph.text, paragraph.strong) };
