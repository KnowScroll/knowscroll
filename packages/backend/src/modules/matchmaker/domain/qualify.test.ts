import { describe, expect, it } from 'vitest';
import { qualify, type QualifyFacts } from './qualify.js';

const READY: QualifyFacts = {
  optedIn: true,
  profileClaimed: true,
  recordingOn: true,
  formedPlanets: 1,
  engineRooms: 0,
};
const RULES = { maxEngineRooms: 3 };

describe('who matching may consider (v6 5.3)', () => {
  it('qualifies a person who opted in, shows a name, records and has formed a planet', () => {
    expect(qualify(READY, RULES)).toEqual({ kind: 'qualified' });
  });

  it.each([
    ['not_opted_in', { optedIn: false }],
    ['recording_paused', { recordingOn: false }],
    ['no_profile', { profileClaimed: false }],
    ['no_planet', { formedPlanets: 0 }],
    ['engine_rooms_full', { engineRooms: 3 }],
  ] as const)('does not qualify a person with the reason %s', (reason, change) => {
    expect(qualify({ ...READY, ...change }, RULES)).toEqual({ kind: 'not_qualified', reason });
  });

  it('allows a person in fewer engine rooms than the limit and refuses one at it', () => {
    expect(qualify({ ...READY, engineRooms: 2 }, RULES).kind).toBe('qualified');
    expect(qualify({ ...READY, engineRooms: 3 }, RULES).kind).toBe('not_qualified');
    expect(qualify({ ...READY, engineRooms: 3 }, { maxEngineRooms: 4 }).kind).toBe('qualified');
  });

  it('names one reason, the first that fails, so an opted-out person is never told anything else', () => {
    expect(
      qualify({ optedIn: false, profileClaimed: false, recordingOn: false, formedPlanets: 0, engineRooms: 9 }, RULES),
    ).toEqual({
      kind: 'not_qualified',
      reason: 'not_opted_in',
    });
  });
});
