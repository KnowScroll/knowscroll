// LEAD STUB: replaced by the burst builder's file (branch claude/811-w3-burst) when it is merged. Not committed alone.
export const BIRTH_SECONDS = 5.2;
export const SKIP_TO = 4.6;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const ease = (x: number): number => 1 - Math.pow(1 - clamp01(x), 3);
export const sunScale = (t: number): number => (t < 1.25 ? 0 : ease((t - 1.25) / 1.5));
export const planetScale = (t: number): number => (t < 2.6 ? 0 : ease((t - 2.6) / 1.4));
export const planetAloneScale = (t: number): number => ease(t / 1.4);
