/**
 * The Stage manager (D-081, D-164): who may speak in a room on their own, and when. A pure function over facts
 * the caller read under the room lock, so every cap is exact and testable with a fixed clock. No model decides
 * who speaks. The speaking resident's own `nothing_to_add` is the only semantic judgement left, and it costs a
 * call only after this function said yes.
 */
import { turnsAvailable, type AllowanceRates } from './allowance.js';
import { ROLE_RULES, roleOfTrigger, type ResidentId, type ResidentRole } from './roles.js';
import type { SpeechTrigger } from './triggers.js';

/**
 * Unprompted ceilings of one room (R3 question 3, D-068). Asked turns have their own bounds in `contribution.ts`. There is no
 * ceiling per day any more: a room's day is bounded by what it earns (`allowance.ts`), and these stay as ceilings on top of it.
 */
export const UNPROMPTED_CAPS = {
  /** One reply per this many human messages in the room since the last unprompted turn. A scene or a find is not a reply to a message. */
  humanMessagesPerTurn: 3,
  roomPerHour: 8,
  /** Per resident per hour, by the role it plays (`roles.ts`). */
  residentPerHour: {
    explainer: ROLE_RULES.explainer.perHour,
    skeptic: ROLE_RULES.skeptic.perHour,
    storyteller: ROLE_RULES.storyteller.perHour,
    connector: ROLE_RULES.connector.perHour,
  },
  /** The Skeptic speaks at most this often to one person's messages in an hour. */
  skepticPerPersonPerHour: ROLE_RULES.skeptic.perPersonPerHour,
} as const satisfies {
  humanMessagesPerTurn: number;
  roomPerHour: number;
  residentPerHour: Record<ResidentRole, number>;
  skepticPerPersonPerHour: number;
};

const MINUTE = 60_000;
/** A human greeting can wake a quiet General, never a navigation event or an unattended timer. */
export const STARTER_QUIET_MS = 12 * 60 * MINUTE;
export const STARTER_COOLDOWN_MS = 24 * 60 * MINUTE;

/** How long people get to answer first. Shorter when only the author is here, because nobody else can. */
export const WAITS = {
  question: { room: 4 * MINUTE, alone: 90_000 },
  claim: { room: 2 * MINUTE, alone: 90_000 },
  /** The one reply of the Skeptic to an Explainer that overstated. */
  reply: { room: MINUTE, alone: MINUTE },
} as const;

/** A trigger older than this is no longer worth an answer: the conversation has moved on. */
export const STALE_AFTER_MS = 30 * MINUTE;

/** The role a trigger asks for. The room's resident of that role is the one that speaks. */
export const residentFor = (trigger: SpeechTrigger): ResidentRole => roleOfTrigger(trigger);

/** How long a trigger waits before a resident may speak to it. */
export function waitFor(trigger: SpeechTrigger, onlyAuthorHere: boolean): number {
  const wait =
    trigger === 'unanswered_question' || trigger === 'conversation_starter'
      ? WAITS.question
      : trigger === 'overstated_claim'
        ? WAITS.claim
        : WAITS.reply;
  return onlyAuthorHere ? wait.alone : wait.room;
}

/** The cap that refused a turn. */
export type RefusalCap = 'ratio' | 'room_hour' | 'room_day' | 'allowance' | 'resident_hour' | 'person_hour';

/** Why a trigger was let go without a record: there was nothing to decide, or it no longer applies. */
export type DropReason =
  | 'decided'
  | 'room_closed'
  | 'no_resident'
  | 'stale'
  | 'nobody_listening'
  /** Nobody has the room open: a resident wakes only while a person is here, decided before any model call (v6 5.5). */
  | 'nobody_here'
  /** The room scope's day is spent: no resident speaks unprompted anywhere until it is over. */
  | 'scope_spent'
  | 'kept_out'
  | 'answered'
  | 'chain'
  | 'newcomer';

/** The counts each cap compared, kept on the turn row. `humanSinceLastTurn` is absent before the room's first turn. */
export interface CapCounts {
  /** Starter decisions in the last 24 hours, including quiet failures and refusals. */
  readonly startersLastDay?: number;
  readonly humanSinceLastTurn?: number;
  readonly roomLastHour: number;
  /** What the room has earned and spent in the allowance window, the UTC day (`allowance.ts`). */
  readonly humanMessagesToday: number;
  readonly presentPersonMsToday: number;
  readonly spentToday: number;
  readonly residentLastHour: number;
  readonly personLastHour: number;
}

export interface RouteFacts {
  readonly now: Date;
  readonly trigger: {
    readonly kind: SpeechTrigger;
    /** When the message that set it going was recorded. */
    readonly at: Date;
    /** The author keeps their messages out of what AI reads, so there is nothing for a resident to answer. */
    readonly authorKeptOut: boolean;
    /** The author's first message in this room. */
    readonly authorFirstMessage: boolean;
    /** A turn (allowed or refused) already exists for this message and trigger. */
    readonly decidedBefore: boolean;
  };
  readonly room: {
    readonly open: boolean;
    /** Who lives here: each resident's ID and the role it plays. */
    readonly residents: readonly { readonly residentId: ResidentId; readonly role: ResidentRole }[];
    /** Current members whose AI level is not Off. */
    readonly listeners: number;
  };
  /** People whose 60-second lease is fresh now: who has the room open. */
  readonly presentPeople: number;
  /** The room scope has spent its day: the world's own caps (`KS_REASONING_ROOM_*_PER_DAY`, the ambient share) said no. */
  readonly scopeSpent: boolean;
  /** What a human message and a person-hour earn (`KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE`, `KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR`). */
  readonly rates: AllowanceRates;
  /** Nobody but the author has the room open. */
  readonly onlyAuthorHere: boolean;
  /** Messages of the discussion after the one that set it going. */
  readonly after: { readonly byOthers: number; readonly byAi: number };
  /** Someone is typing here until this time. */
  readonly typingUntil: Date | undefined;
  readonly counts: CapCounts;
}

export type RouteDecision =
  /** Nothing to record. */
  | { readonly kind: 'drop'; readonly reason: DropReason }
  /** Not yet: look again at `until`. */
  | { readonly kind: 'wait'; readonly until: Date; readonly reason: 'too_early' | 'typing' }
  /** A cap said no. Recorded, posts nothing, shows nothing. */
  | { readonly kind: 'refuse'; readonly cap: RefusalCap; readonly counts: CapCounts }
  | {
      readonly kind: 'speak';
      readonly residentId: ResidentId;
      readonly role: ResidentRole;
      readonly counts: CapCounts;
    };

/** The first cap this turn would break, if any. The one reply of the Skeptic to the Explainer is not counted against the ratio. */
function capBroken(
  kind: SpeechTrigger,
  counts: CapCounts,
  role: ResidentRole,
  rates: AllowanceRates,
): RefusalCap | undefined {
  if (kind === 'conversation_starter' && (counts.startersLastDay ?? 0) > 0) return 'room_day';
  const { humanSinceLastTurn } = counts;
  if (
    kind !== 'answer_overstated' &&
    humanSinceLastTurn !== undefined &&
    humanSinceLastTurn < UNPROMPTED_CAPS.humanMessagesPerTurn
  )
    return 'ratio';
  if (counts.roomLastHour >= UNPROMPTED_CAPS.roomPerHour) return 'room_hour';
  if (
    turnsAvailable(
      {
        humanMessages: counts.humanMessagesToday,
        presentPersonMs: counts.presentPersonMsToday,
        spent: counts.spentToday,
      },
      rates,
    ) === 0
  )
    return 'allowance';
  if (counts.residentLastHour >= UNPROMPTED_CAPS.residentPerHour[role]) return 'resident_hour';
  if (role === 'skeptic' && counts.personLastHour >= UNPROMPTED_CAPS.skepticPerPersonPerHour) return 'person_hour';
  return undefined;
}

/**
 * Decides one trigger at one moment. Order matters and is the policy: a trigger that no longer applies is let go
 * first (nothing recorded); then the wait people are owed and a typing hold (look again later); then the caps
 * (recorded as a quiet refusal); only then does a resident speak. Rules, in order:
 * - nothing to do when the room is closed, has no such resident, nobody has it open (`nobody_here`), nobody listens,
 *   the room scope is spent for the day (`scope_spent`), the author keeps messages out, or a turn was already decided for
 *   this message;
 * - a person (other than the author) or an AI already answered after the message: people are on it. For the one
 *   reply to an overstated Explainer, anything after it means the chain is over;
 * - the Skeptic never answers a newcomer's first message;
 * - people get `waitFor` first; a typing hold waits until it lapses;
 * - the ceilings of `UNPROMPTED_CAPS` and the room's allowance for the day.
 *
 * Only a person's message can wake a reply, and only while a person is here: a resident never continues another resident here
 * (`chain`). A scene is the one place residents answer each other (`scene.ts`), and it is not routed through this function.
 */
export function route(facts: RouteFacts): RouteDecision {
  const { trigger, room, after, counts } = facts;
  const role = residentFor(trigger.kind);
  if (trigger.decidedBefore) return { kind: 'drop', reason: 'decided' };
  if (!room.open) return { kind: 'drop', reason: 'room_closed' };
  const resident = room.residents.find((candidate) => candidate.role === role);
  if (resident === undefined) return { kind: 'drop', reason: 'no_resident' };
  if (facts.now.getTime() - trigger.at.getTime() > STALE_AFTER_MS) return { kind: 'drop', reason: 'stale' };
  if (facts.presentPeople === 0) return { kind: 'drop', reason: 'nobody_here' };
  if (facts.scopeSpent) return { kind: 'drop', reason: 'scope_spent' };
  if (room.listeners === 0) return { kind: 'drop', reason: 'nobody_listening' };
  if (trigger.authorKeptOut) return { kind: 'drop', reason: 'kept_out' };
  if (after.byOthers > 0 || after.byAi > 0)
    return { kind: 'drop', reason: trigger.kind === 'answer_overstated' ? 'chain' : 'answered' };
  if (trigger.kind === 'overstated_claim' && trigger.authorFirstMessage) return { kind: 'drop', reason: 'newcomer' };

  const due = new Date(trigger.at.getTime() + waitFor(trigger.kind, facts.onlyAuthorHere));
  if (facts.now < due) return { kind: 'wait', until: due, reason: 'too_early' };
  if (facts.typingUntil !== undefined && facts.typingUntil > facts.now)
    return { kind: 'wait', until: facts.typingUntil, reason: 'typing' };

  const cap = capBroken(trigger.kind, counts, role, facts.rates);
  return cap === undefined
    ? { kind: 'speak', residentId: resident.residentId, role, counts }
    : { kind: 'refuse', cap, counts };
}
