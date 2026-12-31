import { describe, expect, it } from 'vitest';
import { accessCommand, parseAccessCommand } from './access-operator.js';

const account = '0199a000-0000-7000-8000-00000000000a';

describe('operator access', () => {
  it('takes the two commands and nothing else', () => {
    expect(parseAccessCommand(['report'])).toEqual({ name: 'report' });
    expect(parseAccessCommand(['grant-admin', '--email', 'a@example.com'])).toEqual({
      name: 'grant-admin',
      who: { email: 'a@example.com' },
    });
    expect(parseAccessCommand(['grant-admin', '--account', account.toUpperCase()])).toEqual({
      name: 'grant-admin',
      who: { account },
    });
    for (const args of [
      [],
      ['grant-admin'],
      ['grant-admin', '--account', 'nobody'],
      ['grant-admin', '--account', account, '--email', 'a@example.com'],
      ['report', '--email', 'a@example.com'],
      ['report', 'more'],
      ['remove-admin', '--account', account],
      ['report', '--world', 'live'],
    ])
      expect(parseAccessCommand(args), args.join(' ')).toBeUndefined();
  });

  it('answers bad usage without opening a database', async () => {
    const printed: Record<string, unknown>[] = [];
    const status = await accessCommand(
      ['nonsense'],
      (line) => printed.push(line),
      () => undefined,
      'cli:test',
    );
    expect(status).toBe(2);
    expect(printed).toEqual([{ result: 'usage', usage: expect.stringContaining('access grant-admin') as string }]);
  });
});
