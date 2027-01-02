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

  /** Every way to give a feature and what it needs to two groups and everybody, while the others go to nobody, to one group or to everybody. */
  it.each(FEATURE_NAMES)(
    'holds in every setting of %s: more groups never give less, and it comes with what it needs',
    (feature) => {
      const withNeeds = (name: FeatureName): readonly FeatureName[] => [
        name,
        ...FEATURE_NEEDS[name].flatMap(withNeeds),
      ];
      const named = [...new Set(withNeeds(feature))];
      const ways = [false, true].flatMap((all) =>
        [[], ['a'], ['b'], ['a', 'b']].map((groups): FeatureAudience => ({ everybody: all, groups, others: 'coming' })),
      );
      const settings = named.reduce<Partial<Audiences>[]>(
        (given, name) => given.flatMap((one) => ways.map((way) => ({ ...one, [name]: way }))),
        [{}],
      );
      expect(settings).toHaveLength(ways.length ** named.length);
      for (const given of settings) {
        const [alone, ...among] = [nobody, only('a'), everybody].map((others) =>
          [[], ['a'], ['b'], ['a', 'b']].map((groups) => {
            const sights = sightsOf({ ...byFeature(() => others), ...given }, groups);
            return named.map((name) => sights[name] === 'on');
          }),
        );
        expect(among, 'another feature changes nothing').toEqual([alone, alone]);
        const [none, a, b, both] = alone!.map(([has]) => has);
        expect([!none || (a && b), !(a || b) || both], JSON.stringify(given)).toEqual([true, true]);
        for (const [has, ...needs] of alone!) if (has) expect(needs, JSON.stringify(given)).not.toContain(false);
      }
    },
  );

  it('has no feature that needs itself, directly or through another', () => {
    const reaches = (from: FeatureName): readonly FeatureName[] =>
      FEATURE_NEEDS[from].flatMap((need) => [need, ...(need === from ? [] : reaches(need))]);
    for (const feature of FEATURE_NAMES) expect(reaches(feature)).not.toContain(feature);
  });
});
