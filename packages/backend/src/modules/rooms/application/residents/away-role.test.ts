import { describe, expect, it } from 'vitest';

import { awayRole } from './away-role.js';

describe('the role that writes "while you were away"', () => {
  it('speaks as the resident of this room, by the name and role of its cast, never as a fixed one', () => {
    const skeptic = awayRole({ name: 'Rook', role: 'skeptic' }).instructions;
    expect(skeptic).toContain('You are Rook, the skeptic');
    const explainer = awayRole({ name: 'Vega', role: 'explainer' }).instructions;
    expect(explainer).toContain('You are Vega, the explainer');
    for (const text of [skeptic, explainer]) {
      expect(text).not.toContain('Halley');
      expect(text).not.toContain('Nova');
    }
  });

  it('is the same role, with the same ID and version, whoever writes', () => {
    const one = awayRole({ name: 'Rook', role: 'skeptic' });
    const other = awayRole({ name: 'Vega', role: 'explainer' });
    expect(other.id).toBe(one.id);
    expect(other.version).toBe(one.version);
  });
});
