import type { ReasoningSettings } from '../../infrastructure/config/index.js';
import type { ModelPort } from '../application/ports.js';
import type { StreamSettings } from './messages/transport.js';
import { makeMiniMaxModelPort } from './minimax/minimax-model.js';

/**
 * How long an attempt may stay `dispatched` before the sweep treats it as orphaned: the longest provider
 * deadline plus two minutes for settlement (for `provider: none`, nothing is ever dispatched; the largest
 * allowed deadline is assumed). A world that gives the live code writer a streamed call (D-485) counts that
 * call's ceiling too: the sweep would otherwise move a streamed attempt that is still being read to `unknown`
 * and the answer that then arrives could not be settled. The sweep is world-wide, so in that world (dev) every
 * role's orphan waits that much longer.
 */
export function dispatchStaleAfterSeconds(settings: ReasoningSettings): number {
  // Any provider's deadline may be the longest; `provider: none` with no Anthropic block assumes the largest allowed.
  const deadlines = [
    settings.minimax?.requestTimeoutMs,
    settings.anthropic?.requestTimeoutMs,
    settings.livePictureWriterStream?.ceilingMs,
    settings.story?.stream.ceilingMs,
  ].filter((deadline): deadline is number => deadline !== undefined);
  return Math.ceil((deadlines.length === 0 ? 300_000 : Math.max(...deadlines)) / 1000) + 120;
}

/**
 * The MiniMax transport of the live code writer (D-485): `configuredModelPort` with `stream: true` on the wire, read from its events under
 * an idle limit and an overall ceiling instead of the 300 s request deadline (round 6 saw 15 of 200 answers over 300 s, and Node's `fetch`
 * gives up waiting for response headers at 300 s). Only the live code writer's harness is given this port; every other role keeps
 * `configuredModelPort`. `undefined` when there is no MiniMax provider or the world has no live writer cap.
 */
export const configuredLivePictureWriterPort = (settings: ReasoningSettings): ModelPort | undefined =>
  streamedPort(settings, settings.livePictureWriterStream);

/** The same for the steps that write a story: the model thinks for minutes over most of them. `undefined` in a world that makes no stories. */
export const configuredStoryPort = (settings: ReasoningSettings): ModelPort | undefined =>
  streamedPort(settings, settings.story?.stream);

function streamedPort(settings: ReasoningSettings, stream: StreamSettings | undefined): ModelPort | undefined {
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
