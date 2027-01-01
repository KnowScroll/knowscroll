import { Controller, Header, Inject, Req } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import type { Request } from 'express';
import { apiContract, type AccessHistoryEntry } from '@knowscroll/contracts';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import {
  READ_ACCESS,
  READ_STANDING,
  SAVE_ACCESS,
  type Looked,
  type ReadAccess,
  type ReadStanding,
  type SaveAccess,
  type Saved,
} from '@knowscroll/backend/modules/access';
import { MAY_OPEN, type MayOpen } from '@knowscroll/backend/modules/operator';
import { LOG_EVENT } from '../tokens.js';
import { authorityOf } from './callers.js';
import { problem } from './problems.js';
import { admittedCaller } from './scope-guard.js';

const { access } = apiContract.operator;

/**
 * Feature control over HTTP (D-522): what the signed-in person may use, and the panel for members of `admin`. Anybody else gets the
 * 404 of a route that does not exist, before anything they sent is read. A save checks once more, in its own transaction, that it
 * is an admin who saves.
 */
@Controller()
export class AccessController {
  constructor(
    @Inject(LOG_EVENT) private readonly logEvent: LogEvent,
    @Inject(READ_STANDING) private readonly readStanding: ReadStanding,
    @Inject(MAY_OPEN) private readonly mayOpen: MayOpen,
    @Inject(READ_ACCESS) private readonly readAccess: ReadAccess,
    @Inject(SAVE_ACCESS) private readonly saveAccess: SaveAccess,
  ) {}

  @Header('Cache-Control', 'private, no-store')
  @Implement(apiContract.account.access)
  ownRoute(@Req() request: Request) {
    return implement(apiContract.account.access).handler(async () => {
      const { admin, features } = await this.readStanding(admittedCaller(request).accountId, { pool: true });
      return { version: 'account-access.v1' as const, admin, features };
    });
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(access.overview)
  overviewRoute(@Req() request: Request) {
    return implement(access.overview, adminFirst)
      .use(this.adminOnly(request))
      .handler(() => this.readAccess.overview());
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(access.people)
  peopleRoute(@Req() request: Request) {
    return implement(access.people, adminFirst)
      .use(this.adminOnly(request))
      .handler(async ({ input }) => {
        const people = await this.readAccess.groupPeople(authorityOf(admittedCaller(request)), input);
        if (people === undefined) throw problem('NOT_FOUND');
        return people;
      });
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(access.find)
  findRoute(@Req() request: Request) {
    return implement(access.find, adminFirst)
      .use(this.adminOnly(request))
      .handler(({ input }) => this.readAccess.find(authorityOf(admittedCaller(request)), input.who));
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(access.history)
  historyRoute(@Req() request: Request) {
    return implement(access.history, adminFirst)
      .use(this.adminOnly(request))
      .handler(({ input }) => this.readAccess.history(authorityOf(admittedCaller(request)), input));
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(access.preview)
  previewRoute(@Req() request: Request) {
    return implement(access.preview, adminFirst)
      .use(this.adminOnly(request))
      .handler(async ({ input }) => {
        const admin = authorityOf(admittedCaller(request));
        const looked = await this.saveAccess.look(saverOf(request, input.seenRevision), input.edit);
        return onTheWire(looked, (changes) => this.readAccess.named(admin, changes));
      });
  }

  @Header('Cache-Control', 'private, no-store')
  @Implement(access.save)
  saveRoute(@Req() request: Request) {
    return implement(access.save, adminFirst)
      .use(this.adminOnly(request))
      .handler(async ({ input }) => {
        const admin = authorityOf(admittedCaller(request));
        const saved = await this.saveAccess.save(saverOf(request, input.seenRevision), input.edit);
        return onTheWire(saved, (changes) => this.readAccess.named(admin, changes));
      });
  }

  private adminOnly(request: Request) {
    return async <T>({ next }: { readonly next: () => T }): Promise<Awaited<T>> => {
      if (!(await this.mayOpen(admittedCaller(request).accountId, 'access_panel'))) {
        this.logEvent('operator.refused', { route: '/v1/operator/access', reasonCode: 'not_admin' });
        throw problem('NOT_FOUND');
      }
      return await next();
    };
  }
}

/** The first middleware runs before the input is checked, so a wrong body tells nobody but an admin that the route exists. */
const adminFirst = { initialInputValidationIndex: 1 };

const saverOf = (request: Request, seenRevision: number) => ({
  kind: 'admin' as const,
  accountId: admittedCaller(request).accountId,
  seenRevision,
});

type Refused = Extract<Looked, { status: 'refused' }>;
type Stale = Extract<Looked, { status: 'stale' }>;

/** The answer of a preview or a save, with the people in the changes of others named. */
async function onTheWire<Done extends Extract<Looked | Saved, { status: 'ready' | 'saved' }>>(
  answer: Done | Refused | Stale | { readonly status: 'not_admin' },
  named: (changes: Stale['changes']) => Promise<AccessHistoryEntry[]>,
) {
  switch (answer.status) {
    case 'not_admin':
      throw problem('NOT_FOUND');
    case 'stale':
      return { status: answer.status, revision: answer.revision, changes: await named(answer.changes) };
    case 'refused':
      return { status: answer.status, refusal: answer.refusal };
    case 'ready':
    case 'saved':
      return { ...answer, laterChanges: [...answer.laterChanges] };
  }
}
