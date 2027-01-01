import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AccountScope, ShareTarget } from '@knowscroll/client-core';
import { MAX_THREAD_FRIENDS } from '@knowscroll/contracts';
import { spacing, universe } from '@knowscroll/design-tokens';
import { CardButton, CardSheet, Text } from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { useFormatWords } from '../access/shown';
import { useKept } from '../saved/use-kept';
import { FocusHere } from './focus-here';
import { FriendList } from './friend-list';
import { KeptWorks } from './kept-works';
import { ThreadForm } from './thread-form';
import type { ThreadRoot } from './thread-roots';
import { useFriends } from './use-friends';

type Step = 'work' | 'friends' | 'form';

function StartForm({ scope, onClose }: { readonly scope: AccountScope; readonly onClose: () => void }) {
  const router = useRouter();
  const kept = useKept(scope, true);
  const friends = useFriends(scope);
  const formats = useFormatWords();
  const [step, setStep] = useState<Step>('work');
  /** The first step stands there when the sheet opens; every later one took the place of what was pressed. */
  const [moved, setMoved] = useState(false);
  const [work, setWork] = useState<ThreadRoot>();
  const [picked, setPicked] = useState<readonly ShareTarget[]>([]);
  const [name, setName] = useState('');
  const go = (next: Step) => {
    setStep(next);
    setMoved(true);
  };
  const leaveFor = (path: '/explore' | '/friends') => closeThen(onClose, () => router.push(path));
  const ids = picked.map(({ person }) => person.personId);
  const body =
    step === 'work' || work === undefined ? (
      <View style={styles.body}>
        <Text variant="bodyS" color={universe.ink2}>
          Pick what it starts with.
        </Text>
        <KeptWorks
          kept={kept}
          empty={`Nothing kept yet. Keep a ${formats}, then start a thread about it.`}
          onPick={(chosen) => {
            setWork(chosen);
            go(picked.length === 0 ? 'friends' : 'form');
          }}
          onExplore={() => leaveFor('/explore')}
        />
      </View>
    ) : step === 'friends' ? (
      <View style={styles.body}>
        <Text variant="bodyS" color={universe.ink2}>
          {`Who is it with? You can pick up to ${String(MAX_THREAD_FRIENDS)} friends.`}
        </Text>
        <FriendList
          friends={friends}
          picked={ids}
          most={MAX_THREAD_FRIENDS}
          onPick={(friend) => {
            const { personId } = friend.person;
            setPicked(
              ids.includes(personId) ? picked.filter((one) => one.person.personId !== personId) : [...picked, friend],
            );
          }}
          onInvite={() => leaveFor('/friends')}
        />
        {picked.length === 0 ? null : <CardButton wide kind="main" label="Next" onPress={() => go('form')} />}
      </View>
    ) : (
      <ThreadForm
        key={[work.target.assetId, ...ids].join()}
        scope={scope}
        root={work}
        people={picked.map(({ person }) => person)}
        name={name}
        onName={setName}
        onChangeWork={() => go('work')}
        onChangePeople={() => go('friends')}
        onClose={onClose}
      />
    );
  return moved ? <FocusHere key={step}>{body}</FocusHere> : body;
}

/**
 * "Start a thread" from Talk's + (D-506): something the person kept, then friends, then the same last step as in a direct
 * chat. Nothing is made and nobody is told before that step's button.
 */
export function StartFromTalkSheet({
  visible,
  scope,
  onClose,
}: {
  readonly visible: boolean;
  readonly scope: AccountScope;
  readonly onClose: () => void;
}) {
  return (
    <CardSheet
      visible={visible}
      label="Start a thread"
      title="Start a thread"
      onClose={onClose}
      testID="start-from-talk-sheet"
    >
      <StartForm scope={scope} onClose={onClose} />
    </CardSheet>
  );
}

const styles = StyleSheet.create({ body: { gap: spacing[3] } });
