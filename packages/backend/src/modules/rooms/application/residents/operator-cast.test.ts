import { describe, expect, it } from 'vitest';
import { FIXED_FACES, planOperatorCast } from './operator-cast.js';

describe('the cast an operator writes to try the engine', () => {
  it('has one fixed face for each of the four roles, all different in name and colour', () => {
    expect(Object.keys(FIXED_FACES).sort()).toEqual(['connector', 'explainer', 'skeptic', 'storyteller']);
    const faces = Object.values(FIXED_FACES);
    expect(new Set(faces.map((face) => face.name)).size).toBe(4);
    expect(new Set(faces.map((face) => face.colour)).size).toBe(4);
  });

  it('writes the faces of the roles asked for, in that order, as r1, r2 and r3', () => {
    const planned = planOperatorCast(['explainer', 'skeptic', 'storyteller'], []);
    expect(planned.ok && planned.cast.map((member) => [member.residentId, member.role, member.name])).toEqual([
      ['r1', 'explainer', FIXED_FACES.explainer.name],
      ['r2', 'skeptic', FIXED_FACES.skeptic.name],
      ['r3', 'storyteller', FIXED_FACES.storyteller.name],
    ]);
    expect(planOperatorCast(['connector', 'explainer'], []).ok).toBe(true);
  });

  it('puts every fixed face through the same check an engine room’s cast goes through', () => {
    expect(planOperatorCast(['explainer'], [])).toEqual({ ok: false, refusal: 'too_few' });
    expect(planOperatorCast(['explainer', 'skeptic', 'storyteller', 'connector'], [])).toEqual({
      ok: false,
      refusal: 'too_many',
    });
    expect(planOperatorCast(['skeptic', 'storyteller'], [])).toEqual({ ok: false, refusal: 'no_explainer' });
    expect(planOperatorCast(['explainer', 'explainer'], [])).toMatchObject({ ok: false, refusal: 'repeated_role' });
    expect(planOperatorCast(['explainer', 'moderator'], [])).toMatchObject({ ok: false, refusal: 'unknown_role' });
  });

  it('refuses a fixed name that a member’s handle already is', () => {
    expect(planOperatorCast(['explainer', 'skeptic'], [FIXED_FACES.skeptic.name.toLowerCase()])).toMatchObject({
      ok: false,
      refusal: 'name_is_a_handle',
      index: 1,
    });
  });
});
