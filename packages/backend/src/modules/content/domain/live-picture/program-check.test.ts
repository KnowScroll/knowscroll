import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LIVE_PROGRAM_MAX_CHARS } from '@knowscroll/scroll-model';
import { FORBIDDEN_PROGRAM_WORDS, checkLiveProgram } from './program-check.js';

const real = (name: string): string =>
  (
    JSON.parse(
      readFileSync(
        new URL(`../../../../../../scroll-model/fixtures/live-pictures/${name}.json`, import.meta.url),
        'utf8',
      ),
    ) as { code: string }
  ).code;

const reasonsOf = (program: string): readonly string[] => {
  const result = checkLiveProgram(program);
  return result.ok ? [] : result.reasons;
};

describe('the store-time check of a live program (defence in depth; the sandbox is the boundary)', () => {
  it('passes the real programs a model wrote and the prototype judged', () => {
    expect(checkLiveProgram(real('heart'))).toEqual({ ok: true });
    expect(checkLiveProgram(real('seasons'))).toEqual({ ok: true });
  });

  it('holds the same limit as the delivery’s schema and the table: 16 000 characters, no more', () => {
    expect(LIVE_PROGRAM_MAX_CHARS).toBe(16_000);
    expect(checkLiveProgram(`kit.finish(300);${' '.repeat(LIVE_PROGRAM_MAX_CHARS - 16)}`)).toEqual({ ok: true });
    expect(checkLiveProgram(`kit.finish(300);${' '.repeat(LIVE_PROGRAM_MAX_CHARS - 15)}`).ok).toBe(false);
  });

  it('names the sixteen words it refuses', () => {
    expect(FORBIDDEN_PROGRAM_WORDS).toEqual([
      'fetch',
      'XMLHttpRequest',
      'WebSocket',
      'import',
      'eval',
      'Function',
      'parent',
      'top',
      'opener',
      'location',
      'cookie',
      'localStorage',
      'sessionStorage',
      'indexedDB',
      'postMessage',
      'setInterval',
    ]);
  });

  it.each([
    ['fetch', "fetch('/v1/me');"],
    ['XMLHttpRequest', 'const x = new XMLHttpRequest();'],
    ['WebSocket', "new WebSocket('wss://x');"],
    ['import', "import('https://x/y.js');"],
    ['import', "import a from 'b';"],
    ['eval', "eval('1');"],
    ['Function', "new Function('return 1')();"],
    ['parent', 'parent.document.body;'],
    ['top', "top.location = 'https://x';"],
    ['opener', 'opener.focus();'],
    ['location', "location.href = 'https://x';"],
    ['cookie', 'const c = document.cookie;'],
    ['localStorage', "localStorage.setItem('a', '1');"],
    ['sessionStorage', "sessionStorage.getItem('a');"],
    ['indexedDB', "indexedDB.open('a');"],
    ['postMessage', "window.postMessage({}, '*');"],
    ['setInterval', 'setInterval(() => 1, 10);'],
  ])('refuses %s used as code: %s', (word, program) => {
    const reasons = reasonsOf(`const a = 1;\n${program}`);
    expect(reasons.some((reason) => reason.includes(word))).toBe(true);
    expect(reasons.join(' ')).toContain('line');
  });

  it("lets a program name its own thing top, parent, opener or location, and refuses the window's", () => {
    // one program in ten calls kit.layer('top') `top`: refusing it would send a good program back for nothing
    expect(checkLiveProgram("const top = kit.layer('top');\nkit.el('rect', {}, top);")).toEqual({ ok: true });
    expect(checkLiveProgram('function scalePart(part, top, k) { return `translate(0 ${top})`; }')).toEqual({
      ok: true,
    });
    expect(checkLiveProgram('const bars = rows.map((row, top) => ({ top, row }));')).toEqual({ ok: true });
    expect(checkLiveProgram("const back = kit.layer('back'), top = kit.layer('top'), lines = 1;")).toEqual({
      ok: true,
    });
    expect(checkLiveProgram('const { top, height } = box; return { top: top, location: 1 };')).toEqual({ ok: true });
    expect(checkLiveProgram('const bar = { top: 3, parent: 4 }; draw(bar.top, bar.parent);')).toEqual({ ok: true });
    // not its own: a bare use, or a member of the window, whatever the program declares elsewhere
    expect(reasonsOf('const x = top;')).toEqual(['uses top (line 1)']);
    expect(reasonsOf('const top = 1; window.top.focus();')).toEqual(['uses top (line 1)']);
    expect(reasonsOf('const parent = 1; self.parent.x();')).toEqual(['uses parent (line 1)']);
    expect(reasonsOf('x = a ? top : b;')).toEqual(['uses top (line 1)']);
    expect(reasonsOf('document.location = 1;')).toEqual(['uses location (line 1)']);
    expect(reasonsOf('location = "x";')).toEqual(['uses location (line 1)']);
  });

  it('refuses a name reached through a window, a call or a member', () => {
    for (const program of ['window.top.document;', 'self.parent;', 'globalThis.fetch(1);', 'const { top } = window;']) {
      expect(reasonsOf(program).length).toBeGreaterThan(0);
    }
  });

  it('refuses a forbidden word named by a string key, the one way a string reaches a name', () => {
    expect(reasonsOf("window['top'];")).toEqual(['reaches top by name']);
    expect(reasonsOf('window[ "fetch" ](1);')).toEqual(['reaches fetch by name']);
    expect(reasonsOf("const k = 'top'; kit.layer('top');")).toEqual([]);
  });

  it('lets the same words stand in a string, a comment, a template text or a label', () => {
    const program = [
      "kit.layer('top');",
      "kit.text('labels', 'Function + event', { size: 15 });",
      '// fetch, location and parent are not used here',
      '/* eval(1); import(x); */',
      'const note = `the top of ${1 + 1} fetch calls`;',
      'const q = "it\'s the location";',
    ].join('\n');
    expect(checkLiveProgram(program)).toEqual({ ok: true });
  });

  it('reads the code inside a template literal placeholder', () => {
    expect(reasonsOf('const a = `x ${fetch(1)} y`;')).toEqual(['uses fetch (line 1)']);
    expect(reasonsOf('const a = `x ${ {a: 1}.a } ${`n ${top} m`} y`;')).toEqual(['uses top (line 1)']);
  });

  it('is not fooled by a division, which is not a regular expression', () => {
    expect(reasonsOf('const a = 4 / 2; fetch(1); const b = 6 / 3;')).toEqual(['uses fetch (line 1)']);
    expect(reasonsOf('const a = (4) / 2; fetch(1); const b = c / 3;')).toEqual(['uses fetch (line 1)']);
  });

  it('reads a regular expression as text and keeps reading after it', () => {
    expect(checkLiveProgram('const r = /top|fetch/g.test(x);')).toEqual({ ok: true });
    expect(reasonsOf('const r = /a[/]b/.test(x); fetch(1);')).toEqual(['uses fetch (line 1)']);
  });

  it('refuses a name written with an escape, and a string given to setTimeout', () => {
    expect(reasonsOf('\\u0066etch(1);')).toContain('the program writes a name with an escape');
    expect(reasonsOf("setTimeout('fetch(1)', 10);")).toContain('the program hands a string to setTimeout');
    expect(checkLiveProgram("const s = '\\u2019'; setTimeout(() => 1, 10);")).toEqual({ ok: true });
  });

  it('refuses the plain forms of a loop that never ends, which the sandbox would not stop', () => {
    for (const loop of ['while (true) {}', 'while(1){ x++; }', 'for (;;) { x++; }', 'do { x++; } while (true);'])
      expect(reasonsOf(`kit.finish(300); ${loop}`)).toEqual(['the program has a loop that never ends']);
    expect(checkLiveProgram('let i = 0; while (i < 10) { i += 1; } for (let j = 0; j < 3; j += 1) {}')).toEqual({
      ok: true,
    });
    expect(checkLiveProgram("const note = 'while (true) {}'; // for (;;)")).toEqual({ ok: true });
  });

  it('refuses a program that is empty, too long, unreadable or holds a control character', () => {
    expect(reasonsOf('   ')).toEqual(['the program is empty']);
    expect(reasonsOf(`const a = '${'x'.repeat(LIVE_PROGRAM_MAX_CHARS)}';`)[0]).toContain('characters; at most 16000');
    for (const open of ["const a = 'x;", 'const a = "x\n";', '/* never closed', 'const a = `x'])
      expect(reasonsOf(open)).toContain('the program has an unfinished string, comment or template');
    expect(reasonsOf('const a = 1;\u0000')).toContain('the program holds a control character');
  });

  it('reports each reason once and never quotes the program', () => {
    const reasons = reasonsOf("fetch('https://secret.example/a'); fetch(2);");
    expect(reasons).toEqual(['uses fetch (line 1)']);
    expect(reasons.join('')).not.toContain('secret');
  });
});
