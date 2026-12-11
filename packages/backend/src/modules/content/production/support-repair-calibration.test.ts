import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { wordsOf } from '../domain/ask-support.js';
import {
  CONTESTED,
  MUST_BE_FLAGGED,
  MUST_STAY_UNFLAGGED,
  RELEASED,
  type FairSentence,
} from './support-repair-calibration.fixture.js';
import { drawnNamesOf, isSignpost, noClaimKindOf, overFlagged } from './support-repair.js';

/**
 * The calibration of the writer stage's support check (#895, D-487). Two things are tested here and a third is measured.
 *
 * Tested, with no model: the rules code applies (`noClaimKindOf`) set aside every `layer: 'code'` sentence of the two released Scrolls and none of the
 * reader's flagged sentences, so code never hides a fault and never asks about a heading.
 *
 * Measured, by the person who runs the replay (`content support-check-replay --assets <ids>`) on dev after a deploy: the replay's output is read by
 * `scoreReplay` below. Set `KS_CALIBRATION_REPLAY=<path of the replay's output>` and run this file to score it; unset, that test is skipped.
 */

const drawnOf = (fair: FairSentence): ReadonlySet<string> => {
  const released = Object.values(RELEASED).find((entry) => entry.asset === fair.asset);
  return drawnNamesOf(released?.pictures ?? []);
};

describe('the labelled sentences of the two released Scrolls', () => {
  it('are of the two revisions the reader released, each with its sentences marked by the first check', () => {
    expect(new Set(MUST_STAY_UNFLAGGED.map((fair) => fair.asset))).toEqual(
      new Set(Object.values(RELEASED).map((entry) => entry.asset)),
    );
    expect(RELEASED.precisionRecall.firstCheck).toEqual({ sentences: 128, unsupported: 31, unclear: 21 });
    expect(RELEASED.reinforcementLoop.firstCheck).toEqual({ sentences: 115, unsupported: 36, unclear: 7 });
    expect(MUST_STAY_UNFLAGGED.length).toBeGreaterThanOrEqual(50);
    // No sentence is listed twice for the same place.
    const places = MUST_STAY_UNFLAGGED.map((fair) => `${fair.asset}|${fair.part}|${fair.field}|${fair.text}`);
    expect(new Set(places).size).toBe(places.length);
  });

  it('are set aside by code when the fixture says so, for the reason it says', () => {
    const byCode = MUST_STAY_UNFLAGGED.filter((fair) => fair.layer === 'code');
    expect(byCode.length).toBeGreaterThanOrEqual(25);
    for (const fair of byCode) {
      const kind = noClaimKindOf(
        { text: fair.text, field: fair.field, ...(fair.label === true ? { label: true } : {}) },
        drawnOf(fair),
      );
      expect([fair.text, kind === undefined ? 'asked' : 'set aside']).toEqual([fair.text, 'set aside']);
      const expected = {
        title: 'label',
        heading: 'label',
        aside_title: 'label',
        picture_name: 'picture_name',
      } as const;
      if (fair.why in expected) expect(kind).toBe(expected[fair.why as keyof typeof expected]);
      else expect(kind).toBe('signpost');
    }
  });

  it('are asked, not set aside, when the fixture says the model is to judge them: a restatement or a gloss is a statement that is supported, not a non-claim', () => {
    for (const fair of MUST_STAY_UNFLAGGED.filter((entry) => entry.layer === 'model'))
      expect([fair.text, noClaimKindOf({ text: fair.text, field: fair.field }, drawnOf(fair))]).toEqual([
        fair.text,
        undefined,
      ]);
  });

  it('sets aside 17 sentences of precision-recall and 8 of reinforcement-loop that the first check marked', () => {
    const byCode = (asset: string) =>
      MUST_STAY_UNFLAGGED.filter((fair) => fair.asset === asset && fair.layer === 'code').length;
    expect(byCode(RELEASED.precisionRecall.asset)).toBe(17);
    expect(byCode(RELEASED.reinforcementLoop.asset)).toBe(8);
  });
});

describe('the sentences the reader flagged', () => {
  it('are quoted from the reader’s files, each with what it adds, and never a duplicate', () => {
    expect(MUST_BE_FLAGGED.length).toBeGreaterThanOrEqual(55);
    expect(new Set(MUST_BE_FLAGGED.map((fault) => `${fault.asset}|${fault.revision}|${fault.text}`)).size).toBe(
      MUST_BE_FLAGGED.length,
    );
    // Every kind of addition the brief names has examples.
    for (const adds of [
      'new_fact',
      'degree',
      'frequency',
      'definition',
      'cause_or_mechanism',
      'advice',
      'general_knowledge',
    ])
      expect(MUST_BE_FLAGGED.some((fault) => fault.adds === adds)).toBe(true);
    for (const fault of MUST_BE_FLAGGED) expect(fault.source).toMatch(/reasons[4567]|JUDGE-(3|5A|5B|5C)/u);
  });

  it('are never set aside by code, in a paragraph or as the words of a picture: only the checker may let one pass', () => {
    for (const fault of MUST_BE_FLAGGED) {
      for (const field of ['paragraph', 'simple', 'point', 'aside-text', 'caption'] as const)
        expect([fault.text, field, noClaimKindOf({ text: fault.text, field })]).toEqual([fault.text, field, undefined]);
      expect([fault.text, isSignpost(fault.text)]).toEqual([fault.text, false]);
    }
  });

  it('do not overlap the released Scrolls’ fair sentences or the contested ones', () => {
    const fair = new Set(MUST_STAY_UNFLAGGED.map((entry) => wordsOf(entry.text).join(' ')));
    for (const fault of MUST_BE_FLAGGED) {
      const key = wordsOf(fault.text).join(' ');
      expect([...fair].some((text) => text.includes(key) || key.includes(text))).toBe(false);
    }
    for (const contested of CONTESTED)
      expect(MUST_STAY_UNFLAGGED.some((entry) => entry.text === contested.text)).toBe(false);
  });
});

/** One line of the replay's output that names a revision (`{"command":"content support-check-replay","result":"revision",…}`). */
interface ReplayRevision {
  readonly assetId: string;
  readonly revision: number;
  readonly review: string | null;
  readonly sentences: number;
  readonly unsupported: number;
  readonly take?: string;
  readonly marked: readonly { readonly outcome: string; readonly text: string }[];
}

const normal = (text: string): string => wordsOf(text).join(' ');

/** What a replay says about the labelled sentences: which fair ones it called unsupported, which of the reader's faults it caught, and which released Scrolls it would have repaired. */
export function scoreReplay(lines: readonly ReplayRevision[]) {
  const flaggedBy = (line: ReplayRevision) =>
    line.marked.filter((mark) => mark.outcome === 'unsupported').map((mark) => normal(mark.text));
  const fairCalledUnsupported = MUST_STAY_UNFLAGGED.flatMap((fair) =>
    lines
      .filter((line) => line.assetId === fair.asset && line.revision === fair.revision)
      .filter((line) => flaggedBy(line).includes(normal(fair.text)))
      .map(() => fair),
  );
  const checked = MUST_BE_FLAGGED.filter((fault) =>
    lines.some((line) => line.assetId === fault.asset && line.revision === fault.revision),
  );
  const caught = checked.filter((fault) =>
    lines.some(
      (line) =>
        line.assetId === fault.asset &&
        line.revision === fault.revision &&
        flaggedBy(line).some((text) => text.includes(normal(fault.text))),
    ),
  );
  const released = lines.filter((line) =>
    Object.values(RELEASED).some((entry) => entry.asset === line.assetId && entry.revision === line.revision),
  );
  return {
    fairCalledUnsupported,
    faultsInReplay: checked.length,
    caught,
    missed: checked.filter((fault) => !caught.includes(fault)),
    released: released.map((line) => ({
      asset: line.assetId,
      unsupported: line.unsupported,
      sentences: line.sentences,
      overFlagged: overFlagged(line.unsupported, line.sentences),
    })),
  };
}

describe('scoring a replay against the labelled sentences', () => {
  const line = (overrides: Partial<ReplayRevision>): ReplayRevision => ({
    assetId: RELEASED.precisionRecall.asset,
    revision: 1,
    review: 'released',
    sentences: 100,
    unsupported: 0,
    marked: [],
    ...overrides,
  });

  it('counts a fair sentence the check called unsupported, a fault it caught and a fault it missed', () => {
    const fault = MUST_BE_FLAGGED.find((entry) => entry.text === 'People often call it the service')!;
    const other = MUST_BE_FLAGGED.find((entry) => entry.asset === fault.asset)!;
    expect(other).toBe(fault);
    const score = scoreReplay([
      line({
        unsupported: 2,
        marked: [
          { outcome: 'unsupported', text: 'It tells you how much you can trust a pick.' },
          { outcome: 'unclear', text: 'Precision looks at the picks.' },
        ],
      }),
      line({
        assetId: fault.asset,
        revision: fault.revision,
        review: 'rejected',
        unsupported: 1,
        marked: [{ outcome: 'unsupported', text: "People often call it the service's algorithm." }],
      }),
    ]);
    // Only an `unsupported` mark counts against a fair sentence: `unclear` never goes back to the writer.
    expect(score.fairCalledUnsupported.map((fair) => fair.text)).toEqual([
      'It tells you how much you can trust a pick.',
    ]);
    expect(score.caught.map((entry) => entry.text)).toEqual(['People often call it the service']);
    expect(score.faultsInReplay).toBe(1);
    expect(score.missed).toEqual([]);
    expect(score.released).toEqual([
      { asset: RELEASED.precisionRecall.asset, unsupported: 2, sentences: 100, overFlagged: false },
    ]);
  });
});

const replayPath = process.env['KS_CALIBRATION_REPLAY'];

describe.skipIf(replayPath === undefined || replayPath === '')(
  'a replay on dev, scored (KS_CALIBRATION_REPLAY)',
  () => {
    it('calls none of the released Scrolls’ fair sentences unsupported more than a repair may be asked about, and prints what it caught and missed', () => {
      const lines: ReplayRevision[] = [];
      for (const raw of readFileSync(replayPath ?? '', 'utf8').split('\n')) {
        if (!raw.startsWith('{"command":"content support-check-replay"')) continue;
        const parsed = JSON.parse(raw) as { result?: string } & ReplayRevision;
        if (parsed.result === 'revision') lines.push(parsed);
      }
      const score = scoreReplay(lines);
      // The measure a person reads: stderr is the test's own output.
      process.stderr.write(
        `${JSON.stringify(
          {
            fairCalledUnsupported: score.fairCalledUnsupported.map((fair) => `${fair.part}: ${fair.text}`),
            faultsInReplay: score.faultsInReplay,
            caught: score.caught.length,
            missed: score.missed.map((fault) => `${fault.asset.slice(0, 8)} r${String(fault.revision)}: ${fault.text}`),
            released: score.released,
          },
          null,
          2,
        )}\n`,
      );
      // The acceptance of D-487: a released Scroll is not over the share a repair may be asked about, and no sentence code sets aside is ever asked about.
      for (const released of score.released) expect(released.overFlagged).toBe(false);
      for (const fair of score.fairCalledUnsupported) expect(fair.layer).toBe('model');
    });
  },
);
