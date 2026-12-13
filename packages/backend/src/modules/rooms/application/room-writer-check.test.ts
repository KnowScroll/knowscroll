import { describe, expect, it } from 'vitest';
import { RESIDENT_COLOURS } from '@knowscroll/contracts';
import { checkRoomDraft, roomWriterSchema, type RoomDraft } from './room-writer-check.js';

const draft = (changes: Partial<RoomDraft> = {}): RoomDraft => ({
  name: 'Black Hole Hours',
  description: 'A quiet room for people who keep coming back to black holes.',
  look: {
    palette: { ground: 'midnight', accent: 'sun', ink: 'cream' },
    emblem: { frame: 'circle', glyph: 'ringed-planet' },
    motif: 'star-field',
    motion: 'twinkle',
    cast: { explainer: 'star', skeptic: 'hourglass' },
  },
  residents: [
    {
      role: 'explainer',
      name: 'Vega',
      voice: 'Explains plainly, one clear example at a time.',
      interests: ['Plain explanations', 'Where an idea comes from'],
      colour: 'mint',
    },
    {
      role: 'skeptic',
      name: 'Rook',
      voice: 'Pushes back politely when a claim goes too far.',
      interests: ['Strong claims'],
      colour: 'coral',
    },
  ],
  ...changes,
});
const facts = { memberHandles: ['mira-7', 'ravi-2'], memberWords: ['mira-7', 'ravi-2', 'Mira Sen', 'Ravi'] };
const problemOf = (value: RoomDraft) => {
  const checked = checkRoomDraft(value, facts);
  return checked.ok ? undefined : checked.problem;
};

describe('a written room', () => {
  it('is accepted when every word passes, and its residents get their IDs from code', () => {
    const checked = checkRoomDraft(draft(), facts);
    expect(checked.ok && checked.room.cast.map((member) => member.residentId)).toEqual(['r1', 'r2']);
    expect(checked.ok && checked.room.kit.version).toBeDefined();
  });

  it('keeps the name between one and forty characters with no link, @ or line break', () => {
    expect(problemOf(draft({ name: '' }))).toBe('name_length');
    expect(problemOf(draft({ name: 'x'.repeat(41) }))).toBe('name_length');
    expect(checkRoomDraft(draft({ name: 'x'.repeat(40) }), facts).ok).toBe(true);
    expect(problemOf(draft({ name: 'See https://example.com' }))).toBe('name_chars');
    expect(problemOf(draft({ name: '@everyone' }))).toBe('name_chars');
    expect(problemOf(draft({ name: 'Two\nlines' }))).toBe('name_chars');
  });

  it('keeps the description to one sentence of at most 140 characters', () => {
    expect(problemOf(draft({ description: '' }))).toBe('description_length');
    expect(problemOf(draft({ description: `${'a'.repeat(140)}` }))).toBeUndefined();
    expect(problemOf(draft({ description: 'a'.repeat(141) }))).toBe('description_length');
    expect(problemOf(draft({ description: 'One idea. Another idea.' }))).toBe('description_sentences');
  });

  it('holds no personal data: no link, address, number to call or word that names a member', () => {
    for (const description of [
      'Read more at www.example.com today.',
      'Write to mira@example.com about it.',
      'Call 555 0143 7788 any time.',
      'A room for @someone and friends.',
    ])
      expect(problemOf(draft({ description }))).toBe('description_chars');
    expect(problemOf(draft({ description: 'A room that Mira Sen would like.' }))).toBe('personal_data');
    expect(problemOf(draft({ name: 'Ravi and friends' }))).toBe('personal_data');
    expect(problemOf(draft({ description: 'mira-7 started this one.' }))).toBe('personal_data');
  });

  it('refuses a palette that does not read, as the kit does', () => {
    expect(
      problemOf(draft({ look: { ...draft().look, palette: { ground: 'midnight', accent: 'sun', ink: 'soot' } } })),
    ).toBe('ink_contrast');
  });

  it('refuses a cast the cast check refuses, by that check’s word', () => {
    expect(problemOf(draft({ residents: draft().residents.slice(0, 1) }))).toBe('too_few');
    expect(problemOf(draft({ residents: [draft().residents[1]!, draft().residents[1]!] }))).toBe('repeated_role');
    expect(problemOf(draft({ residents: draft().residents.map((r) => ({ ...r, name: 'mira-7' })) }))).toBe('bad_name');
    expect(
      problemOf(draft({ residents: draft().residents.map((r, at) => ({ ...r, name: at === 0 ? 'Ravi' : 'Rook' })) })),
    ).toBe('personal_data');
  });
});

describe('what the model may answer', () => {
  it('names a fixed hint for every refusal and never echoes what it wrote', () => {
    const schema = roomWriterSchema(facts);
    const parsed = schema.safeParse(draft({ name: 'x'.repeat(50) }));
    expect(parsed.success).toBe(false);
    const issue = !parsed.success ? (parsed.error.issues[0] as { params?: { safeCode?: string } }) : undefined;
    expect(issue?.params?.safeCode).toBe('name_length');
    expect(schema.safeParse({ ...draft(), extra: 1 }).success).toBe(false);
    expect(RESIDENT_COLOURS).toContain('mint');
  });
});
