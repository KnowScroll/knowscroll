import { ADMIN_GROUP_ID } from '@knowscroll/contracts';
import type { SaveAccess } from './save-access.js';

/**
 * Use case of the command on the server: puts one account into `admin`, whoever is in it. It makes the first admin and is the way
 * back in when no admin can open the panel. `source` (`cli:<name>`) goes into the history.
 */
export type GrantAdmin = (accountId: string, source: string) => Promise<'granted' | 'already_admin' | 'person_missing'>;

export function makeGrantAdmin(access: SaveAccess): GrantAdmin {
  return async (accountId, source) => {
    const saved = await access.save(
      { kind: 'server', name: source },
      { kind: 'changes', changes: [{ thing: 'member', groupId: ADMIN_GROUP_ID, accountId, to: true }] },
    );
    if (saved.status === 'saved') return 'granted';
    if (saved.status === 'refused' && saved.refusal.reason === 'nothing_to_change') return 'already_admin';
    if (saved.status === 'refused' && saved.refusal.reason === 'person_missing') return 'person_missing';
    throw new Error(`grant-admin was not saved: ${saved.status}`);
  };
}
