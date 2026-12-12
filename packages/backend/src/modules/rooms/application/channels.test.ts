import { ROOM_THREADS_LISTED_MAX } from '@knowscroll/contracts';
import { describe, expect, it } from 'vitest';
import { channelKindOf, planChannels, type ListedTopic } from './channels.js';
import type { DiscussionRow } from './ports.js';

const NOW = new Date('2026-12-11T12:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

function topic(
  name: string,
  facts: {
    pinned?: boolean;
    tag?: DiscussionRow['tag'];
    root?: boolean;
    activeHoursAgo?: number;
    replies?: number;
    useful?: number;
  } = {},
): ListedTopic {
  const row: DiscussionRow = {
    discussionId: name,
    roomId: 'room',
    kind: 'topic',
    title: name,
    titleDerived: false,
    tag: facts.tag ?? null,
    root: facts.root === true ? { assetId: 'asset', assetRevision: 1 } : null,
    source: null,
    personPost: false,
    originMessageId: null,
    startedByAccountId: 'starter',
    pinned: facts.pinned ?? false,
    lastSequence: 3,
    lastChangeSequence: 3,
    lastActivityAt: hoursAgo(facts.activeHoursAgo ?? 1),
    createdAt: hoursAgo(100),
  };
  return {
    row,
    figures: {
      replyCount: facts.replies ?? 1,
      usefulCount: facts.useful ?? 0,
      answered: false,
      lastReplyBy: undefined,
    },
  };
}

describe('what a row of the channel list is', () => {
  const base = { kind: 'topic' as const, pinned: false, tag: null, hasRoot: false };

  it('is General for the room’s own discussion, whatever else is true of it', () => {
    expect(channelKindOf({ ...base, kind: 'general', pinned: true })).toBe('general');
  });

  it('is a channel of its own once a moderator pinned it, even a question or a Scroll’s thread', () => {
    expect(channelKindOf({ ...base, pinned: true })).toBe('pinned');
    expect(channelKindOf({ ...base, pinned: true, tag: 'question', hasRoot: true })).toBe('pinned');
  });

  it('is the Scroll or Reel it hangs off before it is a question or a debate', () => {
    expect(channelKindOf({ ...base, hasRoot: true, tag: 'question' })).toBe('scroll');
  });

  it('is a question, a debate, or just a topic', () => {
    expect(channelKindOf({ ...base, tag: 'question' })).toBe('question');
    expect(channelKindOf({ ...base, tag: 'debate' })).toBe('debate');
    expect(channelKindOf({ ...base, tag: 'explainer' })).toBe('topic');
    expect(channelKindOf({ ...base, tag: 'share' })).toBe('topic');
    expect(channelKindOf(base)).toBe('topic');
  });
});

describe('which topics are channels and which are threads', () => {
  it('lists a room with no topics as nothing: only General and the residents are left for the screen', () => {
    expect(planChannels([], NOW)).toEqual({ pinned: [], threads: [], total: 0 });
  });

  it('makes a pinned topic a channel, newest pin first, and keeps it out of the threads and their total', () => {
    const plan = planChannels(
      [topic('telescopes', { pinned: true }), topic('black-holes', { pinned: true }), topic('a thread')],
      NOW,
    );
    expect(plan.pinned.map((row) => row.discussionId)).toEqual(['telescopes', 'black-holes']);
    expect(plan.threads.map((row) => row.discussionId)).toEqual(['a thread']);
    expect(plan.total).toBe(1);
  });

  it('orders the threads by the Hot rule of the topics list, not by recency alone', () => {
    const plan = planChannels(
      [
        topic('quiet and new', { activeHoursAgo: 1, replies: 0 }),
        topic('busy and a little older', { activeHoursAgo: 3, replies: 30, useful: 4 }),
        topic('old', { activeHoursAgo: 400, replies: 80 }),
      ],
      NOW,
    );
    expect(plan.threads.map((row) => row.discussionId)).toEqual(['busy and a little older', 'quiet and new', 'old']);
  });

  it('shows only the first few threads and says how many there are', () => {
    const many = Array.from({ length: ROOM_THREADS_LISTED_MAX + 4 }, (_, index) =>
      topic(`thread ${String(index)}`, { activeHoursAgo: index + 1 }),
    );
    const plan = planChannels(many, NOW);
    expect(plan.threads).toHaveLength(ROOM_THREADS_LISTED_MAX);
    expect(plan.total).toBe(ROOM_THREADS_LISTED_MAX + 4);
    expect(plan.threads[0]!.discussionId).toBe('thread 0');
  });
});
