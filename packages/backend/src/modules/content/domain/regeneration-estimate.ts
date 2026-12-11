/**
 * What rewriting a set of served Scrolls with the Sonnet writer would cost, worked out before anything is sent (#895, D-477).
 * Pure: no model, no network, no database. `content regenerate --only <keys> --writer anthropic --estimate` reads the facts
 * (`adapters/regeneration-facts.ts`) and prints this.
 *
 * What the estimate rests on, in order of how much it can be trusted:
 *
 * - **The MiniMax writer's real counts for the same recipe.** The job that wrote the served Scroll keeps each attempt's reported input
 *   and output tokens (the writer receipt). The same prompt, the same research and the same Scroll are asked of Sonnet, so the first
 *   attempt's input tokens and the average output tokens per attempt are the best offline guide. Two things differ and are not known
 *   offline: Sonnet's tokenizer (counts could differ by a tenth or more) and its thinking at `medium` effort (counted in the output).
 *   The `high` column allows for both, and the first real wave replaces the guess with the ledger's own numbers.
 * - **The size of the research the take would use**, when the recipe has no usable counts: a fixed prompt plus the research text over
 *   {@link CHARS_PER_TOKEN}.
 * - **Nothing**, for a recipe that has neither: {@link DEFAULT_ATTEMPT}, the size of a writer request seen on dev (about 20,000 tokens
 *   with its answer, `scroll-production.md`).
 *
 * The number of writer requests is the MiniMax take's: a Scroll that needed a repair on MiniMax is assumed to need one on Sonnet. That
 * is cautious (a stronger writer may need fewer) and it is what the cap is sized by. The support check stays on MiniMax for both
 * writers, so its requests are listed apart: they spend the MiniMax plan, not money.
 */

/** A dated price table. Prices are what the `claude-api` reference lists for the model; read them again on the provider's page before a real run. */
export interface PriceTable {
  readonly model: string;
  /** The date the prices were read, so a stale table is visible in the output. */
  readonly asOf: string;
  readonly source: string;
  readonly inputUsdPerMTok: number;
  readonly outputUsdPerMTok: number;
  /** Cache reads, for reference: the writer sends no cached prefix, so the estimate does not use it. */
  readonly cacheReadUsdPerMTok: number;
}

/** Claude Sonnet 5.5, as listed in the `claude-api` skill's model table read on 2026-12-11 (the table's own cache date is 2026-11-03). */
export const SONNET_PRICES: PriceTable = {
  model: 'claude-sonnet-5-5',
  asOf: '2026-11-03',
  source: 'claude-api skill, Current Models table: $2.00 input and $10.00 output per million tokens, cache reads $0.10',
  inputUsdPerMTok: 2,
  outputUsdPerMTok: 10,
  cacheReadUsdPerMTok: 0.1,
};

/** Characters per token for English prose in a JSON-wrapped request: the offline fallback when a recipe has no counts. */
export const CHARS_PER_TOKEN = 3.5;
/** The writer's instructions, brief and framing, in tokens: what a request holds besides the research (an assumption, used for the fallback only). */
export const FIXED_PROMPT_TOKENS = 5_000;
/** A writer request of unknown size: about 20,000 tokens with its answer (`scroll-production.md`), split as seen on dev. */
export const DEFAULT_ATTEMPT = { inputTokens: 14_000, outputTokens: 6_000 } as const;
/** The writer's requests when nothing says: the writer and one repair. */
export const DEFAULT_WRITER_REQUESTS = 2;
/** The `high` column: Sonnet's tokenizer may count more than MiniMax's, and its thinking is counted in the output. */
export const HIGH_INPUT_FACTOR = 1.3;
export const HIGH_OUTPUT_FACTOR = 1.5;
/** The support check's requests for a Scroll with no stored check: the labelled fixtures are 96 to 121 sentences, 13 a request (`library-support-v3.ts`), so 9. */
export const DEFAULT_CHECKER_REQUESTS = 9;

/** One writer attempt of the MiniMax take, as the job's receipt kept it. A count is `null` when the provider did not report it. */
export interface AttemptFacts {
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
}

/** What is known about one recipe's served Scroll and the take that wrote it. Every field is optional: the estimate says which it used. */
export interface RecipeFacts {
  readonly recipe: string;
  /** The sent attempts of the take that wrote the served Scroll, in order. */
  readonly attempts?: readonly AttemptFacts[];
  /** The characters of research the take read. */
  readonly researchChars?: number;
  /** The support check's paid requests for the served revision, over every round. */
  readonly checkerRequests?: number;
}

export type EstimateBasis = 'ledger' | 'research_size' | 'default';

/** One recipe's estimate: what a Sonnet take of it is expected to send and cost, and the `high` case. */
export interface RecipeEstimate {
  readonly recipe: string;
  /** Where the sizes came from. */
  readonly basis: EstimateBasis;
  /** Writer requests of one take (the first and its repairs). */
  readonly writerRequests: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly usd: number;
  readonly high: { readonly inputTokens: number; readonly outputTokens: number; readonly usd: number };
  /** The support check's MiniMax requests for the new revision. */
  readonly checkerRequests: number;
  /** Whether the checker's count is the stored one of the served revision (`stored`) or the default (`default`). */
  readonly checkerBasis: 'stored' | 'default';
}

const whole = (value: number): number => Math.max(0, Math.round(value));
const dollars = (inputTokens: number, outputTokens: number, prices: PriceTable): number =>
  Math.round(((inputTokens * prices.inputUsdPerMTok + outputTokens * prices.outputUsdPerMTok) / 1_000_000) * 10_000) /
  10_000;

/** The reported counts of the attempts that reported both, or `undefined` when none did. */
function reported(attempts: readonly AttemptFacts[] | undefined): readonly { input: number; output: number }[] {
  return (attempts ?? []).flatMap((attempt) =>
    attempt.inputTokens === null || attempt.outputTokens === null
      ? []
      : [{ input: attempt.inputTokens, output: attempt.outputTokens }],
  );
}

/**
 * The expected cost of one Sonnet take of a recipe. A repair resends the request and carries the answer it refused, so request `k` after
 * the first holds the first request's input plus an answer's worth of tokens.
 */
export function estimateRecipe(facts: RecipeFacts, prices: PriceTable = SONNET_PRICES): RecipeEstimate {
  const counted = reported(facts.attempts);
  const sent = facts.attempts?.length ?? 0;
  let basis: EstimateBasis = 'default';
  let firstInput: number = DEFAULT_ATTEMPT.inputTokens;
  let outputPerAttempt: number = DEFAULT_ATTEMPT.outputTokens;
  if (counted.length > 0) {
    basis = 'ledger';
    firstInput = counted[0]?.input ?? firstInput;
    outputPerAttempt = counted.reduce((sum, attempt) => sum + attempt.output, 0) / counted.length;
  } else if (facts.researchChars !== undefined && facts.researchChars > 0) {
    basis = 'research_size';
    firstInput = FIXED_PROMPT_TOKENS + facts.researchChars / CHARS_PER_TOKEN;
  }
  const writerRequests = Math.min(3, Math.max(1, sent > 0 ? sent : DEFAULT_WRITER_REQUESTS));
  const repairs = writerRequests - 1;
  const inputTokens = whole(writerRequests * firstInput + repairs * outputPerAttempt);
  const outputTokens = whole(writerRequests * outputPerAttempt);
  const highInput = whole(inputTokens * HIGH_INPUT_FACTOR);
  const highOutput = whole(outputTokens * HIGH_OUTPUT_FACTOR);
  const stored = facts.checkerRequests !== undefined && facts.checkerRequests > 0;
  return {
    recipe: facts.recipe,
    basis,
    writerRequests,
    inputTokens,
    outputTokens,
    usd: dollars(inputTokens, outputTokens, prices),
    high: { inputTokens: highInput, outputTokens: highOutput, usd: dollars(highInput, highOutput, prices) },
    checkerRequests: stored ? (facts.checkerRequests ?? DEFAULT_CHECKER_REQUESTS) : DEFAULT_CHECKER_REQUESTS,
    checkerBasis: stored ? 'stored' : 'default',
  };
}

/** The limits a rewrite meets, so the estimate can say how many days it takes. All per UTC day. */
export interface EstimateLimits {
  /** The Sonnet writer role's request cap (`KS_REASONING_ANTHROPIC_WRITER_REQUESTS_PER_DAY`), when known. */
  readonly writerRequestsPerDay?: number;
  /** The support check's request cap: the MiniMax role cap or the background share of the production scope, whichever is lower. */
  readonly checkerRequestsPerDay?: number;
}

export interface RegenerationEstimate {
  readonly prices: PriceTable;
  readonly recipes: readonly RecipeEstimate[];
  readonly totals: {
    readonly recipes: number;
    readonly writerRequests: number;
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly usd: number;
    readonly high: { readonly inputTokens: number; readonly outputTokens: number; readonly usd: number };
    /** The MiniMax support check's requests for every new revision. */
    readonly checkerRequests: number;
  };
  /** How many UTC days the rewrite needs at the limits given: the larger of the writer's and the checker's; `undefined` without limits. */
  readonly days?: { readonly writer?: number; readonly checker?: number; readonly least: number };
  /** Recipes by what their estimate rests on. */
  readonly basisCounts: Readonly<Record<EstimateBasis, number>>;
}

/** Adds the per-recipe estimates up. Pure. */
export function estimateRegeneration(
  facts: readonly RecipeFacts[],
  limits: EstimateLimits = {},
  prices: PriceTable = SONNET_PRICES,
): RegenerationEstimate {
  const recipes = facts.map((fact) => estimateRecipe(fact, prices));
  const sum = (pick: (row: RecipeEstimate) => number): number => recipes.reduce((total, row) => total + pick(row), 0);
  const writerRequests = sum((row) => row.writerRequests);
  const checkerRequests = sum((row) => row.checkerRequests);
  const days = (needed: number, perDay: number | undefined): number | undefined =>
    perDay === undefined || perDay <= 0 ? undefined : Math.max(needed === 0 ? 0 : 1, Math.ceil(needed / perDay));
  const writerDays = days(writerRequests, limits.writerRequestsPerDay);
  const checkerDays = days(checkerRequests, limits.checkerRequestsPerDay);
  const basisCounts: Record<EstimateBasis, number> = { ledger: 0, research_size: 0, default: 0 };
  for (const row of recipes) basisCounts[row.basis] += 1;
  const high = {
    inputTokens: sum((row) => row.high.inputTokens),
    outputTokens: sum((row) => row.high.outputTokens),
    usd: Math.round(sum((row) => row.high.usd) * 10_000) / 10_000,
  };
  return {
    prices,
    recipes,
    totals: {
      recipes: recipes.length,
      writerRequests,
      inputTokens: sum((row) => row.inputTokens),
      outputTokens: sum((row) => row.outputTokens),
      usd: Math.round(sum((row) => row.usd) * 10_000) / 10_000,
      high,
      checkerRequests,
    },
    ...(writerDays === undefined && checkerDays === undefined
      ? {}
      : {
          days: {
            ...(writerDays === undefined ? {} : { writer: writerDays }),
            ...(checkerDays === undefined ? {} : { checker: checkerDays }),
            least: Math.max(writerDays ?? 0, checkerDays ?? 0),
          },
        }),
    basisCounts,
  };
}
