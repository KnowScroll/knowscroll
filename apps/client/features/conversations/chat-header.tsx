import { useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type HostInstance } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { borderWidth, radius, spacing } from '@knowscroll/design-tokens';
import {
  glassBlur,
  HeaderBand,
  Icon,
  PressScale,
  Text,
  useDisplay,
  useFocusRing,
  useFocusOnMount,
  usePress,
  useTalkTheme,
  type Spot,
} from '@knowscroll/ui';
import { useFaceFlight } from './chat-opening';

/** How much of the top of a chat is under the header: its messages start below this. */
export const CHAT_HEADER_ROOM = 110;
/** The see-through band behind the header, which the messages fade under. */
const BAND = 134;
const FACE = { phone: 54, desktop: 46 };
const NAME_WIDTH = 186;
/** Kept free on both sides of the name, so a long one never runs under a button. */
const SIDE = 84;
/** More than this is drawn as "99+", which still fits beside the name. Its accessible name has the number. */
const MOST = 99;

export interface ChatHeaderProps {
  /** Absent while Talk's list stands beside the chat. */
  readonly back?:
    | {
        /** How many other chats have something new. */
        readonly waiting: number;
        readonly onPress: () => void;
        /** It leaves the chat for Talk, or brings back the list beside the chat that was put away (#1055). */
        readonly to?: 'talk' | 'list';
        /** The list was put away just now: the keyboard's focus goes to the button that brings it back. */
        readonly justNow?: boolean;
      }
    | undefined;
  /** Who or what the chat is with, drawn this many px across. */
  readonly face?: ((size: number) => ReactNode) | undefined;
  readonly name: string;
  /** Opens the card behind the face and the name. It is told where the face stands in the window. */
  readonly onOpen?: ((from: Spot) => void) | undefined;
  /** What that button is called, where it isn't a person's card. */
  readonly opens?: string | undefined;
  /** One round button at the right, where a chat has one. */
  readonly right?: ReactNode;
}

const labels = { talk: 'Back to Talk', list: 'Show the chat list' } as const;
const withWaiting = (label: string, waiting: number): string =>
  waiting === 0 ? label : `${label}, ${String(waiting)} ${waiting === 1 ? 'chat' : 'chats'} waiting`;

function Back({ waiting, onPress, to = 'talk', justNow = false }: NonNullable<ChatHeaderProps['back']>) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  const button = useRef<HostInstance>(null);
  useFocusOnMount(button, justNow, false);
  const list = to === 'list';
  return (
    <PressScale
      {...focus.props}
      ref={button}
      accessibilityRole="button"
      accessibilityLabel={withWaiting(labels[to], waiting)}
      onPress={onPress}
      testID={list ? 'chat-show-list' : 'chat-back'}
      style={[
        styles.back,
        list ? styles.toList : null,
        { backgroundColor: theme.bar.fill, borderColor: theme.bar.edge },
        glassBlur(),
        focus.style,
      ]}
    >
      <Icon name={list ? 'sideColumn' : 'back'} size={20} strokeWidth={list ? 2.2 : 2.6} color={theme.bar.text} />
      {waiting === 0 ? null : (
        <Text variant="ui" color={theme.bar.text}>
          {waiting > MOST ? `${String(MOST)}+` : String(waiting)}
        </Text>
      )}
    </PressScale>
  );
}

/**
 * The header of a chat (D-505): the face in the middle with the name under it, and Back at the left with how many other
 * chats wait. It has no bar: it stands over the messages, which scroll under it. Everything else about the chat is
 * behind the face and the name, which are one button.
 */
export function ChatHeader({ back, face, name, onOpen, opens, right }: ChatHeaderProps) {
  const theme = useTalkTheme();
  const insets = useSafeAreaInsets();
  const size = useDisplay().breakpoint === 'desktop' ? FACE.desktop : FACE.phone;
  const focus = useFocusRing(theme.focusTone);
  const press = usePress();
  const place = useRef<HostInstance>(null);
  const flight = useFaceFlight();
  const button = useRef<HostInstance>(null);
  // A thread has no face before it is known which part the person is on. Its card opens from the name then.
  const open = () =>
    (place.current ?? button.current)?.measureInWindow((x, y, width) => onOpen?.({ x, y, size: width }));
  return (
    <View style={styles.header} pointerEvents="box-none">
      <HeaderBand style={{ ...styles.band, top: -insets.top, height: BAND + insets.top }} />
      {back === undefined ? null : <Back {...back} />}
      <View style={styles.middle} pointerEvents="box-none">
        <Animated.View style={[styles.person, press.pose]}>
          {face === undefined ? null : (
            <View
              ref={place}
              collapsable={false}
              onLayout={() => (place.current === null ? undefined : flight?.land(place.current, face(size)))}
              style={flight?.onItsWay === true ? styles.onItsWay : null}
              testID="chat-face"
            >
              {face(size)}
            </View>
          )}
          <View
            style={[
              styles.name,
              { backgroundColor: theme.bar.fill, borderColor: theme.bar.edge },
              glassBlur(),
              face === undefined ? styles.alone : null,
              onOpen === undefined ? styles.still : null,
            ]}
          >
            <Text variant="uiS" heading={1} numberOfLines={1} color={theme.bar.text} style={styles.words}>
              {name}
            </Text>
            {onOpen === undefined ? null : <Icon name="forward" size={13} strokeWidth={2.6} color={theme.bar.text} />}
          </View>
          {onOpen === undefined ? null : (
            // Beside the name and not around it, so a screen reader still has the name as the page's heading.
            <Pressable
              ref={button}
              {...focus.props}
              accessibilityRole="button"
              accessibilityLabel={opens ?? `Open ${name}’s card`}
              aria-haspopup="dialog"
              onPress={open}
              onPressIn={press.onPressIn}
              onPressOut={press.onPressOut}
              testID="chat-name"
              style={[styles.whole, focus.style]}
            />
          )}
        </Animated.View>
      </View>
      {right === undefined ? null : <View style={styles.right}>{right}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5 },
  band: { position: 'absolute', left: 0, right: 0 },
  middle: { alignItems: 'center', paddingTop: spacing[3], paddingHorizontal: SIDE },
  person: { alignItems: 'center', maxWidth: '100%' },
  /** Its place is kept for the one that flies to it. */
  onItsWay: { opacity: 0 },
  name: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
    minHeight: 27,
    maxWidth: '100%',
    marginTop: -5,
    paddingLeft: spacing[3],
    paddingRight: 7,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
  },
  /** With no face over it the name stands level with Back. */
  alone: { marginTop: 26 },
  /** Nothing behind it to open, so no arrow. */
  still: { paddingRight: spacing[3] },
  words: { flexShrink: 1, maxWidth: NAME_WIDTH },
  whole: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: radius.panel },
  back: {
    position: 'absolute',
    left: 14,
    top: 30,
    minWidth: 44,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    paddingLeft: spacing[2],
    paddingRight: 11,
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
  },
  /** Its picture stands in the middle, where an arrow leans to the left. */
  toList: { gap: 6, paddingLeft: 11 },
  right: { position: 'absolute', right: 14, top: 30 },
});
