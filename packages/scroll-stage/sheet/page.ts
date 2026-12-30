import {
  isThingName,
  pictureAt,
  prepareStaging,
  STAGE_WIDTH,
  THINGS_HEIGHT,
  Staging,
  THINGS,
  LIGHTS,
  type Light,
  type PlaceName,
  type ThingName,
} from '@knowscroll/scroll-model/stage';
import { drawPicture } from '../src/frame/draw-picture.js';
import { CanvasPen, SpriteCache } from '../src/pen/canvas-pen.js';
import { DARK_TONES } from '../src/pen/tones.js';
import { drawGround } from '../src/places/ground.js';
import { PLACE_ART } from '../src/places/index.js';
import { PALETTES } from '../src/places/palette.js';
import { THING_ART } from '../src/things/index.js';
import { MORE_ART } from '../src/things/more.js';
import { blindSheet } from './blind.js';
import type { Cell } from './cells.js';

/** The browser side of the sheet tool: it draws many small pictures on one canvas, to be looked at together. */
const PIXELS = 2;
const ALL_ART = { ...THING_ART, ...MORE_ART };
const fonts = { display: 'Bricolage Grotesque', text: 'Instrument Sans' };
const sheetTool = (width: number, height: number) => {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  const context = image.getContext('2d');
  if (context === null) throw new Error('no canvas');
  return { context, image };
};

function show(cells: readonly Cell[], across: number, unit: number): void {
  const rows: Cell[][] = [];
  cells.forEach((cell, index) => {
    if (index % across === 0) rows.push([]);
    rows.at(-1)?.push(cell);
  });
  const GAP = 8;
  const NAME = 16;
  const heights = rows.map((row) => Math.max(...row.map((cell) => cell.height)) * unit + NAME + GAP);
  const width = Math.max(...rows.map((row) => row.reduce((total, cell) => total + cell.width * unit + GAP, GAP)));
  const height = heights.reduce((total, value) => total + value, GAP);
  const { context, image } = sheetTool(Math.ceil(width * PIXELS), Math.ceil(height * PIXELS));
  const cache = new SpriteCache({ sheet: sheetTool, fonts }, PIXELS * unit);
  const pen = new CanvasPen(context, cache, fonts);
  context.scale(PIXELS, PIXELS);
  context.fillStyle = '#6f7a80';
  context.fillRect(0, 0, width, height);
  let top = GAP;
  rows.forEach((row, line) => {
    let left = GAP;
    const foot = top + (heights[line] ?? 0) - NAME - GAP;
    for (const cell of row) {
      context.save();
      context.beginPath();
      context.rect(left, foot - cell.height * unit, cell.width * unit, cell.height * unit);
      context.clip();
      context.translate(left, foot);
      context.scale(unit, unit);
      cell.draw(pen);
      context.restore();
      context.fillStyle = '#fff';
      context.font = '11px sans-serif';
      context.textAlign = 'left';
      context.fillText(cell.name, left, foot + 12);
      left += cell.width * unit + GAP;
    }
    top += heights[line] ?? 0;
  });
  image.style.width = `${width}px`;
  image.id = 'sheet';
  document.body.replaceChildren(image);
}

const LIGHT_BEHIND = '#E6D9B8';

/** `only` asks for one look in every state; without it, the first look in every state and every other look as it starts. */
function thingCells(name: ThingName, light: Light, time: number, only?: string, signed = true): readonly Cell[] {
  const entry = THINGS[name];
  const [width, height] = entry.size;
  const margin = { x: Math.max(14, width * 0.16), below: 16, above: Math.max(14, height * 0.16) };
  const looks = only === undefined ? (entry.looks ?? ['']) : [only];
  const variants = [
    ...entry.states.map((state) => ({ state, look: looks[0] ?? '', count: entry.count?.[0] ?? 1 })),
    ...looks.slice(1).map((look) => ({ state: entry.states[0], look, count: entry.count?.[0] ?? 1 })),
    ...(entry.count === undefined ? [] : [{ state: entry.states[0], look: looks[0] ?? '', count: entry.count[1] }]),
  ];
  const first = entry.states[0];
  const between = entry.states
    .slice(1, 2)
    .map((state) => ({ state, look: looks[0] ?? '', count: entry.count?.[0] ?? 1, half: true }));
  return [...variants.map((variant) => ({ ...variant, half: false })), ...between].map((variant, index) => ({
    name: `${name} ${variant.half ? `${first}>${variant.state} half` : variant.state} ${variant.look} ${variant.count > 1 ? variant.count : ''}`,
    width: width + margin.x * 2,
    height: height + margin.above + margin.below,
    draw: (pen) => {
      pen.beginPath();
      pen.rect(0, -2000, 2000, 2000);
      pen.fill(light === 'night' ? '#212D3B' : LIGHT_BEHIND);
      pen.beginPath();
      pen.rect(0, -margin.below, 2000, margin.below);
      pen.fill('#14120D');
      // The frame of the size the catalogue promises: a drawing must fill it and not leave it.
      pen.beginPath();
      pen.rect(margin.x, -margin.below - height, width, height);
      pen.stroke('rgba(200,60,40,.5)', 0.5, [3, 3]);
      pen.save();
      pen.translate(margin.x + width / 2, -margin.below);
      ALL_ART[name](pen, {
        time,
        is: (state) =>
          variant.half ? (state === first || state === variant.state ? 0.5 : 0) : state === variant.state ? 1 : 0,
        look: variant.look,
        count: variant.count,
        sign: !signed || entry.lettering === undefined ? '' : 'HEYWOOD’S BANK'.slice(0, entry.lettering),
        thread: entry.canBeThread === true && index % 2 === 0,
        moving: entry.travels === true && index > 0 ? 1 : 0,
        travelled: 37 * index,
        detail: 1.6,
        tones: DARK_TONES,
        seed: 7 + index,
      });
      pen.restore();
    },
  }));
}

/** `person:monk` is every state of the monk, `person:monk:1` only the first cell of them. */
function askedCells(asked: string, light: Light, time: number, signed = true): readonly Cell[] {
  const [name = '', look, first] = asked.split(':');
  if (!isThingName(name)) return [];
  return thingCells(name, light, time, look, signed).slice(0, first === undefined ? undefined : Number(first));
}

function placeCell(place: PlaceName, light: Light, time: number): Cell {
  const art = PLACE_ART[place];
  const view = {
    light,
    palette: PALETTES[light],
    sky: { sun: true, moon: 'crescent' as const, risen: 1, world: true },
    pan: 60,
    time,
    above: 412,
  };
  return {
    name: `${place} ${light}`,
    width: STAGE_WIDTH,
    height: 452,
    draw: (pen) => {
      pen.beginPath();
      pen.rect(0, -452, STAGE_WIDTH, 452);
      pen.fill('#14120D');
      pen.translate(0, -40);
      pen.save();
      pen.beginPath();
      pen.rect(0, -412, STAGE_WIDTH, 413);
      pen.clip();
      art.back(pen, view);
      art.scenery?.(pen, view);
      art.front?.(pen, view);
      pen.restore();
      drawGround(pen, art.ground === 'grass' ? 'grass' : 'bare', view.palette.groundCut, view.pan);
    },
  };
}

/** A place in the Scroll, and where the reader has put the slider of a share. */
type Position = readonly [at: number, slide: number];

function stagingCells(staging: Staging, positions: readonly Position[], time: number, above: number): readonly Cell[] {
  const prepared = prepareStaging(staging);
  return positions.map(([at, slide]) => ({
    name: `at ${at}`,
    width: STAGE_WIDTH,
    height: above + 60,
    draw: (pen) => {
      pen.beginPath();
      pen.rect(0, -above - 60, STAGE_WIDTH, above + 60);
      pen.fill('#14120D');
      pen.translate(0, -60);
      // As under a title of three lines and a dek of three.
      drawPicture(pen, pictureAt(prepared, at, slide), { above, titleEnds: THINGS_HEIGHT, time, more: MORE_ART });
    },
  }));
}

export type SheetOrder =
  | {
      readonly kind: 'blind';
      readonly names: readonly string[];
      readonly light: Light;
      readonly across: number;
      readonly time: number;
      readonly from: number;
      readonly per: number;
    }
  | {
      readonly kind: 'things';
      readonly names: readonly string[];
      readonly light: Light;
      readonly across: number;
      readonly unit: number;
      readonly time: number;
    }
  | {
      readonly kind: 'places';
      readonly names: readonly string[];
      readonly across: number;
      readonly unit: number;
      readonly time: number;
    }
  | {
      readonly kind: 'staging';
      readonly staging: unknown;
      readonly positions: readonly Position[];
      readonly across: number;
      readonly unit: number;
      readonly time: number;
      readonly above: number;
    };

function order(what: SheetOrder): readonly string[] | void {
  switch (what.kind) {
    case 'blind': {
      const cells = what.names.flatMap((asked) => askedCells(asked, what.light, what.time, false));
      const sheet = blindSheet(cells, what.from, what.per);
      if (sheet.key.length > 0) show(sheet.cells, what.across, 1);
      return sheet.key;
    }
    case 'things':
      return show(
        what.names.flatMap((asked) => askedCells(asked, what.light, what.time)),
        what.across,
        what.unit,
      );
    case 'places':
      return show(
        what.names.flatMap((name) => LIGHTS.map((light) => placeCell(name as PlaceName, light, what.time))),
        what.across,
        what.unit,
      );
    case 'staging': {
      const staging = Staging.parse(what.staging);
      const beats = staging.stages.reduce((total, stage) => total + stage.beats.length, 0);
      const all = Array.from({ length: beats }, (_, index): Position => [index + 1, 0]);
      return show(
        stagingCells(staging, what.positions.length > 0 ? what.positions : all, what.time, what.above),
        what.across,
        what.unit,
      );
    }
  }
}
Object.assign(window, { order });
