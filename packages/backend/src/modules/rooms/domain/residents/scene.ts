/**
 * Scenes and the greeting (v6 5.4): the few lines the residents of a room say to each other while a person is here, and the welcome
 * of a room that has just opened. A scene is the one place residents answer each other, so it replaces D-396's rule that a resident
 * never continues another (`chain` in `router.ts`) inside a scene and nowhere else. Pure: no database, clock, model or network.
 *
 * Code decides whether a scene starts (`routeScene`), who may speak, how many lines the allowance leaves, and whether each planned
 * line may stand (`sceneProblem`, `uncitedLines`, `sceneRepair`). The model only proposes the words; the facts in them are checked
 * against library passages by `application/residents/scene-pass.ts`.
 */
import { turnsAvailable, type AllowanceRates } from './allowance.js';
import { textProblem } from './contribution.js';
import { voiceProblem } from './feed.js';
import { ROLE_RULES, type ResidentId, type ResidentRole } from './roles.js';
import { UNPROMPTED_CAPS, type CapCounts, type RefusalCap } from './router.js';

export const SCENE_RULES = {
  /** A scene is at least this many lines, between different residents. */
  minLines: 2,
  maxLines: 4,
  /** The longest line, in characters: one or two plain sentences. */
  lineMaxChars: 280,
  lineMaxSentences: 2,
  /** The wait before each line after the first. Short: it reads as a conversation, not as a feed. */
  lineWaitMs: 20_000,
} as const;

/** The two times a world sets: `KS_ROOMS_SCENE_QUIET_MINUTES` and `KS_ROOMS_SCENE_EVERY_MINUTES`, in milliseconds. */
export interface SceneSettings {
  /** No human message for this long before a scene may start. */
  readonly quietMs: number;
  /** At most one scene in this long, counted from when the last one began. */
  readonly everyMs: number;
}

export interface SceneFacts {
  readonly now: Date;
  readonly room: {
    readonly open: boolean;
    readonly residents: readonly { readonly residentId: ResidentId; readonly role: ResidentRole }[];
    /** Current members whose AI level is not Off. */
    readonly listeners: number;
  };
  /** People present for residents now: a fresh 60-second lease, a current member whose AI level is not Off. */
  readonly presentPeople: number;
  /** Of those, the people the closing line may ask in by name: not one who keeps their messages out. A scene never runs without one. */
  readonly askablePeople: number;
  /** The room scope has spent its day. */
  readonly scopeSpent: boolean;
  readonly rates: AllowanceRates;
  /** When the newest human message of the room was recorded; none while nobody has written. */
  readonly lastHumanAt: Date | undefined;
  /** When the newest scene began, whatever became of it: a scene that was paid for and dropped still uses its quarter hour. */
  readonly lastSceneAt: Date | undefined;
  /** The room's newest message is the last line of a scene and no person has written since: residents wait for a person now. */
  readonly afterScene: boolean;
  /** A scene (or a greeting) already exists for this window. */
  readonly decidedBefore: boolean;
  readonly counts: CapCounts;
  /** Unprompted turns each resident has taken in the last hour, for the hourly limit of its role. */
  readonly residentLastHour: Readonly<Partial<Record<ResidentId, number>>>;
  /** Someone is typing here until this time. */
  readonly typingUntil?: Date | undefined;
}

export type SceneDrop =
  | 'decided'
  | 'room_closed'
  | 'no_cast'
  | 'nobody_here'
  | 'scope_spent'
  | 'nobody_listening'
  | 'nobody_to_ask'
  | 'after_scene'
  | 'not_quiet'
  | 'too_soon';

export type SceneDecision =
  | { readonly kind: 'drop'; readonly reason: SceneDrop }
  | { readonly kind: 'wait'; readonly until: Date; readonly reason: 'typing' }
  | { readonly kind: 'refuse'; readonly cap: RefusalCap; readonly counts: CapCounts }
  | {
      readonly kind: 'start';
      /** The resident whose line comes first. */
      readonly opener: ResidentId;
      /** The residents who may speak: every resident that has not used the hour its role allows. */
      readonly speakers: readonly ResidentId[];
      /** The most lines the scene may have: four, or fewer when the hour or the allowance leaves fewer. */
      readonly maxLines: number;
      readonly counts: CapCounts;
    };

/**
 * Whether a scene starts now. The order is the policy, and the first four steps make no read of the library and no call:
 * - nothing to do for a window already decided, a closed room, a room with fewer than two residents;
 * - nobody present for residents (`nobody_here`), or the room scope has spent its day (`scope_spent`), or nobody listens, or nobody
 *   there may be asked in (`nobody_to_ask`);
 * - residents wait for a person after a scene (`after_scene`), and for the room to be quiet (`not_quiet`), and for the quarter
 *   hour since the last scene began (`too_soon`);
 * - someone typing holds it; then the hour and the allowance must leave at least two lines (a quiet refusal otherwise).
 */
export function routeScene(facts: SceneFacts, settings: SceneSettings): SceneDecision {
  const { room, counts } = facts;
  if (facts.decidedBefore) return { kind: 'drop', reason: 'decided' };
  if (!room.open) return { kind: 'drop', reason: 'room_closed' };
  if (room.residents.length < SCENE_RULES.minLines) return { kind: 'drop', reason: 'no_cast' };
  if (facts.presentPeople === 0) return { kind: 'drop', reason: 'nobody_here' };
  if (facts.scopeSpent) return { kind: 'drop', reason: 'scope_spent' };
  if (room.listeners === 0) return { kind: 'drop', reason: 'nobody_listening' };
  // A scene ends by asking one present person in, so it is never begun when there is nobody it may ask.
  if (facts.askablePeople === 0) return { kind: 'drop', reason: 'nobody_to_ask' };
  if (facts.afterScene) return { kind: 'drop', reason: 'after_scene' };
  const nowMs = facts.now.getTime();
  if (facts.lastHumanAt !== undefined && nowMs - facts.lastHumanAt.getTime() < settings.quietMs)
    return { kind: 'drop', reason: 'not_quiet' };
  if (facts.lastSceneAt !== undefined && nowMs - facts.lastSceneAt.getTime() < settings.everyMs)
    return { kind: 'drop', reason: 'too_soon' };
  if (facts.typingUntil !== undefined && facts.typingUntil > facts.now)
    return { kind: 'wait', until: facts.typingUntil, reason: 'typing' };

  const speakers = room.residents
    .filter((resident) => (facts.residentLastHour[resident.residentId] ?? 0) < ROLE_RULES[resident.role].perHour)
    .map((resident) => resident.residentId);
  if (speakers.length < SCENE_RULES.minLines) return { kind: 'refuse', cap: 'resident_hour', counts };

  const hourLeft = UNPROMPTED_CAPS.roomPerHour - counts.roomLastHour;
  const allowed = turnsAvailable(
    {
      humanMessages: counts.humanMessagesToday,
      presentPersonMs: counts.presentPersonMsToday,
      spent: counts.spentToday,
    },
    facts.rates,
  );
  if (hourLeft < SCENE_RULES.minLines) return { kind: 'refuse', cap: 'room_hour', counts };
  if (allowed < SCENE_RULES.minLines) return { kind: 'refuse', cap: 'allowance', counts };
  const maxLines = Math.min(SCENE_RULES.maxLines, hourLeft, allowed);
  // The resident who has spoken least this hour opens, the cast's order breaking a tie, so the same resident does not always begin.
  const opener = speakers.reduce((fewest, candidate) =>
    (facts.residentLastHour[candidate] ?? 0) < (facts.residentLastHour[fewest] ?? 0) ? candidate : fewest,
  );
  return { kind: 'start', opener, speakers, maxLines, counts };
}

// --- The lines ---------------------------------------------------------------------------------------

/** One line the model proposes: who says it, the words and the passages under it. Nothing here is trusted. */
export interface PlannedLine {
  readonly speaker: string;
  readonly text: string;
  readonly cites: readonly string[];
}

export type SceneProblemKind =
  | 'too_few'
  | 'too_many'
  | 'unknown_speaker'
  | 'repeated_speaker'
  | 'wrong_opener'
  | 'bad_text'
  | 'unknown_citation'
  | 'no_closing_question';

export interface SceneProblem {
  readonly problem: SceneProblemKind;
  /** The line that broke the rule, counted from 0; none for a rule about the whole scene. */
  readonly index?: number;
}

/** What a plan is judged against. */
export interface SceneRules {
  /** The residents who may speak. */
  readonly speakers: readonly ResidentId[];
  /** Who must say the first line; none when the plan may begin with any speaker. */
  readonly opener: ResidentId | undefined;
  /** The handles of the passages that were offered. */
  readonly offered: ReadonlySet<string>;
  readonly maxLines: number;
}

const sentenceCount = (text: string): number =>
  text
    .split(/[.!?…]+(?:\s+|$)/u)
    .map((part) => part.trim())
    .filter((part) => part !== '').length;

const endsAsking = (text: string): boolean => /\?["'”’)\]]*$/u.test(text.trim());

/** The words of one line: no link, no claim to be a person, no name or mention, no words of a self, and short. */
function lineTextProblem(text: string): boolean {
  return (
    textProblem(text, SCENE_RULES.lineMaxChars) !== undefined ||
    text.includes('@') ||
    sentenceCount(text) > SCENE_RULES.lineMaxSentences ||
    voiceProblem(text) !== undefined
  );
}

/**
 * The first rule a plan breaks, if any. Rules: two lines at least and `maxLines` at most; each speaker is one that may speak now,
 * never the same twice in a row, and the first is the opener; each line is plain words with no link, mention or claim of a self;
 * every citation is a passage that was offered; and the last line asks a question, because it is the one that asks a person in.
 * Whether the passages state what the lines say is not judged here: `uncitedLines` and the support check do that.
 */
export function sceneProblem(lines: readonly PlannedLine[], rules: SceneRules): SceneProblem | undefined {
  if (lines.length < SCENE_RULES.minLines) return { problem: 'too_few' };
  if (lines.length > Math.min(rules.maxLines, SCENE_RULES.maxLines)) return { problem: 'too_many' };
  for (const [index, line] of lines.entries()) {
    if (!rules.speakers.includes(line.speaker)) return { problem: 'unknown_speaker', index };
    if (index === 0 && rules.opener !== undefined && line.speaker !== rules.opener)
      return { problem: 'wrong_opener', index };
    if (index > 0 && lines[index - 1]!.speaker === line.speaker) return { problem: 'repeated_speaker', index };
    if (lineTextProblem(line.text)) return { problem: 'bad_text', index };
    if (line.cites.some((handle) => !rules.offered.has(handle))) return { problem: 'unknown_citation', index };
  }
  const last = lines.length - 1;
  if (!endsAsking(lines[last]!.text)) return { problem: 'no_closing_question', index: last };
  return undefined;
}

/**
 * The lines that say something with no passage under them. A line with no citation may only ask: one short question with no figure
 * in it. Anything else is a fact nobody supported, and it is cut before the support check is paid for.
 */
export function uncitedLines(lines: readonly PlannedLine[]): readonly number[] {
  return lines.flatMap((line, index) => {
    if (line.cites.length > 0) return [];
    const onlyAsks = endsAsking(line.text) && sentenceCount(line.text) <= 1 && !/\d/u.test(line.text);
    return onlyAsks ? [] : [index];
  });
}

export type SceneRepair =
  | { readonly ok: true; readonly lines: readonly PlannedLine[] }
  | { readonly ok: false; readonly problem: SceneProblemKind };

/**
 * What stays of a scene when some lines were cut (unsupported by their passages): the rest, if it is still a scene, with the same
 * rules. Cutting a line can leave one resident speaking twice, no closing question or too few lines, and then the scene ends.
 */
export function sceneRepair(lines: readonly PlannedLine[], cut: readonly number[], rules: SceneRules): SceneRepair {
  const remaining = lines.filter((_, index) => !cut.includes(index));
  const problem = sceneProblem(remaining, rules);
  return problem === undefined ? { ok: true, lines: remaining } : { ok: false, problem: problem.problem };
}

/**
 * The closing line of a scene, with the person it asks in named first. Code writes the name and nothing else does: the model never
 * sees a handle, so a line can never name two people, a stranger or someone who is not here. The mention is stored with the message.
 */
export function closingLine(
  handle: string,
  text: string,
): { readonly text: string; readonly mention: { readonly start: number; readonly length: number } } {
  return { text: `@${handle} ${text.trim()}`, mention: { start: 0, length: handle.length + 1 } };
}

// --- The greeting ------------------------------------------------------------------------------------

/** The most sentences of a greeting: a welcome, one idea, one question. */
export const GREETING_MAX_SENTENCES = 3;

export type GreetingProblemKind = 'bad_text' | 'too_long' | 'no_question' | 'too_many_questions' | 'question_not_last';

/**
 * What is wrong with an engine room's greeting, if anything: the first message of the room is a short welcome that ends in exactly
 * one question, so the first person to arrive has something to answer. No link, no mention, no claim to be a person, no words of a
 * self, at most three sentences. The facts in it are checked like any other line.
 */
export function greetingProblem(text: string): { readonly problem: GreetingProblemKind } | undefined {
  const trimmed = text.trim();
  const structuralText = textProblem(trimmed, 600) !== undefined || trimmed.includes('@');
  if (structuralText) return { problem: 'bad_text' };
  const sentences = sentenceCount(trimmed);
  if (sentences > GREETING_MAX_SENTENCES) return { problem: 'too_long' };
  const questions = (trimmed.match(/\?/gu) ?? []).length;
  if (questions === 0) return { problem: 'no_question' };
  if (questions > 1) return { problem: 'too_many_questions' };
  if (!endsAsking(trimmed)) return { problem: 'question_not_last' };
  if (voiceProblem(trimmed) !== undefined) return { problem: 'bad_text' };
  return undefined;
}

export interface GreetingFacts {
  readonly now: Date;
  readonly room: {
    readonly open: boolean;
    /** The room is one the engine made and fills: only such a room welcomes its first person. */
    readonly welcomes: boolean;
    readonly residents: readonly { readonly residentId: ResidentId; readonly role: ResidentRole }[];
    readonly listeners: number;
  };
  /** People present for residents now (a fresh lease, AI level not Off). */
  readonly presentPeople: number;
  readonly scopeSpent: boolean;
  /** Nobody, person or resident, has said anything in the room yet: the welcome is its first message. */
  readonly roomEmpty: boolean;
  /** A welcome was already decided for this room: a room is welcomed once. */
  readonly decidedBefore: boolean;
  readonly counts: CapCounts;
  readonly typingUntil?: Date | undefined;
}

export type GreetingDrop =
  | 'decided'
  | 'room_closed'
  | 'not_welcoming'
  | 'no_explainer'
  | 'nobody_here'
  | 'scope_spent'
  | 'nobody_listening'
  | 'not_empty';

export type GreetingDecision =
  | { readonly kind: 'drop'; readonly reason: GreetingDrop }
  | { readonly kind: 'wait'; readonly until: Date; readonly reason: 'typing' }
  | { readonly kind: 'refuse'; readonly cap: RefusalCap; readonly counts: CapCounts }
  | { readonly kind: 'start'; readonly speaker: ResidentId; readonly counts: CapCounts };

/**
 * Whether an engine room is welcomed now (trigger `room_opened`): the explainer's one message, with one opening question, said to the
 * first person who has the room open and before anyone has spoken. Nobody here, no welcome (`nobody_here`, before any call). The welcome
 * is the one unprompted turn that does not draw on the room's allowance, because a room that has just opened has earned nothing; it
 * counts as spent, and the hourly ceiling still holds.
 */
export function routeGreeting(facts: GreetingFacts): GreetingDecision {
  const { room } = facts;
  if (facts.decidedBefore) return { kind: 'drop', reason: 'decided' };
  if (!room.open) return { kind: 'drop', reason: 'room_closed' };
  if (!room.welcomes) return { kind: 'drop', reason: 'not_welcoming' };
  const speaker = room.residents.find((resident) => resident.role === 'explainer');
  if (speaker === undefined) return { kind: 'drop', reason: 'no_explainer' };
  if (facts.presentPeople === 0) return { kind: 'drop', reason: 'nobody_here' };
  if (facts.scopeSpent) return { kind: 'drop', reason: 'scope_spent' };
  if (room.listeners === 0) return { kind: 'drop', reason: 'nobody_listening' };
  if (!facts.roomEmpty) return { kind: 'drop', reason: 'not_empty' };
  if (facts.typingUntil !== undefined && facts.typingUntil > facts.now)
    return { kind: 'wait', until: facts.typingUntil, reason: 'typing' };
  if (facts.counts.roomLastHour >= UNPROMPTED_CAPS.roomPerHour)
    return { kind: 'refuse', cap: 'room_hour', counts: facts.counts };
  if (facts.counts.residentLastHour >= ROLE_RULES.explainer.perHour)
    return { kind: 'refuse', cap: 'resident_hour', counts: facts.counts };
  return { kind: 'start', speaker: speaker.residentId, counts: facts.counts };
}
