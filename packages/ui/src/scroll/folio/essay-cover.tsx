import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { borderWidth, layout, radius, spacing } from '@knowscroll/design-tokens';
import { Button } from '../../actions/button';
import { IconButton } from '../../actions/icon-button';
import { dataSet } from '../../display/data-set';
import { useDisplay } from '../../display/display';
import { useFocusRing } from '../../display/focus-ring';
import { scrollPageSurface } from '../../display/scroll-page-surface';
import { Icon } from '../../icons/icon';
import { swipePage } from '../../swipe/page-style';
import { Text } from '../../text/text';
import { usePagePalette } from '../page/page-palette';
import { PictureDrawing, type PictureStyleId } from '../picture';
import { isWide } from './essay-layout';
import { EssayOpening } from './essay-opening';
import type { Figure } from './reading-model';

export interface EssayCoverProps {
  readonly kicker: string;
  readonly title: string;
  readonly dek: string;
  /** Reading time in minutes as the document states it; shown as max(1, round(minutes)) "MIN". */
  readonly minutes: number;
  /**
   * The first figure of the Scroll: a document v3's picture; absent for a text-only cover (a v2 Scroll has none, #835).
   */
  readonly figure?: Figure | undefined;
  /** 'continue' when the person has read part of it before (the button says "Continue"), else 'read' ("Read"). */
  readonly way: 'read' | 'continue';
  /** Which cover of the hand this is, 1-based, and how many the hand has: "1 OF 3". */
  readonly position: { readonly index: number; readonly count: number };
  /** What the next move shows: the next cover of the hand, or more covers after the last. */
  readonly next: { readonly kicker: string; readonly title: string } | 'more';
  readonly onOpen: () => void;
  readonly onNext: () => void;
  /** Absent on the first cover of a hand. */
  readonly onPrevious?: (() => void) | undefined;
  readonly reducedMotion: boolean;
  /** The picture style of the Scroll: its figure is drawn in it. Absent, the figure is drawn as it always was. */
  readonly pictureStyle?: PictureStyleId | undefined;
  /** Height the cover may use (the viewport below any app chrome); the figure shrinks or drops to fit. */
  readonly height: number;
  /**
   * Room at the foot kept clear for chrome that floats over the cover (a phone's tab bar): the page's ground runs on
   * under it, so no seam shows, and the content stops above it.
   */
  readonly bottomInset?: number | undefined;
  readonly testID?: string | undefined;
}

/** The figure's drawing: never shorter than this on a phone when there is room, and dropped below `FIGURE_LEAST`. */
const FIGURE_PHONE = { least: 190, most: 300 } as const;
const FIGURE_WIDE = { least: 190, most: 360 } as const;
/** The least room worth a figure: under it the plate shows too little of a picture to be a picture. */
const FIGURE_LEAST = 140;
const GAP = spacing[4];
const PAD = spacing[4];
/**
 * What a phone's cover keeps clear above and below its content, and above its opening: less than a wide screen's. The picture is
 * what gives way when the words take the height, and a drawing in a style needs its own height at the least scale its labels can be
 * read at (its label floor), so every unit not spent on air is a unit the picture may keep. Two covers of real Scrolls fell back to
 * the old look on a phone 820 to 832 px tall for want of 3 to 15 px (#895); these 24 px give both their picture.
 */
const PHONE_PAD = spacing[2];
const BUTTON = 44;

interface Measured {
  /** The upper block (position row, opening, figure, way in) at its own height, and the figure's plate within it. */
  readonly main: number;
  /** Whether the plate was drawn when `main` was measured: `main` holds it only then. */
  readonly mainHasPlate: boolean;
  readonly plate: number;
  /** The strip that names what the next move shows. */
  readonly strip: number;
}

/**
 * A Scroll as a cover (folio README, "The cover"): what it is about, at the type the essay opens with, one picture of it,
 * and two ways on: open it, or go to the next cover. It draws no part of the essay's reading. Its picture cannot be
 * operated (no "Text" chip, no control), so tapping the opening or the picture opens the Scroll, as the Read button
 * does; that area is not a second control for a keyboard or a screen reader.
 *
 * The cover is the Scroll's page, so Light and Dark match the essay it opens into. It takes the `height` it is given:
 * the picture is the part that gives way (shorter, then dropped), and what is left still scrolls inside the cover
 * rather than clip a line of text at large text sizes.
 */
export function EssayCover({
  kicker,
  title,
  dek,
  minutes,
  figure,
  way,
  position,
  next,
  onOpen,
  onNext,
  onPrevious,
  reducedMotion,
  pictureStyle,
  height,
  bottomInset = 0,
  testID = 'essay-cover',
}: EssayCoverProps) {
  const page = usePagePalette();
  const { breakpoint } = useDisplay();
  const wide = isWide(breakpoint);
  const measure = wide ? (breakpoint === 'desktop' ? layout.measureDesktop : layout.measureTablet) : undefined;
  const [measured, setMeasured] = useState<Partial<Measured>>({});
  const bounds = wide ? FIGURE_WIDE : FIGURE_PHONE;
  const frame = 2 * borderWidth.regular;
  const pad = wide ? PAD : PHONE_PAD;

  // What is left for the picture once everything else is measured at its own size (large text included). Before the first
  // measure the picture has its least height, and the measure then settles it.
  let drawing: number | undefined = bounds.least;
  if (figure === undefined) {
    drawing = undefined;
  } else if (measured.main !== undefined && measured.strip !== undefined) {
    // The block holds the plate only while it is drawn; taking the plate off a block measured without it would count it
    // twice, make room for the figure again, and so draw and drop it for ever.
    const others =
      measured.main -
      (!measured.mainHasPlate || measured.plate === undefined || measured.plate === 0 ? 0 : measured.plate + GAP);
    const room = height - bottomInset - (others + measured.strip + 2 * pad + GAP) - GAP;
    drawing = room < FIGURE_LEAST ? undefined : Math.floor(Math.min(bounds.most, room - frame));
  }

  // A styled drawing judges its box once, when it is built, and gives way to today's renderer for good if its labels would be
  // too small there (`styled/`). The box is final only once the cover is measured, so a styled picture waits for that; the
  // least height it has before would make it give way when the room it gets is plenty (#895).
  const settled = measured.main !== undefined && measured.strip !== undefined;
  const column = measure === undefined ? styles.column : [styles.column, { maxWidth: measure }];
  const minutesShown = Math.max(1, Math.round(minutes));
  const plateDrawn = figure !== undefined && drawing !== undefined;
  const measuring = (key: 'plate' | 'strip') => (event: LayoutChangeEvent) => {
    const value = Math.round(event.nativeEvent.layout.height);
    setMeasured((now) => (now[key] === value ? now : { ...now, [key]: value }));
  };
  const measuringMain = (event: LayoutChangeEvent) => {
    const value = Math.round(event.nativeEvent.layout.height);
    setMeasured((now) =>
      now.main === value && now.mainHasPlate === plateDrawn ? now : { ...now, main: value, mainHasPlate: plateDrawn },
    );
  };

  return (
    <View style={[styles.cover, { height, backgroundColor: page.ground }]} testID={testID} {...scrollPageSurface()}>
      <ScrollView
        style={swipePage}
        contentContainerStyle={[
          styles.content,
          { minHeight: height, paddingTop: pad, paddingBottom: pad + bottomInset },
        ]}
      >
        <View style={column}>
          <View style={styles.main} onLayout={measuringMain} testID="essay-cover-body">
            <View style={styles.topRow}>
              <Text variant="label" color={page.ink2}>{`${position.index} OF ${position.count}`}</Text>
              <View style={styles.moves}>
                {/* Kept on the first cover, disabled, so a keyboard user who goes back to it keeps their focus here. */}
                <IconButton
                  icon="arrowUp"
                  label="Previous cover"
                  size={BUTTON}
                  onPress={onPrevious ?? (() => undefined)}
                  disabled={onPrevious === undefined}
                  testID="essay-cover-previous"
                />
                <IconButton
                  icon="arrowDown"
                  label="Next cover"
                  size={BUTTON}
                  onPress={onNext}
                  testID="essay-cover-down"
                />
              </View>
            </View>
            {/* A tap anywhere on the opening or the picture opens the Scroll; the Read button is the one control for it. */}
            <Pressable accessible={false} focusable={false} tabIndex={-1} onPress={onOpen} style={styles.touch}>
              <EssayOpening
                kicker={kicker}
                title={title}
                dek={dek}
                style={wide ? styles.opening : styles.openingPhone}
              />
              {figure === undefined || drawing === undefined ? null : (
                <CoverFigure
                  figure={figure}
                  drawing={drawing}
                  reducedMotion={reducedMotion}
                  pictureStyle={pictureStyle}
                  drawn={pictureStyle === undefined || settled}
                  onPlate={measuring('plate')}
                />
              )}
            </Pressable>
            <View style={styles.wayIn}>
              <Button
                label={way === 'continue' ? 'Continue' : 'Read'}
                accessibilityLabel={`${way === 'continue' ? 'Continue' : 'Read'} ${title}`}
                variant="primary"
                icon="arrowDown"
                iconPosition="trailing"
                onPress={onOpen}
                testID="essay-cover-read"
              />
              <Text variant="label" color={page.ink2}>{`${minutesShown} MIN`}</Text>
            </View>
          </View>
          <NextStrip next={next} onPress={onNext} onLayout={measuring('strip')} />
        </View>
      </ScrollView>
    </View>
  );
}

/**
 * The first picture of the Scroll on its plate, drawn as the essay draws a figure but with nothing to operate: the general
 * renderer, which names the image for assistive tech and moves only as `reducedMotion` allows.
 */
function CoverFigure({
  figure,
  drawing,
  reducedMotion,
  pictureStyle,
  drawn,
  onPlate,
}: {
  readonly figure: Figure;
  readonly drawing: number;
  readonly reducedMotion: boolean;
  readonly pictureStyle?: PictureStyleId | undefined;
  /** Whether the picture is drawn yet: the plate holds its place either way. */
  readonly drawn: boolean;
  readonly onPlate: (event: LayoutChangeEvent) => void;
}) {
  const page = usePagePalette();
  return (
    <View
      style={[styles.plate, { backgroundColor: page.raised, borderColor: page.ink }]}
      onLayout={onPlate}
      testID="essay-cover-figure"
      {...dataSet({ ksFigure: figure.key })}
    >
      <View style={{ height: drawing }}>
        {drawn ? (
          <PictureDrawing
            picture={figure.picture}
            state={figure.state}
            reducedMotion={reducedMotion}
            pictureStyle={pictureStyle}
            states={figure.states}
            stateIndex={figure.stateIndex}
          />
        ) : null}
      </View>
    </View>
  );
}

/** The strip at the foot: it names what going on shows ("NEXT · KICKER" over the next title), or that more covers come. */
function NextStrip({
  next,
  onPress,
  onLayout,
}: {
  readonly next: EssayCoverProps['next'];
  readonly onPress: () => void;
  readonly onLayout: (event: LayoutChangeEvent) => void;
}) {
  const page = usePagePalette();
  const focus = useFocusRing('onLight');
  return (
    <Pressable
      {...focus.props}
      accessibilityRole="button"
      onPress={onPress}
      onLayout={onLayout}
      style={[styles.strip, { backgroundColor: page.raised, borderColor: page.ink }, focus.style]}
      testID="essay-cover-next"
    >
      <View style={styles.stripWords}>
        {next === 'more' ? (
          <Text variant="label" color={page.ink}>
            MORE COVERS
          </Text>
        ) : (
          <>
            <Text variant="label" color={page.link}>{`NEXT · ${next.kicker}`}</Text>
            <Text variant="uiS" color={page.ink}>
              {next.title}
            </Text>
          </>
        )}
      </View>
      <Icon name="chevronDown" size={22} color={page.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cover: { width: '100%', overflow: 'hidden' },
  content: { paddingHorizontal: layout.gutter, alignItems: 'center', flexGrow: 1 },
  // Fills the cover's height, so the strip rests at its foot when the rest is short.
  column: { width: '100%', flexGrow: 1, justifyContent: 'space-between', gap: GAP },
  main: { gap: GAP },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[2] },
  moves: { flexDirection: 'row', gap: spacing[2] },
  touch: { gap: GAP },
  opening: { paddingTop: spacing[2] },
  // The opening's own air above it (24 px) is not kept on a phone, where the position row and its gap are above it already.
  openingPhone: { paddingTop: 0 },
  plate: { width: '100%', borderWidth: borderWidth.regular, borderRadius: radius.lg, overflow: 'hidden' },
  wayIn: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[3] },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[3],
    minHeight: BUTTON,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderWidth: borderWidth.regular,
    borderRadius: radius.lg,
    cursor: 'pointer' as const,
  },
  stripWords: { flex: 1, minWidth: 0, gap: spacing['0.5'] },
});
