import {
  AnswerMatchInviteSchema,
  MatchInviteAnsweredSchema,
  MatchInvitesSchema,
  ReadMatchInvitesSchema,
  type MatchInvite,
} from '@knowscroll/contracts';
import type { z } from 'zod';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { DAY_MS, answerPlan, canTakePlace, holdsPlace, type InviteFacts } from '../domain/lifecycle.js';
import { admitYesSayers, liveYes } from './admit.js';
import { ok, refuse, type AnswerPorts, type InviteRow, type Result } from './ports.js';

/** What the lifecycle rules read of an invitation. */
const factsOf = (invite: InviteRow): InviteFacts => ({
  answer: invite.answer,
  joined: invite.joinedAt !== undefined,
  expiresAt: invite.expiresAt,
});

/**
 * A person's invitations to engine rooms, and their answers (v6 5.3, screens V6_P02 and V6_P03). Every method takes the caller's
 * claimed authority and an unparsed body and rechecks authority itself. No answer says why anyone was matched: the card carries the
 * room's own words and look, its topic, how many readers were invited, who said yes (by name) and the residents.
 */
export function makeInviteUseCases(p: AnswerPorts) {
  /** The person's own account, or why they have none: an inactive account, or a system caller, never reads or answers. */
  const own = async (scope: PersonalScopeTx) => {
    if (scope.authority.actor.kind !== 'account') return undefined;
    const gate = await p.fenceOwn(scope);
    return gate.kind === 'active' ? gate.owner.accountId : undefined;
  };

  return {
    /**
     * The invitations that wait for the caller: not lapsed, not answered "not now", and not joined, oldest first. A yes the person
     * gave while the room waits for a second yes still shows, as "you're in". A room that has since been deleted is not shown. The
     * people who said yes leave out anyone the caller blocked or who blocked the caller, and the count is of those shown; the room says
     * whether it is full, and whether it is closed to the caller because someone in it is in a block with them, without saying who
     * or which way. Writes nothing and creates no evidence.
     */
    async read(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof MatchInvitesSchema>>> {
      if (!ReadMatchInvitesSchema.safeParse(input).success) return refuse('invalid_input');
      const entered = await p.withScope(
        authority,
        async (scope): Promise<Result<z.infer<typeof MatchInvitesSchema>>> => {
          const accountId = await own(scope);
          if (accountId === undefined) return refuse('unavailable');
          const now = p.now();
          const waiting = (await p.store.waitingInvites(scope, accountId, now)).filter((invite) =>
            holdsPlace({ invite: factsOf(invite), now }),
          );
          const cards = await p.rooms.cards(scope, [...new Set(waiting.map((invite) => invite.roomId))]);
          const catalogue = await p.catalogue.current();
          const invites: MatchInvite[] = [];
          for (const invite of waiting) {
            const card = cards.get(invite.roomId);
            if (card === undefined) continue;
            const all = await p.invites.ofRoom(scope, invite.roomId);
            const yes = all.filter((other) => liveYes(other, now));
            // Blocks either way: the second only decides, and is never shown, not even as a count.
            const near = [...new Set([...card.memberAccountIds, ...yes.map((other) => other.accountId)])].filter(
              (other) => other !== accountId,
            );
            const apart = new Set([
              ...(await p.readBlocked(scope, accountId, near)),
              ...(await p.readBlockers(scope, accountId, near)),
            ]);
            const shown = yes.filter((other) => !apart.has(other.accountId));
            const people = new Map(
              (await p.readPeople(scope, { accountIds: shown.map((other) => other.accountId) })).map((entry) => [
                entry.accountId,
                entry.person,
              ]),
            );
            invites.push({
              inviteId: invite.inviteId,
              roomId: invite.roomId,
              sentAt: invite.sentAt.toISOString(),
              expiresAt: invite.expiresAt.toISOString(),
              ...(invite.answer === 'yes' ? { answer: 'yes' as const } : {}),
              room: {
                name: card.name,
                description: card.description,
                look: card.kit,
                topic: { ...card.topic, title: catalogue.concept(card.topic.id)?.label ?? card.name },
                open: card.status === 'open',
                full: card.full,
                closedToYou: card.memberAccountIds.some((member) => apart.has(member)),
                readers: all.length,
                yes: shown.length,
                yesPeople: shown.flatMap((other) => {
                  const person = people.get(other.accountId);
                  return person === undefined ? [] : [person];
                }),
                residents: [...card.residents],
              },
            });
          }
          return ok(
            MatchInvitesSchema.parse({
              version: 'matchmaker.v1',
              scope: { accountId, privacyEpoch: scope.authority.privacyEpoch },
              invites,
            }),
          );
        },
      );
      return entered.kind === 'entered' ? entered.value : refuse('unavailable');
    },

    /**
     * Answers one invitation. Yes asks to join: once `KS_MATCHMAKER_OPEN_AT` people who can sit together have said yes the room opens,
     * in this same transaction, and they become members and the residents' welcome is looked at; a later yes joins an open room while
     * the invitation lasts and the room has room. A yes that cannot join is kept, and the answer says why in a word (`notJoined`): it
     * waits for a second yes, the room is full, or the room is closed to the person because someone in it is in a block with them.
     * No ("Not now") puts the card away and keeps the topic from the person for `KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS`. The same
     * answer again changes nothing, a "not now" may become a yes until the invitation lapses (refused with `limit_reached` when the
     * person's places are full by then), and a lapsed or someone else's invitation is `unavailable`.
     */
    async answer(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof MatchInviteAnsweredSchema>>> {
      const parsed = AnswerMatchInviteSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const command = parsed.data;
      const entered = await p.withScope(
        authority,
        async (scope): Promise<Result<z.infer<typeof MatchInviteAnsweredSchema>>> => {
          const accountId = await own(scope);
          if (accountId === undefined) return refuse('unavailable');
          const invite = await p.invites.byId(scope, accountId, command.inviteId);
          const now = p.now();
          if (invite === undefined) return refuse('unavailable');
          const plan = answerPlan({ invite: factsOf(invite), wanted: command.answer, now });
          if (plan === 'refuse') return refuse('unavailable');
          const view = (joined: boolean, notJoined?: z.infer<typeof MatchInviteAnsweredSchema>['notJoined']) =>
            ok(
              MatchInviteAnsweredSchema.parse({
                version: 'matchmaker.v1',
                scope: { accountId, privacyEpoch: scope.authority.privacyEpoch },
                inviteId: invite.inviteId,
                answer: command.answer,
                joined,
                ...(joined ? { roomId: invite.roomId } : {}),
                ...(notJoined === undefined || joined ? {} : { notJoined }),
              }),
            );
          if (plan === 'record' && command.answer === 'yes' && invite.answer === 'no') {
            // A "not now" freed the person's place and they may have been asked elsewhere since: taking it back needs a place.
            const standing = await p.readEngineStanding(scope, accountId);
            const elsewhere = (await p.store.waitingInvites(scope, accountId, now)).filter(
              (other) => other.inviteId !== invite.inviteId,
            );
            if (
              !canTakePlace({
                engineRooms: standing.engineRooms,
                waitingElsewhere: elsewhere.length,
                maxEngineRooms: p.maxEngineRooms(),
              })
            )
              return refuse('limit_reached');
          }
          if (plan === 'record') await p.invites.setAnswer(scope, invite.inviteId, command.answer, now);
          if (command.answer === 'no') {
            if (plan === 'record') {
              // The topic is kept from the person for a while, whether or not the room is still there to be read.
              const topic = invite.topic ?? (await p.rooms.cards(scope, [invite.roomId])).get(invite.roomId)?.topic;
              if (topic !== undefined)
                await p.store.noteAvoided(
                  scope,
                  [{ topic, liftsAt: new Date(now.getTime() + p.declineCooldownDays() * DAY_MS) }],
                  now,
                );
            }
            return view(invite.joinedAt !== undefined);
          }
          if (invite.joinedAt !== undefined) return view(true);
          // Two people who answer at the same moment each count only their own yes: the settle opens the room for them.
          await p.settleSoon(scope, invite.roomId, now);
          const result = await admitYesSayers(p, scope, { me: accountId, roomId: invite.roomId, now });
          if (result.kind === 'done' && result.joined.includes(accountId)) return view(true);
          if (result.kind === 'closed_to_you') return view(false, 'closed_to_you');
          if (result.kind === 'done' && !result.meLetIn) return view(false, 'closed_to_you');
          return view(false, result.kind === 'done' ? 'full' : 'waiting');
        },
      );
      return entered.kind === 'entered' ? entered.value : refuse('unavailable');
    },
  };
}
