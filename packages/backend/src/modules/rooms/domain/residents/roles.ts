/**
 * The four roles a resident can play (v6 5.4). A role is fixed behaviour and limits in code; a room's cast writes only the face
 * on top of it (name, voice, interests, colour). Pure: no database, clock, model or network.
 */
import type { SpeechTrigger } from './triggers.js';

export const RESIDENT_ROLES = ['explainer', 'skeptic', 'storyteller', 'connector'] as const;
export type ResidentRole = (typeof RESIDENT_ROLES)[number];

/** A resident's ID inside its room: `r1`, `r2` or `r3`, in the order the cast is written. Stable for the life of the room. */
export type ResidentId = string;
export const RESIDENT_ID = /^r[1-9]$/;

export const isResidentRole = (value: string): value is ResidentRole =>
  (RESIDENT_ROLES as readonly string[]).includes(value);

/** What a contribution is: an explanation, a challenge to an assumption, a perspective or a counterexample. */
export type AnswerKind = 'explanation' | 'assumption' | 'perspective' | 'counterexample';

export interface RoleRules {
  /** The one line a screen shows under the resident's name. Fixed words, never a model's. */
  readonly words: string;
  /** The triggers (D-081) this role answers on its own. A role with none speaks when asked and, from the scene rules, in a scene. */
  readonly triggers: readonly SpeechTrigger[];
  /** The kinds it may write. The answer schema offers no other, so an Explainer cannot challenge and a Skeptic cannot explain. */
  readonly kinds: readonly AnswerKind[];
  /** The most unprompted turns this one resident may make in an hour. */
  readonly perHour: number;
  /** The most it may speak to one person's messages in an hour. Only the Skeptic is held to one. */
  readonly perPersonPerHour?: number;
}

/**
 * Every role obeys the same rule about facts: a fact rests on a library passage chosen by code, or it is not said as a fact
 * (D-301). The rules below say who speaks to what and how often; the passage rule is `answer-support.ts`.
 */
export const ROLE_RULES = {
  explainer: {
    words: 'Explains, with finds from the library',
    triggers: ['unanswered_question', 'conversation_starter'],
    kinds: ['explanation'],
    perHour: 4,
  },
  skeptic: {
    words: 'Pushes back when a claim goes too far',
    triggers: ['overstated_claim', 'answer_overstated'],
    kinds: ['assumption', 'perspective', 'counterexample'],
    perHour: 3,
    perPersonPerHour: 1,
  },
  storyteller: {
    words: 'Tells the story behind it',
    triggers: [],
    kinds: ['explanation'],
    perHour: 3,
  },
  connector: {
    words: 'Connects it to other things',
    triggers: [],
    kinds: ['explanation'],
    perHour: 3,
  },
} as const satisfies Record<ResidentRole, RoleRules>;

/** The role a trigger asks for. */
export function roleOfTrigger(trigger: SpeechTrigger): ResidentRole {
  const owner = RESIDENT_ROLES.find((role) =>
    (ROLE_RULES[role].triggers as readonly SpeechTrigger[]).includes(trigger),
  );
  if (owner === undefined) throw new Error('ROOMS_TRIGGER_WITHOUT_ROLE');
  return owner;
}
