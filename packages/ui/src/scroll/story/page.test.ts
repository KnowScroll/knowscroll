import { story } from '@knowscroll/design-tokens';
import {
  bandOf,
  groundAt,
  isAtEnd,
  pageOf,
  paragraphAt,
  positionAt,
  sameStop,
  scrolledAt,
  stepFrom,
  type PageRow,
  type PageShape,
} from './page';

const row = (height: number, kind: PageRow['kind'] = 'told'): PageRow => ({ kind, height, shares: false, card: 0 });
const phone: PageShape = { height: 692, unit: 360 / 412, beside: false, safeBottom: 0, peek: story.next.peek };
const rows = [row(114), row(38, 'short'), row(560), row(300, 'quote'), row(90), row(96, 'last')];
const shapes: readonly (readonly [string, PageShape])[] = [
  ['a small phone', phone],
  ['a tall phone', { ...phone, height: 844, unit: 390 / 412, safeBottom: 34 }],
  ['a phone on its side', { height: 390, unit: 0.71, beside: true, safeBottom: 21, peek: story.next.peek + 21 }],
  ['a wide screen', { height: 820, unit: 1.4, beside: true, safeBottom: 0, peek: 0 }],
];

describe.each(shapes)('the page on %s', (_name, shape) => {
  const page = pageOf(rows, shape);

  test('every paragraph rests after the one before has been read', () => {
    let before = 0;
    for (const { rest, leave } of page.rows) {
      expect(rest).toBeGreaterThan(before);
      expect(leave).toBeGreaterThanOrEqual(rest);
      before = leave;
    }
  });

  test('a resting paragraph is wholly on the screen, or starts at the top of its room and ends at the foot of it', () => {
    page.rows.forEach(({ wordsTop, rest, leave }, index) => {
      const { height } = rows[index]!;
      expect(wordsTop - rest).toBeGreaterThanOrEqual(0);
      expect(wordsTop + height - leave).toBeLessThanOrEqual(shape.height);
    });
  });

  test('position and scroll are each other backwards', () => {
    for (let position = 0; position <= rows.length; position += 0.25)
      expect(positionAt(page, scrolledAt(page, position))).toBeCloseTo(position, 6);
  });

  test('position never goes back while the page is read on', () => {
    let before = 0;
    for (let scrolled = 0; scrolled <= page.end; scrolled += 7) {
      const position = positionAt(page, scrolled);
      expect(position).toBeGreaterThanOrEqual(before);
      before = position;
    }
    expect(before).toBe(rows.length);
  });

  test('the page ends with the last paragraph read and the edge of the next cover in sight', () => {
    expect(page.end + shape.peek - shape.height).toBeCloseTo(page.rows.at(-1)!.leave, 6);
  });
});

test('a paragraph taller than its room keeps its picture until its last line has been read', () => {
  const page = pageOf(rows, phone);
  const tall = page.rows[2]!;
  expect(tall.leave).toBeGreaterThan(tall.rest + 100);
  expect(positionAt(page, (tall.rest + tall.leave) / 2)).toBe(3);
});

test('the ground is low on the cover, in the middle while reading and near the foot under a quotation', () => {
  const page = pageOf(rows, phone);
  expect(groundAt(page, 0, phone.height)).toBeCloseTo(0.8 * 692);
  expect(groundAt(page, 1, phone.height)).toBeCloseTo(0.52 * 692);
  expect(groundAt(page, 4, phone.height)).toBeCloseTo(0.9 * 692);
  expect(groundAt(page, 5, phone.height)).toBeCloseTo(0.52 * 692);
  expect(groundAt(page, 6, phone.height)).toBeCloseTo(0.46 * 692);
});

test('beside the words the ground does not move', () => {
  const shape = { height: 820, beside: true };
  const page = pageOf(rows, { ...phone, ...shape });
  expect(new Set([0, 1, 2.4, 4, 6].map((position) => groundAt(page, position, shape.height))).size).toBe(1);
});

test('the paragraph being read is the nearest one, and none on the cover', () => {
  expect([0, 0.49, 0.5, 1, 1.49, 1.5, 6].map(paragraphAt)).toEqual([null, null, 0, 0, 0, 1, 5]);
});

test('steps go from paragraph to paragraph, and through a tall one without jumping over a line', () => {
  const page = pageOf(rows, phone);
  const down: number[] = [];
  for (let at = 0, next = stepFrom(page, 0, 1); next !== at; at = next, next = stepFrom(page, at, 1)) down.push(next);
  const { rest, leave, stands } = page.rows[2]!;
  expect(down).toEqual(page.rows.flatMap((placed) => placed.stands));
  expect([stands[0], stands.at(-1)]).toEqual([rest, leave]);
  // No line is jumped over: every step is shorter than what is seen of the words at one time.
  const { from, to } = bandOf(rows[2]!, phone, false);
  stands.slice(1).forEach((stand, at) => expect(stand - stands[at]!).toBeLessThan(to - from));
  expect(stands.length).toBeGreaterThan(2);
  expect(stepFrom(page, down[0]!, -1)).toBe(0);
  expect(stepFrom(page, leave, -1)).toBe(stands.at(-2));
});

test('the Scroll has ended when the last of its words has been read, not when they begin', () => {
  const page = pageOf([row(114), row(900, 'last')], phone);
  const { rest, leave } = page.rows[1]!;
  expect([isAtEnd(page, 0), isAtEnd(page, rest), isAtEnd(page, leave)]).toEqual([false, false, true]);
});

test.each(['last', 'quote'] as const)(
  'the page can be read to its end, and what comes next is in sight there: %s',
  (kind) => {
    for (const [, shape] of shapes)
      for (const height of [96, 300, 700]) {
        const page = pageOf([row(114), row(height, kind)], shape);
        const furthest = page.end + shape.peek - shape.height;
        expect(furthest).toBeCloseTo(page.rows[1]!.leave, 6);
        expect(isAtEnd(page, furthest)).toBe(true);
      }
  },
);

test.each(['last', 'quote'] as const)('the last words end above the controls that stay there: %s', (kind) => {
  for (const [, shape] of shapes)
    for (const height of [96, 300, 700]) {
      const { wordsTop, leave } = pageOf([row(114), row(height, kind)], shape).rows[1]!;
      const controls = Math.max(shape.peek, shape.safeBottom) + story.controls.inset + story.controls.height;
      expect(wordsTop + height - leave).toBeLessThanOrEqual(shape.height - controls);
    }
});

test('a place to read from is found again when the page is laid for another room', () => {
  const before = pageOf(rows, phone);
  const after = pageOf(rows, { height: 390, unit: 0.7, beside: true, safeBottom: 0, peek: 92 });
  before.rows.forEach(({ rest, leave }, index) => {
    expect(sameStop(before, rest, after)).toBe(after.rows[index]!.rest);
    if (leave > rest) expect(sameStop(before, leave, after)).toBe(after.rows[index]!.leave);
  });
  expect(sameStop(before, 0, after)).toBe(0);
});

test('the picture makes room for a card, so that the whole of it is seen, and never goes away', () => {
  const card = { ...row(114 + 300), card: 300 };
  const page = pageOf([row(114), card, { ...row(114 + 900), card: 900 }], phone);
  const [plain, carded, long] = page.rows;
  expect(carded!.ground).toBeLessThan(plain!.ground);
  const { from, to } = bandOf(card, phone, false);
  expect(to - from).toBeGreaterThanOrEqual(300);
  expect(long!.ground).toBeCloseTo(story.page.ground.least * phone.height);
});
