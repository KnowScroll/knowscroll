import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIVE_PICTURE_KIT_VERSION } from '@knowscroll/scroll-model';

/**
 * The static files of the live code frame (`apps/client/public/live-frame.html` and `live-frame.js`, #895, D-480) and the constants
 * that name their pen. The pen is the prototype's `kit.js`, byte for byte (the programs a model writes were checked against exactly it),
 * and the frame page runs under a policy with no inline script, so these tests hold the pieces to one another and to the policy.
 */
const read = (name: string): string => readFileSync(join(__dirname, '../public', name), 'utf8');
const script = read('live-frame.js');
const html = read('live-frame.html');
/** The page without its comments (one explains how the app frames it). */
const markup = html.replace(/<!--[\s\S]*?-->/gu, '');

const BEGIN =
  '// ---- BEGIN KIT (kit.js, step 7 round 6) -----------------------------------------------------------------------------------\n';
const END = '// ---- END KIT';

describe('the live code frame script', () => {
  it('carries the pen version the programs are stored under, so a program is run only by the pen it was checked against', () => {
    expect(/^const KIT_VERSION = '([^']+)';$/mu.exec(script)?.[1]).toBe(LIVE_PICTURE_KIT_VERSION);
  });

  it('holds the prototype’s pen unchanged: the section between its markers hashes to the recorded sha256', () => {
    const pen = script.slice(script.indexOf(BEGIN) + BEGIN.length, script.indexOf(END));
    expect(pen.length).toBeGreaterThan(30_000);
    expect(createHash('sha256').update(pen).digest('hex')).toBe(
      /^const KIT_SHA256 = '([0-9a-f]{64})';$/mu.exec(script)?.[1],
    );
    // The pen is what the programs call: these are the calls the model is taught.
    for (const call of [
      'k.part =',
      'k.label =',
      'k.follow =',
      'k.drag =',
      'k.tap =',
      'k.animate =',
      'k.finish =',
      'window.MIX = KIT',
    ])
      expect(pen).toContain(call);
  });

  it('runs a program only through new Function and the five names the prototype gave it, and listens only to its parent', () => {
    expect(script).toContain("new Function('svg', 'kit', 'MIX', 'onState', 'setNow', program)");
    expect(script).toContain('if (event.source !== host) return;');
    expect(script).not.toMatch(/\beval\s*\(/u);
    // It reaches out in one way only: to its parent, with plain data.
    expect(script.match(/\bfetch\s*\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB/gu)).toBeNull();
  });
});

describe('the live code frame page', () => {
  it('loads the script from its own origin and has no inline script, which its policy would refuse', () => {
    const scripts = [...markup.matchAll(/<script\b[^>]*>/gu)].map((match) => match[0]);
    expect(scripts).toEqual(['<script src="live-frame.js">']);
    expect(markup).not.toMatch(/<script\b(?![^>]*\bsrc=)[^>]*>/u);
    expect(markup).not.toMatch(/\son[a-z]+\s*=/u);
    expect(markup).toContain('id="s"');
  });

  it('asks for nothing from anywhere else: no link, image, font, frame or form', () => {
    expect(markup).not.toMatch(/<(link|img|iframe|form|object|embed|base)\b/iu);
    // (the svg's `xmlns` names a namespace, never a request)
    expect(markup.replace(/xmlns="[^"]*"/gu, '')).not.toMatch(/https?:\/\//u);
  });
});
