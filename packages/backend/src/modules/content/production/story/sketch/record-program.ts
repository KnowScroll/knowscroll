import { z } from 'zod';

/**
 * A command of the program: its name, the place in the program that gave it, and what it was told. `set` is a property that was given a value.
 */
const Told = z.union([z.number(), z.string().max(100), z.boolean(), z.null(), z.array(z.number()).max(20)]);
const Command = z.tuple([z.string(), z.string().max(200)], Told);
export type Command = z.infer<typeof Command>;
/** What came of running a program: the commands of each picture, or why there are none. */
export const Recorded = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('drawn'), pictures: z.array(z.array(Command)) }),
  z.object({ kind: z.literal('stopped'), why: z.string().max(300) }),
]);
export type Recorded = z.infer<typeof Recorded>;

/** What a program may use of a canvas. Anything else is not there, and the program stops with an error that says so. */
export const CANVAS = {
  marks: ['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText'],
  commands: [
    'save',
    'restore',
    'translate',
    'rotate',
    'scale',
    'beginPath',
    'moveTo',
    'lineTo',
    'quadraticCurveTo',
    'bezierCurveTo',
    'arc',
    'ellipse',
    'rect',
    'closePath',
    'setLineDash',
    'clearRect',
  ],
  properties: [
    'fillStyle',
    'strokeStyle',
    'lineWidth',
    'globalAlpha',
    'font',
    'textAlign',
    'textBaseline',
    'lineCap',
    'lineJoin',
  ],
  /** A program that gives more is stuck, or draws dots where a shape would do. */
  most: 20_000 as number,
} as const;

export interface RecordingOrder {
  readonly program: string;
  readonly pictures: number;
  readonly canvas: typeof CANVAS;
}

/**
 * Runs a drawing program once for each picture on a canvas that draws nothing and writes down what it is told. It is sent into a closed
 * browser as its source text, so it may use nothing from outside itself.
 *
 * Each mark remembers the place in the program that made it: the same place in the next picture makes the same part, moved.
 */
export function recordProgram({ program, pictures, canvas }: RecordingOrder): unknown {
  const oneOf = (names: readonly string[], name: string): boolean => names.includes(name);
  // What comes back is read by us and sent on to a model, so a program cannot make it as long as it likes.
  const told = (value: unknown): unknown => {
    if (typeof value === 'string') return value.slice(0, 100);
    if (Array.isArray(value)) return value.slice(0, 20).map((each) => (typeof each === 'number' ? each : 0));
    return typeof value === 'number' || typeof value === 'boolean' ? value : null;
  };
  const placeInProgram = (): string => {
    const lines = (new Error().stack ?? '').split('\n').filter((line) => line.includes('<anonymous>'));
    return lines
      .map((line) => (/(\d+:\d+)\)?$/u.exec(line) ?? ['', ''])[1])
      .join('<')
      .slice(0, 200);
  };
  const paper = (commands: unknown[][]): object => {
    const values: Record<string, unknown> = {
      lineWidth: 1,
      globalAlpha: 1,
      fillStyle: '#000000',
      strokeStyle: '#000000',
    };
    const write = (name: string, place: string, given: readonly unknown[]): void => {
      if (commands.length >= canvas.most) throw new Error(`more than ${String(canvas.most)} commands for one picture`);
      commands.push([name, place, ...given.map(told)]);
    };
    return new Proxy(values, {
      get(_, name) {
        if (typeof name !== 'string') return undefined;
        if (oneOf(canvas.properties, name)) return values[name];
        const isMark = oneOf(canvas.marks, name);
        if (!isMark && !oneOf(canvas.commands, name))
          throw new Error(`ctx.${name} is not there; use only what the rules list`);
        return (...given: unknown[]) => {
          write(name, isMark ? placeInProgram() : '', given);
        };
      },
      set(_, name, value) {
        if (typeof name !== 'string' || !oneOf(canvas.properties, name))
          throw new Error(`ctx.${String(name)} is not there; use only what the rules list`);
        values[name] = value;
        write('set', '', [name, value]);
        return true;
      },
    });
  };
  try {
    // The program of a model, in a browser that reaches nothing and is closed afterwards. This is the one place that runs it.
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- see above
    const draw: unknown = new Function(`${program}\n;return typeof draw === 'function' ? draw : null`)();
    if (typeof draw !== 'function') return { kind: 'stopped', why: 'there is no function called draw' };
    const all: unknown[][][] = [];
    for (let picture = 0; picture < pictures; picture += 1) {
      const commands: unknown[][] = [];
      (draw as (ctx: object, picture: number) => void)(paper(commands), picture);
      all.push(commands);
    }
    return { kind: 'drawn', pictures: all };
  } catch (error) {
    return { kind: 'stopped', why: error instanceof Error ? error.message.slice(0, 300) : 'it stops with an error' };
  }
}
