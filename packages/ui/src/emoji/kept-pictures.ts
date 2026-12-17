import { PICTURES_A_SECOND } from './picture-clock';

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
/** How long drawing may hold up the page before it gets a turn, in milliseconds. */
const AT_ONCE = 8;
/** About forty small emoji and ten big ones. */
const MOST_BYTES = 128 * 1024 * 1024;

const pageTurn = () => new Promise<void>((done) => setTimeout(done, 0));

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
  try {
    const shown = player.loadAnimation({
      container: box,
      renderer: 'canvas',
      loop: false,
      autoplay: false,
      animationData: animation,
      rendererSettings: { clearCanvas: true, dpr: 1 },
    });
    const source = box.querySelector('canvas');
    const all = Math.max(1, Math.round((shown.totalFrames / shown.frameRate) * PICTURES_A_SECOND));
    const frames = Array.from({ length: all }, (_, at) => (at / all) * shown.totalFrames).filter(
      (frame) => animation.skip?.some(([from, to]) => frame > from && frame < to) !== true,
    );
    const count = frames.length;
    const sheet = document.createElement('canvas');
    const step = edge + GAP;
    sheet.width = step * Math.min(count, IN_A_ROW);
    sheet.height = step * Math.ceil(count / IN_A_ROW);
    const pen = sheet.getContext('2d');
    if (source === null || pen === null) throw new Error('no_canvas');
    let since = performance.now();
    for (const [at, frame] of frames.entries()) {
      shown.goToAndStop(frame, true);
      const x = (at % IN_A_ROW) * step;
      const y = Math.floor(at / IN_A_ROW) * step;
      const inner = edge - 2 * RIM;
      pen.drawImage(source, RIM, RIM, inner, inner, x + RIM, y + RIM, inner, inner);
      if (performance.now() - since < AT_ONCE) continue;
      await pageTurn();
      since = performance.now();
    }
    const { rest = 0 } = animation;
    const first = Math.max(
      0,
      frames.findIndex((frame) => frame >= rest),
    );
    shown.destroy();
    const kept: KeptEmoji = {
      draw: (to, size, seconds) => {
        const at = (first + Math.round(seconds * PICTURES_A_SECOND)) % count;
        to.clearRect(0, 0, size, size);
        to.drawImage(sheet, (at % IN_A_ROW) * step, Math.floor(at / IN_A_ROW) * step, edge, edge, 0, 0, size, size);
      },
    };
    return { kept, bytes: count * edge * edge * 4 };
  } finally {
    box.remove();
  }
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

  return {
    /** Its pictures, once they are drawn, or nothing if they cannot be. Every `take` ends with a `drop`. */
    take(url: string, edge: number): Promise<KeptEmoji | undefined> {
      const name = nameOf(url, edge);
      const there = entries.get(name);
      if (there !== undefined) {
        there.shown += 1;
        // The last one asked for is the last one to go.
        entries.delete(name);
        entries.set(name, there);
        return there.work;
      }
      const loaded = Promise.all([loadPlayer(), read(url).then(unpack)]);
      const work = Promise.all([loaded, line])
        .then(([[player, animation]]) => {
          // Somebody who scrolls through all emoji passes hundreds of them.
          if (entry.shown === 0) throw new Error('not_wanted');
          return drawAll(player, animation, edge);
        })
        .then(({ kept, bytes }) => {
          entry.bytes = bytes;
          tidy();
          return kept;
        })
        .catch(() => {
          if (entries.get(name) === entry) entries.delete(name);
          return undefined;
        });
      const entry: Entry = { work, bytes: 0, shown: 1 };
      line = work;
      entries.set(name, entry);
      return work;
    },
    drop(url: string, edge: number): void {
      const entry = entries.get(nameOf(url, edge));
      if (entry !== undefined) entry.shown = Math.max(0, entry.shown - 1);
      tidy();
    },
  };
}
