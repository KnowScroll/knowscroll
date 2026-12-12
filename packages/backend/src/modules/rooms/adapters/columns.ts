import type { AskKind } from '../domain/asks.js';
import type { ContributionKind, InhabitantId } from '../domain/contribution.js';
import type { RoomKind } from '../domain/kinds.js';
import type { AiLevel, NotifySetting, RoomRole, RoomStatus } from '../domain/membership.js';
import type { MessageTrigger } from '../domain/triggers.js';
import type { SummaryState, TopicTag, TurnState, TurnTrigger } from '../application/ports.js';

/**
 * The text columns of migration 0062 are closed sets by CHECK constraints, but the generated row types
 * only know `string`. Each reader names the set once and refuses a value outside it, so a schema that
 * drifts fails loudly here instead of reaching a use case as an impossible value.
 */
function closed<T extends string>(column: string, values: readonly T[]): (value: string | null) => T {
  return (value) => {
    const found = values.find((candidate) => candidate === value);
    if (found === undefined) throw new Error(`ROOMS_COLUMN_OUT_OF_RANGE: ${column}`);
    return found;
  };
}

export const inhabitantOf = closed<InhabitantId>('inhabitant', ['explainer', 'skeptic']);
export const contributionKindOf = closed<ContributionKind>('ai_kind', [
  'explanation',
  'assumption',
  'perspective',
  'counterexample',
  'find',
  'conversation',
]);
export const roleOf = closed<RoomRole>('role', ['member', 'moderator']);
export const aiLevelOf = closed<AiLevel>('ai_level', ['lively', 'quieter', 'off']);
export const notifyOf = closed<NotifySetting>('notify', ['all', 'mentions', 'off']);
export const discussionKindOf = closed<'general' | 'topic' | 'find'>('kind', ['general', 'topic', 'find']);
export const kindOf = closed<RoomKind>('kind', ['engine', 'private', 'library']);
/** A deleted room is hidden by the queries that read rooms, so no reader meets the status `deleted`; if one does, it fails loudly. */
export const statusOf = closed<RoomStatus>('status', ['open', 'paused', 'closed']);
export const topicKindOf = closed<'system' | 'planet'>('topic_kind', ['system', 'planet']);
/**
 * The topic of a room that has one. A query that looks for rooms where residents work already leaves a private room out, so a
 * missing topic here is a broken row, not a case to handle: it fails loudly.
 */
export function requiredTopicOf(kind: string | null, id: string | null): { kind: 'system' | 'planet'; id: string } {
  if (kind === null || id === null) throw new Error('ROOMS_TOPIC_MISSING');
  return { kind: topicKindOf(kind), id };
}
export const endedByOf = closed<'left' | 'removed'>('ended_by', ['left', 'removed']);
export const turnStateOf = closed<TurnState>('state', ['queued', 'completed', 'declined', 'failed', 'refused']);
export const messageTriggerOf = closed<MessageTrigger>('trigger', [
  'conversation_starter',
  'unanswered_question',
  'overstated_claim',
  'answer_overstated',
  'feed_find',
]);
export const turnTriggerOf = closed<TurnTrigger>('trigger', [
  'conversation_starter',
  'asked',
  'unanswered_question',
  'overstated_claim',
  'answer_overstated',
]);

export const askKindOf = closed<AskKind>('ask_kind', ['ask', 'challenge', 'other_side', 'about', 'mention']);
export const topicTagOf = closed<TopicTag>('tag', ['question', 'debate', 'explainer', 'share']);
export const summaryStateOf = closed<SummaryState>('state', ['queued', 'ready', 'declined', 'failed', 'stale']);
