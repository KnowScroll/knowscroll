import { coverageChip, findingsOf, heldSince, refusalWords } from './review-copy';
import { fixtureShow } from './review-fixtures';

describe('what to know about a held Scroll, in plain words', () => {
  const finding = (id: string, overrides = {}) => findingsOf(fixtureShow(overrides)).find((entry) => entry.id === id);

  it('asks for coverage before a Scroll can be released', () => {
    expect(finding('coverage', { coverage: 'unmapped' })?.tone).toBe('attention');
    expect(finding('coverage', { coverage: 'unmapped' })?.text).toContain('cannot be released until it is');
    expect(finding('coverage')?.tone).toBe('ok');
    expect(coverageChip('unmapped')).toEqual({ text: 'Coverage: not mapped', tone: 'attention' });
    expect(coverageChip('mapped').tone).toBe('ok');
  });

  it('names the topic, or says there is none yet', () => {
    expect(finding('topic')?.text).toBe('Topic: history.cotton.');
    expect(finding('topic', { topic: null })?.text).toBe('Topic: none attributed yet.');
  });

  it('writes the time a Scroll was held in UTC to the minute, and every refusal the gate can give in words', () => {
    expect(heldSince('2026-11-21T09:30:12.000Z')).toBe('held 2026-11-21 09:30 UTC');
    for (const reason of ['coverage_missing', 'not_newer_than_served', 'asset_withdrawn', 'revision_rejected'] as const)
      expect(refusalWords(reason)).toMatch(/^It was not released/);
    expect(refusalWords('revision_released')).toMatch(/^It was not rejected/);
  });
});
