import type { ReadOn } from '../identity/public.js';
import type { Standing } from './application/sights.js';

/** What one person may use of the features in `FEATURE_NAMES` (contracts), and whether they are an admin. */
export type { Standing } from './application/sights.js';
export type { AccessPeople } from './application/ports.js';
export type { Looked, SaveAccess, Saved, Saver } from './application/save-access.js';
export type { ReadAccess } from './application/read-access.js';

/**
 * Port: the answer of feature control for one account, read now. Pass `{ scope }` inside an open transaction. An unreadable
 * answer is an error and never a guess.
 */
export type ReadStanding = (accountId: string, on: ReadOn) => Promise<Standing>;

export const READ_STANDING = Symbol('access.readStanding');
export const READ_ACCESS = Symbol('access.readAccess');
export const SAVE_ACCESS = Symbol('access.save');
/** Bound by the composition root: people's names and addresses, from Social and Identity. */
export const ACCESS_PEOPLE = Symbol('access.people');
