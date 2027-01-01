/** What one person may use of the features in `FEATURE_NAMES` (contracts), and whether they are an admin. */
export type { ReadOwnStanding, ReadStanding, ReadStandings, Standing } from './application/sights.js';
export type { AccessPeople } from './application/ports.js';
export type { Looked, SaveAccess, Saved, Saver } from './application/save-access.js';
export type { ReadAccess } from './application/read-access.js';

/** `ReadStanding`. The API keeps the answers for some seconds; a worker reads the tables. */
export const READ_STANDING = Symbol('access.readStanding');
/** `ReadStanding`, read from the tables each time: who may open an admin's door is never answered from what the API keeps. */
export const READ_STANDING_NOW = Symbol('access.readStandingNow');
/** `ReadOwnStanding`. */
export const READ_OWN_STANDING = Symbol('access.readOwnStanding');
/** `ReadStandings`. */
export const READ_STANDINGS = Symbol('access.readStandings');
/** `() => void`: feature control was saved, so what this API process keeps is old. */
export const FORGET_STANDINGS = Symbol('access.forgetStandings');
export const READ_ACCESS = Symbol('access.readAccess');
export const SAVE_ACCESS = Symbol('access.save');
/** Bound by the composition root: people's names and addresses, from Social and Identity. */
export const ACCESS_PEOPLE = Symbol('access.people');
