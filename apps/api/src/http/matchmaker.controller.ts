import { Controller, Header, Inject, Req } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import type { Request } from 'express';
import { apiContract } from '@knowscroll/contracts';
import {
  MATCHMAKER_INVITES,
  MATCHMAKER_OPT_IN,
  type MatchmakerInviteUseCases,
  type MatchmakerOptInUseCases,
  type MatchmakerResult,
} from '@knowscroll/backend/modules/matchmaker';
import { authorityOf } from './callers.js';
import { admittedCaller } from './scope-guard.js';
import { socialProblem } from './social-problems.js';

/**
 * A refusal becomes one of Social's closed problems. Only two have their own answer, because the person can act on them: a missing
 * sharing profile when turning matching on (the opt-in read says beforehand whether it will), and the limit of places when a "not now"
 * becomes a yes (leave a room, or answer another invitation). Both are the same "unprocessable" a person at the limit of private rooms
 * gets; each is only possible on its own route, so the client reads each by where it came from.
 */
function value<T>(result: MatchmakerResult<T>): T {
  if (result.kind === 'ok') return result.value;
  switch (result.code) {
    case 'invalid_input':
      throw socialProblem('INVALID_REQUEST');
    case 'profile_required':
    case 'limit_reached':
      throw socialProblem('UNPROCESSABLE_REQUEST');
    case 'unavailable':
      throw socialProblem('SHARING_UNAVAILABLE');
  }
}

/**
 * `/v1/matchmaker/*`: the person's own opt-in to being matched into engine rooms, the "Tell me when I'm matched" switch, and the
 * invitations a written room sends and their answers (Rooms v6, #965). Handlers only authenticate (the scope guard already admitted the caller) and map the use cases' outcomes; authority is
 * rechecked inside each use case. Every answer is private and never cached, and none says how anyone is matched.
 */
@Controller()
export class MatchmakerController {
  constructor(
    @Inject(MATCHMAKER_OPT_IN) private readonly useCases: MatchmakerOptInUseCases,
    @Inject(MATCHMAKER_INVITES) private readonly invites: MatchmakerInviteUseCases,
  ) {}

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.matchmaker.readOptIn)
  readOptInRoute(@Req() request: Request) {
    return implement(apiContract.matchmaker.readOptIn).handler(async ({ input }) =>
      value(await this.useCases.read(authorityOf(admittedCaller(request)), input)),
    );
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.matchmaker.setOptIn)
  setOptInRoute(@Req() request: Request) {
    return implement(apiContract.matchmaker.setOptIn).handler(async ({ input }) =>
      value(await this.useCases.set(authorityOf(admittedCaller(request)), input)),
    );
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.matchmaker.readInvites)
  readInvitesRoute(@Req() request: Request) {
    return implement(apiContract.matchmaker.readInvites).handler(async ({ input }) =>
      value(await this.invites.read(authorityOf(admittedCaller(request)), input)),
    );
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.matchmaker.answerInvite)
  answerInviteRoute(@Req() request: Request) {
    return implement(apiContract.matchmaker.answerInvite).handler(async ({ input }) =>
      value(await this.invites.answer(authorityOf(admittedCaller(request)), input)),
    );
  }
}
