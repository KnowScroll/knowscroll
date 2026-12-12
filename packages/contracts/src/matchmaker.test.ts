import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AnswerMatchInviteSchema,
  MatchInviteAnsweredSchema,
  MatchInviteSchema,
  MatchmakerOptInSchema,
  SetMatchmakerOptInSchema,
  matchmakerContract,
} from './matchmaker.js';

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

describe('an invitation', () => {
  const invite = {
    inviteId: id(7),
    roomId: id(8),
    sentAt: '2026-12-12T21:30:00.000Z',
    expiresAt: '2026-12-15T21:30:00.000Z',
    room: {
      name: 'Black Hole Hours',
      description: 'A quiet room for people who keep coming back to black holes.',
      look: {
        version: 'station-kit.v1',
        palette: { ground: 'midnight', accent: 'sun', ink: 'cream' },
        emblem: { frame: 'circle', glyph: 'ringed-planet' },
        motif: 'star-field',
        motion: 'twinkle',
        cast: { explainer: 'star', skeptic: 'hourglass' },
      },
      topic: { kind: 'planet', id: 'space.black-holes', title: 'Black holes' },
      open: false,
      full: false,
      closedToYou: false,
      readers: 5,
      yes: 0,
      yesPeople: [],
      residents: [],
    },
  };

  it('carries the room, how many were invited, how many said yes and who, and no more', () => {
    expect(MatchInviteSchema.safeParse(invite).success).toBe(true);
    // Nothing can be added to the room's words: not a reading, a score, a friend or a reason.
    for (const extra of [{ reason: 'same planet' }, { friends: [] }, { score: 0.9 }, { planets: [] }])
      expect(MatchInviteSchema.safeParse({ ...invite, room: { ...invite.room, ...extra } }).success).toBe(false);
    expect(MatchInviteSchema.safeParse({ ...invite, reason: 'same planet' }).success).toBe(false);
  });

  it('says whether the room is full or closed to the caller, as two plain facts and no more', () => {
    expect(MatchInviteSchema.safeParse({ ...invite, room: { ...invite.room, full: true } }).success).toBe(true);
    expect(MatchInviteSchema.safeParse({ ...invite, room: { ...invite.room, closedToYou: true } }).success).toBe(true);
    const { full: _full, ...unsaid } = invite.room;
    expect(MatchInviteSchema.safeParse({ ...invite, room: unsaid }).success).toBe(false);
    // Which member, and which way, is never sayable.
    expect(MatchInviteSchema.safeParse({ ...invite, room: { ...invite.room, blockedBy: [id(1)] } }).success).toBe(
      false,
    );
  });

  it('says why a yes did not join, in three words, and nothing else', () => {
    const answered = {
      version: 'matchmaker.v1',
      scope,
      inviteId: id(7),
      answer: 'yes',
      joined: false,
    };
    for (const notJoined of ['waiting', 'full', 'closed_to_you'])
      expect(MatchInviteAnsweredSchema.safeParse({ ...answered, notJoined }).success).toBe(true);
    expect(MatchInviteAnsweredSchema.safeParse({ ...answered, notJoined: 'blocked' }).success).toBe(false);
    expect(MatchInviteAnsweredSchema.safeParse(answered).success).toBe(true);
  });

  it('is answered yes or no, nothing else', () => {
    const body = { version: 'matchmaker.v1', inviteId: id(7) };
    expect(AnswerMatchInviteSchema.safeParse({ ...body, answer: 'yes' }).success).toBe(true);
    expect(AnswerMatchInviteSchema.safeParse({ ...body, answer: 'no' }).success).toBe(true);
    expect(AnswerMatchInviteSchema.safeParse({ ...body, answer: 'maybe' }).success).toBe(false);
    expect(AnswerMatchInviteSchema.safeParse(body).success).toBe(false);
    expect(matchmakerContract.answerInvite['~orpc'].route).toMatchObject({
      method: 'POST',
      path: '/v1/matchmaker/invites/answer',
    });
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
