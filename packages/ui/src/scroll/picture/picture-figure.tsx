import { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { spacing } from '@knowscroll/design-tokens';
import type { Picture, PictureState } from '@knowscroll/scroll-model';
import { canonicalJson, describePicture } from '../model';
import { dataSet } from '../../display/data-set';
import { Text } from '../../text/text';
import { usePagePalette } from '../page/page-palette';
import { useStagePictures, type SceneBlend } from './use-stage-pictures';
import { canGlidePictures, lerpPictureScene } from './blend';
import { layoutPicture } from './layout';
import { pictureColours } from './palette';
import { PictureSvg } from './picture-svg';
import type { PictureScene } from './scene';
import { LIVE_PICTURES, LiveDrawing } from './live/live-drawing';
import { useLiveProgram } from './live/live-programs';
import { canDrawStyled } from './styled/can-draw';
import { plateKey, plateOf, type Plate } from './styled/plates';
import { StyledPicture, STYLED_PICTURES } from './styled/styled-picture';
import { pictureStyleOf } from './styled/styles';
import { shownStates } from './styled/timeline';
import type { PictureStyleId } from './styled/types';

const BLEND: SceneBlend<PictureScene> = { canTween: canGlidePictures, lerpScene: lerpPictureScene };

/**
 * Where a picture sits when it is not given a box to fill: the figure's own. `height` is the box today's renderer is drawn
 * in (and the words are given at least that). A styled drawing takes its own height instead, at the width it has, with its
 * caption under it, and at most `most` px of both (`PictureDrawing`).
 */
export interface PictureRoom {
  readonly height: number;
  readonly most: number;
}

export interface PictureDrawingProps {
  readonly picture: Picture;
  readonly state: PictureState;
  readonly reducedMotion: boolean;
  /** The words instead of the drawing (the Text chip, or the reader's text version). */
  readonly textVersion?: boolean;
  /** The reader's text scale; a picture's labels grow with it, within the box. */
  readonly textScale?: number;
  /** A part a linked phrase was just tapped for. */
  readonly pulsing?: string | undefined;
  /**
   * The picture style this Scroll is drawn in. Given one that is ported, on the web, for a kind that has a styled drawer
   * (not a plan), the picture is drawn by the styled engine (`styled/`); anything else, and any picture the engine's
   * checks refuse, is drawn exactly as without it.
   */
  readonly pictureStyle?: PictureStyleId | undefined;
  /** Every state the picture goes through in the document (`PictureFigure.states`); the styled drawing is built for all. */
  readonly states?: readonly PictureState[] | undefined;
  /** Where `state` is in `states`. */
  readonly stateIndex?: number | undefined;
  /**
   * With it, the picture sizes itself (a figure in the essay): a styled drawing takes the height of its own drawing and
   * caption, within `room.most`; today's renderer, the words, and a styled drawing that fell back take `room.height`.
   * Without it the picture fills whatever box holds it, as it always did (a cover).
   */
  readonly room?: PictureRoom | undefined;
  /**
   * For the gallery's pictures board only: hold the styled drawing at this position of `states` (a fraction runs between
   * two neighbours), whatever `state` says, and let its height follow the drawing instead of filling the box.
   */
  readonly board?: { readonly position: number } | undefined;
}

/**
 * What the styled engine found when it drew this picture in this session: how tall the drawing chose to be and the least
 * scale at which its labels are readable (`drawn`), or that it could not draw it. `undefined` when the picture is not
 * drawn by the engine (no style, a style not ported, a plan or a kind without a styled drawer yet, native) or has not been drawn yet. A reader that decides
 * from it re-renders when it changes (`usePlatesVersion`).
 */
export function styledPlateOf(
  picture: Picture,
  pictureStyle: PictureStyleId | undefined,
  textScale: number,
): Plate | undefined {
  const style = STYLED_PICTURES && canDrawStyled(picture) ? pictureStyleOf(pictureStyle) : null;
  return style === null ? undefined : plateOf(plateKey(picture, style.id, textScale));
}

/**
 * One picture of a document v3, drawn to fill whatever box holds it (a held plate, a figure after a beat, a cover). When the
 * server sent a live code program for this picture (`LiveProgramsProvider`, #895, D-480), the picture is a figure in the essay
 * (it has a `room`), the reader has not asked for the words, and the page can run a frame (the web), it is drawn by the program in a
 * sandboxed frame (`LiveDrawing`, `live/`); the frame is the security boundary, never this file. If the frame cannot draw it (it did not
 * start in 3 s, reported an error, carries another pen), the picture is drawn as always below, and the wrapper says so
 * (`data-ks-figure-style="live-fallback"`). Without a program, and everywhere else, nothing here changes.
 */
export function PictureDrawing(props: PictureDrawingProps) {
  const {
    picture,
    state,
    states,
    stateIndex,
    textVersion = false,
    textScale = 1,
    reducedMotion,
    pictureStyle,
    room,
    board,
  } = props;
  const program = useLiveProgram(picture.id);
  const alt = useMemo(() => describePicture(picture, state), [picture, state]);
  const [here, setHere] = useState<{ readonly key: string; readonly reason: string } | undefined>(undefined);
  const live = LIVE_PICTURES && program !== undefined && !textVersion && room !== undefined && board === undefined;
  if (!live) return <FixedDrawing {...props} />;
  const key = liveKey(picture.id, program.program);
  const reason = failedLive.get(key) ?? (here?.key === key ? here.reason : undefined);
  if (reason === undefined)
    return (
      <LiveDrawing
        picture={picture}
        program={program}
        states={states ?? [state]}
        stateIndex={stateIndex ?? 0}
        textScale={textScale}
        reducedMotion={reducedMotion}
        alt={alt}
        most={room.most}
        plateStyle={pictureStyle}
        onFallback={(why, cause) => {
          if (cause === 'program') rememberFailedLive(key, why);
          setHere({ key, reason: why });
        }}
      />
    );
  return (
    <View style={styles.wrapper} {...dataSet({ ksFigureStyle: 'live-fallback', ksFigureReason: reason })}>
      <FixedDrawing {...props} />
    </View>
  );
}

/**
 * The live programs that could not draw in this session, by picture and program, and why: a program that did not start, reported an
 * error, or flooded the page, never the room (a pinned figure with too little room gives up and its twin laid flat may draw). A figure is
 * laid out again when the engine learns a picture's height, which makes a new instance of the same picture: it must not start a frame its
 * twin has just given up on, so the fixed picture is drawn at once. A reload tries again.
 */
const failedLive = new Map<string, string>();
const FAILED_KEPT = 64;
const liveKey = (pictureId: string, program: string): string => `${pictureId}\n${program}`;
function rememberFailedLive(key: string, reason: string): void {
  if (failedLive.size >= FAILED_KEPT) failedLive.clear();
  failedLive.set(key, reason);
}

/**
 * One picture of a document v3, drawn to fill whatever box holds it (a held plate, a figure after a beat, a cover). With a
 * `pictureStyle` it is drawn by the styled engine; otherwise, and whenever the engine falls back (it could not draw, or
 * its audit found a fault, or its fonts did not load), by today's renderer below (`ClassicDrawing`). Its words, derived by
 * code from the same data (`describePicture`), name the image for assistive tech and replace it as the text version, so
 * the two can never disagree.
 */
function FixedDrawing(props: PictureDrawingProps) {
  const {
    picture,
    state,
    pictureStyle,
    states,
    stateIndex,
    textVersion = false,
    textScale = 1,
    reducedMotion,
    pulsing,
    board,
    room,
  } = props;
  const style = useMemo(
    () => (STYLED_PICTURES && !textVersion && canDrawStyled(picture) ? pictureStyleOf(pictureStyle) : null),
    [picture, pictureStyle, textVersion],
  );
  // Only a styled drawing needs the list; a picture drawn as always does no work for it.
  const shown = useMemo(
    () => (style === null ? undefined : shownStates(states, stateIndex, state)),
    [style, states, stateIndex, state],
  );
  const alt = useMemo(() => describePicture(picture, state), [picture, state]);
  // The styled attempt that failed, by what it was for: a new picture, style or text size tries again.
  const attempt = `${picture.id}/${pictureStyle ?? ''}/${textScale}`;
  const [failed, setFailed] = useState<{ readonly attempt: string; readonly reason: string } | undefined>(undefined);
  if (style === null || shown === undefined) return <ClassicBox {...props} />;
  if (failed?.attempt === attempt) return <ClassicBox {...props} fellBack={failed.reason} />;
  return (
    <StyledPicture
      picture={picture}
      style={style}
      states={shown.states}
      index={shown.index}
      textScale={textScale}
      reducedMotion={reducedMotion}
      pulsing={pulsing}
      alt={alt}
      onFallback={(reason) => setFailed({ attempt, reason })}
      position={board?.position}
      natural={room !== undefined ? { most: room.most } : board !== undefined ? { most: Infinity } : undefined}
    />
  );
}

/** Today's renderer in the box a figure gives it (`room.height`: the words may be taller), or in the box that holds it. */
function ClassicBox(props: PictureDrawingProps & { readonly fellBack?: string }) {
  const { room, textVersion = false } = props;
  if (room === undefined) return <ClassicDrawing {...props} />;
  return (
    <View testID="picture-box" style={textVersion ? { minHeight: room.height } : { height: room.height }}>
      <ClassicDrawing {...props} />
    </View>
  );
}

/**
 * Today's renderer: lays the picture out for its box, and moves between states: the same picture glides, anything else
 * cross-fades, and under reduced motion every change cross-fades (`useStagePictures`). `fellBack` is why a styled attempt
 * ended, exposed to a browser test.
 */
function ClassicDrawing({
  picture,
  state,
  reducedMotion,
  textVersion = false,
  textScale = 1,
  pulsing,
  fellBack,
}: PictureDrawingProps & { readonly fellBack?: string }) {
  const page = usePagePalette();
  const colours = useMemo(() => pictureColours(page), [page]);
  const [box, setBox] = useState<{ readonly width: number; readonly height: number }>({ width: 0, height: 0 });
  const alt = useMemo(() => describePicture(picture, state), [picture, state]);
  const target = useMemo(() => {
    const scene = layoutPicture(picture, state, { ...box, textScale });
    return {
      key: `${picture.id}/${canonicalJson(state)}/${box.width}x${box.height}/${textScale}`,
      scene,
    };
  }, [picture, state, box, textScale]);
  const { layers, transition } = useStagePictures(target, reducedMotion, BLEND);
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (Math.round(width) !== box.width || Math.round(height) !== box.height)
      setBox({ width: Math.round(width), height: Math.round(height) });
  };
  if (textVersion)
    return (
      <View style={styles.text}>
        <Text variant="body">{alt}</Text>
      </View>
    );
  return (
    // The drawing moves by animation frames, which the browser's animation list never shows: how the last change was
    // drawn (`tween` or `crossfade`) is exposed so a browser test can tell a glide from a fade, and reduced motion from not.
    <View
      role="img"
      aria-label={alt}
      accessibilityLabel={alt}
      style={StyleSheet.absoluteFill}
      onLayout={onLayout}
      {...dataSet({
        ksFigureTransition: transition,
        ...(fellBack === undefined ? {} : { ksFigureStyle: 'fallback', ksFigureReason: fellBack }),
      })}
    >
      {box.width === 0
        ? null
        : layers.map((layer) => (
            <View
              key={layer.key}
              aria-hidden
              importantForAccessibility="no-hide-descendants"
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { opacity: layer.opacity }]}
            >
              <PictureSvg scene={layer.scene} colours={colours} pulsing={pulsing} />
            </View>
          ))}
    </View>
  );
}

const styles = StyleSheet.create({
  text: { padding: spacing[3] },
  wrapper: { width: '100%' },
});
