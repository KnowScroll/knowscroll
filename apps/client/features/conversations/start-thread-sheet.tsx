import { useRouter } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { createExploreWithFriends, type AccountScope, type CreateStatus } from '@knowscroll/client-core';
import type { PublicPersonRef } from '@knowscroll/contracts';
import { content, radius, spacing, talkThemes, universe } from '@knowscroll/design-tokens';
import { CardButton, CardField, CardSheet, Icon, Text } from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { newCommandId } from '../../platform/command-id';
import { useAccountInitial } from '../../providers/account-scope';
import { threadHref } from '../threads/thread-links';
import { FocusHere } from './focus-here';
import { PersonAvatar, YourAvatar } from './person-avatar';
import { togetherLabel } from './work-card';
import type { ThreadRoot } from './thread-roots';
import { PickedWork, WorkList } from './work-pick';

const NAME_MAX = 80;

const troubles: Partial<Record<CreateStatus['status'], string>> = {
  unconfirmed: 'Couldn’t confirm it was started. Trying again makes the same thread, so there can’t be two.',
  unavailable: 'This can’t be started right now. Try again later.',
  failed: 'Couldn’t start the thread. Nothing was made.',
};

/** What went wrong, where a screen reader hears it arrive. */
function Trouble({ words }: { readonly words: string | undefined }) {
  return (
    <View accessibilityLiveRegion="polite" style={words === undefined ? styles.none : styles.trouble}>
      {words === undefined ? null : (
        <>
          <Icon name="alert" size={18} color={talkThemes.sky.menu.danger} />
          <Text variant="bodyS" color={talkThemes.sky.menu.danger} style={styles.grows}>
            {words}
          </Text>
        </>
      )}
    </View>
  );
}

export interface StartThreadSheetProps {
  readonly visible: boolean;
  readonly scope: AccountScope;
  /** What the thread can be about, the newest first: it starts with that one. */
  readonly roots: readonly ThreadRoot[];
  readonly peer: PublicPersonRef;
  /** It came from a card's "Read together": it is about that one. */
  readonly together?: boolean | undefined;
  /** Nothing is shared yet: opens the sheet that shares something. */
  readonly onShareFirst: () => void;
  readonly onClose: () => void;
  readonly onGone?: (() => void) | undefined;
}

type FormProps = Omit<StartThreadSheetProps, 'visible' | 'onGone' | 'onShareFirst'> & { readonly first: ThreadRoot };

function StartThreadForm({ scope, first, roots, peer, together = false, onClose }: FormProps) {
  const router = useRouter();
  const yourInitial = useAccountInitial();
  const startAbout = (root: ThreadRoot, name: string) => {
    const session = createExploreWithFriends({ scope, root: root.target, newId: newCommandId });
    session.toggle(peer.personId);
    session.setName(name);
    return { root, session };
  };
  const [{ root, session }, setAbout] = useState(() => startAbout(first, ''));
  const { create, name } = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const [view, setView] = useState<'first' | 'choosing' | 'chosen'>('first');
  if (create.status === 'created') {
    const { thread } = create;
    return (
      <FocusHere key="started" style={styles.body}>
        <View style={styles.started} accessibilityLiveRegion="polite">
          <Icon name="check" size={20} color={content.freshInk} />
          <Text variant="ui" color={universe.ink} style={styles.grows}>
            Thread started
          </Text>
        </View>
        <CardButton
          wide
          kind="main"
          label="Open thread"
          onPress={() => closeThen(onClose, () => router.push(threadHref(thread)))}
          testID="open-started-thread"
        />
        <CardButton wide kind="quiet" label="Done" onPress={onClose} />
      </FocusHere>
    );
  }
  if (view === 'choosing')
    return (
      <FocusHere key="choosing">
        <WorkList
          label="Shared in this chat"
          works={roots}
          onPick={(next) => {
            setAbout(startAbout(next, name));
            setView('chosen');
          }}
        />
      </FocusHere>
    );
  const busy = create.status === 'creating';
  // Once it may have been made, what it is stays as it was sent.
  const settled = busy || create.status === 'unconfirmed';
  const form = (
    <>
      <Text variant="bodyS" color={universe.ink2}>
        {`${peer.displayName} joins when they answer. ${together ? 'This chat stays as it is. ' : ''}Everyone keeps their own place. Nothing plays together.`}
      </Text>
      <PickedWork work={root} onChange={roots.length > 1 && !settled ? () => setView('choosing') : undefined} />
      <CardField
        label="Thread name (optional)"
        value={name}
        placeholder={root.metadata.title}
        onChange={session.setName}
        maxLength={NAME_MAX}
        disabled={settled}
      />
      <View style={styles.people}>
        <YourAvatar initial={yourInitial} size={30} />
        <PersonAvatar person={peer} size={30} />
        <Text variant="meta" color={universe.ink2} style={styles.grows}>
          {`You and ${peer.displayName}. You can invite more people later.`}
        </Text>
      </View>
      <Trouble words={troubles[create.status]} />
      <CardButton
        wide
        kind="main"
        label={create.status === 'unconfirmed' ? 'Try again' : 'Start thread'}
        busy={busy}
        busyLabel="Starting"
        onPress={() => void session.create()}
        testID="start-thread"
      />
    </>
  );
  return view === 'chosen' ? (
    <FocusHere key="chosen" style={styles.body}>
      {form}
    </FocusHere>
  ) : (
    <View style={styles.body}>{form}</View>
  );
}

/**
 * Start a thread from a direct chat (D-505): something shared here becomes a thread for the same two people. It says who
 * joins and when before anything is made. One command is sent, and its ID is kept for a try after no answer; "started" is
 * said only after the server's receipt. The chat stays a chat, and nobody's place or playback is followed.
 */
export function StartThreadSheet({ visible, onShareFirst, onGone, ...form }: StartThreadSheetProps) {
  const first = form.roots[0];
  const title = form.together === true && first !== undefined ? togetherLabel(first.metadata.kind) : 'Start a thread';
  return (
    <CardSheet
      visible={visible}
      label={title}
      title={title}
      onClose={form.onClose}
      onGone={onGone}
      testID="start-thread-sheet"
    >
      {first === undefined ? (
        <View style={styles.body}>
          <Text variant="bodyS" color={universe.ink}>
            Share a Reel or Scroll first, then start a thread about it.
          </Text>
          <CardButton wide kind="main" icon="share" label="Share a Reel or Scroll" onPress={onShareFirst} />
        </View>
      ) : (
        <StartThreadForm {...form} first={first} />
      )}
    </CardSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[4] },
  grows: { flex: 1 },
  people: { flexDirection: 'row', alignItems: 'center', gap: spacing['2.5'] },
  none: { position: 'absolute' },
  trouble: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[2] },
  started: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    padding: spacing['3.5'],
    borderRadius: radius.lg,
    backgroundColor: universe.paper2,
  },
});
