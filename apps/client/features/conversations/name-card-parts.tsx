import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { PublicPersonRef } from '@knowscroll/contracts';
import { borderWidth, spacing, talkThemes, universe } from '@knowscroll/design-tokens';
import { CardButton, Icon, RowLink, Text, useFocusRing, type IconName } from '@knowscroll/ui';
import { useToldToVoiceOver } from '../../platform/told-to-voice-over';
import { PartWorldDisc } from '../threads/part-world';
import { threadHref } from '../threads/thread-links';
import { FocusHere } from './focus-here';
import { sharedLine, type SharedHere } from './shared-here';

/** Cards are paper on either ground, so what stands on them has one colour. */
const RULE = 'rgba(21,48,42,0.12)';
const DANGER = talkThemes.sky.menu.danger;
/** How much of "Shared here" shows before the person asks for all of it. */
const SHARED_FIRST = 5;

/** What can be done about a chat and its friend, for the card and the panel beside a desktop chat alike. */
export interface ChatActions {
  readonly peer: PublicPersonRef;
  readonly muted: boolean;
  /** The friend has left: nothing more can be sent. */
  readonly ended: boolean;
  /** There is nobody left to block or report. */
  readonly accountDeleted: boolean;
  readonly shared: readonly SharedHere[];
  /** Whether every message of the chat has been read: until then the list is the recent ones. */
  readonly complete: boolean;
  /** Opens the friend's universe. Absent unless they share it with the reader. */
  readonly onUniverse: (() => void) | undefined;
  /** Absent when no thread can be started. */
  readonly onStartThread: (() => void) | undefined;
  /** Looks for words in this chat. */
  readonly onSearch: () => void;
  readonly onMute: (muted: boolean) => void;
  readonly onLeave: () => void;
  readonly onBlock: () => void;
  readonly onReport: () => void;
}

/** The small capital words over a group. */
export function CardLabel({ children }: { readonly children: string }) {
  return (
    <Text variant="label" heading={3} color={universe.ink2}>
      {children}
    </Text>
  );
}

function SharedRow({ entry, now, go }: { readonly entry: SharedHere; readonly now: Date; readonly go: Go }) {
  const router = useRouter();
  const line = sharedLine(entry, now);
  const href = entry.kind === 'thread' ? threadHref(entry.thread) : `/${entry.kind}/${entry.assetId}`;
  return (
    <RowLink
      label={`${entry.title}, ${line}`}
      href={href}
      onPress={() => go(() => router.push(href))}
      tint={universe.paper2}
    >
      <View style={styles.shared}>
        <PartWorldDisc assetId={entry.assetId} size={40} />
        <View style={cardStyles.grows}>
          <Text variant="ui" color={universe.ink} numberOfLines={2}>
            {entry.title}
          </Text>
          <Text variant="meta" color={universe.ink2} numberOfLines={2}>
            {line}
          </Text>
        </View>
      </View>
    </RowLink>
  );
}

/** Opens a screen; the card closes first. */
type Go = (open: () => void) => void;

/** "Shared here": the Reels, Scrolls and threads of this friendship, newest first. */
export function SharedList({ shared, complete, go }: Pick<ChatActions, 'shared' | 'complete'> & { readonly go: Go }) {
  const [all, setAll] = useState(false);
  const shown = all ? shared : shared.slice(0, SHARED_FIRST);
  const now = new Date();
  return (
    <View>
      <CardLabel>Shared here</CardLabel>
      {shared.length === 0 ? (
        <Text variant="bodyS" color={universe.ink2} testID="shared-here-empty" style={styles.empty}>
          {complete ? 'Nothing has been shared in this chat yet.' : 'None in the recent messages.'}
        </Text>
      ) : (
        <View role="list" accessibilityLabel="Shared here">
          {shown.map((entry) => (
            <View
              // Two threads can be about the same Scroll and have the same name.
              key={entry.kind === 'thread' ? entry.thread.threadId : entry.assetId}
              role="listitem"
              style={cardStyles.ruled}
            >
              <SharedRow entry={entry} now={now} go={go} />
            </View>
          ))}
        </View>
      )}
      {shown.length === shared.length ? null : (
        <CardButton
          kind="quiet"
          label={`Show ${String(shared.length - shown.length)} more`}
          onPress={() => setAll(true)}
        />
      )}
      {complete || shared.length === 0 ? null : (
        <Text variant="meta" color={universe.ink2} style={styles.recent}>
          From the recent messages.
        </Text>
      )}
    </View>
  );
}

/** One way out of a chat: what it is, in the colour of things that can't be undone. */
export function WayOut({
  icon,
  label,
  last = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  last?: boolean;
  onPress: () => void;
}) {
  const focus = useFocusRing('onLight');
  return (
    <Pressable
      {...focus.props}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.way, last ? null : cardStyles.ruled, focus.style]}
    >
      <Icon name={icon} size={22} color={DANGER} />
      <View style={cardStyles.grows}>
        <Text variant="ui" color={DANGER}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * One question, in the place of what asked it. It takes the keyboard's focus, so the answers come next. The button that
 * asked is gone, so a screen reader is told the question: a live region does that on the web and on Android, not on iOS.
 */
export function Question({ words, children }: { readonly words: string; readonly children: ReactNode }) {
  useToldToVoiceOver(words);
  return (
    <FocusHere style={styles.question} testID="way-out-question">
      <View accessibilityLiveRegion="polite">
        <Text variant="bodyS" color={universe.ink}>
          {words}
        </Text>
      </View>
      {children}
    </FocusHere>
  );
}

export type Asking = 'leave' | 'block' | undefined;

/**
 * The ways out of a chat: leave, block, report. Leaving and blocking ask once, in words that say what happens to each
 * person; blocking never tells the other person.
 */
export function WaysOut({
  asking,
  onAsk,
  peer,
  ended,
  accountDeleted,
  onLeave,
  onBlock,
  onReport,
}: Pick<ChatActions, 'peer' | 'ended' | 'accountDeleted' | 'onLeave' | 'onBlock' | 'onReport'> & {
  readonly asking: Asking;
  readonly onAsk: (asking: Asking) => void;
}) {
  const name = peer.displayName;
  if (asking === 'leave')
    return (
      <Question
        key="leave"
        words={
          ended
            ? `Remove this conversation from Talk? ${name} has already left.`
            : `Leave this conversation? It leaves your Talk and ${name} can’t send anything more. They keep what they already have.`
        }
      >
        <CardButton wide kind="danger" label="Leave conversation" onPress={onLeave} />
        <CardButton wide kind="quiet" label="Cancel" onPress={() => onAsk(undefined)} />
      </Question>
    );
  if (asking === 'block' && !accountDeleted)
    return (
      <Question key="block" words={`Blocking stops new messages and shared links between you. ${name} isn’t told.`}>
        <CardButton wide kind="danger" label={`Block ${name}`} onPress={onBlock} />
        <CardButton wide kind="quiet" label="Cancel" onPress={() => onAsk(undefined)} />
      </Question>
    );
  return (
    <View>
      <WayOut icon="leave" label="Leave conversation" last={accountDeleted} onPress={() => onAsk('leave')} />
      {accountDeleted ? null : (
        <>
          <WayOut icon="block" label={`Block ${name}`} onPress={() => onAsk('block')} />
          <WayOut icon="flag" label={`Report ${name}`} last onPress={onReport} />
        </>
      )}
    </View>
  );
}

/** What the rows of every card share. */
export const cardStyles = StyleSheet.create({
  grows: { flex: 1 },
  ruled: { borderBottomWidth: borderWidth.hairline, borderBottomColor: RULE },
});

const styles = StyleSheet.create({
  shared: { flexDirection: 'row', alignItems: 'center', gap: spacing['3.5'] },
  empty: { paddingVertical: spacing[3] },
  recent: { paddingTop: spacing[2] },
  way: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing['3.5'], paddingVertical: spacing[2] },
  question: { gap: spacing[3], paddingTop: spacing[2] },
});
