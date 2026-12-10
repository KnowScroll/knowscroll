import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { motion, spacing } from '@knowscroll/design-tokens';
import { LIVE_PICTURE_KIT_VERSION } from '../../model';
import { Text } from '../../../text/text';
import { usePagePalette } from '../../page/page-palette';
import { PLATE_WIDTH, plateKey, plateScale, rememberPlate } from '../styled/plates';
import { pictureStyleOf } from '../styled/styles';
import { ease } from '../use-stage-pictures';
import { useDarkAppearance } from '../use-dark-appearance.web';
import { livePictureFonts } from './live-fonts';
import {
  LIVE_FRAME_PATH,
  LIVE_READY_MS,
  glideOf,
  isFromFrame,
  liveStateAt,
  makeMessageLimiter,
  parseFrameMessage,
} from './live-protocol';
import type { LiveDrawingProps } from './live-drawing';

export { type LiveDrawingProps } from './live-drawing';

/** Live code pictures draw on the web. */
export const LIVE_PICTURES = true;

/**
 * The least scale (px a plate unit is shown at) a live picture is drawn at. The programs are checked at 390 px (scale 1.08) with labels
 * of 15 to 17 units; under this scale a label would be under 12 px on the screen, and the fixed picture is the better one to read.
 */
const NEED_SCALE = 0.8;

/** What a program is given while its own height is not known: the prototype's own (`MIX.start(..., { H: 300 })`). */
const PROVISIONAL_HEIGHT = 300;

/** How the last change was drawn, for a browser test to read: `tween`, `crossfade` (a state taken at once) or `none`. */
function say(plate: HTMLElement | null, how: 'tween' | 'crossfade'): void {
  plate?.setAttribute('data-ks-figure-transition', how);
}

/** The one line of what a reader can do, in the program's own words, shown under the picture. */
const hintOf = (program: LiveDrawingProps['program']): string | undefined =>
  program.controls === undefined ? undefined : `Try it: ${program.controls}`;

/**
 * The host of a live code picture (web, #895, D-477): a sandboxed frame that runs a model-written program, sized to the program's own
 * height, that follows the reader's place and answers a touch. **The frame is the security boundary** (`packages/ui/src/scroll/picture/
 * README.md`, "Live pictures"): `<iframe sandbox="allow-scripts">` with no `allow-same-origin`, so it has an opaque origin, no cookies,
 * no storage, no access to this page, no top navigation, popups or forms, and a Content-Security-Policy of its own that allows no network.
 * This host never evaluates anything the frame sends: every message goes through `parseFrameMessage`, from the frame this host made and
 * from an opaque origin only, at a bounded rate; words are drawn as plain text and a size is clamped.
 *
 * The frame says hello; the host sends the program, the colour scheme and the fonts' bytes; the frame says its height and that it is
 * ready; the host then sends the reader's place (`liveStateAt`) whenever it changes, gliding between neighbouring states over the
 * subject motion token (at once under reduced motion). If the frame is not ready in 3 s, reports an error, carries another pen than the
 * program was checked against, or floods the page with messages, `onFallback(reason)` is called and the caller draws the picture as always.
 * While the frame loads the plate shows the pen's paper, never nothing of its own colour.
 */
export function LiveDrawing({
  picture,
  program,
  states,
  stateIndex,
  textScale,
  reducedMotion,
  alt,
  most,
  plateStyle,
  onFallback,
}: LiveDrawingProps): ReactElement {
  const dark = useDarkAppearance();
  const page = usePagePalette();
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const plateRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [captionHeight, setCaptionHeight] = useState(0);
  const [size, setSize] = useState<number | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState('');
  const fallback = useRef(onFallback);
  const latest = useRef({ states, stateIndex, reducedMotion });
  const hint = hintOf(program);
  const paper = useMemo(() => {
    const pen = pictureStyleOf('mix');
    return pen === null ? '#FBF7EC' : pen.palette(dark, pen.accent).paper;
  }, [dark]);
  const identity = `${picture.id}|${program.kitVersion}|${program.program.length}|${dark ? 'dark' : 'light'}`;

  useLayoutEffect(() => {
    fallback.current = onFallback;
    latest.current = { states, stateIndex, reducedMotion };
  });

  // The width of the plate, before the first paint: the frame is made only once it is known (the pen measures real text, so it needs a
  // frame that is laid out at its real width).
  useLayoutEffect(() => {
    const rect = plateRef.current?.getBoundingClientRect();
    if (rect !== undefined && rect.width > 0 && width === 0) setWidth(Math.round(rect.width));
  }, [width]);

  const height = size ?? PROVISIONAL_HEIGHT;
  const hasCaption = now !== '' || hint !== undefined;
  const scale = width > 0 ? Math.max(1e-4, plateScale(height, width, most - (hasCaption ? captionHeight : 0))) : 0;

  // What a figure that pins or lays out around this picture reads (`styledPlateOf`): the drawing's own height, once it is known.
  useEffect(() => {
    if (size === undefined || plateStyle === undefined) return;
    rememberPlate(plateKey(picture, plateStyle, textScale), {
      drawn: true,
      height: size,
      needScale: NEED_SCALE,
      caption: hint,
    });
  }, [picture, plateStyle, textScale, size, hint]);

  // A box too small for the labels to be read is no place for this drawing.
  useEffect(() => {
    if (ready && scale > 0 && scale + 1e-3 < NEED_SCALE)
      fallback.current(`the box is too small: scale ${scale.toFixed(2)}, needs ${NEED_SCALE}`, 'room');
  }, [ready, scale]);

  // The conversation with the frame, one per program and appearance.
  const place = useRef({ at: stateIndex, sent: '', visible: true, inited: false });
  const talk = useRef<{ readonly send: () => void } | undefined>(undefined);
  useEffect(() => {
    if (width === 0) return undefined;
    const frame = frameRef.current;
    if (frame === null) return undefined;
    let over = false;
    let failed = false;
    const allow = makeMessageLimiter(() => performance.now());
    const fail = (reason: string): void => {
      if (over || failed) return;
      failed = true;
      clearTimeout(timer);
      fallback.current(reason, 'program');
    };
    const tell = (message: unknown, transfer: Transferable[] = []): void => {
      frame.contentWindow?.postMessage(message, '*', transfer);
    };
    const sendState = (position: number): void => {
      const { states: all, reducedMotion: reduced } = latest.current;
      const state = liveStateAt(all, position, reduced);
      const key = JSON.stringify(state);
      if (key === place.current.sent) return;
      place.current.sent = key;
      tell({ type: 'ks-state', state });
    };
    talk.current = { send: () => sendState(place.current.at) };
    let phase: 'waiting' | 'sent' | 'ready' = 'waiting';
    const timer = setTimeout(() => fail('the frame was not ready in 3 s'), LIVE_READY_MS);
    const onMessage = (event: MessageEvent): void => {
      if (over || failed || !isFromFrame(event, frame.contentWindow)) return;
      if (!allow()) {
        fail('the frame sent too many messages');
        return;
      }
      const message = parseFrameMessage(event.data);
      if (message === undefined) return;
      switch (message.type) {
        case 'ks-hello': {
          if (phase !== 'waiting') return;
          if (message.kitVersion !== program.kitVersion || program.kitVersion !== LIVE_PICTURE_KIT_VERSION) {
            fail('the frame carries another pen than the program was checked against');
            return;
          }
          phase = 'sent';
          void livePictureFonts().then((faces) => {
            if (over || failed) return;
            const copies = faces.map((face) => ({
              family: face.family,
              weight: face.weight,
              data: face.data.slice(0),
            }));
            tell(
              { type: 'ks-init', program: program.program, dark, seed: picture.id, fonts: copies },
              copies.map((face) => face.data),
            );
            place.current.inited = true;
            tell({ type: 'ks-visible', visible: place.current.visible });
          });
          return;
        }
        case 'ks-size':
          setSize(message.h);
          return;
        case 'ks-now':
          setNow(message.text);
          return;
        case 'ks-ready':
          if (phase !== 'sent') return;
          phase = 'ready';
          clearTimeout(timer);
          place.current.sent = '';
          sendState(place.current.at);
          setReady(true);
          return;
        case 'ks-error':
          fail(`the program reported an error: ${message.message.slice(0, 120)}`);
      }
    };
    window.addEventListener('message', onMessage);
    // A frame that is off the screen is told, so a program's animation loop stops there and takes up again when it comes back.
    const watch =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver((entries) => {
            const visible = entries.some((entry) => entry.isIntersecting);
            place.current.visible = visible;
            if (place.current.inited) tell({ type: 'ks-visible', visible });
          })
        : undefined;
    watch?.observe(frame);
    return () => {
      over = true;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      watch?.disconnect();
      talk.current = undefined;
      place.current = { at: latest.current.stateIndex, sent: '', visible: place.current.visible, inited: false };
      setReady(false);
      setSize(undefined);
      setNow('');
    };
    // One conversation per picture, program and appearance: `identity` names all three, and the width says the frame exists.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the rest is read through refs, never as a reason to start again
  }, [identity, width > 0]);

  // Follow the reader: glide from the state shown to the new one over the subject token, or take it at once.
  useEffect(() => {
    if (!ready) return undefined;
    const from = place.current.at;
    const to = stateIndex;
    if (from === to) {
      talk.current?.send();
      return undefined;
    }
    if (reducedMotion) {
      place.current.at = to;
      say(plateRef.current, 'crossfade');
      talk.current?.send();
      return undefined;
    }
    const { start, end } = glideOf(from, to);
    const startedAt = Date.now();
    let handle = 0;
    say(plateRef.current, 'tween');
    const step = (): void => {
      const progress = Math.min(1, (Date.now() - startedAt) / motion.subject.duration);
      place.current.at = start + (end - start) * (progress >= 1 ? 1 : ease(progress));
      talk.current?.send();
      if (progress < 1) handle = requestAnimationFrame(step);
      else place.current.at = to;
    };
    handle = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(handle);
      place.current.at = to;
    };
  }, [ready, stateIndex, reducedMotion]);

  // A reader who turns reduced motion on or off changes what the program is told, with the next state.
  useEffect(() => {
    if (ready) talk.current?.send();
  }, [ready, reducedMotion]);

  const onLayout = (event: LayoutChangeEvent): void => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0 && next !== width) setWidth(next);
  };

  const plateStyleCss: CSSProperties = {
    background: paper,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    width: '100%',
    // The frame is given its height from the first paint (the guess until the program says its own), so the figure does not jump.
    minHeight: scale > 0 ? height * scale : undefined,
  };
  const frameStyle: CSSProperties = {
    display: 'block',
    flexShrink: 0,
    border: 0,
    width: PLATE_WIDTH * (scale > 0 ? scale : 1),
    height: height * (scale > 0 ? scale : 1),
    opacity: ready ? 1 : 0,
    // The pen's own paper fills the frame's document, so no light or dark page colour shows through at the edge of a fraction of a px.
    colorScheme: dark ? 'dark' : 'light',
  };
  return (
    <View role="img" aria-label={alt} accessibilityLabel={alt} style={styles.natural} onLayout={onLayout}>
      <div
        ref={plateRef}
        aria-hidden
        style={plateStyleCss}
        data-ks-figure-style="live"
        data-ks-figure-transition="none"
        data-ks-live-ready={ready ? 'true' : 'false'}
        data-ks-live-height={size === undefined ? undefined : String(size)}
      >
        {width === 0 ? null : (
          <iframe
            key={identity}
            ref={frameRef}
            src={LIVE_FRAME_PATH}
            title={program.title ?? 'Interactive picture'}
            // The boundary: scripts only. No `allow-same-origin` (an opaque origin: no cookies, storage or app), no top navigation,
            // popups, forms, modals, pointer lock or downloads. It is never tabbed into: the picture's words are its text version.
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            allow=""
            tabIndex={-1}
            scrolling="no"
            style={frameStyle}
          />
        )}
      </div>
      {hasCaption ? (
        // The status line and the hint are for the eye: the picture's words, and the program's, are in the image's label already.
        <View
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          style={styles.caption}
          testID="figure-caption"
          onLayout={(event) => setCaptionHeight(Math.ceil(event.nativeEvent.layout.height))}
        >
          {now === '' ? null : (
            <Text variant="bodyS" color={page.ink} numberOfLines={2} testID="live-now">
              {now}
            </Text>
          )}
          {hint === undefined ? null : (
            <Text variant="bodyS" color={page.ink2} numberOfLines={2} testID="live-hint">
              {hint}
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  natural: { width: '100%' },
  caption: { paddingHorizontal: spacing[3], paddingTop: spacing[2], paddingBottom: spacing[2], gap: spacing[1] },
});
