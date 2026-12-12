import {
  CreatePrivateRoomSchema,
  DeleteRoomSchema,
  PrivateRoomCreationSchema,
  RemoveRoomMemberSchema,
  RenameRoomSchema,
  RoomInvitesOpenAcceptanceSchema,
  RoomLookAcceptanceSchema,
  RoomDeletionAcceptanceSchema,
  RoomMemberRemovalAcceptanceSchema,
  RoomRenameAcceptanceSchema,
  SetInvitesOpenSchema,
  SetRoomLookSchema,
} from '@knowscroll/contracts';
import type { z } from 'zod';
import type { PersonalAuthority } from '../../identity/public.js';
import {
  PRIVATE_ROOM_DESCRIPTION,
  canMakeAnother,
  fitsInRoom,
  makerMayRemove,
  privateRoomSlug,
} from '../domain/private-rooms.js';
import { receiptBase, runCommand, runEntered } from './command.js';
import { enterLocked } from './gate.js';
import { kitOfDraft, kitProblem } from './kit.js';
import { deleteRoomNow, sendOut } from './member-exit.js';
import { ok, refuse, type Result, type RoomPorts } from './ports.js';

/**
 * The commands of a private room: making one, and what its maker does with it (rename, change the look, turn invitations by other
 * members on or off, remove a person, delete it). A private room has no topic and no AI. Each command runs in the caller's personal scope and the
 * room's write lock and commits its effect and receipt together, like the commands that change who is in a room. Inviting friends
 * and leaving are the ordinary room commands.
 */
export function makePrivateRooms(p: RoomPorts) {
  return {
    /**
     * Makes a private room: the caller becomes its maker and first member, its General is empty, and each named friend (a current friend
     * of the caller) is invited. A person who already has the most private rooms they may make (not counting deleted ones) is refused with
     * `limit_reached`, and a room is refused when the caller and the friends do not fit in it. The room's ID follows from the caller and
     * the command ID, so the same command again finds the room it made and returns its receipt instead of making a second one.
     */
    async createPrivateRoom(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof PrivateRoomCreationSchema>>> {
      const parsed = CreatePrivateRoomSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const command = parsed.data;
      // The palette must read, as for every room's look; the vocabulary itself the schema already checked.
      if (kitProblem(command.look) !== undefined) return refuse('invalid_input');
      const result = await p.withScope(
        authority,
        async (scope): Promise<Result<z.infer<typeof PrivateRoomCreationSchema>>> => {
          if (scope.authority.actor.kind !== 'account') return refuse('unavailable');
          const gate = await p.fenceOwn(scope);
          if (gate.kind !== 'active') return refuse('unavailable');
          const owner = gate.owner;
          const roomId = p.idFor(`rooms.private-room:${owner.accountId}:${command.commandId}`);
          const now = p.now();
          let invitees: readonly string[] | undefined;
          if (!(await p.rooms.exists(scope, roomId))) {
            // Everything that can refuse is asked before the room is written, so a refusal leaves nothing behind.
            if (!(await p.people.hasProfile(scope, owner.accountId))) return refuse('unavailable');
            if (!canMakeAnother(await p.rooms.madeBy(scope, owner.accountId), p.privateRooms.perMaker))
              return refuse('limit_reached');
            const friends = new Set<string>();
            for (const personId of command.friendPersonIds) {
              const friend = await p.friends.byPerson(scope, owner.accountId, personId);
              if (friend === undefined) return refuse('unavailable');
              friends.add(friend);
            }
            if (!fitsInRoom({ current: 1, adding: friends.size, limit: p.privateRooms.maxMembers }))
              return refuse('invalid_input');
            invitees = [...friends];
            await p.rooms.createPrivate(scope, {
              roomId,
              slug: privateRoomSlug(roomId),
              name: command.name,
              description: PRIVATE_ROOM_DESCRIPTION,
              makerAccountId: owner.accountId,
              kit: kitOfDraft(command.look),
              now,
            });
          }
          const lock = await p.rooms.lock(scope, roomId, 'write');
          if (lock === undefined) return refuse('unavailable');
          const entered = await enterLocked(p, lock, owner);
          return runEntered(p, scope, entered, {
            operation: 'rooms.private-room-create',
            commandId: command.commandId,
            roomId,
            request: command,
            acceptance: PrivateRoomCreationSchema,
            requires: 'anyone',
            mode: 'write',
            decide({ scope: inScope, now: at }) {
              if (invitees === undefined) return Promise.resolve(refuse('unavailable'));
              const toInvite = invitees;
              return Promise.resolve(
                ok(async () => {
                  await p.rooms.join(lock, owner.accountId, 'off', at);
                  for (const inviteeAccountId of toInvite)
                    await p.rooms.invite(lock, { inviteeAccountId, inviterAccountId: owner.accountId, now: at });
                  await p.rooms.announce(lock, at);
                  return PrivateRoomCreationSchema.parse({
                    ...receiptBase(inScope, at, command.commandId),
                    operation: 'room.create-private',
                    roomId,
                  });
                }),
              );
            },
          });
        },
      );
      return result.kind === 'entered' ? result.value : refuse('unavailable');
    },

    /** The maker renames the room. The same name again is accepted. */
    renameRoom(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof RoomRenameAcceptanceSchema>>> {
      const parsed = RenameRoomSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.room-rename',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: RoomRenameAcceptanceSchema,
        requires: 'maker',
        mode: 'write',
        decide({ scope, entered, now }) {
          return Promise.resolve(
            ok(async () => {
              await p.rooms.rename(entered.lock, command.name);
              await p.rooms.announce(entered.lock, now);
              return RoomRenameAcceptanceSchema.parse({
                ...receiptBase(scope, now, command.commandId),
                operation: 'room.rename',
                roomId: command.roomId,
              });
            }),
          );
        },
      });
    },

    /** The maker gives the room a new look. The palette must read, as for every room's look. */
    setRoomLook(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof RoomLookAcceptanceSchema>>> {
      const parsed = SetRoomLookSchema.safeParse(input);
      if (!parsed.success || kitProblem(parsed.data.look) !== undefined)
        return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.room-look',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: RoomLookAcceptanceSchema,
        requires: 'maker',
        mode: 'write',
        decide({ scope, entered, now }) {
          return Promise.resolve(
            ok(async () => {
              await p.rooms.setLook(entered.lock, kitOfDraft(command.look), now);
              await p.rooms.announce(entered.lock, now);
              return RoomLookAcceptanceSchema.parse({
                ...receiptBase(scope, now, command.commandId),
                operation: 'room.look',
                roomId: command.roomId,
              });
            }),
          );
        },
      });
    },

    /** The maker turns invitations by other members on or off. The maker may always invite. The same value again is accepted. */
    setInvitesOpen(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof RoomInvitesOpenAcceptanceSchema>>> {
      const parsed = SetInvitesOpenSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.room-invites-open',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: RoomInvitesOpenAcceptanceSchema,
        requires: 'maker',
        mode: 'write',
        decide({ scope, entered, now }) {
          return Promise.resolve(
            ok(async () => {
              await p.rooms.setInvitesOpen(entered.lock, command.open);
              await p.rooms.announce(entered.lock, now);
              return RoomInvitesOpenAcceptanceSchema.parse({
                ...receiptBase(scope, now, command.commandId),
                operation: 'room.invites-open',
                roomId: command.roomId,
                open: command.open,
              });
            }),
          );
        },
      });
    },

    /**
     * The maker removes another current member. The person can read nothing more and cannot join again, by invitation or by link
     * (as for a moderator's removal). The maker cannot remove themselves: they leave, and the room passes on.
     */
    removeMember(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof RoomMemberRemovalAcceptanceSchema>>> {
      const parsed = RemoveRoomMemberSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.room-remove-member',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: RoomMemberRemovalAcceptanceSchema,
        requires: 'maker',
        mode: 'write',
        async decide({ scope, entered, now }) {
          const { lock, owner } = entered;
          const targetAccountId = await p.people.accountOf(scope, command.personId);
          const target = targetAccountId === undefined ? undefined : await p.rooms.memberOf(lock, targetAccountId);
          if (targetAccountId === undefined || target === undefined || target.endedBy !== null)
            return refuse('unavailable');
          if (!makerMayRemove({ accountId: owner.accountId }, { accountId: targetAccountId }))
            return refuse('unavailable');
          return ok(async () => {
            await sendOut(p, lock, targetAccountId, 'removed', now);
            await p.rooms.announce(lock, now);
            return RoomMemberRemovalAcceptanceSchema.parse({
              ...receiptBase(scope, now, command.commandId),
              operation: 'room.remove-member',
              roomId: command.roomId,
            });
          });
        },
      });
    },

    /**
     * The maker deletes the room. It is hidden from every member in the same transaction (its status becomes `deleted`, and from then on
     * every read and command treats it as a room that is not there), and the job that deletes its rows is queued in it too. A second
     * delete finds no room and is `unavailable`, and queues nothing.
     */
    deleteRoom(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof RoomDeletionAcceptanceSchema>>> {
      const parsed = DeleteRoomSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.room-delete',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: RoomDeletionAcceptanceSchema,
        requires: 'maker',
        mode: 'write',
        decide({ scope, entered, now }) {
          return Promise.resolve(
            ok(async () => {
              await deleteRoomNow(p, scope, entered.lock);
              // Open devices read the room again and find it gone.
              await p.rooms.announce(entered.lock, now);
              return RoomDeletionAcceptanceSchema.parse({
                ...receiptBase(scope, now, command.commandId),
                operation: 'room.delete',
                roomId: command.roomId,
              });
            }),
          );
        },
      });
    },
  };
}
