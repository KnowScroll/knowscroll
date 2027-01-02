// Draws a sheet of things, places or a whole staging into a picture, so that a person can look at them.
//   node sheet/sheet.mjs things person,coach out.png [--light night] [--unit 1.6] [--across 6]
//   (person:monk draws that one look in every state, person:monk:1 only the first of them)
//   node sheet/sheet.mjs places road,sea out.png
//   node sheet/sheet.mjs staging story.json out.png [--at 0,1,20:0.5] [--above 412]   (20:0.5 is the 20th beat with its slider half way)
//   node sheet/sheet.mjs blind cells.txt out [--per 25] [--across 5] [--light night]
//   (cells.txt names drawings as `things` does, one a line; writes out-01.png and on, numbered and mixed, and out-key.txt)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repository = join(here, '../../..');
const [kind, what, out, ...rest] = process.argv.slice(2);
const option = (name, otherwise) => {
  const at = rest.indexOf(`--${name}`);
  return at === -1 ? otherwise : rest[at + 1];
};
if (out === undefined) throw new Error('usage: sheet.mjs things|places|staging|blind <names or file> <out>');

// Vite comes with vitest: the package needs no bundler of its own.
const vitest = createRequire(createRequire(join(here, '../package.json')).resolve('vitest/package.json'));
const { build } = await import(pathToFileURL(vitest.resolve('vite')).href);
const { output } = await build({
  configFile: false,
  logLevel: 'error',
  root: here,
  resolve: { conditions: ['@knowscroll/source'] },
  build: { write: false, minify: false, rolldownOptions: { input: join(here, 'page.ts'), output: { format: 'iife' } } },
});
const code = output.find((file) => file.type === 'chunk').code;

const { chromium } = createRequire(join(repository, 'apps/client/package.json'))('@playwright/test');
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (error) => problems.push(error.message));
const font = (name, file) =>
  `@font-face{font-family:"${name}";font-weight:200 900;src:url(data:font/woff2;base64,${readFileSync(join(repository, 'packages/design-tokens/fonts', file)).toString('base64')})}`;
await page.setContent(
  `<style>body{margin:0}${font('Bricolage Grotesque', 'BricolageGrotesque.woff2')}${font('Instrument Sans', 'InstrumentSans.woff2')}</style><script>${code.replaceAll('</script', '<\\/script')}</script>`,
);
await page.evaluate(() =>
  Promise.all([
    globalThis.document.fonts.load('800 20px "Bricolage Grotesque"'),
    globalThis.document.fonts.load('600 20px "Instrument Sans"'),
  ]),
);
const common = {
  unit: Number(option('unit', kind === 'things' ? 1.6 : 0.7)),
  across: Number(option('across', kind === 'things' ? 7 : 6)),
  time: Number(option('time', 1.3)),
};
const order =
  kind === 'staging'
    ? {
        kind,
        staging: JSON.parse(readFileSync(what, 'utf8')),
        positions: option('at', '')
          .split(',')
          .filter(Boolean)
          .map((each) => each.split(':').map(Number))
          .map(([at, slide = 0]) => [at, slide]),
        above: Number(option('above', 412)),
        ...common,
      }
    : { kind, names: what.split(','), light: option('light', 'day'), ...common };
/** Draws what `spec` says. Only a blind sheet answers: with what each of its numbers is, and with nothing when none is left. */
async function draw(spec) {
  const said = await page.evaluate((each) => globalThis.order(each), spec);
  if (problems.length > 0) throw new Error(problems.join('\n'));
  return said;
}
async function save(path) {
  await page.locator('#sheet').screenshot({ path });
  process.stdout.write(`wrote ${path}\n`);
}

if (kind === 'blind') {
  const names = readFileSync(what, 'utf8').split('\n').filter(Boolean);
  const per = Number(option('per', 25));
  const spec = { kind, names, per, light: option('light', 'day'), ...common, across: Number(option('across', 5)) };
  const key = [];
  for (let from = 0, said = await draw({ ...spec, from }); said.length > 0; said = await draw({ ...spec, from })) {
    await save(`${out}-${String(from / per + 1).padStart(2, '0')}.png`);
    key.push(...said);
    from += per;
  }
  writeFileSync(`${out}-key.txt`, `${key.join('\n')}\n`);
} else {
  await draw(order);
  await save(out);
}
await browser.close();
