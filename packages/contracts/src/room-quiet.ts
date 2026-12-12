import { z } from 'zod';
import { ConversationScopeSchema, ConversationTextSchema } from './conversations.js';
import { CommandIdSchema, UuidSchema } from './ids.js';
import { PublicPersonRefSchema, isPublicLabel } from './sharing.js';

/**
 * The quiet room (v3 R-7, D-242, D-243): what a room offers a person who is there alone, made only of things that really happened.
 * One part: a **question** a member leaves for the next person, a topic that stays open until a person answers, that a resident may
 * answer at once when the member asks, and that tells its asker when a person does.
 *
 * Members only. Nothing here is evidence for anyone (D-063), and no AI is ever counted as a person or an answerer.
 */

const Version = z.literal('rooms.v1');
const Counter = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const Text = (max: number) => z.string().min(1).max(max).refine(isPublicLabel);
const Command = { version: Version, commandId: CommandIdSchema };
const Receipt = {
  version: Version,
  scope: ConversationScopeSchema,
  commandId: CommandIdSchema,
  recordedAt: z.iso.datetime(),
  replayed: z.boolean(),
  outcome: z.literal('accepted'),
};

// --- A question left for people ------------------------------------------------------------------

/** The shortest and longest question a member can leave: a question has words, and a topic's title is its first eighty characters. */
export const QUESTION_MIN_LENGTH = 8;
export const QUESTION_MAX_LENGTH = 300;
const QuestionText = ConversationTextSchema.refine(
  (text) => text.trim().length >= QUESTION_MIN_LENGTH && text.length <= QUESTION_MAX_LENGTH,
);

/**
 * A person has answered a question the caller left, and the caller has not yet opened the answer or dismissed the notice. The
 * first shown message of a person other than the asker, by someone the asker has not blocked (D-051). `at` is when it was written.
 */
export const QuestionReplySchema = z.strictObject({
  discussionId: UuidSchema,
  /** The caller's own question, as they wrote it (its first eighty characters). */
  title: Text(80),
  by: PublicPersonRefSchema,
  /** When the caller left the question, and when the person answered it: the screen says how long it took, in words. */
  askedAt: z.iso.datetime(),
  at: z.iso.datetime(),
});
export type QuestionReply = z.infer<typeof QuestionReplySchema>;

/** The most notices a room view carries; the rest wait their turn. */
export const QUESTION_REPLIES_MAX = 5;

/**
 * What a member's view of a room says of questions (R3 F): how many are waiting for a person, and which of the caller's own a person
 * has answered. Both are read from the messages, never stored as a number, and each is a real count: with no data there is no field.
 * The AI is never an answer here: a resident's words leave a question open.
 */
export const RoomQuestionsSchema = z.strictObject({
  /** Questions in the room that no person but the one who left them has answered. */
  waiting: Counter,
  /** The caller's own questions a person answered since they last looked, oldest first, at most five. */
  replies: z.array(QuestionReplySchema).max(QUESTION_REPLIES_MAX),
});
export type RoomQuestions = z.infer<typeof RoomQuestionsSchema>;

/**
 * Leaves a question for the next person. One command: a topic tagged Question that begins with these words, a card for it in General,
 * and, when `askNow` is set, a resident's answer as an asked turn within the usual bounds (D-167). It never starts the unprompted
 * router: no resident answers a question its asker did not ask them to. `notify` is whether the asker is told when a person answers.
 */
export const LeaveQuestionSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  text: QuestionText,
  askNow: z.boolean(),
  notify: z.boolean(),
});
export const QuestionLeftAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('question.leave'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  /** `queued`: a resident is writing. `resting`: the asked bounds were full, the question stays open for people. `kept_out`: the asker keeps their messages out of what AI reads, so no resident reads the words. `not_asked`: the asker chose not to. */
  asked: z.enum(['queued', 'resting', 'kept_out', 'not_asked']),
});

export type QuestionAsked = z.infer<typeof QuestionLeftAcceptanceSchema>['asked'];

/** Sets whether the asker is told, and/or records that they noticed an answer. Only the person who left the question may. */
export const SetQuestionNoticeSchema = z
  .strictObject({
    ...Command,
    roomId: UuidSchema,
    discussionId: UuidSchema,
    notify: z.boolean().optional(),
    noticed: z.literal(true).optional(),
  })
  .refine((command) => command.notify !== undefined || command.noticed !== undefined);
export const QuestionNoticeAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('question.notice'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  notify: z.boolean(),
});
