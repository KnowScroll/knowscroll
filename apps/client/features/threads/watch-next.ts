/**
 * "Watch Part 3" at the end of a Scroll (D-509): a Reel plays in its thread, which is the screen under the reader. This holds
 * which one until that thread is in front again. It is in memory only, so nothing ever plays by itself after a restart.
 */
let asked: { readonly threadId: string; readonly assetId: string } | undefined;

export function askToWatch(threadId: string, assetId: string): void {
  asked = { threadId, assetId };
}

/** The Reel to play in this thread now. It is asked for once, and another thread in between forgets it. */
export function takeAskedReel(threadId: string): string | undefined {
  const reel = asked?.threadId === threadId ? asked.assetId : undefined;
  asked = undefined;
  return reel;
}
