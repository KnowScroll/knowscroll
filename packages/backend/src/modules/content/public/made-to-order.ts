import type { Framing } from '@knowscroll/scroll-model';
import type { PersonalAuthority, PersonalScopeTx, ReadOn } from '../../identity/public.js';
import type { WriterArm } from '../production/topics.js';
import type { ScrollProductionReading } from '../domain/library/serving.js';
import type { ContentRef } from './content-ref.js';

export { madeToOrderKey } from '../domain/order-key.js';
/**
 * Scrolls ordered from code (D-049). A module that holds shared work (a scenario branch) builds a
 * brief, a framing and the research pages itself and orders a Scroll. Content stores the order,
 * researches the pages, writes the Scroll through the same production job and admits it, and adds
 * only what an order means: the Scroll is never offered in Explore, never attributed to a topic or
 * given coverage, never shareable as a card, and only the audience the ordering module names may open
 * it. The production job's recipe key is `order-…` and follows the same take rules as a library recipe.
 */
export interface MadeToOrderScroll {
  /** The order's identity, chosen by the caller (a scenario node's ID); a repeated order is the same order. */
  readonly orderId: string;
  /** The Scroll's identity, allocated by the caller. */
  readonly assetId: string;
  readonly mode: 'what_if' | 'perspective' | 'question';
  /** What the writer is told: subject, premise and direction, or a person's question. Built by the caller from validated parts. */
  readonly brief: string;
  /** One to three public pages the caller chose by code; research fetches them like any recipe's. */
  readonly pages: readonly string[];
  readonly kicker: string;
  /** Hypothetical or perspective framing, copied into the Scroll by code and shown by the reader. */
  readonly framing: Framing;
}
/** Stores the order in the caller's transaction; returns the recipe key to enqueue. A repeated order changes nothing. */
export type RecordMadeToOrderScroll = (
  scope: PersonalScopeTx,
  order: MadeToOrderScroll,
) => Promise<{ readonly recipe: string }>;
export const RECORD_MADE_TO_ORDER_SCROLL = Symbol('content.recordMadeToOrderScroll');
/** An order's production standing, as a library recipe's, with the admitted Scroll once there is one. */
export interface MadeToOrderStanding extends ScrollProductionReading {
  /** The admitted Scroll: its exact revision and the title the writer gave it. */
  readonly published?: ContentRef & { readonly title: string };
}
/** Where an order's production stands. Reads shared tables on the pool; a key that is no order is `stopped`. */
export type ReadMadeToOrderProduction = (recipe: string) => Promise<MadeToOrderStanding>;
export const READ_MADE_TO_ORDER_PRODUCTION = Symbol('content.readMadeToOrderProduction');
/** The same read on the caller's own personal transaction, for a use case that already holds one (no second connection). */
export type ReadMadeToOrderProductionIn = (scope: PersonalScopeTx, recipe: string) => Promise<MadeToOrderStanding>;
export const READ_MADE_TO_ORDER_PRODUCTION_IN = Symbol('content.readMadeToOrderProductionIn');
/**
 * Sends the production job of one take of a recipe or order outside any transaction. The queue keeps
 * one job per recipe, version and take while one is queued or running, so asking twice reaches one job
 * (`already_queued`); once it finished or failed, asking again resumes the same business run.
 */
export type EnqueueScrollProduction = (
  recipe: string,
  take: number,
  priority?: number,
  /** The writer arm whose version the job names (D-477); MiniMax's unless named. */
  arm?: WriterArm,
) => Promise<'queued' | 'already_queued'>;
export const ENQUEUE_SCROLL_PRODUCTION = Symbol('content.enqueueScrollProduction');
/**
 * The public pages an exact revision rests on, chosen by code for a what-if of it: its own recorded
 * sources, else those of the Scroll that gives the same explanation, else the library recipe of that
 * explanation. At most three; empty when nothing is known. Never a page a person or a model named.
 */
export type ReadScrollSourcePages = (scope: PersonalScopeTx, root: ContentRef) => Promise<readonly string[]>;
export const READ_SCROLL_SOURCE_PAGES = Symbol('content.readScrollSourcePages');
/** One claim a Scroll cites: its ID in the provenance and the passage text of a public source, as stored. */
export interface ScrollEvidenceClaim {
  readonly claimId: string;
  readonly text: string;
}
/**
 * The claims an exact revision rests on, for a short answer a what-if may cite: those the revision's own provenance
 * records, else those of the admitted Scroll that gives the same explanation (a Reel's twin, a Scroll's other
 * revision). The same Scrolls, under the same review gate, as `ReadScrollSourcePages`. Stored research text only:
 * nothing is fetched. At most 24, in the order the provenance lists them; empty when nothing is known.
 */
export type ReadScrollEvidence = (scope: PersonalScopeTx, root: ContentRef) => Promise<readonly ScrollEvidenceClaim[]>;
export const READ_SCROLL_EVIDENCE = Symbol('content.readScrollEvidence');
/**
 * Port the ordering module implements: which of these Scrolls it ordered may this caller open? Content
 * asks only about assets that have an order, so everything else stays as public as it was. `on` is
 * where to read: a check made inside a personal write reads on that scope's own transaction and never
 * takes a second connection. Read without a lock; whatever changes later re-asks.
 */
export type ReadOrderAudience = (
  on: ReadOn,
  authority: PersonalAuthority,
  assetIds: readonly string[],
) => Promise<ReadonlySet<string>>;
export const READ_ORDER_AUDIENCE = Symbol('content.readOrderAudience');
/** The same port for the Scrolls ordered by a person's question (ask orders): only the person who asked may open one. */
export const READ_ASK_ORDER_AUDIENCE = Symbol('content.readAskOrderAudience');
/**
 * Which of these assets may this caller open, read, act on or see in a list: every asset that is not
 * an order, and an ordered one only if the ordering module says so. Reads on `on` (see
 * `ReadOrderAudience`). The answer is a subset of `assetIds`.
 */
export type CheckAssetAudience = (
  on: ReadOn,
  authority: PersonalAuthority,
  assetIds: readonly string[],
) => Promise<ReadonlySet<string>>;
export const CHECK_ASSET_AUDIENCE = Symbol('content.checkAssetAudience');
