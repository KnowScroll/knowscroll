/**
 * Test fixtures for streamed Messages answers: server-sent events shaped like the documented Anthropic streaming reference
 * (`message_start`, `content_block_start`, `content_block_delta`, `content_block_stop`, `message_delta`, `message_stop`, `ping`, `error`).
 * Nothing here is provider output.
 */

const encoder = new TextEncoder();

export function sseEvent(type: string, data: unknown): string {
  return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
}

export function messageStart(
  model: string,
  usage: Record<string, unknown> = { input_tokens: 20, output_tokens: 1 },
): string {
  return sseEvent('message_start', {
    type: 'message_start',
    message: {
      id: 'msg_fixture_stream_01',
      type: 'message',
      role: 'assistant',
      model,
      content: [],
      stop_reason: null,
      usage,
    },
  });
}

export const ping = (): string => sseEvent('ping', { type: 'ping' });

export function textBlock(index: number, pieces: readonly string[]): string[] {
  return [
    sseEvent('content_block_start', { type: 'content_block_start', index, content_block: { type: 'text', text: '' } }),
    ...pieces.map((text) =>
      sseEvent('content_block_delta', { type: 'content_block_delta', index, delta: { type: 'text_delta', text } }),
    ),
    sseEvent('content_block_stop', { type: 'content_block_stop', index }),
  ];
}

export function thinkingBlock(index: number, pieces: readonly string[]): string[] {
  return [
    sseEvent('content_block_start', {
      type: 'content_block_start',
      index,
      content_block: { type: 'thinking', thinking: '' },
    }),
    ...pieces.map((thinking) =>
      sseEvent('content_block_delta', {
        type: 'content_block_delta',
        index,
        delta: { type: 'thinking_delta', thinking },
      }),
    ),
    sseEvent('content_block_delta', {
      type: 'content_block_delta',
      index,
      delta: { type: 'signature_delta', signature: 'sig' },
    }),
    sseEvent('content_block_stop', { type: 'content_block_stop', index }),
  ];
}

export function messageEnd(stopReason: string, outputTokens: number): string[] {
  return [
    sseEvent('message_delta', {
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: outputTokens },
    }),
    sseEvent('message_stop', { type: 'message_stop' }),
  ];
}

/** A whole normal answer: start, one thinking block, one text block in pieces, end. */
export function answerEvents(
  model: string,
  pieces: readonly string[],
  options: { readonly stopReason?: string; readonly outputTokens?: number } = {},
): string[] {
  return [
    messageStart(model),
    ping(),
    ...thinkingBlock(0, ['Let me ', 'think.']),
    ...textBlock(1, pieces),
    ...messageEnd(options.stopReason ?? 'end_turn', options.outputTokens ?? 42),
  ];
}

const sseHeaders = { 'content-type': 'text/event-stream' };

/** A response whose whole body is these chunks, delivered at once. */
export function sseResponse(chunks: readonly string[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: sseHeaders });
}

/** A response whose body the test feeds, so fake timers decide when an event arrives. */
export function controlledSse(): {
  readonly response: Response;
  push(chunk: string): void;
  end(): void;
  fail(error: Error): void;
} {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  // A reader that has finished (a `message_stop`, a limit that fired) cancels the body; a later push is then a no-op, as on a closed socket.
  const quietly = (action: () => void) => {
    try {
      action();
    } catch {
      // The body is closed already.
    }
  };
  return {
    response: new Response(body, { status: 200, headers: sseHeaders }),
    push: (chunk) => {
      quietly(() => controller?.enqueue(encoder.encode(chunk)));
    },
    end: () => {
      quietly(() => controller?.close());
    },
    fail: (error) => {
      quietly(() => controller?.error(error));
    },
  };
}
