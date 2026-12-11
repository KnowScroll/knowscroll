import { describe, expect, it } from 'vitest';
import { mentionRecipients } from './recipients.js';

const setting = (entries: Record<string, 'all' | 'mentions' | 'off'>) => new Map(Object.entries(entries));

describe('who a mention tells', () => {
  const settings = setting({ ava: 'mentions', ben: 'all', cy: 'off', dee: 'mentions' });

  it('tells each mentioned person once, in the order they were named', () => {
    expect(
      mentionRecipients({
        authorAccountId: 'zed',
        mentioned: ['dee', 'ava', 'dee', 'ben', 'ava'],
        settings,
        blockedAuthor: new Set(),
      }),
    ).toEqual(['dee', 'ava', 'ben']);
  });

  it('never tells the author, even when they name themselves', () => {
    expect(
      mentionRecipients({ authorAccountId: 'ava', mentioned: ['ava', 'ben'], settings, blockedAuthor: new Set() }),
    ).toEqual(['ben']);
  });

  it('leaves out a person whose setting is Off', () => {
    expect(
      mentionRecipients({ authorAccountId: 'zed', mentioned: ['cy', 'ava'], settings, blockedAuthor: new Set() }),
    ).toEqual(['ava']);
  });

  it('leaves out a person who blocked the author, with no sign of why', () => {
    expect(
      mentionRecipients({
        authorAccountId: 'zed',
        mentioned: ['ava', 'ben'],
        settings,
        blockedAuthor: new Set(['ava']),
      }),
    ).toEqual(['ben']);
  });

  it('leaves out a person with no setting, who is not a member', () => {
    expect(
      mentionRecipients({ authorAccountId: 'zed', mentioned: ['ghost', 'ava'], settings, blockedAuthor: new Set() }),
    ).toEqual(['ava']);
  });

  it('tells everyone named when the author is a resident', () => {
    expect(mentionRecipients({ mentioned: ['ava', 'cy'], settings, blockedAuthor: new Set() })).toEqual(['ava']);
  });
});
