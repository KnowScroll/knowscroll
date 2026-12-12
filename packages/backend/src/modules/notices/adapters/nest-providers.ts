import { uuidv7 } from '../../../infrastructure/ids/index.js';
import { FENCE_OWN_ACCOUNT, type FenceOwnAccount, type WithPersonalScope } from '../../identity/public.js';
import {
  READ_BLOCKED_AMONG,
  READ_PUBLIC_PEOPLE,
  TELL_INBOXES,
  type ReadBlockedAmong,
  type ReadPublicPeople,
  type TellInboxes,
} from '../../social/public.js';
import { makeNoticeRecorder, makeNoticeUseCases } from '../application/notices.js';
import type { NoticePorts } from '../application/ports.js';
import {
  NOTICE_USE_CASES,
  NOTICES,
  READ_NOTICE_SUBJECTS,
  type NoticeUseCases,
  type Notices,
  type ReadNoticeSubjects,
} from '../public.js';
import { noticeStore } from './postgres-notices.js';

/** What notices need from the rest of the system, chosen by the composition root. */
export interface NoticeDeps {
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  /** What a notice points at and whether it may still be shown: Rooms answers, as it alone reads its messages and members. */
  readonly readSubjects: ReadNoticeSubjects;
  readonly readPeople: ReadPublicPeople;
  /** Which of some accounts the reader has blocked: a notice about them is left out for the reader. */
  readonly readBlocked: ReadBlockedAmong;
  /** Bumps an inbox revision and hints it: Social's own heads, written through its port. */
  readonly tellInboxes: TellInboxes;
  readonly now?: () => Date;
  readonly newId?: () => string;
}

function noticePorts(deps: NoticeDeps): NoticePorts {
  return {
    withScope: deps.withScope,
    fenceOwn: deps.fenceOwn,
    store: noticeStore,
    readSubjects: deps.readSubjects,
    readPeople: deps.readPeople,
    readBlocked: deps.readBlocked,
    tellInboxes: deps.tellInboxes,
    newId: deps.newId ?? uuidv7,
    now: deps.now ?? (() => new Date()),
  };
}

/** The recorder other modules call inside their own transaction. */
export function noticeRecorder(deps: NoticeDeps): Notices {
  return makeNoticeRecorder(noticePorts(deps));
}

/** The use cases behind the HTTP routes. */
export function noticeUseCases(deps: NoticeDeps): NoticeUseCases {
  return makeNoticeUseCases(noticePorts(deps));
}

const INJECTIONS = (tokens: { readonly withPersonalScope: symbol }) => [
  tokens.withPersonalScope,
  FENCE_OWN_ACCOUNT,
  READ_NOTICE_SUBJECTS,
  READ_PUBLIC_PEOPLE,
  READ_BLOCKED_AMONG,
  TELL_INBOXES,
];

/** The API's notices: the recorder Rooms calls and the use cases of the person's own notices. Needs Social's people reads and `TELL_INBOXES`, and a binding of `READ_NOTICE_SUBJECTS` (Rooms provides it). */
export function noticesProviders(tokens: { readonly withPersonalScope: symbol }) {
  const depsOf = (
    withScope: WithPersonalScope,
    fenceOwn: FenceOwnAccount,
    readSubjects: ReadNoticeSubjects,
    readPeople: ReadPublicPeople,
    readBlocked: ReadBlockedAmong,
    tellInboxes: TellInboxes,
  ): NoticeDeps => ({ withScope, fenceOwn, readSubjects, readPeople, readBlocked, tellInboxes });
  return [
    {
      provide: NOTICES,
      inject: INJECTIONS(tokens),
      useFactory: (...args: Parameters<typeof depsOf>) => noticeRecorder(depsOf(...args)),
    },
    {
      provide: NOTICE_USE_CASES,
      inject: INJECTIONS(tokens),
      useFactory: (...args: Parameters<typeof depsOf>) => noticeUseCases(depsOf(...args)),
    },
  ];
}
