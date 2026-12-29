import { canonicalSha256 } from '@knowscroll/scroll-model';
import { MakingRun } from '@knowscroll/scroll-model/internal';
import { Staging } from '@knowscroll/scroll-model/stage';
import { z } from 'zod';
import { stableUuid } from '../../../../infrastructure/ids/index.js';
import { RESEARCH_POLICY, ResearchRefusal, researchUrl } from '../../../../infrastructure/research/public-pages.js';
import { SHARE_PICTURE_SIZE } from '../../public/sharing.js';
import { EvidenceRefusal, evidencePassages, STORY_EVIDENCE_PASSAGES, type EvidencePassage } from '../evidence.js';
import { pagesOf } from '../story/index.js';
import { Verdict } from '../story/picture-check.js';
import { StoryPlan } from '../story/story-plan.js';
import { WrittenStory } from '../story/story-writer.js';
import { wordFaults } from '../story/word-faults.js';
import type { ProductionSubject } from '../subject.js';
import { SCROLL_PRODUCTION_V4_VERSION } from '../topics.js';
import { jpegSize } from './jpeg-size.js';

const Page = z.strictObject({
  id: z.string(),
  policyVersion: z.literal(RESEARCH_POLICY),
  url: z.string().max(2_048),
  retrievedAt: z.iso.datetime(),
  sha256: z.string(),
  title: z.string().min(1).max(300),
  passages: z.array(z.strictObject({ id: z.string(), text: z.string().min(1) })).min(1),
});

/** A finished story in a file, with everything that is needed to check and to store it as if it had been made here. */
export const CarriedStory = z.strictObject({
  schemaVersion: z.literal('carried-story.v1'),
  /** What it is a story of, and the production version whose steps made it. */
  recipe: z.strictObject({ key: z.string().min(1).max(64), version: z.string().min(1).max(64) }),
  /** What `finishStory` gave back. */
  finished: z.strictObject({
    told: z.strictObject({ plan: StoryPlan, story: WrittenStory }),
    staging: Staging,
    verdicts: z.record(z.string(), Verdict),
  }),
  /** The research, as `fetchResearchPage` gave it. */
  pages: z.array(Page).min(1).max(24),
  /** Who really made it. Nothing here can prove it, so it is kept as what the file said. */
  made: MakingRun,
  /** The picture for links, as `photographForLinks` makes it. */
  share: z.base64().max(1_400_000),
});
export type CarriedStory = z.infer<typeof CarriedStory>;

/** Most codes one refusal names. */
const CODES = 32;

export function readCarriedStory(
  file: unknown,
): { readonly kind: 'read'; readonly story: CarriedStory } | { readonly kind: 'refused'; readonly codes: string[] } {
  const parsed = CarriedStory.safeParse(file);
  if (parsed.success) return { kind: 'read', story: parsed.data };
  const codes = parsed.error.issues.slice(0, CODES).map(({ path }) => `file_invalid:${path.join('.') || '$'}`);
  return { kind: 'refused', codes: [...new Set(codes)] };
}

/**
 * The run a job names for a carried story. It is made from the story itself, so the same story is known again, and it is no run of the ledger.
 * The picture for links does not count: Chrome paints a few of its dots differently each time.
 */
export const runOfCarried = ({ recipe, finished, pages, made }: CarriedStory): string =>
  stableUuid(`content.carried-story:${canonicalSha256({ recipe, finished, pages, made })}`);

function passagesOf(pages: CarriedStory['pages']): readonly EvidencePassage[] | string {
  try {
    return evidencePassages(pages, STORY_EVIDENCE_PASSAGES);
  } catch (error) {
    if (error instanceof EvidenceRefusal || error instanceof ResearchRefusal) return error.code;
    throw error;
  }
}

/** The recipe says what a story may read. Other pages mean another recipe, or one that has changed since. */
function readsItsRecipe(pages: CarriedStory['pages'], subject: ProductionSubject): boolean {
  const own = new Set(subject.pages.map((url) => researchUrl(url).href));
  return pages.length === own.size && pages.every(({ url }) => own.has(researchUrl(url).href));
}

/** Pictures that somebody should look at first: called false or unreadable, or never judged. */
function doubtsOf({ told, verdicts }: CarriedStory['finished']): readonly string[] {
  const judged = Object.entries(verdicts).flatMap(([id, { verdict }]) =>
    verdict === 'false' || verdict === 'unreadable' ? [`picture_${verdict}:${id}`] : [],
  );
  const unjudged = pagesOf(told.story).filter(({ id, quote }) => !quote && verdicts[id] === undefined);
  return [...judged, ...unjudged.map(({ id }) => `picture_unchecked:${id}`)];
}

export type CarriedCheck =
  | { readonly kind: 'fit'; readonly passages: readonly EvidencePassage[]; readonly doubts: readonly string[] }
  | { readonly kind: 'refused'; readonly codes: readonly string[] };

/**
 * What the making checks before a story is compiled, checked again on the file: the pages are whole and are the recipe's, and the words hold no
 * figure, copy or quotation that their passages do not bear out. Whether a sentence is true was asked of a model and cannot be asked again here.
 */
export function checkCarriedStory(
  story: CarriedStory,
  subject: ProductionSubject,
  { withDoubts }: { readonly withDoubts: boolean },
): CarriedCheck {
  if (story.recipe.version !== SCROLL_PRODUCTION_V4_VERSION)
    return { kind: 'refused', codes: ['production_version_refused'] };
  const { finished, pages, share } = story;
  const passages = passagesOf(pages);
  if (typeof passages === 'string') return { kind: 'refused', codes: [passages] };
  if (!readsItsRecipe(pages, subject)) return { kind: 'refused', codes: ['pages_of_another_recipe'] };
  const { told } = finished;
  const { truth } = wordFaults(told.story, { brief: subject.brief, plan: told.plan, passages, pages });
  const doubts = doubtsOf(finished);
  const size = jpegSize(Buffer.from(share, 'base64'));
  const codes = [
    ...truth.map(({ at }) => `story_facts:${at}`),
    ...(withDoubts ? [] : doubts),
    ...(size?.width === SHARE_PICTURE_SIZE.width && size.height === SHARE_PICTURE_SIZE.height
      ? []
      : ['share_picture_refused']),
  ];
  return codes.length === 0
    ? { kind: 'fit', passages, doubts }
    : { kind: 'refused', codes: [...new Set(codes)].slice(0, CODES) };
}
