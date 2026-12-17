import { PICTURES_A_SECOND } from './picture-clock';
import { inPlainMemory } from './plain-canvas';

/** The part of lottie-web that is used here. */
export interface EmojiPlayer {
  readonly loadAnimation: (wanted: {
    readonly container: HTMLElement;
    readonly renderer: 'canvas';
    readonly loop: false;
    readonly autoplay: false;
    readonly animationData: unknown;
    readonly rendererSettings: { readonly clearCanvas: true; readonly dpr: 1 };
  }) => {
    readonly totalFrames: number;
    readonly frameRate: number;
    readonly goToAndStop: (frame: number, isFrame: true) => void;
    readonly destroy: () => void;
  };
}

/** An emoji with all its pictures drawn. */
export interface KeptEmoji {
  /** Draws the picture of this moment. At 0 seconds it is the one where the emoji is whole. */
  readonly draw: (pen: CanvasRenderingContext2D, size: number, seconds: number) => void;
}

/** The sizes pictures are kept in, in dots of the screen: in a text, alone with many, and alone. */
const EDGES = [64, 96, 160] as const;
const LARGEST = 160;
/** The smallest kept size that is sharp at this one. */
export const edgeFor = (dots: number): number => EDGES.find((edge) => edge >= dots) ?? LARGEST;

const IN_A_ROW = 10;
/** Empty dots between two pictures, or the edge of one would show at the edge of the next when it is made smaller. */
const GAP = 2;
/** The outermost dots are left off: in three of the drawings a shape ends just there, and shows as a thin line. */
const RIM = 2;
/** How long drawing may take of each picture the screen shows, in milliseconds. */
const AT_ONCE = 6;
/** About forty small emoji and ten big ones. */
const MOST_BYTES = 128 * 1024 * 1024;

/** The page is painted before more is drawn. In a tab nobody looks at it waits. */
const pagePainted = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

/** An animation as `scripts/emoji/fetch-moving.mjs` prepares it. Times are in its own frames. */
interface Animation {
  /** Where the emoji is whole. */
  readonly rest?: number;
  /** Where nothing can be seen for long, because it has flown out of the picture. */
  readonly skip?: readonly (readonly [number, number])[];
}

/** The files are packed (gzip). A server on the way may have unpacked one already. */
async function unpack(bytes: Uint8Array<ArrayBuffer>): Promise<Animation> {
  const words = new TextDecoder();
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return JSON.parse(words.decode(bytes)) as Animation;
  const { readable, writable } = new DecompressionStream('gzip');
  const writer = writable.getWriter();
  // A broken file ends the reading below with the same error.
  void writer.write(bytes).catch(() => undefined);
  void writer.close().catch(() => undefined);
  const reader = readable.getReader();
  let text = '';
  for (let part = await reader.read(); !part.done; part = await reader.read())
    text += words.decode(part.value, { stream: true });
  return JSON.parse(text + words.decode()) as Animation;
}

async function drawAll(player: EmojiPlayer, animation: Animation, edge: number) {
  const box = document.createElement('div');
  box.dataset['emojiDrawing'] = '';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = `position:fixed;left:-${String(edge * 2)}px;top:0;width:${String(edge)}px;height:${String(edge)}px;pointer-events:none`;
  document.body.append(box);
  let shown: ReturnType<EmojiPlayer['loadAnimation']> | undefined;
  try {
    const playing = inPlainMemory(() =>
      player.loadAnimation({
        container: box,
        renderer: 'canvas',
        loop: false,
        autoplay: false,
        animationData: animation,
        rendererSettings: { clearCanvas: true, dpr: 1 },
      }),
    );
    shown = playing;
    const source = box.querySelector('canvas');
    const all = Math.max(1, Math.round((playing.totalFrames / playing.frameRate) * PICTURES_A_SECOND));
    const frames = Array.from({ length: all }, (_, at) => (at / all) * playing.totalFrames).filter(
      (frame) => animation.skip?.some(([from, to]) => frame > from && frame < to) !== true,
    );
    const step = edge + GAP;
    const sheet = document.createElement('canvas');
    sheet.width = step * Math.min(frames.length, IN_A_ROW);
    sheet.height = step * Math.ceil(frames.length / IN_A_ROW);
    const pen = sheet.getContext('2d', { willReadFrequently: true });
    if (source === null || pen === null) throw new Error('no_canvas');
    const inner = edge - 2 * RIM;
    const drawFrom = (first: number): number => {
      const since = performance.now();
      let at = first;
      do {
        playing.goToAndStop(frames[at] ?? 0, true);
        const x = (at % IN_A_ROW) * step + RIM;
        const y = Math.floor(at / IN_A_ROW) * step + RIM;
        pen.drawImage(source, RIM, RIM, inner, inner, x, y, inner, inner);
        at += 1;
      } while (at < frames.length && performance.now() - since < AT_ONCE);
      return at;
    };
    for (let at = 0; at < frames.length;) {
      const from = at;
      at = inPlainMemory(() => drawFrom(from));
      await pagePainted();
    }
    const { rest = 0 } = animation;
    const whole = Math.max(
      0,
      frames.findIndex((frame) => frame >= rest),
    );
    const kept: KeptEmoji = {
      draw: (to, size, seconds) => {
        const at = (whole + Math.round(seconds * PICTURES_A_SECOND)) % frames.length;
        const x = (at % IN_A_ROW) * step;
        const y = Math.floor(at / IN_A_ROW) * step;
        to.clearRect(0, 0, size, size);
        to.drawImage(sheet, x, y, edge, edge, 0, 0, size, size);
      },
    };
    return { kept, bytes: sheet.width * sheet.height * 4 };
  } finally {
    shown?.destroy();
    box.remove();
  }
}

/** What somebody who shows an emoji gets. They call `drop` when they show it no longer. */
interface Taken {
  /** Its pictures, once they are drawn, or nothing if they cannot be. */
  readonly pictures: Promise<KeptEmoji | undefined>;
  readonly drop: () => void;
}

interface Entry {
  readonly work: Promise<KeptEmoji | undefined>;
  bytes: number;
  shown: number;
}

/**
 * Draws each moving emoji once and keeps its pictures (D-515). Letting the player draw every picture of every emoji again
 * and again kept a browser 39 % busy with 32 of them; showing kept pictures takes 2 %. They are drawn one emoji after the
 * other, in small steps, so the page never stops. Those nobody shows any more go first when there is too much.
 */
export function createKeeper({
  loadPlayer,
  read,
  most = MOST_BYTES,
}: {
  readonly loadPlayer: () => Promise<EmojiPlayer>;
  readonly read: (url: string) => Promise<Uint8Array<ArrayBuffer>>;
  readonly most?: number;
}) {
  const entries = new Map<string, Entry>();
  let line: Promise<unknown> = Promise.resolve();
  const nameOf = (url: string, edge: number) => `${String(edge)} ${url}`;

  const tidy = () => {
    let all = [...entries.values()].reduce((sum, { bytes }) => sum + bytes, 0);
    for (const [name, entry] of entries) {
      if (all <= most) return;
      if (entry.shown > 0 || entry.bytes === 0) continue;
      entries.delete(name);
      all -= entry.bytes;
    }
  };

  /** One after the other. Those that are there are drawn first, so a slow file holds up nobody. */
  const inLine = <T>(draw: () => Promise<T>): Promise<T> => {
    const turn = line.then(draw);
    line = turn.catch(() => undefined);
    return turn;
  };
  const takenFrom = (entry: Entry): Taken => {
    entry.shown += 1;
    let holds = true;
    return {
      pictures: entry.work,
      drop: () => {
        if (holds) entry.shown -= 1;
        holds = false;
        tidy();
      },
    };
  };

  return {
    take(url: string, edge: number): Taken {
      const name = nameOf(url, edge);
      const there = entries.get(name);
      if (there !== undefined) {
        // The last one asked for is the last one to go.
        entries.delete(name);
        entries.set(name, there);
        return takenFrom(there);
      }
      const work = Promise.all([loadPlayer(), read(url).then(unpack)])
        .then(([player, animation]) =>
          inLine(() => {
            // Somebody who scrolls through all emoji passes hundreds of them.
            if (entry.shown === 0) throw new Error('not_wanted');
            return drawAll(player, animation, edge);
          }),
        )
        .then(({ kept, bytes }) => {
          entry.bytes = bytes;
          tidy();
          return kept;
        })
        .catch(() => {
          if (entries.get(name) === entry) entries.delete(name);
          return undefined;
        });
      const entry: Entry = { work, bytes: 0, shown: 0 };
      entries.set(name, entry);
      return takenFrom(entry);
    },
  };
}
