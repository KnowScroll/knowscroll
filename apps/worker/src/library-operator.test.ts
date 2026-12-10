import { describe, expect, it } from 'vitest';
import { writerArmOf } from './library-operator.js';

describe('the --writer flag of the library commands (D-476)', () => {
  it('is MiniMax unless named, accepts the two writers, and refuses anything else', () => {
    expect(writerArmOf(undefined)).toBe('minimax');
    expect(writerArmOf('minimax')).toBe('minimax');
    expect(writerArmOf('anthropic')).toBe('anthropic');
    for (const other of ['', 'sonnet', 'Anthropic', 'claude-sonnet-5-5', 'minimax,anthropic'])
      expect(writerArmOf(other)).toBeUndefined();
  });
});
