import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ATTEMPT,
  DEFAULT_CHECKER_REQUESTS,
  DEFAULT_WRITER_REQUESTS,
  estimateRecipe,
  estimateRegeneration,
  FIXED_PROMPT_TOKENS,
  HIGH_INPUT_FACTOR,
  HIGH_OUTPUT_FACTOR,
  SONNET_PRICES,
} from './regeneration-estimate.js';

describe('the cost estimate of a Sonnet rewrite', () => {
  it('prices at the dated table: $2 and $10 per million tokens for claude-sonnet-5-5', () => {
    expect(SONNET_PRICES).toMatchObject({
      model: 'claude-sonnet-5-5',
      asOf: '2026-11-03',
      inputUsdPerMTok: 2,
      outputUsdPerMTok: 10,
    });
  });

  it('works from the MiniMax take’s real counts: the first request’s input, the average answer, and the real number of requests', () => {
    const one = estimateRecipe({
      recipe: 'seasons',
      attempts: [{ inputTokens: 14_000, outputTokens: 6_000 }],
      checkerRequests: 8,
    });
    expect(one).toMatchObject({
      basis: 'ledger',
      writerRequests: 1,
      inputTokens: 14_000,
      outputTokens: 6_000,
      usd: 0.088,
      checkerRequests: 8,
      checkerBasis: 'stored',
    });
    // A repair resends the request and carries the answer it refused.
    const repaired = estimateRecipe({
      recipe: 'tides',
      attempts: [
        { inputTokens: 14_000, outputTokens: 6_000 },
        { inputTokens: 20_000, outputTokens: 4_000 },
      ],
    });
    expect(repaired).toMatchObject({
      basis: 'ledger',
      writerRequests: 2,
      inputTokens: 2 * 14_000 + 5_000,
      outputTokens: 2 * 5_000,
      checkerRequests: DEFAULT_CHECKER_REQUESTS,
      checkerBasis: 'default',
    });
    expect(repaired.usd).toBe(
      Math.round(((repaired.inputTokens * 2 + repaired.outputTokens * 10) / 1_000_000) * 10_000) / 10_000,
    );
    // The `high` case allows for another tokenizer and for thinking counted in the output.
    expect(repaired.high.inputTokens).toBe(Math.round(repaired.inputTokens * HIGH_INPUT_FACTOR));
    expect(repaired.high.outputTokens).toBe(Math.round(repaired.outputTokens * HIGH_OUTPUT_FACTOR));
    expect(repaired.high.usd).toBeGreaterThan(repaired.usd);
  });

  it('skips attempts that reported no counts, falls back to the research size, then to the size seen on dev, and says which', () => {
    const partial = estimateRecipe({
      recipe: 'a',
      attempts: [
        { inputTokens: null, outputTokens: null },
        { inputTokens: 10_000, outputTokens: 3_000 },
      ],
    });
    expect(partial).toMatchObject({ basis: 'ledger', writerRequests: 2, inputTokens: 2 * 10_000 + 3_000 });
    const bySize = estimateRecipe({ recipe: 'b', researchChars: 35_000 });
    expect(bySize.basis).toBe('research_size');
    expect(bySize.writerRequests).toBe(DEFAULT_WRITER_REQUESTS);
    expect(bySize.inputTokens).toBeGreaterThan(2 * (FIXED_PROMPT_TOKENS + 10_000) - 1);
    const nothing = estimateRecipe({ recipe: 'c' });
    expect(nothing).toMatchObject({
      basis: 'default',
      writerRequests: DEFAULT_WRITER_REQUESTS,
      outputTokens: DEFAULT_WRITER_REQUESTS * DEFAULT_ATTEMPT.outputTokens,
    });
  });

  it('never counts more than the three requests a take may send, nor fewer than one', () => {
    const many = Array.from({ length: 9 }, () => ({ inputTokens: 1_000, outputTokens: 500 }));
    expect(estimateRecipe({ recipe: 'x', attempts: many }).writerRequests).toBe(3);
  });

  it('adds the recipes up and says how many days the caps leave it, the support check on MiniMax apart', () => {
    const estimate = estimateRegeneration(
      [
        { recipe: 'a', attempts: [{ inputTokens: 10_000, outputTokens: 5_000 }], checkerRequests: 9 },
        { recipe: 'b', attempts: [{ inputTokens: 12_000, outputTokens: 7_000 }], checkerRequests: 10 },
        { recipe: 'c' },
      ],
      { writerRequestsPerDay: 2, checkerRequestsPerDay: 10 },
    );
    expect(estimate.totals).toMatchObject({
      recipes: 3,
      writerRequests: 1 + 1 + DEFAULT_WRITER_REQUESTS,
      checkerRequests: 9 + 10 + DEFAULT_CHECKER_REQUESTS,
    });
    expect(estimate.totals.usd).toBeCloseTo(
      estimate.recipes.reduce((sum, row) => sum + row.usd, 0),
      3,
    );
    expect(estimate.basisCounts).toEqual({ ledger: 2, research_size: 0, default: 1 });
    expect(estimate.days).toEqual({ writer: 2, checker: 3, least: 3 });
    expect(estimate.prices).toBe(SONNET_PRICES);
    // No limits, no days.
    expect(estimateRegeneration([{ recipe: 'a' }]).days).toBeUndefined();
    expect(estimateRegeneration([]).totals).toMatchObject({ recipes: 0, writerRequests: 0, usd: 0 });
  });
});
