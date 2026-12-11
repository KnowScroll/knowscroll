import { describe, expect, it } from 'vitest';
import { ModelNotSentError } from '../../application/ports.js';
import { sha256Hex } from '../recording.js';
import { makeAnthropicModelPort, type AnthropicSettings } from './anthropic-model.js';
import { MAX_PICTURE_BYTES, MAX_PICTURES, withPictures, type PictureAttachment } from './pictures.js';

/** CI fixtures: bytes that are not real images, a fake `fetch`, no network and no provider. */
const settings: AnthropicSettings = {
  apiKey: 'sk-ant-FIXTUREfixtureFIXTUREfixture0000',
  model: 'claude-sonnet-5-5',
  requestTimeoutMs: 1_000,
  maxReplyBytes: 4_096,
  maxRequestBytes: 1_000_000,
};
const first: PictureAttachment = { mediaType: 'image/png', bytes: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) };
const second: PictureAttachment = { mediaType: 'image/jpeg', bytes: new Uint8Array([255, 216, 255, 9, 8, 7, 6]) };
const request = { system: 'judge instructions', user: 'is it good?', maxOutputTokens: 512, effort: 'high' as const };
const signal = () => new AbortController().signal;
const decode = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

const okBody = JSON.stringify({
  id: 'msg_fixture_judge',
  model: 'claude-sonnet-5-5',
  content: [{ type: 'text', text: '{"text": "fine"}' }],
  stop_reason: 'end_turn',
  usage: { input_tokens: 1_700, output_tokens: 40 },
});

function portOver(pictures: readonly PictureAttachment[]) {
  const calls: RequestInit[] = [];
  const impl = ((_url: string, init?: RequestInit) => {
    calls.push(init ?? {});
    return Promise.resolve(new Response(okBody));
  }) as unknown as typeof fetch;
  return { port: withPictures(makeAnthropicModelPort(settings, impl), pictures), calls };
}

describe('showing the model pictures through the shared transport', () => {
  it('stores and hashes the pictures by SHA-256 in front of the text, in order, never their pixels', () => {
    const { port } = portOver([first, second]);
    const stored = decode(port.encode(request));
    const body = JSON.parse(stored) as { messages: { content: Record<string, unknown>[] }[]; model: string };
    expect(body.model).toBe('claude-sonnet-5-5');
    expect(body.messages[0]?.content).toEqual([
      { type: 'picture-ref', sha256: sha256Hex(first.bytes), media_type: 'image/png', bytes: 7 },
      { type: 'picture-ref', sha256: sha256Hex(second.bytes), media_type: 'image/jpeg', bytes: 7 },
      { type: 'text', text: 'is it good?' },
    ]);
    expect(stored).not.toContain(Buffer.from(first.bytes).toString('base64'));
    // Deterministic: the same pictures and text are the same bytes, so a redelivery has the same request hash.
    expect(decode(portOver([first, second]).port.encode({ ...request }))).toBe(stored);
    // Another order of pictures is another request.
    expect(decode(portOver([second, first]).port.encode(request))).not.toBe(stored);
  });

  it('sends the real image blocks before the text, in one request, with no reference left on the wire', async () => {
    const { port, calls } = portOver([first, second]);
    const reply = await port.send(port.encode(request), signal());
    expect(calls).toHaveLength(1);
    const wire = JSON.parse(decode(calls[0]?.body as Uint8Array)) as {
      messages: { role: string; content: Record<string, unknown>[] }[];
      thinking: unknown;
      output_config: unknown;
    };
    expect(wire.messages[0]?.content).toEqual([
      {
        type: 'image',
        source: { type: 'base64', media_type: 'image/png', data: Buffer.from(first.bytes).toString('base64') },
      },
      {
        type: 'image',
        source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(second.bytes).toString('base64') },
      },
      { type: 'text', text: 'is it good?' },
    ]);
    expect(decode(calls[0]?.body as Uint8Array)).not.toContain('picture-ref');
    expect(wire.thinking).toEqual({ type: 'adaptive' });
    expect(wire.output_config).toEqual({ effort: 'high' });
    expect(reply).toMatchObject({
      answer: { kind: 'text', text: '{"text": "fine"}', stop: 'end' },
      usage: { inputTokens: 1_700, outputTokens: 40 },
    });
  });

  it('does not send, and charges nothing, for a request that names a picture this port does not hold', async () => {
    const { port: other } = portOver([first, second]);
    const { port, calls } = portOver([first]);
    const error = await port.send(other.encode(request), signal()).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ModelNotSentError);
    expect((error as ModelNotSentError).code).toBe('PICTURE_MISSING');
    expect(calls).toHaveLength(0);
    const garbled = await port.send(new Uint8Array([1, 2, 3]), signal()).catch((caught: unknown) => caught);
    expect((garbled as ModelNotSentError).code).toBe('REQUEST_NOT_JSON');
    expect(calls).toHaveLength(0);
  });

  it('refuses a set of pictures it should not carry, at construction', () => {
    const { port } = portOver([first]);
    expect(() => withPictures(port, [])).toThrow('one to eight');
    expect(() =>
      withPictures(
        port,
        Array.from({ length: MAX_PICTURES + 1 }, () => first),
      ),
    ).toThrow('one to eight');
    expect(() => withPictures(port, [{ mediaType: 'image/png', bytes: new Uint8Array() }])).toThrow(
      'empty or too large',
    );
    expect(() =>
      withPictures(port, [{ mediaType: 'image/png', bytes: new Uint8Array(MAX_PICTURE_BYTES + 1) }]),
    ).toThrow('empty or too large');
    expect(() =>
      withPictures(port, [{ mediaType: 'image/gif' as PictureAttachment['mediaType'], bytes: first.bytes }]),
    ).toThrow('unsupported picture type');
  });

  it('keeps the provider, the model and the no-quota answer of the port it wraps', async () => {
    const { port } = portOver([first]);
    expect(port.provider).toBe('anthropic');
    expect(port.model).toBe('claude-sonnet-5-5');
    expect(await port.observeQuota(signal())).toMatchObject({ verdict: 'not_applicable' });
  });
});
