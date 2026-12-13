import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import {
  createRoomLinkPage,
  type AccountScope,
  type RoomLinkPage,
  type RoomLinkPageState,
} from '@knowscroll/client-core';
import { borderWidth, content, radius, spacing } from '@knowscroll/design-tokens';
import { Banner, Button, IconButton, Icon, Skeleton, StateBlock, Tag, Text } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { discardInitialNativeLink } from '../../platform/capability-link';
import { useAccountScope } from '../../providers/account-scope';
import { PersonAvatar } from '../conversations/person-avatar';
import { ScreenFrame } from '../shell/screen-frame';
import { FormField } from './form-field';
import { RoomBand } from './identity/room-band';
import { RoomEmblem } from './identity/room-emblem';
import { insideWords, REFUSAL_WORDS } from './link-words';
import { roomTokenFromLink, takeBrowserRoomToken } from './room-invite-link';
import { roomHref } from './room-links';

const WELCOME_BACK = '/conversations';

/**
 * The page a room link opens (V6_P11). Opening a link joins nobody and sends nothing: it shows who invited the person and what the
 * room is, and the person chooses. The secret is in the link's fragment only: it is taken and removed from the address at once (even
 * when it is wrong), is never put in router state, and a visit that is not signed in (signed out, or the account cannot be reached) discards it and asks the
 * person to paste the link again once they are in. On a phone the app opens at this page without the secret (the launch link is dropped, as for friend invitations), so
 * the person pastes it.
 */
export function RoomLinkScreen() {
  const router = useRouter();
  const { state, manager } = useAccountScope();
  // A signed-out visit keeps nothing: the fragment is erased, and the link is pasted again after signing in. While the account is
  // still starting nothing is decided yet, so the fragment stays until the person is known to be signed in or not.
  useEffect(() => {
    if (state.status === 'signed_in' || state.status === 'starting') return undefined;
    discardInitialNativeLink();
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    let active = true;
    const discard = () => {
      if (active) takeBrowserRoomToken();
    };
    discard();
    window.addEventListener('hashchange', discard);
    return () => {
      active = false;
      window.removeEventListener('hashchange', discard);
    };
  }, [state.status]);
  const leave = () => (router.canGoBack() ? router.back() : router.navigate(WELCOME_BACK));
  return (
    <ScreenFrame
      tone="paper"
      title="Room link"
      showAccount={false}
      bodyOffset={spacing[6]}
      leading={<IconButton icon="back" label="Back" onPress={leave} />}
    >
      <View style={styles.body}>
        {state.status === 'starting' ? null : state.status === 'signed_in' ? (
          <SignedInRoomLink scope={state.scope} />
        ) : state.status === 'unavailable' ? (
          <StateBlock
            title="Can’t reach your account"
            body="Reconnect, then paste the link again. Opening a link joins nothing."
            actions={[{ label: 'Reconnect', onPress: () => void manager.refresh() }]}
          />
        ) : (
          <StateBlock
            title="Sign in to open this link"
            body="Sign in, then paste the link again. Opening a link joins nothing."
            actions={[{ label: 'Sign in', role: 'link', href: '/welcome', onPress: () => router.navigate('/welcome') }]}
          />
        )}
      </View>
    </ScreenFrame>
  );
}

/**
 * The signed-in page: it takes the secret from the address (web) or from a link opened while the app runs (phone), and reads what the
 * link shows. A secret that is wrong is said to be wrong; with none, the person pastes the link.
 */
export function SignedInRoomLink({ scope }: { readonly scope: AccountScope }) {
  const [page, setPage] = useState<RoomLinkPage>();
  const [pasted, setPasted] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    let active = true;
    const receive = (token: string | undefined, hadInput: boolean) => {
      if (!active || !scope.active) return;
      if (token === undefined) {
        // Nothing usable arrived: a wrong link is said to be wrong, and the person may paste it.
        if (hadInput) setNote('That isn’t a room link.');
        return;
      }
      setNote('');
      const next = createRoomLinkPage({ scope, newId: newCommandId, token });
      setPage(next);
      void next.load();
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const take = () => {
        const hadInput = window.location.hash !== '';
        receive(takeBrowserRoomToken(), hadInput);
      };
      take();
      window.addEventListener('hashchange', take);
      return () => {
        active = false;
        window.removeEventListener('hashchange', take);
      };
    }
    discardInitialNativeLink();
    const subscription = Linking.addEventListener('url', ({ url }) => receive(roomTokenFromLink(url), true));
    return () => {
      active = false;
      subscription.remove();
    };
  }, [scope]);
  const check = () => {
    const token = roomTokenFromLink(pasted.trim());
    setPasted('');
    if (token === undefined) {
      setNote('That isn’t a room link.');
      return;
    }
    setNote('');
    const next = createRoomLinkPage({ scope, newId: newCommandId, token });
    setPage(next);
    void next.load();
  };
  if (page !== undefined) return <RoomLinkView page={page} />;
  return (
    <View style={styles.paste} testID="room-link-paste">
      <Text variant="bodyS" color={content.ink2}>
        Paste the link you were sent. Opening it joins nothing: you see the room first and choose.
      </Text>
      <FormField label="Room link" value={pasted} maxLength={400} onChange={setPasted} testID="room-link-field" />
      {note === '' ? null : <Banner kind="error" lead={note} message="Paste the whole link again." />}
      <Button label="Check the link" variant="primary" fullWidth disabled={pasted.trim() === ''} onPress={check} />
    </View>
  );
}

function RoomLinkView({ page }: { readonly page: RoomLinkPage }) {
  const router = useRouter();
  const state = useSyncExternalStore(page.subscribe, page.getState, page.getState);
  const joinedRoom = state.join.status === 'joined' ? state.join.roomId : undefined;
  // Joining lands in the room's # general.
  useEffect(() => {
    if (joinedRoom !== undefined) router.replace(roomHref(joinedRoom));
  }, [joinedRoom, router]);
  const home = () => router.navigate(WELCOME_BACK);
  const leave = () => (router.canGoBack() ? router.back() : home());
  const { preview, join } = state;
  if (preview.status === 'loading') return <Skeleton rows={4} label="Opening the link" />;
  if (preview.status === 'failed')
    return (
      <StateBlock
        title="Couldn’t open the link"
        body="Check your connection and try again."
        actions={[{ label: 'Try again', onPress: () => void page.load() }]}
      />
    );
  if (preview.status === 'unavailable' || join.status === 'refused') {
    const words = REFUSAL_WORDS[join.status === 'refused' ? join.reason : 'unavailable'];
    return (
      <StateBlock
        title={words.title}
        body={words.body}
        actions={[{ label: 'Back to Talk', onPress: home }]}
        testID="room-link-refused"
      />
    );
  }
  return <LinkCard link={preview.link} join={join} onJoin={() => void page.join()} onLeave={leave} />;
}

function LinkCard({
  link,
  join,
  onJoin,
  onLeave,
}: {
  readonly link: Extract<RoomLinkPageState['preview'], { status: 'ready' }>['link'];
  readonly join: RoomLinkPageState['join'];
  readonly onJoin: () => void;
  readonly onLeave: () => void;
}) {
  const maker = link.maker.displayName;
  const inside = insideWords(link.faces, link.memberCount);
  const joining = join.status === 'joining' || join.status === 'joined';
  return (
    <View style={styles.card} testID="room-link-card">
      <RoomBand identity={link.identity} style={styles.art}>
        <View style={styles.artRow}>
          {link.identity === undefined ? null : (
            <RoomEmblem kit={link.identity.kit} size={72} testID="room-link-emblem" />
          )}
          <View style={styles.lock}>
            <Icon name="lock" size={12} color={content.ink} />
            <Tag label="Private room" />
          </View>
        </View>
      </RoomBand>
      <View style={styles.details}>
        <Text variant="metaS" color={content.ink2}>
          Invite
        </Text>
        <Text variant="body" heading={1} testID="room-link-title">
          {`${maker} invited you`}
        </Text>
        <Text variant="title" heading={2}>
          {link.name}
        </Text>
        <View style={styles.faces}>
          <View style={styles.stack}>
            {link.faces.map((person) => (
              <PersonAvatar key={person.personId} person={person} size={32} />
            ))}
          </View>
          {inside === undefined ? null : (
            <Text variant="bodyS" style={styles.insideWords}>
              {inside}
            </Text>
          )}
        </View>
        <Text variant="bodyS" color={content.ink2}>
          Only invited people can join. There are no AI residents in private rooms.
        </Text>
        {join.status === 'unconfirmed' ? (
          <Banner
            kind="error"
            lead="Couldn’t confirm you joined."
            message="Trying again joins once, so there can’t be two."
          />
        ) : null}
        {join.status === 'failed' ? (
          <Banner kind="error" lead="Couldn’t join the room." message="Nothing changed. Try again." />
        ) : null}
        <View style={styles.actions}>
          <Button
            label={join.status === 'unconfirmed' || join.status === 'failed' ? 'Try again' : 'Join'}
            variant="primary"
            busy={join.status === 'joining'}
            busyLabel="Joining"
            disabled={joining}
            onPress={onJoin}
            testID="join-room"
          />
          <Button label="Not now" variant="default" disabled={joining} onPress={onLeave} testID="not-now" />
        </View>
        <Text variant="metaS" color={content.ink2}>
          {`If you are not friends with ${maker} yet, joining also sends ${maker} a friend request.`}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, gap: spacing[4] },
  paste: { gap: spacing[3] },
  card: {
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: content.paper,
  },
  art: { minHeight: 132, justifyContent: 'center', padding: spacing[4] },
  artRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[3] },
  lock: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  details: { padding: spacing[4], gap: spacing[3] },
  faces: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  stack: { flexDirection: 'row', gap: spacing[1] },
  insideWords: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', gap: spacing[3] },
});
