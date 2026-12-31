import { Controller, Get, Header, Inject, Param, Req, Res } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { apiContract, ContentShareTokenSchema } from '@knowscroll/contracts';
import type { ApiConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { SHARE_PICTURES, type SharePictures } from '@knowscroll/backend/modules/content';
import { CONVERSATION_USE_CASES, type ConversationUseCases } from '@knowscroll/backend/modules/social';
import { API_CONFIG, CALLERS, LOG_EVENT } from '../tokens.js';
import { authorityOf, type AuthenticatedCallers, type Caller } from './callers.js';
import { renderLanding, servedRevision, type LandingState } from './share-landing-page.js';
import { socialProblem } from './social-problems.js';

/**
 * The public face of share links, on the app origin where the edge sends `/s/*` (D-008).
 *
 * `POST /s/preview` is the JSON preview (public metadata only, no credentials considered).
 * `GET /s/:token` is the landing page: a small server-rendered HTML page for the web. A person
 * with a session sees a private link they belong to; everyone else sees public metadata or an
 * honest unavailable page. `GET /s/:token/picture` is the picture on it, which other apps show beside the link too (D-533), to exactly
 * those who may see the page: the same token decides each time, so a stopped link and a withdrawn Scroll have none. None of them creates a receipt, joins anything or records consumption.
 * The token is the only secret in the path; it is never logged (the route template is) and the
 * page sends no referrer and is never cached or indexed.
 */
@Controller()
export class ShareLandingController {
  constructor(
    @Inject(CONVERSATION_USE_CASES) private readonly useCases: ConversationUseCases,
    @Inject(SHARE_PICTURES) private readonly pictures: SharePictures,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(CALLERS) private readonly callers: AuthenticatedCallers,
    @Inject(LOG_EVENT) private readonly logEvent: LogEvent,
  ) {}

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.publicContentShares.preview)
  previewRoute() {
    return implement(apiContract.publicContentShares.preview).handler(async ({ input }) => {
      const result = await this.useCases.shares.previewPublic(input);
      if (result.kind === 'refused') throw socialProblem('INVALID_REQUEST');
      return result.value;
    });
  }

  @Get('s/:token')
  async landing(@Param('token') token: string, @Req() request: Request, @Res() response: Response): Promise<void> {
    response.setHeader('cache-control', 'private, no-store');
    response.setHeader('x-robots-tag', 'noindex, nofollow');
    response.setHeader(
      'content-security-policy',
      "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
    let caller: Caller | undefined;
    let state: LandingState;
    let picture: string | undefined;
    try {
      caller = await this.callers.resolve(request.headers);
      state = await this.stateOf(token, caller);
      if ('content' in state && (await this.pictures.has(servedRevision(state.content))))
        picture = `${this.config.identity.publicOrigin}/s/${token}/picture`;
    } catch (error) {
      this.logEvent('http.retryable_failure', { reasonCode: 'landing_failed', error });
      response.status(503).setHeader('retry-after', '5');
      state = { kind: 'try_again' };
    }
    response.type('html').send(renderLanding(state, { signedIn: caller !== undefined, ...(picture && { picture }) }));
  }

  @Get('s/:token/picture')
  async picture(@Param('token') token: string, @Req() request: Request, @Res() response: Response): Promise<void> {
    response.setHeader('cache-control', 'private, no-store');
    response.setHeader('x-robots-tag', 'noindex, nofollow');
    try {
      const state = await this.stateOf(token, await this.callers.resolve(request.headers));
      const jpeg = 'content' in state ? await this.pictures.read(servedRevision(state.content)) : null;
      if (jpeg === null) response.status(404).end();
      else response.type('jpeg').send(jpeg);
    } catch (error) {
      this.logEvent('http.retryable_failure', { reasonCode: 'landing_failed', error });
      response.status(503).setHeader('retry-after', '5').end();
    }
  }

  private async stateOf(token: string, caller: Caller | undefined): Promise<LandingState> {
    if (!ContentShareTokenSchema.safeParse(token).success) return { kind: 'unavailable' };
    const body = { version: 'content-share.v1' as const, readId: randomUUID(), token };
    if (caller === undefined) {
      const preview = await this.useCases.shares.previewPublic(body);
      return preview.kind === 'ok' && preview.value.status === 'public_metadata'
        ? { kind: 'public', content: preview.value.content }
        : { kind: 'unavailable' };
    }
    const resolved = await this.useCases.shares.resolve(authorityOf(caller), body);
    if (resolved.kind !== 'ok') return { kind: 'unavailable' };
    if (resolved.value.status === 'public_metadata') return { kind: 'public', content: resolved.value.content };
    if (resolved.value.status === 'conversation')
      return {
        kind: 'conversation',
        content: resolved.value.content,
        conversation: resolved.value.conversation,
      };
    return { kind: 'unavailable' };
  }
}
