import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { appearanceAttribute, motion } from '@knowscroll/design-tokens';
import { canonicalJson } from '../../model';
import { ease, type StageTransition } from '../use-stage-pictures';
import { drawPicture } from './kinds';
import { loadPictureFonts } from './fonts';
import { tweenAtIndex, tweenAtPos, tweenBetween } from './timeline';
import type { StyledPictureProps } from './styled-picture';
import type { StyledDrawing, Tween } from './types';

export { type StyledPictureProps } from './styled-picture';

/** The styled pictures draw on the web. */
export const STYLED_PICTURES = true;

/** A drawing is never scaled beyond this: a plate wider than 720 px keeps the drawing at twice its own size. */
const MAX_SCALE = 2;
/** The one and only unit a plate is drawn in: 360 units wide. */
const PLATE_WIDTH = 360;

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

/** How the last change was drawn, for a browser test to read: `tween`, `crossfade` (a state taken at once) or `none`. */
function say(plate: HTMLElement | null, how: StageTransition): void {
  plate?.setAttribute('data-ks-figure-transition', how);
}

interface Built {
  readonly height: number;
  readonly needScale: number;
}

/**
 * The host of a picture drawn by the styled engine (web). A real `<svg>` filling the box, its viewBox `0 0 360 H` (H is
 * the drawing's own choice, 220 to 360), scaled to fit and centred on the style's paper. It loads the style's fonts
 * first, builds the drawing once, and moves it between states: over the subject motion token, on the standard curve,
 * from the state on screen to the new one; under reduced motion at once.
 *
 * The safety net: after building, the pen's audit runs at every whole state. A fault, an error, fonts that do not arrive
 * in 3 s, or a box so small that a label would be under 13 px, ends the attempt with `onFallback(reason)` and the caller
 * draws today's renderer. While the fonts load and the drawing is built the plate shows the style's paper, never nothing
 * of its own colour.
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
  autoHeight = false,
}: StyledPictureProps): ReactElement {
  const dark = useDarkAppearance();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const drawingRef = useRef<StyledDrawing | null>(null);
  const current = useRef<Tween>(tweenAtIndex(index));
  const shown = useRef(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [built, setBuilt] = useState<Built | null>(null);
  const plateRef = useRef<HTMLDivElement | null>(null);
  const statesKey = useMemo(() => canonicalJson(states), [states]);
  const fallback = useRef(onFallback);
  const measured = box.width > 0;
  const palette = useMemo(() => style.palette(dark, style.accent), [style, dark]);

  useEffect(() => {
    fallback.current = onFallback;
  });

  // Build: fonts first, then the drawing, then the audit at every whole state.
  useEffect(() => {
    const svg = svgRef.current;
    if (svg === null || !measured) return;
    let cancelled = false;
    shown.current = false;
    void (async () => {
      const ready = await loadPictureFonts(style);
      if (cancelled) return;
      if (!ready) return fallback.current('fonts did not load');
      try {
        svg.replaceChildren();
        if (!canMeasure(svg)) return; // not laid out yet (the next layout builds)
        const drawing = drawPicture(svg, picture, states, { style, dark, seed: picture.id, textScale });
        drawingRef.current = drawing;
        for (let i = 0; i < states.length; i += 1) {
          drawing.update(tweenAtIndex(i));
          const faults = drawing.audit(1);
          if (faults.length > 0) return fallback.current(`audit: ${faults.slice(0, 3).join('; ')}`);
        }
        setBuilt({ height: drawing.height, needScale: scaleNeeded(svg) });
      } catch (error) {
        fallback.current(`error: ${error instanceof Error ? error.message : String(error)}`);
      }
    })();
    return () => {
      cancelled = true;
      drawingRef.current?.dispose();
      drawingRef.current = null;
      setBuilt(null);
    };
    // `states` is keyed by its content: a new list of the same states does not rebuild.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the build runs once per picture, style, appearance, text size and list of states
  }, [picture, style, statesKey, dark, textScale, measured]);

  const natural = built?.height ?? 300;
  const scale = Math.min(
    MAX_SCALE,
    autoHeight ? box.width / PLATE_WIDTH : Math.min(box.width / PLATE_WIDTH, box.height / natural),
  );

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
    const { width, height } = event.nativeEvent.layout;
    if (Math.round(width) !== box.width || Math.round(height) !== box.height)
      setBox({ width: Math.round(width), height: Math.round(height) });
  };

  const plateStyle: CSSProperties = {
    background: palette.paper,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...(autoHeight ? { width: '100%' } : { position: 'absolute', inset: 0 }),
  };
  const svgStyle: CSSProperties = { display: 'block', width: PLATE_WIDTH * scale, height: natural * scale };
  return (
    <View
      role="img"
      aria-label={alt}
      accessibilityLabel={alt}
      style={autoHeight ? styles.auto : StyleSheet.absoluteFill}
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
          viewBox={`0 0 ${PLATE_WIDTH} ${natural}`}
          style={scale > 0 ? svgStyle : { display: 'block' }}
        />
      </div>
    </View>
  );
}

const styles = StyleSheet.create({
  auto: { width: '100%' },
});
