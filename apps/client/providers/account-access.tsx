import { onlineManager, useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { AppState } from 'react-native';
import {
  AccountAccessSchema,
  byFeature,
  type AccountAccess as AccessAnswer,
  type FeatureSight,
  type FeatureSights,
} from '@knowscroll/contracts';
import type { AccountScope, KeyValueStore } from '@knowscroll/client-core';
import { scopeStorage } from '../platform/scope-storage';
import { useAccountScope } from './account-scope';

/**
 * What the signed-in person may use (feature control, #1132, D-522).
 * `unknown`: the first answer is on its way. `known`: the server's answer, or the last one it gave while it can't be asked.
 * `failed`: it can't be asked and never answered on this device. Neither `unknown` nor `failed` ever counts as "on".
 */
export type AccountAccess =
  | { readonly status: 'unknown' }
  | { readonly status: 'known'; readonly admin: boolean; readonly features: FeatureSights }
  | { readonly status: 'failed'; readonly askAgain: () => void };

/** Everything, as nobody has to ask for: signed out each screen says so itself, and a screen drawn alone (gallery, test) is whole. */
const EVERYTHING: AccountAccess = { status: 'known', admin: false, features: byFeature(() => 'on') };

const AccessContext = createContext<AccountAccess>(EVERYTHING);

/** Under the account scope's storage, so it goes when the app clears what it holds of that account. */
const LAST_ANSWER = 'access';
/**
 * The same answer for a start at which even the session can't be read, so nobody knows yet whose app it is. Signing out clears it with
 * every other key under `ks.scope.`.
 */
const LAST_ON_DEVICE = 'ks.scope.last.access';
const ASK_AGAIN_MS = 30_000;

type Answer = Extract<AccountAccess, { status: 'known' }>;

/**
 * A feature the server does not name has no switch any more: everybody has it. What is kept names every feature this version of the app
 * knows, so a name that is missing there is a feature the app did not know then, and nobody has said yet that it is on.
 */
function answerOf({ admin, features }: AccessAnswer, unnamed: FeatureSight): Answer {
  return { status: 'known', admin, features: byFeature((feature) => features[feature] ?? unnamed) };
}

function kept(stored: string | null | undefined): Answer | undefined {
  if (stored === null || stored === undefined) return undefined;
  try {
    const parsed = AccountAccessSchema.safeParse(JSON.parse(stored));
    return parsed.success ? answerOf(parsed.data, 'hidden') : undefined;
  } catch {
    return undefined;
  }
}

function SignedInAccess({
  scope,
  store,
  children,
}: {
  readonly scope: AccountScope;
  readonly store: KeyValueStore;
  readonly children: ReactNode;
}) {
  const { data, failureCount, refetch } = useQuery({
    queryKey: scope.queryKey('account', 'access'),
    queryFn: async ({ signal }) => {
      const answer = await scope.api.account.access(undefined, { signal });
      const { admin, features } = answerOf(answer, 'on');
      const all: AccessAnswer = { version: answer.version, admin, features };
      scope.storage.set(LAST_ANSWER, JSON.stringify(all));
      return all;
    },
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchInterval: ({ state }) => (state.status === 'error' ? ASK_AGAIN_MS : false),
  });
  useEffect(() => {
    // On the web this is the page being shown again, which the query itself already hears.
    const front = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => front.remove();
  }, [refetch]);
  const access = useMemo((): AccountAccess => {
    // A read that fails later leaves the last answer as it is: only an answer changes what the person sees.
    const known = data === undefined ? kept(scope.storage.get(LAST_ANSWER)) : answerOf(data, 'on');
    if (known !== undefined) return known;
    return failureCount > 0 ? { status: 'failed', askAgain: () => void refetch() } : { status: 'unknown' };
  }, [data, scope, failureCount, refetch]);
  useEffect(() => {
    // Without an answer for this account, what is there belongs to another one.
    const own = scope.storage.get(LAST_ANSWER);
    if (own === undefined) store.removeItem(LAST_ON_DEVICE);
    else store.setItem(LAST_ON_DEVICE, own);
  }, [access, scope, store]);
  return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
}

/**
 * The session can't be read: what the last answer on this device said, or that nothing is known. Nothing else asks for the session
 * again, so this does, until it is read and this goes.
 */
function UnreachedAccess({
  store,
  onAskAgain,
  children,
}: {
  readonly store: KeyValueStore;
  readonly onAskAgain: () => void;
  readonly children: ReactNode;
}) {
  const access = useMemo(
    (): AccountAccess => kept(store.getItem(LAST_ON_DEVICE)) ?? { status: 'failed', askAgain: onAskAgain },
    [store, onAskAgain],
  );
  useEffect(() => {
    const clock = setInterval(onAskAgain, ASK_AGAIN_MS);
    const front = AppState.addEventListener('change', (state) => {
      if (state === 'active') onAskAgain();
    });
    const stopListening = onlineManager.subscribe((online) => {
      if (online) onAskAgain();
    });
    return () => {
      clearInterval(clock);
      front.remove();
      stopListening();
    };
  }, [onAskAgain]);
  return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
}

/**
 * Reads `GET /v1/account/access` once for the whole app and keeps the answer fresh: at the socket's `scope_resync` (it marks every
 * read of the scope stale), when the app comes to the front, and every 30 s while the server can't be asked.
 */
export function AccountAccessProvider({
  children,
  store = scopeStorage,
}: {
  readonly children: ReactNode;
  /** Test seam: the store the scope manager has. */
  readonly store?: KeyValueStore;
}) {
  const { state, manager } = useAccountScope();
  const askAgain = useCallback(() => void manager.refresh(), [manager]);
  switch (state.status) {
    case 'signed_in':
      return (
        <SignedInAccess scope={state.scope} store={store}>
          {children}
        </SignedInAccess>
      );
    case 'unavailable':
      return (
        <UnreachedAccess store={store} onAskAgain={askAgain}>
          {children}
        </UnreachedAccess>
      );
    case 'starting':
    case 'signed_out':
      return children;
  }
}

/** The raw answer. Only the files named in `features/access/access-rule.test.ts` may use it: a screen asks for a part instead. */
export function useAccountAccess(): AccountAccess {
  return useContext(AccessContext);
}

/** A stand-in for the server's answer, for tests. */
export const AccountAccessForTest = AccessContext.Provider;
