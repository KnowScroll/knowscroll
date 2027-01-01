import { isContractProcedure, type AnyContractProcedure } from '@orpc/contract';
import type { FeatureName } from './access.js';
import { roomsContract } from './rooms.js';
import { apiContract } from './router.js';

/** What a route belongs to: a feature, several that it needs together, or the base that is always on. */
type RouteFeature = FeatureName | readonly FeatureName[] | 'always on';

/** One answer for a whole contract group, or one for each of its routes. */
type Belongs<Group> =
  | RouteFeature
  | (Group extends AnyContractProcedure ? never : { readonly [Name in keyof Group]: Belongs<Group[Name]> });

/** Rooms' routes that are about a Reel. */
const REEL_ROUTES_OF_ROOMS = {
  requestReel: ['rooms', 'reels'],
  watch: ['rooms', 'reels'],
  watchReels: ['rooms', 'reels'],
  startWatch: ['rooms', 'reels'],
  joinWatch: ['rooms', 'reels'],
  leaveWatch: ['rooms', 'reels'],
  stopWatch: ['rooms', 'reels'],
} as const satisfies { readonly [Name in keyof typeof roomsContract]?: readonly FeatureName[] };

const everyRoomsRoute = Object.fromEntries(Object.keys(roomsContract).map((name) => [name, 'rooms'])) as {
  readonly [Name in keyof typeof roomsContract]: 'rooms';
};

/**
 * Which feature every route of `apiContract` belongs to (#1132, D-522). The scope guard asks it once for each request, so a person
 * without the feature gets the 404 of a route that does not exist. A new contract group or route does not compile without an entry.
 *
 * It follows the contract and not the controller: Copy link is served by the conversations controller and is always on; opening a
 * region is served by Experience and belongs to the Universe. What a route's body asks for is not known here: a request for one Reel
 * is refused where the Reel is read.
 */
export const routeFeatures: Belongs<typeof apiContract> = {
  health: 'always on',
  identity: 'always on',
  account: {
    sessions: 'always on',
    features: 'always on',
    access: 'always on',
    claimFirstOpen: 'universe',
    endSession: 'always on',
    endOtherSessions: 'always on',
    delete: 'always on',
    deletionStatus: 'always on',
    retryDeletion: 'always on',
    exports: 'always on',
  },
  operator: 'always on',
  feedback: 'always on',
  play: 'always on',
  privacy: 'always on',
  recording: 'always on',
  observations: 'always on',
  diagnostics: 'always on',
  keep: 'always on',
  supply: 'always on',
  quickAnswers: 'always on',
  contentShares: 'always on',
  publicContentShares: 'always on',
  friendPages: 'always on',
  sharing: {
    profile: 'always on',
    setProfile: 'always on',
    lookup: 'always on',
    pair: 'always on',
    friends: 'always on',
    requests: 'always on',
    request: 'always on',
    accept: 'always on',
    decline: 'always on',
    cancel: 'always on',
    remove: 'always on',
    block: 'always on',
    unblock: 'always on',
    resolveInvite: 'always on',
    invites: 'always on',
    createInvite: 'always on',
    revokeInvite: 'always on',
    visibility: 'always on',
    setVisibility: 'always on',
    presencePreference: 'always on',
    setPresencePreference: 'always on',
    readReceipts: 'always on',
    setReadReceipts: 'always on',
    typing: 'always on',
    setTyping: 'always on',
    visit: 'universe',
  },
  experience: {
    previewRegionEncounter: 'universe',
    openRegionEncounter: 'universe',
    applyAction: 'always on',
    listSaved: 'always on',
    openExposure: 'always on',
    navigate: 'always on',
    activateExposure: 'always on',
    exposureDocument: 'always on',
    exposureContext: 'always on',
    resume: 'always on',
    // For somebody without Reels who opens the link of one: it names a Scroll, never the Reel.
    scrollOfReel: 'always on',
  },
  media: 'reels',
  geography: 'universe',
  scenes: 'universe',
  formation: 'universe',
  galaxyMoment: 'universe',
  conversations: 'talk',
  talkSearch: 'talk',
  threads: 'threads',
  scenarios: 'threads',
  rooms: { ...everyRoomsRoute, ...REEL_ROUTES_OF_ROOMS },
  notices: 'rooms',
  matchmaker: {
    // A yes stays stored without Rooms, and matching goes on noting what the person reads: the way to end it stays too.
    readOptIn: 'always on',
    setOptIn: 'always on',
    readInvites: 'rooms',
    answerInvite: 'rooms',
  },
};

interface Route {
  readonly path: string;
  /** The features the route needs, all of them; none for a route that is always on. */
  readonly needs: readonly FeatureName[];
}

const needsOf = (belongs: RouteFeature): readonly FeatureName[] => {
  if (belongs === 'always on') return [];
  return typeof belongs === 'string' ? [belongs] : belongs;
};

/** Every route below one part of the contract. A part without an entry is an error, whatever the types said. */
export function routesOf(contract: unknown, belongs: unknown, name = 'apiContract'): Route[] {
  if (isContractProcedure(contract)) {
    const path = contract['~orpc'].route.path;
    if (path === undefined || (typeof belongs !== 'string' && !Array.isArray(belongs)))
      throw new Error(`${name} has no path or no feature`);
    return [{ path, needs: needsOf(belongs as RouteFeature) }];
  }
  if (typeof contract !== 'object' || contract === null) throw new Error(`${name} is not a contract`);
  return Object.entries(contract).flatMap(([key, part]) =>
    routesOf(
      part,
      typeof belongs === 'object' && belongs !== null && !Array.isArray(belongs)
        ? (belongs as Record<string, unknown>)[key]
        : belongs,
      `${name}.${key}`,
    ),
  );
}

/** Routes as Express matches them: no difference between upper and lower case, and a slash at the end is allowed. */
function matcherOf(routes: readonly Route[]): (path: string) => readonly FeatureName[] | undefined {
  const exact = new Map<string, readonly FeatureName[]>();
  const templates: { readonly pattern: RegExp; readonly needs: readonly FeatureName[] }[] = [];
  for (const { path, needs } of routes) {
    const lower = path.toLowerCase();
    const known = exact.get(lower);
    if (known !== undefined && known.join() !== needs.join()) throw new Error(`${path} belongs to two features`);
    exact.set(lower, needs);
    if (path.includes('{')) templates.push({ pattern: patternOf(path), needs });
  }
  return (path) => {
    const lower = path.toLowerCase().replace(/(?<=.)\/$/, '');
    return exact.get(lower) ?? templates.find(({ pattern }) => pattern.test(lower))?.needs;
  };
}

const patternOf = (path: string): RegExp =>
  new RegExp(
    `^${path
      .split('/')
      .map((part) => (part.startsWith('{') ? '[^/]+' : part.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
      .join('/')}$`,
  );

/** The features a request path needs, all of them; `undefined` for a path the contract does not have. */
export const featuresOfPath = matcherOf(routesOf(apiContract, routeFeatures));
