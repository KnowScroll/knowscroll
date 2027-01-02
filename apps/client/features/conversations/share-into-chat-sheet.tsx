import { useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { spacing } from '@knowscroll/design-tokens';
import { CardButton, CardField, CardSheet } from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { useFormatWords } from '../access/shown';
import { useKept } from '../saved/use-kept';
import { FocusHere } from './focus-here';
import { KeptWorks } from './kept-works';
import type { ThreadRoot } from './thread-roots';
import { PickedWork } from './work-pick';

const NOTE_MAX = 500;

export interface ShareIntoChatSheetProps {
  readonly visible: boolean;
  readonly scope: AccountScope;
  /** Whose chat it goes into. */
  readonly name: string;
  readonly onShare: (work: ThreadRoot, note: string | undefined) => void;
  readonly onClose: () => void;
  readonly onGone?: (() => void) | undefined;
}

function ShareForm({ scope, name, onShare, onClose }: Omit<ShareIntoChatSheetProps, 'visible' | 'onGone'>) {
  const router = useRouter();
  const kept = useKept(scope, true);
  const formats = useFormatWords();
  const [picked, setPicked] = useState<ThreadRoot>();
  /** Once one was picked, what stands here took the place of what was pressed. */
  const [moved, setMoved] = useState(false);
  const [note, setNote] = useState('');
  const shared = useRef(false);
  if (picked !== undefined) {
    const share = () => {
      if (shared.current) return;
      shared.current = true;
      onShare(picked, note.trim() === '' ? undefined : note.trim());
      onClose();
    };
    return (
      <FocusHere key="picked" style={styles.body}>
        <PickedWork work={picked} onChange={() => setPicked(undefined)} />
        <CardField label="Add a note (optional)" value={note} onChange={setNote} maxLength={NOTE_MAX} multiline />
        <CardButton wide kind="main" label={`Share with ${name}`} onPress={share} testID="share-into-chat" />
      </FocusHere>
    );
  }
  const list = (
    <KeptWorks
      kept={kept}
      empty={`Nothing kept yet. Keep a ${formats}, then share it here.`}
      onPick={(work) => {
        setPicked(work);
        setMoved(true);
      }}
      onExplore={() => closeThen(onClose, () => router.push('/explore'))}
    />
  );
  return moved ? <FocusHere key="list">{list}</FocusHere> : list;
}

/**
 * "Share a Reel or Scroll" in a direct chat (D-505): what the person kept, the newest first. Picking one shows it with
 * room for a note, and only Share sends it. It goes the way every message of the chat goes, so it waits for a connection
 * and can be tried again like one. Opening this tells nobody anything.
 */
export function ShareIntoChatSheet({ visible, onGone, ...form }: ShareIntoChatSheetProps) {
  const title = `Share a ${useFormatWords()}`;
  return (
    <CardSheet
      visible={visible}
      label={title}
      title={title}
      onClose={form.onClose}
      onGone={onGone}
      testID="share-into-chat-sheet"
    >
      <ShareForm {...form} />
    </CardSheet>
  );
}

const styles = StyleSheet.create({ body: { gap: spacing[3], paddingTop: spacing[1] } });
