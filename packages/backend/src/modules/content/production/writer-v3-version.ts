/**
 * The version of the document v3 writer's instructions and output contract: the prompt version in a stored v3 revision's
 * production record (`stored-v3.ts`, the writer plan) and the one the publication lineage (`publication-topic.ts`) expects on it.
 * v2 (D-438): the compile leaves out a link it cannot place instead of refusing the Scroll, so the writer accepts replies v1 refused.
 * v3 (D-441): a copied-passage finding names the part of the item and quotes the research's words in the repair notes (also for a reply
 * the shape refused), and the instructions say that a chart always has its "marks".
 * v4 (D-444): an `authoring_number_not_in_evidence` finding says in the repair notes where the figure is (a passage to cite, how a cited
 * passage writes it, or that it is in none; also for a reply the shape refused), a copy note lists up to four runs of a place, and the
 * instructions say that a picture's short texts are the writer's own words and how a figure that ends a range is read.
 * v5 (D-445): a refusal that only has copies left after the first repair gets a second repair (the roles' `secondRepairOnlyFor`), the repair notes' headers and the
 * instructions say a repair changes only the parts its notes name and returns every other item and picture exactly as it was.
 * v6 (D-484): the instructions gain a SUPPORT rule (write only what a cited passage says; a connecting sentence adds no fact; no definition, frequency or
 * advice a passage does not give), and the writer stage checks the draft against its passages and sends the unsupported sentences back once.
 * v7 (D-484, amended): the SUPPORT rule asks for what a cited passage means, in the writer's own words and sentence shape, and says that nine or more words
 * in a row that match a passage are refused; its first form ("write only what a cited passage says") made the Sonnet writer copy the research.
 * The role's own version (`scroll-writer-v3a.v6`, since the amendment of D-484) is different on purpose: it names the arm in the attempt ledger and the
 * contract of its instructions, hints and schema (it moved with this version, because those changed); the attempts of a take are told
 * apart by the run's policy version.
 * `versions.test.ts` pairs this string with `SCROLL_PRODUCTION_V3_VERSION`, so a new writer cannot reuse the old writer's takes. A production
 * version may also move without a new writer, when the plan changes (D-450, D-452: `.v6` and `.v7` run this same `.v5` writer).
 * Kept in a module of its own so the production versions and the lineage can name it without loading the writer.
 */
export const WRITER_V3_PROMPT_VERSION = 'scroll-writer-v3.v7';

/** The prompt version of the writer that ran under `scroll-production-v3.v1`: the revisions it wrote (the first five on dev) still name it. */
export const WRITER_V3_PROMPT_VERSION_V1 = 'scroll-writer-v3.v1';

/** The prompt version of the writer that ran under `scroll-production-v3.v2` (D-438): the revisions it wrote still name it. */
export const WRITER_V3_PROMPT_VERSION_V2 = 'scroll-writer-v3.v2';

/** The prompt version of the writer that ran under `scroll-production-v3.v3` (D-441): the revisions it wrote still name it. */
export const WRITER_V3_PROMPT_VERSION_V3 = 'scroll-writer-v3.v3';

/** The prompt version of the writer that ran under `scroll-production-v3.v4` (D-444): the revisions it wrote still name it. */
export const WRITER_V3_PROMPT_VERSION_V4 = 'scroll-writer-v3.v4';

/**
 * The prompt version of the writer that ran under `scroll-production-v3.v5` (D-445), `.v6` (D-450) and `.v7` (D-452; `.v6` and `.v7` are plan
 * changes, not writer changes), and under `.v7.sonnet`: the revisions it wrote still name it. The writer after it is {@link WRITER_V3_PROMPT_VERSION_V6} (D-484).
 */
export const WRITER_V3_PROMPT_VERSION_V5 = 'scroll-writer-v3.v5';

/**
 * The prompt version of the writer that ran under `scroll-production-v3.v8` and `.v8.sonnet` (D-484): the revisions it wrote still name it. The current
 * writer is the next one (D-484, amended).
 */
export const WRITER_V3_PROMPT_VERSION_V6 = 'scroll-writer-v3.v6';
