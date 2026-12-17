import { describe, expect, it, vi } from 'vitest';
import { createChatHistory, type ChatHistoryState } from './chat-history';

interface Message {
  readonly sequence: number;
  readonly status: 'available' | 'unavailable';
  readonly version: number;
}
const LIMIT = 30;

/** A chat of `count` messages on a labelled in-memory server, whose answers can be held back. */
function chat(count: number) {
  let version = 1;
  const stored = new Map<number, Message>();
  const put = (sequence: number, status: Message['status'] = 'available') =>
    stored.set(sequence, { sequence, status, version: version++ });
  for (let n = 1; n <= count; n++) put(n);
  const before = (sequence: number) =>
    [...stored.values()].filter((message) => message.sequence < sequence).sort((a, b) => a.sequence - b.sequence);
  const history = (messages: readonly Message[]) =>
    messages[0] !== undefined && messages[0].sequence > 1
      ? { kind: 'more' as const, cursor: String(messages[0].sequence) }
      : { kind: 'end' as const };
  const waiting: (() => void)[] = [];
  const server = {
    asked: [] as string[],
    slow: false,
    status: 'ready' as 'ready' | 'unavailable' | 'refresh_required',
    broken: false,
    put,
    release: () => waiting.splice(0).forEach((go) => go()),
    releaseFirst: () => waiting.shift()?.(),
    page: async (cursor: string) => {
      server.asked.push(cursor);
      const messages = before(Number(cursor)).slice(-LIMIT);
      const { status, broken } = server;
      if (server.slow) await new Promise<void>((go) => waiting.push(go));
      if (broken) throw new Error('network');
      if (status !== 'ready') return { status };
      return {
        status,
        messages,
        continuation: history(messages),
        ...(Number(cursor) > stored.size ? {} : { newer: String(Number(cursor) + LIMIT) }),
      };
    },
    newest: () => {
      const messages = before(Number.MAX_SAFE_INTEGER).slice(-LIMIT);
      return { messages, history: history(messages) };
    },
  };
  let state: ChatHistoryState<Message> | undefined;
  const refused = vi.fn();
  const failed = vi.fn();
  const held = createChatHistory<Message>({
    page: server.page,
    changed: (next) => (state = next),
    unavailable: refused,
    failed,
  });
  const ranges = () => {
    const found: [number, number][] = [];
    for (const { sequence } of state!.messages) {
      const last = found.at(-1);
      if (last?.[1] === sequence - 1) last[1] = sequence;
      else found.push([sequence, sequence]);
    }
    return found;
  };
  return { server, held, state: () => state!, ranges, refused, failed };
}
/** The place a search gives for a message: fifteen messages after it are on the page as well. */
const around = (sequence: number) => String(sequence + 16);

describe('reading a chat’s history', () => {
  it('opens a place far back, and fills the hole before the newest messages page by page', async () => {
    const { server, held, state, ranges } = chat(200);
    held.read(server.newest());
    expect(ranges()).toEqual([[171, 200]]);
    expect(await held.openAt(100, around(100))).toBe(true);
    expect(ranges()).toEqual([
      [86, 115],
      [171, 200],
    ]);
    expect(state().gap).toMatchObject({ after: 115, before: 171 });
    await held.between();
    expect(state().gap).toMatchObject({ after: 145, before: 171 });
    await held.between();
    expect(state().gap).toBeUndefined();
    expect(ranges()).toEqual([[86, 200]]);
    await held.older();
    expect(ranges()).toEqual([[56, 200]]);
    expect(state().hasOlder).toBe(true);
  });

  it('asks for nothing when the message is there already', async () => {
    const { server, held } = chat(200);
    held.read(server.newest());
    expect(await held.openAt(180, around(180))).toBe(true);
    await held.openAt(100, around(100));
    expect(await held.openAt(90, around(90))).toBe(true);
    expect(server.asked).toEqual([around(100)]);
  });

  it('says that it is on its way, and asks once however often it is pressed', async () => {
    const { server, held, state } = chat(200);
    held.read(server.newest());
    await held.openAt(100, around(100));
    server.slow = true;
    const first = held.between();
    void held.between();
    expect(state().loadingBetween).toBe(true);
    const older = held.older();
    void held.older();
    expect(state().loadingOlder).toBe(true);
    expect(server.asked).toHaveLength(3);
    server.release();
    await Promise.all([first, older]);
    expect(state()).toMatchObject({ loadingBetween: false, loadingOlder: false });
  });

  it('drops a page that belongs to a place that was left meanwhile', async () => {
    const { server, held, ranges, state } = chat(400);
    held.read(server.newest());
    server.slow = true;
    const older = held.older();
    const opening = held.openAt(100, around(100));
    server.release();
    await Promise.all([older, opening]);
    // Whichever came first, there is one hole and no loose piece.
    expect(ranges().length).toBeLessThanOrEqual(2);
    expect(ranges()[0]![0]).toBe(86);
    expect(state().loadingOlder).toBe(false);

    const between = held.between();
    held.startOver(server.newest());
    server.release();
    await between;
    expect(ranges()).toEqual([[371, 400]]);
    expect(state().gap).toBeUndefined();
  });

  it('goes to the message that was asked for last, whichever answer comes first', async () => {
    const { server, held, ranges } = chat(400);
    held.read(server.newest());
    server.slow = true;
    const first = held.openAt(100, around(100));
    const second = held.openAt(250, around(250));
    server.releaseFirst();
    await first;
    server.release();
    expect(await second).toBe(true);
    expect(ranges()[0]).toEqual([236, 265]);
  });

  it('asks once more when the chat started over while the message was on its way', async () => {
    const { server, held, ranges } = chat(400);
    held.read(server.newest());
    server.slow = true;
    const opening = held.openAt(100, around(100));
    held.startOver(server.newest());
    server.slow = false;
    server.release();
    expect(await opening).toBe(true);
    expect(ranges()[0]).toEqual([86, 115]);
    expect(server.asked).toHaveLength(2);
  });

  it('keeps what was read meanwhile when that has the message already', async () => {
    const { server, held, state, ranges } = chat(80);
    held.read(server.newest());
    server.slow = true;
    const opening = held.openAt(40, around(40));
    server.slow = false;
    await held.older();
    await held.older();
    server.release();
    expect(await opening).toBe(true);
    expect(ranges()).toEqual([[1, 80]]);
    expect(state().hasOlder).toBe(false);
  });

  it('is told when a message can’t be found, and when the chat can’t be read', async () => {
    const gone = chat(200);
    gone.held.read(gone.server.newest());
    expect(await gone.held.openAt(500, '40')).toBe(true);
    expect(gone.server.asked).toEqual([]);
    gone.server.status = 'refresh_required';
    expect(await gone.held.openAt(100, 'of another chat')).toBe(false);
    expect(gone.refused).not.toHaveBeenCalled();
    gone.server.status = 'unavailable';
    expect(await gone.held.openAt(100, around(100))).toBe(false);
    expect(gone.refused).toHaveBeenCalledOnce();

    const lost = chat(200);
    lost.held.read(lost.server.newest());
    lost.server.broken = true;
    expect(await lost.held.openAt(100, around(100))).toBe(false);
    await lost.held.older();
    expect(lost.failed).toHaveBeenCalledTimes(2);
    expect(lost.state()).toMatchObject({ loadingOlder: false, hasOlder: true });
  });

  it('can read one held message again, with the page it came on', async () => {
    const { server, held, state } = chat(200);
    const version = (sequence: number) => state().messages.find((message) => message.sequence === sequence)?.version;
    held.read(server.newest());
    await held.openAt(100, around(100));
    await held.older();
    server.put(70);
    const before = version(70);
    expect(await held.again(70)).toBe(true);
    expect(version(70)).not.toBe(before);
    expect(server.asked.at(-1)).toBe('86');
    // One of the newest came with the chat itself, so there is no page to read again.
    expect(await held.again(190)).toBe(false);
    server.broken = true;
    expect(await held.again(70)).toBe(false);
  });

  it('says whether it holds more than the answer it was just given', () => {
    const { server, held } = chat(40);
    expect(held.read(server.newest())).toBe(false);
    server.put(41);
    expect(held.read(server.newest())).toBe(true);
    held.startOver(server.newest());
    expect(held.read(server.newest())).toBe(false);
  });
});
