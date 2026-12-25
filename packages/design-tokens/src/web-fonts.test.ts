import { readFileSync } from 'node:fs';
import { compress, decompress } from 'wawoff2';
import { describe, expect, it } from 'vitest';

/** The families the web loads as WOFF2 and the phones as TTF (`scripts/build-web-fonts.mjs`). */
const families = ['BricolageGrotesque', 'InstrumentSans', 'DMMono'];

const font = (name: string) => readFileSync(new URL(`../fonts/${name}`, import.meta.url));

/** A font file's tables by tag. */
function tablesOf(file: Buffer): Map<string, Buffer> {
  return new Map(
    Array.from({ length: file.readUInt16BE(4) }, (_, i) => {
      const record = 12 + 16 * i;
      const start = file.readUInt32BE(record + 8);
      const tag = file.toString('latin1', record, record + 4);
      return [tag, file.subarray(start, start + file.readUInt32BE(record + 12))];
    }),
  );
}

const table = (tables: Map<string, Buffer>, tag: string): Buffer => {
  const found = tables.get(tag);
  if (found === undefined) throw new Error(`no ${tag} table`);
  return found;
};

/** A composite glyph without the padding after it: its components, then its instructions. */
function composite(glyph: Buffer): Buffer {
  let at = 10;
  let flags: number;
  let instructed = false;
  do {
    flags = glyph.readUInt16BE(at);
    at += 4 + (flags & 0x1 ? 4 : 2) + (flags & 0x8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
    instructed ||= (flags & 0x100) !== 0;
  } while (flags & 0x20);
  if (instructed) at += 2 + glyph.readUInt16BE(at);
  return glyph.subarray(0, at);
}

/** A simple glyph's outline: box, contour ends, instructions and every point, however its flags pack them. */
function outline(glyph: Buffer, contours: number) {
  let at = 10;
  const byte = () => glyph.readUInt8(at++);
  const word = () => {
    at += 2;
    return glyph.readUInt16BE(at - 2);
  };
  const ends = Array.from({ length: contours }, word);
  const instructed = word();
  const instructions = glyph.toString('hex', at, (at += instructed));
  const points = ends.length > 0 ? (ends.at(-1) ?? 0) + 1 : 0;
  const flags: number[] = [];
  while (flags.length < points) {
    const flag = byte();
    flags.push(flag);
    if (flag & 0x8) for (let repeats = byte(); repeats > 0; repeats--) flags.push(flag);
  }
  const axis = (short: number, same: number) => {
    let value = 0;
    return flags.map((flag) => {
      if (flag & short) value += (flag & same ? 1 : -1) * byte();
      else if (!(flag & same)) value += (word() << 16) >> 16;
      return value;
    });
  };
  const x = axis(0x2, 0x10);
  const y = axis(0x4, 0x20);
  // Bit 0 says "on the curve", bit 6 "these contours overlap": both change how the glyph is drawn.
  return { box: glyph.toString('hex', 2, 10), ends, instructions, x, y, kinds: flags.map((flag) => flag & 0x41) };
}

function glyphsOf(tables: Map<string, Buffer>) {
  const loca = table(tables, 'loca');
  const glyf = table(tables, 'glyf');
  const long = table(tables, 'head').readInt16BE(50) === 1;
  const start = (i: number) => (long ? loca.readUInt32BE(4 * i) : loca.readUInt16BE(2 * i) * 2);
  return Array.from({ length: table(tables, 'maxp').readUInt16BE(4) }, (_, i) => {
    const glyph = glyf.subarray(start(i), start(i + 1));
    if (glyph.length === 0) return 'empty';
    const contours = glyph.readInt16BE(0);
    return contours < 0 ? composite(glyph).toString('hex') : outline(glyph, contours);
  });
}

describe.each(families)('%s for the web', (name) => {
  const ttf = font(`${name}.ttf`);
  const woff2 = font(`${name}.woff2`);

  it('is what the script writes from the TTF', async () => {
    expect(woff2.equals(Buffer.from(await compress(ttf)))).toBe(true);
  });

  it('is the same font as the TTF', async () => {
    const from = tablesOf(ttf);
    const to = tablesOf(Buffer.from(await decompress(woff2)));
    // WOFF2 packs the outlines its own way and drops the empty signature a converted font cannot keep.
    const repacked = ['glyf', 'loca', 'head', 'DSIG'];
    expect([...to.keys()].sort()).toEqual([...from.keys()].filter((tag) => tag !== 'DSIG').sort());
    // Byte for byte: glyph count, advance widths, vertical metrics, characters, variable axes and their deltas, layout.
    for (const tag of from.keys()) {
      if (!repacked.includes(tag)) expect([tag, table(from, tag).equals(table(to, tag))]).toEqual([tag, true]);
    }
    // `head` differs only in the file's checksum and in the flag that says "compressed losslessly".
    const head = (tables: Map<string, Buffer>) => {
      const copy = Buffer.from(table(tables, 'head'));
      copy.writeUInt32BE(0, 8);
      copy.writeUInt16BE(copy.readUInt16BE(16) & ~0x0800, 16);
      return copy.toString('hex');
    };
    expect(head(to)).toBe(head(from));
    expect(glyphsOf(to)).toEqual(glyphsOf(from));
  });
});
