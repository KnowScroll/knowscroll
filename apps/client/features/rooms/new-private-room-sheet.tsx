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
  makeRoomLink,
  type AccountScope,
  type NewPrivateRoom,
} from '@knowscroll/client-core';
import { content, spacing } from '@knowscroll/design-tokens';
import { Banner, BottomSheet, Button, Icon, Tag, Text } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { FormField } from './form-field';
import { FriendChecklist } from './friend-checklist';
import { endsWords } from './link-words';
import { LookPicker } from './look-picker';
import { copyRoomInviteLink } from './room-invite-link';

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

type LinkStep =
  | { readonly status: 'idle' | 'making' | 'unavailable' | 'failed' | 'not_copied' }
  | { readonly status: 'copied'; readonly expiresAt: string };

/**
 * What the sheet says once the room is made: the link to send (V6_P09 "Or send a link") and the way into the room. The link is made
 * when the person asks for it, once, and copied in the same step, because the room shows its secret only to the command that makes it.
 * Nothing here keeps the secret: after it is on the clipboard it is gone, so Copy cannot be pressed again (a second press would make a
 * new link and end the one that was just sent).
 */
function RoomMade({
  scope,
  roomId,
  name,
  onOpen,
}: {
  readonly scope: AccountScope;
  readonly roomId: string;
  readonly name: string;
  readonly onOpen: () => void;
}) {
  const [step, setStep] = useState<LinkStep>({ status: 'idle' });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const copy = async () => {
    setStep({ status: 'making' });
    const made = await makeRoomLink(scope, newCommandId, roomId);
    if (!mounted.current) return;
    if (made.status !== 'made') {
      setStep({ status: made.status === 'unavailable' ? 'unavailable' : 'failed' });
      return;
    }
    const copied = await copyRoomInviteLink(made.token);
    if (mounted.current) setStep(copied ? { status: 'copied', expiresAt: made.expiresAt } : { status: 'not_copied' });
  };
  const copied = step.status === 'copied';
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.body} testID="room-made">
      <View style={styles.privateRow}>
        <Icon name="lock" size={14} color={content.ink} />
        <Tag label="Private" />
      </View>
      <Text variant="title" heading={2}>
        {`${name} is ready.`}
      </Text>
      <Field label="Or send a link">
        <View style={styles.linkRow}>
          <Text variant="bodyS" color={content.ink2} style={styles.linkWords}>
            {copied ? 'The link is on your clipboard.' : 'A link anyone you send it to can use.'}
          </Text>
          <Button
            label={copied ? 'Copied' : 'Copy link'}
            variant="ink"
            size="sm"
            icon={copied ? 'check' : 'copy'}
            busy={step.status === 'making'}
            busyLabel="Making the link"
            disabled={copied}
            onPress={() => void copy()}
            testID="copy-room-link"
          />
        </View>
      </Field>
      <Text variant="metaS" color={content.ink2} testID="room-made-link-note">
        {step.status === 'copied'
          ? `Link copied. It works until ${endsWords(step.expiresAt)}. Send it only to people you choose.`
          : 'The link works for 7 days.'}
      </Text>
      {step.status === 'unavailable' ? (
        <Banner
          kind="error"
          lead="This room can’t have a link right now."
          message="Invite friends from the room menu."
        />
      ) : null}
      {step.status === 'failed' ? (
        <Banner kind="error" lead="Couldn’t make the link." message="Nothing was sent. Try again." />
      ) : null}
      {step.status === 'not_copied' ? (
        <Banner
          kind="error"
          lead="Couldn’t copy the link."
          message="Make it again: the new link replaces the one you couldn’t copy."
        />
      ) : null}
      <Button label="Open the room" variant="primary" fullWidth onPress={onOpen} testID="open-the-room" />
    </ScrollView>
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
  // The room is made once; the person opens it from the made step, which also offers the link.
  if (madeId !== undefined)
    return <RoomMade scope={scope} roomId={madeId} name={state.name.trim()} onOpen={() => onMade(madeId)} />;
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
 * "New private room" (V6_P09): a name, a look, friends to invite and one button. The room is made on the server; the sheet then offers
 * a link to send (copied once, "The link works for 7 days") and a button that opens the room's # general (`onMade` says which room, and is
 * called once, by that button). The form exists only while the sheet is open, so what was typed is dropped on close and the next opening
 * starts clean.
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
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], minHeight: 44 },
  linkWords: { flex: 1, minWidth: 0 },
});
