// Writes the WOFF2 the web app serves beside each TTF the phones ship: the same font, whole, no subsetting.
// Run after changing one of these TTF files: pnpm --filter @knowscroll/design-tokens run fonts:web
import { readFile, writeFile } from 'node:fs/promises';
import { compress } from 'wawoff2';

for (const name of ['BricolageGrotesque', 'InstrumentSans', 'DMMono']) {
  const file = (extension) => new URL(`../fonts/${name}.${extension}`, import.meta.url);
  const ttf = await readFile(file('ttf'));
  const woff2 = await compress(ttf);
  await writeFile(file('woff2'), woff2);
  process.stdout.write(`${name}: ${ttf.length} -> ${woff2.length} bytes\n`);
}
