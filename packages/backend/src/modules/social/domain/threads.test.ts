import { describe, expect, it } from 'vitest';
import { canAnswerInvitation, canTakePart, hasSeatFor, invitable, isParticipant } from './threads.js';

const joined = { pending: false, left: false, stands: true };

describe('a member of a thread', () => {
  it('takes part once joined', () => {
    expect(canTakePart(joined)).toBe(true);
    expect(canAnswerInvitation(joined)).toBe(false);
  });
  it('can only answer while invited', () => {
    const invited = { ...joined, pending: true };
    expect(canTakePart(invited)).toBe(false);
    expect(canAnswerInvitation(invited)).toBe(true);
  });
  it('loses both when the ground gives way or they left', () => {
    for (const member of [
      { ...joined, stands: false },
      { ...joined, left: true },
      { pending: true, left: true, stands: true },
      { pending: true, left: false, stands: false },
    ]) {
      expect(canTakePart(member)).toBe(false);
      expect(canAnswerInvitation(member)).toBe(false);
    }
  });
  it('is listed while the place stands, invited or joined', () => {
    expect(isParticipant(joined)).toBe(true);
    expect(isParticipant({ ...joined, pending: true })).toBe(true);
    expect(isParticipant({ ...joined, stands: false })).toBe(false);
    expect(isParticipant({ ...joined, left: true })).toBe(false);
  });
});

describe('inviting a friend', () => {
  it('needs a standing friendship and an active account', () => {
    expect(invitable({ lineage: 'a', accountActive: true })).toBe(true);
    expect(invitable({ lineage: null, accountActive: true })).toBe(false);
    expect(invitable({ lineage: 'a', accountActive: false })).toBe(false);
  });
});

describe('a seat for one friend more (D-510)', () => {
  const people = (count: number, seated = true) =>
    Array.from({ length: count }, (_, index) => ({ accountId: `${String(seated)}-${String(index)}`, seated }));

  it('is there until the thread is full: the person who started it and eight more', () => {
    expect(hasSeatFor(people(1), 'kenji', 9)).toBe(true);
    expect(hasSeatFor(people(8), 'kenji', 9)).toBe(true);
    expect(hasSeatFor(people(9), 'kenji', 9)).toBe(false);
  });
  it('is not taken by somebody who left', () => {
    expect(hasSeatFor([...people(8), ...people(5, false)], 'kenji', 9)).toBe(true);
  });
  it('is not given twice to the same person, but again to somebody who left', () => {
    expect(hasSeatFor([...people(2), { accountId: 'kenji', seated: true }], 'kenji', 9)).toBe(false);
    expect(hasSeatFor([...people(2), { accountId: 'kenji', seated: false }], 'kenji', 9)).toBe(true);
  });
});
