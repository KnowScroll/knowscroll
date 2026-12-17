import {
  MAX_THREAD_FRIENDS,
  ContentThreadCreationSchema,
  CreateContentThreadSchema,
  InviteToThreadSchema,
  LeaveThreadSchema,
  MarkThreadReadSchema,
  MuteThreadSchema,
  ReactToThreadMessageSchema,
  RespondToThreadInvitationSchema,
  SendThreadMessageSchema,
  ThreadInvitationResponseAcceptanceSchema,
  ThreadInviteAcceptanceSchema,
  ThreadLeaveAcceptanceSchema,
  ThreadMuteAcceptanceSchema,
  ThreadMessageAcceptanceSchema,
  ThreadReactionAcceptanceSchema,
  ThreadReadAcceptanceSchema,
  type SendThreadBody,
  type SnippetAnchor,
} from '@knowscroll/contracts';
import type { z } from 'zod';
import type { SnippetAnchorInput, StoredSnippetAnchor } from '../../content/public.js';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { acceptedReadThrough } from '../domain/conversations.js';
import { canTakePart, hasSeatFor, invitable } from '../domain/threads.js';
import { refuse, type Result } from './ports.js';
import { planReaction, resolveReplyTarget } from './reactions.js';
import { inboxOf, makeThreadCommandFrame, ok, participants, takingPart } from './thread-command-frame.js';
import { threadRefOf } from './thread-gate.js';
import type { ThreadPorts, ThreadRow } from './thread-ports.js';

/** The content port's anchor input from the wire anchor: personal values travel only when the sender confirmed them. */
function anchorInput(anchor: SnippetAnchor): SnippetAnchorInput {
  if (anchor.kind !== 'scroll_block' || anchor.settings === undefined) {
    return anchor.kind === 'scroll_block'
      ? { kind: anchor.kind, blockId: anchor.blockId, blockType: anchor.blockType, blockVersion: anchor.blockVersion }
      : anchor;
  }
  return {
    kind: 'scroll_block',
    blockId: anchor.blockId,
    blockType: anchor.blockType,
    blockVersion: anchor.blockVersion,
    settings: { snapshot: anchor.settings.snapshot, confirmPersonal: anchor.settings.confirmPersonal === true },
  };
}

/**
 * The commands of content threads: create, send, answer an invitation, mark read and leave. Each
 * runs in the caller's personal scope in the lock order of the blueprint: personal root, own
 * account gate, the thread's own root. The receipt, the effects and the inbox hints commit
 * together; hints go out only after that commit and carry no content. A retry with the same
 * command and body returns the first acceptance after current authority is checked again; the
 * same command with another body is refused. A refusal writes no receipt.
 */
export function makeThreadCommands(p: ThreadPorts) {
  const { receiptKey, receiptBase, inThread } = makeThreadCommandFrame(p);

  /** The thread a retried create already made: current authority first, then the stored acceptance. */
  async function replayCreate(
    scope: PersonalScopeTx,
    ownAccountId: string,
    threadId: string,
    key: ReturnType<typeof receiptKey>,
  ): Promise<Result<z.infer<typeof ContentThreadCreationSchema>>> {
    const lock = await p.threads.lock(scope, threadId, 'write');
    if (!lock) return refuse('unavailable');
    const receipt = await p.store.findReceipt(lock, key);
    if (receipt.kind === 'refused') return receipt;
    if (receipt.kind === 'new') return refuse('unavailable');
    const loaded = await p.threads.load(lock, ownAccountId);
    if (!loaded || !canTakePart(loaded.own)) return refuse('unavailable');
    return ok({ ...ContentThreadCreationSchema.parse(receipt.outcome), replayed: true });
  }

  /**
   * The checked anchor of a snippet send, or the refusal. A snippet points into the thread's own
   * sequence (its root, or the units of the declared series it belongs to), so a thread cannot be made
   * a place to post other content; an anchor that does not fit is invalid input, and a source that is
   * not the current admitted revision is unavailable.
   */
  async function checkSnippet(
    scope: PersonalScopeTx,
    thread: ThreadRow,
    body: Extract<SendThreadBody, { kind: 'snippet' }>,
  ): Promise<Result<StoredSnippetAnchor>> {
    const sequence = await p.readSequence(scope, thread.root);
    const episodes = sequence === undefined ? [] : sequence.kind === 'single' ? [sequence.unit] : sequence.units;
    if (!episodes.some((unit) => unit.assetId === body.target.assetId.toLowerCase())) return refuse('invalid_input');
    const checked = await p.validateSnippet(scope, body.target, anchorInput(body.anchor));
    if (checked.status === 'invalid') return refuse('invalid_input');
    if (checked.status === 'unavailable') return refuse('unavailable');
    return ok(checked.anchor);
  }

  return {
    /**
     * Starts a thread on a current Reel or Scroll with current friends. The starter is a member; each
     * friend is invited and joins only by answering. Every friend must be a current friend, the root
     * must be the current admitted revision, and one failure makes the whole command unavailable
     * without saying which. A retry with the same command returns the same thread.
     */
    async create(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof ContentThreadCreationSchema>>> {
      const parsed = CreateContentThreadSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const command = parsed.data;
      const result = await p.withScope(authority, async (scope) => {
        if (scope.authority.actor.kind !== 'account') return refuse('unavailable');
        const gate = await p.fenceOwn(scope);
        if (gate.kind !== 'active') return refuse('unavailable');
        const owner = gate.owner;
        const operation = 'social.thread-create';
        const key = receiptKey(scope, operation, command.commandId, command);
        const threadId = p.threadIdFor(owner.accountId, command.commandId);
        if (await p.threads.exists(scope, threadId)) return replayCreate(scope, owner.accountId, threadId, key);

        const starter = await p.store.profile(scope, { accountId: owner.accountId });
        const friends = await p.threads.friends(scope, owner.accountId, command.friendPersonIds);
        const [rootCard] = await p.conversations.cards(scope, [command.root]);
        const everyoneInvitable =
          friends.length === command.friendPersonIds.length && friends.every((friend) => invitable(friend));
        if (!starter || !everyoneInvitable || rootCard?.status !== 'available') return refuse('unavailable');

        const now = p.now();
        const lock = await p.threads.lock(scope, threadId, { create: now });
        if (!lock) return refuse('unavailable');
        const receipt = await p.store.findReceipt(lock, key);
        if (receipt.kind !== 'new') return refuse('unavailable');
        await p.store.beginReceipt(lock, key);
        const membershipId = p.newId();
        await p.threads.create(lock, {
          threadId,
          name: command.name,
          root: command.root,
          starter: { accountId: owner.accountId, membershipId },
          invited: friends.map((friend) => ({
            accountId: friend.accountId,
            membershipId: p.newId(),
            lineage: friend.lineage!,
          })),
          now,
        });
        await p.conversations.announce(
          lock,
          [
            { accountId: owner.accountId, universeId: owner.universeId },
            ...friends.map((friend) => ({ accountId: friend.accountId, universeId: friend.universeId })),
          ],
          () => p.newId(),
        );
        const acceptance = ContentThreadCreationSchema.parse({
          ...receiptBase(scope, now, command.commandId),
          operation: 'thread.create',
          thread: { threadId, membershipId, membershipRevision: 1 },
        });
        await p.store.receipt(lock, key, acceptance);
        return ok(acceptance);
      });
      return result.kind === 'entered' ? result.value : refuse('unavailable');
    },

    /**
     * Sends a text message or a snippet. A snippet is checked against the exact current revision
     * (Reel range inside the duration, passage on a stable block with its quote, block settings from
     * the block's own declarations, personal values only with confirmation); the message and its anchor
     * commit together. A reply names a message of this same thread; anything else is refused. Sending is
     * not consumption evidence for anyone.
     */
    send(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof ThreadMessageAcceptanceSchema>>> {
      const parsed = SendThreadMessageSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return inThread(authority, {
        operation: 'social.thread-send',
        command,
        request: command,
        acceptance: ThreadMessageAcceptanceSchema,
        async decide(context) {
          const { scope, entered, now } = context;
          const body = command.body;
          const snippet = body.kind === 'snippet' ? await checkSnippet(scope, entered.thread, body) : undefined;
          if (snippet?.kind === 'refused') return snippet;
          const reply = await resolveReplyTarget(
            p.conversations,
            entered.lock,
            entered.thread.threadId,
            command.replyTo,
          );
          if (reply.kind === 'refused') return reply;
          return ok({
            write: async () => {
              const messageId = p.newId();
              const stored = await p.conversations.append(entered.lock, entered.thread.threadId, {
                messageId,
                commandId: command.commandId,
                authorAccountId: entered.owner.accountId,
                recordedAt: now,
                ...(reply.value === undefined ? {} : { replyToSequence: reply.value }),
                ...(body.kind === 'text'
                  ? { text: body.text }
                  : { content: body.target, ...(body.note === undefined ? {} : { note: body.note }) }),
              });
              if (snippet?.kind === 'ok') await p.threads.saveSnippet(entered.lock, messageId, snippet.value);
              return ThreadMessageAcceptanceSchema.parse({
                ...receiptBase(scope, now, command.commandId),
                operation: 'thread.send',
                thread: threadRefOf(entered),
                messageId,
                messageSequence: stored.sequence,
                sent: body.kind === 'text' ? { kind: 'text' } : { kind: 'snippet', anchor: body.anchor.kind },
              });
            },
            announce: takingPart(entered),
          });
        },
      });
    },

    /**
     * Puts one of the five reactions on a message of this thread, or takes it off. The wanted state is the
     * command, so a repeat is accepted without a change; a change gives the message a fresh change number
     * and every participant's inbox hears of it. Not consumption evidence for anyone.
     */
    react(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof ThreadReactionAcceptanceSchema>>> {
      const parsed = ReactToThreadMessageSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return inThread(authority, {
        operation: 'social.thread-react',
        command,
        request: command,
        acceptance: ThreadReactionAcceptanceSchema,
        async decide(context) {
          const { scope, entered, now } = context;
          const plan = await planReaction(p.conversations, entered.lock, {
            conversationId: entered.thread.threadId,
            messageId: command.messageId,
            accountId: entered.owner.accountId,
            kind: command.kind,
            present: command.present,
            now,
          });
          if (plan.kind === 'refused') return plan;
          return ok({
            write: async () => {
              if (plan.value.changed) await plan.value.apply();
              return ThreadReactionAcceptanceSchema.parse({
                ...receiptBase(scope, now, command.commandId),
                operation: 'thread.react',
                thread: threadRefOf(entered),
                messageId: command.messageId,
                kind: command.kind,
                present: command.present,
                changed: plan.value.changed,
              });
            },
            announce: plan.value.changed ? takingPart(entered) : [],
          });
        },
      });
    },

    /**
     * Invites one current friend into a thread that has started (D-510). Everybody who takes part sees the line and the name
     * at once; the friend gets the invitation. Each thing that stands in the way gets the same refusal: not a friend, in the
     * thread already, no room left, or a block between the friend and somebody who has a place or whose words are
     * still there. The last one is looked at here and not when a thread starts (D-046), because a friend who comes later can
     * read what that person already wrote.
     */
    invite(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof ThreadInviteAcceptanceSchema>>> {
      const parsed = InviteToThreadSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return inThread(authority, {
        operation: 'social.thread-invite',
        command,
        request: command,
        acceptance: ThreadInviteAcceptanceSchema,
        async decide(context) {
          const { scope, entered, now } = context;
          const [friend] = await p.threads.friends(scope, entered.owner.accountId, [command.personId]);
          if (
            friend === undefined ||
            !invitable(friend) ||
            !hasSeatFor(entered.members, friend.accountId, MAX_THREAD_FRIENDS + 1)
          )
            return refuse('unavailable');
          const seated = entered.members.filter((member) => member.seated).map((member) => member.accountId);
          const others = new Set([...seated, ...(await p.threads.authors(entered.lock))]);
          const blocked = await p.places.blockedWith(entered.lock, friend.accountId, [...others]);
          if (blocked.size > 0) return refuse('unavailable');
          return ok({
            write: async () => {
              // Whoever lost a place without leaving may still have these from then.
              await p.places.remove(entered.lock, friend.accountId);
              await p.calls.removeOf(entered.lock, friend.accountId);
              await p.threads.invite(entered.lock, {
                accountId: friend.accountId,
                membershipId: p.newId(),
                inviterAccountId: entered.owner.accountId,
                lineage: friend.lineage!,
                afterSequence: entered.thread.lastSequence,
                now,
              });
              return ThreadInviteAcceptanceSchema.parse({
                ...receiptBase(scope, now, command.commandId),
                operation: 'thread.invite',
                thread: threadRefOf(entered),
                personId: command.personId,
              });
            },
            announce: [...takingPart(entered), { accountId: friend.accountId, universeId: friend.universeId }],
          });
        },
      });
    },

    /**
     * Joins or declines. Joining makes the history readable and tells the other participants' inboxes
     * (their list of people changed); declining ends the invitation and tells only the caller's own.
     */
    respond(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof ThreadInvitationResponseAcceptanceSchema>>> {
      const parsed = RespondToThreadInvitationSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return inThread(authority, {
        operation: 'social.thread-respond',
        command,
        request: command,
        acceptance: ThreadInvitationResponseAcceptanceSchema,
        entry: 'participant_or_invitee',
        decide(context) {
          const { scope, entered, now } = context;
          if (!entered.own.pending) return Promise.resolve(refuse('unavailable'));
          return Promise.resolve(
            ok({
              write: async () => {
                await p.threads.respond(entered.lock, entered.owner.accountId, command.response, now);
                return ThreadInvitationResponseAcceptanceSchema.parse({
                  ...receiptBase(scope, now, command.commandId),
                  operation: 'thread.respond',
                  response: command.response,
                  thread: threadRefOf(entered),
                });
              },
              announce: command.response === 'join' ? participants(entered) : [inboxOf(entered.own)],
            }),
          );
        },
      });
    },

    /** Moves the caller's private read position forward; it never moves back or past the newest message. */
    markRead(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof ThreadReadAcceptanceSchema>>> {
      const parsed = MarkThreadReadSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return inThread(authority, {
        operation: 'social.thread-read',
        command,
        request: command,
        acceptance: ThreadReadAcceptanceSchema,
        decide(context) {
          const { scope, entered, now } = context;
          const accepted = acceptedReadThrough(
            entered.own.readThroughSequence,
            command.throughSequence,
            entered.thread.lastSequence,
          );
          if (accepted === undefined) return Promise.resolve(refuse('invalid_input'));
          const moved = accepted !== entered.own.readThroughSequence;
          return Promise.resolve(
            ok({
              write: async () => {
                if (moved)
                  await p.conversations.setReadThrough(
                    entered.lock,
                    entered.thread.threadId,
                    entered.owner.accountId,
                    accepted,
                  );
                return ThreadReadAcceptanceSchema.parse({
                  ...receiptBase(scope, now, command.commandId),
                  operation: 'thread.read',
                  thread: threadRefOf(entered),
                  requestedThroughSequence: command.throughSequence,
                  acceptedThroughSequence: accepted,
                });
              },
              announce: moved ? [inboxOf(entered.own)] : [],
            }),
          );
        },
      });
    },

    /** Mutes or unmutes the thread for the caller only (D-509). Only somebody who takes part can. */
    mute(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof ThreadMuteAcceptanceSchema>>> {
      const parsed = MuteThreadSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return inThread(authority, {
        operation: 'social.thread-mute',
        command,
        request: command,
        acceptance: ThreadMuteAcceptanceSchema,
        decide(context) {
          const { scope, entered, now } = context;
          const changed = command.muted !== entered.own.muted;
          return Promise.resolve(
            ok({
              write: async () => {
                if (changed)
                  await p.conversations.setMuted(
                    entered.lock,
                    entered.thread.threadId,
                    entered.owner.accountId,
                    command.muted,
                  );
                return ThreadMuteAcceptanceSchema.parse({
                  ...receiptBase(scope, now, command.commandId),
                  operation: 'thread.mute',
                  thread: threadRefOf(entered),
                  muted: command.muted,
                });
              },
              announce: changed ? [inboxOf(entered.own)] : [],
            }),
          );
        },
      });
    },

    /**
     * Ends the caller's place. The thread goes on for the others; whoever the caller invited now stands
     * on their own membership. The caller's messages stay, and their party place (D-065) and their picks on the
     * thread's calls (D-156) are deleted.
     */
    leave(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof ThreadLeaveAcceptanceSchema>>> {
      const parsed = LeaveThreadSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return inThread(authority, {
        operation: 'social.thread-leave',
        command,
        request: command,
        acceptance: ThreadLeaveAcceptanceSchema,
        decide(context) {
          const { scope, entered, now } = context;
          return Promise.resolve(
            ok({
              write: async () => {
                await p.places.remove(entered.lock, entered.owner.accountId);
                await p.calls.removeOf(entered.lock, entered.owner.accountId);
                await p.threads.leave(entered.lock, entered.owner.accountId, now);
                return ThreadLeaveAcceptanceSchema.parse({
                  ...receiptBase(scope, now, command.commandId),
                  operation: 'thread.leave',
                  thread: threadRefOf(entered),
                });
              },
              announce: participants(entered),
            }),
          );
        },
      });
    },
  };
}
