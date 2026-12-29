import type { ReasoningSettings } from '../../infrastructure/config/index.js';
import type { ModelPort } from '../application/ports.js';
import { makeMiniMaxModelPort } from './minimax/minimax-model.js';

/**
 * How long an attempt may stay `dispatched` before the sweep treats it as orphaned: the longest provider
 * deadline plus two minutes for settlement (for `provider: none`, nothing is ever dispatched; the largest
 * allowed deadline is assumed). A world that makes stories counts the ceiling of their streamed calls (D-485) too: the
 * sweep would otherwise move an attempt that is still being read to `unknown`, and the answer that then arrives could
 * not be settled. The sweep is world-wide, so in that world every role's orphan waits that much longer.
 */
export function dispatchStaleAfterSeconds(settings: ReasoningSettings): number {
  const deadlines = [settings.minimax?.requestTimeoutMs, settings.story?.stream.ceilingMs].filter(
    (deadline): deadline is number => deadline !== undefined,
  );
  return Math.ceil((deadlines.length === 0 ? 300_000 : Math.max(...deadlines)) / 1000) + 120;
}

/**
 * The MiniMax transport of the steps that write a story (D-485, D-526): `configuredModelPort` with `stream: true` on the wire, read from its
 * events under an idle limit and an overall ceiling instead of the request deadline, because the model thinks for minutes over most of them
 * (Node's `fetch` gives up waiting for response headers at 300 s). `undefined` in a world that makes no stories.
 */
export function configuredStoryPort(settings: ReasoningSettings): ModelPort | undefined {
  const stream = settings.story?.stream;
  if (settings.provider === 'none' || settings.minimax === undefined || stream === undefined) return undefined;
  return makeMiniMaxModelPort({
    apiKey: settings.minimax.apiKey,
    model: settings.minimax.model,
    requestTimeoutMs: settings.minimax.requestTimeoutMs,
    stream,
    quotaTimeoutMs: 10_000,
    quotaFloorPercent: settings.minimax.quotaFloorPercent,
    maxReplyBytes: 524_288,
    maxRequestBytes: settings.maxRequestBytes,
  });
}
