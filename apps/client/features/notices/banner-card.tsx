import { useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View, type HostInstance, type ViewStyle } from 'react-native';
import type { BannerWords } from '@knowscroll/client-core';
import { radius, space, spacing } from '@knowscroll/design-tokens';
import { IconButton, Text, useFocusRing } from '@knowscroll/ui';
import { useBannerClock } from './use-banner-clock';
import { useFlickAway } from './use-flick-away';

/** How wide a banner's face is. */
export const BANNER_FACE = 40;

/**
 * One banner (D-508): where and that it is now, who, and the words. A tap opens it, × or a flick up puts it away, and left
 * alone it goes after 4 seconds; not while it is touched, pointed at or has the focus. It is dark on every page, also in Light.
 */
export function BannerCard({
  about,
  words,
  face,
  leaving = false,
  onOpen,
  onAway,
  onOver,
}: {
  /** What it shows now: with other words in it, its time starts again. */
  readonly about: string;
  readonly words: BannerWords;
  readonly face: ReactNode;
  /** It is on its way out: nothing in it can be pressed. */
  readonly leaving?: boolean;
  /** With the place of its face, from where the face goes to the chat. */
  readonly onOpen: (face: HostInstance | null) => void;
  readonly onAway: () => void;
  readonly onOver: () => void;
}) {
  const focus = useFocusRing('onDark');
  const faceRef = useRef<HostInstance>(null);
  const [touched, setTouched] = useState(false);
  const [over, setOver] = useState(false);
  const [focused, setFocused] = useState(false);
  const flick = useFlickAway(onAway);
  useBannerClock(leaving ? undefined : about, touched || over || focused, onOver);
  return (
    <Animated.View
      style={[styles.card, blur, flick.follow]}
      pointerEvents={leaving ? 'none' : 'auto'}
      onTouchStart={(event) => {
        setTouched(true);
        flick.handlers.onTouchStart(event);
      }}
      onTouchMove={flick.handlers.onTouchMove}
      onTouchEnd={() => {
        setTouched(false);
        flick.handlers.onTouchEnd();
      }}
      onTouchCancel={() => {
        setTouched(false);
        flick.handlers.onTouchCancel();
      }}
      onPointerEnter={(event) => setOver(event.nativeEvent.pointerType === 'mouse')}
      onPointerLeave={() => setOver(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      testID="chat-banner"
    >
      <Pressable
        {...focus.props}
        role="button"
        accessibilityLabel={words.action}
        onPress={() => {
          if (!flick.justFlicked()) onOpen(faceRef.current);
        }}
        style={[styles.press, focus.style]}
        testID="banner-open"
      >
        <View ref={faceRef} collapsable={false} aria-hidden>
          {face}
        </View>
        <View style={styles.text}>
          <Text variant="monoXs" color={space.label2} numberOfLines={1} style={styles.where}>
            {words.label}
          </Text>
          <Text variant="ui" color={space.label} numberOfLines={1}>
            {words.lead}
          </Text>
          {words.words === undefined ? null : (
            <Text variant="meta" color={space.label2} numberOfLines={2}>
              {words.words}
            </Text>
          )}
        </View>
      </Pressable>
      <IconButton icon="close" label="Close" variant="onSpaceDark" size={44} onPress={onAway} testID="banner-close" />
    </Animated.View>
  );
}

/** What is behind it, out of focus, where a browser can do that. */
const blur = Platform.OS === 'web' ? ({ backdropFilter: 'blur(20px)' } as ViewStyle) : null;

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingVertical: spacing['2.5'],
    paddingLeft: spacing[3],
    paddingRight: spacing[2],
    borderRadius: radius.navPillCompact,
    boxShadow: '0px 16px 40px rgba(0,0,0,0.5)',
    borderWidth: 1,
    borderColor: space.edge,
    backgroundColor: space.banner,
  },
  press: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing[3], minHeight: 44 },
  text: { flex: 1, gap: spacing['0.5'] },
  where: { textTransform: 'uppercase' },
});
