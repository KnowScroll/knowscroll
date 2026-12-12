import { describe, expect, it } from 'vitest';
import { ALLOWANCE_DEFAULTS } from './allowance.js';
import {
  SCENE_RULES,
  closingLine,
  greetingProblem,
  routeGreeting,
  routeScene,
  sceneProblem,
  sceneRepair,
  uncitedLines,
  type GreetingFacts,
  type PlannedLine,
  type SceneFacts,
  type SceneSettings,
} from './scene.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const SETTINGS: SceneSettings = { quietMs: 5 * MINUTE, everyMs: 15 * MINUTE };
const now = new Date('2026-12-12T12:00:00.000Z');
const ago = (ms: number) => new Date(now.getTime() - ms);

const CAST = [
  { residentId: 'r1', role: 'explainer' },
  { residentId: 'r2', role: 'skeptic' },
  { residentId: 'r3', role: 'storyteller' },
] as const;

/** An open room of three residents, one person here, quiet for ten minutes, a day's allowance earned and nothing spent. */
const facts = (overrides: Partial<SceneFacts> = {}): SceneFacts => ({
  now,
  room: { open: true, residents: CAST, listeners: 1 },
  presentPeople: 1,
  askablePeople: 1,
  scopeSpent: false,
  rates: ALLOWANCE_DEFAULTS,
  lastHumanAt: ago(10 * MINUTE),
  lastSceneAt: undefined,
  afterScene: false,
  decidedBefore: false,
  counts: {
    roomLastHour: 0,
    humanMessagesToday: 4,
    presentPersonMsToday: 2 * HOUR,
    spentToday: 0,
    residentLastHour: 0,
    personLastHour: 0,
  },
  residentLastHour: {},
  ...overrides,
});

describe('when a scene may start', () => {
  it('starts after quiet, with someone here, and says who opens and how many lines the allowance leaves', () => {
    const decision = routeScene(facts(), SETTINGS);
    expect(decision).toMatchObject({ kind: 'start', maxLines: 4 });
    if (decision.kind !== 'start') return;
    expect(CAST.map((member) => member.residentId)).toContain(decision.opener);
    expect(decision.speakers).toEqual(['r1', 'r2', 'r3']);
  });

  it('never starts with nobody here, and says so before it reads anything else', () => {
    expect(routeScene(facts({ presentPeople: 0 }), SETTINGS)).toEqual({ kind: 'drop', reason: 'nobody_here' });
    expect(routeScene(facts({ presentPeople: 0, lastHumanAt: ago(HOUR) }), SETTINGS)).toEqual({
      kind: 'drop',
      reason: 'nobody_here',
    });
  });

  it('never starts when nobody here can be asked in, because a scene must end by asking one person in', () => {
    expect(routeScene(facts({ presentPeople: 2, askablePeople: 0 }), SETTINGS)).toEqual({
      kind: 'drop',
      reason: 'nobody_to_ask',
    });
  });

  it('waits for five minutes of quiet from the newest human message', () => {
    expect(routeScene(facts({ lastHumanAt: ago(5 * MINUTE - 1) }), SETTINGS)).toEqual({
      kind: 'drop',
      reason: 'not_quiet',
    });
    expect(routeScene(facts({ lastHumanAt: ago(5 * MINUTE) }), SETTINGS).kind).toBe('start');
    expect(routeScene(facts({ lastHumanAt: undefined }), SETTINGS).kind).toBe('start');
  });

  it('allows one scene in fifteen minutes, counted from when the last one began', () => {
    expect(routeScene(facts({ lastSceneAt: ago(15 * MINUTE - 1) }), SETTINGS)).toEqual({
      kind: 'drop',
      reason: 'too_soon',
    });
    expect(routeScene(facts({ lastSceneAt: ago(15 * MINUTE) }), SETTINGS).kind).toBe('start');
    expect(routeScene(facts({ lastSceneAt: ago(HOUR) }), SETTINGS).kind).toBe('start');
  });

  it('never starts right after a scene, however long ago the last one was, until a person has written', () => {
    expect(routeScene(facts({ afterScene: true, lastSceneAt: ago(2 * HOUR) }), SETTINGS)).toEqual({
      kind: 'drop',
      reason: 'after_scene',
    });
  });

  it('follows the settings it is given', () => {
    const slow: SceneSettings = { quietMs: 30 * MINUTE, everyMs: 2 * HOUR };
    expect(routeScene(facts({ lastHumanAt: ago(10 * MINUTE) }), slow)).toEqual({ kind: 'drop', reason: 'not_quiet' });
    expect(routeScene(facts({ lastSceneAt: ago(HOUR) }), slow)).toEqual({ kind: 'drop', reason: 'not_quiet' });
    expect(routeScene(facts({ lastHumanAt: ago(HOUR), lastSceneAt: ago(HOUR) }), slow)).toEqual({
      kind: 'drop',
      reason: 'too_soon',
    });
  });

  it('does nothing in a closed room, one with fewer than two residents, one nobody listens to, or one already decided', () => {
    expect(routeScene(facts({ room: { open: false, residents: CAST, listeners: 1 } }), SETTINGS)).toEqual({
      kind: 'drop',
      reason: 'room_closed',
    });
    expect(routeScene(facts({ room: { open: true, residents: [CAST[0]], listeners: 1 } }), SETTINGS)).toEqual({
      kind: 'drop',
      reason: 'no_cast',
    });
    expect(routeScene(facts({ room: { open: true, residents: CAST, listeners: 0 } }), SETTINGS)).toEqual({
      kind: 'drop',
      reason: 'nobody_listening',
    });
    expect(routeScene(facts({ decidedBefore: true }), SETTINGS)).toEqual({ kind: 'drop', reason: 'decided' });
    expect(routeScene(facts({ scopeSpent: true }), SETTINGS)).toEqual({ kind: 'drop', reason: 'scope_spent' });
  });

  it('is refused by the allowance and by the hourly ceiling when fewer than two lines are left, and quietly', () => {
    const spent = facts({
      counts: { ...facts().counts, humanMessagesToday: 0, presentPersonMsToday: HOUR, spentToday: 1 },
    });
    expect(routeScene(spent, SETTINGS)).toMatchObject({ kind: 'refuse', cap: 'allowance' });
    const hour = facts({ counts: { ...facts().counts, roomLastHour: 7, presentPersonMsToday: 10 * HOUR } });
    expect(routeScene(hour, SETTINGS)).toMatchObject({ kind: 'refuse', cap: 'room_hour' });
  });

  it('keeps a scene to the lines the allowance and the hour leave, never more than four', () => {
    const three = facts({
      counts: { ...facts().counts, humanMessagesToday: 0, presentPersonMsToday: 2 * HOUR, spentToday: 1 },
    });
    expect(routeScene(three, SETTINGS)).toMatchObject({ kind: 'start', maxLines: 3 });
    const hour = facts({ counts: { ...facts().counts, roomLastHour: 6, presentPersonMsToday: 20 * HOUR } });
    expect(routeScene(hour, SETTINGS)).toMatchObject({ kind: 'start', maxLines: 2 });
    expect(SCENE_RULES.maxLines).toBe(4);
  });

  it('opens with the resident who has spoken least this hour, the cast’s order breaking a tie', () => {
    expect(routeScene(facts(), SETTINGS)).toMatchObject({ kind: 'start', opener: 'r1' });
    expect(routeScene(facts({ residentLastHour: { r1: 2, r2: 1 } }), SETTINGS)).toMatchObject({ opener: 'r3' });
    expect(routeScene(facts({ residentLastHour: { r1: 1, r2: 1, r3: 1 } }), SETTINGS)).toMatchObject({ opener: 'r1' });
    expect(routeScene(facts({ residentLastHour: { r1: 2, r2: 1, r3: 1 } }), SETTINGS)).toMatchObject({ opener: 'r2' });
  });

  it('leaves out a resident who has spoken as much as its role allows this hour, and needs two who may speak', () => {
    const decision = routeScene(facts({ residentLastHour: { r2: 3 } }), SETTINGS);
    expect(decision).toMatchObject({ kind: 'start', speakers: ['r1', 'r3'] });
    expect(routeScene(facts({ residentLastHour: { r2: 3, r3: 3 } }), SETTINGS)).toMatchObject({
      kind: 'refuse',
      cap: 'resident_hour',
    });
  });

  it('holds a start while someone is typing, until the hold lapses', () => {
    const until = new Date(now.getTime() + 8_000);
    expect(routeScene(facts({ typingUntil: until }), SETTINGS)).toEqual({ kind: 'wait', until, reason: 'typing' });
  });
});

const line = (speaker: string, text: string, cites: readonly string[] = ['e1']): PlannedLine => ({
  speaker,
  text,
  cites,
});
const ASK = 'What would the stars have made of that, do you think?';
const GOOD: readonly PlannedLine[] = [
  line('r1', 'Stars shine because their cores fuse hydrogen into helium.'),
  line('r2', 'Does that hold for every star, or only for stars like the Sun?'),
  line('r1', 'The passage says a star fuses hydrogen for most of its life.'),
  line('r2', ASK),
];
const RULES = { speakers: ['r1', 'r2', 'r3'], opener: undefined, offered: new Set(['e1', 'e2']), maxLines: 4 } as const;

describe('what a planned scene must be', () => {
  it('accepts two to four lines between different residents, the last one a question', () => {
    expect(sceneProblem(GOOD, RULES)).toBeUndefined();
    expect(sceneProblem(GOOD.slice(2), RULES)).toBeUndefined();
  });

  it('refuses fewer than two lines and more than the room may have', () => {
    expect(sceneProblem([GOOD[3]!], RULES)).toMatchObject({ problem: 'too_few' });
    expect(sceneProblem([...GOOD, GOOD[0]!, GOOD[3]!], RULES)).toMatchObject({ problem: 'too_many' });
    expect(sceneProblem(GOOD, { ...RULES, maxLines: 3 })).toMatchObject({ problem: 'too_many' });
  });

  it('refuses a speaker who is not in the cast, or not allowed to speak now', () => {
    expect(sceneProblem([GOOD[0]!, line('r9', ASK)], RULES)).toMatchObject({ problem: 'unknown_speaker', index: 1 });
    expect(sceneProblem(GOOD.slice(0, 2), { ...RULES, speakers: ['r1', 'r3'] })).toMatchObject({
      problem: 'unknown_speaker',
      index: 1,
    });
  });

  it('refuses the same resident twice in a row, and a scene that does not start with its opener', () => {
    expect(sceneProblem([GOOD[0]!, line('r1', ASK)], RULES)).toMatchObject({ problem: 'repeated_speaker', index: 1 });
    expect(sceneProblem(GOOD, { ...RULES, opener: 'r2' })).toMatchObject({ problem: 'wrong_opener', index: 0 });
    expect(sceneProblem(GOOD, { ...RULES, opener: 'r1' })).toBeUndefined();
  });

  it('refuses a line with a link, a claim to be a person, an at-sign or words of a self, and an empty or long one', () => {
    const bad = (text: string) => sceneProblem([GOOD[0]!, line('r2', text)], RULES);
    expect(bad('See https://example.com for more?')).toMatchObject({ problem: 'bad_text', index: 1 });
    expect(bad("I'm a teacher and I think so, don't you?")).toMatchObject({ problem: 'bad_text' });
    expect(bad('Over to you, @mira, what do you think?')).toMatchObject({ problem: 'bad_text' });
    expect(bad('I remember when this was news. What do you think?')).toMatchObject({ problem: 'bad_text' });
    expect(bad('')).toMatchObject({ problem: 'bad_text' });
    expect(bad(`${'Long '.repeat(80)}?`)).toMatchObject({ problem: 'bad_text' });
  });

  it('refuses a citation of a passage that was not offered, and a scene that does not end by asking', () => {
    expect(sceneProblem([GOOD[0]!, line('r2', ASK, ['e7'])], RULES)).toMatchObject({
      problem: 'unknown_citation',
      index: 1,
    });
    expect(sceneProblem([GOOD[0]!, line('r2', 'It is so.')], RULES)).toMatchObject({
      problem: 'no_closing_question',
      index: 1,
    });
  });

  it('finds the lines that state something with no passage under it: only a question may stand alone', () => {
    const lines = [
      line('r3', 'The first telescopes were built in a Dutch spectacle shop.', []),
      line('r1', 'Which of the two came first?', []),
      line('r3', 'It was Galileo who made it famous.', ['e1']),
      line('r1', ASK, []),
    ];
    expect(uncitedLines(lines)).toEqual([0]);
  });
});

describe('what is left of a scene when lines are cut', () => {
  it('keeps what stays valid, and ends the scene when it would not be one', () => {
    expect(sceneRepair(GOOD, [1], RULES)).toEqual({ ok: false, problem: 'repeated_speaker' });
    expect(sceneRepair(GOOD, [0, 1], RULES)).toEqual({ ok: true, lines: GOOD.slice(2) });
    expect(sceneRepair(GOOD, [3], RULES)).toEqual({ ok: false, problem: 'no_closing_question' });
    expect(sceneRepair(GOOD, [], RULES)).toEqual({ ok: true, lines: GOOD });
  });
});

describe('the closing line asks exactly one person in', () => {
  it('puts the name first, once, and says where the mention sits', () => {
    const closing = closingLine('mira.k', ASK);
    expect(closing.text).toBe(`@mira.k ${ASK}`);
    expect(closing.mention).toEqual({ start: 0, length: '@mira.k'.length });
    expect(closing.text.match(/@/gu)).toHaveLength(1);
  });
});

describe('the greeting', () => {
  it('is one question after a welcome of at most three sentences', () => {
    expect(greetingProblem('Welcome. Stars are made of hydrogen and helium. What drew you to them?')).toBeUndefined();
    expect(greetingProblem('What drew you to the stars?')).toBeUndefined();
  });

  it('refuses a greeting with no question, two questions, a link, a name, or a long speech', () => {
    expect(greetingProblem('Welcome to the room.')).toMatchObject({ problem: 'no_question' });
    expect(greetingProblem('What is a star? What is a planet?')).toMatchObject({ problem: 'too_many_questions' });
    expect(greetingProblem('Welcome, read https://example.com. What do you think?')).toMatchObject({
      problem: 'bad_text',
    });
    expect(greetingProblem('Welcome @mira. What drew you here?')).toMatchObject({ problem: 'bad_text' });
    expect(greetingProblem('One. Two. Three. What drew you here?')).toMatchObject({ problem: 'too_long' });
    expect(greetingProblem('Welcome. What drew you here? Tell me more.')).toMatchObject({
      problem: 'question_not_last',
    });
  });
});

const welcome = (overrides: Partial<GreetingFacts> = {}): GreetingFacts => ({
  now,
  room: { open: true, welcomes: true, residents: CAST, listeners: 1 },
  presentPeople: 1,
  scopeSpent: false,
  roomEmpty: true,
  decidedBefore: false,
  counts: facts().counts,
  ...overrides,
});

describe('when an engine room is welcomed', () => {
  it('welcomes the first person who has the room open, with the explainer, before anyone has spoken', () => {
    expect(routeGreeting(welcome())).toMatchObject({ kind: 'start', speaker: 'r1' });
  });

  it('draws nothing from the allowance: a room that has just opened has earned nothing', () => {
    const nothing = { ...facts().counts, humanMessagesToday: 0, presentPersonMsToday: 0, spentToday: 0 };
    expect(routeGreeting(welcome({ counts: nothing })).kind).toBe('start');
  });

  it('never welcomes an empty room: nobody here means no greeting, decided before any call', () => {
    expect(routeGreeting(welcome({ presentPeople: 0 }))).toEqual({ kind: 'drop', reason: 'nobody_here' });
  });

  it('welcomes once, only in a room that welcomes, with an explainer, a listener and nothing said yet', () => {
    expect(routeGreeting(welcome({ decidedBefore: true }))).toEqual({ kind: 'drop', reason: 'decided' });
    expect(routeGreeting(welcome({ roomEmpty: false }))).toEqual({ kind: 'drop', reason: 'not_empty' });
    expect(routeGreeting(welcome({ room: { open: true, welcomes: false, residents: CAST, listeners: 1 } }))).toEqual({
      kind: 'drop',
      reason: 'not_welcoming',
    });
    expect(routeGreeting(welcome({ room: { open: false, welcomes: true, residents: CAST, listeners: 1 } }))).toEqual({
      kind: 'drop',
      reason: 'room_closed',
    });
    expect(
      routeGreeting(welcome({ room: { open: true, welcomes: true, residents: [CAST[1]], listeners: 1 } })),
    ).toEqual({ kind: 'drop', reason: 'no_explainer' });
    expect(routeGreeting(welcome({ room: { open: true, welcomes: true, residents: CAST, listeners: 0 } }))).toEqual({
      kind: 'drop',
      reason: 'nobody_listening',
    });
    expect(routeGreeting(welcome({ scopeSpent: true }))).toEqual({ kind: 'drop', reason: 'scope_spent' });
  });

  it('keeps the hourly ceiling over the welcome, and waits for someone who is typing', () => {
    expect(routeGreeting(welcome({ counts: { ...facts().counts, roomLastHour: 8 } }))).toMatchObject({
      kind: 'refuse',
      cap: 'room_hour',
    });
    const until = new Date(now.getTime() + 5_000);
    expect(routeGreeting(welcome({ typingUntil: until }))).toEqual({ kind: 'wait', until, reason: 'typing' });
  });
});
