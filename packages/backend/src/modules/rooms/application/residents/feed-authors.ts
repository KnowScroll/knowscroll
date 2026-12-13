import type { AiAuthor, PublicPersonRef, RoomFeedPerson } from '@knowscroll/contracts';
import type { PersonalScopeTx } from '../../../identity/public.js';
import type { CastMember } from '../../domain/residents/cast.js';
import { residentAuthorOf } from '../view.js';
import type { PostAuthor } from './feed-ports.js';
import type { RoomPorts } from '../ports.js';

/** Who signs something in the Feed, as the contract draws them: a resident or a member. */
export type Signed = AiAuthor | RoomFeedPerson;

/**
 * Who signs each of these, for this reader: the resident, or the member who wrote it, by their public
 * profile. A member the reader blocked and an account that cannot be named are nobody's to show: the reader sees nothing from
 * them. The reader is told nothing of who blocked them.
 */
export async function authorsOf(
  p: RoomPorts,
  scope: PersonalScopeTx,
  readerAccountId: string,
  cast: readonly CastMember[],
  rows: readonly { readonly author: PostAuthor }[],
): Promise<(row: { readonly author: PostAuthor }) => Signed | undefined> {
  const accounts = [...new Set(rows.flatMap((row) => (row.author.kind === 'person' ? [row.author.accountId] : [])))];
  const people: ReadonlyMap<string, PublicPersonRef> =
    accounts.length === 0 ? new Map() : await p.people.byAccounts(scope, accounts);
  const blocked = accounts.length === 0 ? new Set<string>() : await p.blocked(scope, readerAccountId, accounts);
  return (row) => {
    if (row.author.kind === 'resident') return residentAuthorOf(cast, row.author.residentId);
    const { accountId } = row.author;
    const person = people.get(accountId);
    if (person === undefined || blocked.has(accountId)) return undefined;
    return { kind: 'person', person, you: accountId === readerAccountId };
  };
}
