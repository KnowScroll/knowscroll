import { describe, expect, it } from 'vitest';
import { channelIsNew, feedIsNew, markTarget } from './channels.js';

const at = (text: string) => new Date(`${text}Z`);
const joinedAt = at('2026-12-11T10:00:00');

describe('whether a channel has something new for its reader', () => {
  it('is new when a message from someone else came after the mark', () => {
    expect(
      channelIsNew({ newest: { sequence: 8, recordedAt: at('2026-12-11T11:00:00') }, readThrough: 7 }, joinedAt),
    ).toBe(true);
  });

  it('is not new once the mark reaches that message, or goes past it', () => {
    expect(
      channelIsNew({ newest: { sequence: 8, recordedAt: at('2026-12-11T11:00:00') }, readThrough: 8 }, joinedAt),
    ).toBe(false);
    expect(
      channelIsNew({ newest: { sequence: 8, recordedAt: at('2026-12-11T11:00:00') }, readThrough: 9 }, joinedAt),
    ).toBe(false);
  });

  it('is not new when nobody else has written, or what they wrote the reader cannot see', () => {
    expect(channelIsNew({ newest: undefined, readThrough: undefined }, joinedAt)).toBe(false);
    expect(channelIsNew({ newest: undefined, readThrough: 3 }, joinedAt)).toBe(false);
  });

  it('is new in a channel never opened only for a message newer than the reader joined', () => {
    expect(
      channelIsNew(
        { newest: { sequence: 4, recordedAt: at('2026-12-11T10:00:01') }, readThrough: undefined },
        joinedAt,
      ),
    ).toBe(true);
    expect(
      channelIsNew(
        { newest: { sequence: 4, recordedAt: at('2026-12-11T09:59:59') }, readThrough: undefined },
        joinedAt,
      ),
    ).toBe(false);
    // The moment of joining is not after itself.
    expect(channelIsNew({ newest: { sequence: 4, recordedAt: joinedAt }, readThrough: undefined }, joinedAt)).toBe(
      false,
    );
  });

  it('trusts a mark over the join time: a channel opened before is judged by what was read', () => {
    expect(
      channelIsNew({ newest: { sequence: 2, recordedAt: at('2026-12-11T09:00:00') }, readThrough: 1 }, joinedAt),
    ).toBe(true);
  });
});

describe('whether the Feed has something new for its reader', () => {
  it('is new for a post from someone else after the reader last looked', () => {
    expect(feedIsNew({ newestAt: at('2026-12-11T12:00:00'), readAt: at('2026-12-11T11:00:00') }, joinedAt)).toBe(true);
    expect(feedIsNew({ newestAt: at('2026-12-11T11:00:00'), readAt: at('2026-12-11T11:00:00') }, joinedAt)).toBe(false);
    expect(feedIsNew({ newestAt: at('2026-12-11T10:30:00'), readAt: at('2026-12-11T11:00:00') }, joinedAt)).toBe(false);
  });

  it('counts only what came after joining until the reader has looked once', () => {
    expect(feedIsNew({ newestAt: at('2026-12-11T10:00:01'), readAt: undefined }, joinedAt)).toBe(true);
    expect(feedIsNew({ newestAt: at('2026-12-11T09:00:00'), readAt: undefined }, joinedAt)).toBe(false);
  });

  it('is not new with no post from anyone else', () => {
    expect(feedIsNew({ newestAt: undefined, readAt: undefined }, joinedAt)).toBe(false);
  });
});

describe('where a read mark may go', () => {
  it('goes to what the reader says they saw', () => {
    expect(markTarget(5, 9)).toBe(5);
    expect(markTarget(9, 9)).toBe(9);
  });

  it('never covers a message that does not exist yet', () => {
    expect(markTarget(50, 9)).toBe(9);
    expect(markTarget(3, 0)).toBe(0);
  });
});
