import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIVE_PICTURE_USAGE, livePictureCommand, parseTake } from './live-picture-operator.js';

const asset = '0199f0a0-0000-7000-8000-000000000002';
const base = ['content', 'live-picture'];

async function run(argv: readonly string[]) {
  const printed: Record<string, unknown>[] = [];
  // The database URL names nothing that exists: every case below ends before it is reached.
  const code = await livePictureCommand(
    argv,
    (result) => printed.push(result),
    () => undefined,
    { KS_WORLD: 'dev', DATABASE_URL: 'postgres://nobody@127.0.0.1:1/none' },
  );
  return { code, printed };
}

async function takeFile(content: string): Promise<string> {
  const file = join(await mkdtemp(join(tmpdir(), 'live-picture-')), 'take.json');
  await writeFile(file, content);
  return file;
}

describe('the live-picture operator command refuses first, with no database', () => {
  it('needs a known subcommand and exactly the options that subcommand takes', async () => {
    const put = ['--asset', asset, '--revision', '1', '--picture', 'orbit'];
    for (const argv of [
      base,
      [...base, 'mend'],
      [...base, 'put', ...put],
      [...base, 'put', '--asset', 'nope', '--revision', '1', '--picture', 'orbit', '--file', 'x.json'],
      [...base, 'put', '--asset', asset, '--revision', '0', '--picture', 'orbit', '--file', 'x.json'],
      [...base, 'put', '--asset', asset, '--revision', '1.5', '--picture', 'orbit', '--file', 'x.json'],
      [...base, 'put', '--asset', asset, '--revision', '1', '--picture', ' ', '--file', 'x.json'],
      [...base, 'put', ...put, '--file', 'x.json', '--score', '11'],
      [...base, 'put', ...put, '--file', 'x.json', '--score', 'high'],
      [...base, 'retire', ...put, '--file', 'x.json'],
      [...base, 'retire', '--asset', asset],
      [...base, 'list', '--asset', 'nope'],
      [...base, 'list', '--revision', '1'],
      [...base, 'list', '--wat'],
      ['content', 'other', 'put'],
    ]) {
      expect(await run(argv)).toEqual({ code: 2, printed: [{ result: 'usage', usage: LIVE_PICTURE_USAGE }] });
    }
  });

  it('refuses a file it cannot read, and a file that is not a take', async () => {
    const put = [...base, 'put', '--asset', asset, '--revision', '1', '--picture', 'orbit', '--file'];
    expect((await run([...put, '/nonexistent/take.json'])).printed).toEqual([
      { command: 'content live-picture put', result: 'refused', code: 'file_unreadable' },
    ]);
    for (const content of ['not json', '[]', '{"title":"x"}', '{"code":3}'])
      expect((await run([...put, await takeFile(content)])).printed).toEqual([
        { command: 'content live-picture put', result: 'refused', code: 'file_not_a_take' },
      ]);
  });

  it('refuses a program the store-time check refuses, with the reasons and without the program', async () => {
    const put = [...base, 'put', '--asset', asset, '--revision', '1', '--picture', 'orbit', '--file'];
    const file = await takeFile(JSON.stringify({ code: "fetch('https://elsewhere.example/x'); kit.finish(300);" }));
    const { code, printed } = await run([...put, file]);
    expect(code).toBe(2);
    expect(printed).toEqual([
      {
        command: 'content live-picture put',
        result: 'refused',
        code: 'program_refused',
        reasons: ['uses fetch (line 1)'],
      },
    ]);
    expect(JSON.stringify(printed)).not.toContain('elsewhere');
  });
});

describe('reading a take file', () => {
  it('keeps the program, the title and the controls of a prototype take, and drops the rest', () => {
    expect(
      parseTake(JSON.stringify({ code: 'kit.finish(300);', title: 'T', controls: 'C', plan: { figure: 'x' } })),
    ).toEqual({
      code: 'kit.finish(300);',
      title: 'T',
      controls: 'C',
    });
    expect(parseTake('{"code":"a","title":4}')).toEqual({ code: 'a' });
  });
});
