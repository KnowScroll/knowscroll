import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { PublicPersonRef } from '@knowscroll/contracts';
import { spacing, universe } from '@knowscroll/design-tokens';
import { CardButton, CardSheet, Text } from '@knowscroll/ui';
import { useFormatWords } from '../access/shown';
import { FocusHere } from './focus-here';
import { ThreadForm } from './thread-form';
import type { ThreadRoot } from './thread-roots';
import { togetherLabel } from './work-card';
import { WorkList } from './work-pick';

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
  const [root, setRoot] = useState(first);
  const [name, setName] = useState('');
  const [view, setView] = useState<'first' | 'choosing' | 'chosen'>('first');
  if (view === 'choosing')
    return (
      <FocusHere key="choosing">
        <WorkList
          label="Shared in this chat"
          works={roots}
          onPick={(next) => {
            setRoot(next);
            setView('chosen');
          }}
        />
      </FocusHere>
    );
  const form = (
    <ThreadForm
      key={root.target.assetId}
      scope={scope}
      root={root}
      people={[peer]}
      name={name}
      onName={setName}
      extra={together ? 'This chat stays as it is.' : undefined}
      onChangeWork={roots.length > 1 ? () => setView('choosing') : undefined}
      onClose={onClose}
    />
  );
  return view === 'chosen' ? <FocusHere key="chosen">{form}</FocusHere> : form;
}

/**
 * Start a thread from a direct chat (D-505): something shared here becomes a thread for the same two people. It says who
 * joins and when before anything is made. The chat stays a chat, and nobody's place or playback is followed.
 */
export function StartThreadSheet({ visible, onShareFirst, onGone, ...form }: StartThreadSheetProps) {
  const formats = useFormatWords();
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
            Share a {formats} first, then start a thread about it.
          </Text>
          <CardButton wide kind="main" icon="share" label={`Share a ${formats}`} onPress={onShareFirst} />
        </View>
      ) : (
        <StartThreadForm {...form} first={first} />
      )}
    </CardSheet>
  );
}

const styles = StyleSheet.create({ body: { gap: spacing[4] } });
