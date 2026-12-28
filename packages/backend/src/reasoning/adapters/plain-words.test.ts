import { describe, expect, it } from 'vitest';
import { sha256Hex } from './recording.js';
import { MAX_PICTURE_REQUEST_BYTES, withPictures } from './anthropic/pictures.js';
import { makeMiniMaxModelPort } from './minimax/minimax-model.js';
import { askingInPlainWords } from './plain-words.js';

/** CI fixtures: bytes that are no picture, a fake `fetch`, no network and no provider. */
const question = { system: 'Say what you see.', user: 'Look at these pictures.' };
const bytes = new Uint8Array([255, 216, 255, 1]);

function eye(answer: string) {
  const sent: string[] = [];
  const fakeFetch = ((_url: string, init?: RequestInit) => {
    sent.push(new TextDecoder().decode(init?.body as Uint8Array));
    return Promise.resolve(
      new Response(
        JSON.stringify({
          id: 'msg_fixture',
          model: 'MiniMax-M3',
          content: [{ type: 'text', text: answer }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
      ),
    );
  }) as unknown as typeof fetch;
  const inner = makeMiniMaxModelPort(
    {
      apiKey: 'sk-cp-FIXTUREfixtureFIXTURE',
      model: 'MiniMax-M3',
      requestTimeoutMs: 1_000,
      quotaTimeoutMs: 1_000,
      quotaFloorPercent: 25,
      maxReplyBytes: 4_096,
      maxRequestBytes: MAX_PICTURE_REQUEST_BYTES,
    },
    fakeFetch,
  );
  const shown = withPictures(inner, [{ mediaType: 'image/jpeg', bytes, label: 'Picture p3:' }]);
  return { port: askingInPlainWords(shown, question), sent };
}

const framed = { system: 'the frame', user: 'the frame around it', maxOutputTokens: 512 };

describe('asking in plain words', () => {
  it('sends the question as it stands, each picture after its name, and no thinking', async () => {
    const { port, sent } = eye('p3 | a ship | nothing');
    await port.send(port.encode(framed), new AbortController().signal);
    const body = JSON.parse(sent[0] ?? '') as { system: string; thinking: unknown; messages: { content: unknown[] }[] };
    expect(body.system).toBe(question.system);
    expect(body.thinking).toEqual({ type: 'disabled' });
    expect(body.messages[0]?.content).toEqual([
      { type: 'text', text: 'Picture p3:' },
      {
        type: 'image',
        source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(bytes).toString('base64') },
      },
      { type: 'text', text: question.user },
    ]);
  });

  it('keeps the picture by its hash, and hands the words on as an object', async () => {
    const { port } = eye('p3 | a "ship" | nothing');
    const kept = port.encode(framed);
    expect(new TextDecoder().decode(kept)).toContain(sha256Hex(bytes));
    const { answer } = await port.send(kept, new AbortController().signal);
    expect(answer).toMatchObject({ kind: 'text', text: JSON.stringify({ text: 'p3 | a "ship" | nothing' }) });
  });
});
