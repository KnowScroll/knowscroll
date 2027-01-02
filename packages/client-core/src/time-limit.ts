/** How long a request may go without an answer before it counts as a lost connection. */
export const ANSWER_LIMIT_MS = 10_000;

/** Runs `read` and ends it at the limit, as a lost connection (`TypeError`, what `fetch` throws for one), so that it is tried again. */
export async function withinTimeLimit<T>(signal: AbortSignal, read: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const limit = new AbortController();
  const end = () => limit.abort();
  signal.addEventListener('abort', end, { once: true });
  const timer = setTimeout(end, ANSWER_LIMIT_MS);
  try {
    return await read(limit.signal);
  } catch (error) {
    throw limit.signal.aborted && !signal.aborted ? new TypeError('no answer in time') : error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', end);
  }
}
