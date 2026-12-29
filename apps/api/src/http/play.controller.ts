import { Controller, Header, Inject, Req } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import type { Request } from 'express';
import { apiContract, type ProblemCode } from '@knowscroll/contracts';
import type { PlayUseCases, ReadLandmarksResult, ReadOrbitResult } from '@knowscroll/backend/modules/play';
import { PLAY_USE_CASES } from '../modules/play.js';
import { authorityOf } from './callers.js';
import { problem } from './problems.js';
import { admittedCaller } from './scope-guard.js';

const readProblems: Record<Extract<ReadLandmarksResult | ReadOrbitResult, { kind: 'refused' }>['reason'], ProblemCode> =
  {
    epoch_changed: 'PRIVACY_EPOCH_CHANGED',
    universe_unavailable: 'UNIVERSE_UNAVAILABLE',
  };

/**
 * `/v1/play/*`: reading the person's own landmarks and weekly Orbit (D-188, D-215). Handlers only
 * authenticate (the scope guard already admitted the caller) and map the use cases' outcomes; each
 * use case rechecks authority. Every answer is private to the caller and none is cacheable.
 */
@Controller()
export class PlayController {
  constructor(@Inject(PLAY_USE_CASES) private readonly play: PlayUseCases) {}

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.play.readLandmarks)
  readLandmarksRoute(@Req() request: Request) {
    return implement(apiContract.play.readLandmarks).handler(async () => {
      const result = await this.play.readLandmarks(authorityOf(admittedCaller(request)));
      if (result.kind === 'refused') throw problem(readProblems[result.reason]);
      return { landmarks: result.landmarks };
    });
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.play.readOrbit)
  readOrbitRoute(@Req() request: Request) {
    return implement(apiContract.play.readOrbit).handler(async ({ input }) => {
      const result = await this.play.readOrbit(authorityOf(admittedCaller(request)), input);
      if (result.kind === 'refused') throw problem(readProblems[result.reason]);
      return { orbit: result.orbit };
    });
  }
}
