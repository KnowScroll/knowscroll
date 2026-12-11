import { describe, expect, it } from 'vitest';
import type { WrittenScrollV3 } from '@knowscroll/scroll-model/producer';
import type {
  ContextItem,
  ProductionAuthority,
  ProductionProposeInput,
  ProductionReasoningHarness,
  ProposeOutcome,
  WithProductionScope,
} from '../../../reasoning/public.js';
import { codeRecipeOf } from '../application/recipe-book.js';
import type { BookRecipe } from '../domain/library/generated.js';
import { evidencePassages } from './evidence.js';
import { fixtureResearchPageV2 } from './orrin.fixture.js';
import { spikePlanV3 } from './spike-v3/plans.js';
import type { ProductionRow } from './store.js';
import { librarySubject } from './subject.js';
import { bestQuote, cleanDraft, MENDED, UNCITED, UNCITED_TOO, withSentence } from './support-repair.fixture.js';
import {
  SUPPORT_CHECKER_ROLE_IDS,
  SUPPORT_REPAIR_CHECK_VERSION,
  SUPPORT_REPAIR_WRITER_VERSION,
} from './support-repair.js';
import { supportCheckRunId, supportRepairRunId } from './support-repair-step.js';
import {
  REQUEST_BOUND_V3_SUPPORT_REPAIR,
  SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION,
  SCROLL_PRODUCTION_V3_VERSION,
} from './topics.js';
import type { ClosingRun, ProduceScrollResult, RoleReceipt } from './types.js';
import { makeWriterStage, type JobOperations } from './writer-stage.js';

/**
 * The writer stage's support repair (#895, D-484) through the real stage with fake model ports: labelled CI fixtures, never a provider. The writer
 * answers with a recorded draft; the checker answers as a careful reader would (every sentence supported by the stretch of its passages that shares
 * most words with it, a short label as stating no fact) except for the sentences a test marks, which it finds unsupported. Every verdict goes through
 * the role's real reply schema, so the rules code applies to a quote hold here as they hold in production.
 */

const authority: ProductionAuthority = { scopeId: 'scroll-supply', generation: 1 };
const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const JOB = uuid(1);
const WRITER_RUN = uuid(2);
const subject = {
  ...librarySubject(codeRecipeOf('seasons') as BookRecipe),
  scrollV3: spikePlanV3('seasons'),
};
const row = {
  id: JOB,
  topic: 'seasons',
  target_revision: 1,
  writer_run_id: WRITER_RUN,
  research: [fixtureResearchPageV2],
} as unknown as ProductionRow;
const passageTexts = evidencePassages([fixtureResearchPageV2]).map((passage) => passage.text);

interface Call {
  readonly harness: string;
  readonly purpose: string;
  readonly runId: string;
  readonly roleId: string;
  readonly roleVersion: string;
  readonly policyVersion: string;
  readonly allowRepair: boolean | undefined;
  readonly role: ProductionProposeInput<unknown>['role'];
  readonly items: readonly ContextItem[];
  /** The sentence numbers a check request listed. */
  readonly listed: readonly number[];
}

interface World {
  /** The first draft the writer answers with. */
  readonly first?: WrittenScrollV3;
  /** What the support repair's run answers with: a draft, or a refusal that stays. */
  readonly repaired?: WrittenScrollV3 | 'invalid';
  /** The checker finds a sentence unsupported when this says so; `n` is its number in the draft the request listed. */
  readonly unsupported?: (text: string, n: number, call: number) => boolean;
  /** The checker quotes words that are in no passage for these sentences: the verdict code sets aside (`unclear`). */
  readonly unquotable?: (text: string, call: number) => boolean;
  /** The paid attempts the ledger holds for the support repair's run (the writer's own run has one). */
  readonly repairAttempts?: number;
  /** What a check request answers instead of verdicts. */
  readonly checkerFails?: ProposeOutcome<unknown> | ((call: number) => ProposeOutcome<unknown> | undefined);
}

/** A stage over fake ports, and everything the job was told to do with its result. */
function stageOver(
  world: World,
  options: {
    readonly sonnetChecker?: boolean;
    readonly sonnetWriter?: boolean;
    readonly supportRepair?: 'on' | 'off';
  } = {},
) {
  const calls: Call[] = [];
  const published: {
    readonly receipts: readonly RoleReceipt[];
    readonly authored: unknown;
    readonly writerRunId: string;
    readonly alsoClose: readonly ClosingRun[];
  }[] = [];
  const ended: {
    readonly state: string;
    readonly codes: readonly string[];
    readonly receipts: readonly RoleReceipt[];
    readonly closing: readonly ClosingRun[];
  }[] = [];
  const attemptsOfRun = new Map<string, number>();
  let checks = 0;

  const proposed = (output: unknown, repaired = false): ProposeOutcome<unknown> =>
    ({
      kind: 'proposed',
      output,
      attemptId: uuid(900),
      usage: { inputTokens: 1, outputTokens: 1, reasoningTokens: null, cachedTokens: null },
      repaired,
      reconciled: false,
    }) as unknown as ProposeOutcome<unknown>;

  /** The verdicts a careful reader gives for the sentences a request lists, through the role's real reply schema. */
  function verdictsFor(input: ProductionProposeInput<unknown>, call: number): ProposeOutcome<unknown> {
    const passagesItem = input.context.items.find((item) => item.ref === 'support:passages')!;
    const passages = new Map(
      passagesItem.text.split('\n').map((line) => [/^\[(e\d+)\]/u.exec(line)![1]!, line.replace(/^\[e\d+\]\s*/u, '')]),
    );
    const listed = input.context.items
      .find((item) => item.ref === 'support:sentences')!
      .text.split('\n')
      .map((line) => JSON.parse(line) as { n: number; cites: string[]; text: string; label?: boolean });
    const verdicts = listed.map((sentence) => {
      if (world.unsupported?.(sentence.text, sentence.n, call) === true)
        return {
          n: sentence.n,
          verdict: 'unsupported' as const,
          kind: 'not_stated' as const,
          problem: 'No cited passage states this.',
        };
      if (sentence.label === true && sentence.text.split(/\s+/u).length <= 4)
        return { n: sentence.n, verdict: 'no_claim' as const };
      const cited = sentence.cites.flatMap((handle) => passages.get(handle) ?? []);
      const quote =
        world.unquotable?.(sentence.text, call) === true
          ? 'words that no passage of this fixture holds'
          : bestQuote(sentence.text, cited);
      return quote === undefined
        ? { n: sentence.n, verdict: 'no_claim' as const }
        : { n: sentence.n, verdict: 'supported' as const, quote };
    });
    return proposed(input.role.outputSchema.parse({ sentences: verdicts }));
  }

  const harnessNamed = (name: string) =>
    ({
      proposeProduction(input: ProductionProposeInput<unknown>) {
        const listed =
          input.run.purpose === 'support-repair-check'
            ? input.context.items
                .find((item) => item.ref === 'support:sentences')!
                .text.split('\n')
                .map((line) => (JSON.parse(line) as { n: number }).n)
            : [];
        calls.push({
          harness: name,
          purpose: input.run.purpose,
          runId: input.run.id,
          roleId: input.role.id,
          roleVersion: input.role.version,
          policyVersion: input.run.policyVersion,
          allowRepair: input.limits?.allowRepair,
          role: input.role,
          items: input.context.items,
          listed,
        });
        switch (input.run.purpose) {
          case 'scroll-writer':
            attemptsOfRun.set(input.run.id, 1);
            return Promise.resolve(proposed(world.first ?? cleanDraft()));
          case 'scroll-writer-support-repair':
            attemptsOfRun.set(input.run.id, world.repairAttempts ?? 1);
            return Promise.resolve(
              world.repaired === 'invalid'
                ? ({ kind: 'invalid_output', attemptId: uuid(901), issues: [] } as unknown as ProposeOutcome<unknown>)
                : proposed(world.repaired ?? cleanDraft()),
            );
          default: {
            attemptsOfRun.set(input.run.id, 1);
            checks += 1;
            const failure = typeof world.checkerFails === 'function' ? world.checkerFails(checks) : world.checkerFails;
            return Promise.resolve(failure ?? verdictsFor(input, checks));
          }
        }
      },
      readProductionRunAccounting: (_scope: unknown, runId: string) =>
        Promise.resolve({
          kind: 'accounted' as const,
          attempts: Array.from({ length: attemptsOfRun.get(runId) ?? 1 }, (_, index) => ({
            attemptId: uuid(500 + index),
            step: ['primary', 'repair', 'repair2'][index],
            state: 'succeeded',
            usage: { inputTokens: 10, outputTokens: 5 },
          })),
        }),
      closeProductionRun: () => Promise.resolve('closed' as const),
    }) as unknown as ProductionReasoningHarness;

  const minimax = harnessNamed('minimax');
  const sonnet = harnessNamed('sonnet');
  const withScope = ((_authority, work) =>
    work({} as never).then((value) => ({ kind: 'entered' as const, value }))) as WithProductionScope;
  const result = (outcome: ProduceScrollResult['outcome'], codes?: readonly string[]): ProduceScrollResult => ({
    outcome,
    requestBound: 16,
    ...(codes === undefined ? {} : { codes }),
  });
  const ops: JobOperations = {
    replayCurrent: () => Promise.resolve(result('in_progress')),
    end: (_row, state, codes, receipts, closing) => {
      ended.push({ state, codes, receipts, closing });
      return Promise.resolve(result(state, codes));
    },
    publish: (_subject, _row, receipts, authored, _compiled, writerRunId, alsoClose) => {
      published.push({ receipts, authored, writerRunId, alsoClose });
      return Promise.resolve(result('published'));
    },
  };
  const stage = makeWriterStage(
    {
      authority,
      withScope,
      harness: minimax,
      model: 'MiniMax-M3.1-Flash',
      ...(options.supportRepair === undefined ? {} : { supportRepair: options.supportRepair }),
      ...(options.sonnetWriter === true ? { anthropic: { harness: sonnet, model: 'claude-sonnet-5-5' } } : {}),
      ...(options.sonnetChecker === true
        ? {
            supportChecker: {
              name: 'anthropic' as const,
              harness: sonnet,
              roleId: SUPPORT_CHECKER_ROLE_IDS.anthropic,
              budget: { requestsPerDay: 120, tokensPerDay: 1_200_000 },
            },
          }
        : {}),
    },
    ops,
  );
  const run = (arm: 'minimax' | 'anthropic' = 'minimax') =>
    stage(subject, row, [fixtureResearchPageV2], new AbortController().signal, arm);
  return { run, calls, published, ended };
}

/** The numbers, in the fixture draft, of the sentences code sets aside as stating no fact: labels and the names of pictures. */
const SET_ASIDE: readonly number[] = [1, 3, 9, 21, 26, 32, 40, 47];

const purposes = (calls: readonly Call[]): string[] => calls.map((call) => call.purpose);
const checkCalls = (calls: readonly Call[]): Call[] => calls.filter((call) => call.purpose === 'support-repair-check');
const textOf = (call: Call, ref: string): string => call.items.find((item) => item.ref === ref)?.text ?? '';
const supportReceipts = (receipts: readonly RoleReceipt[]): RoleReceipt[] =>
  receipts.filter((receipt) => receipt.role === 'support_check');

describe('a draft whose every sentence a cited passage states (D-484)', () => {
  it('is checked in batches of 25 sentences, in order, and held as it is: one writer request and no repair', async () => {
    const world = stageOver({});
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    expect(purposes(world.calls)).toEqual([
      'scroll-writer',
      'support-repair-check',
      'support-repair-check',
      'support-repair-check',
    ]);
    const checks = checkCalls(world.calls);
    expect(checks.map((call) => call.listed.length)).toEqual([25, 25, 3]);
    // The draft has 61 sentences; the title, three headings, an aside's title and three picture names (8) state no fact and are not asked about (D-487).
    expect(checks.flatMap((call) => call.listed)).toEqual(
      Array.from({ length: 61 }, (_, index) => index + 1).filter((n) => !SET_ASIDE.includes(n)),
    );
    // The runs are the job's own, one for each batch, and the checker's own role and version are what the ledger names.
    expect(checks.map((call) => call.runId)).toEqual([0, 1, 2].map((batch) => supportCheckRunId(JOB, 1, batch)));
    for (const call of checks) {
      expect(call).toMatchObject({
        harness: 'minimax',
        roleId: SUPPORT_CHECKER_ROLE_IDS.minimax,
        roleVersion: SUPPORT_REPAIR_CHECK_VERSION,
        policyVersion: SUPPORT_REPAIR_CHECK_VERSION,
        allowRepair: true,
      });
    }
    expect(SUPPORT_CHECKER_ROLE_IDS.minimax).toBe('content.library-support-check');
    const [held] = world.published;
    expect(held?.writerRunId).toBe(WRITER_RUN);
    expect(held?.alsoClose).toEqual(
      [0, 1, 2].map((batch) => ({ runId: supportCheckRunId(JOB, 1, batch), state: 'completed' })),
    );
    expect(held?.receipts.map((receipt) => receipt.role)).toEqual(['writer', 'answer_check', 'support_check']);
    expect(supportReceipts(held?.receipts ?? [])).toMatchObject([
      {
        kind: 'checked',
        draft: 1,
        checker: 'minimax',
        sentences: 53,
        skipped: 8,
        checkable: 53,
        batches: 3,
        unsupported: [],
        unclear: 0,
      },
    ]);
    expect(supportReceipts(held?.receipts ?? [])[0]).not.toHaveProperty('flagged');
  });
});

/** The paragraphs of the fixture draft, by their place in its reply. */
const PARAGRAPHS = [2, 3, 5, 6, 7, 9, 10, 12, 13, 14] as const;
/** The clean draft with `count` sentences no passage states, one to a paragraph. */
function withInvented(count: number): WrittenScrollV3 {
  let draft = cleanDraft();
  for (let i = 0; i < count; i += 1)
    draft = withSentence(draft, PARAGRAPHS[i]!, `Invented added sentence ${'abcdefghij'[i]!} of a CI fixture.`);
  return draft;
}

describe('a draft with a sentence no cited passage states (D-484)', () => {
  const flaggedFirst = withSentence(cleanDraft(), 5, UNCITED);
  const markUncited = (text: string) => text === UNCITED;

  it('goes back to the writer once with the sentence, its place and the passages it cites; the repaired draft is checked again, only where it changed, and held', async () => {
    const mended = withSentence(cleanDraft(), 5, MENDED);
    const world = stageOver({ first: flaggedFirst, unsupported: markUncited, repaired: mended });
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    expect(purposes(world.calls)).toEqual([
      'scroll-writer',
      'support-repair-check',
      'support-repair-check',
      'support-repair-check',
      'scroll-writer-support-repair',
      'support-repair-check',
    ]);
    const repair = world.calls.find((call) => call.purpose === 'scroll-writer-support-repair')!;
    // The repair is the writer's own request: its role, its cap and the job's version, with the repair's version and request added.
    expect(repair).toMatchObject({
      harness: 'minimax',
      runId: supportRepairRunId(JOB),
      roleId: 'content.scroll-writer',
      roleVersion: SUPPORT_REPAIR_WRITER_VERSION,
      policyVersion: SCROLL_PRODUCTION_V3_VERSION,
      allowRepair: true,
    });
    expect(repair.role.instructions).toContain('SUPPORT REPAIR.');
    expect(repair.role.instructions).toContain('never mend a sentence by adding a citation'.replace('never', 'Never'));
    // One repair of a refused reply, and no second repair for copies: the run is bound by two requests.
    expect(repair.role).not.toHaveProperty('secondRepairOnlyFor');
    // The writer's own context is repeated and the repair's items follow it.
    expect(repair.items.map((item) => item.ref)).toEqual([
      'brief:seasons',
      `evidence:${JOB}`,
      'support:problems',
      'support:passages',
      'support:previous-draft',
    ]);
    const problems = textOf(repair, 'support:problems');
    expect(problems).toContain(`"${UNCITED}"`);
    expect(problems).toContain('items[5]');
    expect(problems).toContain('paragraph 4');
    expect(problems).toContain('It cites e1');
    expect(problems).toContain('No passage you cite states this.');
    // The passages it cites are quoted in full, under the writer's own handle.
    expect(textOf(repair, 'support:passages')).toBe(`[e1] ${passageTexts[0]!}`);
    expect(JSON.parse(textOf(repair, 'support:previous-draft'))).toEqual(JSON.parse(JSON.stringify(flaggedFirst)));

    // The second check reads only what the repair changed: the one sentence it wrote; the fifty-three others stand as the first check left them.
    const second = checkCalls(world.calls).at(-1)!;
    expect(second.runId).toBe(supportCheckRunId(JOB, 2, 0));
    expect(JSON.parse(textOf(second, 'support:sentences'))).toMatchObject({ text: MENDED, cites: ['e1'] });
    expect(second.listed).toHaveLength(1);
    const [held] = world.published;
    // The repaired draft's run is the Scroll's writer, the first draft's is superseded and closed with the first checks.
    expect(held?.writerRunId).toBe(supportRepairRunId(JOB));
    expect(held?.receipts.map((receipt) => `${receipt.role}:${receipt.kind}`)).toEqual([
      'writer:proposed',
      'answer_check:checked',
      'checks:draft_unsupported',
      'support_check:checked',
      'support_check:checked',
    ]);
    expect(held?.receipts.filter((receipt) => receipt.role === 'writer')).toHaveLength(1);
    expect(held?.receipts[2]).toMatchObject({ runId: WRITER_RUN });
    const [first, again] = supportReceipts(held?.receipts ?? []);
    expect(first).toMatchObject({
      draft: 1,
      sentences: 54,
      skipped: 8,
      unsupported: [{ number: expect.any(Number) as number, kind: 'not_stated' }],
      flagged: [{ outcome: 'unsupported', text: UNCITED }],
    });
    expect(again).toMatchObject({ draft: 2, sentences: 1, unsupported: [], unclear: 0 });
    expect(held?.alsoClose.filter((run) => run.state === 'failed')).toEqual([{ runId: WRITER_RUN, state: 'failed' }]);
    expect(held?.alsoClose.filter((run) => run.state === 'completed')).toHaveLength(4);
  });

  it('needs no second check when the repair only cuts the sentence: nothing it kept is new', async () => {
    const world = stageOver({ first: flaggedFirst, unsupported: markUncited, repaired: cleanDraft() });
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    expect(purposes(world.calls).at(-1)).toBe('scroll-writer-support-repair');
    const [, again] = supportReceipts(world.published[0]?.receipts ?? []);
    expect(again).toMatchObject({ draft: 2, sentences: 0, batches: 0, unsupported: [], unclear: 0 });
  });

  it('is rejected, with the sentence in the receipt, when the repair leaves it', async () => {
    const world = stageOver({ first: flaggedFirst, unsupported: markUncited, repaired: flaggedFirst });
    expect(await world.run()).toMatchObject({ outcome: 'rejected', codes: ['support_unsupported'] });
    expect(world.published).toHaveLength(0);
    const [ended] = world.ended;
    expect(ended?.state).toBe('rejected');
    expect(ended?.codes).toEqual(['support_unsupported']);
    // Both writer runs and every check run are closed with the take.
    expect(ended?.closing.filter((run) => run.state === 'failed').map((run) => run.runId)).toEqual([
      WRITER_RUN,
      supportRepairRunId(JOB),
    ]);
    // The repaired draft's writer receipt stays the writer's; the first is history; both checks name the sentence.
    expect(ended?.receipts.map((receipt) => `${receipt.role}:${receipt.kind}`)).toEqual([
      'writer:proposed',
      'checks:draft_unsupported',
      'support_check:checked',
      'support_check:checked',
    ]);
    const [, second] = supportReceipts(ended?.receipts ?? []);
    expect(second).toMatchObject({
      draft: 2,
      flagged: [{ outcome: 'unsupported', kind: 'not_stated', text: UNCITED }],
    });
  });

  it('sends two sentences back together, and rejects the take for the one that stays', async () => {
    const both = withSentence(flaggedFirst, 10, UNCITED_TOO);
    const stays = withSentence(cleanDraft(), 5, UNCITED);
    const world = stageOver({
      first: both,
      unsupported: (text) => text === UNCITED || text === UNCITED_TOO,
      repaired: stays,
    });
    expect(await world.run()).toMatchObject({ outcome: 'rejected', codes: ['support_unsupported'] });
    const repair = world.calls.find((call) => call.purpose === 'scroll-writer-support-repair')!;
    const problems = textOf(repair, 'support:problems');
    expect(problems).toContain(UNCITED);
    expect(problems).toContain(UNCITED_TOO);
    const [, second] = supportReceipts(world.ended[0]?.receipts ?? []);
    expect(second?.flagged?.map((sentence) => sentence.text)).toEqual([UNCITED]);
  });

  it('is not repaired when more than 15 % of the sentences that state a fact are unsupported: that is the checker, not the writer, and the draft is held as written with a code', async () => {
    // 31 of the 53 sentences it is asked about.
    const world = stageOver({ unsupported: (_text, n, call) => call <= 3 && n <= 37 });
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    expect(purposes(world.calls)).not.toContain('scroll-writer-support-repair');
    expect(world.ended).toHaveLength(0);
    const [held] = world.published;
    // The receipt keeps the count whole and the words of a dozen, and then says the check failed.
    const [receipt, failed] = supportReceipts(held?.receipts ?? []);
    expect(receipt?.unsupported).toHaveLength(31);
    expect(receipt?.flagged).toHaveLength(12);
    expect(failed).toMatchObject({ kind: 'unchecked', code: 'support_check_over_flagged', draft: 1 });
    expect(held?.writerRunId).toBe(WRITER_RUN);
  });

  it('repairs a draft whose unsupported sentences are within 15 %: seven of 60 go back, ten of 63 do not', async () => {
    const within = stageOver({
      first: withInvented(7),
      unsupported: (text) => text.startsWith('Invented added sentence'),
      repaired: cleanDraft(),
    });
    expect(await within.run()).toMatchObject({ outcome: 'published' });
    const repair = within.calls.find((call) => call.purpose === 'scroll-writer-support-repair')!;
    expect(
      textOf(repair, 'support:problems')
        .split('\n')
        .filter((line) => /^\d+\. /u.test(line)),
    ).toHaveLength(7);
    // Ten added to the 53 are 10 of 63 (16 %): over the share, so the draft is held as written and nothing is sent back.
    const ten = stageOver({
      first: withInvented(10),
      unsupported: (text) => text.startsWith('Invented added sentence'),
      repaired: cleanDraft(),
    });
    expect(await ten.run()).toMatchObject({ outcome: 'published' });
    expect(purposes(ten.calls)).not.toContain('scroll-writer-support-repair');
  });

  it('never sends a sentence the checker could not verify back: the repair is told of the unsupported ones alone, and the receipt counts the rest', async () => {
    // The checker quotes badly for many sentences of the first draft and finds one unsupported: the take is repaired for that one only.
    const world = stageOver({
      first: flaggedFirst,
      unsupported: (text, _n, call) => text === UNCITED && call <= 3,
      unquotable: (text, call) => call <= 3 && text !== UNCITED && text.length % 4 !== 0,
      repaired: cleanDraft(),
    });
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    const repair = world.calls.find((call) => call.purpose === 'scroll-writer-support-repair')!;
    const lines = textOf(repair, 'support:problems')
      .split('\n')
      .filter((line) => /^\d+\. /u.test(line));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(UNCITED);
    const [first] = supportReceipts(world.published[0]?.receipts ?? []);
    expect(first?.unclear).toBeGreaterThan(10);
  });

  it('holds the repaired draft as written when the second check marks more than 15 %, instead of rejecting a take for what the checker did', async () => {
    // The repair writes ten new sentences and the second check marks them all.
    const world = stageOver({
      first: flaggedFirst,
      unsupported: (text, _n, call) => (call <= 3 ? text === UNCITED : text.startsWith('Invented added sentence')),
      repaired: withInvented(10),
    });
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    expect(world.ended).toHaveLength(0);
    const second = supportReceipts(world.published[0]?.receipts ?? []).at(-1);
    expect(second).toMatchObject({ kind: 'unchecked', code: 'support_check_over_flagged', draft: 2 });
  });

  it('keeps a sentence the checker could not verify out of the take’s way after the repair, and says how many in the receipt', async () => {
    // The first draft is clean but for one sentence the checker cannot quote for; the repair leaves it: it is unclear, never unsupported.
    const world = stageOver({
      first: flaggedFirst,
      unsupported: (text, _n, call) => text === UNCITED && call <= 3,
      unquotable: (text, call) => text === UNCITED && call > 3,
      repaired: flaggedFirst,
    });
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    const [held] = world.published;
    const [, second] = supportReceipts(held?.receipts ?? []);
    expect(second).toMatchObject({
      draft: 2,
      unsupported: [],
      unclear: 1,
      flagged: [{ outcome: 'unclear', text: UNCITED }],
    });
  });
});

describe('what the repair may not spend (D-484)', () => {
  const flaggedFirst = withSentence(cleanDraft(), 5, UNCITED);
  const markUncited = (text: string) => text === UNCITED;

  it('ends the take when the repair’s reply stays refused, and never sends a second repair', async () => {
    const world = stageOver({ first: flaggedFirst, unsupported: markUncited, repaired: 'invalid' });
    expect(await world.run()).toMatchObject({ outcome: 'rejected', codes: ['support_repair_invalid_output'] });
    expect(purposes(world.calls).filter((purpose) => purpose === 'scroll-writer-support-repair')).toHaveLength(1);
    expect(world.published).toHaveLength(0);
    const [ended] = world.ended;
    expect(ended?.receipts.at(-1)).toMatchObject({ role: 'checks', kind: 'support_repair_invalid_output' });
  });

  it('holds the support repair’s run to two paid requests: a run charged three is refused (attempt_bound_exceeded)', async () => {
    expect(REQUEST_BOUND_V3_SUPPORT_REPAIR).toBe(2);
    const world = stageOver({ first: flaggedFirst, unsupported: markUncited, repairAttempts: 3 });
    expect(await world.run()).toMatchObject({ outcome: 'rejected', codes: ['attempt_bound_exceeded'] });
    expect(world.published).toHaveLength(0);
    // It is the repair's own writer receipt that is refused, behind the first draft's history.
    expect(world.ended[0]?.receipts.map((receipt) => `${receipt.role}:${receipt.kind}`)).toEqual([
      'checks:draft_unsupported',
      'support_check:checked',
      'writer:proposed',
    ]);
    // Two are allowed: the repair and the harness’s one repair of a reply the compile refuses.
    const two = stageOver({ first: flaggedFirst, unsupported: markUncited, repairAttempts: 2 });
    expect(await two.run()).toMatchObject({ outcome: 'published' });
  });
});

describe('what a repair may not touch, and the off switch (D-487)', () => {
  const flaggedFirst = withSentence(cleanDraft(), 5, UNCITED);
  const markUncited = (text: string) => text === UNCITED;

  it('keeps the title and every heading of the first draft when the writer rewords them in the repair: a label is not checked, so none is written there', async () => {
    const reworded = JSON.parse(JSON.stringify(cleanDraft())) as { title: string; items: Record<string, string>[] };
    reworded.title = 'A brand new title that nobody checked';
    for (const item of reworded.items) if (item['type'] === 'section') item['title'] = `${item['title']!} (reworded)`;
    const world = stageOver({
      first: flaggedFirst,
      unsupported: markUncited,
      repaired: reworded as unknown as WrittenScrollV3,
    });
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    const held = world.published[0]?.authored as { title: string; items: Record<string, string>[] };
    const first = flaggedFirst as unknown as { title: string; items: Record<string, string>[] };
    expect(held.title).toBe(first.title);
    expect(held.items.filter((item) => item['type'] === 'section').map((item) => item['title'])).toEqual(
      first.items.filter((item) => item['type'] === 'section').map((item) => item['title']),
    );
    // The aside's title is a label too.
    expect(held.items.filter((item) => item['type'] === 'aside').map((item) => item['title'])).toEqual(
      first.items.filter((item) => item['type'] === 'aside').map((item) => item['title']),
    );
  });

  it('ends the take when a repaired draft still has a label the first did not, because the drafts do not line up and no title can be put back', async () => {
    // The repair adds an aside, so the asides of the two replies do not line up and `restoreLabels` cannot say which title is which.
    const extra = JSON.parse(JSON.stringify(cleanDraft())) as { items: Record<string, string>[] };
    const aside = extra.items.find((item) => item['type'] === 'aside')!;
    extra.items.splice(extra.items.indexOf(aside) + 2, 0, { ...aside, title: 'An aside nobody checked' });
    const world = stageOver({
      first: flaggedFirst,
      unsupported: markUncited,
      repaired: extra as unknown as WrittenScrollV3,
    });
    expect(await world.run()).toMatchObject({ outcome: 'rejected', codes: ['support_repair_labels_changed'] });
    expect(world.published).toHaveLength(0);
    expect(world.ended[0]?.closing.map((run) => run.state)).toContain('failed');
  });

  it('asks the writer, in the repair’s request, to leave the title and the headings as they are and to change the listed sentences alone', async () => {
    const world = stageOver({ first: flaggedFirst, unsupported: markUncited, repaired: cleanDraft() });
    await world.run();
    const repair = world.calls.find((call) => call.purpose === 'scroll-writer-support-repair')!;
    expect(repair.role.instructions).toContain(
      'Keep the title, the dek, every section title and the title of every aside exactly as they were',
    );
    expect(repair.role.instructions).toContain('For each listed sentence, and for no other');
  });

  it('holds a take as it was held before D-484 when the switch is off: no check, no repair, and a receipt that says so', async () => {
    const world = stageOver({ first: flaggedFirst, unsupported: markUncited }, { supportRepair: 'off' });
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    expect(purposes(world.calls)).toEqual(['scroll-writer']);
    const [held] = world.published;
    expect(held?.writerRunId).toBe(WRITER_RUN);
    expect(held?.alsoClose).toEqual([]);
    expect(supportReceipts(held?.receipts ?? [])).toMatchObject([
      { kind: 'unchecked', code: 'support_repair_off', draft: 1 },
    ]);
  });

  it('checks when the switch is on, and when it is not set', async () => {
    for (const supportRepair of [undefined, 'on' as const]) {
      const world = stageOver({}, supportRepair === undefined ? {} : { supportRepair });
      expect(await world.run()).toMatchObject({ outcome: 'published' });
      expect(checkCalls(world.calls).length).toBeGreaterThan(0);
    }
  });
});

describe('a check that gives nothing usable, or cannot start (D-484)', () => {
  it('holds the draft unchecked, as before the support repair, and the receipt says why', async () => {
    const world = stageOver({ checkerFails: { kind: 'invalid_output', attemptId: uuid(902), issues: [] } as never });
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    // The first batch with no usable reply makes the check unusable: the later batches are not asked.
    expect(checkCalls(world.calls)).toHaveLength(1);
    const [held] = world.published;
    expect(supportReceipts(held?.receipts ?? [])).toMatchObject([
      { kind: 'unchecked', draft: 1, code: 'support_check_invalid_output', checker: 'minimax' },
    ]);
    expect(held?.alsoClose).toEqual([{ runId: supportCheckRunId(JOB, 1, 0), state: 'failed' }]);
  });

  it('keeps the run of an attempt of unknown outcome open, and holds the draft unchecked', async () => {
    const world = stageOver({ checkerFails: { kind: 'unknown', attemptId: uuid(903) } as never });
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    expect(world.published[0]?.alsoClose).toEqual([]);
    expect(supportReceipts(world.published[0]?.receipts ?? [])).toMatchObject([
      { kind: 'unchecked', code: 'support_check_outcome_unknown' },
    ]);
  });

  it('pauses the job, deciding nothing, when the checker’s daily budget is spent', async () => {
    const world = stageOver({
      checkerFails: { kind: 'budget_exhausted', dimension: 'requests', limit: 'role' } as never,
    });
    const result = await world.run();
    expect(result).toMatchObject({ outcome: 'paused' });
    expect(result.codes?.[0]).toContain('budget');
    expect(world.published).toHaveLength(0);
    expect(world.ended).toHaveLength(0);
  });

  it('pauses the job while the checker’s failure brake is full', async () => {
    const world = stageOver({ checkerFails: { kind: 'refused', reason: 'failure_brake' } as never });
    expect(await world.run()).toMatchObject({ outcome: 'paused', codes: ['failure_brake'] });
  });
});

describe('the checker a world chose, and the writer arm (D-484, D-477)', () => {
  it('sends every check through the Sonnet check role under its own cap while MiniMax still writes', async () => {
    const world = stageOver({}, { sonnetChecker: true });
    expect(await world.run()).toMatchObject({ outcome: 'published' });
    const writer = world.calls.find((call) => call.purpose === 'scroll-writer')!;
    expect(writer.harness).toBe('minimax');
    for (const call of checkCalls(world.calls))
      expect(call).toMatchObject({ harness: 'sonnet', roleId: 'content.library-support-check.anthropic' });
    expect(checkCalls(world.calls)[0]?.role).toMatchObject({
      budget: { requestsPerDay: 120, tokensPerDay: 1_200_000 },
    });
    expect(supportReceipts(world.published[0]?.receipts ?? [])[0]).toMatchObject({ checker: 'anthropic' });
  });

  it('asks the Sonnet writer for its own repair, under its role, its cap and its version of the job', async () => {
    const flagged = withSentence(cleanDraft(), 5, UNCITED);
    const world = stageOver({ first: flagged, unsupported: (text) => text === UNCITED }, { sonnetWriter: true });
    expect(await world.run('anthropic')).toMatchObject({ outcome: 'published' });
    const writer = world.calls.find((call) => call.purpose === 'scroll-writer')!;
    const repair = world.calls.find((call) => call.purpose === 'scroll-writer-support-repair')!;
    expect(writer).toMatchObject({ harness: 'sonnet', roleId: 'content.scroll-writer.anthropic' });
    expect(repair).toMatchObject({
      harness: 'sonnet',
      roleId: 'content.scroll-writer.anthropic',
      policyVersion: SCROLL_PRODUCTION_V3_ANTHROPIC_VERSION,
    });
    // MiniMax's checker reads a Sonnet draft too: the checker is the world's, not the writer's.
    for (const call of checkCalls(world.calls)) expect(call).toMatchObject({ harness: 'minimax' });
  });
});
