import { Controller, Header, Inject, Req } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import type { Request } from 'express';
import { apiContract } from '@knowscroll/contracts';
import { NOTICE_USE_CASES, type NoticeResult, type NoticeUseCases } from '@knowscroll/backend/modules/notices';
import { authorityOf } from './callers.js';
import { admittedCaller } from './scope-guard.js';
import { socialProblem } from './social-problems.js';

/** A refusal becomes one of Social's closed problems; nothing else about why it was refused is said. */
function value<T>(result: NoticeResult<T>): T {
  if (result.kind === 'ok') return result.value;
  throw socialProblem(result.code === 'invalid_input' ? 'INVALID_REQUEST' : 'SHARING_UNAVAILABLE');
}

/**
 * `/v1/notices/*`: the person's own in-app notices (Rooms v6, #962). Handlers only authenticate (the scope guard already admitted the
 * caller) and map the use cases' outcomes; authority is rechecked inside each use case. Every answer is private and never cached.
 */
@Controller()
export class NoticesController {
  constructor(@Inject(NOTICE_USE_CASES) private readonly useCases: NoticeUseCases) {}

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.notices.read)
  readRoute(@Req() request: Request) {
    return implement(apiContract.notices.read).handler(async ({ input }) =>
      value(await this.useCases.list(authorityOf(admittedCaller(request)), input)),
    );
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.notices.markRead)
  markReadRoute(@Req() request: Request) {
    return implement(apiContract.notices.markRead).handler(async ({ input }) =>
      value(await this.useCases.markRead(authorityOf(admittedCaller(request)), input)),
    );
  }
}
