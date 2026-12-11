import { PICTURE_STYLE_IDS, type PictureOfKind } from '@knowscroll/scroll-model';
import { installSvgMeasure } from '../../../../test-support/svg-measure';
import { pictureStyleOf } from '../styles';
import { drawGrid } from './grid';

installSvgMeasure();

const NS = 'http://www.w3.org/2000/svg';
type GridPicture = PictureOfKind<'grid'>;

const WORDS = [
  ['The protocol', 'http or https', 'https, not http'],
  ['The server name', 'Which site it is', 'The shop, not the blog'],
  ['The number after the colon', 'Which program answers', '8080, not 443'],
  ['Where the page sits', 'Not part of the check', 'Free to differ'],
] as const;

/** Three columns of short cells, as a real Scroll writes them (the pictures board's `authored-grid-3`). */
function gridOf(columns: number): GridPicture {
  const cols = ['What is compared', 'Why it matters', 'An example'].slice(0, columns);
  return {
    id: 'g3',
    kind: 'grid',
    title: 'What an origin check compares',
    columns: cols.map((label, j) => ({ id: `k${String(j)}`, label })),
    rows: ['Scheme', 'Host', 'Port', 'Path'].map((label, i) => ({ id: `r${String(i)}`, label })),
    cells: WORDS.flatMap((row, i) =>
      cols.map((_, j) => ({
        id: `x${String(i)}${String(j)}`,
        row: `r${String(i)}`,
        column: `k${String(j)}`,
        text: row[j]!,
      })),
    ),
  };
}

const numbersOf = (d: string): number[] => d.match(/-?\d+(?:\.\d+)?/gu)?.map(Number) ?? [];

/** The air between each cell's words and the left and right edges of its card, in plate units, and the column headings' widths. */
function airOf(columns: number, style: (typeof PICTURE_STYLE_IDS)[number]) {
  const ported = pictureStyleOf(style);
  if (ported === null) throw new Error(`${style} is not ported`);
  const svg = document.createElementNS(NS, 'svg');
  const drawing = drawGrid(svg, gridOf(columns), [{}], { style: ported, dark: false, seed: 'g3', textScale: 1 });
  const sides: number[] = [];
  for (const label of svg.querySelectorAll('text[data-own^="x"]')) {
    const own = label.getAttribute('data-own')!;
    const xs = numbersOf(svg.querySelector(`[data-part="${own}"] path`)!.getAttribute('d')!).filter(
      (_, i) => i % 2 === 0,
    );
    const box = (label as unknown as SVGGraphicsElement).getBBox();
    sides.push(box.x - Math.min(...xs), Math.max(...xs) - (box.x + box.width));
  }
  return { sides, drawing, least: Math.min(...sides) };
}

describe('a grid of three columns at the size of a phone', () => {
  it.each(PICTURE_STYLE_IDS)(
    'keeps its words off the edges of their cards in %s: at least 7 plate units either side',
    (style) => {
      // A card's edge is drawn by hand and wobbles by a unit or so, so the least the layout may leave is a little more than that.
      expect(airOf(3, style).least).toBeGreaterThanOrEqual(7);
    },
  );

  it("keeps the plate within its 220 to 360 units, so the room is the table's own and not the plate's", () => {
    for (const style of PICTURE_STYLE_IDS) {
      const { drawing } = airOf(3, style);
      expect(drawing.height).toBeGreaterThanOrEqual(220);
      expect(drawing.height).toBeLessThanOrEqual(360);
    }
  });

  it('leaves two columns as they were: their cards are wide enough already', () => {
    // The roomy settings are for three columns only: two columns keep the 6 units of padding they have always had.
    expect(airOf(2, 'ink').least).toBeLessThan(8);
  });
});
