import {
  CreateDiscussionSchema,
  DiscussionCreationSchema,
  DiscussionPinAcceptanceSchema,
  HideRoomMessageSchema,
  MarkUsefulSchema,
  PinDiscussionSchema,
  ReactToRoomMessageSchema,
  RoomMessageAcceptanceSchema,
  RoomMessageHidingAcceptanceSchema,
  RoomReactionAcceptanceSchema,
  SendRoomMessageSchema,
  UsefulAcceptanceSchema,
  type NewDebate,
  type SendRoomBody,
  type SnippetAnchor,
} from '@knowscroll/contracts';
import type { z } from 'zod';
import type { SnippetAnchorInput, StoredSnippetAnchor } from '../../content/public.js';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { planReaction, resolveReplyTarget, type ReactionStore } from '../../messages/public.js';
import { NOT_COVERED_LINE } from '../domain/residents/answer-support.js';
import { closesAtOf, debateStartProblem } from '../domain/debate.js';
import { mayWake, roomAcceptsPosts } from '../domain/membership.js';
import { titleFrom } from '../domain/titles.js';
import { usefulRefusal } from '../domain/useful.js';
import { usefulEarnsStar } from '../domain/sky.js';
import { askDecisionFor, queueAsk } from './residents/ask-turn.js';
import { scheduleCastCheck } from './residents/cast-schedule.js';
import { receiptBase, runCommand } from './command.js';
import { isGreetingOnly } from './greetings.js';
import { askedResident, recordMentionNotices, storedMentionsOf } from './mentions.js';
import { awardStar, skyTopicOf } from './sky.js';
import {
  ok,
  refuse,
  type ContentCard,
  type ContentRef,
  type DiscussionRow,
  type Result,
  type RoomLock,
  type RoomPorts,
  type TopicTag,
} from './ports.js';

/** The content port's anchor input from the wire anchor: personal values travel only when the sender confirmed them. */
function anchorInput(anchor: SnippetAnchor): SnippetAnchorInput {
  if (anchor.kind !== 'scroll_block') return anchor;
  if (anchor.settings === undefined)
    return {
      kind: anchor.kind,
      blockId: anchor.blockId,
      blockType: anchor.blockType,
      blockVersion: anchor.blockVersion,
    };
  return {
    kind: 'scroll_block',
    blockId: anchor.blockId,
    blockType: anchor.blockType,
    blockVersion: anchor.blockVersion,
    settings: { snapshot: anchor.settings.snapshot, confirmPersonal: anchor.settings.confirmPersonal === true },
  };
}

/** The title a card gives a discussion: the content's own title, as the sender saw it. */
function cardTitle(card: ContentCard): string {
  const metadata =
    card.status === 'available' ? card.metadata : card.status === 'corrected' ? card.current.metadata : undefined;
  return titleFrom(metadata?.title ?? '', 'Shared');
}

/** What a new discussion begins with: its title, an optional tag and root, the message it began from and where its card goes. */
interface StartingPoint {
  readonly title: string;
  /** The title is the first words of the message the topic began from (not typed by the starter): see `shownTitle`. */
  readonly titleDerived?: boolean;
  readonly tag?: TopicTag | undefined;
  readonly root?: ContentRef;
  readonly originMessageId?: string;
  /** The discussion a topic card is left in: set only for a topic that began from a message with words. */
  readonly cardIn?: string;
  /** The two sides and close of a debate: with the tag `debate` and with no other tag (D-176). */
  readonly debate?: NewDebate;
}

/**
 * The commands of discussions: start one, send a message, and the moderator's pin and hide. Each
 * runs in the caller's personal scope and the room's lock (FOR SHARE: who is in does not change
 * here), checks that the caller is a member (a moderator for the last two), and commits its effect
 * and receipt together. Counters are atomic increments on the discussion row. A message is
 * conversation: nothing here is consumption evidence for anyone.
 */
export function makeDiscussionCommands(p: RoomPorts) {
  /** The content a discussion or message may name: the current admitted revision, as an available card. */
  async function availableCard(scope: PersonalScopeTx, ref: ContentRef): Promise<ContentCard | undefined> {
    const [card] = await p.readContent(scope, [ref]);
    return card?.status === 'available' ? card : undefined;
  }

  /**
   * The checked anchor of a snippet send, or the refusal. A snippet points into the discussion's own
   * sequence (its root, or the units of the declared series it belongs to), so a discussion cannot be
   * made a place to post other content; an anchor that does not fit is invalid input, and a source
   * that is not the current admitted revision is unavailable.
   */
  async function checkSnippet(
    scope: PersonalScopeTx,
    discussion: DiscussionRow,
    body: Extract<SendRoomBody, { kind: 'snippet' }>,
  ): Promise<Result<StoredSnippetAnchor>> {
    if (discussion.root === null) return refuse('invalid_input');
    const sequence = await p.readSequence(scope, discussion.root);
    const episodes = sequence === undefined ? [] : sequence.kind === 'single' ? [sequence.unit] : sequence.units;
    if (!episodes.some((unit) => unit.assetId === body.target.assetId.toLowerCase())) return refuse('invalid_input');
    const checked = await p.validateSnippet(scope, body.target, anchorInput(body.anchor));
    if (checked.status === 'invalid') return refuse('invalid_input');
    if (checked.status === 'unavailable') return refuse('unavailable');
    return ok(checked.anchor);
  }

  /**
   * What a new discussion begins with, from how it was asked for: words (a topic), a Reel or Scroll (a content
   * thread) or a message of this room. A card for content starts a content thread about it; a message with words
   * starts a topic that begins with it and leaves a card where it was (D-167); anything else is unavailable.
   */
  async function resolveStart(
    scope: PersonalScopeTx,
    lock: RoomLock,
    accountId: string,
    start: z.infer<typeof CreateDiscussionSchema>['start'],
  ): Promise<Result<StartingPoint>> {
    if (start.kind === 'topic') {
      if (debateStartProblem(start.tag, start.debate) !== undefined) return refuse('invalid_input');
      return ok({
        title: start.title,
        tag: start.tag,
        ...(start.debate === undefined ? {} : { debate: start.debate }),
      });
    }
    if (start.kind === 'content') {
      const card = await availableCard(scope, start.root);
      return card === undefined
        ? refuse('unavailable')
        : ok({ root: start.root, title: start.title ?? cardTitle(card) });
    }
    const origin = await p.discussions.messageInRoom(lock, start.messageId);
    if (origin === undefined || origin.discussionId !== start.discussionId) return refuse('unavailable');
    const { message } = origin;
    if (message.hidden) return refuse('unavailable');
    if (message.content !== null) {
      const card = await availableCard(scope, message.content);
      if (card === undefined) return refuse('unavailable');
      return ok({ root: message.content, originMessageId: message.messageId, title: start.title ?? cardTitle(card) });
    }
    if (message.text === null) return refuse('unavailable');
    // Only someone who has not blocked the author can read the words to start a topic from them.
    if (
      message.authorAccountId !== null &&
      (await p.blocked(scope, accountId, [message.authorAccountId])).has(message.authorAccountId)
    )
      return refuse('unavailable');
    // A title left as the message's own first words is that person's words, not the starter's: it is shown to a reader
    // only while the message is (D-168). A title the starter changed is theirs.
    const derivedTitle = titleFrom(message.text, 'Topic');
    return ok({
      originMessageId: message.messageId,
      title: start.title ?? derivedTitle,
      titleDerived: start.title === undefined || start.title === derivedTitle,
      tag: start.tag,
      cardIn: start.discussionId,
    });
  }

  /** The discussion of this room, or the refusal; for the commands that act inside one. */
  async function discussionOf(lock: RoomLock, discussionId: string): Promise<Result<DiscussionRow>> {
    const discussion = await p.discussions.load(lock, discussionId);
    return discussion === undefined ? refuse('unavailable') : ok(discussion);
  }

  /**
   * The rooms store as the shared reply and reaction rules see it: the scope is the discussion, which the store looks the
   * message up inside, so a message of another discussion or room is simply not found. A message the caller blocked the author
   * of is collapsed for them, so for them it is as good as removed: a reply or a reaction to it is `unavailable`.
   */
  function messageRules(scope: PersonalScopeTx, accountId: string): ReactionStore<RoomLock> {
    return {
      async messageRef(lock, discussionId, messageId) {
        const ref = await p.discussions.messageRef(lock, discussionId, messageId);
        if (ref === undefined) return undefined;
        const author = ref.authorAccountId;
        const blocked = !ref.removed && author !== null && (await p.blocked(scope, accountId, [author])).has(author);
        return { sequence: ref.sequence, removed: ref.removed || blocked };
      },
      hasReaction: (lock, reaction) => p.discussions.hasReaction(lock, reaction),
      setReaction: (lock, reaction) => p.discussions.setReaction(lock, reaction),
    };
  }

  return {
    /**
     * Starts a discussion in a room that is open: about a topic in words, about a Reel or Scroll the
     * caller names (a content thread), or from a message of this room. A card for content starts a content thread
     * about it; a message with words starts a topic that begins with that message, leaves a card where it was and
     * may carry a tag from a closed list (D-167). A root must be the current admitted revision. Starting a thread
     * from shared content is how a room hears about it; it is not a recommendation and not evidence.
     */
    create(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof DiscussionCreationSchema>>> {
      const parsed = CreateDiscussionSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.discussion-create',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: DiscussionCreationSchema,
        requires: 'member',
        mode: 'read',
        async decide({ scope, entered, now }) {
          const { lock, owner, standing } = entered;
          if (!roomAcceptsPosts(standing.room.status)) return refuse('unavailable');
          const found = await resolveStart(scope, lock, owner.accountId, command.start);
          if (found.kind === 'refused') return found;
          const { title, titleDerived, tag, root, originMessageId, cardIn, debate } = found.value;
          return ok(async () => {
            const discussionId = p.newId();
            await p.discussions.create(lock, {
              discussionId,
              title,
              titleDerived: titleDerived ?? false,
              tag,
              root,
              originMessageId,
              startedByAccountId: owner.accountId,
              // The starter of a question is told when a person answers it, until they say otherwise (D-242).
              notifyAnswer: tag === 'question',
              now,
            });
            if (debate !== undefined)
              await p.debates.insert(lock, {
                discussionId,
                sides: debate.sides,
                closesAt: closesAtOf(now, debate.closesInHours),
              });
            if (cardIn !== undefined) {
              // The original message stays where it was; the card says a topic began from it and keeps updating.
              await p.discussions.append(lock, cardIn, {
                kind: 'person',
                messageId: p.newId(),
                commandId: p.newId(),
                authorAccountId: owner.accountId,
                recordedAt: now,
                topicDiscussionId: discussionId,
              });
              await p.rooms.announce(lock, now);
            }
            return DiscussionCreationSchema.parse({
              ...receiptBase(scope, now, command.commandId),
              operation: 'discussion.create',
              roomId: command.roomId,
              discussionId,
            });
          });
        },
      });
    },

    /**
     * Sends a text message, a card for current content, or a snippet. A snippet is checked against
     * the exact current revision and the discussion's own content; the message and its anchor commit
     * together. A text message may answer another message of the same discussion, and it stores the people and residents its
     * text names (the members and cast of the room now) and leaves an in-app notice for each person it names who should hear of it. A text message that names a resident (@Nova, @Halley) asks it, within the asked-turn bounds (D-167);
     * one that reads as a question or a strong claim queues the check of whether a resident answers it, in the same
     * transaction (D-164). Sending is not consumption evidence for anyone.
     */
    send(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomMessageAcceptanceSchema>>> {
      const parsed = SendRoomMessageSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.discussion-send',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: RoomMessageAcceptanceSchema,
        requires: 'member',
        // A message that names a resident may ask it, and the asked-turn bounds are counts: take the room FOR UPDATE.
        mode: command.body.kind === 'text' ? 'write' : 'read',
        async decide({ scope, entered, now }) {
          const { lock, owner, standing } = entered;
          // A resting engine room takes a member's words and wakes (`RULES.engine.wakeOnMessage`); nothing else wakes it.
          const waking = mayWake(standing.room.kind, standing.room.status);
          if (waking ? command.body.kind !== 'text' : !roomAcceptsPosts(standing.room.status))
            return refuse('unavailable');
          const found = await discussionOf(lock, command.discussionId);
          if (found.kind === 'refused') return found;
          const body = command.body;
          let snippet: StoredSnippetAnchor | undefined;
          if (body.kind === 'content') {
            if ((await availableCard(scope, body.target)) === undefined) return refuse('unavailable');
          } else if (body.kind === 'snippet') {
            const checked = await checkSnippet(scope, found.value, body);
            if (checked.kind === 'refused') return checked;
            snippet = checked.value;
          }
          // A reply answers an available message of this discussion; anything else is the same `unavailable`, and nothing is written.
          const target = await resolveReplyTarget(
            messageRules(scope, owner.accountId),
            lock,
            command.discussionId,
            command.replyTo,
          );
          if (target.kind === 'unavailable') return refuse('unavailable');
          return ok(async () => {
            // The room is open again before the message is stored, in the same transaction and under the same write lock.
            if (waking) await p.rooms.wake(lock);
            const messageId = p.newId();
            const starterGreeting = body.kind === 'text' && found.value.kind === 'general' && isGreetingOnly(body.text);
            const previousHumanAt = starterGreeting ? await p.discussions.lastMessageAt(lock) : undefined;
            const previous =
              body.kind === 'text' ? await p.discussions.messages(lock, command.discussionId, { limit: 2 }) : [];
            const latest = previous.at(-1);
            const beforeLatest = previous.at(-2);
            const answeredAsk =
              latest?.residentId === undefined || latest.residentId === null
                ? undefined
                : (await p.ai.askedFor(lock, [latest.messageId])).get(latest.messageId);
            // Only the original asker continuing a recent resident answer is implicitly addressing it.
            const followUp =
              latest?.residentId !== null &&
              latest?.residentId !== undefined &&
              !latest.hidden &&
              beforeLatest?.hidden === false &&
              latest.text !== NOT_COVERED_LINE &&
              answeredAsk?.byAccountId === owner.accountId &&
              now.getTime() - latest.recordedAt.getTime() <= 10 * 60_000
                ? latest.residentId
                : undefined;
            const stored = await p.discussions.append(lock, command.discussionId, {
              kind: 'person',
              messageId,
              commandId: command.commandId,
              authorAccountId: owner.accountId,
              recordedAt: now,
              ...(target.sequence === undefined ? {} : { replyToSequence: target.sequence }),
              ...(body.kind === 'text'
                ? { text: body.text }
                : { content: body.target, ...(body.note === undefined ? {} : { note: body.note }) }),
            });
            if (snippet !== undefined) await p.discussions.saveSnippet(lock, messageId, snippet);
            if (body.kind === 'text') {
              // What the text names is checked now, against who is in the room now, and stored with the message.
              const mentions = await storedMentionsOf(body.text, standing.room.cast, {
                handles: (names) => p.people.byHandles(scope, names),
                currentMembers: (accountIds) => p.rooms.membersAmong(lock, accountIds),
              });
              await p.discussions.saveMentions(lock, command.discussionId, stored.sequence, mentions);
              // The people it names who should hear of it get an in-app notice in this same transaction, after the message and its
              // mentions are written; each recipient's inbox is hinted last, in account order (see the rooms README, "Lock order").
              await recordMentionNotices(
                {
                  notifyAmong: (accountIds) => p.rooms.notifyAmong(lock, accountIds),
                  blockers: (accountIds) => p.blockers(scope, owner.accountId, accountIds),
                  record: (notices, at) => p.notices.record(scope, notices, at),
                },
                {
                  mentions,
                  authorAccountId: owner.accountId,
                  roomId: command.roomId,
                  discussionId: command.discussionId,
                  messageSequence: stored.sequence,
                  now,
                },
              );
              const mention = askedResident(mentions, standing.room.cast);
              // A message that names a resident is addressed to it: it is an ask (within the asked bounds), and no
              // resident also decides on its own whether to answer the same words.
              if (mention !== undefined || followUp !== undefined) {
                const decision = await askDecisionFor(p, lock, owner.accountId, command.discussionId, now);
                if (decision === 'allowed')
                  await queueAsk(p, scope, lock, {
                    kind: mention === undefined ? 'about' : 'mention',
                    residentId: mention ?? followUp!,
                    roomId: command.roomId,
                    discussionId: command.discussionId,
                    causeMessageId: messageId,
                    accountId: owner.accountId,
                    commandId: command.commandId,
                    now,
                  });
              } else
                await scheduleCastCheck(p, scope, lock, {
                  room: standing.room,
                  discussionId: command.discussionId,
                  messageId,
                  authorAccountId: owner.accountId,
                  text: body.text,
                  now,
                  starterGreeting,
                  previousHumanAt,
                });
            }
            await p.rooms.announce(lock, now);
            return RoomMessageAcceptanceSchema.parse({
              ...receiptBase(scope, now, command.commandId),
              operation: 'discussion.send',
              roomId: command.roomId,
              discussionId: command.discussionId,
              messageId,
              messageSequence: stored.sequence,
            });
          });
        },
      });
    },

    /**
     * Whoever looks after the room (a moderator, or the maker of a private room) pins a discussion at the top of the room or lets
     * it go. A pin organises the room's list; it moves nobody's player, changes nobody's universe and starts no production.
     */
    pin(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof DiscussionPinAcceptanceSchema>>> {
      const parsed = PinDiscussionSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.discussion-pin',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: DiscussionPinAcceptanceSchema,
        requires: 'care',
        mode: 'read',
        async decide({ scope, entered, now }) {
          const found = await discussionOf(entered.lock, command.discussionId);
          if (found.kind === 'refused') return found;
          // General is where everyone lands; a pin would only hide them behind themselves.
          if (found.value.kind !== 'topic') return refuse('unavailable');
          return ok(async () => {
            await p.discussions.setPinned(entered.lock, command.discussionId, command.pinned ? now : null);
            return DiscussionPinAcceptanceSchema.parse({
              ...receiptBase(scope, now, command.commandId),
              operation: 'discussion.pin',
              roomId: command.roomId,
              discussionId: command.discussionId,
              pinned: command.pinned,
            });
          });
        },
      });
    },

    /**
     * Marks a message Useful, or takes the mark back (D-167). One mark per member per message, and the same value
     * again is accepted. A member cannot mark their own message, a message that is not shown to them or one whose
     * author they blocked, and there is no negative mark. The mark is shown to its maker only; an author is never told
     * who marked theirs. It is conversation: it is no evidence for anyone and changes no universe.
     */
    markUseful(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof UsefulAcceptanceSchema>>> {
      const parsed = MarkUsefulSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.message-useful',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: UsefulAcceptanceSchema,
        requires: 'member',
        mode: 'read',
        async decide({ scope, entered, now }) {
          const { lock, owner, standing } = entered;
          if (!roomAcceptsPosts(standing.room.status)) return refuse('unavailable');
          const found = await discussionOf(lock, command.discussionId);
          if (found.kind === 'refused') return found;
          const message = await p.discussions.messageById(lock, command.discussionId, command.messageId);
          if (message === undefined) return refuse('unavailable');
          if (command.useful) {
            const refusal = usefulRefusal({
              shown: !message.hidden && (message.text !== null || message.content !== null),
              ownMessage: message.authorAccountId === owner.accountId,
            });
            if (refusal === 'own_message') return refuse('invalid_input');
            if (refusal !== undefined) return refuse('unavailable');
            if (
              message.authorAccountId !== null &&
              (await p.blocked(scope, owner.accountId, [message.authorAccountId])).has(message.authorAccountId)
            )
              return refuse('unavailable');
          }
          return ok(async () => {
            await p.discussions.setUseful(lock, command.messageId, owner.accountId, command.useful, now);
            // A human answer another member found useful earns the room a star, once, and the star stays if the mark is taken
            // back: nobody owns a star, so nobody loses one (D-174). The acceptance says when this mark earned it, so the
            // maker's screen shows the star at once (D-346).
            const earnsStar =
              command.useful &&
              usefulEarnsStar({
                discussion: found.value,
                authorAccountId: message.authorAccountId,
                giverAccountId: owner.accountId,
                hasWords: message.text !== null && !message.hidden,
              });
            const awarded =
              earnsStar &&
              (await awardStar(p, lock, skyTopicOf(standing.room), 'answer_useful', command.messageId, now)) ===
                'awarded';
            return UsefulAcceptanceSchema.parse({
              ...receiptBase(scope, now, command.commandId),
              operation: 'message.useful',
              roomId: command.roomId,
              discussionId: command.discussionId,
              messageId: command.messageId,
              useful: command.useful,
              ...(awarded ? { star: true as const } : {}),
            });
          });
        },
      });
    },

    /**
     * Puts one of the five reactions on a message of a discussion, or takes it off. The wanted state is the command, so a
     * repeat (a retry, a second tap, another device) is accepted without a change; a change gives the message a fresh change
     * number, so everyone's catch-up reads it again. It needs the standing to send and a message that is shown to the caller.
     * Only people react. It is conversation: no evidence for anyone.
     */
    react(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomReactionAcceptanceSchema>>> {
      const parsed = ReactToRoomMessageSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.message-react',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: RoomReactionAcceptanceSchema,
        requires: 'member',
        mode: 'read',
        async decide({ scope, entered, now }) {
          const { lock, owner, standing } = entered;
          if (!roomAcceptsPosts(standing.room.status)) return refuse('unavailable');
          const found = await discussionOf(lock, command.discussionId);
          if (found.kind === 'refused') return found;
          const plan = await planReaction(messageRules(scope, owner.accountId), lock, {
            scopeId: command.discussionId,
            messageId: command.messageId,
            accountId: owner.accountId,
            kind: command.kind,
            present: command.present,
            now,
          });
          if (plan.kind === 'unavailable') return refuse('unavailable');
          return ok(async () => {
            if (plan.changed) {
              await plan.apply();
              await p.rooms.announce(lock, now);
            }
            return RoomReactionAcceptanceSchema.parse({
              ...receiptBase(scope, now, command.commandId),
              operation: 'message.react',
              roomId: command.roomId,
              discussionId: command.discussionId,
              messageId: command.messageId,
              kind: command.kind,
              present: command.present,
              changed: plan.changed,
            });
          });
        },
      });
    },

    /**
     * A moderator removes a message from view, or restores it. The message keeps its place and gets a
     * fresh change number, so everyone's catch-up replaces the bubble with the marker.
     */
    hideMessage(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof RoomMessageHidingAcceptanceSchema>>> {
      const parsed = HideRoomMessageSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.discussion-hide',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: RoomMessageHidingAcceptanceSchema,
        requires: 'moderator',
        mode: 'read',
        async decide({ scope, entered, now }) {
          const { lock } = entered;
          const found = await discussionOf(lock, command.discussionId);
          if (found.kind === 'refused') return found;
          const message = await p.discussions.messageById(lock, command.discussionId, command.messageId);
          if (message === undefined || message.hidden === command.hidden) return refuse('unavailable');
          return ok(async () => {
            await p.discussions.setHidden(lock, command.discussionId, command.messageId, command.hidden ? now : null);
            // A summary that read this message may carry its words: erase it (D-169).
            if (command.hidden) {
              await p.summaries.markStale(lock, { coveringAt: message.recordedAt });
              // So does what the room remembers (D-247): it is erased and written again from what is left. It reads only
              // people's text, so a removed resident's note or card changes nothing in it.
              if (message.authorAccountId !== null && message.text !== null)
                await p.feed.markMemoryStale(lock, { coveringAt: message.recordedAt });
            }
            return RoomMessageHidingAcceptanceSchema.parse({
              ...receiptBase(scope, now, command.commandId),
              operation: 'discussion.hide',
              roomId: command.roomId,
              discussionId: command.discussionId,
              messageId: command.messageId,
              hidden: command.hidden,
            });
          });
        },
      });
    },
  };
}
