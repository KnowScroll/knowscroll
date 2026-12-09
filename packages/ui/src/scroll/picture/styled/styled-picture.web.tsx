import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { appearanceAttribute, motion, spacing } from '@knowscroll/design-tokens';
import { dataSet } from '../../../display/data-set';
import { Text } from '../../../text/text';
import { canonicalJson } from '../../model';
import { usePagePalette } from '../../page/page-palette';
import { ease, type StageTransition } from '../use-stage-pictures';
import { drawPicture } from './kinds';
import { buildQueue, distanceFromScreen, takeFirstPaintSlot } from './build-queue';
import { loadPictureFonts, pictureFontsAreLoaded } from './fonts';
import {
  PLATE_WIDTH,
  plateKey,
  plateOf,
  plateScale,
  provisionalHeight,
  rememberPlate,
  usePlatesVersion,
} from './plates';
import { tweenAtIndex, tweenAtPos, tweenBetween } from './timeline';
import type { StyledPictureProps } from './styled-picture';
import type { StyledDrawing, Tween } from './types';

export { type StyledPictureProps } from './styled-picture';

/** The styled pictures draw on the web. */
export const STYLED_PICTURES = true;

/** The most lines of caption under a drawing. */
const CAPTION_LINES = 3;

/** Whether the page is in its Dark appearance (the app names it on the root, `data-ks-appearance`), following changes. */
function useDarkAppearance(): boolean {
  const read = (): boolean =>
    typeof document !== 'undefined' && document.documentElement.getAttribute(appearanceAttribute) === 'dark';
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const watch = new MutationObserver(() => setDark(read()));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: [appearanceAttribute] });
    return () => watch.disconnect();
  }, []);
  return dark;
}

/**
 * The smallest a label may be drawn on the screen, in px: the drawings are made for labels of 14 plate units or more (the
 * audit holds them to 13 at the plate's own size), and a phone 360 dp wide draws a plate at about nine tenths of it. A
 * label under 12 px (10 for a note marked small) is no longer comfortable to read, and the picture is not drawn.
 */
const LABEL_FLOOR = 12;
const SMALL_LABEL_FLOOR = 10;

/** The least scale at which every label of a drawing is at least as large as the floor on the screen. */
function scaleNeeded(svg: SVGSVGElement): number {
  let needed = 0;
  svg.querySelectorAll('text').forEach((text) => {
    if ((text.textContent ?? '').trim() === '') return;
    const size = parseFloat(text.getAttribute('font-size') ?? '0');
    if (size > 0) needed = Math.max(needed, (text.hasAttribute('data-small') ? SMALL_LABEL_FLOOR : LABEL_FLOOR) / size);
  });
  return needed;
}

/** Whether text can be measured here: an element that is not laid out (a hidden tab) measures every label as nothing. */
function canMeasure(svg: SVGSVGElement): boolean {
  const probe = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  probe.setAttribute('font-size', '16');
  probe.textContent = 'Mm';
  svg.appendChild(probe);
  const width = probe.getComputedTextLength();
  probe.remove();
  return width > 0;
}

/** Sizes the svg for the screen: `viewBox` units times the scale (the pen left it at one px per unit while it measured). */
function showAt(svg: SVGSVGElement, height: number, fit: Fit): void {
  const scale = displayScale(height, fit);
  if (scale <= 0) return;
  svg.style.width = `${PLATE_WIDTH * scale}px`;
  svg.style.height = `${height * scale}px`;
}

/** How the last change was drawn, for a browser test to read: `tween`, `crossfade` (a state taken at once) or `none`. */
function say(plate: HTMLElement | null, how: StageTransition): void {
  plate?.setAttribute('data-ks-figure-transition', how);
}

/** What decides the scale a drawing is shown at: the box it fills, or, as itself, the room under its caption. */
interface Fit {
  readonly width: number;
  readonly height: number;
  readonly most: number | undefined;
  readonly captionRoom: number;
}

/** The scale a drawing `height` units tall is shown at (0 until the box has been measured). */
function displayScale(height: number, fit: Fit): number {
  if (fit.most === undefined) return plateScale(height, fit.width, fit.height);
  // never 0 once the box is measured: a drawing left no room at all is too small, which the host's check says
  return fit.width > 0 ? Math.max(1e-4, plateScale(height, fit.width, fit.most - fit.captionRoom)) : 0;
}

/**
 * The drawings whose audit has passed, by what an audit depends on: the picture, the style, the text size (`key`), the
 * appearance and the list of states. The audit is the costly part of a build and gives the same answer for the same
 * drawing (the pen measures at plate scale, `pen.ts`), so a figure of a picture that has been audited, the next of a
 * picture shown after each of its beats, only draws.
 */
const audited = new Set<string>();
const AUDITED_KEPT = 512;

interface Built {
  readonly height: number;
  readonly needScale: number;
  /** The words under the drawing: the picture's caption, and any note a kind moved off the plate. */
  readonly caption: string | undefined;
}

/**
 * The host of a picture drawn by the styled engine (web). A real `<svg>` whose viewBox is `0 0 360 H` (H is the
 * drawing's own choice, 220 to 360), scaled to fit and centred on the style's paper. It loads the style's fonts first,
 * builds the drawing once, and moves it between states: over the subject motion token, on the standard curve, from the
 * state on screen to the new one; under reduced motion at once.
 *
 * It fills the box that holds it, or, given `natural`, takes the drawing's own height at the width it has, with the
 * picture's caption under it in the page's reading font (up to three lines, the page's secondary ink), at most `natural.most`
 * px of both. The height is known at the first paint: what the engine drew of this picture before (`plates.ts`), else a
 * guess by kind, else, for one figure a frame that is on screen when the style's fonts are already loaded in the page, the
 * drawing itself (built before the first paint). Every other drawing is built by the queue of `build-queue.ts`, one a task
 * after a paint, nearest the screen first, and its height settles then (once, from the guess). It never depends on the
 * state shown: the drawing is built once for all of them.
 *
 * The safety net: after building, the pen's audit runs at every whole state. A fault, an error, fonts that do not arrive
 * in 3 s, or a box so small that a label would be under the floor, ends the attempt with `onFallback(reason)` and the
 * caller draws today's renderer. While the fonts load and the drawing is built the plate shows the style's paper, never
 * nothing of its own colour.
 */
export function StyledPicture({
  picture,
  style,
  states,
  index,
  textScale,
  reducedMotion,
  pulsing,
  alt,
  onFallback,
  position,
  natural,
}: StyledPictureProps): ReactElement {
  const dark = useDarkAppearance();
  const page = usePagePalette();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const drawingRef = useRef<StyledDrawing | null>(null);
  const current = useRef<Tween>(tweenAtIndex(index));
  const shown = useRef(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [captionHeight, setCaptionHeight] = useState(0);
  const [built, setBuilt] = useState<Built | null>(null);
  const plateRef = useRef<HTMLDivElement | null>(null);
  const statesKey = useMemo(() => canonicalJson(states), [states]);
  const fallback = useRef(onFallback);
  const measured = box.width > 0;
  const palette = useMemo(() => style.palette(dark, style.accent), [style, dark]);
  // What the engine drew of this picture before sizes it from the first paint; the drawing replaces it once it is built.
  usePlatesVersion();
  const key = useMemo(() => plateKey(picture, style.id, textScale), [picture, style.id, textScale]);
  const remembered = plateOf(key);
  const drawnBefore = remembered?.drawn === true ? remembered : undefined;
  const height = built?.height ?? drawnBefore?.height ?? provisionalHeight(picture);
  const caption =
    natural === undefined
      ? undefined
      : (built?.caption ?? (drawnBefore === undefined ? picture.caption : drawnBefore.caption));

  const captionRoom = caption === undefined ? 0 : captionHeight;
  const fit: Fit = { width: box.width, height: box.height, most: natural?.most, captionRoom };
  const latest = useRef(index);
  const fitRef = useRef(fit);
  // What the build below reads: the state to show, who to tell and the room, as of the latest render.
  useLayoutEffect(() => {
    latest.current = index;
    fallback.current = onFallback;
    fitRef.current = fit;
  });

  // The box, before the first paint: a layout effect's state is drawn in the same frame, so a figure that takes its
  // height from its width has it from the start.
  useLayoutEffect(() => {
    const plate = plateRef.current;
    if (plate === null || box.width > 0) return;
    const rect = plate.getBoundingClientRect();
    if (rect.width > 0) setBox({ width: Math.round(rect.width), height: Math.round(rect.height) });
  }, [box.width]);

  // Build: fonts first, then the drawing, then the audit at every whole state, as a job of the build queue (one drawing a
  // task, after a paint, the figure nearest the screen first: `build-queue.ts`). Only a figure that is on screen, whose
  // picture nothing is remembered of, in a page whose fonts are loaded, is built now, before its first paint, so its height
  // is known by then; and only one a frame.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (svg === null || !measured) return;
    let cancelled = false;
    shown.current = false;
    const fail = (reason: string): void => {
      rememberPlate(key, { drawn: false });
      fallback.current(reason);
    };
    const build = (): void => {
      try {
        svg.replaceChildren();
        if (!canMeasure(svg)) return; // not laid out yet (the next layout builds)
        const drawing = drawPicture(svg, picture, states, { style, dark, seed: picture.id, textScale });
        drawingRef.current = drawing;
        const auditKey = `${dark ? 'd' : 'l'}|${statesKey}|${key}`;
        if (!audited.has(auditKey)) {
          for (let i = 0; i < states.length; i += 1) {
            drawing.update(tweenAtIndex(i));
            const faults = drawing.audit(1);
            if (faults.length > 0) return fail(`audit: ${faults.slice(0, 3).join('; ')}`);
          }
          if (audited.size >= AUDITED_KEPT) audited.clear();
          audited.add(auditKey);
        }
        // The state on show is drawn now, so the first paint never shows the last state the audit went through.
        current.current = tweenAtIndex(latest.current);
        drawing.update(current.current);
        shown.current = true;
        const found = { height: drawing.height, needScale: scaleNeeded(svg), caption: drawing.caption };
        // The pen kept the svg at plate scale while it measured (`pen.ts`): it is shown at the screen's scale from here on.
        showAt(svg, found.height, fitRef.current);
        rememberPlate(key, { drawn: true, ...found });
        setBuilt(found);
      } catch (error) {
        fail(`error: ${error instanceof Error ? error.message : String(error)}`);
      }
    };
    let unqueue: (() => void) | undefined;
    const queue = (): void => {
      unqueue = buildQueue.add({ run: build, distance: () => distanceFromScreen(plateRef.current) });
    };
    if (pictureFontsAreLoaded(style)) {
      if (plateOf(key) === undefined && distanceFromScreen(plateRef.current) === 0 && takeFirstPaintSlot()) build();
      else queue();
    } else
      void (async () => {
        const ready = await loadPictureFonts(style);
        if (cancelled) return;
        if (!ready) return fail('fonts did not load');
        queue();
      })();
    return () => {
      cancelled = true;
      unqueue?.();
      drawingRef.current?.dispose();
      drawingRef.current = null;
      setBuilt(null);
    };
    // `states` is keyed by its content: a new list of the same states does not rebuild.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the build runs once per picture, style, appearance, text size and list of states
  }, [picture, style, statesKey, dark, textScale, measured]);

  // The room the drawing has: the box it fills, or, as itself, what is left of `natural.most` under its caption.
  const scale = displayScale(height, fit);

  // A box too small for the labels to be read is no place for this drawing.
  useEffect(() => {
    if (built !== null && scale > 0 && scale + 1e-3 < built.needScale)
      fallback.current(`the box is too small: scale ${scale.toFixed(2)}, needs ${built.needScale.toFixed(2)}`);
  }, [built, scale]);

  // Move: to the new state over the subject token, or at once (reduced motion, the first draw, a held position).
  useEffect(() => {
    const drawing = drawingRef.current;
    if (drawing === null || built === null) return;
    if (position !== undefined) {
      drawing.update(tweenAtPos(position, states.length));
      plateRef.current?.setAttribute('data-ks-figure-at', String(position));
      return;
    }
    const now = current.current;
    const from = now.t >= 0.5 ? now.to : now.from;
    if (!shown.current || reducedMotion || from === index) {
      const animated = shown.current && from !== index;
      shown.current = true;
      current.current = tweenAtIndex(index);
      drawing.update(current.current);
      if (animated) say(plateRef.current, 'crossfade');
      return;
    }
    const duration = motion.subject.duration;
    const startedAt = Date.now();
    let handle = 0;
    say(plateRef.current, 'tween');
    const step = (): void => {
      const progress = Math.min(1, (Date.now() - startedAt) / duration);
      current.current = progress >= 1 ? tweenAtIndex(index) : tweenBetween(from, index, ease(progress));
      drawing.update(current.current);
      if (progress < 1) handle = requestAnimationFrame(step);
    };
    handle = requestAnimationFrame(step);
    return () => cancelAnimationFrame(handle);
  }, [built, index, reducedMotion, position, states.length]);

  // A tapped linked phrase: the part at full focus; when it lets go, the drawing is drawn again as it was.
  useEffect(() => {
    const drawing = drawingRef.current;
    if (drawing === null || built === null) return;
    if (pulsing !== undefined) {
      drawing.pulse(pulsing);
      return () => drawing.update(current.current);
    }
    return undefined;
  }, [built, pulsing]);

  const onLayout = (event: LayoutChangeEvent): void => {
    const { width, height: boxHeight } = event.nativeEvent.layout;
    if (Math.round(width) !== box.width || Math.round(boxHeight) !== box.height)
      setBox({ width: Math.round(width), height: Math.round(boxHeight) });
  };

  const plateStyle: CSSProperties = {
    background: palette.paper,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...(natural === undefined ? { position: 'absolute', inset: 0 } : { width: '100%' }),
  };
  // `flexShrink: 0`: the plate centres it as a flex item, and the size it is given is the scale it is drawn and audited at.
  const svgStyle: CSSProperties = {
    display: 'block',
    flexShrink: 0,
    width: PLATE_WIDTH * scale,
    height: height * scale,
  };
  return (
    <View
      role="img"
      aria-label={alt}
      accessibilityLabel={alt}
      style={natural === undefined ? StyleSheet.absoluteFill : styles.natural}
      onLayout={onLayout}
    >
      <div
        ref={plateRef}
        aria-hidden
        style={plateStyle}
        data-ks-figure-style={style.id}
        data-ks-figure-transition="none"
      >
        <svg
          ref={svgRef}
          aria-hidden
          focusable="false"
          viewBox={`0 0 ${PLATE_WIDTH} ${height}`}
          style={scale > 0 ? svgStyle : { display: 'block', flexShrink: 0 }}
        />
      </div>
      {caption === undefined ? null : (
        // The picture's words are in the image's label already: this is for the eye only.
        <View
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          style={styles.caption}
          testID="figure-caption"
          onLayout={(event) => setCaptionHeight(Math.ceil(event.nativeEvent.layout.height))}
          {...dataSet({ ksFigureCaption: caption })}
        >
          <Text variant="bodyS" color={page.ink2} numberOfLines={CAPTION_LINES}>
            {caption}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  natural: { width: '100%' },
  caption: { paddingHorizontal: spacing[3], paddingTop: spacing[2], paddingBottom: spacing[2] },
});
