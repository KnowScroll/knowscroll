import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  TALK_QUERY_KEY,
  answerThreadInvitation,
  invitationCardView,
  type AccountScope,
  type InvitationAnswer,
} from '@knowscroll/client-core';
import type { ThreadSummary } from '@knowscroll/contracts';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import { Icon, RowLink, Text } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { InviteAnswers, InviteCard } from '../conversations/invite-card';
import { threadHref } from './thread-links';
import { WorldStrip } from './world-strip';

type InvitationResponse = 'join' | 'decline';

const failureNotice: Record<Exclude<InvitationAnswer, 'done' | 'ended'>, { lead: string; message: string }> = {
  unavailable: { lead: 'This invitation isn’t available any more.', message: 'It was answered or it ended.' },
  offline: { lead: 'Couldn’t reach KnowScroll.', message: 'Nothing changed. Try again.' },
  failed: { lead: 'Couldn’t answer this invitation.', message: 'Nothing changed. Try again.' },
};

/**
 * An invitation to a thread, above Talk's list (C03, D-506): who asks and what it is about, "Preview the thread" (the
 * invitation screen, which joins nothing), "Join the thread" and "Not now". Not now is the same decline the invitation
 * screen sends: it ends the invitation for this person alone and tells nobody. A retry after an unknown outcome reuses
 * the command's ID, so it cannot answer twice.
 */
export function InvitationCard({
  scope,
  item,
  level = 2,
}: {
  readonly scope: AccountScope;
  readonly item: ThreadSummary;
  /** The level of its heading, the same as the groups of the list under it. */
  readonly level?: 2 | 3;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const view = invitationCardView(item);
  const href = threadHref(item.thread);
  const [answering, setAnswering] = useState<InvitationResponse>();
  const [notice, setNotice] = useState<keyof typeof failureNotice>();
  const commandIds = useRef<Partial<Record<InvitationResponse, string>>>({});

  const answer = async (response: InvitationResponse) => {
    if (answering !== undefined) return;
    const commandId = (commandIds.current[response] ??= newCommandId());
    setAnswering(response);
    setNotice(undefined);
    const outcome = await answerThreadInvitation(scope, item.thread, response, commandId);
    if (outcome === 'ended') return;
    setAnswering(undefined);
    if (outcome === 'done') {
      commandIds.current = {};
      if (response === 'join') router.push(href);
    } else {
      if (outcome === 'unavailable') commandIds.current = {};
      setNotice(outcome);
    }
    // The card goes when the invitation does: read Talk again whatever happened.
    if (outcome === 'done' || outcome === 'unavailable')
      void client.invalidateQueries({ queryKey: scope.queryKey(TALK_QUERY_KEY) });
  };

  const place = view.kind === undefined ? 'it' : view.kind === 'reel' ? 'each Reel' : 'each Scroll';
  return (
    <InviteCard label={`Thread: ${view.title}`} tag="Thread" from={`From ${view.inviter}`} testID="thread-invitation">
      <View style={styles.about}>
        <WorldStrip paper root={item.root} parts={item.series?.total ?? 1} />
        <View style={styles.titles}>
          <Text variant="title" heading={level} color={universe.ink}>
            {view.title}
          </Text>
          {view.detail === undefined ? null : (
            <Text variant="meta" color={universe.ink2}>
              {view.detail}
            </Text>
          )}
        </View>
      </View>
      <Text variant="notice" color={universe.ink}>
        {view.words}
      </Text>
      <View style={styles.privacy}>
        <Icon name="lock" size={18} color={universe.ink} />
        <Text variant="meta" color={universe.ink} style={styles.privacyText}>
          Your universe and history aren’t shared. You keep your own place in {place}.
        </Text>
      </View>
      <RowLink label="Preview the thread" href={href} onPress={() => router.push(href)} testID="preview-thread">
        <Text variant="uiS" color={universe.cobalt} style={styles.link}>
          Preview the thread
        </Text>
      </RowLink>
      <InviteAnswers
        join={{ label: 'Join the thread', testID: 'join-thread' }}
        notNowTestID="thread-not-now"
        answering={answering === undefined ? undefined : answering === 'join' ? 'yes' : 'no'}
        notice={notice === undefined ? undefined : failureNotice[notice]}
        onAnswer={(said) => void answer(said === 'yes' ? 'join' : 'decline')}
      />
    </InviteCard>
  );
}

const styles = StyleSheet.create({
  about: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  titles: { flex: 1, minWidth: 0 },
  privacy: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing['2.5'],
    padding: spacing[3],
    borderRadius: radius.card,
    backgroundColor: universe.paper2,
  },
  privacyText: { flex: 1 },
  link: { textDecorationLine: 'underline' },
});
