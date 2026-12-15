import { useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { spacing, universe } from '@knowscroll/design-tokens';
import { CardButton, CardField, CardSheet, Skeleton, Text } from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { useKept, type KeptItem } from '../saved/use-kept';
import { FocusHere } from './focus-here';
import type { ThreadRoot } from './thread-roots';
import { PickedWork, WorkList } from './work-pick';

const NOTE_MAX = 500;

const workOf = ({ assetId, assetRevision, metadata }: KeptItem): ThreadRoot => ({
  target: { assetId, assetRevision },
  metadata,
});
const olderLabels = { more: 'Show what you kept before', loading: 'Loading', failed: 'Try again' } as const;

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
  const [picked, setPicked] = useState<ThreadRoot>();
  /** Once one was picked, what stands here took the place of what was pressed. */
  const [moved, setMoved] = useState(false);
  const [note, setNote] = useState('');
  const shared = useRef(false);
  const explore = (
    <CardButton
      kind="quiet"
      label="Find something in Explore"
      onPress={() => closeThen(onClose, () => router.push('/explore'))}
    />
  );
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
  if (kept.status === 'loading') return <Skeleton rows={3} label="Loading what you kept" />;
  if (kept.status === 'failed')
    return (
      <View style={styles.body} accessibilityLiveRegion="polite">
        <Text variant="bodyS" color={universe.ink}>
          Can’t load what you kept right now.
        </Text>
        <CardButton wide label="Try again" icon="retry" onPress={kept.again} />
        {explore}
      </View>
    );
  if (kept.items.length === 0 && kept.older === 'none')
    return (
      <View style={styles.body}>
        <Text variant="bodyS" color={universe.ink}>
          Nothing kept yet. Keep a Reel or Scroll, then share it here.
        </Text>
        {explore}
      </View>
    );
  const list = (
    <>
      <WorkList
        label="What you kept"
        works={kept.items.map(workOf)}
        onPick={(work) => {
          setPicked(work);
          setMoved(true);
        }}
      />
      {kept.older === 'none' ? null : (
        <View accessibilityLiveRegion="polite" style={styles.older}>
          {kept.older === 'failed' ? (
            <Text variant="meta" color={universe.ink2}>
              Can’t load more right now.
            </Text>
          ) : null}
          <CardButton label={olderLabels[kept.older]} busy={kept.older === 'loading'} onPress={kept.again} />
        </View>
      )}
      {explore}
    </>
  );
  return moved ? <FocusHere key="list">{list}</FocusHere> : <View>{list}</View>;
}

/**
 * "Share a Reel or Scroll" in a direct chat (D-505): what the person kept, the newest first. Picking one shows it with
 * room for a note, and only Share sends it. It goes the way every message of the chat goes, so it waits for a connection
 * and can be tried again like one. Opening this tells nobody anything.
 */
export function ShareIntoChatSheet({ visible, onGone, ...form }: ShareIntoChatSheetProps) {
  return (
    <CardSheet
      visible={visible}
      label="Share a Reel or Scroll"
      title="Share a Reel or Scroll"
      onClose={form.onClose}
      onGone={onGone}
      testID="share-into-chat-sheet"
    >
      <ShareForm {...form} />
    </CardSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[3], paddingTop: spacing[1] },
  older: { alignItems: 'center', gap: spacing[1], paddingVertical: spacing[2] },
});
