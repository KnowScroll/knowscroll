import { Controller, Header, Inject, Req } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import type { Request } from 'express';
import { apiContract } from '@knowscroll/contracts';
import {
  MATCHMAKER_OPT_IN,
  type MatchmakerOptInUseCases,
  type MatchmakerResult,
} from '@knowscroll/backend/modules/matchmaker';
import { authorityOf } from './callers.js';
import { admittedCaller } from './scope-guard.js';
import { socialProblem } from './social-problems.js';

/**
 * A refusal becomes one of Social's closed problems. Only a missing sharing profile has its own answer, because the person can act on
 * it: it is the same "unprocessable" a person at the limit of private rooms gets, and the opt-in read says beforehand whether it will.
 */
function value<T>(result: MatchmakerResult<T>): T {
  if (result.kind === 'ok') return result.value;
  switch (result.code) {
    case 'invalid_input':
      throw socialProblem('INVALID_REQUEST');
    case 'profile_required':
      throw socialProblem('UNPROCESSABLE_REQUEST');
    case 'unavailable':
      throw socialProblem('SHARING_UNAVAILABLE');
  }
}

/**
 * `/v1/matchmaker/*`: the person's own opt-in to being matched into engine rooms, and the "Tell me when I'm matched" switch (Rooms v6,
 * #965). Handlers only authenticate (the scope guard already admitted the caller) and map the use cases' outcomes; authority is
 * rechecked inside each use case. Every answer is private and never cached, and none says how anyone is matched.
 */
@Controller()
export class MatchmakerController {
  constructor(@Inject(MATCHMAKER_OPT_IN) private readonly useCases: MatchmakerOptInUseCases) {}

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
}
