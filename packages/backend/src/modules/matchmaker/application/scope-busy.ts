/**
 * Whether an error is a person's personal root being held too long (`SCOPE_BUSY`, retryable, nothing written). A pass that visits many
 * people leaves such a person for now and goes on; it never lets one busy person stop the others.
 */
export const isScopeBusy = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'SCOPE_BUSY';
