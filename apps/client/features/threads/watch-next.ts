/**
 * "Watch Part 3" at the end of a Scroll (D-509): a Reel plays in its thread, which is the screen under the reader. This holds
 * which one until that thread is in front again, for a few seconds and in memory only: nothing ever starts to play by itself
 * long after the press, or after a restart.
 */
let asked: { readonly threadId: string; readonly assetId: string; readonly at: number } | undefined;

const LASTS_MS = 10_000;

export function askToWatch(threadId: string, assetId: string): void {
  asked = { threadId, assetId, at: Date.now() };
}

/** The Reel to play in this thread now. It is asked for once, and another thread in between forgets it. */
export function takeAskedReel(threadId: string): string | undefined {
  const reel = asked?.threadId === threadId && Date.now() - asked.at <= LASTS_MS ? asked.assetId : undefined;
  asked = undefined;
  return reel;
}
