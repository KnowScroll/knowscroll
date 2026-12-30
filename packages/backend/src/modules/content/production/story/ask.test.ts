import { describe, expect, it } from 'vitest';
import { allOf, BoundReached, NoVerdict } from './ask.js';

describe('questions that are asked at once', () => {
  it('are all answered before the story goes on, also when one of them has failed', async () => {
    let answered = false;
    const slower = new Promise<void>((resolve) => {
      setImmediate(() => {
        answered = true;
        resolve();
      });
    });
    await expect(allOf([Promise.reject(new BoundReached()), slower])).rejects.toBeInstanceOf(BoundReached);
    expect(answered).toBe(true);
  });

  it('tell that the machine stopped before they tell that a check could not be read', async () => {
    const stopped = new Error('the answer was lost twice');
    await expect(allOf([Promise.reject(new NoVerdict()), Promise.reject(stopped)])).rejects.toBe(stopped);
  });

  it('give each answer in its place', async () => {
    expect(await allOf([Promise.resolve(1), Promise.resolve('two')])).toEqual([1, 'two']);
  });
});
