/** A part of the app for the people who run it: the operator screens, or the panel of feature control. */
export type Door = 'operator_screens' | 'access_panel';

/**
 * Port: whether this person may open a door. It runs on the server for every call and its answer is read now, so taking somebody out
 * takes effect on the next request.
 *
 * Members of the group `admin` (feature control, D-522) may open both. The world's operator entries (`KS_OPERATOR_ACCOUNTS`, an
 * exact address or a one-`*` pattern, D-044) open the operator screens only: on dev they include every disposable test account.
 * An unreadable or inactive account opens nothing.
 */
export type MayOpen = (accountId: string, door: Door) => Promise<boolean>;

export function makeMayOpen(deps: {
  readonly isAdmin: (accountId: string) => Promise<boolean>;
  readonly readAddress: (accountId: string) => Promise<string | undefined>;
  /** One matcher per configured entry. */
  readonly operators: readonly ((address: string) => boolean)[];
}): MayOpen {
  const isOperator = async (accountId: string): Promise<boolean> => {
    if (deps.operators.length === 0) return false;
    const address = await deps.readAddress(accountId);
    return address !== undefined && deps.operators.some((matches) => matches(address));
  };
  return async (accountId, door) => {
    switch (door) {
      case 'operator_screens':
        return (await deps.isAdmin(accountId)) || (await isOperator(accountId));
      case 'access_panel':
        return deps.isAdmin(accountId);
    }
  };
}
