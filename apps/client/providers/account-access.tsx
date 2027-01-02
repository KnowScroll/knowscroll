import { onlineManager, useQuery } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import {
  AccountAccessSchema,
  byFeature,
  type AccountAccess as AccessAnswer,
  type FeatureSight,
  type FeatureSights,
} from '@knowscroll/contracts';
import { ACCESS_QUERY_KEY, type AccountScope, type KeyValueStore } from '@knowscroll/client-core';
import { scopeStorage } from '../platform/scope-storage';
import { useAppInFront } from '../platform/use-app-in-front';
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
 * The same answer with the account it is of, for a start at which even the session can't be read: it is used only if the device still
 * holds that account's session. Signing out clears it with every other key under `ks.scope.`.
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

function parsed(stored: string | null | undefined): unknown {
  try {
    return JSON.parse(stored ?? 'null');
  } catch {
    return undefined;
  }
}

function kept(stored: unknown): Answer | undefined {
  const answer = AccountAccessSchema.safeParse(stored);
  return answer.success ? answerOf(answer.data, 'hidden') : undefined;
}

function keptOnDevice(store: KeyValueStore, accountId: string | undefined): Answer | undefined {
  const copy = parsed(store.getItem(LAST_ON_DEVICE));
  if (accountId === undefined || typeof copy !== 'object' || copy === null) return undefined;
  const { accountId: owner, answer } = copy as { accountId?: unknown; answer?: unknown };
  return owner === accountId ? kept(answer) : undefined;
}

/** Storage may be full or blocked. The answer counts all the same, and no older one may stay in its place. */
function keep(store: { set: (value: string) => void; remove: () => void }, value: string): void {
  try {
    store.set(value);
  } catch {
    store.remove();
  }
}

/**
 * Asks when the app comes to the front and at a reconnect and, while there is no answer, every 30 s. Behind another app or in a hidden
 * tab it asks nothing.
 */
function useAsking(onAsk: () => void, unanswered: boolean): void {
  const ask = useEffectEvent(onAsk);
  const front = useAppInFront();
  const wasBehind = useRef(false);
  useEffect(() => {
    if (!front) {
      wasBehind.current = true;
      return;
    }
    if (wasBehind.current) ask();
    wasBehind.current = false;
    return onlineManager.subscribe((online) => {
      if (online) ask();
    });
  }, [front]);
  useEffect(() => {
    if (!front || !unanswered) return;
    const clock = setInterval(ask, ASK_AGAIN_MS);
    return () => clearInterval(clock);
  }, [front, unanswered]);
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
  const { data, isError, failureCount, refetch } = useQuery({
    queryKey: scope.queryKey(...ACCESS_QUERY_KEY),
    queryFn: async ({ signal }): Promise<AccessAnswer> => {
      const { version, ...answer } = await scope.api.account.access(undefined, { signal });
      const { admin, features } = answerOf({ version, ...answer }, 'on');
      return { version, admin, features };
    },
    // `useAsking` does both, on a phone as on the web.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  useAsking(() => void refetch({ cancelRefetch: false }), isError);
  const access = useMemo((): AccountAccess => {
    // A read that fails later leaves the last answer as it is: only an answer changes what the person sees.
    const known = data === undefined ? kept(parsed(scope.storage.get(LAST_ANSWER))) : answerOf(data, 'on');
    if (known !== undefined) return known;
    return failureCount > 0 ? { status: 'failed', askAgain: () => void refetch() } : { status: 'unknown' };
  }, [data, scope, failureCount, refetch]);
  useEffect(() => {
    if (data === undefined) return;
    keep(
      { set: (value) => scope.storage.set(LAST_ANSWER, value), remove: () => scope.storage.remove(LAST_ANSWER) },
      JSON.stringify(data),
    );
    keep(
      { set: (value) => store.setItem(LAST_ON_DEVICE, value), remove: () => store.removeItem(LAST_ON_DEVICE) },
      JSON.stringify({ accountId: scope.account.accountId, answer: data }),
    );
  }, [data, scope, store]);
  return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
}

/**
 * The session can't be read: what the last answer for the account of this device's session said, or that nothing is known. Nothing else
 * asks for the session again, so this does, until it is read and this goes.
 */
function UnreachedAccess({
  store,
  accountId,
  onAskAgain,
  children,
}: {
  readonly store: KeyValueStore;
  readonly accountId: string | undefined;
  readonly onAskAgain: () => void;
  readonly children: ReactNode;
}) {
  const access = useMemo(
    (): AccountAccess => keptOnDevice(store, accountId) ?? { status: 'failed', askAgain: onAskAgain },
    [store, accountId, onAskAgain],
  );
  useAsking(onAskAgain, true);
  return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
}

/**
 * Reads `GET /v1/account/access` once for the whole app and keeps the answer fresh: at the socket's `scope_resync` (it marks every
 * read of the scope stale), when the app comes to the front, at a reconnect, and every 30 s while
 * the server can't be asked and the app is in front.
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
        <UnreachedAccess store={store} accountId={manager.lastAccountId()} onAskAgain={askAgain}>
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
