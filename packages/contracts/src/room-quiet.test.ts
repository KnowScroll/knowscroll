import { describe, expect, it } from 'vitest';
import {
  LeaveQuestionSchema,
  QUESTION_MAX_LENGTH,
  QUESTION_MIN_LENGTH,
  QUESTION_REPLIES_MAX,
  QuestionLeftAcceptanceSchema,
  RoomQuestionsSchema,
  SetQuestionNoticeSchema,
} from './room-quiet.js';
import { RoomViewSchema, roomsContract } from './rooms.js';

const ID = (n: number) => `0199a100-0000-7000-8000-${String(n).padStart(12, '0')}`;
const person = (n: number) => ({
  kind: 'person' as const,
  personId: ID(n),
  displayName: `Person ${String(n)}`,
  handle: `person${String(n)}`,
});
const scoped = { version: 'rooms.v1', readId: ID(90), scope: { accountId: ID(91), privacyEpoch: 1 } };

describe('a question left for people (D-242)', () => {
  const leave = {
    version: 'rooms.v1',
    commandId: ID(7),
    roomId: ID(2),
    text: 'How do astronomers know how far away a star is?',
    askNow: true,
    notify: true,
  };

  it('takes words, whether to ask a resident now and whether to be told', () => {
    expect(LeaveQuestionSchema.safeParse(leave).success).toBe(true);
    expect(LeaveQuestionSchema.safeParse({ ...leave, askNow: false, notify: false }).success).toBe(true);
  });

  it('wants a question with some words in it, and not a page', () => {
    expect(LeaveQuestionSchema.safeParse({ ...leave, text: 'x'.repeat(QUESTION_MIN_LENGTH - 1) }).success).toBe(false);
    expect(LeaveQuestionSchema.safeParse({ ...leave, text: ' '.repeat(40) }).success).toBe(false);
    expect(LeaveQuestionSchema.safeParse({ ...leave, text: 'x'.repeat(QUESTION_MAX_LENGTH) }).success).toBe(true);
    expect(LeaveQuestionSchema.safeParse({ ...leave, text: 'x'.repeat(QUESTION_MAX_LENGTH + 1) }).success).toBe(false);
  });

  it('says whether a resident is writing, was full, or could not read the words', () => {
    const accepted = {
      version: 'rooms.v1',
      scope: scoped.scope,
      commandId: ID(7),
      recordedAt: '2026-11-01T10:00:00.000Z',
      replayed: false,
      outcome: 'accepted',
      operation: 'question.leave',
      roomId: ID(2),
      discussionId: ID(3),
    };
    for (const asked of ['queued', 'resting', 'kept_out', 'not_asked'])
      expect(QuestionLeftAcceptanceSchema.safeParse({ ...accepted, asked }).success, asked).toBe(true);
    expect(QuestionLeftAcceptanceSchema.safeParse({ ...accepted, asked: 'answered' }).success).toBe(false);
  });

  it('is told by the notice switch, which changes something or is refused', () => {
    const notice = { version: 'rooms.v1', commandId: ID(8), roomId: ID(2), discussionId: ID(3) };
    expect(SetQuestionNoticeSchema.safeParse({ ...notice, notify: false }).success).toBe(true);
    expect(SetQuestionNoticeSchema.safeParse({ ...notice, noticed: true }).success).toBe(true);
    expect(SetQuestionNoticeSchema.safeParse(notice).success).toBe(false);
    expect(SetQuestionNoticeSchema.safeParse({ ...notice, noticed: false }).success).toBe(false);
  });

  it('shows a room how many questions wait and the asker which of theirs a person answered, never an AI', () => {
    const reply = {
      discussionId: ID(3),
      title: 'How far is a star?',
      by: person(4),
      askedAt: '2026-11-01T21:14:00.000Z',
      at: '2026-11-03T19:02:00.000Z',
    };
    expect(RoomQuestionsSchema.safeParse({ waiting: 3, replies: [reply] }).success).toBe(true);
    expect(RoomQuestionsSchema.safeParse({ waiting: 0, replies: [] }).success).toBe(true);
    const ai = {
      kind: 'ai',
      residentId: 'r1',
      role: 'explainer',
      name: 'Nova',
      colour: 'mint',
      label: 'AI · Explainer',
    };
    expect(RoomQuestionsSchema.safeParse({ waiting: 1, replies: [{ ...reply, by: ai }] }).success).toBe(false);
    expect(
      RoomQuestionsSchema.safeParse({
        waiting: 1,
        replies: Array.from({ length: QUESTION_REPLIES_MAX + 1 }, () => reply),
      }).success,
    ).toBe(false);
  });
});

describe('where the quiet room speaks', () => {
  it('serves the question commands from the rooms controller', () => {
    for (const route of ['leaveQuestion', 'questionNotice'] as const) expect(roomsContract[route], route).toBeDefined();
  });

  it('adds questions only to a member’s own view of a room, never to a preview', () => {
    const preview = RoomViewSchema.options.find((option) => option.shape.status.value === 'preview')!;
    const member = RoomViewSchema.options.find((option) => option.shape.status.value === 'member')!;
    expect('questions' in preview.shape).toBe(false);
    expect('questions' in member.shape).toBe(true);
  });
});
