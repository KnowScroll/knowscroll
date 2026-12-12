import { canonicalSha256 } from '@knowscroll/scroll-model';
import { describe, expect, it } from 'vitest';
import { RELEASE_1_PLAN } from './release-1.fixture.js';
import { planRelease } from './release.js';
import { seedRelease } from './seed.js';
import { decideSetQuestion } from './set-question.js';
import { makeSnapshot } from './snapshot.js';

const base = seedRelease(RELEASE_1_PLAN, canonicalSha256).rows;
const snapshot = makeSnapshot(base, canonicalSha256);
const QUESTION = 'Why do the seasons change?';

describe('setting the question of one node (#976, D-490)', () => {
  it('makes a revision of a topic that changes only its question', () => {
    const decision = decideSetQuestion(snapshot, 'earth.seasons', QUESTION);
    expect(decision.kind).toBe('change');
    if (decision.kind !== 'change') return;
    const result = planRelease(base, [decision.change], canonicalSha256);
    if (result.kind !== 'release') throw new Error(`expected a release, got ${result.kind}`);
    expect(result.summary).toMatchObject({ revised: 1, rewordedOnly: 0, addedTopics: 0 });
    const concept = snapshot.concept('earth.seasons')!;
    const [revision] = result.newRevisions;
    expect(revision).toMatchObject({
      nodeId: 'earth.seasons',
      revision: 2,
      question: QUESTION,
      label: concept.label,
      meaning: concept.meaning,
      sceneFamily: concept.sceneFamily,
    });
    const after = makeSnapshot(result.rows, canonicalSha256);
    expect(after.concept('earth.seasons')!.question).toBe(QUESTION);
    expect(after.concept('earth.tides')!.question).toBeNull();
  });

  it('sets the question of a system and keeps its look', () => {
    const decision = decideSetQuestion(snapshot, 'earth', 'What makes a planet a home?');
    if (decision.kind !== 'change') throw new Error('expected a change');
    const result = planRelease(base, [decision.change], canonicalSha256);
    expect(result.kind).toBe('release');
  });

  it('keeps the digest: a question is outside it', () => {
    const decision = decideSetQuestion(snapshot, 'earth.seasons', QUESTION);
    if (decision.kind !== 'change') throw new Error('expected a change');
    const result = planRelease(base, [decision.change], canonicalSha256);
    if (result.kind !== 'release') throw new Error('expected a release');
    expect(result.digest).toBe(base.digest);
  });

  it('makes nothing when the node already has the question', () => {
    const decision = decideSetQuestion(snapshot, 'earth.seasons', QUESTION);
    if (decision.kind !== 'change') throw new Error('expected a change');
    const result = planRelease(base, [decision.change], canonicalSha256);
    if (result.kind !== 'release') throw new Error('expected a release');
    const again = decideSetQuestion(makeSnapshot(result.rows, canonicalSha256), 'earth.seasons', QUESTION);
    expect(again).toEqual({ kind: 'unchanged' });
  });

  it('changes a question already set, and keeps the earlier wording of the meaning valid', () => {
    const first = decideSetQuestion(snapshot, 'earth.seasons', QUESTION);
    if (first.kind !== 'change') throw new Error('expected a change');
    const one = planRelease(base, [first.change], canonicalSha256);
    if (one.kind !== 'release') throw new Error('expected a release');
    const second = decideSetQuestion(
      makeSnapshot(one.rows, canonicalSha256),
      'earth.seasons',
      'Why is it hot in summer?',
    );
    if (second.kind !== 'change') throw new Error('expected a change');
    const two = planRelease(one.rows, [second.change], canonicalSha256);
    if (two.kind !== 'release') throw new Error('expected a release');
    expect(two.newRevisions[0]).toMatchObject({ revision: 3, question: 'Why is it hot in summer?' });
    const facet = snapshot.concept('earth.seasons')!.facets[0]!;
    const sha = snapshot.meaningSha256('earth.seasons', facet.id)!;
    expect(makeSnapshot(two.rows, canonicalSha256).acceptsMeaning('earth.seasons', facet.id, sha)).toBe(true);
  });

  it('refuses a facet, an unknown id, a retired node and text that is not one short question', () => {
    const facet = snapshot.concept('earth.seasons')!.facets[0]!.id;
    expect(decideSetQuestion(snapshot, facet, QUESTION)).toEqual({ kind: 'refused', code: 'question_on_facet' });
    expect(decideSetQuestion(snapshot, 'earth.nowhere', QUESTION)).toEqual({ kind: 'refused', code: 'node_missing' });
    expect(decideSetQuestion(snapshot, 'earth.seasons', 'Seasons change.')).toEqual({
      kind: 'refused',
      code: 'question_shape',
    });
    const retired = planRelease(base, [{ kind: 'retire', nodeId: 'earth.seasons' }], canonicalSha256);
    if (retired.kind !== 'release') throw new Error('expected a release');
    expect(decideSetQuestion(makeSnapshot(retired.rows, canonicalSha256), 'earth.seasons', QUESTION)).toEqual({
      kind: 'refused',
      code: 'node_retired',
    });
  });
});
