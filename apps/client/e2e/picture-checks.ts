import type { Page } from '@playwright/test';

/**
 * The checks `picture-styles.spec.ts` makes on the pictures board, installed in the page as `window.__ksChecks`
 * ({@link installPictureChecks}, before the page is opened). A sample is swept in one call from the test: a call for each
 * step at each position cost more than the checks themselves.
 */

interface Bridge {
  show(key: string, position: number): void;
}

/** What one sample's sweep saw. */
export interface Swept {
  /** The faults, each with the position it was seen at. */
  faults: { position: number; fault: string }[];
  /** How many positions were drawn and checked. */
  drawn: number;
  /** The style the drawing named at position 0; null when position 0 was not drawn. */
  style: string | null;
}

interface Checks {
  /** `ok` once the sample is drawn at the position, the reason when it fell back, false until either. */
  settled(key: string, position: number): string | false;
  sweep(key: string, states: number, width: number): Promise<Swept>;
}

type CheckedWindow = Window & { __ksChecks: Checks; __ksPictures: Bridge };

export async function installPictureChecks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const sampleRoot = (key: string) => `[data-testid="picture-sample-${key}"]`;

    const settled: Checks['settled'] = (key, position) => {
      const root = document.querySelector(sampleRoot(key));
      if (root === null) return false;
      const fell = root.querySelector('[data-ks-figure-style="fallback"]');
      if (fell !== null) return `fallback: ${fell.getAttribute('data-ks-figure-reason') ?? ''}`;
      return root.querySelector(`[data-ks-figure-at="${position}"] svg`) !== null ? 'ok' : false;
    };

    /** A stroked line of the drawing. Its points are walked only if a text comes near: walking them is the costly part. */
    const strokeOf = (el: SVGGeometryElement) => {
      const length = el.getTotalLength();
      const m = el.getScreenCTM();
      const hw = ((parseFloat(getComputedStyle(el).strokeWidth) || 1) / 2) * (m?.a ?? 1);
      let walked: [number, number][] | undefined;
      const points = (): [number, number][] => {
        if (walked !== undefined) return walked;
        walked = [];
        if (m !== null)
          for (let q = 0; q <= 60; q += 1) {
            const p = el.getPointAtLength((length * q) / 60);
            walked.push([m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f]);
          }
        return walked;
      };
      // The screen box of the line's own bounds: no point of the line is outside it.
      const b = el.getBBox();
      const corners = [
        [b.x, b.y],
        [b.x + b.width, b.y],
        [b.x, b.y + b.height],
        [b.x + b.width, b.y + b.height],
      ] as const;
      const xs = m === null ? [] : corners.map(([x, y]) => m.a * x + m.c * y + m.e);
      const ys = m === null ? [] : corners.map(([x, y]) => m.b * x + m.d * y + m.f);
      const bounds = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
      /** Whether any walked point can be within `pad` of a box: `slack` covers how the browser rounds a curve. */
      const near = (r: DOMRect, pad: number): boolean => {
        const slack = 2;
        if (length === 0) return true;
        return !(
          bounds.right < r.left - pad - slack ||
          bounds.left > r.right + pad + slack ||
          bounds.bottom < r.top - pad - slack ||
          bounds.top > r.bottom + pad + slack
        );
      };
      return { el, hw, points, near };
    };

    /** The prototype's `check-looks.cjs`, run on one sample's drawing as it is now. */
    const faultsOf = (key: string, wide: number): string[] => {
      const svg = document.querySelector(`${sampleRoot(key)} [data-ks-figure-at] svg`);
      if (!(svg instanceof SVGSVGElement)) return ['error: the drawing is not there'];
      svg.scrollIntoView({ block: 'center' });
      const sr = svg.getBoundingClientRect();
      const op = (el: Element): number => {
        let o = 1;
        for (let e: Element | null = el; e && e !== svg; e = e.parentElement) {
          const cs = getComputedStyle(e);
          o *= Number(cs.opacity);
          if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
        }
        return o;
      };
      const texts = [...svg.querySelectorAll('text')]
        .filter((t) => (t.textContent ?? '').trim() !== '' && op(t) > 0.15)
        .map((t) => ({ t, r: t.getBoundingClientRect() }));
      const out: string[] = [];
      const scale = sr.width / (svg.viewBox.baseVal.width || sr.width);
      const inter = (a: DOMRect, c: DOMRect): number =>
        Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) *
        Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top));
      const strokes = [...svg.querySelectorAll<SVGGeometryElement>('path[data-ob], line[data-ob], polyline[data-ob]')]
        .filter((el) => op(el) > 0.15 && getComputedStyle(el).stroke !== 'none')
        .map(strokeOf);
      const filledLine = (el: Element): boolean =>
        !(['path', 'line', 'polyline'].includes(el.tagName) && getComputedStyle(el).fill === 'none');
      /**
       * How far outside its box a shape can be hit, in screen px; endless when that cannot be told. A hit is on the fill,
       * which is inside the box, or on the stroke. A stroke reaches from its line no further than half its width times the
       * larger of the miter limit (a sharp corner) and √2 (a square cap), and the matrix to the screen stretches that by no
       * more than the root of the sum of the squares of a, b, c and d, however it turns, mirrors or squashes. At least 1,
       * for a stroke that does not scale with the drawing (`vector-effect`); 2 px more for rounding.
       */
      const reachOf = (el: Element): number => {
        // what a `use` draws is in a tree of its own, whose strokes cannot be read here
        if (!(el instanceof SVGGraphicsElement) || el.tagName === 'use') return Infinity;
        const m = el.getScreenCTM();
        if (m === null) return Infinity;
        const cs = getComputedStyle(el);
        // a width that is not in px is relative to something else
        const width = cs.strokeWidth.endsWith('px') ? parseFloat(cs.strokeWidth) : Infinity;
        const past = (Math.max(parseFloat(cs.strokeMiterlimit), Math.SQRT2) * width) / 2;
        const reach = past * Math.max(1, Math.hypot(m.a, m.b, m.c, m.d)) + 2;
        return Number.isFinite(reach) ? reach : Infinity;
      };
      /**
       * The parts a text could be lying on, each with its box and reach. Asking the browser what is at a point is the costly
       * part, so it is asked only for a text within reach of one of these. A point is never answered with a group around
       * the shape it hits, so the elements marked are the ones to measure.
       */
      const solids = [svg, ...svg.querySelectorAll('[data-ob]')]
        .filter((el) => el.hasAttribute('data-ob') && op(el) > 0.15 && filledLine(el))
        .map((el) => ({
          part: el.closest('[data-part]')?.getAttribute('data-part') ?? null,
          box: el.getBoundingClientRect(),
          reach: reachOf(el),
        }));
      const mayLieOnAPart = (r: DOMRect, own: string | null): boolean => {
        // a text that leaves the drawing may lie on anything on the page
        if (r.left < sr.left || r.right > sr.right || r.top < sr.top || r.bottom > sr.bottom) return true;
        return solids.some(
          ({ part, box, reach }) =>
            !(own && part === own) &&
            box.right + reach >= r.left &&
            box.left - reach <= r.right &&
            box.bottom + reach >= r.top &&
            box.top - reach <= r.bottom,
        );
      };
      texts.forEach((A, i) => {
        const label = (A.t.textContent ?? '').slice(0, 40);
        const r = A.r;
        if (r.left < sr.left - 1 || r.right > sr.right + 1 || r.top < sr.top - 1 || r.bottom > sr.bottom + 1)
          out.push(`outside: "${label}"`);
        const px = parseFloat(getComputedStyle(A.t).fontSize) * scale;
        if (wide < 600 && px < 11 - 0.01) out.push(`small: "${label}" ${px.toFixed(1)} px`);
        else if (wide < 600 && px < 13 - 0.01 && !A.t.hasAttribute('data-small'))
          out.push(`small: "${label}" ${px.toFixed(1)} px`);
        for (const B of texts.slice(i + 1)) {
          if (A.t.contains(B.t) || B.t.contains(A.t)) continue;
          if (inter(A.r, B.r) > 6) out.push(`text/text: "${label}" x "${(B.t.textContent ?? '').slice(0, 40)}"`);
        }
        const own = A.t.getAttribute('data-own');
        let hits = 0;
        let what = '';
        const columns = mayLieOnAPart(r, own) ? 9 : 0;
        for (let gx = 1; gx <= columns; gx += 1)
          for (let gy = 1; gy <= 3; gy += 1) {
            const x = r.left + (r.width * gx) / 10;
            const y = r.top + r.height * (0.25 + 0.25 * (gy - 1));
            for (const el of document.elementsFromPoint(x, y)) {
              if (!el.hasAttribute('data-ob') || op(el) <= 0.15 || !filledLine(el)) continue;
              const part = el.closest('[data-part]');
              if (own && part && part.getAttribute('data-part') === own) continue;
              hits += 1;
              what = part ? (part.getAttribute('data-part') ?? '') : el.tagName;
              break;
            }
          }
        if (hits >= 2) out.push(`text/part: "${label}" over ${what} (${hits}/27)`);
        for (const st of strokes) {
          const part = st.el.closest('[data-part]');
          if (own && part && part.getAttribute('data-part') === own) continue;
          const pad = Math.max(0, st.hw - 1);
          if (!st.near(r, pad)) continue;
          const n = st
            .points()
            .filter(
              ([x, y]) => x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad,
            ).length;
          if (n >= 1) {
            out.push(`text/stroke: "${label}" over ${part ? part.getAttribute('data-part') : st.el.tagName}`);
            break;
          }
        }
      });
      return out;
    };

    /** Once a frame with what was last asked for is on screen (as `build-queue.ts` waits for one). */
    const painted = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0)));

    /** Every whole and quarter position of a sample's states, held, waited for and checked in turn. */
    const sweep: Checks['sweep'] = async (key, states, width) => {
      const swept: Swept = { faults: [], drawn: 0, style: null };
      for (let step = 0; step <= (states - 1) * 4; step += 1) {
        const position = step / 4;
        (window as unknown as CheckedWindow).__ksPictures.show(key, position);
        let state: string | false = false;
        while (state === false) {
          await painted();
          state = settled(key, position);
        }
        if (state !== 'ok') {
          swept.faults.push({ position, fault: state });
          break;
        }
        for (const fault of faultsOf(key, width)) swept.faults.push({ position, fault });
        swept.drawn += 1;
        if (position === 0)
          swept.style =
            document.querySelector(`${sampleRoot(key)} [data-ks-figure-style]`)?.getAttribute('data-ks-figure-style') ??
            null;
      }
      return swept;
    };

    (window as unknown as CheckedWindow).__ksChecks = { settled, sweep };
  });
}

/** Holds a sample at a position of its states and waits for the drawing to be there; says why when it cannot be. */
export async function settle(page: Page, key: string, position: number): Promise<string> {
  await page.evaluate(([k, p]) => (window as unknown as CheckedWindow).__ksPictures.show(k, p), [
    key,
    position,
  ] as const);
  const result = await page.waitForFunction(([k, p]) => (window as unknown as CheckedWindow).__ksChecks.settled(k, p), [
    key,
    position,
  ] as const);
  return (await result.jsonValue()) as string;
}

export function sweepSample(page: Page, key: string, states: number, width: number): Promise<Swept> {
  return page.evaluate(([k, s, w]) => (window as unknown as CheckedWindow).__ksChecks.sweep(k, s, w), [
    key,
    states,
    width,
  ] as const);
}
