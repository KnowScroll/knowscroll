import { Controller, Header, Inject, Req } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import type { Request } from 'express';
import { apiContract } from '@knowscroll/contracts';
import { GALAXY_MOMENTS, type GalaxyMomentUseCases } from '@knowscroll/backend/modules/scenes';
import { authorityOf } from './callers.js';
import { problem } from './problems.js';
import { admittedCaller } from './scope-guard.js';

/**
 * The moment a subject becomes a galaxy (#982, D-493): read which galaxies still await it, claim one, finish it. Own scope only,
 * on the admitted caller's current epoch; a visitor has no route here. Every answer must name the caller's own universe and epoch.
 */
@Controller()
export class GalaxyMomentController {
  constructor(@Inject(GALAXY_MOMENTS) private readonly moments: GalaxyMomentUseCases) {}

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.galaxyMoment.read)
  read(@Req() request: Request) {
    return implement(apiContract.galaxyMoment.read).handler(async ({ input }) => {
      const caller = admittedCaller(request),
        result = await this.moments.read(authorityOf(caller), input);
      if (result.kind === 'refused') throw problem(result.code);
      if (!this.ownScope(caller, result.value.scope) || result.value.readId !== input.readId) throw problem('INTERNAL');
      return result.value;
    });
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.galaxyMoment.claim)
  claim(@Req() request: Request) {
    return implement(apiContract.galaxyMoment.claim).handler(async ({ input }) => {
      const caller = admittedCaller(request),
        result = await this.moments.claim(authorityOf(caller), input);
      if (result.kind === 'refused') throw problem(result.code);
      if (!this.ownScope(caller, result.value.scope) || result.value.systemId !== input.systemId)
        throw problem('INTERNAL');
      return result.value;
    });
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.galaxyMoment.finish)
  finish(@Req() request: Request) {
    return implement(apiContract.galaxyMoment.finish).handler(async ({ input }) => {
      const caller = admittedCaller(request),
        result = await this.moments.finish(authorityOf(caller), input);
      if (result.kind === 'refused') throw problem(result.code);
      if (
        !this.ownScope(caller, result.value.scope) ||
        result.value.systemId !== input.systemId ||
        result.value.claimId !== input.claimId ||
        result.value.requestedDisposition !== input.disposition
      )
        throw problem('INTERNAL');
      return result.value;
    });
  }

  private ownScope(
    caller: { readonly universeId: string; readonly privacyEpoch: number },
    scope: { readonly universeId: string; readonly privacyEpoch: number },
  ) {
    return scope.universeId === caller.universeId && scope.privacyEpoch === caller.privacyEpoch;
  }
}
