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
import { canDrawStyled } from './styled/can-draw';
import { StyledPicture, STYLED_PICTURES } from './styled/styled-picture';
import { pictureStyleOf } from './styled/styles';
import { shownStates } from './styled/timeline';
import type { PictureStyleId } from './styled/types';

const BLEND: SceneBlend<PictureScene> = { canTween: canGlidePictures, lerpScene: lerpPictureScene };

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
   * For the gallery's pictures board only: hold the styled drawing at this position of `states` (a fraction runs between
   * two neighbours), whatever `state` says, and let its height follow the drawing instead of filling the box.
   */
  readonly board?: { readonly position: number } | undefined;
}

/**
 * One picture of a document v3, drawn to fill whatever box holds it (a held plate, a figure after a beat, a cover). With a
 * `pictureStyle` it is drawn by the styled engine; otherwise, and whenever the engine falls back (it could not draw, or
 * its audit found a fault, or its fonts did not load), by today's renderer below (`ClassicDrawing`). Its words, derived by
 * code from the same data (`describePicture`), name the image for assistive tech and replace it as the text version, so
 * the two can never disagree.
 */
export function PictureDrawing(props: PictureDrawingProps) {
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
  if (style === null || shown === undefined) return <ClassicDrawing {...props} />;
  if (failed?.attempt === attempt) return <ClassicDrawing {...props} fellBack={failed.reason} />;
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
      autoHeight={board !== undefined}
    />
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
});
