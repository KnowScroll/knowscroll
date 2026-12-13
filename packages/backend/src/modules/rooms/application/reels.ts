import { RequestRoomReelSchema, RoomReelAcceptanceSchema, type RoomReelRefusal } from '@knowscroll/contracts';
import type { z } from 'zod';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { roomAcceptsPosts } from '../domain/membership.js';
import { capOf, limitRefusal, reelDayOf } from '../domain/reels.js';
import { receiptBase, runCommand } from './command.js';
import {
  ok,
  refuse,
  type ContentCard,
  type ContentRef,
  type MessageRow,
  type Result,
  type RoomPorts,
} from './ports.js';

type Acceptance = z.infer<typeof RoomReelAcceptanceSchema>;

/** The kind of a card, from the metadata it carries. */
function kindOfCard(card: ContentCard): 'reel' | 'scroll' | undefined {
  if (card.status === 'available') return card.metadata.kind;
  return card.status === 'corrected' ? card.current.metadata.kind : undefined;
}

/**
 * The Scroll a message of a discussion shows, when it is a library Scroll card a member may ask a Reel of: a message that is not removed,
 * is not itself a card the queue posted, and names an available (or corrected) Scroll. `undefined` for anything else.
 */
async function scrollOfMessage(
  p: RoomPorts,
  scope: PersonalScopeTx,
  message: MessageRow | undefined,
): Promise<ContentRef | undefined> {
  if (message === undefined || message.hidden || message.content === null || message.reelCard !== null)
    return undefined;
  const [card] = await p.readContent(scope, [message.content]);
  if (card === undefined || kindOfCard(card) !== 'scroll') return undefined;
  return card.target;
}

/**
 * "Make it a Reel" (v6 5.7, D-500). A member asks, in a room they are in, for a Reel of the library Scroll that one message of a discussion
 * shows. It runs in the caller's personal scope and the room's write lock, as a message does, and commits its effect and receipt together; the
 * same command again is answered the same way. No model is called here, and nothing is spent here: the worker's feed is the only thing that
 * orders from cutroom-v2.
 *
 * What it can come to, in this order: a message that is not a Scroll card of the library, or a Scroll no Reel can be made of, is `unavailable`
 * (the same word as every other refusal, so nothing says why). A Reel the library already holds is posted into the discussion at once and
 * counts for nothing (`posted`, or `already_there` when the discussion already holds it). In a world with no Reel maker the ask is turned
 * away as `unavailable_here`. A recipe that is already waiting for the engine (in this room or any other) is joined, and the room's own ask
 * is told `queued`. A recipe whose job the engine finished earlier today and whose Reel did not pass is not asked for again until the next UTC
 * day (`failed_today`). Otherwise the three limits of the UTC day are checked, under the world's one queue lock, so two asks cannot both pass
 * the last place (a job that was paid for and failed counts, as a made Reel does; the refusal says the size of the limit), and the request
 * is queued and the feed told to look.
 */
export function makeReels(p: RoomPorts) {
  const answer = (
    scope: PersonalScopeTx,
    now: Date,
    command: z.infer<typeof RequestRoomReelSchema>,
    outcome:
      | { readonly result: 'posted' | 'already_there' }
      | { readonly result: 'queued'; readonly ahead: number }
      | { readonly result: 'refused'; readonly reason: RoomReelRefusal; readonly limit?: number },
  ): Acceptance =>
    RoomReelAcceptanceSchema.parse({
      ...receiptBase(scope, now, command.commandId),
      operation: 'room.reel-request',
      roomId: command.roomId,
      discussionId: command.discussionId,
      messageId: command.messageId,
      ...outcome,
    });

  return {
    /**
     * Asks for the Reel of the Scroll a message shows. Refused as `unavailable` for a person who is not in the room, a room that is not
     * open, a message that is not a Scroll card of the library or a Scroll that no Reel can be made of; every other answer is an
     * acceptance that says what happened (see the contract).
     */
    requestReel(authority: PersonalAuthority, input: unknown): Promise<Result<Acceptance>> {
      const parsed = RequestRoomReelSchema.safeParse(input);
      if (!parsed.success) return Promise.resolve(refuse('invalid_input'));
      const command = parsed.data;
      return runCommand(p, authority, {
        operation: 'rooms.reel-request',
        commandId: command.commandId,
        roomId: command.roomId,
        request: command,
        acceptance: RoomReelAcceptanceSchema,
        requires: 'member',
        // The day's counts are exact only under the room's write lock and the queue's lock.
        mode: 'write',
        async decide({ scope, entered, now }) {
          const { lock, owner, standing } = entered;
          if (!roomAcceptsPosts(standing.room.status)) return refuse('unavailable');
          const discussion = await p.discussions.load(lock, command.discussionId);
          if (discussion === undefined) return refuse('unavailable');
          const message = await p.discussions.messageById(lock, command.discussionId, command.messageId);
          const scroll = await scrollOfMessage(p, scope, message);
          if (scroll === undefined) return refuse('unavailable');
          const found = await p.readReelForScroll(scope, scroll.assetId, scroll.assetRevision);
          if (found.recipeKey === null) return refuse('unavailable');
          const recipeKey = found.recipeKey;

          // The library already has it: post it, count nothing and write no request.
          if (found.releasedReel !== null) {
            const reel = { assetId: found.releasedReel.assetId, assetRevision: found.releasedReel.revision };
            if (await p.reels.hasCard(lock, command.discussionId, reel.assetId))
              return ok(() => {
                p.logEvent('rooms.reel_asked', { outcome: 'already_there' });
                return Promise.resolve(answer(scope, now, command, { result: 'already_there' }));
              });
            return ok(async () => {
              await p.reels.postCard(
                lock,
                command.discussionId,
                { kind: 'ready', reel, askedBy: owner.accountId },
                now,
              );
              await p.rooms.announce(lock, now);
              p.logEvent('rooms.reel_asked', { outcome: 'posted' });
              return answer(scope, now, command, { result: 'posted' });
            });
          }

          const refused = (reason: RoomReelRefusal, limit?: number): Result<() => Promise<Acceptance>> =>
            ok(() => {
              p.logEvent('rooms.reel_asked', { outcome: `refused:${reason}` });
              return Promise.resolve(
                answer(scope, now, command, { result: 'refused', reason, ...(limit === undefined ? {} : { limit }) }),
              );
            });
          if (!p.reelSettings.enabled) return refused('unavailable_here');

          await p.reels.holdQueue(lock);
          const day = reelDayOf(now);
          if ((await p.reels.failedAfterRun(lock, [recipeKey], day)).has(recipeKey)) return refused('failed_today');
          const live = await p.reels.liveOfRecipe(lock, recipeKey);
          // This room already asked: the ask is the same one, so nothing is counted and nothing is written.
          if (live?.inThisRoom === true)
            return ok(async () => {
              p.logEvent('rooms.reel_asked', { outcome: 'queued' });
              return answer(scope, now, command, { result: 'queued', ahead: await p.reels.ahead(lock, recipeKey) });
            });
          const counts = await p.reels.counts(lock, { day, accountId: owner.accountId });
          const limit = limitRefusal(counts, p.reelSettings, { joined: live !== undefined });
          if (limit !== undefined) return refused(limit, capOf(limit, p.reelSettings));

          return ok(async () => {
            await p.reels.insert(lock, {
              requestId: p.newId(),
              roomId: command.roomId,
              discussionId: command.discussionId,
              messageId: command.messageId,
              accountId: owner.accountId,
              scroll,
              recipeKey,
              state: live?.state ?? 'queued',
              joined: live !== undefined,
              attemptId: live?.attemptId ?? null,
              day,
              now,
            });
            // The feed looks at the new ask within the minute; the queue itself is the row just written.
            if (live === undefined) await p.enqueueReelFeed(scope, now);
            await p.rooms.announce(lock, now);
            p.logEvent('rooms.reel_asked', { outcome: live === undefined ? 'queued' : 'joined' });
            return answer(scope, now, command, { result: 'queued', ahead: await p.reels.ahead(lock, recipeKey) });
          });
        },
      });
    },
  };
}
