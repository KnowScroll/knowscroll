import type { Picture, PictureState } from '@knowscroll/scroll-model';
import type { CircleShape, PictureBox, PictureScene, TextShape } from '../scene';
import { RECEDED } from './common';
import { layoutPicture } from '.';
import { layoutList, SKETCH_NOTE, type ListedPicture } from './list';
import {
  boundsOverlap,
  hasUniqueKeys,
  keysOf,
  overlappingTexts,
  shapesOutside,
  TEST_BOXES,
  TEXT_SCALES,
  textBounds,
} from './scene-check';

/** `count` things, each named with a label of `length` characters at most (the most the contract allows is 40). */
const named = (prefix: string, count: number, length: number) =>
  Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${index + 1}`,
    label: `${prefix} ${index + 1} ${'long label '.repeat(5)}`.slice(0, length).trim(),
    note: `The note of ${prefix} ${index + 1}.`,
  }));

function curve(items: number, length: number): ListedPicture {
  return {
    id: 'fig',
    kind: 'curve',
    title: 'A curve',
    x: { label: 'Step size' },
    y: { label: 'Loss' },
    curves: [{ id: 'main', shape: 'bowl' }],
    items: named('point', items, length).map((item, index) => ({ ...item, at: index % 11 })),
    lines: [{ id: 'floor', axis: 'y', at: 3, label: 'the floor' }],
    reveal: 'all',
  };
}

function scatter(items: number, length: number): ListedPicture {
  return {
    id: 'fig',
    kind: 'scatter',
    title: 'A scatter',
    x: { label: 'Temperature', low: 'hotter', high: 'cooler' },
    y: { label: 'Brightness' },
    groups: [{ id: 'band', at: { x: 5, y: 5 }, extent: 'large', form: 'band', count: 20 }],
    items: named('cloud', items, length).map((item) => ({ ...item, group: 'band' })),
  };
}

function timeline(items: number, length: number, dated: boolean): ListedPicture {
  return {
    id: 'fig',
    kind: 'timeline',
    title: 'A timeline',
    ...(dated ? { axis: { from: '1000', to: '1900' } } : {}),
    items: named('event', items, length).map((item, index) =>
      dated ? { ...item, at: String(1000 + index * 100) } : { ...item, length: 'short' as const },
    ),
  };
}

function links(count: number, length: number): ListedPicture {
  const nodes = named('node', Math.min(12, Math.max(2, count)), length).map((node, index) => ({
    ...node,
    group: index % 2,
  }));
  return {
    id: 'fig',
    kind: 'links',
    title: 'A network',
    layout: 'columns',
    nodes,
    links: Array.from({ length: count }, (_, index) => ({
      id: `link-${index + 1}`,
      from: nodes[(index * 2) % nodes.length]?.id ?? 'node-1',
      to: nodes[(index * 2 + 1) % nodes.length]?.id ?? 'node-2',
    })),
  };
}

function slots(frames: number, length: number): ListedPicture {
  return {
    id: 'fig',
    kind: 'slots',
    title: 'Slots',
    layout: 'stack',
    frames: named('frame', frames, length).map((frame) => ({
      id: frame.id,
      label: frame.label,
      cells: [{ value: 'a' }, { value: 'b' }, { value: 'c' }],
    })),
  };
}

function exchange(messages: number, length: number): ListedPicture {
  return {
    id: 'fig',
    kind: 'exchange',
    title: 'An exchange',
    parties: [
      { id: 'you', label: 'You' },
      { id: 'them', label: 'Them' },
    ],
    messages: named('message', messages, length).map(({ id, label }) => ({ id, from: 'you', to: 'them', label })),
  };
}

function amounts(flows: number, length: number): ListedPicture {
  return {
    id: 'fig',
    kind: 'amounts',
    title: 'Amounts',
    nodes: [
      { id: 'one', label: 'One' },
      { id: 'two', label: 'Two' },
    ],
    flows: named('flow', flows, length).map(({ id, label }) => ({ id, from: 'one', to: 'two', label, size: 2 })),
  };
}

/** The most items each kind has, with the longest labels the contract allows, and the usual case. */
const SAMPLES: readonly { readonly name: string; readonly picture: ListedPicture }[] = [
  { name: 'curve, 6 items', picture: curve(6, 40) },
  { name: 'curve, 1 item', picture: curve(1, 12) },
  { name: 'scatter, 6 items', picture: scatter(6, 40) },
  { name: 'timeline, 7 items, dated', picture: timeline(7, 40, true) },
  { name: 'timeline, 2 items, undated', picture: timeline(2, 12, false) },
  { name: 'links, 16 links', picture: links(16, 40) },
  { name: 'links, 3 links', picture: links(3, 14) },
  { name: 'slots, 6 frames', picture: slots(6, 40) },
  { name: 'exchange, 6 messages', picture: exchange(6, 40) },
  { name: 'amounts, 8 flows', picture: amounts(8, 40) },
  { name: 'amounts, 2 flows', picture: amounts(2, 20) },
];

const boxOf = (size: Omit<PictureBox, 'textScale'>, textScale: number): PictureBox => ({ ...size, textScale });
const textsOf = (scene: PictureScene): TextShape[] =>
  scene.shapes.filter((shape): shape is TextShape => shape.type === 'text');
const circlesOf = (scene: PictureScene): CircleShape[] =>
  scene.shapes.filter((shape): shape is CircleShape => shape.type === 'circle');
const labelOf = (scene: PictureScene, id: string): TextShape => {
  const found = textsOf(scene).find((shape) => shape.key === `${id}-label`);
  if (found === undefined) throw new Error(`no label ${id}`);
  return found;
};

const CASES = TEST_BOXES.flatMap((size) =>
  TEXT_SCALES.flatMap((scale) =>
    SAMPLES.map((sample) => ({
      size,
      scale,
      sample,
      name: `${sample.name} in ${size.width}x${size.height} at ${scale * 100}%`,
    })),
  ),
);

describe('layoutList, the classic drawing of the kinds added in #895', () => {
  describe.each(CASES)('$name', ({ size, scale, sample }) => {
    const scene = layoutList(sample.picture, {}, boxOf(size, scale));

    it('keeps every shape inside the box', () => {
      expect(shapesOutside(scene)).toEqual([]);
    });

    it('never lets two texts overlap, the sketch note included', () => {
      expect(overlappingTexts(scene)).toEqual([]);
    });

    it('draws a marker and a label for every item, and has unique keys', () => {
      expect(hasUniqueKeys(scene)).toBe(true);
      expect(circlesOf(scene).length).toBe(textsOf(scene).filter((shape) => shape.key.endsWith('-label')).length);
      expect(circlesOf(scene).length).toBeGreaterThan(0);
    });

    it('keeps its text at a size a person can read, or says so when it cannot', () => {
      for (const text of textsOf(scene)) expect(text.size).toBeGreaterThanOrEqual(7);
    });

    it('keeps each marker clear of the labels', () => {
      const labels = textsOf(scene).filter((shape) => shape.key.endsWith('-label'));
      for (const marker of circlesOf(scene)) {
        const box = {
          left: marker.cx - marker.r,
          right: marker.cx + marker.r,
          top: marker.cy - marker.r,
          bottom: marker.cy + marker.r,
        };
        for (const label of labels) expect(boundsOverlap(box, textBounds(label))).toBe(false);
      }
    });
  });

  it('keeps every shape inside the box and every label clear of another also at a very small box and big text', () => {
    for (const sample of SAMPLES) {
      const scene = layoutList(sample.picture, {}, boxOf({ width: 220, height: 100 }, 2));
      expect(shapesOutside(scene)).toEqual([]);
      expect(overlappingTexts(scene)).toEqual([]);
    }
  });

  describe('the state', () => {
    const picture = curve(4, 20);
    const box = boxOf({ width: 390, height: 287 }, 1);
    const at = (state: PictureState): PictureScene => layoutList(picture, state, box);

    it('keeps the same shapes in every state, so a glide finds each in both scenes', () => {
      const all = keysOf(at({}));
      expect(keysOf(at({ upTo: 1 }))).toEqual(all);
      expect(keysOf(at({ upTo: 2, lit: ['point-2'] }))).toEqual(all);
    });

    it('draws what upTo has not reached at opacity 0, and the rest in full', () => {
      const scene = at({ upTo: 2 });
      expect(labelOf(scene, 'point-1').opacity).toBe(1);
      expect(labelOf(scene, 'point-2').opacity).toBe(1);
      expect(labelOf(scene, 'point-3').opacity).toBe(0);
      expect(circlesOf(scene).find((shape) => shape.key === 'point-4-mark')?.opacity).toBe(0);
    });

    it('marks the lit item in the mark colour and bold, and lets the rest recede', () => {
      const scene = at({ lit: ['point-2'] });
      const mark = circlesOf(scene).find((shape) => shape.key === 'point-2-mark');
      expect(mark?.fill).toBe('mark');
      expect(labelOf(scene, 'point-2')).toMatchObject({ weight: 'bold', opacity: 1 });
      expect(labelOf(scene, 'point-1')).toMatchObject({ weight: 'regular', opacity: RECEDED });
    });

    it('gives each marker its part, so a phrase that names an item pulses it', () => {
      for (const marker of circlesOf(at({}))) expect(marker.part).toMatch(/^point-\d$/u);
    });

    it('does not let a lit part that is no item (a curve, a line) make every item recede', () => {
      const scene = at({ lit: ['main'] });
      for (const id of ['point-1', 'point-2', 'point-3', 'point-4']) expect(labelOf(scene, id).opacity).toBe(1);
    });

    it('draws a tone as the marker of an item that is not lit', () => {
      const warm = amounts(2, 20);
      const withTone =
        warm.kind === 'amounts'
          ? { ...warm, flows: warm.flows.map((flow) => ({ ...flow, tone: 'warm' as const })) }
          : warm;
      expect(circlesOf(layoutList(withTone, {}, box))[0]?.fill).toBe('warm');
    });
  });

  describe('the words', () => {
    const box = boxOf({ width: 390, height: 287 }, 1);

    it('draws the picture’s own words for each kind: a link as "A to B", a message as "A to B: label"', () => {
      const texts = (picture: ListedPicture) =>
        textsOf(layoutList(picture, {}, box)).map((shape) => shape.lines.join(' '));
      expect(texts(links(3, 7))).toContain('node 1 to node 2');
      expect(texts(exchange(1, 9))).toContain('You to Them: message 1');
      expect(texts(timeline(2, 7, true))).toContain('event 1');
    });

    it('says a kind that is a sketch is one, once, and a kind that is not says nothing', () => {
      const notes = (picture: ListedPicture) =>
        textsOf(layoutList(picture, {}, box)).filter((shape) => shape.lines.join(' ') === SKETCH_NOTE);
      expect(notes(curve(3, 12))).toHaveLength(1);
      expect(notes(scatter(3, 12))).toHaveLength(1);
      expect(notes(timeline(3, 12, false))).toHaveLength(1);
      expect(notes(timeline(3, 12, true))).toHaveLength(0);
      expect(notes(links(3, 12))).toHaveLength(0);
      expect(notes(exchange(3, 12))).toHaveLength(0);
      expect(notes(slots(3, 12))).toHaveLength(0);
      expect(notes(amounts(3, 12))).toHaveLength(1);
      const note = notes(curve(3, 12))[0];
      expect(note).toMatchObject({ family: 'mono', fill: 'ink2', opacity: 1 });
    });

    it('takes a picture of a figure amounts with values as no sketch', () => {
      const figures: ListedPicture = {
        id: 'fig',
        kind: 'amounts',
        title: 'Amounts',
        unit: 'TWh',
        nodes: [
          { id: 'one', label: 'One' },
          { id: 'two', label: 'Two' },
        ],
        flows: [
          { id: 'first', to: 'one', value: '5' },
          { id: 'second', from: 'one', to: 'two', value: '3' },
        ],
      };
      expect(textsOf(layoutList(figures, {}, box)).some((shape) => shape.lines.join(' ') === SKETCH_NOTE)).toBe(false);
    });
  });

  describe('through layoutPicture, with its caption', () => {
    const picture: Picture = { ...curve(5, 30), caption: 'Schematic, after the 1855 map: a sketch of the idea' };
    it.each(TEST_BOXES.flatMap((size) => TEXT_SCALES.map((scale) => ({ size, scale }))))(
      'keeps the list and the caption inside the box without overlap at $size.width x $size.height, text $scale',
      ({ size, scale }) => {
        const scene = layoutPicture(picture, {}, boxOf(size, scale));
        expect(shapesOutside(scene)).toEqual([]);
        expect(overlappingTexts(scene)).toEqual([]);
        expect(textsOf(scene).some((shape) => shape.key === 'caption')).toBe(true);
      },
    );
  });
});
