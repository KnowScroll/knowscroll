import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AccountScope, PresencePreference, VisibilitySave } from '@knowscroll/client-core';
import { content, spacing } from '@knowscroll/design-tokens';
import { Banner, Button, Skeleton, Text } from '@knowscroll/ui';
import { Shown, useShows } from '../access/shown';
import type { ClearProgress } from '../privacy/clear-progress';
import { RadioRow, SegmentedChoice, SwitchRow } from './choice-rows';
import { StoredMatching } from './stored-matching';
import { useVisibilitySession } from './use-visibility-session';

const PRESENCE_CHOICES: readonly { value: PresencePreference; label: string; description: string }[] = [
  { value: 'online', label: 'Online', description: 'Friends see “Online” while you have the app open.' },
  { value: 'recently_active', label: 'Recently active', description: 'Friends see only that you were around lately.' },
  { value: 'hidden', label: 'Don’t show', description: 'Friends see nothing about whether you are around.' },
];

function SaveNote({ save, onRetry }: { readonly save: VisibilitySave; readonly onRetry: () => void }) {
  if (save.status === 'idle') return null;
  if (save.status === 'saving')
    return (
      <View role="status">
        <Text variant="meta" color={content.ink2}>
          Saving…
        </Text>
      </View>
    );
  if (save.status === 'saved')
    return (
      <View role="status">
        <Text variant="meta" color={content.ink2}>
          Saved. This applies from now on.
        </Text>
      </View>
    );
  return (
    <View style={styles.failed} role="alert">
      <Banner
        kind="error"
        lead="Couldn’t save."
        message={
          save.reason === 'stale'
            ? 'These settings changed somewhere else. What you see now is current.'
            : save.reason === 'offline'
              ? 'Check your connection. Nothing was changed.'
              : 'Nothing was changed.'
        }
      />
      <Button label="Retry" size="sm" variant="ghost" onPress={onRetry} />
    </View>
  );
}

/**
 * F02 "Sharing & visibility" (P02, D-047): who may visit the person's universe, which systems they see,
 * whether friends see "Online" or "Recently active", and whether the people they talk with see SEEN (D-066).
 * Everything about visits starts off: nobody may visit, no system is shared and availability is hidden. SEEN
 * starts on. A change applies to every later read at once; what a
 * friend already saw cannot be taken back, and the page says so. It never shows what anyone watched.
 * Without the Universe the choice of visitors stays for somebody who let anyone in: it is stored and counts again with the Universe.
 */
export function VisibilityPanel({
  scope,
  titled = true,
  clear,
  onLoadFailed,
}: {
  readonly scope: AccountScope;
  /** Draws the heading; a page that names itself passes false. */
  readonly titled?: boolean;
  /** A Clear that is under way: while the account is being cleared the settings cannot load, and the panel says why. */
  readonly clear?: ClearProgress | undefined;
  /** Called when the settings cannot load, so the screen can find out whether a Clear is the reason. */
  readonly onLoadFailed?: () => void;
}) {
  const { session, state } = useVisibilitySession(scope);
  useEffect(() => {
    void session.load();
  }, [session]);
  const failed = state.load === 'unavailable';
  useEffect(() => {
    if (failed) onLoadFailed?.();
  }, [failed, onLoadFailed]);
  // The settings are read again once the Clear that stopped them has finished.
  const clearing = clear?.removing === true;
  const wasClearing = useRef(false);
  useEffect(() => {
    if (wasClearing.current && !clearing) void session.load();
    wasClearing.current = clearing;
  }, [clearing, session]);
  const { draft, confirmed, presence, readReceipts, typing } = state;
  const universe = useShows()('button:visitors');
  // It stays until the page is left, so a wrong tap on "Nobody" can be taken back.
  const [letIn, setLetIn] = useState(false);
  if (!letIn && confirmed !== undefined && confirmed.audience.mode !== 'nobody') setLetIn(true);
  const visitors = universe || letIn;
  const busy = state.save.status === 'saving';
  return (
    <View style={styles.panel}>
      {titled ? (
        <Text variant="title" heading={2}>
          Sharing & visibility
        </Text>
      ) : null}
      {state.load === 'loading' ? <Skeleton rows={3} label="Loading your sharing settings" /> : null}
      {failed && clear !== undefined ? (
        <Banner
          kind="info"
          lead="Clearing exploration."
          message={`${clear.text} Your sharing settings are back when it is done. Nothing is shared until you choose.`}
        />
      ) : null}
      {failed && clear === undefined ? (
        <>
          <Banner kind="offline" lead="Couldn’t load your settings." message="Nothing is shared until you choose." />
          <Button label="Try again" size="sm" variant="ghost" onPress={() => void session.load()} />
        </>
      ) : null}
      {draft && confirmed ? (
        <>
          {visitors ? (
            <>
              <Text variant="bodyS">
                {universe
                  ? 'Friends can visit your universe only if you let them. They see the names of the systems you share and the planets in them, and nothing about what you read or watch.'
                  : 'Friends can visit you only if you let them. Your choice stays stored until you change it.'}
              </Text>
              <View
                role="radiogroup"
                accessibilityLabel={universe ? 'Who can visit your universe' : 'Who can visit you'}
                style={styles.group}
              >
                <Text variant="label" color={content.ink2} heading={3}>
                  Visitors
                </Text>
                <RadioRow
                  testID="visitors-nobody"
                  label="Nobody"
                  description={universe ? 'No one can visit. This is how every universe starts.' : 'No one can visit.'}
                  checked={draft.mode === 'nobody'}
                  onPress={() => void session.setAudience('nobody')}
                />
                <RadioRow
                  testID="visitors-chosen"
                  label="Friends I choose"
                  checked={draft.mode === 'chosen_friends'}
                  onPress={() => void session.setAudience('chosen_friends')}
                >
                  {draft.mode === 'chosen_friends' ? (
                    <View style={styles.indent}>
                      {state.friends.status === 'loading' ? <Skeleton rows={1} label="Loading your friends" /> : null}
                      {state.friends.status === 'failed' ? (
                        <Text variant="meta" color={content.ink2}>
                          Your friends couldn’t be listed. Try again in a moment.
                        </Text>
                      ) : null}
                      {state.friends.status === 'ready' && state.friends.items.length === 0 ? (
                        <Text variant="meta" color={content.ink2}>
                          You have no friends to choose yet.
                        </Text>
                      ) : null}
                      {state.friends.items.map((person) => (
                        <SwitchRow
                          key={person.personId}
                          testID={`visitor-${person.personId}`}
                          label={person.displayName}
                          description={`@${person.handle}`}
                          checked={draft.friendIds.includes(person.personId)}
                          onPress={() => void session.toggleFriend(person.personId)}
                        />
                      ))}
                    </View>
                  ) : null}
                </RadioRow>
                <RadioRow
                  testID="visitors-all"
                  label="All friends"
                  description="Everyone you are friends with, now and later."
                  checked={draft.mode === 'all_friends'}
                  onPress={() => void session.setAudience('all_friends')}
                />
              </View>
            </>
          ) : null}
          <Shown part="button:visitors">
            <View style={styles.group}>
              <Text variant="label" color={content.ink2} heading={3}>
                What they can see
              </Text>
              {confirmed.systems.length === 0 ? (
                <Text variant="bodyS">
                  You have no systems yet. They appear here as your universe grows, and none is shared until you choose.
                </Text>
              ) : null}
              {confirmed.systems.map((system) => {
                const shared = draft.systemIds.includes(system.systemId);
                return (
                  <SwitchRow
                    key={system.systemId}
                    testID={`system-${system.systemId}`}
                    label={system.label}
                    description={shared ? 'Shared · visitors see its planets' : 'Private · not shown to visitors'}
                    checked={shared}
                    onPress={() => void session.toggleSystem(system.systemId)}
                  />
                );
              })}
              <Text variant="meta" color={content.ink2}>
                Sharing a system shows its name and the names of its planets. Regions are never shared.
              </Text>
            </View>
          </Shown>
          {presence ? (
            <View style={styles.group}>
              <Text variant="label" color={content.ink2} heading={3}>
                Activity status
              </Text>
              <SegmentedChoice
                label="Activity status"
                testIDPrefix="presence"
                options={PRESENCE_CHOICES}
                value={presence.preference}
                disabled={busy}
                onChange={(value) => void session.setPresence(value)}
              />
              <Text variant="meta" color={content.ink2}>
                {PRESENCE_CHOICES.find((choice) => choice.value === presence.preference)?.description} Never shows what
                you’re watching, only whether you’re around.
              </Text>
            </View>
          ) : null}
          {/* Stays without Talk: it decides what friends see of messages that were read before. */}
          {readReceipts ? (
            <View style={styles.group}>
              <Text variant="label" color={content.ink2} heading={3}>
                In direct chats
              </Text>
              <SwitchRow
                testID="read-receipts"
                label="Seen"
                description={`Friends see when you’ve read their messages. Turn it off and you won’t see theirs.${
                  readReceipts.shared ? '' : ' What you read while it’s off stays unseen, even if you turn it on later.'
                }`}
                checked={readReceipts.shared}
                disabled={busy}
                onPress={() => void session.setReadReceipts(!readReceipts.shared)}
              />
              {typing ? (
                <Shown part="words:talk">
                  <SwitchRow
                    testID="typing"
                    label="Show when I’m typing"
                    description="Friends see dots while you write. Turn it off and you won’t see theirs."
                    checked={typing.shared}
                    disabled={busy}
                    onPress={() => void session.setTyping(!typing.shared)}
                  />
                </Shown>
              ) : null}
              <Shown part="words:threads">
                <Text variant="meta" color={content.ink2}>
                  Threads<Shown part="words:rooms"> and rooms</Shown> never show Seen or typing.
                </Text>
              </Shown>
            </View>
          ) : null}
          <StoredMatching scope={scope} />
          <SaveNote save={state.save} onRetry={() => void session.retry()} />
          <Text variant="meta" color={content.ink2}>
            Changing this applies {visitors ? 'to every later visit ' : ''}at once. Screenshots and anything a friend
            has already seen can’t be taken back.
          </Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: spacing[4] },
  group: { gap: spacing[2] },
  indent: { gap: spacing[2], paddingLeft: spacing[5] },
  failed: { gap: spacing[2], alignItems: 'flex-start' },
});
