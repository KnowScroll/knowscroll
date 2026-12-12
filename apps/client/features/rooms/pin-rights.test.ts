import { mayPinHere } from './pin-rights';

const base = { discussionKind: 'topic', roomKind: 'private', isMaker: true } as const;

describe('who sees the pin on a discussion', () => {
  it('is the maker in a private room, and not another member', () => {
    expect(mayPinHere(base)).toBe(true);
    expect(mayPinHere({ ...base, isMaker: false })).toBe(false);
  });

  it('is nobody in an engine room: the operator looks after it', () => {
    expect(mayPinHere({ ...base, roomKind: 'engine' })).toBe(false);
  });

  it('never pins General', () => {
    expect(mayPinHere({ ...base, discussionKind: 'general' })).toBe(false);
  });
});
