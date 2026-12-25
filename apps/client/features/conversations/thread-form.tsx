import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  TALK_QUERY_KEY,
  createExploreWithFriends,
  joinNames,
  type AccountScope,
  type CreateStatus,
} from '@knowscroll/client-core';
import type { PublicPersonRef } from '@knowscroll/contracts';
import { content, radius, spacing, talkThemes, universe } from '@knowscroll/design-tokens';
import { CardButton, CardField, Icon, Text } from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { newCommandId } from '../../platform/command-id';
import { useAccountInitial } from '../../providers/account-scope';
import { threadHref } from '../threads/thread-links';
import { FocusHere } from './focus-here';
import { PersonAvatar, YourAvatar } from './person-avatar';
import type { ThreadRoot } from './thread-roots';
import { PickedWork } from './work-pick';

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

export interface ThreadFormProps {
  readonly scope: AccountScope;
  readonly root: ThreadRoot;
  /** Who is asked, besides the person themselves. */
  readonly people: readonly PublicPersonRef[];
  /** The name lives with the sheet, so picking something else keeps it. */
  readonly name: string;
  readonly onName: (name: string) => void;
  /** Said after who joins and when. */
  readonly extra?: string | undefined;
  readonly onChangeWork?: (() => void) | undefined;
  readonly onChangePeople?: (() => void) | undefined;
  readonly onClose: () => void;
}

/**
 * The last step of starting a thread: what it is about, its name and who is in it. One command is sent, and its ID is
 * kept for a try after no answer; "started" is said only after the server's receipt. Give it a `key` of what and who:
 * another choice is another thread.
 */
export function ThreadForm({
  scope,
  root,
  people,
  name,
  onName,
  extra,
  onChangeWork,
  onChangePeople,
  onClose,
}: ThreadFormProps) {
  const router = useRouter();
  const yourInitial = useAccountInitial();
  const [session] = useState(() => {
    const started = createExploreWithFriends({ scope, root: root.target, newId: newCommandId });
    for (const { personId } of people) started.toggle(personId);
    return started;
  });
  const { create } = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const client = useQueryClient();
  const made = create.status === 'created';
  useEffect(() => {
    // Talk's list has it at once, also when no live hint comes.
    if (made) void client.invalidateQueries({ queryKey: scope.queryKey(TALK_QUERY_KEY, 'threads') });
  }, [client, made, scope]);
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
  const busy = create.status === 'creating';
  // Once it may have been made, what it is stays as it was sent.
  const settled = busy || create.status === 'unconfirmed';
  const names = people.map(({ displayName }) => displayName);
  const joins =
    names.length === 1 ? `${joinNames(names)} joins when they answer.` : 'Each friend joins when they answer.';
  return (
    <View style={styles.body}>
      <Text variant="bodyS" color={universe.ink2}>
        {[joins, extra, 'Everyone keeps their own place. Nothing plays together.'].filter(Boolean).join(' ')}
      </Text>
      <PickedWork work={root} onChange={settled ? undefined : onChangeWork} />
      <CardField
        label="Thread name (optional)"
        value={name}
        placeholder={root.metadata.title}
        onChange={onName}
        maxLength={NAME_MAX}
        disabled={settled}
      />
      <View>
        <View style={styles.people}>
          <View style={styles.faces}>
            <YourAvatar initial={yourInitial} size={30} />
            {people.map((person) => (
              <PersonAvatar key={person.personId} person={person} size={30} />
            ))}
          </View>
          <Text variant="meta" color={universe.ink2} style={styles.who}>
            {`${joinNames(['You', ...names])}. You can invite more people later.`}
          </Text>
        </View>
        {onChangePeople === undefined || settled ? null : (
          <View style={styles.change}>
            <CardButton kind="quiet" label="Change who is in it" onPress={onChangePeople} />
          </View>
        )}
      </View>
      <Trouble words={troubles[create.status]} />
      <CardButton
        wide
        kind="main"
        label={create.status === 'unconfirmed' ? 'Try again' : 'Start thread'}
        busy={busy}
        busyLabel="Starting"
        onPress={() => {
          session.setName(name);
          void session.create();
        }}
        testID="start-thread"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[4] },
  grows: { flex: 1 },
  people: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing['2.5'] },
  faces: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[1] },
  /** Beside one or two faces, under more of them. */
  who: { flexGrow: 1, flexShrink: 1, flexBasis: 180 },
  change: { alignItems: 'flex-start' },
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
