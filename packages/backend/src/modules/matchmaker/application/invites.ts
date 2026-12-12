import {
  AnswerMatchInviteSchema,
  MatchInviteAnsweredSchema,
  MatchInvitesSchema,
  ReadMatchInvitesSchema,
  type MatchInvite,
} from '@knowscroll/contracts';
import type { z } from 'zod';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { answerPlan, holdsPlace, opensNow, type InviteFacts } from '../domain/lifecycle.js';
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
     * The invitations that wait for the caller: not lapsed, not answered "not now", and not joined, newest first. A yes the person
     * gave while the room waits for a second yes still shows, as "you're in". A room that has since been deleted is not shown. Writes
     * nothing and creates no evidence.
     */
    async read(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof MatchInvitesSchema>>> {
      if (!ReadMatchInvitesSchema.safeParse(input).success) return refuse('invalid_input');
      const entered = await p.withScope(
        authority,
        async (scope): Promise<Result<z.infer<typeof MatchInvitesSchema>>> => {
          const accountId = await own(scope);
          if (accountId === undefined) return refuse('unavailable');
          const now = p.now();
          const waiting = (await p.invites.waiting(scope, accountId, now)).filter((invite) =>
            holdsPlace({ invite: factsOf(invite), now }),
          );
          const cards = await p.rooms.cards(scope, [...new Set(waiting.map((invite) => invite.roomId))]);
          const catalogue = await p.catalogue.current();
          const invites: MatchInvite[] = [];
          for (const invite of waiting) {
            const card = cards.get(invite.roomId);
            if (card === undefined) continue;
            const all = await p.invites.ofRoom(scope, invite.roomId);
            const yes = all.filter((other) => other.answer === 'yes');
            const people = new Map(
              (await p.readPeople(scope, { accountIds: yes.map((other) => other.accountId) })).map((entry) => [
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
                readers: all.length,
                yes: yes.length,
                yesPeople: yes.flatMap((other) => {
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
     * Answers one invitation. Yes asks to join: once `KS_MATCHMAKER_OPEN_AT` people have said yes the room opens, in this same
     * transaction, and every person who said yes becomes a member and the residents' welcome is looked at; a later yes joins an open
     * room while the invitation lasts and the room has room. No ("Not now") puts the card away. The same answer again changes nothing,
     * a "not now" may become a yes until the invitation lapses, and a lapsed or someone else's invitation is `unavailable`.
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
          const view = (joined: boolean, source: InviteRow) =>
            ok(
              MatchInviteAnsweredSchema.parse({
                version: 'matchmaker.v1',
                scope: { accountId, privacyEpoch: scope.authority.privacyEpoch },
                inviteId: source.inviteId,
                answer: command.answer,
                joined,
                ...(joined ? { roomId: source.roomId } : {}),
              }),
            );
          if (plan === 'record') await p.invites.setAnswer(scope, invite.inviteId, command.answer, now);
          if (command.answer === 'no') return view(invite.joinedAt !== undefined, invite);
          // A yes: count the yeses of the room, this one included, and let people in when the room opens or is open.
          const all = await p.invites.ofRoom(scope, invite.roomId);
          const yes = all.filter((other) => other.answer === 'yes' || other.inviteId === invite.inviteId);
          const wanting = yes.filter((other) => other.joinedAt === undefined).map((other) => other.accountId);
          if (invite.joinedAt !== undefined) return view(true, invite);
          // Two people who answer at the same moment each count only their own yes: the settle opens the room for them.
          await p.settleSoon(scope, invite.roomId, now);
          const opens = opensNow({ yes: yes.length, openAt: p.openAt() });
          // Below the number that opens it the room stays forming; once it is open the later yeses are admitted as they come.
          const admitted = await p.rooms.admit(scope, {
            roomId: invite.roomId,
            accountIds: wanting,
            open: opens,
            now,
          });
          if (admitted.kind !== 'admitted') return view(false, invite);
          await p.invites.markJoined(scope, invite.roomId, admitted.joined, now);
          return view(admitted.joined.includes(accountId), invite);
        },
      );
      return entered.kind === 'entered' ? entered.value : refuse('unavailable');
    },
  };
}
