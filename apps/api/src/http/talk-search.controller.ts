import { Controller, Header, Inject, Req } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import type { Request } from 'express';
import { apiContract } from '@knowscroll/contracts';
import { SEARCH_TALK, type SearchTalk } from '@knowscroll/backend/modules/social';
import { authorityOf } from './callers.js';
import { admittedCaller } from './scope-guard.js';
import { socialRefusal } from './social-problems.js';

/**
 * `/v1/social/search`: the caller's own messages, found by their words. The scope guard already admitted the caller, and the
 * use case rechecks authority. The words are in the body, so they are in no address, and nothing here logs them.
 */
@Controller()
export class TalkSearchController {
  constructor(@Inject(SEARCH_TALK) private readonly search: SearchTalk) {}

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.talkSearch.search)
  searchRoute(@Req() request: Request) {
    return implement(apiContract.talkSearch.search).handler(async ({ input }) => {
      const result = await this.search(authorityOf(admittedCaller(request)), input);
      if (result.kind === 'refused') throw socialRefusal(result.code);
      return result.value;
    });
  }
}
