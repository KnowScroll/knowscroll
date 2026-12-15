import { useEffect, useEffectEvent, useImperativeHandle, useState, type ReactNode, type Ref } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layer, travelDuration } from '@knowscroll/design-tokens';
import { useDisplay } from '../display/display';
import { FocusHaloProvider } from '../display/focus-halo';
import { dialogHostSemantics, dialogSemantics } from '../display/semantics';
import { FadeIn, PopIn, Travel, useTalkMotion, type Spot } from '../motion';
import { useOverlayHistory } from '../overlay/overlay-history';
import { usePageInert } from '../overlay/page-inert';
import { holdPlace, pickerSpot, reactionAt, type Point, type WindowRect } from './hold-place';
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
  /** It lifted: the reaction it was on is picked. Anywhere else the menu stays open. */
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

/**
 * The menu of a held message. The message lifts out of the dimmed chat, with the five reactions above it and its actions
 * under it. A new reaction flies from its place in the pill to its chip on the message. It is an overlay and not a route,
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
  /** The chat is coming back: nothing here can be used any more. */
  const [leaving, setLeaving] = useState(false);
  const [flying, setFlying] = useState<{ readonly kind: ReactionKind; readonly from: Spot } | undefined>(undefined);
  const open = !leaving;
  const leave = () => {
    if (leaving) return;
    setLeaving(true);
    onLeave?.();
  };
  useOverlayHistory(open, leave);
  usePageInert(open);

  const canReact = held !== undefined && onPick !== undefined;
  const place = holdPlace({ message: at, window: { width, height }, safe, menuHeight, reactions: canReact, align });
  const side: ViewStyle = align === 'start' ? { left: at.x } : { right: width - at.x - at.width };
  const corner = align === 'start' ? 'left' : 'right';

  const pick = (kind: ReactionKind) => {
    if (!canReact || leaving) return;
    leave();
    if (!reduced && !held.has(kind)) setFlying({ kind, from: pickerSpot(kind, place.picker) });
    onPick(kind);
  };
  useImperativeHandle(ref, () => ({
    moveTo: (point) => setOver(canReact && open ? reactionAt(point, place.picker) : undefined),
    letGo: () => {
      setOver(undefined);
      if (over !== undefined) pick(over);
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
  const way = at.y - place.message.top;
  const pose = useAnimatedStyle(() => {
    const up = reduced ? 1 : lifted.value;
    return {
      opacity: reduced || !open ? Math.min(1, lifted.value) : 1,
      transform: [{ translateY: way * (1 - up) }, { scale: 1 + LIFT * up }],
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
                top: place.message.top,
                maxHeight: place.message.maxHeight + 4,
                transformOrigin: `${corner} center`,
              },
              at.height > place.message.maxHeight ? styles.cut : null,
              pose,
            ]}
          >
            {message}
          </Animated.View>
          {/* These stand on paper in the dark too, where the yellow ring needs its dark band. */}
          <FocusHaloProvider value={theme.surface === 'dark' ? 'dark' : undefined}>
            {canReact ? (
              <PopIn
                show={open}
                testID="hold-picker"
                style={[
                  styles.piece,
                  { left: place.picker.left, top: place.picker.top, transformOrigin: `${corner} bottom` },
                ]}
              >
                <ReactionPicker
                  held={held}
                  onPick={pick}
                  size={place.picker.size}
                  over={over}
                  nearest={align === 'start' ? 'spark' : 'question'}
                />
              </PopIn>
            ) : null}
            <PopIn
              show={open}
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
  /** Over the shadows of the two cards beside it. */
  message: { zIndex: 1 },
  cut: { overflow: 'hidden' },
  /** A window too low for every action: they scroll inside the corners of their card. */
  low: { borderRadius: 20 },
});
