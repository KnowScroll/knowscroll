import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MatchmakerOptInSchema, SetMatchmakerOptInSchema, matchmakerContract } from './matchmaker.js';

const id = (n: number) => `0199b000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const scope = { accountId: id(1), privacyEpoch: 1 };

describe('opt-in matching', () => {
  it('says whether matching and the notice are on and whether the person can turn matching on, and holds no more', () => {
    const view = { version: 'matchmaker.v1', scope, enabled: false, notifyOnMatch: true, profileClaimed: false };
    expect(MatchmakerOptInSchema.safeParse(view).success).toBe(true);
    // No reason, planet, star or reading can be added: the shape is closed.
    for (const extra of [{ planetKeys: ['space.black-holes'] }, { systemKeys: ['space'] }, { reason: 'same planet' }])
      expect(MatchmakerOptInSchema.safeParse({ ...view, ...extra }).success).toBe(false);
  });

  it('changes one switch or both, never none', () => {
    const body = { version: 'matchmaker.v1' };
    expect(SetMatchmakerOptInSchema.safeParse(body).success).toBe(false);
    expect(SetMatchmakerOptInSchema.safeParse({ ...body, enabled: true }).success).toBe(true);
    expect(SetMatchmakerOptInSchema.safeParse({ ...body, notifyOnMatch: false }).success).toBe(true);
    expect(SetMatchmakerOptInSchema.safeParse({ ...body, enabled: true, notifyOnMatch: true }).success).toBe(true);
    expect(SetMatchmakerOptInSchema.safeParse({ ...body, enabled: 'yes' }).success).toBe(false);
  });

  it('is two private POSTs under /v1/matchmaker', () => {
    expect(matchmakerContract.readOptIn['~orpc'].route).toMatchObject({
      method: 'POST',
      path: '/v1/matchmaker/opt-in/read',
    });
    expect(matchmakerContract.setOptIn['~orpc'].route).toMatchObject({ method: 'POST', path: '/v1/matchmaker/opt-in' });
  });
});

describe('what a contract may say of how people are matched', () => {
  // Matching reads the library topics of a person's planets and stars. A contract that could carry those would let a read say why
  // two people were put together, so no wire shape names them; a room's own topic is its `topic`, not a list of anyone's keys.
  const folder = fileURLToPath(new URL('.', import.meta.url));
  const FORBIDDEN = /\b(?:planetKeys|systemKeys|planet_keys|system_keys|matchedBecause|matchReason)\b/;

  it('names no planet or system key list in any wire shape', () => {
    const sources = readdirSync(folder).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'));
    expect(sources.length).toBeGreaterThan(10);
    const offenders = sources.filter((name) => FORBIDDEN.test(readFileSync(`${folder}${name}`, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
