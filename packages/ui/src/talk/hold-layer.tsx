import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type HostInstance,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layer, travelDuration } from '@knowscroll/design-tokens';
import { useDisplay } from '../display/display';
import { FocusHaloProvider } from '../display/focus-halo';
import { dialogHostSemantics, dialogSemantics } from '../display/semantics';
import { FadeIn, PopIn, SlideIn, Travel, useTalkMotion, type Spot } from '../motion';
import { useOverlayHistory } from '../overlay/overlay-history';
import { usePageInert } from '../overlay/page-inert';
import { holdPlace, MORE, pickerSpot, reactionAt, type Point, type WindowRect } from './hold-place';
import { ReactionGlyph } from './reaction-glyph';
import type { ReactionKind } from './reaction-kinds';
import { ReactionPicker } from './reaction-picker';
import { useTalkTheme } from './talk-theme';

/** The height the actions are taken to have until they have been measured. */
const USUAL_MENU = 156;
/** How much a held message grows. */
const LIFT = 0.04;

/** For the message that is held: its finger is still down and never touches the layer itself. */
export interface HoldHandle {
  readonly moveTo: (point: Point) => void;
  /** It lifted: the reaction it was on is picked, the + opens all emoji. Anywhere else the menu stays open. */
  readonly letGo: () => void;
  /** An action was done: the chat comes back, then `onClose` is called. */
  readonly leave: () => void;
}

export interface HoldLayerProps {
  readonly ref?: Ref<HoldHandle>;
  /** Where the held message is in the window. Undefined while none is held. */
  readonly at: WindowRect | undefined;
  /** The menu's accessible name ("Message options"). */
  readonly title: string;
  /** The side the message sits on. */
  readonly align: 'start' | 'end';
  /** The chat's own column: beside a list and a panel only it dims. The whole window without one. */
  readonly column?: WindowRect | undefined;
  /** The message, drawn again over the dimmed chat. */
  readonly message: ReactNode;
  /** The reactions the reader already gave. Absent, with `onPick`, where nothing can be said any more. */
  readonly held?: ReadonlySet<ReactionKind> | undefined;
  readonly onPick?: ((kind: ReactionKind) => void) | undefined;
  /** False for one that cannot be given now. Then all emoji open in its place, and say why. */
  readonly canPick?: ((kind: ReactionKind) => boolean) | undefined;
  /** All emoji, behind a + at the end of the five (D-516). What is picked there closes the menu with `leave`. */
  readonly emoji?: HeldEmoji | undefined;
  /** Where the picked reaction lands, once its chip has a place. */
  readonly landing?: Spot | undefined;
  /** The chat starts to come back: the message itself can be shown again, under its copy. */
  readonly onLeave?: (() => void) | undefined;
  /** Esc, Back, a tap on the dimmed chat, a reaction that has landed. An action that opens
   *  something else closes it at once by taking `at` away. */
  readonly onClose: () => void;
  /** The actions: a `MenuList`. */
  readonly children: ReactNode;
}

export interface HeldEmoji {
  readonly picker: ReactNode;
  readonly width: number;
  readonly height: number;
  /** A phone: across the foot of the window. Elsewhere they stand under the message, where the actions were. */
  readonly sheet: boolean;
}

/**
 * The menu of a held message. The message lifts out of the dimmed chat, with the five reactions above it and its actions
 * under it; the + behind the five puts all emoji in their place. A new reaction flies from its place in the pill to its chip on the message. It is an overlay and not a route,
 * like the sheets: Esc, Back and a tap on the dimmed chat close only the menu.
 */
export function HoldLayer({ at, ...props }: HoldLayerProps) {
  return at === undefined ? null : <Held at={at} {...props} />;
}

function Held({
  ref,
  at,
  title,
  align,
  column,
  message,
  held,
  onPick,
  canPick,
  emoji,
  landing,
  onLeave,
  onClose,
  children,
}: HoldLayerProps & { readonly at: WindowRect }) {
  const theme = useTalkTheme();
  const { reduced, timing } = useTalkMotion();
  const { width } = useDisplay();
  const { height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const [menuHeight, setMenuHeight] = useState(USUAL_MENU);
  const [over, setOver] = useState<ReactionKind | undefined>(undefined);
  /** The + was pressed. */
  const [more, setMore] = useState(false);
  /** The chat is coming back: nothing here can be used any more. */
  const [leaving, setLeaving] = useState(false);
  const [flying, setFlying] = useState<{ readonly kind: ReactionKind; readonly from: Spot } | undefined>(undefined);
  const open = !leaving;
  /** All emoji stand there. When the chat ends meanwhile they go, and what can still be done comes back. */
  const all = more && emoji !== undefined;
  const choosing = open && !all;
  const leave = () => {
    if (leaving) return;
    setLeaving(true);
    onLeave?.();
  };
  useOverlayHistory(open, leave);
  usePageInert(open);

  const canReact = held !== undefined && onPick !== undefined;
  const stand = { message: at, window: { width, height }, safe, align };
  const place = holdPlace({ ...stand, menuHeight, reactions: canReact, more: emoji !== undefined });
  /** Where all emoji stand, once they are open, and the message over them. */
  const among = all
    ? holdPlace({ ...stand, menuHeight: emoji.height, menuWide: emoji.width, reactions: false })
    : undefined;
  const spot = (among ?? place).message;
  const side: ViewStyle = align === 'start' ? { left: at.x } : { right: width - at.x - at.width };
  const corner = align === 'start' ? 'left' : 'right';

  const pick = (kind: ReactionKind) => {
    if (!canReact || leaving) return;
    if (emoji !== undefined && canPick?.(kind) === false) {
      setMore(true);
      return;
    }
    leave();
    if (!reduced && !held.has(kind)) setFlying({ kind, from: pickerSpot(kind, place.picker) });
    onPick(kind);
  };
  useImperativeHandle(ref, () => ({
    moveTo: (point) => setOver(canReact && choosing ? reactionAt(point, place.picker) : undefined),
    letGo: () => {
      setOver(undefined);
      if (over === MORE) setMore(true);
      else if (over !== undefined) pick(over);
    },
    leave,
  }));

  /** The dimmed chat is clear again. A flight still under way closes the menu itself when it lands. */
  const cleared = () => {
    if (flying === undefined) onClose();
  };
  const overdue = useEffectEvent(onClose);
  useEffect(() => {
    if (flying === undefined) return undefined;
    // The chip may never get a place (the message was just removed): the menu must not stay for it.
    const timer = setTimeout(overdue, travelDuration(Infinity) + 300);
    return () => clearTimeout(timer);
  }, [flying]);

  const lifted = useSharedValue(0);
  useEffect(() => {
    lifted.value = withTiming(open ? 1 : 0, timing(open ? 'pop' : 'exit'));
  }, [lifted, open, timing]);
  const way = at.y - spot.top;
  /** How far the message still is from the place it has over the emoji. */
  const aside = useSharedValue(0);
  const before = useRef(spot.top);
  useLayoutEffect(() => {
    const from = before.current - spot.top;
    before.current = spot.top;
    if (all && from !== 0 && !reduced) {
      aside.value = from;
      aside.value = withTiming(0, timing('slide'));
    }
  }, [all, aside, reduced, spot.top, timing]);
  const pose = useAnimatedStyle(() => {
    const up = reduced ? 1 : lifted.value;
    return {
      opacity: reduced || !open ? Math.min(1, lifted.value) : 1,
      transform: [{ translateY: way * (1 - up) + aside.value }, { scale: 1 + LIFT * up }],
    };
  }, [open, reduced, way]);

  const actions = <View onLayout={(event) => setMenuHeight(event.nativeEvent.layout.height)}>{children}</View>;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={leave}
      statusBarTranslucent
      {...dialogHostSemantics(title)}
    >
      <View style={styles.window} pointerEvents={open ? 'auto' : 'none'}>
        <FadeIn
          show={open}
          onGone={cleared}
          testID="hold-dim"
          style={[
            styles.dim,
            column === undefined ? styles.everywhere : rectStyle(column),
            { backgroundColor: theme.dim },
            blur,
          ]}
        >
          {null}
        </FadeIn>
        <View
          {...dialogSemantics(title)}
          pointerEvents="box-none"
          testID="hold-menu"
          // It takes the focus when it opens, so no reaction is marked before the keyboard goes to one.
          tabIndex={-1}
          style={[styles.everywhere, styles.contents, noOutline]}
        >
          <Animated.View
            style={[
              styles.piece,
              styles.message,
              side,
              // As wide as the one in the chat, so its words break in the same places.
              {
                width: Math.ceil(at.width),
                top: spot.top,
                maxHeight: spot.maxHeight + 4,
                transformOrigin: `${corner} center`,
              },
              at.height > spot.maxHeight ? styles.cut : null,
              pose,
            ]}
          >
            {message}
          </Animated.View>
          {/* These stand on paper in the dark too, where the yellow ring needs its dark band. */}
          <FocusHaloProvider value={theme.surface === 'dark' ? 'dark' : undefined}>
            {canReact ? (
              <PopIn
                show={choosing}
                testID="hold-picker"
                style={[
                  styles.piece,
                  { left: place.picker.left, top: place.picker.top, transformOrigin: `${corner} bottom` },
                ]}
              >
                <ReactionPicker
                  held={held}
                  onPick={pick}
                  onMore={emoji === undefined ? undefined : () => setMore(true)}
                  size={place.picker.size}
                  over={over}
                  nearest={align === 'start' ? 'spark' : 'question'}
                />
              </PopIn>
            ) : null}
            <PopIn
              show={choosing}
              style={[
                styles.piece,
                {
                  left: place.menuLeft,
                  top: place.menuTop,
                  width: place.menuWidth,
                  transformOrigin: `${corner} top`,
                },
              ]}
            >
              {place.menuHeight < menuHeight ? (
                <ScrollView style={[styles.low, { maxHeight: place.menuHeight }]} testID="hold-actions-scroll">
                  {actions}
                </ScrollView>
              ) : (
                actions
              )}
            </PopIn>
            {emoji === undefined || among === undefined ? null : emoji.sheet ? (
              <SlideIn
                from="bottom"
                distance={emoji.height / 2}
                show={open}
                testID="hold-emoji"
                style={[styles.piece, styles.foot, { bottom: styles.foot.left + safe.bottom }]}
              >
                <FocusHere>{emoji.picker}</FocusHere>
              </SlideIn>
            ) : (
              <PopIn
                show={open}
                testID="hold-emoji"
                style={[styles.piece, { left: among.menuLeft, top: among.menuTop, transformOrigin: `${corner} top` }]}
              >
                {emoji.picker}
              </PopIn>
            )}
          </FocusHaloProvider>
        </View>
        <Pressable
          onPress={leave}
          accessible={false}
          importantForAccessibility="no"
          focusable={false}
          tabIndex={-1}
          testID="hold-scrim"
          style={styles.everywhere}
        />
        {flying === undefined || landing === undefined ? null : (
          <Travel from={flying.from} to={landing} onArrive={onClose} testID="flying-reaction">
            <ReactionGlyph kind={flying.kind} size={landing.size} />
          </Travel>
        )}
      </View>
    </Modal>
  );
}

/** The + that was pressed is gone, so the focus goes on to what came for it. A picker under a pointer takes it itself. */
function FocusHere({ children }: { readonly children: ReactNode }) {
  const here = useRef<HostInstance>(null);
  useEffect(() => {
    if (Platform.OS === 'web') (here.current as unknown as HTMLElement | null)?.focus();
  }, []);
  return (
    <View ref={here} tabIndex={-1} style={noOutline}>
      {children}
    </View>
  );
}

const rectStyle = ({ x, y, width, height }: WindowRect): ViewStyle => ({ left: x, top: y, width, height });

/** The web blurs the chat under the dim; on a phone the dim alone is drawn. */
const blur = Platform.OS === 'web' ? ({ backdropFilter: 'blur(5px)' } as ViewStyle) : null;

/** The menu as a whole is not marked when it takes the focus; its buttons are. */
const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as ViewStyle) : null;

const styles = StyleSheet.create({
  window: { flex: 1 },
  everywhere: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  dim: { position: 'absolute' },
  contents: { zIndex: layer.sheet },
  piece: { position: 'absolute' },
  /** On a phone all emoji stand at its foot, as far from its edges as the menu. */
  foot: { left: 12, right: 12 },
  /** Over the shadows of the two cards beside it. */
  message: { zIndex: 1 },
  cut: { overflow: 'hidden' },
  /** A window too low for every action: they scroll inside the corners of their card. */
  low: { borderRadius: 20 },
});
