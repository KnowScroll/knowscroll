import { describe, expect, it } from 'vitest';
import { catalogueCommand } from './catalogue-operator.js';

const USAGE =
  'content catalogue sync [--dry-run] | content catalogue status | content catalogue set-question --node <id> --question <text> [--dry-run]';

async function run(options: Parameters<typeof catalogueCommand>[0]) {
  const printed: Record<string, unknown>[] = [];
  const code = await catalogueCommand(
    options,
    (result) => printed.push(result),
    () => undefined,
  );
  return { code, printed };
}

/** The arguments the catalogue command refuses before it opens a database. */
describe('the catalogue operator command refuses bad usage first', () => {
  it('knows `sync`, `status` and `set-question` and nothing else', async () => {
    for (const subcommand of [undefined, '', 'import', 'SYNC', 'retire']) {
      const { code, printed } = await run({ subcommand, dryRun: false });
      expect(code).toBe(2);
      expect(printed).toEqual([{ result: 'usage', usage: USAGE }]);
    }
  });

  it('needs both a node and a question for `set-question` (#976)', async () => {
    for (const options of [
      { node: undefined, question: 'Where does a page come from?' },
      { node: '', question: 'Where does a page come from?' },
      { node: 'computing.web-requests', question: undefined },
    ]) {
      const { code, printed } = await run({ subcommand: 'set-question', dryRun: false, ...options });
      expect(code).toBe(2);
      expect(printed).toEqual([{ result: 'usage', usage: USAGE }]);
    }
  });

  it('refuses a text that is not one short question before it opens a database, and never prints the text (#976)', async () => {
    for (const question of ['Where does a page come from.', 'Why? Why?', 'Why so?', '  Where does a page come from?']) {
      const { code, printed } = await run({
        subcommand: 'set-question',
        dryRun: true,
        node: 'computing.web-requests',
        question,
      });
      expect(code).toBe(2);
      expect(printed).toEqual([
        { command: 'content catalogue set-question', result: 'refused', refusal: 'question_shape' },
      ]);
    }
  });
});
