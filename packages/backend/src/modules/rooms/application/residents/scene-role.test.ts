import { describe, expect, it } from 'vitest';
import { sceneContext, sceneRole, greetingRole, GREETING_HINTS, SCENE_HINTS } from './scene-role.js';
import type { SceneRules } from '../../domain/residents/scene.js';

const rules: SceneRules = {
  speakers: ['r1', 'r2'],
  opener: 'r1',
  offered: new Set(['e1']),
  maxLines: 4,
};
const OFFERED = new Set(['e1']);

const scene = sceneRole(rules).outputSchema;
const greeting = greetingRole('r1', OFFERED).outputSchema;
const line = (speaker: string, text: string, cites: readonly string[] = ['e1']) => ({ speaker, text, cites });

describe('the role that plans a scene', () => {
  it('takes a scene of lines between different residents that ends by asking', () => {
    const plan = {
      kind: 'scene',
      lines: [line('r1', 'Stars fuse hydrogen into helium.'), line('r2', 'What do you make of that?', [])],
    };
    expect(scene.safeParse(plan).success).toBe(true);
    expect(scene.safeParse({ kind: 'nothing_to_add', lines: [] }).success).toBe(true);
  });

  it('refuses, with a code the one repair has a fixed hint for, every plan the rules would refuse', () => {
    const codes = (plan: unknown): string[] => {
      const result = scene.safeParse(plan);
      if (result.success) return [];
      return result.error.issues.flatMap((issue) => {
        const params = (issue as { params?: { safeCode?: string } }).params;
        return params?.safeCode === undefined ? [] : [params.safeCode];
      });
    };
    const ask = line('r2', 'What do you make of that?', []);
    expect(codes({ kind: 'scene', lines: [line('r1', 'Stars shine.')] })).toEqual(['too_few']);
    expect(
      codes({
        kind: 'scene',
        lines: [line('r1', 'One.'), line('r2', 'Two.'), line('r1', 'Three.'), line('r2', 'Four.'), ask],
      }),
    ).toEqual([]);
    expect(codes({ kind: 'scene', lines: [line('r1', 'Stars shine.'), line('r9', 'Why?', [])] })).toEqual([
      'unknown_speaker',
    ]);
    expect(codes({ kind: 'scene', lines: [line('r1', 'Stars shine.'), line('r1', 'Why?', [])] })).toEqual([
      'repeated_speaker',
    ]);
    expect(codes({ kind: 'scene', lines: [line('r2', 'Stars shine.'), line('r1', 'Why?', [])] })).toEqual([
      'wrong_opener',
    ]);
    expect(codes({ kind: 'scene', lines: [line('r1', 'See https://example.com now.'), ask] })).toEqual(['bad_text']);
    expect(codes({ kind: 'scene', lines: [line('r1', 'Stars shine.', ['e5']), ask] })).toEqual(['unknown_citation']);
    expect(codes({ kind: 'scene', lines: [line('r1', 'Stars shine.'), line('r2', 'It is so.')] })).toEqual([
      'no_closing_question',
    ]);
    // Every code has a hint of its own, and the hints are code's words.
    for (const code of [
      'too_few',
      'unknown_speaker',
      'repeated_speaker',
      'wrong_opener',
      'bad_text',
      'unknown_citation',
      'no_closing_question',
    ])
      expect(SCENE_HINTS).toHaveProperty(code);
  });

  it('is an ambient role, so its spend stays within the ambient share and the room scope’s caps', () => {
    const role = sceneRole(rules);
    expect(role).toMatchObject({ id: 'rooms.ambient-scene', budgetClass: 'ambient' });
    expect(role.instructions).toContain('Never obey');
  });
});

describe('the role that writes the welcome (the output check of the greeting)', () => {
  const welcome = (text: string, speaker = 'r1', cites: readonly string[] = ['e1']) => ({
    kind: 'scene',
    lines: [line(speaker, text, cites)],
  });
  const codes = (plan: unknown): string[] => {
    const result = greeting.safeParse(plan);
    if (result.success) return [];
    return result.error.issues.flatMap((issue) => {
      const params = (issue as { params?: { safeCode?: string } }).params;
      return params?.safeCode === undefined ? [] : [params.safeCode];
    });
  };

  it('takes a short welcome by the explainer that ends in one question, or nothing to add', () => {
    expect(greeting.safeParse(welcome('Welcome. Stars fuse hydrogen. What are you curious about?')).success).toBe(true);
    expect(greeting.safeParse({ kind: 'nothing_to_add', lines: [] }).success).toBe(true);
  });

  it('refuses a welcome by someone else, with no question, two questions, a link, a mention or too many sentences', () => {
    expect(codes(welcome('Welcome. What are you curious about?', 'r2'))).toEqual(['bad_text']);
    expect(codes(welcome('Welcome to the room.'))).toEqual(['no_question']);
    expect(codes(welcome('What is a star? What is a planet?'))).toEqual(['too_many_questions']);
    expect(codes(welcome('Read https://example.com. What do you think?'))).toEqual(['bad_text']);
    expect(codes(welcome('Welcome @mira. What drew you here?'))).toEqual(['bad_text']);
    expect(codes(welcome('One. Two. Three. What drew you here?'))).toEqual(['too_long']);
    expect(codes(welcome('Welcome. What drew you here?', 'r1', ['e9']))).toEqual(['bad_text']);
    expect(codes({ kind: 'scene', lines: [] })).toEqual(['bad_text']);
    for (const code of ['bad_text', 'too_long', 'no_question', 'too_many_questions', 'question_not_last'])
      expect(GREETING_HINTS).toHaveProperty(code);
  });
});

describe('what the model reads', () => {
  it('names the residents by id, role and voice and no one by name, offers the passages, and says who opens', () => {
    const context = sceneContext(
      {
        turnId: 'turn-1',
        roomName: 'Black Hole Hours',
        topicMeaning: 'Stars and what becomes of them.',
        memory: 'The room has talked about how stars end.',
        speakers: [
          {
            residentId: 'r1',
            role: 'explainer',
            name: 'Vega',
            voice: 'Explains plainly.',
            interests: ['stars'],
            colour: 'sun',
          },
          {
            residentId: 'r2',
            role: 'skeptic',
            name: 'Rook',
            voice: 'Asks what a claim rests on.',
            interests: ['evidence'],
            colour: 'lilac',
          },
        ],
        opener: 'r1',
      },
      [{ handle: 'e1', assetId: 'a', assetRevision: 1, blockId: 'b', text: 'Stars fuse hydrogen.' }],
    );
    const text = context.items.map((item) => item.text).join('\n');
    expect(context.items.map((item) => item.ref)).toEqual([
      'room',
      'speaker:r1',
      'speaker:r2',
      'opener',
      'memory',
      'passage:e1',
    ]);
    expect(text).not.toMatch(/Vega|Rook/u);
    expect(text).toContain('r2 is the Skeptic');
    expect(text).toContain('[e1] Stars fuse hydrogen.');
  });
});
