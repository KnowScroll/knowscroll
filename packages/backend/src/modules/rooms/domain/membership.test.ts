import { describe, expect, it } from 'vitest';
import {
  canRemove,
  defaultAiLevel,
  joinDecision,
  KEPT_OUT_MESSAGE,
  mayWake,
  roomAcceptsPosts,
  roomTakesMessage,
  statusAfter,
  type JoinFacts,
} from './membership.js';

const facts = (overrides: Partial<JoinFacts> = {}): JoinFacts => ({
  rule: 'open',
  status: 'open',
  earlier: 'never',
  hasProfile: true,
  invited: false,
  full: false,
  ...overrides,
});

describe('joinDecision', () => {
  it('lets anyone with a profile into an open room', () => {
    expect(joinDecision(facts())).toEqual({ allowed: true });
  });

  it('keeps a removed person out, whatever the rule or an invitation says', () => {
    expect(joinDecision(facts({ earlier: 'removed', invited: true }))).toEqual({ allowed: false, reason: 'removed' });
  });

  it('lets a person who left come back', () => {
    expect(joinDecision(facts({ earlier: 'left' }))).toEqual({ allowed: true });
  });

  it('takes nobody into a paused or closed room', () => {
    expect(joinDecision(facts({ status: 'paused' }))).toEqual({ allowed: false, reason: 'paused' });
    expect(joinDecision(facts({ status: 'closed', invited: true }))).toEqual({ allowed: false, reason: 'closed' });
  });

  it('asks an invite room for an invitation', () => {
    expect(joinDecision(facts({ rule: 'invite' }))).toEqual({ allowed: false, reason: 'invite_only' });
    expect(joinDecision(facts({ rule: 'invite', invited: true }))).toEqual({ allowed: true });
  });

  it('takes nobody into an engine room who asks, invited or not', () => {
    expect(joinDecision(facts({ rule: 'engine' }))).toEqual({ allowed: false, reason: 'invite_only' });
    expect(joinDecision(facts({ rule: 'engine', invited: true }))).toEqual({ allowed: false, reason: 'invite_only' });
  });

  it('takes no one more into a full room, even an invited person', () => {
    expect(joinDecision(facts({ rule: 'invite', invited: true, full: true }))).toEqual({
      allowed: false,
      reason: 'full',
    });
  });

  it('names the way in before it names a full room or a missing profile', () => {
    expect(joinDecision(facts({ hasProfile: false, rule: 'invite', full: true }))).toEqual({
      allowed: false,
      reason: 'invite_only',
    });
    expect(joinDecision(facts({ hasProfile: false, rule: 'invite', invited: true }))).toEqual({
      allowed: false,
      reason: 'profile_needed',
    });
    expect(joinDecision(facts({ hasProfile: false }))).toEqual({ allowed: false, reason: 'profile_needed' });
  });
});

describe('room status', () => {
  it('lets only an open room take posts', () => {
    expect(roomAcceptsPosts('open')).toBe(true);
    expect(roomAcceptsPosts('paused')).toBe(false);
    expect(roomAcceptsPosts('closed')).toBe(false);
    expect(roomAcceptsPosts('resting')).toBe(false);
  });

  it('lets a member’s message wake a resting engine room, and only while the engine rule says so', () => {
    expect(mayWake('engine', 'resting')).toBe(true);
    expect(mayWake('engine', 'open')).toBe(false);
    expect(mayWake('engine', 'paused')).toBe(false);
    // A kind that never rests has nothing to wake.
    expect(mayWake('private', 'resting')).toBe(false);
    expect(roomTakesMessage('engine', 'open')).toBe(true);
    expect(roomTakesMessage('engine', 'resting')).toBe(true);
    expect(roomTakesMessage('engine', 'closed')).toBe(false);
    expect(roomTakesMessage('private', 'resting')).toBe(false);
  });

  it('moves between open and paused and never reopens a closed room', () => {
    expect(statusAfter('pause', 'open')).toBe('paused');
    expect(statusAfter('pause', 'paused')).toBeUndefined();
    expect(statusAfter('resume', 'paused')).toBe('open');
    expect(statusAfter('resume', 'open')).toBeUndefined();
    expect(statusAfter('resume', 'closed')).toBeUndefined();
    expect(statusAfter('pause', 'closed')).toBeUndefined();
  });
});

describe('canRemove', () => {
  it('removes ordinary members only, never oneself or another moderator', () => {
    const actor = { accountId: 'a' };
    expect(canRemove(actor, { accountId: 'b', role: 'member' })).toBe(true);
    expect(canRemove(actor, { accountId: 'b', role: 'moderator' })).toBe(false);
    expect(canRemove(actor, { accountId: 'a', role: 'member' })).toBe(false);
  });
});

describe('the AI level a member starts at', () => {
  it('is Lively in a room anyone can enter, Quieter in an engine room and Off where there is no AI', () => {
    expect(defaultAiLevel('library')).toBe('lively');
    expect(defaultAiLevel('engine')).toBe('quieter');
    expect(defaultAiLevel('private')).toBe('off');
  });

  it('stands in for a kept-out message with words that name no one', () => {
    expect(KEPT_OUT_MESSAGE).toBe("[a member's message]");
  });
});
