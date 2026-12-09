import {
  canPinHolds,
  captionRoomFor,
  FIGURE_CHIP_ROOM,
  figureHeightFor,
  holdsBeside,
  readingBandOf,
  styledFigureFits,
  styledFigureMost,
} from './essay-layout';

describe('the essay layout (folio README 5.3)', () => {
  it('sizes a figure to a share of the screen, within readable bounds, and never most of a short screen', () => {
    expect(figureHeightFor(700, false)).toBe(238);
    expect(figureHeightFor(1200, false)).toBe(300);
    expect(figureHeightFor(500, false)).toBe(190);
    expect(figureHeightFor(220, false)).toBe(165);
    expect(figureHeightFor(800, true)).toBe(352);
  });

  it('pins a hold only where the figure leaves room to read', () => {
    expect(canPinHolds(680, figureHeightFor(680, false), false, 1)).toBe(true);
    expect(canPinHolds(230, figureHeightFor(230, false), false, 1)).toBe(false);
    expect(canPinHolds(680, figureHeightFor(680, false), false, 2)).toBe(false);
    expect(canPinHolds(760, figureHeightFor(760, true), true, 1)).toBe(true);
  });

  it('measures reading in a band that starts below where a figure pins', () => {
    const band = readingBandOf(700);
    expect(band.top).toBeGreaterThan(figureHeightFor(700, false));
    expect(700 - band.top - band.bottom).toBeGreaterThan(250);
  });

  it('sets a held figure beside its beats only where the reader is wide enough for both', () => {
    expect(holdsBeside(1440)).toBe(true);
    expect(holdsBeside(720)).toBe(false);
    expect(holdsBeside(0)).toBe(false);
  });
});

describe('the room of a styled figure (the drawing and its caption)', () => {
  it('lets an inline figure take up to three quarters of the screen, less the strip its Text chip sits in', () => {
    expect(styledFigureMost(844, 'inline', false)).toBe(Math.floor(844 * 0.75) - FIGURE_CHIP_ROOM);
    expect(styledFigureMost(900, 'inline', true)).toBe(675 - FIGURE_CHIP_ROOM);
    expect(FIGURE_CHIP_ROOM).toBe(40);
  });

  it('lets a pinned figure take what canPinHolds leaves to read in: 45 % of a phone, 80 % beside the beats', () => {
    expect(styledFigureMost(844, 'held', false)).toBe(Math.floor(844 * 0.45) - FIGURE_CHIP_ROOM);
    expect(styledFigureMost(900, 'held', true)).toBe(720 - FIGURE_CHIP_ROOM);
    // and a held plate plus its chip strip always satisfies the pin rule itself
    for (const [viewport, beside] of [
      [844, false],
      [700, false],
      [900, true],
    ] as const)
      expect(canPinHolds(viewport, styledFigureMost(viewport, 'held', beside) + FIGURE_CHIP_ROOM, beside, 1)).toBe(
        true,
      );
  });

  it('puts no limit on a figure before the screen has been measured, so no drawing is judged too small too early', () => {
    expect(styledFigureMost(0, 'inline', false)).toBe(Number.POSITIVE_INFINITY);
    expect(styledFigureMost(0, 'held', true)).toBe(Number.POSITIVE_INFINITY);
  });

  it('never goes below nothing on a very short screen', () => {
    expect(styledFigureMost(50, 'held', false)).toBe(0);
  });

  it('budgets a caption by its lines (never over three) and the air round them, growing with the text size', () => {
    expect(captionRoomFor(undefined, 346)).toBe(0);
    expect(captionRoomFor('', 346)).toBe(0);
    const one = captionRoomFor('No sign, no gate', 346);
    const two = captionRoomFor('Not to scale: the real orbit is almost a circle, and so on and on', 346);
    const many = captionRoomFor('x'.repeat(120), 200);
    expect(one).toBe(22 + 16);
    expect(two).toBe(44 + 16);
    expect(many).toBe(66 + 16);
    expect(captionRoomFor('No sign, no gate', 346, 2)).toBeGreaterThan(one);
  });

  it('keeps a hold pinned only where its drawing can still be read in the room a pinned figure has', () => {
    const tall = { drawn: true, height: 360, needScale: 0.86, caption: undefined } as const;
    const short = { drawn: true, height: 220, needScale: 0.8, caption: undefined } as const;
    // a phone 844 tall: 339 px for the drawing and caption
    const most = styledFigureMost(844, 'held', false);
    expect(styledFigureFits(short, most, 38)).toBe(true);
    expect(styledFigureFits(tall, most, 0)).toBe(true); // needs 310
    expect(styledFigureFits(tall, most, 38)).toBe(false); // 339 - 38 = 301 < 310: it lies flat
    // a phone about 700 tall as the real app has it: the room is 275
    expect(styledFigureFits(short, styledFigureMost(700, 'held', false), 0)).toBe(true);
    const middling = { ...short, height: 300, needScale: 0.83 };
    expect(styledFigureFits(middling, styledFigureMost(700, 'held', false), 0)).toBe(true); // needs 249
    expect(styledFigureFits(middling, styledFigureMost(700, 'held', false), 38)).toBe(false); // 275 - 38 = 237
  });

  it("asks nothing of a picture nothing is known of, or one today's renderer draws", () => {
    expect(styledFigureFits(undefined, 100, 60)).toBe(true);
    expect(styledFigureFits({ drawn: false }, 100, 60)).toBe(true);
  });
});
