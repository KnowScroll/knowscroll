import { canonicalJson } from '../../../infrastructure/receipts/canonical.js';
import {
  ModelNotSentError,
  ModelOutcomeUnknownError,
  ModelRejectedError,
  type ModelPort,
  type ModelReply,
  type QuotaObservation,
} from '../../application/ports.js';
import { parseMessagesReply, providerErrorCode } from '../messages/reply.js';
import { streamedReply } from '../messages/stream.js';
import {
  ReplyTooLargeError,
  deadline,
  discard,
  errorCode,
  interruptionCode,
  isJsonResponse,
  isStreamDeadline,
  notSentCodes,
  readBounded,
  streamDeadline,
  type StreamSettings,
} from '../messages/transport.js';

/** The Messages route of the Anthropic API (no endpoint override: the key only ever goes here). */
export const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
/**
 * The API version header, from the `claude-api` skill's raw-HTTP examples of 2026-12. `2026-10-21` removes `temperature`, `top_p`
 * and `top_k` from Messages requests (a request that sends one is a 400); this adapter sends none of them.
 */
export const ANTHROPIC_API_VERSION = '2026-10-21';
/** Models this adapter may be configured with (a closed list, as for MiniMax). Claude Sonnet 5.5, the Scroll writer and judge. */
export const ANTHROPIC_TEXT_MODELS = ['claude-sonnet-5-5'] as const;
export type AnthropicModel = (typeof ANTHROPIC_TEXT_MODELS)[number];

/**
 * The `model` a reply may carry for each configured model. The API documents `claude-sonnet-5-5` as a complete id (no date suffix), so
 * today the list holds the id itself. If the first real answer carries a resolved id, add that exact string here: a reply whose `model`
 * is not in the list is a conclusive, charged `MODEL_MISMATCH` (D-031), never matched by prefix.
 */
export const ANTHROPIC_RESPONSE_MODEL_IDS: Readonly<Record<AnthropicModel, readonly string[]>> = {
  'claude-sonnet-5-5': ['claude-sonnet-5-5'],
};

export interface AnthropicSettings {
  /** Console key (`sk-ant-…`). A credential: sent only in a header, never logged or stored. */
  readonly apiKey: string;
  readonly model: AnthropicModel;
  /** Whole-request deadline (connect, send, wait, read). */
  readonly requestTimeoutMs: number;
  /** Largest response body read; a larger 200 answer is recorded as unreadable, not parsed. */
  readonly maxReplyBytes: number;
  /**
   * Opt-in streaming (D-485): ask for `"stream": true` and read the answer from its events, under an idle limit and an overall ceiling
   * that replace `requestTimeoutMs`. Absent (the default), the call is one JSON body under `requestTimeoutMs`, as always.
   */
  readonly stream?: StreamSettings;
  /** Largest request body sent. The protected store's limit for a text port; a picture judge sends its pictures inline and sets more. */
  readonly maxRequestBytes: number;
}

const decoder = new TextDecoder('utf-8', { fatal: false });
const encoder = new TextEncoder();

/**
 * A role that does not name an effort gets `low`, as for MiniMax: thinking tokens count against `max_tokens`, so a role with a small
 * ceiling must not be left at the model's own default (`high`). The writer names `medium`.
 */
const DEFAULT_EFFORT = 'low';

/**
 * The Anthropic transport behind `ModelPort` (providers-and-secrets.md), for Claude Sonnet 5.5.
 *
 * - `encode`: canonical JSON (sorted keys) of `{model, max_tokens, system, messages, thinking, output_config}`: one user message of one
 *   text block, `thinking: {type: "adaptive"}` (the model's own default, written out; `budget_tokens` is a 400 on this model) and
 *   `output_config.effort` (the role's, else `low`). No tools, no sampling parameters, and no streaming unless the port is configured with `stream` (D-485: then `stream: true` is added and the answer read from its events, `messages/stream.ts`). Thinking blocks are dropped from the
 *   answer in `messages/reply.ts`; thinking tokens count against `max_tokens` and are part of the reported output tokens.
 * - `send`: exactly one `fetch` (no SDK, no retries, `redirect: "manual"`), one deadline over the whole exchange, a bounded body read.
 *   Mapping as for MiniMax: 200 → answer (or `unreadable`; a reply whose `model` is not one of the port's response ids is a conclusive
 *   `MODEL_MISMATCH` that still records the usage); 3xx/4xx/429/500/503/529 → `ModelRejectedError`; 502/504 → unknown; a refused
 *   connection, DNS or TLS failure → not sent; a timeout, reset or interrupted read after the request left → unknown. Error bodies are
 *   read (bounded) only for a sanitised `error.type`.
 * - `observeQuota`: the API has no quota endpoint, so `not_applicable` and no network call; a rate limit shows as `HTTP_429`.
 *
 * The key is sent only in the `x-api-key` header. Nothing here logs.
 */
export function makeAnthropicModelPort(settings: AnthropicSettings, fetchImpl: typeof fetch = fetch): ModelPort {
  if (!settings.apiKey.startsWith('sk-ant-') || settings.apiKey.startsWith('sk-ant-admin'))
    throw new Error('Anthropic: only a Console (sk-ant-) key is accepted, never an admin key');
  if (!(ANTHROPIC_TEXT_MODELS as readonly string[]).includes(settings.model))
    throw new Error('Anthropic: unsupported model');
  const responseIds = ANTHROPIC_RESPONSE_MODEL_IDS[settings.model];

  return {
    provider: 'anthropic',
    model: settings.model,
    encode(request) {
      return encoder.encode(
        canonicalJson({
          model: settings.model,
          max_tokens: request.maxOutputTokens,
          system: request.system,
          messages: [{ role: 'user', content: [{ type: 'text', text: request.user }] }],
          ...(settings.stream === undefined ? {} : { stream: true }),
          thinking: { type: 'adaptive' },
          output_config: { effort: request.effort ?? DEFAULT_EFFORT },
        }),
      );
    },

    observeQuota(): Promise<QuotaObservation> {
      return Promise.resolve({
        verdict: 'not_applicable',
        intervalRemainingPercent: null,
        weeklyRemainingPercent: null,
      });
    },

    async send(body, signal): Promise<ModelReply> {
      if (body.byteLength > settings.maxRequestBytes) throw new ModelNotSentError('REQUEST_TOO_LARGE');
      if (signal.aborted) throw new ModelNotSentError('ABORTED_BEFORE_DISPATCH');
      // Snapshot once: fetch sees the same bytes even if the caller mutates its array.
      const frozenBody = new Uint8Array(body);
      const limit =
        settings.stream === undefined
          ? deadline(signal, settings.requestTimeoutMs)
          : streamDeadline(signal, settings.stream);
      const uncertain = (fallback: string) => new ModelOutcomeUnknownError(interruptionCode(limit, fallback));
      try {
        let response: Response;
        try {
          response = await fetchImpl(ANTHROPIC_MESSAGES_URL, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(settings.stream === undefined ? {} : { accept: 'text/event-stream' }),
              'anthropic-version': ANTHROPIC_API_VERSION,
              'x-api-key': settings.apiKey,
            },
            body: frozenBody,
            redirect: 'manual',
            signal: limit.signal,
          });
        } catch (error) {
          const code = errorCode(error);
          if (!limit.timedOut() && !limit.callerAborted() && code !== undefined && notSentCodes.has(code))
            throw new ModelNotSentError(`NOT_CONNECTED_${code}`);
          throw uncertain(
            code === 'ECONNRESET' || code === 'UND_ERR_SOCKET' ? 'CONNECTION_RESET' : 'TRANSPORT_OUTCOME_UNKNOWN',
          );
        }

        const status = response.status;
        if (status !== 200) {
          let detail: string | undefined;
          if (status >= 400) {
            try {
              detail = providerErrorCode(JSON.parse(decoder.decode(await readBounded(response, 16_384))));
            } catch {
              detail = undefined;
            }
          } else await discard(response);
          const code = `HTTP_${String(status)}${detail === undefined ? '' : `_${detail}`}`;
          if (status === 502 || status === 504) throw new ModelOutcomeUnknownError(code);
          if (status >= 300 && status < 600) throw new ModelRejectedError(code);
          throw new ModelOutcomeUnknownError(code);
        }

        // A streamed call reads its events; a server that answered a plain JSON body anyway is read as it always was.
        if (isStreamDeadline(limit)) {
          limit.touch();
          if (!isJsonResponse(response))
            return await streamedReply(response, limit, {
              maxReplyBytes: settings.maxReplyBytes,
              expectedModel: responseIds,
            });
        }

        let bytes: Uint8Array;
        try {
          bytes = await readBounded(response, settings.maxReplyBytes);
        } catch (error) {
          if (error instanceof ReplyTooLargeError)
            return {
              usage: { inputTokens: null, outputTokens: null, reasoningTokens: null, cachedTokens: null },
              answer: { kind: 'unreadable', code: 'REPLY_TOO_LARGE' },
            };
          throw uncertain('BODY_READ_INTERRUPTED');
        }
        const parsed = parseMessagesReply(decoder.decode(bytes), responseIds);
        if (parsed.kind === 'rejected') throw new ModelRejectedError(parsed.code, parsed.usage);
        return parsed.reply;
      } finally {
        limit.dispose();
      }
    },
  };
}
