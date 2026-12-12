import { AI_INHABITANT_BLURBS, AI_INHABITANT_LABELS, ResidentRoleSchema } from '@knowscroll/contracts';
import { describe, expect, it } from 'vitest';
import {
  RESIDENT_ID,
  RESIDENT_ROLES,
  ROLE_RULES as LITERAL_RULES,
  isResidentRole,
  roleOfTrigger,
  type ResidentRole,
  type RoleRules,
} from './roles.js';

const ROLE_RULES: Readonly<Record<ResidentRole, RoleRules>> = LITERAL_RULES;

describe('the four resident roles', () => {
  it('are the explainer, the skeptic, the storyteller and the connector, and the wire names the same four', () => {
    expect([...RESIDENT_ROLES]).toEqual(['explainer', 'skeptic', 'storyteller', 'connector']);
    expect([...RESIDENT_ROLES]).toEqual(ResidentRoleSchema.options);
    expect(isResidentRole('connector')).toBe(true);
    expect(isResidentRole('moderator')).toBe(false);
  });

  it('carry the words the client shows, the same as the wire contract says', () => {
    expect(ROLE_RULES.explainer.words).toBe('Explains, with finds from the library');
    expect(ROLE_RULES.skeptic.words).toBe('Pushes back when a claim goes too far');
    expect(ROLE_RULES.storyteller.words).toBe('Tells the story behind it');
    expect(ROLE_RULES.connector.words).toBe('Connects it to other things');
    for (const role of RESIDENT_ROLES) {
      expect(AI_INHABITANT_BLURBS[role], role).toBe(ROLE_RULES[role].words);
      expect(AI_INHABITANT_LABELS[role], role).toBe(`AI · ${role[0]?.toUpperCase()}${role.slice(1)}`);
    }
  });

  it('answer the triggers they own, and no trigger has two owners', () => {
    expect(ROLE_RULES.explainer.triggers).toEqual(['unanswered_question', 'conversation_starter']);
    expect(ROLE_RULES.skeptic.triggers).toEqual(['overstated_claim', 'answer_overstated']);
    expect(ROLE_RULES.storyteller.triggers).toEqual([]);
    expect(ROLE_RULES.connector.triggers).toEqual([]);
    expect(roleOfTrigger('unanswered_question')).toBe('explainer');
    expect(roleOfTrigger('conversation_starter')).toBe('explainer');
    expect(roleOfTrigger('overstated_claim')).toBe('skeptic');
    expect(roleOfTrigger('answer_overstated')).toBe('skeptic');
    const owned = RESIDENT_ROLES.flatMap((role) => ROLE_RULES[role].triggers);
    expect(new Set(owned).size).toBe(owned.length);
  });

  it('may write only the kinds of contribution their job allows', () => {
    expect(ROLE_RULES.explainer.kinds).toEqual(['explanation']);
    expect(ROLE_RULES.skeptic.kinds).toEqual(['assumption', 'perspective', 'counterexample']);
    for (const role of RESIDENT_ROLES) expect(ROLE_RULES[role].kinds.length, role).toBeGreaterThan(0);
  });

  it('each have an hourly limit, and only the skeptic is held to one reply per person an hour', () => {
    expect(ROLE_RULES.explainer.perHour).toBe(4);
    expect(ROLE_RULES.skeptic.perHour).toBe(3);
    expect(ROLE_RULES.storyteller.perHour).toBe(3);
    expect(ROLE_RULES.connector.perHour).toBe(3);
    expect(ROLE_RULES.skeptic.perPersonPerHour).toBe(1);
    expect(ROLE_RULES.explainer.perPersonPerHour).toBeUndefined();
  });
});

describe('a resident ID', () => {
  it('is r1, r2 or r3 within its room', () => {
    for (const id of ['r1', 'r2', 'r3']) expect(RESIDENT_ID.test(id)).toBe(true);
    for (const id of ['explainer', 'r0', 'r10', 'R1', '']) expect(RESIDENT_ID.test(id), id).toBe(false);
  });
});
