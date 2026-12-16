import { usePathname, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  bannerFor,
  manyBannerWords,
  markNoticesRead,
  messageBannerWords,
  noticeBannerWords,
  type AccountScope,
  type Banner,
} from '@knowscroll/client-core';
import { content, layer, layout, spacing } from '@knowscroll/design-tokens';
import { Icon, SlideIn, useDisplay } from '@knowscroll/ui';
import { useAccountScopeIfPresent } from '../../providers/account-scope';
import { chatOpens } from '../conversations/chat-opening';
import { conversationHref } from '../conversations/conversation-links';
import { PersonAvatar } from '../conversations/person-avatar';
import { discussionHref, roomHref } from '../rooms/room-links';
import { useIsReading } from '../scroll/reading-now';
import { threadHref } from '../threads/thread-links';
import { BannerCard, BANNER_FACE } from './banner-card';
import { bannerPlace } from './banner-place';
import { useBanners } from './use-banners';

/** Talk, where an invitation to a new room waits above the list, and where several chats are told apart. */
const TALK_HREF = '/conversations';
/** The way up out of the window, for a banner of three lines. */
const FROM_ABOVE = 120;
const LEAVES_IN = 240;
/** The next one waits this long after the last has gone. */
const BETWEEN = 300;

/** What a banner shows now. Other words in it are news, and start its time again. */
function aboutOf(banner: Banner): string {
  if (banner.kind === 'notice') return banner.key;
  const messages = banner.kind === 'message' ? [banner.message] : banner.messages;
  return [banner.key, ...messages.map(({ chatId, sequence }) => `${chatId}/${String(sequence)}`)].join(' ');
}

function wordsOf(banner: Banner) {
  if (banner.kind === 'notice') return noticeBannerWords(banner.notice);
  return banner.kind === 'message' ? messageBannerWords(banner.message) : manyBannerWords(banner.messages);
}

function BannerFace({ banner }: { readonly banner: Banner }) {
  const person =
    banner.kind === 'message' ? banner.message.from : banner.kind === 'notice' ? banner.notice.actor : null;
  if (person?.kind === 'person') return <PersonAvatar person={person} size={BANNER_FACE} />;
  // A resident, a room that KnowScroll made, or several chats: no face of one person.
  return (
    <View style={styles.mark} aria-hidden>
      <Icon name={person?.kind === 'resident' ? 'spark' : 'talk'} size={20} color={content.ink} />
    </View>
  );
}

/** What is on the screen: nothing, a banner, one on its way out, or the moment before the next. */
type Stage =
  | { readonly at: 'empty' }
  | { readonly at: 'shown'; readonly banner: Banner; readonly about: string }
  | { readonly at: 'leaving'; readonly banner: Banner; readonly about: string }
  | { readonly at: 'between' };

function SignedInBanners({ scope }: { readonly scope: AccountScope }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { breakpoint, width } = useDisplay();
  const place = bannerPlace(usePathname(), { breakpoint, width, reading: useIsReading() });
  const { notice, messages, over } = useBanners(scope, place);
  const [stage, setStage] = useState<Stage>({ at: 'empty' });

  if (stage.at === 'empty' || stage.at === 'shown') {
    const banner = bannerFor(stage.at === 'shown' ? stage.banner.key : undefined, {
      notice,
      messages,
      reading: place.reading,
    });
    if (banner === undefined) {
      if (stage.at === 'shown') setStage({ ...stage, at: 'leaving' });
    } else {
      const about = aboutOf(banner);
      if (stage.at === 'empty' || stage.about !== about) setStage({ at: 'shown', banner, about });
    }
  }
  useEffect(() => {
    if (stage.at !== 'between') return;
    const next = setTimeout(() => setStage({ at: 'empty' }), BETWEEN);
    return () => clearTimeout(next);
  }, [stage.at]);

  const open = (banner: Banner, face: HostInstance | null) => {
    over(banner);
    if (banner.kind === 'many') return router.push(TALK_HREF);
    if (banner.kind === 'message') {
      const { chatId, opens } = banner.message;
      chatOpens(chatId, opens.kind === 'direct' ? face : null);
      return router.push(opens.kind === 'direct' ? conversationHref(opens.ref) : threadHref(opens.ref));
    }
    const { kind, room, discussionId } = banner.notice;
    readNotice(banner);
    // An invitation is answered in Talk: the room it is for can't be opened yet.
    if (kind === 'match_invite') router.push(TALK_HREF);
    else router.push(discussionId === undefined ? roomHref(room.roomId) : discussionHref(room.roomId, discussionId));
  };
  // Opening a notice or putting it away reads it. A message is read where it is said, in its chat.
  const readNotice = (banner: Banner) => {
    if (banner.kind === 'notice')
      void markNoticesRead(scope, { kind: 'notice', noticeId: banner.notice.noticeId }).catch(() => undefined);
  };

  return (
    <View
      pointerEvents="box-none"
      aria-live="polite"
      style={[styles.host, { top: insets.top + spacing[3] }]}
      testID="banner-host"
    >
      {stage.at === 'empty' || stage.at === 'between' ? null : (
        <SlideIn
          key={stage.banner.key}
          from="top"
          distance={FROM_ABOVE}
          show={stage.at === 'shown'}
          leaveFor={LEAVES_IN}
          onGone={() => setStage({ at: 'between' })}
          style={styles.place}
        >
          <BannerCard
            about={stage.about}
            words={wordsOf(stage.banner)}
            face={<BannerFace banner={stage.banner} />}
            leaving={stage.at === 'leaving'}
            onOpen={(face) => open(stage.banner, face)}
            onAway={() => {
              over(stage.banner);
              readNotice(stage.banner);
            }}
            onOver={() => over(stage.banner)}
          />
        </SlideIn>
      )}
    </View>
  );
}

/**
 * The banners of the app (D-508; D-170 and #965 before it): wherever the person is, a message in another chat, a mention in
 * another room, or an invitation to a new room comes down from the top, one at a time. They say what arrives while the app
 * is open and never what was already waiting. Nothing is shown signed out.
 */
export function BannerHost() {
  const { state } = useAccountScopeIfPresent();
  return state.status === 'signed_in' ? <SignedInBanners scope={state.scope} /> : null;
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: spacing['2.5'],
    right: spacing['2.5'],
    zIndex: layer.toast,
    alignItems: 'center',
  },
  place: { width: '100%', maxWidth: layout.measureDesktop },
  mark: {
    width: BANNER_FACE,
    height: BANNER_FACE,
    borderRadius: BANNER_FACE / 2,
    backgroundColor: content.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
