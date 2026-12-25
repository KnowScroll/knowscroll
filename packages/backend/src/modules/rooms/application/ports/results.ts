import type { PersonalScopeTx } from '../../../identity/public.js';

/** `limit_reached`: the person already has the most private rooms they may make. It is the only refusal that tells the person why. */
export type RoomRefusal = 'invalid_input' | 'unavailable' | 'command_key_reused' | 'rate_limited' | 'limit_reached';
export type Result<T> =
  { readonly kind: 'ok'; readonly value: T } | { readonly kind: 'refused'; readonly code: RoomRefusal };
export const refuse = (code: RoomRefusal): Result<never> => ({ kind: 'refused', code });
export const ok = <T>(value: T): Result<T> => ({ kind: 'ok', value });

/** The envelope every room answer names: the caller's account and epoch. */
export const roomEnvelope = (scope: PersonalScopeTx) => {
  if (scope.authority.actor.kind !== 'account') throw new Error('ROOMS_ACCOUNT_REQUIRED');
  return {
    version: 'rooms.v1' as const,
    scope: { accountId: scope.authority.actor.accountId, privacyEpoch: scope.authority.privacyEpoch },
  };
};
