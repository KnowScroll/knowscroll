import { describe, expect, it } from 'vitest';
import { findPagesCommand, searchLedgerCommand, searchSettleCommand } from './research-search-operator.js';

const run = async <T>(call: (print: (result: Record<string, unknown>) => void) => Promise<T>) => {
  const printed: Record<string, unknown>[] = [];
  const code = await call((result) => printed.push(result));
  return { code, printed };
};
const none = () => undefined;

/** The arguments the page search commands refuse before they open a database or send a search. */
describe('the page search operator commands refuse bad usage first', () => {
  it('find-pages needs a planet, and an empty facet is not "no facet"', async () => {
    for (const options of [
      { topic: undefined, facet: undefined, dryRun: true },
      { topic: '', facet: undefined, dryRun: false },
      { topic: 'earth.tides', facet: '', dryRun: true },
    ]) {
      const { code, printed } = await run((print) => findPagesCommand(options, print, none));
      expect(code).toBe(2);
      expect(printed).toEqual([
        { result: 'usage', usage: 'content find-pages --topic <planet id> [--facet <facet id>] [--dry-run]' },
      ]);
    }
  });

  it('search-ledger takes a UTC day, a state a search can have, and a limit of 1 to 500', async () => {
    for (const options of [
      { day: '2026-12-9', state: undefined, limit: undefined },
      { day: undefined, state: 'finished', limit: undefined },
      { day: undefined, state: undefined, limit: '0' },
      { day: undefined, state: undefined, limit: '501' },
      { day: undefined, state: undefined, limit: 'x' },
    ]) {
      const { code, printed } = await run((print) => searchLedgerCommand(options, print, none));
      expect(code).toBe(2);
      expect(printed[0]).toMatchObject({ result: 'usage' });
      expect(String(printed[0]?.['usage'])).toContain('reserved|ok|failed|unknown|written_off');
    }
  });

  it('search-settle needs the id of a search and a reason of at most 500 characters', async () => {
    for (const options of [
      { id: undefined, reason: 'looked', decidedBy: 'cli:ci' },
      { id: 'not-a-uuid', reason: 'looked', decidedBy: 'cli:ci' },
      { id: '0194d8a0-7b2e-7c3d-9e1f-123456789abc', reason: undefined, decidedBy: 'cli:ci' },
      { id: '0194d8a0-7b2e-7c3d-9e1f-123456789abc', reason: '   ', decidedBy: 'cli:ci' },
      { id: '0194d8a0-7b2e-7c3d-9e1f-123456789abc', reason: 'x'.repeat(501), decidedBy: 'cli:ci' },
    ]) {
      const { code, printed } = await run((print) => searchSettleCommand(options, print, none));
      expect(code).toBe(2);
      expect(printed).toEqual([{ result: 'usage', usage: 'content search-settle --id <search id> --reason <text>' }]);
    }
  });
});
