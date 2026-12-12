import { describe, expect, it } from 'vitest';
import {
  RequestRoomReelSchema,
  RoomReelAcceptanceSchema,
  RoomReelCardSchema,
  RoomReelRefusalSchema,
  RoomReelStateSchema,
} from './room-reels.js';
import { RoomMessageSchema, roomsContract } from './rooms.js';

const ID = (n: number) => `0199a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const SCOPE = { accountId: ID(9), privacyEpoch: 1 };
const PERSON = { kind: 'person', personId: ID(1), displayName: 'Asha', handle: 'asha' } as const;
const reel = {
  status: 'available',
  target: { assetId: ID(20), assetRevision: 1 },
  metadata: { kind: 'reel', title: 'Light that bends', summary: 'A cluster bends the light.', language: 'en' },
} as const;
const receipt = {
  version: 'rooms.v1',
  scope: SCOPE,
  commandId: ID(5),
  recordedAt: '2026-12-12T09:00:00.000Z',
  replayed: false,
  outcome: 'accepted',
  operation: 'room.reel-request',
  roomId: ID(2),
  discussionId: ID(3),
  messageId: ID(4),
} as const;

describe('a request for a Reel (Rooms v6 5.7, D-500)', () => {
  it('names the room, the discussion and the message that shows the Scroll, and nothing else', () => {
    const request = { version: 'rooms.v1', commandId: ID(5), roomId: ID(2), discussionId: ID(3), messageId: ID(4) };
    expect(RequestRoomReelSchema.safeParse(request).success).toBe(true);
    // A recipe, a Scroll or a person is never the member's to name: the server finds them from the message.
    for (const extra of [{ recipeKey: 'x' }, { assetId: ID(20) }, { accountId: ID(9) }])
      expect(RequestRoomReelSchema.safeParse({ ...request, ...extra }).success).toBe(false);
    expect(RequestRoomReelSchema.safeParse({ ...request, messageId: 'nope' }).success).toBe(false);
  });

  it('is served at its own route on the rooms contract', () => {
    expect(roomsContract.requestReel).toBeDefined();
  });
});

describe('what a request came to', () => {
  it('is posted, already there, queued with how many are ahead, or refused with a reason', () => {
    for (const outcome of [{ result: 'posted' }, { result: 'already_there' }, { result: 'queued', ahead: 2 }])
      expect(RoomReelAcceptanceSchema.safeParse({ ...receipt, ...outcome }).success, outcome.result).toBe(true);
    for (const refusal of [
      { reason: 'person_limit', limit: 2 },
      { reason: 'room_limit', limit: 3 },
      { reason: 'world_limit', limit: 20 },
      { reason: 'world_limit', limit: 0 },
      { reason: 'unavailable_here' },
      { reason: 'failed_today' },
    ])
      expect(
        RoomReelAcceptanceSchema.safeParse({ ...receipt, result: 'refused', ...refusal }).success,
        refusal.reason,
      ).toBe(true);
    expect(RoomReelRefusalSchema.options).toEqual([
      'person_limit',
      'room_limit',
      'world_limit',
      'unavailable_here',
      'failed_today',
    ]);
  });

  it('carries the size of a limit that turned an ask away, and only for a limit', () => {
    const refused = { ...receipt, result: 'refused' } as const;
    // The words say how many ("You've asked for 2 Reels today"), so a limit without its number is not an answer.
    for (const reason of ['person_limit', 'room_limit', 'world_limit'])
      expect(RoomReelAcceptanceSchema.safeParse({ ...refused, reason }).success, reason).toBe(false);
    for (const reason of ['unavailable_here', 'failed_today'])
      expect(RoomReelAcceptanceSchema.safeParse({ ...refused, reason, limit: 2 }).success, reason).toBe(false);
    expect(RoomReelAcceptanceSchema.safeParse({ ...refused, reason: 'person_limit', limit: -1 }).success).toBe(false);
    expect(RoomReelAcceptanceSchema.safeParse({ ...refused, reason: 'person_limit', limit: 1.5 }).success).toBe(false);
    expect(RoomReelAcceptanceSchema.safeParse({ ...refused, reason: 'person_limit', limit: 1_001 }).success).toBe(
      false,
    );
  });

  it('refuses a made-up reason, a queue with no place, and a reason on a result that has none', () => {
    expect(RoomReelAcceptanceSchema.safeParse({ ...receipt, result: 'refused', reason: 'tired' }).success).toBe(false);
    expect(RoomReelAcceptanceSchema.safeParse({ ...receipt, result: 'refused' }).success).toBe(false);
    expect(RoomReelAcceptanceSchema.safeParse({ ...receipt, result: 'queued' }).success).toBe(false);
    expect(RoomReelAcceptanceSchema.safeParse({ ...receipt, result: 'posted', reason: 'room_limit' }).success).toBe(
      false,
    );
    expect(RoomReelAcceptanceSchema.safeParse({ ...receipt, result: 'queued', ahead: -1 }).success).toBe(false);
  });
});

describe('the state a Scroll card shows (a closed set)', () => {
  it('is can_ask, unavailable_here, queued with how many are ahead, making, ready with the Reel, or failed (after the engine ran)', () => {
    for (const state of [
      { state: 'can_ask' },
      { state: 'unavailable_here' },
      { state: 'queued', ahead: 0 },
      { state: 'making' },
      { state: 'ready', reel: { assetId: ID(20), assetRevision: 1 } },
      { state: 'failed' },
    ])
      expect(RoomReelStateSchema.safeParse(state).success, state.state).toBe(true);
  });

  it('carries nothing a person should not read: no job, no attempt, no cost, no reason', () => {
    for (const extra of [{ jobId: 'job-1' }, { attemptId: ID(7) }, { costUsd: 0.4 }, { reason: 'too_few_facts' }])
      expect(RoomReelStateSchema.safeParse({ state: 'making', ...extra }).success).toBe(false);
    expect(RoomReelStateSchema.safeParse({ state: 'queued' }).success).toBe(false);
    expect(RoomReelStateSchema.safeParse({ state: 'ready' }).success).toBe(false);
    expect(RoomReelStateSchema.safeParse({ state: 'resting' }).success).toBe(false);
  });
});

describe('a card the queue posted', () => {
  const posted = {
    messageId: ID(8),
    sequence: 4,
    status: 'reel_card',
    recordedAt: '2026-12-12T09:30:00.000Z',
  } as const;

  it('is the Reel or a failure with the Scroll, with no author, and names who asked only when it may', () => {
    expect(RoomReelCardSchema.safeParse({ state: 'ready', reel }).success).toBe(true);
    // A failure says only whether the engine had run: "Nothing was used up", or "It didn't pass its check".
    for (const engineRan of [false, true])
      expect(
        RoomReelCardSchema.safeParse({
          state: 'failed',
          scroll: { status: 'unavailable', target: reel.target },
          engineRan,
        }).success,
      ).toBe(true);
    expect(
      RoomReelCardSchema.safeParse({ state: 'failed', scroll: { status: 'unavailable', target: reel.target } }).success,
    ).toBe(false);
    expect(RoomMessageSchema.safeParse({ ...posted, card: { state: 'ready', reel } }).success).toBe(true);
    expect(RoomMessageSchema.safeParse({ ...posted, card: { state: 'ready', reel }, askedBy: PERSON }).success).toBe(
      true,
    );
    // The card has no author of its own and no words, and a failure says nothing of why.
    expect(RoomMessageSchema.safeParse({ ...posted, card: { state: 'ready', reel }, author: PERSON }).success).toBe(
      false,
    );
    expect(
      RoomMessageSchema.safeParse({ ...posted, card: { state: 'failed', scroll: reel, engineRan: false, reason: 'x' } })
        .success,
    ).toBe(false);
  });

  it('rides on a person’s Scroll card as `reel`, and on nothing else', () => {
    const message = {
      messageId: ID(8),
      sequence: 3,
      status: 'available',
      author: PERSON,
      recordedAt: '2026-12-12T09:00:00.000Z',
      body: { kind: 'content', content: reel },
    } as const;
    expect(RoomMessageSchema.safeParse({ ...message, reel: { state: 'queued', ahead: 1 } }).success).toBe(true);
    expect(RoomMessageSchema.safeParse({ ...message, reel: { state: 'queued' } }).success).toBe(false);
    expect(RoomMessageSchema.safeParse(message).success).toBe(true);
  });
});
