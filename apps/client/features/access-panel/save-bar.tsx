import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Platform, StyleSheet, View, type HostInstance, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, universe } from '@knowscroll/design-tokens';
import { ScreenReaderOnly, Text } from '@knowscroll/ui';
import { viewOf } from './access-edit';
import { betweenWords, draftWords, putBackWords, refusalWords } from './access-words';
import type { AccessEditing, Wish } from './use-access-edit';
import { noOutline, takeLostFocus } from './panel-focus';
import { usePanelLook } from './panel-look';
import { PanelButton } from './panel-parts';

/** A way out of the page that waits for an answer, because it would lose the edit. */
export interface Leaving {
  /** The edit it was asked about (`AccessEditing.unsaved`). */
  readonly edit: string;
  readonly go: () => void;
}

/** What the bar says about the wish: first what others saved in between, then what a save would do or why it cannot be done. */
export function barWords(editing: AccessEditing, ownAccountId: string): string {
  const { wish, between, phase } = editing;
  if (phase === 'unread')
    return 'Saved. But this page could not be read again, so it can still show what was there before.';
  return [
    ...(between.length === 0 ? [] : [betweenWords(between, ownAccountId)]),
    wish === undefined ? 'Nothing of yours is left to save.' : wishWords(editing, wish, ownAccountId),
  ].join(' ');
}

function wishWords(
  { saved, draft, between, answer, impact, phase }: AccessEditing,
  wish: Wish,
  ownAccountId: string,
): string {
  if (answer.status === 'offline') return 'You are offline. Your changes are still here, and nothing is saved yet.';
  if (phase === 'save_failed') return 'KnowScroll did not answer. Your changes are still here.';
  switch (answer.status) {
    case 'unanswered':
      return 'KnowScroll could not count who this touches.';
    case 'refused':
      return refusalWords(answer.refusal, viewOf(saved, draft));
    case 'counting':
      if (impact.length === 0) return 'Counting who this touches.';
      break;
    case 'ready':
  }
  if (wish.kind === 'draft') return draftWords(wish.draft, impact, saved, ownAccountId);
  const later = answer.status === 'ready' ? answer.laterChanges : [];
  return putBackWords({ entry: wish.entry, newer: [...between, ...wish.newer] }, impact, later, saved, ownAccountId);
}

/** Asks before the way out that would lose the edit. It takes the focus from the Back that was pressed. */
function LeaveQuestion({
  saving,
  onStay,
  onLeave,
}: {
  /** The save is on its way, and leaving does not stop it. */
  readonly saving: boolean;
  readonly onStay: () => void;
  readonly onLeave: () => void;
}) {
  const place = useRef<HostInstance>(null);
  useEffect(() => {
    if (Platform.OS === 'web') place.current?.focus();
  }, []);
  return (
    <View ref={place} tabIndex={-1} style={[styles.bar, noOutline]}>
      <Words>
        {saving
          ? 'Your changes are being saved. If you leave now, you do not see whether it worked.'
          : 'You have changes that are not saved. If you leave now, they are lost.'}
      </Words>
      <View style={styles.buttons}>
        <PanelButton kind="cancel" label="Leave" name={saving ? undefined : 'Leave without saving'} onPress={onLeave} />
        <PanelButton kind="save" label="Stay" onPress={onStay} />
      </View>
    </View>
  );
}

const Words = ({ children }: { readonly children: string }) => (
  <Text variant="rowTitle" color={universe.paper} style={styles.words}>
    {children}
  </Text>
);

/** The button on the right: Save, or what has to be done first. */
function MainButton({ editing }: { readonly editing: AccessEditing }) {
  const { wish, answer, phase, save, countAgain, readAgain } = editing;
  if (phase === 'unread') return <PanelButton kind="save" label="Read again" onPress={readAgain} />;
  if (wish === undefined) return null;
  if (answer.status === 'unanswered') return <PanelButton kind="save" label="Try again" onPress={countAgain} />;
  return (
    <PanelButton
      kind="save"
      label={phase === 'save_failed' ? 'Save again' : 'Save'}
      disabled={save === undefined}
      busy={phase === 'saving'}
      onPress={save}
    />
  );
}

/**
 * The bar with the one Save of the panel. It is there while something waits to be saved, and says in words what a save does. What
 * it says is a live region, so a screen reader hears the numbers change.
 */
export function SaveBar({
  editing,
  ownAccountId,
  leaving,
  onStay,
  lastPlace,
  tabPlace,
  onHeight,
}: {
  readonly editing: AccessEditing;
  readonly ownAccountId: string;
  readonly leaving: Leaving | undefined;
  readonly onStay: () => void;
  /** Where the focus goes back to when the bar or its question closes. */
  readonly lastPlace: RefObject<HostInstance | null>;
  /** The open page's tab. The focus goes there when its last place went away with the edit. */
  readonly tabPlace: RefObject<HostInstance | null>;
  /** How much of the page the bar covers. */
  readonly onHeight: (height: number) => void;
}) {
  const look = usePanelLook();
  const insets = useSafeAreaInsets();
  const { wish, between, phase, cancel } = editing;
  const shown = leaving !== undefined ? 'question' : wish !== undefined || between.length > 0 ? 'edit' : 'nothing';
  const before = useRef(shown);
  useEffect(() => {
    if (before.current !== 'nothing' && shown !== before.current) takeLostFocus(lastPlace.current, tabPlace.current);
    before.current = shown;
  }, [shown, lastPlace, tabPlace]);
  let bar: ReactNode = null;
  if (leaving !== undefined)
    bar = (
      <LeaveQuestion
        saving={phase === 'saving'}
        onStay={onStay}
        onLeave={() => {
          cancel?.();
          leaving.go();
        }}
      />
    );
  else if (shown === 'edit')
    bar = (
      <View style={styles.bar}>
        <Words>{barWords(editing, ownAccountId)}</Words>
        <View style={styles.buttons}>
          {phase === 'unread' ? null : (
            <PanelButton
              kind="cancel"
              label={wish === undefined ? 'Close' : 'Cancel'}
              disabled={cancel === undefined}
              onPress={cancel}
            />
          )}
          <MainButton editing={editing} />
        </View>
      </View>
    );
  return (
    <View
      role="status"
      onLayout={(event: LayoutChangeEvent) => onHeight(event.nativeEvent.layout.height)}
      style={[styles.place, { bottom: insets.bottom + spacing[4] }]}
      pointerEvents="box-none"
    >
      {bar !== null ? (
        <View style={[styles.frame, { backgroundColor: look.bar, borderColor: look.barEdge }]} testID="access-bar">
          {bar}
        </View>
      ) : phase === 'saved' ? (
        <ScreenReaderOnly>
          <Text variant="notice">Saved.</Text>
        </ScreenReaderOnly>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: spacing[4], right: spacing[4] },
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: spacing['2.5'],
    columnGap: spacing[4],
  },
  frame: {
    paddingVertical: spacing[3],
    paddingLeft: spacing[5],
    paddingRight: spacing['3.5'],
    borderWidth: 1,
    borderRadius: 24,
    boxShadow: '0px 14px 40px 0px rgba(21,48,42,0.32)',
  },
  // Without the 0 a long name with no space in it is wider than the bar.
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 260, minWidth: 0, fontWeight: '500' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[4] },
});
