#!/usr/bin/env node
/**
 * Fetches Google's moving emoji (Noto animated emoji, CC BY 4.0) and writes them the way the app needs them. Run by hand,
 * only to take a newer set: `node scripts/emoji/fetch-moving.mjs`. It needs Google Chrome on this computer.
 *
 * For each: names that nothing reads are dropped and numbers rounded to a thousandth, and `rest` is added, the picture
 * shown while nothing moves. Many begin half empty, so that is the one most like Google's own still emoji. `skip` is added
 * where an emoji flies out of its picture and stays away: played again and again it would be gone half the time. They are kept
 * packed (gzip): 9 MB instead of 64 MB in every checkout and release. The name says `.bin`, so that no server on the way
 * takes it on itself to unpack them.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const client = createRequire(join(root, 'apps/client/package.json'));
const { chromium } = client('@playwright/test');
const ui = createRequire(join(root, 'packages/ui/package.json'));
const player = readFileSync(ui.resolve('lottie-web/build/player/lottie_light_canvas.min.js'), 'utf8');
const LIST = 'https://googlefonts.github.io/noto-emoji-animation/data/api.json';
const FILES = 'https://fonts.gstatic.com/s/e/notoemoji/latest';
const out = join(root, 'apps/client/public/assets/emoji/google-1');

/** A file, or nothing where Google lists an emoji and has no file for it (© and ®). */
async function get(url, as) {
  for (let tries = 1; ; tries += 1) {
    try {
      const answer = await fetch(url);
      if (answer.status === 404) return undefined;
      if (!answer.ok) throw new Error(`${String(answer.status)} ${url}`);
      return await answer[as]();
    } catch (error) {
      if (tries === 4) throw error;
      await new Promise((again) => setTimeout(again, tries * 1000));
    }
  }
}

const UNREAD = new Set(['nm', 'mn', 'cl', 'ln', 'meta']);
function lean(value) {
  if (typeof value === 'number') return Math.round(value * 1000) / 1000;
  if (Array.isArray(value)) return value.map(lean);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !UNREAD.has(key))
      .map(([key, inner]) => [key, lean(inner)]),
  );
}

/**
 * In 29 of them a formula says "this shape is that other one". The light player has no formulas, so the shape is copied. It needs
 * the names, so this comes before they are dropped.
 */
function copyShapes(animation) {
  const named = (list, name) => list?.find(({ nm }) => nm === name);
  const unknown = [];
  const read = (value, layer, layers) => {
    if (value === null || typeof value !== 'object') return;
    if (typeof value.x === 'string' && 'k' in value) {
      const [, other, group, shape] =
        /thisComp\.layer\('(.+?)'\)\.content\('(.+?)'\)\.content\('(.+?)'\)\.path;/u.exec(value.x) ?? [];
      const turn = /= content\('(.+?)'\)\.transform\.rotation;/u.exec(value.x)?.[1];
      const from =
        other === undefined
          ? named(layer.shapes, turn)?.it.find(({ ty }) => ty === 'tr')?.r
          : named(named(named(layers, other)?.shapes, group)?.it, shape)?.ks;
      if (from === undefined || (typeof from.x === 'string' && from !== value)) unknown.push(value.x);
      else Object.assign(value, { a: from.a, k: from.k });
      delete value.x;
    }
    for (const inner of Object.values(value)) read(inner, layer, layers);
  };
  for (const { layers } of [animation, ...(animation.assets ?? [])])
    for (const layer of layers ?? []) read(layer, layer, layers);
  return unknown;
}

/** In the page: the picture of the animation that differs least from the still emoji, as a frame number. */
async function mostLike({ animation, still }) {
  const SIZE = 48;
  const read = (source) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    pen.drawImage(source, 0, 0, SIZE, SIZE);
    return pen.getImageData(0, 0, SIZE, SIZE).data;
  };
  const picture = new Image();
  picture.src = `data:image/svg+xml;utf8,${encodeURIComponent(still)}`;
  await picture.decode();
  const wanted = read(picture);
  const box = document.createElement('div');
  box.style.cssText = `width:${String(SIZE)}px;height:${String(SIZE)}px`;
  document.body.replaceChildren(box);
  const { lottie } = globalThis;
  const shown = lottie.loadAnimation({
    container: box,
    renderer: 'canvas',
    loop: false,
    autoplay: false,
    animationData: structuredClone(animation),
    rendererSettings: { clearCanvas: true },
  });
  const pen = box.querySelector('canvas');
  let best = { frame: 0, off: Infinity };
  const empty = [];
  for (let frame = 0; frame < shown.totalFrames; frame += 2) {
    shown.goToAndStop(frame, true);
    const has = read(pen);
    let off = 0;
    let covered = 0;
    for (let at = 0; at < has.length; at += 4) {
      const seen = has[at + 3] / 255;
      if (seen > 0.15) covered += 1;
      const asked = wanted[at + 3] / 255;
      off += Math.abs(seen - asked) * 255;
      for (let part = 0; part < 3; part += 1) off += Math.abs(has[at + part] * seen - wanted[at + part] * asked);
    }
    if (off < best.off) best = { frame, off };
    if (covered < SIZE * SIZE * 0.04) {
      if (empty.at(-1)?.[1] === frame - 2) empty.at(-1)[1] = frame;
      else empty.push([frame, frame]);
    }
  }
  const perPoint = best.off / (SIZE * SIZE * 4);
  // A tenth of a second stays at each end, so that it is seen to go and to come.
  const breath = shown.frameRate / 10;
  const last = shown.totalFrames;
  const skip = empty
    .map(([from, to]) => [from === 0 ? -1 : from + breath, to + 2 >= last ? last : to - breath].map(Math.round))
    .filter(([from, to]) => to - from > breath);
  shown.destroy();
  return { rest: best.frame, off: perPoint, skip };
}

const { icons } = await get(LIST, 'json');
icons.sort((a, b) => b.popularity - a.popularity);
const missing = [];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ deviceScaleFactor: 1 });
await page.setContent('<body></body>');
await page.evaluate(player);
let done = 0;
let bytes = 0;
const odd = [];
const formulas = [];
let skipping = 0;
const waiting = icons.map(({ codepoint }) => codepoint);
const order = [...waiting];
const next = async () => {
  for (let code = waiting.shift(); code !== undefined; code = waiting.shift()) {
    const [raw, still] = await Promise.all([
      get(`${FILES}/${code}/lottie.json`, 'json'),
      get(`${FILES}/${code}/emoji.svg`, 'text'),
    ]);
    if (raw === undefined || still === undefined) missing.push(code);
    else {
      for (const formula of copyShapes(raw)) formulas.push(`${code}: ${formula}`);
      loaded.push({ code, animation: lean(raw), still });
    }
  }
};
const loaded = [];
await Promise.all(Array.from({ length: 10 }, next));
for (const { code, animation, still } of loaded) {
  const { rest, off, skip } = await page.evaluate(mostLike, { animation, still });
  const packed = gzipSync(JSON.stringify({ ...animation, rest, ...(skip.length === 0 ? {} : { skip }) }), { level: 9 });
  writeFileSync(join(out, `${code}.bin`), packed);
  bytes += packed.length;
  done += 1;
  if (skip.length > 0) skipping += 1;
  if (off > 20) odd.push(`${code} ${off.toFixed(0)}`);
}
await browser.close();
const codes = order.filter((code) => !missing.includes(code));
writeFileSync(
  join(root, 'packages/client-core/src/emoji/moving-codes.generated.ts'),
  `// Made by scripts/emoji/fetch-moving.mjs. Not written by hand.\n/** The moving emoji we have, by the code points of each, the most used first. */\nexport const MOVING_CODES =\n  '${codes.join(' ')}';\n`,
);
console.log(`${String(done)} emoji, ${(bytes / 1e6).toFixed(1)} MB. Without a file at Google: ${missing.join(', ') || 'none'}.`);
console.log(`Out of their picture for a while: ${String(skipping)}. Formulas nobody copied: ${formulas.join(', ') || 'none'}`);
console.log(`Least like their still emoji, look at these: ${odd.join(', ') || 'none'}`);
