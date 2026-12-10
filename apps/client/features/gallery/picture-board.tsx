import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { borderWidth, content, layout, radius, spacing } from '@knowscroll/design-tokens';
import type { Picture, PictureState } from '@knowscroll/scroll-model';
import {
  Button,
  PictureDrawing,
  portedStyleIds,
  scrollPageSurface,
  Text,
  useDisplay,
  type PictureStyleId,
} from '@knowscroll/ui';
import newKinds from '@knowscroll/scroll-model/fixtures/pictures/new-kinds-v3-ci.json';
import samples from './picture-samples.json';

/** One real (or, where it says so, authored) picture and the states the paragraphs of its Scroll put it in. */
export interface PictureSample {
  readonly key: string;
  /** `published`: taken from a published Scroll. `authored`: written for the style checks, never product content. */
  readonly origin: 'published' | 'authored';
  readonly scroll: string;
  readonly picture: Picture;
  readonly states: readonly PictureState[];
}

/**
 * The samples of the seven picture kinds added in #895 (`fixtures/pictures/new-kinds-v3-ci.json` of scroll-model): the
 * pictures of published Scrolls, each at the state of every paragraph that shows it.
 */
const newKindSamples: readonly PictureSample[] = (
  newKinds as unknown as {
    readonly samples: readonly {
      readonly key: string;
      readonly scroll: string;
      readonly picture: Picture;
      readonly beats: readonly { readonly state: PictureState }[];
    }[];
  }
).samples.map((sample) => ({
  key: sample.key,
  origin: 'published',
  scroll: sample.scroll,
  picture: sample.picture,
  states: sample.beats.map((beat) => beat.state),
}));

/** The sample pictures (`picture-samples.json` and the samples of the newer kinds), as the engine reads them. */
export const pictureSamples: readonly PictureSample[] = [
  ...(samples as unknown as readonly PictureSample[]),
  ...newKindSamples,
];

/** What `window.__ksPictures` offers the browser check. */
interface PicturesBridge {
  samples(): { readonly key: string; readonly kind: string; readonly states: number }[];
  /** Holds a sample's drawing at a position of its states (a fraction runs between two); live mode only. */
  show(key: string, position: number): void;
}

/**
 * The pictures board of the developer gallery (`/gallery-folio?board=pictures&style=<id>`, gallery builds only): every
 * sample picture drawn by the styled engine in the chosen style, with a switch of style. By default each sample is
 * drawn at each of its states in a row, to look at; with `live=1` each sample has one plate, held where the browser check
 * puts it (`window.__ksPictures.show`), to check every state and the steps between them.
 */
export function PictureBoard({
  style,
  live,
  onStyle,
}: {
  readonly style: PictureStyleId;
  readonly live: boolean;
  readonly onStyle: (style: PictureStyleId) => void;
}) {
  const { reducedMotion, textScale } = useDisplay();
  const [positions, setPositions] = useState<Readonly<Record<string, number>>>({});
  useEffect(() => {
    const bridge: PicturesBridge = {
      samples: () =>
        pictureSamples.map((sample) => ({ key: sample.key, kind: sample.picture.kind, states: sample.states.length })),
      show: (key, position) => setPositions((all) => ({ ...all, [key]: position })),
    };
    (globalThis as { __ksPictures?: PicturesBridge }).__ksPictures = bridge;
  }, []);
  const styles_ = useMemo(() => portedStyleIds(), []);
  return (
    <ScrollView {...scrollPageSurface()} contentContainerStyle={styles.board} testID="picture-board">
      <View role="toolbar" accessibilityLabel="Picture styles" style={styles.controls}>
        {styles_.map((id) => (
          <Button
            key={id}
            label={id}
            size="sm"
            variant={id === style ? 'primary' : 'default'}
            toggled={id === style}
            onPress={() => onStyle(id)}
          />
        ))}
      </View>
      {pictureSamples.map((sample) => (
        <View key={sample.key} style={styles.sample} testID={`picture-sample-${sample.key}`}>
          <Text variant="label" color={content.ink} heading={2}>
            {`${sample.key} · ${sample.picture.kind}${sample.origin === 'authored' ? ' · authored for the checks' : ''}`}
          </Text>
          <Text variant="label" color={content.ink2}>
            {sample.scroll}
          </Text>
          <View style={styles.tiles}>
            {(live ? [positions[sample.key] ?? 0] : sample.states.map((_, at) => at)).map((position, at) => (
              <View key={at} style={styles.tile} testID={live ? 'picture-plate-live' : `picture-plate-${at}`}>
                <PictureDrawing
                  picture={sample.picture}
                  state={sample.states[Math.min(sample.states.length - 1, Math.floor(position + 1e-6))] ?? {}}
                  states={sample.states}
                  stateIndex={Math.min(sample.states.length - 1, Math.floor(position + 1e-6))}
                  reducedMotion={reducedMotion}
                  textScale={textScale}
                  pictureStyle={style}
                  board={{ position }}
                />
              </View>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  board: { gap: spacing[6], padding: layout.gutter, backgroundColor: content.paper },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  sample: { gap: spacing[1] },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] },
  // A plate about as wide as a phone's: the drawing is 360 units wide and reads at one to one there.
  tile: {
    width: '100%',
    maxWidth: 420,
    minHeight: 220,
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
});
