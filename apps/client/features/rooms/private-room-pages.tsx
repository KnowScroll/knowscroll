import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { lastHereWords, type AccountScope, type RoomController, type RoomState } from '@knowscroll/client-core';
import type { PublicPersonRef, RoomView } from '@knowscroll/contracts';
import { content, spacing } from '@knowscroll/design-tokens';
import { Banner, Button, Skeleton, SwitchRow, Tag, Text } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import { FormField } from './form-field';
import { FriendChecklist } from './friend-checklist';
import { endsWords } from './link-words';
import { LookPicker } from './look-picker';
import { copyRoomInviteLink } from './room-invite-link';
import type { RoomWorkspaceValue } from './room-workspace-context';
import { useFriendChoices } from './use-friend-choices';

type Member = Extract<RoomView, { status: 'member' }>;
type Members = RoomWorkspaceValue['members'];

/** The people the room's own read lists: here now, then the rest, with who made the room marked. */
function peopleOf(
  members: Members['state'],
): readonly { readonly person: PublicPersonRef; readonly you: boolean; readonly lastHere?: string }[] {
  const view = members.view;
  if (view === undefined) return [];
  return [
    ...view.here.map((face) => ({ person: face.person, you: face.you })),
    ...(view.notHere ?? []).map((entry) => {
      const words = lastHereWords(entry.lastHere);
      return { person: entry.person, you: false, ...(words === undefined ? {} : { lastHere: words }) };
    }),
  ];
}

type LinkNote =
  { readonly status: 'idle' | 'making' | 'failed' | 'not_copied' | 'not_stopped' } | { readonly status: 'copied' };

/**
 * "Or copy a link" (V6_P12 "Pick friends or copy the link"): the member's own link to the room. With none, one press makes it and puts
 * it on the clipboard (the room shows the secret only to the command that makes it, so making and copying are one step and nothing
 * keeps the secret). With one, the page says when it ends and cannot copy it again: a new copy replaces it, which the page says first.
 * A member stops their own link; the maker, whose stop ends every link of the room, has one control for it, with the number.
 */
function LinkSection({ view, controller }: { readonly view: Member; readonly controller: RoomController }) {
  const [note, setNote] = useState<LinkNote>({ status: 'idle' });
  const [confirming, setConfirming] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const maker = view.you.isMaker === true;
  const own = view.you.link;
  const others = view.activeLinks ?? 0;
  const busy = note.status === 'making';
  const copy = async () => {
    setNote({ status: 'making' });
    const made = await controller.createLink();
    if (!mounted.current) return;
    if (made.status !== 'made') {
      setNote({ status: 'failed' });
      return;
    }
    const copied = await copyRoomInviteLink(made.token);
    if (mounted.current) setNote({ status: copied ? 'copied' : 'not_copied' });
  };
  const stop = async () => {
    setConfirming(false);
    const done = await controller.stopLinks();
    if (mounted.current) setNote({ status: done ? 'idle' : 'not_stopped' });
  };
  return (
    <View style={styles.links} testID="invite-link-section">
      <Text variant="metaS" color={content.ink2}>
        Or copy a link
      </Text>
      {own === undefined ? null : (
        <>
          <Text variant="bodyS">{`Your link works until ${endsWords(own.expiresAt)}.`}</Text>
          <Text variant="metaS" color={content.ink2}>
            A new link replaces this one.
          </Text>
        </>
      )}
      <View style={styles.linkButtons}>
        <Button
          label={own === undefined ? 'Copy a link' : 'Copy a new link'}
          variant="ink"
          size="sm"
          icon="copy"
          busy={busy}
          busyLabel="Making the link"
          onPress={() => void copy()}
          testID="copy-link"
        />
        {own !== undefined && !maker ? (
          <Button label="Stop my link" variant="ghost" size="sm" onPress={() => void stop()} testID="stop-my-link" />
        ) : null}
        {maker && others > 0 && !confirming ? (
          <Button
            label={`Stop all links (${String(others)})`}
            variant="ghost"
            size="sm"
            onPress={() => setConfirming(true)}
            testID="stop-all-links"
          />
        ) : null}
      </View>
      {confirming ? (
        <View style={styles.confirmLinks}>
          <Text variant="bodyS">{`Stop all ${String(others)} ${others === 1 ? 'link' : 'links'}? Nobody can join with ${others === 1 ? 'it' : 'them'} any more.`}</Text>
          <View style={styles.confirmRow}>
            <Button label="Yes, stop them" size="sm" variant="primary" onPress={() => void stop()} />
            <Button label="Keep the links" size="sm" variant="ghost" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : null}
      {note.status === 'copied' ? (
        <Text variant="metaS" color={content.ink2}>
          Link copied. Send it only to people you choose.
        </Text>
      ) : null}
      {note.status === 'failed' ? (
        <Banner kind="error" lead="Couldn’t make the link." message="Nothing was sent. Try again." />
      ) : null}
      {note.status === 'not_copied' ? (
        <Banner
          kind="error"
          lead="Couldn’t copy the link."
          message="Copy a new one: it replaces the link you couldn’t copy."
        />
      ) : null}
      {note.status === 'not_stopped' ? (
        <Banner kind="error" lead="Couldn’t stop the link." message="It may already have stopped. Try again." />
      ) : null}
    </View>
  );
}

/**
 * "Invite friends" (V6_P12): tick friends and invite them, or copy a link (`LinkSection`). Each friend is invited, never added: they
 * join when they answer, and see the invitation in Talk. A friend already in the room says so; one invited just now says "Invited". The maker also chooses whether any
 * member may invite; a member sees this page only while the maker allows it. Every invitation is the room's own command, so an
 * invitation the room refuses is named, and the others still go. The room refuses every one with the same word, whatever the reason
 * (already in, invites off, no longer a friend, a full room), so as not to tell anything about the friend; the words here say no more.
 */
export function InvitePage({
  scope,
  view,
  controller,
  members,
}: {
  readonly scope: AccountScope;
  readonly view: Member;
  readonly controller: RoomController;
  readonly members: Members;
}) {
  const friends = useFriendChoices(scope);
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [invited, setInvited] = useState<readonly string[]>([]);
  const [failed, setFailed] = useState<readonly string[]>([]);
  const [sending, setSending] = useState(false);
  const inRoom = new Set(peopleOf(members.state).map((entry) => entry.person.personId));
  const noteOf = (personId: string) =>
    inRoom.has(personId) ? 'In the room' : invited.includes(personId) ? 'Invited' : undefined;
  const toggle = (personId: string) =>
    setSelected((now) => (now.includes(personId) ? now.filter((entry) => entry !== personId) : [...now, personId]));
  const send = async () => {
    setSending(true);
    setFailed([]);
    const sent: string[] = [];
    const missed: string[] = [];
    for (const personId of selected) {
      if (await controller.invite(personId)) sent.push(personId);
      else missed.push(personId);
    }
    setInvited((now) => [...now, ...sent]);
    setSelected(missed);
    setFailed(
      missed.map((personId) => friends.items.find((friend) => friend.personId === personId)?.displayName ?? 'a friend'),
    );
    setSending(false);
  };
  const count = selected.length;
  return (
    <View style={styles.page} testID="invite-page">
      <Text variant="bodyS" color={content.ink2}>
        They join when they answer. Only people you invite can join.
      </Text>
      {view.you.isMaker === true ? (
        <SwitchRow
          label="Anyone in the room can invite"
          description="When this is off, only you can invite."
          on={view.invitesOpen !== false}
          onChange={(open) => void controller.setInvitesOpen(open)}
        />
      ) : null}
      <FriendChecklist
        friends={friends}
        selected={selected}
        locked={sending}
        full={false}
        noteOf={noteOf}
        onToggle={toggle}
      />
      {failed.length === 0 ? null : (
        <Banner
          kind="error"
          lead={`Couldn’t invite ${failed.join(', ')}.`}
          message="They may already be in the room, or invites are off."
        />
      )}
      {count === 0 ? null : (
        <Button
          label={`Invite ${String(count)} ${count === 1 ? 'friend' : 'friends'}`}
          variant="primary"
          fullWidth
          busy={sending}
          busyLabel="Inviting"
          onPress={() => void send()}
          testID="send-invites"
        />
      )}
      <LinkSection view={view} controller={controller} />
    </View>
  );
}

/**
 * "Members" (V6_P12): everyone in the room. The maker sees Remove beside each other person and confirms before one goes; a removed
 * person can read nothing more and cannot come back. Another member sees the same list with no Remove. The list is the room's own
 * read, so it is the people and nobody else: never a resident, never a person the reader blocked.
 */
export function MembersPage({
  view,
  controller,
  members,
}: {
  readonly view: Member;
  readonly controller: RoomController;
  readonly members: Members;
}) {
  const [confirming, setConfirming] = useState<PublicPersonRef>();
  const [removing, setRemoving] = useState(false);
  const maker = view.you.isMaker === true;
  const people = peopleOf(members.state);
  if (members.state.view === undefined)
    return members.state.phase === 'loading' ? (
      <Skeleton rows={4} label="Loading the people in this room" />
    ) : (
      <Text variant="bodyS" color={content.ink2}>
        The people in this room aren’t available right now.
      </Text>
    );
  const remove = async (person: PublicPersonRef) => {
    setRemoving(true);
    const done = await controller.removeMember(person.personId);
    setRemoving(false);
    setConfirming(undefined);
    if (done) await members.controller.load();
  };
  return (
    <View style={styles.page} testID="members-page">
      <View role="list" accessibilityLabel="Members" style={styles.rows} testID="members-list">
        {people.map(({ person, you, lastHere }) => (
          <View key={person.personId} role="listitem" style={styles.person} testID={`member-row-${person.personId}`}>
            <View style={styles.personLine}>
              <PersonAvatar person={person} you={you} size={32} />
              <View style={styles.name}>
                <Text variant="bodyS">{you ? `${person.displayName} (you)` : person.displayName}</Text>
                {lastHere === undefined ? null : (
                  <Text variant="metaS" color={content.ink2}>
                    {lastHere}
                  </Text>
                )}
              </View>
              {view.maker?.personId === person.personId ? <Tag label="Maker" /> : null}
              {maker && !you && confirming?.personId !== person.personId ? (
                <Button
                  label="Remove"
                  accessibilityLabel={`Remove ${person.displayName}`}
                  variant="ghost"
                  size="sm"
                  disabled={removing}
                  onPress={() => setConfirming(person)}
                />
              ) : null}
            </View>
            {confirming?.personId === person.personId ? (
              <View style={styles.confirm}>
                <Text variant="bodyS">
                  {`Remove ${person.displayName} from the room? They can’t read it any more and can’t join again.`}
                </Text>
                <View style={styles.confirmRow}>
                  <Button
                    label="Yes, remove"
                    accessibilityLabel={`Yes, remove ${person.displayName}`}
                    size="sm"
                    variant="primary"
                    busy={removing}
                    busyLabel="Removing"
                    onPress={() => void remove(person)}
                  />
                  <Button
                    label="Keep"
                    accessibilityLabel={`Keep ${person.displayName}`}
                    size="sm"
                    variant="ghost"
                    disabled={removing}
                    onPress={() => setConfirming(undefined)}
                  />
                </View>
              </View>
            ) : null}
          </View>
        ))}
      </View>
      <Text variant="metaS" color={content.ink2}>
        {`${String(members.state.view.memberCount)} ${members.state.view.memberCount === 1 ? 'member' : 'members'}.`}
      </Text>
    </View>
  );
}

/**
 * "Name and look" (V6_P12), the maker's: rename the room (one to eighty characters; the header and Talk's row follow) and choose
 * another look, which takes effect as soon as it is chosen.
 */
export function NameAndLookPage({
  view,
  controller,
  state,
  onDone,
}: {
  readonly view: Member;
  readonly controller: RoomController;
  readonly state: RoomState;
  /** The name was saved: back to the menu. */
  readonly onDone: () => void;
}) {
  const [name, setName] = useState(view.room.name);
  const trimmed = name.trim();
  const changed = trimmed !== '' && trimmed !== view.room.name;
  return (
    <View style={styles.page} testID="name-look-page">
      <FormField label="Name" value={name} maxLength={80} onChange={setName} testID="rename-field" />
      <Button
        label="Save name"
        variant="primary"
        disabled={!changed}
        busy={state.working}
        busyLabel="Saving"
        onPress={() =>
          void controller.rename(trimmed).then((done) => {
            if (done) onDone();
          })
        }
        testID="save-name"
      />
      <View style={styles.look}>
        <Text variant="metaS" color={content.ink2}>
          Look
        </Text>
        <LookPicker
          kit={view.room.identity?.kit}
          disabled={state.working}
          onChoose={(kit) => void controller.setLook(kit)}
        />
      </View>
      {state.refused ? (
        <Banner kind="error" lead="Couldn’t change that." message="The room has changed. Here is how it stands now." />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing[3], flexShrink: 1, minHeight: 0 },
  rows: { gap: spacing[1] },
  person: { gap: spacing[2], paddingVertical: spacing[1] },
  personLine: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], minHeight: 44 },
  name: { flex: 1, minWidth: 0 },
  confirm: { gap: spacing[2], paddingLeft: spacing[8] },
  confirmRow: { flexDirection: 'row', gap: spacing[2] },
  look: { gap: spacing[1] },
  links: { gap: spacing[2], paddingTop: spacing[2] },
  linkButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  confirmLinks: { gap: spacing[2] },
});
