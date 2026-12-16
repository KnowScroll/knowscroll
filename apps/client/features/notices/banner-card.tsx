import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type HostInstance,
  type ViewStyle,
} from 'react-native';
import { manyBannerWords, messageBannerWords, noticeBannerWords, type Banner } from '@knowscroll/client-core';
import { radius, space, spacing } from '@knowscroll/design-tokens';
import { Icon, IconButton, Text, useFocusRing } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import { useBannerClock } from './use-banner-clock';
import { useFlickAway } from './use-flick-away';

const FACE = 40;

function wordsOf(banner: Banner) {
  if (banner.kind === 'notice') return noticeBannerWords(banner.notice);
  return banner.kind === 'message' ? messageBannerWords(banner.message) : manyBannerWords(banner.messages);
}

function BannerFace({ banner }: { readonly banner: Banner }) {
  const person =
    banner.kind === 'message' ? banner.message.from : banner.kind === 'notice' ? banner.notice.actor : null;
  if (person?.kind === 'person') return <PersonAvatar person={person} size={FACE} />;
  // A resident, a room that KnowScroll made, or several chats: no face of one person.
  return (
    <View style={styles.mark} testID="banner-mark" aria-hidden>
      <Icon name={person?.kind === 'resident' ? 'spark' : 'talk'} size={20} color={space.onControl} />
    </View>
  );
}

/**
 * One banner (D-508): where and that it is now, who, and the words. A tap opens it, × or a flick up puts it away, and left
 * alone it goes after 4 seconds; not while it is touched, pointed at or has the focus. It is dark on every page, also in Light.
 */
export function BannerCard({
  banner,
  about,
  leaving = false,
  onOpen,
  onAway,
  onOver,
}: {
  readonly banner: Banner;
  /** What it shows now: with other words in it, its time starts again. */
  readonly about: string;
  /** It is on its way out: nothing in it can be pressed. */
  readonly leaving?: boolean;
  /** With the place of its face, from where the face goes to the chat. */
  readonly onOpen: (face: HostInstance | null) => void;
  readonly onAway: () => void;
  readonly onOver: () => void;
}) {
  const words = wordsOf(banner);
  useToldToVoiceOver(words.action);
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
          <BannerFace banner={banner} />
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

/** The host is a live region, which iOS does not have: there the words are told when they come and when they change. */
function useToldToVoiceOver(words: string) {
  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(words);
  }, [words]);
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
  mark: {
    width: FACE,
    height: FACE,
    borderRadius: FACE / 2,
    backgroundColor: space.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  press: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing[3], minHeight: 44 },
  text: { flex: 1, gap: spacing['0.5'] },
  where: { textTransform: 'uppercase' },
});
