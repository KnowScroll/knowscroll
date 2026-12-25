import { describe, expect, it, vi } from 'vitest';
import { firstAfter, towards } from './message-gap';

const gap = { after: 65, before: 171 };
const messages = [60, 65, 171, 172].map((sequence) => ({ sequence }));

describe('the first message after a place', () => {
  it('is the next one that is there', () => {
    expect(firstAfter(messages, 60, gap)).toBe(65);
    expect(firstAfter(messages, 171, gap)).toBe(172);
    expect(firstAfter(messages, 200, gap)).toBeUndefined();
    expect(firstAfter(messages, undefined, gap)).toBeUndefined();
  });

  it('is not known while messages are missing between the two', () => {
    expect(firstAfter(messages, 65, gap)).toBeUndefined();
    expect(firstAfter(messages, 100, gap)).toBeUndefined();
    // Nothing is missing after the last one of the hole.
    expect(firstAfter(messages, 170, gap)).toBe(171);
    expect(firstAfter(messages, 100, undefined)).toBe(171);
  });
});

describe('reading towards a message that is not there', () => {
  const chat = (state: { hasOlder: boolean; gap?: typeof gap }) => ({
    getState: () => ({ gap: undefined, ...state }),
    loadOlder: vi.fn(() => Promise.resolve()),
    loadBetween: vi.fn(() => Promise.resolve()),
  });

  it('reads further back for an older one', async () => {
    const held = chat({ hasOlder: true, gap });
    const way = towards(held, 12);
    expect(way.hasOlder()).toBe(true);
    await way.loadOlder();
    expect(held.loadOlder).toHaveBeenCalledOnce();
    expect(towards(chat({ hasOlder: false, gap }), 12).hasOlder()).toBe(false);
  });

  it('reads into the hole for one that is missing there', async () => {
    const held = chat({ hasOlder: false, gap });
    const way = towards(held, 100);
    expect(way.hasOlder()).toBe(true);
    await way.loadOlder();
    expect(held.loadBetween).toHaveBeenCalledOnce();
    expect(held.loadOlder).not.toHaveBeenCalled();
  });
});
