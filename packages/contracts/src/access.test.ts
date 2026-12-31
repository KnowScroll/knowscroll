import { describe, expect, it } from 'vitest';
import {
  ADMIN_GROUP_ID,
  FEATURE_NAMES,
  FEATURE_NEEDS,
  byFeature,
  sightsOf,
  type FeatureAudience,
  type FeatureName,
  type FeatureSight,
} from './access.js';

type Audiences = Readonly<Record<FeatureName, FeatureAudience>>;
const nobody: FeatureAudience = { everybody: false, groups: [], others: 'coming' };
const everybody: FeatureAudience = { ...nobody, everybody: true };
const only = (...groups: string[]): FeatureAudience => ({ ...nobody, groups });
const audiences = (given: Partial<Audiences>): Audiences => ({ ...byFeature(() => nobody), ...given });
const hidden = (audience: FeatureAudience): FeatureAudience => ({ ...audience, others: 'hidden' });

describe('what one person sees (the rule of feature control)', () => {
  const cases: readonly [string, Partial<Audiences>, readonly string[], Partial<Record<FeatureName, FeatureSight>>][] =
    [
      ['nobody has it: coming', { reels: nobody }, ['testers'], { reels: 'coming' }],
      ['nobody has it: hidden', { reels: hidden(nobody) }, ['testers'], { reels: 'hidden' }],
      ['everybody has it, with no group', { reels: everybody }, [], { reels: 'on' }],
      ['one of my groups has it', { reels: only('testers') }, ['friends', 'testers'], { reels: 'on' }],
      ['only another group has it', { reels: only('testers') }, ['friends'], { reels: 'coming' }],
      ['no group at all', { reels: only('testers') }, [], { reels: 'coming' }],
      ['threads with Talk', { talk: only('a'), threads: only('a') }, ['a'], { talk: 'on', threads: 'on' }],
      ['threads without Talk', { talk: nobody, threads: only('a') }, ['a'], { talk: 'coming', threads: 'coming' }],
      ['threads for everybody, Talk for some', { talk: only('a'), threads: everybody }, ['b'], { threads: 'coming' }],
      [
        'rooms and Talk from two groups',
        { talk: only('a'), rooms: only('b') },
        ['a', 'b'],
        { talk: 'on', rooms: 'on' },
      ],
      ['rooms without Talk stay hidden', { talk: nobody, rooms: hidden(everybody) }, [], { rooms: 'hidden' }],
      ['Talk without rooms and threads', { talk: everybody }, [], { talk: 'on', threads: 'coming', rooms: 'coming' }],
    ];
  it.each(cases)('%s', (_name, given, groups, expected) => {
    expect(sightsOf(audiences(given), groups)).toMatchObject(expected);
  });

  it('gives an admin every feature, whoever else has it', () => {
    const all = byFeature(() => 'on');
    expect(sightsOf(audiences({}), [ADMIN_GROUP_ID])).toEqual(all);
    expect(
      sightsOf(
        byFeature(() => hidden(nobody)),
        ['testers', ADMIN_GROUP_ID],
      ),
    ).toEqual(all);
  });

  /** Every way to give the features to two groups and everybody (8 for each feature), and every set of groups of a person. */
  it('holds in every possible setting: more groups never give less, and a feature comes with what it needs', () => {
    const ways = [false, true].flatMap((all) =>
      [[], ['a'], ['b'], ['a', 'b']].map((groups): FeatureAudience => ({ everybody: all, groups, others: 'coming' })),
    );
    const people = [[], ['a'], ['b'], ['a', 'b']];
    const less: unknown[] = [];
    const alone: unknown[] = [];
    let settings = 0;
    const visit = (chosen: readonly FeatureAudience[]): void => {
      if (chosen.length < FEATURE_NAMES.length) {
        for (const way of ways) visit([...chosen, way]);
        return;
      }
      settings += 1;
      const given = byFeature((feature) => chosen[FEATURE_NAMES.indexOf(feature)]!);
      const [none, a, b, both] = people.map((groups) => sightsOf(given, groups));
      for (const feature of FEATURE_NAMES) {
        const on = [none, a, b, both].map((sights) => sights![feature] === 'on');
        if ((on[0] && !(on[1] && on[2])) || ((on[1] || on[2]) && !on[3])) less.push({ given, feature });
        for (const sights of [none, a, b, both])
          if (sights![feature] === 'on' && FEATURE_NEEDS[feature].some((need) => sights![need] !== 'on'))
            alone.push({ given, feature });
      }
    };
    visit([]);
    expect(settings).toBe(ways.length ** FEATURE_NAMES.length);
    expect(less).toEqual([]);
    expect(alone).toEqual([]);
  });

  it('has no feature that needs itself, directly or through another', () => {
    const reaches = (from: FeatureName): readonly FeatureName[] =>
      FEATURE_NEEDS[from].flatMap((need) => [need, ...(need === from ? [] : reaches(need))]);
    for (const feature of FEATURE_NAMES) expect(reaches(feature)).not.toContain(feature);
  });
});
