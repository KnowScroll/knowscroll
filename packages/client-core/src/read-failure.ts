import { apiProblem } from './api-client';

/** The problem codes that mean this scope may no longer read. */
export const AUTHORITY_CODES: readonly string[] = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'SCOPE_MISMATCH',
  'PRIVACY_EPOCH_CHANGED',
  'UNIVERSE_UNAVAILABLE',
];

export function readFailureReason(error: unknown): 'authority' | 'temporarily_unavailable' | 'network' | 'invalid' {
  const problem = apiProblem(error);
  if (problem) return AUTHORITY_CODES.includes(problem.code) ? 'authority' : 'temporarily_unavailable';
  return error instanceof TypeError ? 'network' : 'invalid';
}
