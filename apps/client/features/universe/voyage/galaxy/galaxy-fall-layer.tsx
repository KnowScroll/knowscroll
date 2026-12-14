import { useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { universe } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import { CrossingStage } from '../../crossing/crossing-stage';
import type { SpaceFailure } from '../../space/space-surface';
import {
  fallAnnouncement,
  fallCaptions,
  diveDark,
  edgeShip,
  plungeFadeIn,
  pullShips,
  type FallCaption,
} from './fall-marks';
import { momentAt, insideSecondsAt, PLUNGE_SECONDS, type FallRun, type LeaveTo } from './fall-run';
import { FallCanvas } from './fall-canvas';
import { flatPlunge, jetGlow, jetOpacity, jetShader, plungeShader, shaderOnly } from './fall-shader';
import type { GalaxyDrawn } from './galaxy-renderer';
import type { GalaxyShape } from './galaxy-shape';
import {
  cloudsOf,
  fieldCloud,
  fieldCamera,
  insideNote,
  insideQuestions,
  insideVisibility,
  lookAt,
  OVERHEAD,
  placeQuestions,
  projectedFieldFor,
  projectField,
  seen,
  unfoldAt,
  wayOutAt,
  type FieldView,
  type InsideStar,
  type Look,
  type PlacedQuestion,
} from './inside-field';
import { spiralPoints } from './galaxy-shape';
import {
  makeInsideAssets,
  overheadLight,
  paintDark,
  paintFall,
  paintFlatPlunge,
  paintInside,
  paintJetGlow,
  type HolePaint,
  type InsideAssets,
} from './fall-paint';

/** What the fall needs to know of the galaxy. */
export interface FallGalaxy {
  readonly name: string;
  /** The galaxy's own question: the header's title inside; null where none is written (the header then names the hole). */
  readonly question: string | null;
  readonly shape: GalaxyShape;
  readonly stars: readonly InsideStar[];
}

export interface GalaxyFallLayerProps {
  readonly run: FallRun;
  /** The scene time of the frame just drawn. */
  readonly t: number;
  readonly size: { readonly width: number; readonly height: number };
  readonly desktop: boolean;
  /** False under reduced motion: one still frame for each input. */
  readonly motion: boolean;
  readonly galaxy: FallGalaxy;
  /** Where the galaxy's last frame drew the hole and how its disc is turned (`holeOfDrawn`); null where it was not drawn. */
  readonly hole: HolePaint | null;
  readonly look: Look;
  /** One finger looks round: it lands, and moves `dx` and `dy` points from where it landed. */
  readonly onDragStart: () => void;
  readonly onDrag: (dx: number, dy: number) => void;
  /** The galaxy's own canvas, for the smear. */
  readonly smearFrom: CanvasImageSource | null;
  /** The owner's gallery switch: the smear of the frame. */
  readonly smear: boolean;
  /** The flat stand-in is drawn in place of the shader. */
  readonly flat: boolean;
  readonly onSkip: () => void;
  readonly onLeave: (to: LeaveTo) => void;
  readonly onShaderFailure: (reason: SpaceFailure, detail?: string) => void;
  /** The shader's canvas keeps its drawing buffer (for a screenshot of the gallery's page): the Universe's does not. */
  readonly keepShaderBuffer?: boolean;
  /** How far the screen's own bottom chrome (a tab bar) takes from the layer's bottom, points: the buttons stand above it. Absent: 0. */
  readonly lift?: number;
}

const TARGET = 48;
const QUESTION_HIT = 42;
const WORDS_WIDTH = 168;

const FALLBACK_HOLE = (view: FieldView): HolePaint => ({
  x: view.width / 2,
  y: view.height * 0.455,
  radius: 6.5,
  axisX: 0,
  axisY: -1,
  axisLength: 0.8,
});

/** The hole of a frame the gallery's renderer drew: null where it drew none. */
export function holeOfDrawn(drawn: Pick<GalaxyDrawn, 'anchors' | 'disc'> | null): HolePaint | null {
  const anchor = drawn?.anchors.find((each) => each.kind === 'heart');
  if (drawn === null || anchor === undefined) return null;
  return {
    x: anchor.x,
    y: anchor.y,
    radius: anchor.radiusPx,
    axisX: drawn.disc.axisX,
    axisY: drawn.disc.axisY,
    axisLength: drawn.disc.axisLength,
  };
}

/** One written line of the fall (a caption), at its place. */
function Caption({
  caption,
  view,
  hole,
}: {
  readonly caption: FallCaption;
  readonly view: FieldView;
  readonly hole: HolePaint;
}) {
  const top =
    caption.place.of === 'screen'
      ? view.height * caption.place.heightShare + caption.place.px
      : hole.y + hole.radius * caption.place.holes + caption.place.px;
  const left = caption.place.of === 'screen' ? view.width / 2 : hole.x;
  return (
    <View
      pointerEvents="none"
      style={[styles.caption, { left: left - 160, top, opacity: caption.alpha }]}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text
        variant={caption.mono ? 'monoXs' : 'spaceLabel'}
        color={universe.label}
        align="center"
        style={[styles.shadow, caption.mono ? null : { fontSize: caption.size }]}
      >
        {caption.mono ? caption.text.toUpperCase() : caption.text}
      </Text>
    </View>
  );
}

/** A question on the sky: a button over its ring, and its words under it. */
function Question({
  placed,
  visibility,
  onPress,
}: {
  readonly placed: PlacedQuestion;
  readonly visibility: number;
  readonly onPress: () => void;
}) {
  const { question } = placed;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={question.text}
        accessibilityHint={`Leaves the black hole and flies to ${question.star}`}
        onPress={onPress}
        disabled={visibility < 0.5}
        style={[
          styles.question,
          { left: placed.x - QUESTION_HIT, top: placed.y - QUESTION_HIT + 16, opacity: visibility < 0.02 ? 0 : 1 },
        ]}
        testID={`galaxy-question-${question.id}`}
      />
      {placed.written ? (
        <View
          pointerEvents="none"
          style={[
            styles.words,
            { left: placed.x - WORDS_WIDTH / 2, top: placed.y + placed.radius + 7, opacity: visibility * 0.92 },
          ]}
        >
          <Text
            variant="spaceLabel"
            color={universe.label}
            align="center"
            style={[styles.shadow, { fontSize: placed.textSize }]}
          >
            {placed.lines.join('\n')}
          </Text>
          <Text variant="monoXs" color={universe.label2} align="center" style={styles.shadow}>
            {question.star.toUpperCase()}
          </Text>
        </View>
      ) : null}
    </>
  );
}

/**
 * The fall, drawn over the galaxy (#983): from the flight in to the way out, in layers. Under everything is the galaxy's
 * own canvas (the screen's); then the inside's canvas (the field of questions), the crossing's shader on a canvas of its
 * own (the plunge and the jet, at a pixel ratio of at most 1.25, or the flat stand-in), a canvas of marks over the
 * galaxy (matter, rings, the ship, the smear, the dark and the jet's glow), and the screen's own text and buttons over
 * those: captions, a button for each question, "The way out" and "Leave", and a tap anywhere to go ahead.
 *
 * It decides nothing: which moment it is, where the camera is and what the looking has done are `fall-run.ts`'s and
 * `inside-field.ts`'s, and the owner holds the run.
 */
export function GalaxyFallLayer(props: GalaxyFallLayerProps) {
  const { run, t, size, desktop, motion, galaxy, look, smearFrom, lift = 0 } = props;
  const view: FieldView = { width: size.width, height: size.height, desktop };
  const moment = momentAt(run, t);
  const insideSeconds = insideSecondsAt(run, t);
  const hole = props.hole ?? FALLBACK_HOLE(view);
  const { step } = moment;

  const spiral = useMemo(() => spiralPoints(galaxy.name, galaxy.shape), [galaxy.name, galaxy.shape]);
  const cloud = useMemo(() => fieldCloud(spiral.positions, spiral.sizes, spiral.colours), [spiral]);
  const projected = useMemo(() => projectedFieldFor(cloud), [cloud]);
  const questions = useMemo(() => insideQuestions(galaxy.stars), [galaxy.stars]);
  const assets = useRef<InsideAssets | null>(null);

  const insideShown = step === 'inside' || step === 'jet';
  const looking = lookAt(look, insideSeconds, motion);
  const unfold = unfoldAt(insideSeconds, motion);
  const visibility = insideVisibility(unfold, step === 'jet' ? moment.seconds : null);
  const placed = insideShown ? placeQuestions(questions, looking, view, motion ? t : null) : [];
  const way = insideShown ? wayOutAt(looking, view, insideSeconds) : null;
  const camera = fieldCamera(view);

  // The shader: the plunge, then the jet. Until then it holds the plunge's first frame, drawn once out of sight, so
  // its first real frame does not wait for the program to be built.
  const primed = useMemo(() => shaderOnly(plungeShader(-PLUNGE_SECONDS, size, desktop)), [size, desktop]);
  const shaderFrame =
    step === 'plunge'
      ? shaderOnly(plungeShader(insideSeconds, size, desktop))
      : step === 'jet'
        ? shaderOnly(jetShader(moment.q, moment.seconds, size, desktop))
        : primed;
  // The crossing's own WebGL context is made only from the dive on: its program is built while the dive goes in (`primed`, drawn at no
  // opacity), so the edge and the pull, which can do without it, do not hold a second context.
  const shaderMounted = !props.flat && step !== 'in' && step !== 'edge' && step !== 'pull';
  const shaderOpacity = step === 'plunge' ? 1 : step === 'jet' ? jetOpacity(moment.q) : 0;

  const paintInsideLayer = (ctx: CanvasRenderingContext2D, width: number, height: number): void => {
    if (step === 'plunge') {
      // The inside's two pictures are made here, under the plunge, so the first view of the field does not wait for them.
      assets.current ??= makeInsideAssets(galaxy.shape, spiral);
      if (props.flat) paintFlatPlunge(ctx, width, height, { x: camera.cx, y: camera.cy }, flatPlunge(insideSeconds));
      else {
        ctx.fillStyle = '#020005';
        ctx.fillRect(0, 0, width, height);
      }
      return;
    }
    if (!insideShown) {
      ctx.clearRect(0, 0, width, height);
      return;
    }
    assets.current ??= makeInsideAssets(galaxy.shape, spiral);
    projectField(cloud, unfold, looking, view, motion ? t : null, projected);
    const overhead = seen(OVERHEAD, looking, view);
    paintInside(
      ctx,
      {
        view,
        field: projected,
        clouds: cloudsOf(cloud, unfold, looking, view),
        questions: placed,
        wayOut: way,
        overhead: overheadLight(overhead, view),
        visibility,
        time: motion ? t : null,
      },
      assets.current,
    );
  };

  const paintTopLayer = (ctx: CanvasRenderingContext2D, width: number, height: number): void => {
    const marks = {
      width,
      height,
      moment,
      time: t,
      hole,
      smearFrom,
      smear: props.smear,
      ships: [] as ReturnType<typeof pullShips>,
    };
    switch (step) {
      case 'in':
        paintFall(ctx, { ...marks, ships: [] });
        return;
      case 'edge':
        paintFall(ctx, { ...marks, ships: [edgeShip(moment.seconds, hole.radius, t)] });
        return;
      case 'pull':
        paintFall(ctx, { ...marks, ships: pullShips(moment.q, hole.radius, t) });
        return;
      case 'dive':
        paintFall(ctx, { ...marks, ships: [] });
        paintDark(ctx, width, height, diveDark(moment.q));
        return;
      case 'plunge':
        ctx.clearRect(0, 0, width, height);
        paintDark(ctx, width, height, plungeFadeIn(moment.q));
        return;
      case 'jet':
        ctx.clearRect(0, 0, width, height);
        paintJetGlow(ctx, camera.cx, camera.cy, jetGlow(moment.q));
        return;
      case 'inside':
      case 'out':
        ctx.clearRect(0, 0, width, height);
    }
  };

  // One finger looks round (the prototype's 0.0062 radians a point); nothing zooms, and nothing here can be changed.
  const { onDragStart, onDrag } = props;
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) => insideShown && Math.hypot(gesture.dx, gesture.dy) > 4,
        onPanResponderGrant: () => onDragStart(),
        onPanResponderMove: (_event, gesture) => onDrag(gesture.dx, gesture.dy),
      }),
    [insideShown, onDragStart, onDrag],
  );

  // Keys reach the screen only while the keyboard is inside it (`use-stage-keys.web.ts`). A press on "Fall in", on "Skip"
  // or on a question takes its button away, and the keyboard would be left on the page itself. So when the step changes
  // and nothing of the screen has the keyboard, "Skip" takes it while the fall goes on (Enter and Space then go ahead),
  // and the fall's own layer takes it inside (the arrows look round, Escape leaves).
  const holder = useRef<ComponentRef<typeof View>>(null);
  const skipButton = useRef<ComponentRef<typeof Pressable>>(null);
  const falling = step !== 'inside' && step !== 'out';
  useEffect(() => {
    const layer = holder.current as unknown as HTMLElement | null;
    if (typeof document === 'undefined' || layer === null || layer.contains(document.activeElement)) return;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    const target = falling ? (skipButton.current as unknown as HTMLElement | null) : layer;
    target?.focus();
  }, [step, falling]);

  // A held Enter or Space that began at "Fall in" goes on repeating at whatever then has the keyboard: the layer takes it, so a held key
  // never goes through the steps with Skip. (A key pressed again is a press, and is not stopped.)
  useEffect(() => {
    const layer = holder.current as unknown as HTMLElement | null;
    if (typeof document === 'undefined' || layer === null) return;
    const hold = (event: KeyboardEvent): void => {
      if (event.repeat && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    layer.addEventListener('keydown', hold, true);
    return () => layer.removeEventListener('keydown', hold, true);
  }, []);

  const captions = fallCaptions(moment, galaxy.name);
  // The note stays for five seconds from the start of the plunge; under reduced motion, until the first look.
  const noteShown = motion
    ? insideSeconds >= -PLUNGE_SECONDS && insideSeconds < 3.3 && step !== 'jet'
    : step === 'inside' && !look.touched;
  const soft = (id: string) => `galaxy-fall-${id}`;

  return (
    <View
      ref={holder}
      tabIndex={-1}
      style={styles.layer}
      pointerEvents="box-none"
      role="region"
      aria-label={`The fall into the black hole of ${galaxy.name}`}
      testID="galaxy-fall"
    >
      <FallCanvas testID={soft('inside-canvas')} paint={paintInsideLayer} />
      {shaderMounted ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { opacity: shaderOpacity }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <CrossingStage
            frame={shaderFrame}
            size={size}
            behindSeed=""
            aheadSeed=""
            onFailure={props.onShaderFailure}
            {...(props.keepShaderBuffer === true ? { preserveDrawingBuffer: true } : {})}
          />
        </View>
      ) : null}
      <FallCanvas testID={soft('marks-canvas')} paint={paintTopLayer} />
      {insideShown ? <View style={StyleSheet.absoluteFill} {...responder.panHandlers} testID={soft('look')} /> : null}
      {captions.map((caption) => (
        <Caption key={caption.id} caption={caption} view={view} hole={hole} />
      ))}
      <View style={styles.announce} role="status" accessibilityLiveRegion="polite" testID={soft('announce')}>
        <Text variant="label" color={universe.label}>
          {fallAnnouncement(moment, galaxy.name)}
        </Text>
      </View>
      {placed.map((each) => (
        <Question
          key={each.question.id}
          placed={each}
          visibility={visibility}
          onPress={() => props.onLeave(each.question.ordinal)}
        />
      ))}
      {way === null || step !== 'inside' ? null : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="The way out, overhead"
            onPress={() => props.onLeave('out')}
            style={[
              styles.out,
              {
                left: way.x - Math.max(TARGET / 2, way.radius),
                top: way.y - Math.max(TARGET / 2, way.radius),
                width: Math.max(TARGET, way.radius * 2),
                height: Math.max(TARGET, way.radius * 2),
                borderRadius: Math.max(TARGET / 2, way.radius),
              },
            ]}
            testID={soft('way-out')}
          />
          <View
            pointerEvents="none"
            style={[styles.words, { left: way.x - WORDS_WIDTH / 2, top: way.y + way.radius + 8, opacity: visibility }]}
          >
            <Text variant="spaceLabel" color={universe.label} align="center" style={[styles.shadow, { fontSize: 13 }]}>
              The way out
            </Text>
          </View>
        </>
      )}
      {noteShown ? (
        <View style={[styles.note, { bottom: 120 + lift }]} pointerEvents="none" accessibilityLiveRegion="polite">
          <Text variant="label" color={universe.focus}>
            {insideNote(galaxy.name, questions.length > 0)}
          </Text>
        </View>
      ) : null}
      {step === 'inside' ? (
        <View style={[styles.leaveRow, { bottom: 32 + lift }]} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Leave the black hole by the way out"
            onPress={() => props.onLeave('out')}
            style={styles.leave}
            testID={soft('leave')}
          >
            <Text variant="uiS" color={universe.ink}>
              Leave
            </Text>
          </Pressable>
        </View>
      ) : null}
      {falling ? (
        // A tap anywhere goes ahead to the next step; the button is the same for a keyboard.
        <>
          <Pressable
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            focusable={false}
            onPress={props.onSkip}
            style={StyleSheet.absoluteFill}
            testID={soft('tap')}
          />
          <Pressable
            ref={skipButton}
            accessibilityRole="button"
            accessibilityLabel="Skip to the next step"
            onPress={props.onSkip}
            style={[styles.skip, { bottom: 32 + lift }]}
            testID={soft('skip')}
          >
            <Text variant="uiS" color={universe.ink}>
              Skip ›
            </Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, outlineWidth: 0 },
  caption: { position: 'absolute', width: 320, alignItems: 'center' },
  announce: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  shadow: { textShadowColor: 'rgba(0,0,0,0.95)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 } },
  question: { position: 'absolute', width: QUESTION_HIT * 2, height: QUESTION_HIT * 2, borderRadius: QUESTION_HIT },
  words: { position: 'absolute', width: WORDS_WIDTH, alignItems: 'center', gap: 2 },
  out: { position: 'absolute' },
  note: { position: 'absolute', left: 16, right: 16 },
  leaveRow: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  leave: {
    minHeight: TARGET,
    paddingHorizontal: 28,
    borderRadius: 999,
    justifyContent: 'center',
    backgroundColor: universe.paper,
  },
  skip: {
    position: 'absolute',
    right: 16,
    minHeight: TARGET,
    paddingHorizontal: 20,
    borderRadius: 999,
    justifyContent: 'center',
    backgroundColor: universe.paper,
    opacity: 0.9,
  },
});
