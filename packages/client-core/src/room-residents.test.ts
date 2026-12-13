import { describe, expect, it } from 'vitest';
import type { RoomMessage } from '@knowscroll/contracts';
import { asksAPersonIn, residentsWaiting, sceneQuietWords } from './room-residents';

const id = (n: number) => `0199b100-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const mira = { kind: 'person' as const, personId: id(1), handle: 'ci.mira', displayName: 'Mira' };
const vega = {
  kind: 'ai' as const,
  residentId: 'r1',
  role: 'explainer' as const,
  colour: 'amber' as const,
  name: 'Vega',
  label: 'AI · Explainer',
};
const rook = {
  kind: 'ai' as const,
  residentId: 'r2',
  role: 'skeptic' as const,
  colour: 'lilac' as const,
  name: 'Rook',
  label: 'AI · Skeptic',
};
const clock = (minutes: number) => new Date(Date.UTC(2026, 11, 12, 10, 0) + minutes * 60_000).toISOString();

const line = (
  sequence: number,
  author: typeof mira | typeof vega | typeof rook,
  minutes: number,
  extra: Record<string, unknown> = {},
): RoomMessage =>
  ({
    messageId: id(100 + sequence),
    sequence,
    status: 'available',
    author,
    recordedAt: clock(minutes),
    body: { kind: 'text', text: `line ${String(sequence)}` },
    ...extra,
  }) satisfies RoomMessage;
const scene = (sequence: number, author: typeof vega | typeof rook, minutes: number) =>
  line(sequence, author, minutes, { suggestion: 'conversation', trigger: 'scene' });
const closing = (sequence: number, minutes: number) =>
  line(sequence, rook, minutes, {
    suggestion: 'conversation',
    trigger: 'scene',
    mentions: [{ kind: 'person', person: mira, start: 0, length: 5 }],
    mentionsYou: true,
  });

describe('a scene that asks a person in', () => {
  it('is the scene line that names a person, and no other message', () => {
    expect(asksAPersonIn(closing(4, 6))).toBe(true);
    expect(asksAPersonIn(scene(3, vega, 6))).toBe(false);
    // A resident that answered a mention of a person but was not a scene's line.
    expect(asksAPersonIn(line(5, rook, 6, { mentions: [{ kind: 'person', person: mira, start: 0, length: 5 }] }))).toBe(
      false,
    );
    expect(asksAPersonIn(line(6, mira, 6))).toBe(false);
    expect(asksAPersonIn({ messageId: id(9), sequence: 9, status: 'muted' })).toBe(false);
  });
});

describe('residents waiting for a person', () => {
  it('holds from the last line of a scene until a person speaks', () => {
    const lines = [line(1, mira, 0), scene(2, vega, 6), scene(3, rook, 7), closing(4, 8)];
    expect(residentsWaiting(lines)).toBe(true);
    expect(residentsWaiting([...lines, line(5, mira, 9)])).toBe(false);
  });

  it('does not hold in the middle of a scene, in a room with no scene or in an empty one', () => {
    expect(residentsWaiting([line(1, mira, 0), scene(2, vega, 6)])).toBe(false);
    expect(residentsWaiting([line(1, mira, 0), line(2, vega, 2)])).toBe(false);
    expect(residentsWaiting([])).toBe(false);
  });

  it('looks past a message this reader is not shown, and reads the newest shown one', () => {
    const lines = [line(1, mira, 0), closing(4, 8), { messageId: id(7), sequence: 5, status: 'muted' } as RoomMessage];
    expect(residentsWaiting(lines)).toBe(true);
  });
});

describe('how long a room was quiet before a scene', () => {
  const lines = [line(1, mira, 0), scene(2, vega, 6), scene(3, rook, 7), closing(4, 8)];

  it('says it above the first line of a scene, from the last person who wrote', () => {
    expect(sceneQuietWords(lines, 1)).toBe('Quiet for 6 minutes');
  });

  it('says nothing above the other lines of the scene, or above a person', () => {
    expect(sceneQuietWords(lines, 0)).toBeUndefined();
    expect(sceneQuietWords(lines, 2)).toBeUndefined();
    expect(sceneQuietWords(lines, 3)).toBeUndefined();
  });

  it('counts in hours once it is long, says one minute once, and skips a scene with no person above it', () => {
    expect(sceneQuietWords([line(1, mira, 0), scene(2, vega, 1)], 1)).toBe('Quiet for 1 minute');
    expect(sceneQuietWords([line(1, mira, 0), scene(2, vega, 150)], 1)).toBe('Quiet for 2 hours');
    expect(sceneQuietWords([scene(2, vega, 150)], 0)).toBeUndefined();
  });
});
