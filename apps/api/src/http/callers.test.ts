import { describe, expect, it, vi } from 'vitest';
import { sessionCallers, type Caller } from './callers.js';

const caller = (sessionId: string, accountId: string): Caller => ({
  sessionId,
  accountId,
  universeId: 'universe',
  privacyEpoch: 1,
  credential: 'bearer',
});

describe('the callers of many sockets', () => {
  const readLiveSessions = vi.fn(() => Promise.resolve(new Map([['kept', 'ann']])));
  const callers = sessionCallers({
    resolveSession: () => Promise.resolve(undefined),
    sessionValid: () => Promise.resolve(false),
    readLiveSessions,
    cookieName: 'ks',
  });

  it('are signed in only with a session that holds and is their own, asked about once', async () => {
    const [ann, annAgain, ended, stranger] = [
      caller('kept', 'ann'),
      caller('kept', 'ann'),
      caller('ended', 'ann'),
      caller('kept', 'bob'),
    ];
    expect(await callers.signedIn([ann, annAgain, ended, stranger])).toEqual(new Set([ann, annAgain]));
    expect(readLiveSessions.mock.calls).toEqual([[['kept', 'ended']]]);
  });
});
