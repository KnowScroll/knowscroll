import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  NEW_PRIVATE_ROOM_FRIENDS_MAX,
  createNewPrivateRoom,
  type AccountScope,
  type NewPrivateRoom,
} from '@knowscroll/client-core';
import { content, spacing } from '@knowscroll/design-tokens';
import { Banner, BottomSheet, Button, Icon, Tag, Text } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { FormField } from './form-field';
import { FriendChecklist } from './friend-checklist';
import { LookPicker } from './look-picker';

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text variant="metaS" color={content.ink2}>
        {label}
      </Text>
      {children}
    </View>
  );
}

function NewPrivateRoomForm({
  scope,
  onClose,
  onMade,
  holdingRef,
}: {
  readonly scope: AccountScope;
  readonly onClose: () => void;
  readonly onMade: (roomId: string) => void;
  /** Set while the room is being made or its answer is not known: the sheet must stay, with this form's command. */
  readonly holdingRef: MutableRefObject<boolean>;
}) {
  const [session] = useState<NewPrivateRoom>(() => createNewPrivateRoom({ scope, newId: newCommandId }));
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState);
  useEffect(() => {
    void session.loadFriends();
  }, [session]);
  const { create } = state;
  const locked = create.status === 'creating' || create.status === 'unconfirmed' || create.status === 'created';
  const madeId = create.status === 'created' ? create.roomId : undefined;
  const pending = create.status === 'creating' || create.status === 'unconfirmed';
  useEffect(() => {
    holdingRef.current = pending;
    return () => {
      holdingRef.current = false;
    };
  }, [holdingRef, pending]);
  // The room is made once; the person lands in it as soon as the server's receipt says so. The parent may render again with a new
  // handler (making the room refreshes the room list), which must not announce the same room twice.
  const announced = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (madeId === undefined || announced.current === madeId) return;
    announced.current = madeId;
    onMade(madeId);
  }, [madeId, onMade]);
  return (
    // The form scrolls under the sheet's title, so a long list of friends or a large text size never hides the button's way.
    <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
      <View style={styles.privateRow}>
        <Icon name="lock" size={14} color={content.ink} />
        <Tag label="Private" />
      </View>
      <FormField label="Name" value={state.name} maxLength={80} onChange={session.setName} testID="new-room-name" />
      <Field label="Look">
        <LookPicker kit={state.look} disabled={locked} onChoose={session.setLook} />
      </Field>
      <Field label="Invite friends">
        <FriendChecklist
          friends={state.friends}
          selected={state.selected}
          locked={locked}
          full={state.selected.length >= NEW_PRIVATE_ROOM_FRIENDS_MAX}
          onToggle={session.toggle}
        />
      </Field>
      <Text variant="metaS" color={content.ink2}>
        Only people you invite can join. No AI residents. It is never shown anywhere else.
      </Text>
      {create.status === 'limit' ? (
        <Banner
          kind="error"
          lead="You have as many private rooms as you can have."
          message="Delete one you no longer use, then make this one."
        />
      ) : null}
      {create.status === 'unconfirmed' ? (
        <Banner
          kind="error"
          lead="Couldn’t confirm the room was made."
          message="Trying again makes the same room, so there can’t be two."
        />
      ) : null}
      {create.status === 'unavailable' ? (
        <Banner
          kind="error"
          lead="This room can’t be made right now."
          message="Choose different friends or try again later."
        />
      ) : null}
      {create.status === 'failed' ? (
        <Banner kind="error" lead="Couldn’t make the room." message="Nothing was made. Try again." />
      ) : null}
      <Button
        label={create.status === 'unconfirmed' ? 'Try again' : 'Make the room'}
        variant="primary"
        fullWidth
        busy={create.status === 'creating'}
        busyLabel="Making the room"
        disabled={state.name.trim() === ''}
        onPress={() => void session.create()}
        testID="make-the-room"
      />
      <Button label="Cancel" variant="ghost" fullWidth disabled={create.status === 'creating'} onPress={onClose} />
    </ScrollView>
  );
}

/**
 * "New private room" (V6_P09): a name, a look, friends to invite and one button. The room is made on the server and the person lands
 * in its # general (`onMade` says which room). The link to share the room comes later; this sheet has none. The form exists only while
 * the sheet is open, so what was typed is dropped on close and the next opening starts clean.
 */
export function NewPrivateRoomSheet({
  scope,
  visible,
  onClose,
  onMade,
}: {
  readonly scope: AccountScope;
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onMade: (roomId: string) => void;
}) {
  // While the room is being made, or its answer was lost, the scrim, Close, Esc and Back do nothing: closing would drop the form's
  // command, and "Trying again makes the same room" would no longer be true. Cancel is the person's own way out of a lost answer.
  const holdingRef = useRef(false);
  const closeUnlessHolding = useCallback(() => {
    if (!holdingRef.current) onClose();
  }, [onClose]);
  return (
    <BottomSheet
      visible={visible}
      title="New private room"
      onClose={closeUnlessHolding}
      testID="new-private-room-sheet"
      fit
    >
      {visible ? <NewPrivateRoomForm scope={scope} onClose={onClose} onMade={onMade} holdingRef={holdingRef} /> : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1, minHeight: 0 },
  body: { gap: spacing[3], paddingBottom: spacing[2] },
  privateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  field: { gap: spacing[1] },
});
