import { mayPinHere } from './pin-rights';

const base = { discussionKind: 'topic', roomKind: 'library', role: 'member', isMaker: false } as const;

describe('who sees the pin on a discussion', () => {
  it('is a moderator in a library room, and nobody else there', () => {
    expect(mayPinHere({ ...base, role: 'moderator' })).toBe(true);
    expect(mayPinHere(base)).toBe(false);
  });

  it('is the maker in a private room, and not another member', () => {
    expect(mayPinHere({ ...base, roomKind: 'private', isMaker: true })).toBe(true);
    expect(mayPinHere({ ...base, roomKind: 'private' })).toBe(false);
  });

  it('never pins General', () => {
    expect(mayPinHere({ ...base, discussionKind: 'general', role: 'moderator' })).toBe(false);
    expect(mayPinHere({ ...base, discussionKind: 'general', roomKind: 'private', isMaker: true })).toBe(false);
  });
});
