# MiniMax transport

The adapter sends one bounded Anthropic-compatible messages request per attempt and reads one reply. The reply parser and the
transport helpers (bounded read, deadline, not-sent codes) are shared with the Anthropic transport and live in `../messages/`.
It has no tools, no retries and no second request: the attempt ledger, not the transport, decides
whether anything is ever sent again.

- **Models:** `MiniMax-M3.1-Flash` (Scroll writing, D-031), `MiniMax-M3`, `MiniMax-M2.7`,
  `MiniMax-M2.7-highspeed`. A name outside the list is served by another model without an error, so
  every reply's `model` must equal the configured one; a mismatch is a conclusive `MODEL_MISMATCH`
  failure that still records the reported usage.
- **Thinking:** `MiniMax-M3.1-Flash` is sent `thinking: {type: "adaptive"}`; it refuses `disabled`
  (HTTP 400, code 2013). `MiniMax-M3` is sent `disabled`, the one value verified for it; the
  M2.7 models are sent no `thinking` parameter, because none was verified. A role's `effort` becomes
  `output_config.effort` for the adaptive model, `low` when the role names none: left at the
  provider default, thinking can use the whole token budget (a reply that thinks for 15,000 tokens
  and never answers was observed), while `medium` uses a few thousand and `low` tens. Thinking tokens count against `max_tokens` and are recorded as
  reasoning tokens (`output_tokens_details.thinking_tokens`).
- **Answer:** the joined `text` blocks. `thinking` blocks and a leading `<think>…</think>` are
  dropped, and only there. A reply cut off while thinking is a truncated answer, not an unreadable one.
- **Unreadable replies** (not JSON, no text) carry the bounded raw body so production diagnostics can
  show what arrived; the ledger redacts and bounds it again before storing it.
- **Quota:** one observation before every attempt (`GET /v1/token_plan/remains`), judged against a
  floor (`KS_MINIMAX_QUOTA_FLOOR_PERCENT`).

## The image transport (`minimax-image.ts`, v3 R-4, D-166)

`makeMiniMaxImagePort` sends one `POST https://api.minimax.io/v1/image_generation` per attempt with `image-01`, the wide band ratio (21:9) and the
picture inline (`response_format: base64`), so no second request fetches an address. It shares the text transport's rules (`transport.ts`): one
`fetch`, no retry, `redirect: "manual"`, one deadline over the exchange, a bounded read, the key only in a header, and the same token-plan key
(`sk-cp-`). Mapping: a refused connection, DNS or TLS failure means **nothing was sent**; only the refusals MiniMax documents as coming before an
image is made, provider status 1002, 1004, 1008, 1026, 2013 and 2049 and HTTP 400, 401, 403, 404, 413, 422 and 429, are **conclusive and count
nothing**. Everything else may have been billed and is **unknown** (charged, never resent by the caller): any other non-zero status, HTTP 408, every
5xx and any other non-200 status, a timeout, a reset, an interrupted read, a reply that cannot be read, a success with no image, and
`failed_count` above zero (images blocked by content safety after generation); a picture whose first bytes are not a
JPEG, PNG or WebP is `unusable` (it was produced, so it is paid for). The type is read from the bytes, never from a header or a name.
Whether a token-plan key may call this route is not documented; the first real call decides.

The structured-output carriers that earlier recipes used (`submit_output`, a JSON string inside a
tool call) are gone. A model that writes a long nested JSON document inside an escaped string loses
track of quotes and brackets; plain text JSON from a flat, forgiving authoring shape worked
(`modules/content/production/README.md`).

## Follow a transport failure

The reasoning harness calls this adapter after ledger admission. The adapter must distinguish a
request it can prove was not sent from an uncertain outcome after dispatch. It returns bounded
usage or a typed failure; it cannot authorize a new paid request. Read the parent
[attempt lifecycle](../../README.md) before changing that classification.

From the root, run
`pnpm --filter @knowscroll/backend exec vitest run src/reasoning/adapters/minimax`.
The tests use authored HTTP replies and make no provider call. Model names, thinking settings and
usage mapping above describe this implementation; a real provider change needs separate evidence.
