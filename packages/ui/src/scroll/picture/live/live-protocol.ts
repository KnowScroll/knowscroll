import type { PictureState } from '@knowscroll/scroll-model';

/**
 * What the page and the sandboxed frame of a live code picture say to each other (#895, D-480). Pure: no DOM, no timer, no program.
 *
 * The frame runs model-written code, so **everything it sends is untrusted data** (a program can call `parent.postMessage` whatever the
 * store-time check says). `parseFrameMessage` is the one door: a message is one of five fixed shapes, every field is bounded, and
 * anything else is dropped. Nothing the frame sends is ever evaluated, written into the page as markup, or used as a URL; the words it
 * sends are drawn as plain text. What the page sends the frame is data too (the program text, the reader's place, font bytes).
 */

/** Where the frame page lives: one static file of the client export, framed with `sandbox="allow-scripts"`. */
export const LIVE_FRAME_PATH = '/live-frame.html';

/** How long a frame has to say it is ready before the picture is drawn as always. */
export const LIVE_READY_MS = 3000;

/** The most messages a frame may send in one second before it is treated as misbehaving (a real program sends a handful). */
export const LIVE_MESSAGES_PER_SECOND = 120;

/** The size a program may ask for (`kit.finish` clamps to 220 to 360): anything else is refused. */
export const LIVE_HEIGHT_RANGE = { min: 100, max: 400 } as const;

/** The longest status line and error the page takes from a frame. */
export const LIVE_NOW_MAX = 140;
export const LIVE_ERROR_MAX = 240;

/** A message of the frame to the page, once it has been checked. */
export type FrameMessage =
  | { readonly type: 'ks-hello'; readonly kitVersion: string }
  | { readonly type: 'ks-size'; readonly h: number }
  | { readonly type: 'ks-now'; readonly text: string }
  | { readonly type: 'ks-ready' }
  | { readonly type: 'ks-error'; readonly message: string };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Keys of a record, so a message with an extra key is refused rather than half-read. */
const hasOnly = (record: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean =>
  Object.keys(record).every((key) => keys.includes(key));

const KIT_VERSION = /^[a-z0-9][a-z0-9.-]{0,39}$/u;

/**
 * Checks one message of the frame. Returns the message in its fixed shape, or `undefined` for anything that is not exactly one of the
 * five: an unknown type, a missing or extra key, a value of the wrong kind, a number out of bounds, a string over its limit. A
 * status line is cut to its limit by the frame, so a longer one is not trusted either. Never throws, whatever it is given.
 */
export function parseFrameMessage(data: unknown): FrameMessage | undefined {
  if (!isRecord(data)) return undefined;
  switch (data['type']) {
    case 'ks-hello': {
      const kitVersion = data['kitVersion'];
      if (!hasOnly(data, ['type', 'kitVersion']) || typeof kitVersion !== 'string' || !KIT_VERSION.test(kitVersion))
        return undefined;
      return { type: 'ks-hello', kitVersion };
    }
    case 'ks-size': {
      const h = data['h'];
      if (!hasOnly(data, ['type', 'h']) || typeof h !== 'number' || !Number.isFinite(h)) return undefined;
      if (h < LIVE_HEIGHT_RANGE.min || h > LIVE_HEIGHT_RANGE.max) return undefined;
      return { type: 'ks-size', h: Math.round(h) };
    }
    case 'ks-now': {
      const text = data['text'];
      if (!hasOnly(data, ['type', 'text']) || typeof text !== 'string' || text.length > LIVE_NOW_MAX) return undefined;
      return { type: 'ks-now', text };
    }
    case 'ks-ready':
      return hasOnly(data, ['type']) ? { type: 'ks-ready' } : undefined;
    case 'ks-error': {
      const message = data['message'];
      if (!hasOnly(data, ['type', 'message']) || typeof message !== 'string' || message.length > LIVE_ERROR_MAX)
        return undefined;
      return { type: 'ks-error', message };
    }
    default:
      return undefined;
  }
}

/**
 * Whether a message event may be believed at all, before its data is read: it came from the frame this page made (`source`), and from
 * an opaque origin, which is the string `"null"` for a frame sandboxed without `allow-same-origin` (so a frame that somehow gained an
 * origin of its own, or a message from anywhere else, is not).
 */
export function isFromFrame(
  event: { readonly source: unknown; readonly origin: string },
  frameWindow: unknown,
): boolean {
  return frameWindow !== null && frameWindow !== undefined && event.source === frameWindow && event.origin === 'null';
}

/** Counts a frame's messages in the last second; a frame that sends more than the limit is not given another hearing. */
export function makeMessageLimiter(now: () => number, perSecond: number = LIVE_MESSAGES_PER_SECOND) {
  let windowStart = now();
  let seen = 0;
  let tripped = false;
  return (): boolean => {
    if (tripped) return false;
    const at = now();
    if (at - windowStart >= 1000) {
      windowStart = at;
      seen = 0;
    }
    seen += 1;
    if (seen > perSecond) tripped = true;
    return !tripped;
  };
}

/**
 * The reader's place as the program's `onState` receives it (the prototype's page, `look-live.js`): `beat` is the index of the state,
 * `t` how far the reader is towards the next (0 to 1, two decimals; 0 under reduced motion), `beats` how many there are, `upTo` and
 * `upToNext` the number of items reached at this state and the next (`undefined` shows everything), `lit` the parts the paragraph is
 * about, `reduced` whether the reader wants no motion.
 */
export interface LiveState {
  readonly beat: number;
  readonly t: number;
  readonly beats: number;
  readonly upTo: number | undefined;
  readonly upToNext: number | undefined;
  readonly lit: readonly string[];
  readonly reduced: boolean;
}

/**
 * The state at a position in the list of states of the picture: a whole number is a state held still, a fraction is part-way to the
 * next (`position` is the prototype's `pos`). Out-of-range positions are held at the first or last state.
 */
export function liveStateAt(states: readonly PictureState[], position: number, reduced: boolean): LiveState {
  const last = Math.max(0, states.length - 1);
  const pos = Number.isFinite(position) ? Math.min(last, Math.max(0, position)) : 0;
  const beat = Math.min(last, Math.max(0, Math.floor(pos + 1e-6)));
  const current: PictureState = states[beat] ?? {};
  const next: PictureState = states[Math.min(last, beat + 1)] ?? current;
  return {
    beat,
    t: reduced ? 0 : Math.round((pos - beat) * 100) / 100,
    beats: states.length,
    upTo: current.upTo,
    upToNext: next.upTo,
    lit: current.lit ?? [],
    reduced,
  };
}

/**
 * The positions a glide from one state to another passes through, as the page sends them: a move between neighbours is a glide from
 * one to the other; a longer jump (a control reaching a state of its own) is taken at once to the neighbour of its end and glided
 * the last step, so a program never sees a flurry of states it was not asked to show.
 */
export function glideOf(from: number, to: number): { readonly start: number; readonly end: number } {
  if (from === to) return { start: to, end: to };
  const step = to > from ? 1 : -1;
  return { start: Math.abs(to - from) > 1 ? to - step : from, end: to };
}
