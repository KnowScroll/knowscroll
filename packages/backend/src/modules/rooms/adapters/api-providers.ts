import { READ_OWN_STANDING, type ReadOwnStanding } from '../../access/public.js';
import type { Kysely } from 'kysely';
import type { ApiConfig } from '../../../infrastructure/config/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { EnqueueJob } from '../../../infrastructure/jobs/index.js';
import type { LogEvent } from '../../../infrastructure/observability/index.js';
import {
  CATALOGUE,
  CHECK_ASSET_AUDIENCE,
  READ_CONTENT_SEQUENCE,
  READ_LIBRARY_REELS,
  READ_REEL_FOR_SCROLL,
  READ_SHAREABLE_CONTENT,
  RESOLVE_SNIPPET_ANCHOR,
  VALIDATE_SNIPPET_ANCHOR,
  type Catalogue,
  type CheckAssetAudience,
  type ReadContentSequence,
  type ReadLibraryReels,
  type ReadReelForScroll,
  type ReadShareableContent,
  type ResolveSnippetAnchor,
  type ValidateSnippetAnchor,
} from '../../content/public.js';
import { READ_VISITED_ASSETS, type ReadVisitedAssets } from '../../experience/public.js';
import { READ_GEOGRAPHY_SCENE_INPUT, type ReadGeographySceneInput } from '../../geography/public.js';
import {
  FENCE_ACCOUNT_PAIR,
  FENCE_OWN_ACCOUNT,
  FENCE_PERSONAL_RECORDING,
  type FenceAccountPair,
  type FenceOwnAccount,
  type FencePersonalRecording,
  type WithPersonalScope,
} from '../../identity/public.js';
import { NOTICES, READ_NOTICE_SUBJECTS, type Notices } from '../../notices/public.js';
import {
  READ_BLOCKED_AMONG,
  READ_BLOCKERS_AMONG,
  READ_FRIEND_ACCOUNTS,
  READ_PUBLIC_PEOPLE,
  REQUEST_FRIENDSHIP_IF_ALLOWED,
  type ReadBlockedAmong,
  type ReadBlockersAmong,
  type ReadFriendAccounts,
  type ReadPublicPeople,
  type RequestFriendshipIfAllowed,
} from '../../social/public.js';
import {
  ENGINE_ROOMS,
  HOLD_CAST,
  READ_REPORTABLE_ROOM_MESSAGE,
  READ_ROOM_MEMBERS_AMONG,
  READ_ROOM_MEMBERSHIP,
  ROOM_USE_CASES,
  type HoldCast,
} from '../public.js';
import { engineRooms } from './engine-admit.js';
import { holdCast } from './typing-holds.js';
import { readRoomMembersAmong, readRoomMembership } from './membership-reads.js';
import { readNoticeSubjects } from './notice-subjects.js';
import { readReportableRoomMessage } from './report-reads.js';
import { residentSettingsOf, roomUseCases } from './port-wiring.js';

/** The API's room use cases, and the room read the report use cases ask for. */
export function roomsProviders(tokens: {
  readonly withPersonalScope: symbol;
  readonly enqueueJob: symbol;
  readonly database: symbol;
  /** The API's configuration, for `roomResidentsEnabled`. */
  readonly apiConfig: symbol;
  readonly logEvent: symbol;
}) {
  return [
    { provide: READ_REPORTABLE_ROOM_MESSAGE, useValue: readReportableRoomMessage },
    // Notices ask Rooms whether a mention may still be shown: only Rooms reads its messages and members.
    { provide: READ_NOTICE_SUBJECTS, useValue: readNoticeSubjects },
    {
      provide: HOLD_CAST,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>): HoldCast => holdCast(db),
    },
    {
      provide: READ_ROOM_MEMBERSHIP,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => readRoomMembership(db),
    },
    {
      provide: READ_ROOM_MEMBERS_AMONG,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>) => readRoomMembersAmong(db),
    },
    {
      provide: ROOM_USE_CASES,
      inject: [
        tokens.withPersonalScope,
        FENCE_OWN_ACCOUNT,
        READ_PUBLIC_PEOPLE,
        READ_FRIEND_ACCOUNTS,
        READ_BLOCKED_AMONG,
        READ_SHAREABLE_CONTENT,
        READ_CONTENT_SEQUENCE,
        READ_VISITED_ASSETS,
        VALIDATE_SNIPPET_ANCHOR,
        RESOLVE_SNIPPET_ANCHOR,
        READ_GEOGRAPHY_SCENE_INPUT,
        CHECK_ASSET_AUDIENCE,
        tokens.enqueueJob,
        tokens.apiConfig,
        FENCE_PERSONAL_RECORDING,
        READ_LIBRARY_REELS,
        CATALOGUE,
        READ_BLOCKERS_AMONG,
        NOTICES,
        FENCE_ACCOUNT_PAIR,
        REQUEST_FRIENDSHIP_IF_ALLOWED,
        tokens.logEvent,
        READ_REEL_FOR_SCROLL,
        READ_OWN_STANDING,
      ],
      useFactory: (
        withScope: WithPersonalScope,
        fenceOwn: FenceOwnAccount,
        readPeople: ReadPublicPeople,
        readFriends: ReadFriendAccounts,
        readBlocked: ReadBlockedAmong,
        readContent: ReadShareableContent,
        readSequence: ReadContentSequence,
        readVisited: ReadVisitedAssets,
        validateSnippet: ValidateSnippetAnchor,
        resolveSnippet: ResolveSnippetAnchor,
        readGeography: ReadGeographySceneInput,
        checkAudience: CheckAssetAudience,
        enqueue: EnqueueJob,
        config: ApiConfig,
        fenceRecording: FencePersonalRecording,
        readReels: ReadLibraryReels,
        catalogue: Catalogue,
        readBlockers: ReadBlockersAmong,
        notices: Notices,
        fencePair: FenceAccountPair,
        requestFriendship: RequestFriendshipIfAllowed,
        logEvent: LogEvent,
        readReelForScroll: ReadReelForScroll,
        readOwnStanding: ReadOwnStanding,
      ) =>
        roomUseCases({
          catalogue,
          withScope,
          fenceOwn,
          fencePair,
          requestFriendship,
          logEvent,
          fenceRecording,
          readPeople,
          readFriends,
          readBlocked,
          readBlockers,
          notices,
          readContent,
          readReels,
          readSequence,
          readVisited,
          validateSnippet,
          resolveSnippet,
          readGeography,
          checkAudience,
          enqueue,
          residentsEnabled: config.roomResidentsEnabled,
          residentSettings: residentSettingsOf(config),
          starsPerDay: config.roomStarsPerDay,
          privateRooms: config.privateRooms,
          inviteLinkDays: config.roomInviteLinkDays,
          readReelForScroll,
          readOwnStanding,
          reel: config.roomReel,
        }),
    },
    {
      // What the matchmaker does to an engine room when a person answers an invitation, inside that person's own scope.
      provide: ENGINE_ROOMS,
      inject: [tokens.enqueueJob, tokens.apiConfig, NOTICES, READ_BLOCKERS_AMONG],
      useFactory: (enqueue: EnqueueJob, config: ApiConfig, notices: Notices, readBlockers: ReadBlockersAmong) =>
        engineRooms({ enqueue, residentsEnabled: config.roomResidentsEnabled, notices, readBlockers }),
    },
  ];
}
