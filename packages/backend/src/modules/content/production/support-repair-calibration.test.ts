import { describe, expect, it } from 'vitest';
import { batchesOf } from '../domain/ask-support.js';
import type { LibrarySentence } from '../domain/library-support.js';
import { claimFreeGround, pictureOwnWords } from '../domain/support-claim-free.js';
import { librarySupportContext, underCheck } from './library-support.js';
import { CALIBRATION_SCROLLS, type FixtureScroll, type FixtureSentence } from './support-repair-calibration.fixture.js';
import { supportRepairCheckRole, type SupportRepairAnswer } from './support-repair-check.js';
import { SUPPORT_CHECKER_ROLE_IDS } from './support-repair.js';
import { SUPPORT_CHECK_BATCH_SENTENCES } from './topics.js';

/**
 * The writer stage's check against what careful readers said (support-repair-check.v2, D-484a), on four of the Scrolls they read, as labelled CI
 * fixtures: the claim-free rules must exempt exactly the sentences the readers agree claim nothing (and so never a sentence a reader faulted), the
 * prompt must carry the rest with only the passages they cite, and a checker that agrees with the readers must send back exactly their faults. The
 * checker is the test's own: no model runs here.
 */

const LABEL_FIELDS = new Set(['title', 'heading', 'aside-title']);

/** The sentences as the writer stage lists them, with the ones code finds claim nothing marked. */
function listed(scroll: FixtureScroll): readonly LibrarySentence[] {
  const own = new Map(Object.entries(scroll.pictures).map(([id, picture]) => [id, pictureOwnWords(picture)]));
  return scroll.sentences.map((sentence, index): LibrarySentence => {
    const claimFree = claimFreeGround(sentence, own.get(sentence.part));
    return {
      number: index + 1,
      part: sentence.part,
      field: sentence.field,
      text: sentence.text,
      cites: sentence.cites,
      ...(LABEL_FIELDS.has(sentence.field) ? { label: true as const } : {}),
      ...(claimFree === undefined ? {} : { claimFree }),
    };
  });
}

const labelOf = (scroll: FixtureScroll, sentence: LibrarySentence): FixtureSentence =>
  scroll.sentences[sentence.number - 1]!;

describe.each(CALIBRATION_SCROLLS.map((scroll) => [scroll.name, scroll] as const))('the Scroll %s', (_name, scroll) => {
  const sentences = listed(scroll);

  it('has code exempt exactly the sentences the readers agree claim nothing', () => {
    const exempt = sentences.filter((sentence) => sentence.claimFree !== undefined).map((sentence) => sentence.text);
    const agreed = scroll.sentences
      .filter((sentence) => sentence.label === 'claim_free')
      .map((sentence) => sentence.text);
    expect(exempt).toEqual(agreed);
  });

  it('never exempts a sentence a reader faulted, and never one the readers accepted as a statement', () => {
    for (const sentence of sentences) {
      const label = labelOf(scroll, sentence).label;
      if (label !== 'claim_free') expect(sentence.claimFree, sentence.text).toBeUndefined();
    }
  });

  it('puts to the checker the sentences that can claim something, with only the passages they cite', () => {
    const asked = sentences.filter((sentence) => sentence.claimFree === undefined);
    for (const batch of batchesOf(asked, SUPPORT_CHECK_BATCH_SENTENCES)) {
      const [passages, shown] = librarySupportContext(
        underCheck(batch),
        Object.entries(scroll.passages).map(([handle, text]) => ({ handle, text })),
      );
      const listedText = shown!.text.split('\n').map((line) => (JSON.parse(line) as { text: string }).text);
      expect(listedText).toEqual(batch.map((sentence) => sentence.text));
      const cited = new Set(batch.flatMap((sentence) => sentence.cites));
      const given = passages!.text.split('\n').map((line) => /^\[(e\d+)\]/u.exec(line)![1]!);
      expect(new Set(given)).toEqual(cited);
    }
    // No sentence the code set aside is put to the checker, and every fault is.
    const allListed = sentences
      .filter((sentence) => sentence.claimFree === undefined)
      .map((sentence) => labelOf(scroll, sentence).label);
    expect(allListed).not.toContain('claim_free');
    expect(allListed.filter((label) => label === 'fault')).toHaveLength(
      scroll.sentences.filter((sentence) => sentence.label === 'fault').length,
    );
  });

  it('is sent back, with a checker that agrees with the readers, for their faults and nothing else', () => {
    const asked = sentences.filter((sentence) => sentence.claimFree === undefined);
    const passages = Object.entries(scroll.passages).map(([handle, text]) => ({ handle, text }));
    const sentBack: string[] = [];
    let unclear = 0;
    for (const batch of batchesOf(asked, SUPPORT_CHECK_BATCH_SENTENCES)) {
      const role = supportRepairCheckRole(underCheck(batch), passages, { roleId: SUPPORT_CHECKER_ROLE_IDS.minimax });
      const reply = {
        sentences: batch.map((sentence) => {
          const fixture = labelOf(scroll, sentence);
          if (fixture.label === 'fault')
            return {
              n: sentence.number,
              verdict: 'unsupported',
              kind: 'not_stated',
              problem: 'No cited passage states this.',
            };
          // The readers accepted it (or let it pass with a note): the fake checker names the passage and words that state it.
          return fixture.support === undefined
            ? { n: sentence.number, verdict: 'no_claim' }
            : { n: sentence.number, verdict: 'supported', ...fixture.support };
        }),
      };
      const answer: SupportRepairAnswer = role.outputSchema.parse(reply);
      for (const entry of answer.sentences) {
        const sentence = batch.find((candidate) => candidate.number === entry.number)!;
        if (entry.outcome === 'unsupported') sentBack.push(sentence.text);
        if (entry.outcome === 'unclear') unclear += 1;
      }
    }
    expect(sentBack).toEqual(
      scroll.sentences.filter((sentence) => sentence.label === 'fault').map((sentence) => sentence.text),
    );
    // Nothing the readers accepted comes back unusable: the quotes are real words of passages the sentences cite.
    expect(unclear).toBe(0);
    // A Scroll the operator released is sent back for nothing.
    if (scroll.decision === 'released') expect(sentBack).toEqual([]);
  });
});

describe('the readers’ decisions', () => {
  it('are four Scrolls, one released with none of its sentences faulted and three rejected with three to six faults each', () => {
    expect(CALIBRATION_SCROLLS.map((scroll) => scroll.decision)).toEqual([
      'released',
      'rejected',
      'rejected',
      'rejected',
    ]);
    const faults = CALIBRATION_SCROLLS.map(
      (scroll) => scroll.sentences.filter((sentence) => sentence.label === 'fault').length,
    );
    expect(faults[0]).toBe(0);
    for (const count of faults.slice(1)) expect(count).toBeGreaterThanOrEqual(3);
  });

  it('are set aside by code for at least ten sentences of each Scroll, which the first replay asked the checker about', () => {
    for (const scroll of CALIBRATION_SCROLLS) {
      const all = listed(scroll);
      const asked = all.filter((sentence) => sentence.claimFree === undefined).length;
      expect(all.length - asked, scroll.name).toBeGreaterThanOrEqual(10);
      expect(asked).toBeLessThan(all.length);
    }
  });
});
