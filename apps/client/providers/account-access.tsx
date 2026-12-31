import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { AccountAccessSchema, byFeature, type FeatureSights } from '@knowscroll/contracts';
import type { AccountScope } from '@knowscroll/client-core';
import { useAccountScope } from './account-scope';

/**
 * What the signed-in person may use (feature control, #1132, D-522).
 * `unknown`: the first answer is on its way. `known`: the server's answer, or the last one it gave while it can't be asked.
 * `failed`: it can't be asked and never answered on this device. Neither of the other two ever counts as "on".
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
const ASK_AGAIN_MS = 30_000;

type Answer = Extract<AccountAccess, { status: 'known' }>;

/** A feature the answer does not name has no switch any more: everybody has it. */
function answerOf(value: unknown): Answer | undefined {
  const parsed = AccountAccessSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { admin, features } = parsed.data;
  return { status: 'known', admin, features: byFeature((feature) => features[feature] ?? 'on') };
}

function lastAnswer(scope: AccountScope): Answer | undefined {
  const stored = scope.storage.get(LAST_ANSWER);
  if (stored === undefined) return undefined;
  try {
    return answerOf(JSON.parse(stored));
  } catch {
    return undefined;
  }
}

function SignedInAccess({ scope, children }: { readonly scope: AccountScope; readonly children: ReactNode }) {
  const { data, failureCount, refetch } = useQuery({
    queryKey: scope.queryKey('account', 'access'),
    queryFn: async ({ signal }) => {
      const answer = await scope.api.account.access(undefined, { signal });
      scope.storage.set(LAST_ANSWER, JSON.stringify(answer));
      return answer;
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
    const known = answerOf(data) ?? lastAnswer(scope);
    if (known !== undefined) return known;
    return failureCount > 0 ? { status: 'failed', askAgain: () => void refetch() } : { status: 'unknown' };
  }, [data, scope, failureCount, refetch]);
  return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>;
}

/**
 * Reads `GET /v1/account/access` once for the whole app and keeps the answer fresh: at the socket's `scope_resync` (it marks every
 * read of the scope stale), when the app comes to the front, and every 30 s while the server can't be asked.
 */
export function AccountAccessProvider({ children }: { readonly children: ReactNode }) {
  const { state } = useAccountScope();
  if (state.status !== 'signed_in') return children;
  return <SignedInAccess scope={state.scope}>{children}</SignedInAccess>;
}

/** The raw answer. Only the files named in `features/access/access-rule.test.ts` may use it: a screen asks for a part instead. */
export function useAccountAccess(): AccountAccess {
  return useContext(AccessContext);
}

/** A stand-in for the server's answer, for tests. */
export const AccountAccessForTest = AccessContext.Provider;
