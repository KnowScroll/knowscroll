import type { ThreadCall } from '@knowscroll/contracts';

/** Calls and people for tests: authored, never product data. */
const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
export const callPeople = ['Asha', 'Ravi', 'Kenji'].map((displayName, n) => ({
  kind: 'person' as const,
  personId: id(10 + n),
  handle: `ci.${displayName.toLowerCase()}`,
  displayName,
}));

type Of<Stage extends ThreadCall['stage']> = Extract<ThreadCall, { stage: Stage }>;
const base = {
  part: 2,
  assetId: id(40),
  assetRevision: 1,
  prompt: 'When are tides biggest?',
  options: ['Full and new moon', 'Half moon', 'Always the same'],
  called: 2,
  of: 3,
};

/** A call before its reveal. */
export const callOf = <Stage extends 'open' | 'locked' | 'closed'>(
  stage: Stage,
  patch: Partial<Of<Stage>> = {},
): ThreadCall =>
  ({
    ...base,
    stage,
    ...(stage === 'locked' ? { option: 1 } : {}),
    ...(stage === 'closed' ? { reason: 'started' } : {}),
    ...patch,
  }) as ThreadCall;

/** A call everybody can see now. Asha is the reader, and she called it. */
export const revealOf = (patch: Partial<Of<'revealed'>> = {}): Of<'revealed'> => ({
  ...base,
  stage: 'revealed',
  option: 0,
  answer: 0,
  explain: 'Spring tides come at full and new moon, when the pulls add.',
  right: true,
  picks: [
    { person: callPeople[0]!, you: true, option: 0, right: true },
    { person: callPeople[2]!, you: false, option: 0, right: true },
    { person: callPeople[1]!, you: false, option: 1, right: false },
  ],
  rightCount: 2,
  ...patch,
});
