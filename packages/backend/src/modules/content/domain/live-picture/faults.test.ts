import { describe, expect, it } from 'vitest';
import { clip, countByKind, faultsOfProgramCheck, MAX_REPAIR_LINES, repairLines, type Fault } from './faults.js';

const fault = (kind: Fault['kind'], text: string, scheme?: Fault['scheme'], state?: number, offset = 0): Fault => ({
  kind,
  text,
  ...(scheme === undefined ? {} : { scheme }),
  ...(state === undefined ? {} : { place: { state, offset } }),
});
/** The states a paragraph sets: 0, 1 and 3; state 2 is reached with a control. */
const PARAGRAPHS: ReadonlySet<number> = new Set([0, 1, 3]);

describe('the lines a repair sends back', () => {
  it('says each fault once with every place it was seen, light and dark together, as the prototype did', () => {
    const lines = repairLines(
      [
        fault('text/text', 'text/text: "A" over "B"', 'light', 1),
        fault('text/text', 'text/text: "A" over "B"', 'dark', 1),
        fault('text/text', 'text/text: "A" over "B"', 'light', 3, 0.25),
        fault('outside', 'outside: "C"', 'light', 2),
        fault('timeout', 'timeout: the program did not finish building its drawing within 2 seconds'),
      ],
      PARAGRAPHS,
    );
    expect(lines.split('\n')).toEqual([
      '- text/text: "A" over "B" (paragraph 2, paragraph 4 (+0.25))',
      '- outside: "C" (step 3)',
      '- timeout: the program did not finish building its drawing within 2 seconds (always)',
    ]);
  });

  it('keeps at most 30 lines, the first faults first', () => {
    const many = Array.from({ length: 40 }, (_, index) =>
      fault('small', `small: "w${String(index)}" 11.0 px`, 'light', 0),
    );
    const lines = repairLines(many, PARAGRAPHS).split('\n');
    expect(lines).toHaveLength(MAX_REPAIR_LINES);
    expect(lines[0]).toContain('"w0"');
    expect(lines.at(-1)).toContain('"w29"');
  });

  it('is empty for no faults, and counts faults by kind', () => {
    expect(repairLines([], PARAGRAPHS)).toBe('');
    expect(countByKind([fault('error', 'error: x'), fault('error', 'error: y'), fault('static', 'static: z')])).toEqual(
      { error: 2, static: 1 },
    );
  });

  it('turns the store-time check’s reasons into faults a writer can act on, and cuts a long piece of the program’s own text', () => {
    expect(faultsOfProgramCheck(['uses fetch (line 3)'])).toEqual([
      { kind: 'program-check', text: 'program check: uses fetch (line 3)' },
    ]);
    expect(clip('a\n  b   c')).toBe('a b c');
    expect(clip('x'.repeat(300))).toHaveLength(240);
    expect(clip('x'.repeat(300)).endsWith('…')).toBe(true);
  });
});
