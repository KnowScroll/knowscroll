import {
  CreateRoomLinkResultSchema,
  CreateRoomLinkSchema,
  JoinRoomByLinkSchema,
  ResolveRoomLinkSchema,
  RevokeRoomLinkSchema,
  ROOM_LINK_FACES_MAX,
  RoomLinkAcceptanceSchema,
  RoomLinkJoinAcceptanceSchema,
  RoomLinkJoinRefusalSchema,
  RoomLinkPreviewSchema,
  RoomLinkRevocationSchema,
  type JoinRoomByLinkResult,
  type PublicPersonRef,
} from '@knowscroll/contracts';
import type { z } from 'zod';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { judgeLink, linkExpiry, linksToTakeBack, type LinkVerdict } from '../domain/room-links.js';
import { mayInvite } from '../domain/private-rooms.js';
import { receiptBase, runCommand, runEntered } from './command.js';
import { defaultAiLevel } from '../domain/membership.js';
import { enterLocked, enterRoom, type EnteredRoom } from './gate.js';
import { maxMembersOf } from './joining.js';
import { tellJoined } from './joined-notice.js';
import type { LinkRow } from './link-ports.js';
import { earlierPlaceOf, ok, refuse, roomEnvelope, type Result, type RoomPorts } from './ports.js';
import { identityOf } from './view.js';

/** What the person holding a link asks the judge about it: a preview needs no profile and does not mind a full room. */
type Holder = 'previewing' | 'joining';

/**
 * Whether this link lets this caller in, by the one rule the preview and the join share (`judgeLink`). It asks for the facts the rule
 * needs: who made the link and whether they are still in, whether either side blocked the other, whether the caller was removed, and
 * how full the room is. Reads only, inside the caller's transaction and the room's lock.
 */
async function verdictOf(
  p: RoomPorts,
  scope: PersonalScopeTx,
  entered: EnteredRoom,
  link: LinkRow,
  holder: Holder,
): Promise<LinkVerdict> {
  const { lock, owner, standing } = entered;
  const { room } = standing;
  const makerId = link.createdByAccountId;
  const own = makerId === owner.accountId;
  const makerMember = own ? entered.member : await p.rooms.memberOf(lock, makerId);
  const limit = maxMembersOf(p, room.kind);
  const blockedEitherWay = own
    ? false
    : (await p.blocked(scope, owner.accountId, [makerId])).has(makerId) ||
      (await p.blockers(scope, owner.accountId, [makerId])).has(makerId);
  return judgeLink({
    now: p.now(),
    expiresAt: link.expiresAt,
    revokedAt: link.revokedAt,
    roomKind: room.kind,
    roomStatus: room.status,
    makerIsMember: makerMember !== undefined && makerMember.endedBy === null,
    makerMadeRoom: room.makerAccountId === makerId,
    invitesOpen: room.invitesOpen,
    holderRemoved: earlierPlaceOf(standing.own) === 'removed',
    holderHasProfile: holder === 'previewing' ? true : await p.people.hasProfile(scope, owner.accountId),
    blockedEitherWay,
    full: holder === 'joining' && (await p.rooms.memberTotal(lock)) >= limit,
  });
}

/**
 * The invite links of private rooms: a member makes one, the maker or its member takes it back, and a holder reads what it shows and
 * joins by it. Like Social's friend invite links, the secret is 32 random bytes, only its SHA-256 is stored, it is shown once with the
 * first answer, and every link that cannot be used reads the same to a stranger. A holder who joins is told exactly why a real link did
 * not work (ran out, taken back, room full); a block, a removal, a room that is gone and a missing sharing profile are all
 * `unavailable`, so the holder can tell none of them apart.
 */
export function makeRoomLinks(p: RoomPorts) {
  /**
   * The friend request a joined member sends the person who made the link, in a transaction of its own. The pair's accounts are held
   * first (Social's order), then Social decides whether a request may be made at all and says nothing if it may not.
   */
  async function requestFriendshipFrom(authority: PersonalAuthority, makerAccountId: string): Promise<void> {
    await p.withScope(authority, async (scope) => {
      const gate = await p.fencePair(scope, makerAccountId);
      if (gate.kind !== 'active') return;
      await p.requestFriendship(scope, { owner: gate.owner, peer: gate.peer }, p.now());
    });
  }

  return {
    /**
     * A member makes an invite link: any member while invites are on, the maker always. The member's own earlier link stops working
     * at once, so each member has one; other members' links go on. The first answer carries the secret; the same command again carries the same link and no secret.
     */
    async createRoomLink(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof CreateRoomLinkResultSchema>>> {
      const parsed = CreateRoomLinkSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const command = parsed.data;
      // The secret leaves `decide` only through here, into the answer that first makes it.
      const made: { secret?: string } = {};
      const result = await runCommand(p, authority, {
        operation: 'rooms.room-link-create',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: RoomLinkAcceptanceSchema,
        requires: 'member',
        mode: 'write',
        decide({ scope, entered, now }) {
          const { lock, owner, standing } = entered;
          const isMaker = standing.room.makerAccountId === owner.accountId;
          if (standing.room.status !== 'open') return Promise.resolve(refuse('unavailable'));
          if (!mayInvite(standing.room.kind, { invitesOpen: standing.room.invitesOpen, isMaker }))
            return Promise.resolve(refuse('unavailable'));
          return Promise.resolve(
            ok(async () => {
              // The secret is made only when the link is, so a replay never makes one. It leaves this function only in the answer.
              const token = p.linkSecrets.mint();
              made.secret = token;
              const linkId = p.newId();
              const expiresAt = linkExpiry(now, p.inviteLinkDays);
              await p.links.replace(lock, {
                linkId,
                tokenHash: p.linkSecrets.digest(token),
                createdByAccountId: owner.accountId,
                now,
                expiresAt,
              });
              return RoomLinkAcceptanceSchema.parse({
                ...receiptBase(scope, now, command.commandId),
                operation: 'room.link-create',
                roomId: command.roomId,
                linkId,
                expiresAt: expiresAt.toISOString(),
              });
            }),
          );
        },
      });
      if (result.kind === 'refused') return result;
      return ok(
        CreateRoomLinkResultSchema.parse({
          acceptance: result.value,
          delivery:
            made.secret === undefined || result.value.replayed
              ? { status: 'unavailable' }
              : { status: 'available', token: made.secret },
        }),
      );
    },

    /**
     * Takes back links so they stop working at once: the maker takes back every link of the room, a member their own. With none to
     * take back, nothing is accepted: a retry never claims an effect that did not happen.
     */
    revokeRoomLink(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof RoomLinkRevocationSchema>>> {
      const parsed = RevokeRoomLinkSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.room-link-revoke',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: RoomLinkRevocationSchema,
        requires: 'member',
        mode: 'write',
        async decide({ scope, entered, now }) {
          const { lock, owner, standing } = entered;
          const scopeOfRevoke = linksToTakeBack({ isRoomMaker: standing.room.makerAccountId === owner.accountId });
          const standingLinks = await p.links.active(lock);
          const taking =
            scopeOfRevoke === 'all'
              ? standingLinks
              : standingLinks.filter((link) => link.createdByAccountId === owner.accountId);
          if (taking.length === 0) return refuse('unavailable');
          return ok(async () => {
            if (scopeOfRevoke === 'all') await p.links.revokeAll(lock, now);
            else await p.links.revokeMadeBy(lock, owner.accountId, now);
            return RoomLinkRevocationSchema.parse({
              ...receiptBase(scope, now, command.commandId),
              operation: 'room.link-revoke',
              roomId: command.roomId,
            });
          });
        },
      });
    },

    /**
     * What a link shows the person who holds it, before they decide: the room's name and look, who made the link, up to three people
     * inside and how many are. A link that cannot be used (no such secret, one that ran out or was taken back, a room that is gone, a
     * block either way, a holder who was removed) is the same `unavailable`. Reads only; looking joins nobody.
     */
    async resolveRoomLink(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof RoomLinkPreviewSchema>>> {
      const parsed = ResolveRoomLinkSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const { readId, token } = parsed.data;
      const tokenHash = p.linkSecrets.digest(token);
      const result = await p.withScope(
        authority,
        async (scope): Promise<Result<z.infer<typeof RoomLinkPreviewSchema>>> => {
          if (scope.authority.actor.kind !== 'account') return refuse('unavailable');
          const missing = () =>
            ok(RoomLinkPreviewSchema.parse({ ...roomEnvelope(scope), readId, status: 'unavailable' }));
          const found = await p.links.byHash(scope, tokenHash);
          if (found === undefined) return missing();
          const entered = await enterRoom(p, scope, found.roomId, 'read');
          if (entered === undefined) return missing();
          const link = await p.links.byHashIn(entered.lock, tokenHash);
          if (link === undefined || (await verdictOf(p, scope, entered, link, 'previewing')) !== 'usable')
            return missing();
          const { lock, owner, standing } = entered;
          const members = (await p.rooms.currentMembers(lock))
            .map((member) => member.accountId)
            .filter((accountId) => accountId !== owner.accountId);
          const blocked = members.length === 0 ? new Set<string>() : await p.blocked(scope, owner.accountId, members);
          const blockers = members.length === 0 ? new Set<string>() : await p.blockers(scope, owner.accountId, members);
          const people = await p.people.byAccounts(scope, [link.createdByAccountId, ...members]);
          const maker: PublicPersonRef | undefined = people.get(link.createdByAccountId);
          if (maker === undefined) return missing();
          // The members who are shown are the ones who have been in longest: not the holder, nobody they blocked or who blocked them,
          // and nobody without a public profile to show.
          const faces = members
            .filter((accountId) => !blocked.has(accountId) && !blockers.has(accountId))
            .flatMap((accountId) => {
              const person = people.get(accountId);
              return person === undefined ? [] : [person];
            })
            .slice(0, ROOM_LINK_FACES_MAX);
          return ok(
            RoomLinkPreviewSchema.parse({
              ...roomEnvelope(scope),
              readId,
              status: 'available',
              name: standing.room.name,
              identity: identityOf(standing.room),
              maker,
              faces,
              memberCount: await p.rooms.memberTotal(lock),
            }),
          );
        },
      );
      return result.kind === 'entered' ? result.value : refuse('unavailable');
    },

    /**
     * Joins the room a link is for, as an ordinary member with the AI off. A holder who is a member already, or who made the link, is
     * accepted and nothing changes. A holder who was blocked or blocked the person who made the link, was removed from the room, has no
     * sharing profile, or holds a link to a room that is gone, is `unavailable` and cannot tell which. Otherwise a link that ran out, one
     * taken back and a full room are answered exactly, writing nothing. Joining tells the members who asked to hear of everything and
     * sends the person who made the link a friend request, when Social's rules allow one.
     */
    async joinRoomByLink(authority: PersonalAuthority, input: unknown): Promise<Result<JoinRoomByLinkResult>> {
      const parsed = JoinRoomByLinkSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const command = parsed.data;
      const tokenHash = p.linkSecrets.digest(command.token);
      // What a holder is told when a real link did not let them in; set by `decide`, which writes nothing in that case.
      const told: {
        /** The member who made the link, once the link is known: the person a new member's friend request goes to. */
        maker?: string;
        refusal?: {
          readonly reason: 'link_expired' | 'link_revoked' | 'room_full';
          readonly envelope: ReturnType<typeof roomEnvelope>;
        };
      } = {};
      const result = await p.withScope(
        authority,
        async (scope): Promise<Result<z.infer<typeof RoomLinkJoinAcceptanceSchema>>> => {
          if (scope.authority.actor.kind !== 'account') return refuse('unavailable');
          const found = await p.links.byHash(scope, tokenHash);
          if (found === undefined) return refuse('unavailable');
          const gate = await p.fenceOwn(scope);
          if (gate.kind !== 'active') return refuse('unavailable');
          const owner = gate.owner;
          const lock = await p.rooms.lock(scope, found.roomId, 'write');
          if (lock === undefined) return refuse('unavailable');
          const entered = await enterLocked(p, lock, owner);
          const link = await p.links.byHashIn(lock, tokenHash);
          if (link === undefined) return refuse('unavailable');
          if (link.createdByAccountId !== owner.accountId) told.maker = link.createdByAccountId;
          return runEntered(p, scope, entered, {
            operation: 'rooms.room-link-join',
            commandId: command.commandId,
            roomId: found.roomId,
            // The receipt remembers the secret only as its hash.
            request: { commandId: command.commandId, tokenHash },
            acceptance: RoomLinkJoinAcceptanceSchema,
            requires: 'anyone',
            mode: 'write',
            async decide({ scope: inScope, entered: inRoom, member, now }) {
              const accepted = (joined: boolean) =>
                RoomLinkJoinAcceptanceSchema.parse({
                  ...receiptBase(inScope, now, command.commandId),
                  operation: 'room.link-join',
                  roomId: found.roomId,
                  joined,
                });
              // Already in, or the one who made the link: nothing to do, and nothing to tell.
              if (member !== undefined) return ok(() => Promise.resolve(accepted(false)));
              const verdict = await verdictOf(p, inScope, inRoom, link, 'joining');
              if (verdict === 'unavailable') return refuse('unavailable');
              if (verdict !== 'usable') {
                told.refusal = { reason: verdict, envelope: roomEnvelope(inScope) };
                return refuse('unavailable');
              }
              return ok(async () => {
                await p.rooms.join(lock, owner.accountId, defaultAiLevel(inRoom.standing.room.kind), now);
                await tellJoined(p, inScope, inRoom, now);
                await p.rooms.announce(lock, now);
                return accepted(true);
              });
            },
          });
        },
      );
      if (result.kind !== 'entered') return refuse('unavailable');
      if (result.value.kind === 'ok') {
        // The friend request is a second step in a second transaction: it takes the friendship row, and a transaction may hold one
        // shared row at a time, the room's. Joining has committed by now; a request that is not allowed, or not possible, changes nothing,
        // and one that fails (a lock timeout, say) is recorded and never undoes the join the person was just accepted into.
        const { joined, replayed } = result.value.value;
        if (joined && !replayed && told.maker !== undefined) {
          try {
            await requestFriendshipFrom(authority, told.maker);
          } catch (error) {
            p.logEvent('rooms.link_join_friend_request_failed', { error });
          }
        }
        return ok(result.value.value);
      }
      if (told.refusal !== undefined)
        return ok(
          RoomLinkJoinRefusalSchema.parse({
            ...told.refusal.envelope,
            commandId: command.commandId,
            outcome: 'refused',
            reason: told.refusal.reason,
          }),
        );
      return result.value;
    },
  };
}
