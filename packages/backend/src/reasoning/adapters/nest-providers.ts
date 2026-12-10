import type { Kysely } from 'kysely';
import type { ReasoningSettings } from '../../infrastructure/config/index.js';
import { uuidv7 } from '../../infrastructure/ids/index.js';
import type { LogEvent } from '../../infrastructure/observability/index.js';
import {
  makeAuthorityHolds,
  fencePersonalRecording,
  readPersonalRecordingNow,
  makeWithProductionScope,
  makeProductionAuthorityHolds,
  type Database,
} from '../../infrastructure/postgres/index.js';
import { FENCE_OWN_ACCOUNT, type FenceOwnAccount, type WithPersonalScope } from '../../modules/identity/public.js';
import { makePersonalReasoningAccess } from './personal-recording.js';
import {
  makePersonalRecordingReasoningHarness,
  recordingOwnerDispatcher,
  type PersonalRecordingHarnessPorts,
} from '../application/personal-recording.js';
import { canonicalSha256 } from '@knowscroll/scroll-model';
import { IDLE_RUN_CLOSES_AFTER_SECONDS, makeReasoningOperator } from '../application/operator.js';
import type { ImagePort } from '../application/image-port.js';
import type { HarnessPorts, HarnessSettings, ModelPort, ExecutionPorts } from '../application/ports.js';
import { makeScopedReasoningHarness } from '../application/propose.js';
import {
  PURGE_EXPIRED_REQUESTS,
  RECORDING_REASONING_HARNESS,
  CHECK_PLANNER_RECORDING_RUN,
  CHECK_GEOGRAPHY_RECORDING_RUN,
  CHECK_SUPPLY_RECORDING_RUN,
  CHECK_SCENARIOS_RECORDING_RUN,
  CHECK_ROOMS_RECORDING_RUN,
  CHECK_COMPOSER_RECORDING_RUN,
  PRODUCTION_REASONING_HARNESS,
  ANTHROPIC_PRODUCTION_REASONING_HARNESS,
  ROOM_REASONING_HARNESS,
  WITH_PRODUCTION_SCOPE,
  WITH_ROOM_SCOPE,
  SWEEP_DISPATCHED_ATTEMPTS,
  type PurgeExpiredRequests,
  type SweepDispatchedAttempts,
} from '../public.js';
import { guardedModelPort } from './guarded-model.js';
import { guardedImagePort } from './guarded-image.js';
import { makeMiniMaxImagePort } from './minimax/minimax-image.js';
import { makeMiniMaxModelPort } from './minimax/minimax-model.js';
import { makeAnthropicModelPort } from './anthropic/anthropic-model.js';
import { MAX_PICTURE_REQUEST_BYTES, withPictures, type PictureAttachment } from './anthropic/pictures.js';
import { makeAttemptLedger } from './postgres-ledger.js';
import { makeProductionAttemptLedger } from './postgres-production-ledger.js';
import { makeRejectedAnswerReader } from './postgres-rejected-answers.js';
import { readProductionRunAccounting } from './production-accounting.js';
import type {
  ReadProductionRunAccounting,
  ProductionAuthority,
  ProductionReasoningHarness,
  ProductionScopeId,
  ProductionScopeTx,
  WithProductionScope,
} from '../application/production.js';
import { redactRecorded, sha256Hex } from './recording.js';

/**
 * Reusable outer wiring of the reasoning engine (blueprint §22), for composition roots and
 * integration tests only (a module cannot import this file: the dependency rules allow it from the
 * apps' composition roots and tests): the PostgreSQL attempt ledger, the transaction guard every
 * transport is wrapped in, the MiniMax transport, and the harness and operator factories with the
 * types they need. The CI fixture model is test support (`tests/integration/support`), not here.
 */
export { makeReasoningHarness } from '../application/propose.js';
export { makeReasoningOperator, type ReasoningOperator } from '../application/operator.js';
export {
  MAX_STORED_OUTPUT_BYTES,
  ModelNotSentError,
  ModelOutcomeUnknownError,
  ModelRejectedError,
  type AttemptLedger,
  type GuardedModelPort,
  type HarnessPorts,
  type HarnessSettings,
  type ModelPort,
  type ModelReply,
  type ModelRequest,
  type QuotaObservation,
  type StopReason,
} from '../application/ports.js';
export { guardedModelPort } from './guarded-model.js';
export { guardedImagePort };
export { makeMiniMaxImagePort, type MiniMaxImageSettings } from './minimax/minimax-image.js';
export { makeMiniMaxModelPort, type MiniMaxSettings } from './minimax/minimax-model.js';
export { makeAnthropicModelPort, type AnthropicSettings } from './anthropic/anthropic-model.js';
export { type PictureAttachment, type PictureMediaType } from './anthropic/pictures.js';
export { makeAttemptLedger } from './postgres-ledger.js';
export { makeProductionAttemptLedger } from './postgres-production-ledger.js';

/** Fifteen minutes between opportunistic purges of expired protected requests. */
const PURGE_INTERVAL_MS = 15 * 60 * 1000;

/** Harness settings for the personal roles: each person's scope is bounded by the per-scope cap. */
export function harnessSettings(settings: ReasoningSettings, dispatchedBy: string): HarnessSettings {
  return {
    caps: { global: settings.caps.global, scope: settings.caps.scope, roleDefault: settings.caps.roleDefault },
    backgroundSharePercent: settings.backgroundSharePercent,
    ambientSharePercent: settings.ambientSharePercent,
    maxRequestBytes: settings.maxRequestBytes,
    requestRetentionSeconds: settings.requestRetentionSeconds,
    purgeIntervalMs: PURGE_INTERVAL_MS,
    dispatchedBy,
  };
}

/**
 * Harness settings for the nonpersonal production scope. It writes the library for everyone, so its
 * scope cap is the larger production cap; the global and role caps are the same as for personal roles
 * and still bound it.
 */
export function productionHarnessSettings(settings: ReasoningSettings, dispatchedBy: string): HarnessSettings {
  const personal = harnessSettings(settings, dispatchedBy);
  return { ...personal, caps: { ...personal.caps, scope: settings.caps.productionScope } };
}

/**
 * Harness settings for the nonpersonal rooms scope (D-162). Residents speak for a room, not for a person, so the
 * scope's cap is the room cap; the global and role caps are the same as for personal roles and still bound it, and
 * the ambient share keeps what a person asks for.
 */
export function roomHarnessSettings(settings: ReasoningSettings, dispatchedBy: string): HarnessSettings {
  const personal = harnessSettings(settings, dispatchedBy);
  return { ...personal, caps: { ...personal.caps, scope: settings.caps.roomScope } };
}

/**
 * How long an attempt may stay `dispatched` before the sweep treats it as orphaned: the provider
 * request deadline plus two minutes for settlement (for `provider: none`, nothing is ever
 * dispatched; the largest allowed deadline is assumed).
 */
export function dispatchStaleAfterSeconds(settings: ReasoningSettings): number {
  // Either provider's deadline may be the longer one; `provider: none` with no Anthropic block assumes the largest allowed.
  const deadlines = [settings.minimax?.requestTimeoutMs, settings.anthropic?.requestTimeoutMs].filter(
    (deadline): deadline is number => deadline !== undefined,
  );
  return Math.ceil((deadlines.length === 0 ? 300_000 : Math.max(...deadlines)) / 1000) + 120;
}

/**
 * The configured provider transport, or `undefined` for `provider: none`. `postgresHarnessPorts`
 * wraps it with the transaction guard.
 */
export function configuredModelPort(settings: ReasoningSettings): ModelPort | undefined {
  if (settings.provider === 'none' || settings.minimax === undefined) return undefined;
  return makeMiniMaxModelPort({
    apiKey: settings.minimax.apiKey,
    model: settings.minimax.model,
    requestTimeoutMs: settings.minimax.requestTimeoutMs,
    quotaTimeoutMs: 10_000,
    quotaFloorPercent: settings.minimax.quotaFloorPercent,
    maxReplyBytes: 524_288,
    maxRequestBytes: settings.maxRequestBytes,
  });
}

/**
 * The Anthropic transport (Claude Sonnet) for the Scroll writer's second arm, or `undefined` when the switch is off
 * (`KS_SCROLL_WRITER_ANTHROPIC_ENABLED`). Never the default of any harness: the arm's own harness is the only user, and
 * `postgresProductionHarnessPorts` wraps it with the transaction guard.
 */
export function configuredAnthropicModelPort(settings: ReasoningSettings): ModelPort | undefined {
  if (settings.anthropic === undefined) return undefined;
  return makeAnthropicModelPort({
    apiKey: settings.anthropic.apiKey,
    model: settings.anthropic.model,
    requestTimeoutMs: settings.anthropic.requestTimeoutMs,
    maxReplyBytes: 524_288,
    maxRequestBytes: settings.maxRequestBytes,
  });
}

/**
 * The Anthropic transport for the picture judge, showing the model `pictures` (screenshots) with its request, or `undefined` when the
 * world's switch is off. The ledger keeps the request with each picture named by its hash; the wire request carries the pixels
 * (`withPictures`), so this port may send far more than the protected store keeps. A reply is a short judgement: its bound is small.
 */
export function configuredPictureJudgePort(
  settings: ReasoningSettings,
  pictures: readonly PictureAttachment[],
): ModelPort | undefined {
  if (settings.anthropic === undefined) return undefined;
  return withPictures(
    makeAnthropicModelPort({
      apiKey: settings.anthropic.apiKey,
      model: settings.anthropic.model,
      requestTimeoutMs: settings.anthropic.requestTimeoutMs,
      maxReplyBytes: 262_144,
      maxRequestBytes: MAX_PICTURE_REQUEST_BYTES,
    }),
    pictures,
  );
}

/** An image is made in well under a minute; a longer wait is treated as an unknown outcome and never sent again. */
const IMAGE_REQUEST_TIMEOUT_MS = 120_000;

/**
 * The configured image transport (the same MiniMax key as the text model), already guarded against running inside a
 * transaction, or `undefined` when no provider is configured (D-166).
 */
export function configuredImagePort(settings: ReasoningSettings): ImagePort | undefined {
  if (settings.provider === 'none' || settings.minimax === undefined) return undefined;
  return guardedImagePort(
    makeMiniMaxImagePort({
      apiKey: settings.minimax.apiKey,
      requestTimeoutMs: Math.min(settings.minimax.requestTimeoutMs, IMAGE_REQUEST_TIMEOUT_MS),
      maxReplyBytes: 16 * 1024 * 1024,
    }),
  );
}

/**
 * The harness's ports over one database, with the real ledger, authority check, hashing,
 * redaction, UUIDv7 IDs and the wall clock. `overrides` replaces any port (tests inject a
 * crashing ledger or a flaky authority check this way).
 */
export function postgresHarnessPorts(options: {
  readonly db: Kysely<Database>;
  readonly withPersonalScope: WithPersonalScope;
  readonly model: ModelPort | undefined;
  readonly logEvent: LogEvent;
  readonly settings: HarnessSettings;
  readonly overrides?: Partial<HarnessPorts>;
  readonly fenceOwn: FenceOwnAccount;
}): HarnessPorts {
  const ledger = options.overrides?.ledger ?? makeAttemptLedger(options.db);
  const withScope = options.overrides?.withPersonalScope ?? options.withPersonalScope;
  return {
    personalAccess: makePersonalReasoningAccess({
      withScope,
      fenceOwn: options.fenceOwn,
      fenceRecording: fencePersonalRecording,
      readRecording: readPersonalRecordingNow,
      ledger,
    }),
    withPersonalScope: options.withPersonalScope,
    authorityHolds: makeAuthorityHolds(options.db),
    model: options.model === undefined ? undefined : guardedModelPort(options.model),
    ledger,
    hashBytes: sha256Hex,
    redactRecorded,
    newId: () => uuidv7(),
    now: () => Date.now(),
    logEvent: options.logEvent,
    settings: options.settings,
    ...options.overrides,
  };
}

/** The recording boundary: all six actual role owners are required. */
export function personalRecordingReasoningHarnessFor(
  options: Parameters<typeof postgresHarnessPorts>[0] &
    Pick<
      PersonalRecordingHarnessPorts,
      'checkPlanner' | 'checkGeography' | 'checkSupply' | 'checkScenarios' | 'checkRooms' | 'checkComposer'
    >,
) {
  const engine = postgresHarnessPorts(options);
  const checkOwner = recordingOwnerDispatcher(options);
  return makePersonalRecordingReasoningHarness({
    engine: {
      ...engine,
      personalAccess: makePersonalReasoningAccess({
        withScope: engine.withPersonalScope,
        fenceOwn: options.fenceOwn,
        fenceRecording: fencePersonalRecording,
        readRecording: readPersonalRecordingNow,
        ledger: engine.ledger,
        checkOwner,
      }),
    },
    checkPlanner: options.checkPlanner,
    checkGeography: options.checkGeography,
    checkSupply: options.checkSupply,
    checkScenarios: options.checkScenarios,
    checkRooms: options.checkRooms,
    checkComposer: options.checkComposer,
    hashContext: canonicalSha256,
  });
}
export { makePersonalRecordingReasoningHarness, recordingOwnerDispatcher } from '../application/personal-recording.js';
export type { PersonalRecordingHarnessPorts } from '../application/personal-recording.js';

/** Future composition opts in explicitly; missing actual owner providers fail DI/construction. */
export function personalRecordingReasoningProviders(
  tokens: { readonly database: symbol; readonly withPersonalScope: symbol; readonly logEvent: symbol },
  settings: ReasoningSettings,
) {
  return [
    {
      provide: RECORDING_REASONING_HARNESS,
      inject: [
        tokens.database,
        tokens.withPersonalScope,
        tokens.logEvent,
        FENCE_OWN_ACCOUNT,
        CHECK_PLANNER_RECORDING_RUN,
        CHECK_GEOGRAPHY_RECORDING_RUN,
        CHECK_SUPPLY_RECORDING_RUN,
        CHECK_SCENARIOS_RECORDING_RUN,
        CHECK_ROOMS_RECORDING_RUN,
        CHECK_COMPOSER_RECORDING_RUN,
      ],
      useFactory: (
        db: Kysely<Database>,
        withPersonalScope: WithPersonalScope,
        logEvent: LogEvent,
        fenceOwn: FenceOwnAccount,
        checkPlanner: PersonalRecordingHarnessPorts['checkPlanner'],
        checkGeography: PersonalRecordingHarnessPorts['checkGeography'],
        checkSupply: PersonalRecordingHarnessPorts['checkSupply'],
        checkScenarios: PersonalRecordingHarnessPorts['checkScenarios'],
        checkRooms: PersonalRecordingHarnessPorts['checkRooms'],
        checkComposer: PersonalRecordingHarnessPorts['checkComposer'],
      ) => {
        const model = configuredModelPort(settings);
        logEvent('reasoning.provider_configured', {
          provider: model?.provider ?? 'none',
          ...(model === undefined ? {} : { model: model.model }),
        });
        return personalRecordingReasoningHarnessFor({
          db,
          withPersonalScope,
          logEvent,
          fenceOwn,
          checkPlanner,
          checkGeography,
          checkSupply,
          checkScenarios,
          checkRooms,
          checkComposer,
          model,
          settings: harnessSettings(settings, `worker:${process.pid}`),
        });
      },
    },
  ];
}

/** Production execution ports plus one deliberately payload-free accounting read. */
type ProductionHarnessPorts = ExecutionPorts<ProductionAuthority, ProductionScopeTx> & {
  readonly readProductionRunAccounting: ReadProductionRunAccounting;
};

/** Concrete production wiring; no provider or storage selection is available to role modules. */
export function postgresProductionHarnessPorts(options: {
  readonly db: Kysely<Database>;
  readonly withProductionScope: WithProductionScope;
  readonly enabled: boolean;
  /** The one root this harness works under; Scroll supply when omitted. */
  readonly scopeId?: ProductionScopeId;
  readonly model: ModelPort | undefined;
  readonly logEvent: LogEvent;
  readonly settings: HarnessSettings;
  readonly overrides?: Partial<ExecutionPorts<ProductionAuthority, ProductionScopeTx>>;
}): ProductionHarnessPorts {
  return {
    readProductionRunAccounting,
    withScope: options.withProductionScope,
    authorityHolds: makeProductionAuthorityHolds(options.db, options.enabled, options.scopeId),
    scopeId: (authority) => authority.scopeId,
    generation: (authority) => authority.generation,
    model: options.model === undefined ? undefined : guardedModelPort(options.model),
    ledger: makeProductionAttemptLedger(options.db),
    hashBytes: sha256Hex,
    redactRecorded,
    newId: () => uuidv7(),
    now: () => Date.now(),
    logEvent: options.logEvent,
    settings: options.settings,
    ...options.overrides,
  };
}

export function makeProductionReasoningHarness(ports: ProductionHarnessPorts): ProductionReasoningHarness {
  const engine = makeScopedReasoningHarness(ports);
  return {
    readProductionRunAccounting: ports.readProductionRunAccounting,
    proposeProduction: (input, signal) => engine.propose(input, signal),
    closeProductionRun: (scope, run) => engine.closeRun(scope, run),
  };
}

/**
 * Nest wiring of the scheduled crash-recovery sweep (`reasoning.sweep-dispatched-attempts`, every
 * 5 minutes) for the worker composition root.
 */
export function reasoningSweepProviders(tokens: {
  readonly database: symbol;
  readonly logEvent: symbol;
  /** Injects an object with the worker's `reasoning` settings. */
  readonly workerConfig: symbol;
}) {
  return [
    {
      provide: SWEEP_DISPATCHED_ATTEMPTS,
      inject: [tokens.database, tokens.logEvent, tokens.workerConfig],
      useFactory: (
        db: Kysely<Database>,
        logEvent: LogEvent,
        config: { readonly reasoning: ReasoningSettings },
      ): SweepDispatchedAttempts => {
        const operator = reasoningOperatorFor(db, logEvent);
        const staleAfterSeconds = dispatchStaleAfterSeconds(config.reasoning);
        return async () =>
          (await operator.sweepStaleDispatched(staleAfterSeconds)) +
          (await operator.closeIdleRuns(IDLE_RUN_CLOSES_AFTER_SECONDS));
      },
    },
  ];
}

/** The operator actions (write-off, unknown list, sweep, purge) over one database. */
export function reasoningOperatorFor(db: Kysely<Database>, logEvent: LogEvent) {
  const personal = makeAttemptLedger(db);
  const production = makeProductionAttemptLedger(db);
  return makeReasoningOperator({
    rejectedAnswers: makeRejectedAnswerReader(db),
    ledger: {
      ...personal,
      async writeOff(attemptId, reason, source) {
        const result = await personal.writeOff(attemptId, reason, source);
        return result.kind === 'missing' ? production.writeOff(attemptId, reason, source) : result;
      },
      async listUnknown(limit) {
        const rows = [...(await personal.listUnknown(limit)), ...(await production.listUnknown(limit))];
        return rows
          .sort(
            (a, b) =>
              (a.dispatchedAt?.getTime() ?? 0) - (b.dispatchedAt?.getTime() ?? 0) ||
              a.attemptId.localeCompare(b.attemptId),
          )
          .slice(0, limit);
      },
      async purgeExpiredRequests(limit) {
        return (await personal.purgeExpiredRequests(limit)) + (await production.purgeExpiredRequests(limit));
      },
      async sweepStaleDispatched(seconds, limit) {
        return (
          (await personal.sweepStaleDispatched(seconds, limit)) +
          (await production.sweepStaleDispatched(seconds, limit))
        );
      },
    },
    logEvent,
  });
}

/**
 * Nest wiring of the scheduled protected-request purge (`reasoning.purge-expired-requests`, every
 * 15 minutes) for the worker composition root.
 */
export function reasoningPurgeProviders(tokens: { readonly database: symbol; readonly logEvent: symbol }) {
  return [
    {
      provide: PURGE_EXPIRED_REQUESTS,
      inject: [tokens.database, tokens.logEvent],
      useFactory: (db: Kysely<Database>, logEvent: LogEvent): PurgeExpiredRequests => {
        const operator = reasoningOperatorFor(db, logEvent);
        return () => operator.purgeExpired();
      },
    },
  ];
}

/**
 * Nest providers for the worker composition root: the production scope and harness and the room
 * scope and harness, over the worker's database and diagnostics, with the configured provider (none,
 * or the MiniMax token plan). The personal harness is `personalRecordingReasoningProviders`.
 */
export function reasoningProviders(
  tokens: { readonly database: symbol; readonly logEvent: symbol },
  settings: ReasoningSettings,
  scopeLockTimeoutMs = 5_000,
) {
  return [
    {
      provide: WITH_PRODUCTION_SCOPE,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>): WithProductionScope =>
        makeWithProductionScope(db, {
          enabled: settings.productionEnabled,
          lockTimeoutMs: scopeLockTimeoutMs,
        }),
    },
    {
      provide: PRODUCTION_REASONING_HARNESS,
      inject: [tokens.database, WITH_PRODUCTION_SCOPE, tokens.logEvent],
      useFactory: (db: Kysely<Database>, withProductionScope: WithProductionScope, logEvent: LogEvent) =>
        makeProductionReasoningHarness(
          postgresProductionHarnessPorts({
            db,
            withProductionScope,
            enabled: settings.productionEnabled,
            model: configuredModelPort(settings),
            logEvent,
            settings: productionHarnessSettings(settings, `worker:${process.pid}`),
          }),
        ),
    },
    {
      // The Scroll writer's Anthropic arm (#895): the same ledger, scope and caps over the Anthropic port; `null` while the world's switch is off.
      provide: ANTHROPIC_PRODUCTION_REASONING_HARNESS,
      inject: [tokens.database, WITH_PRODUCTION_SCOPE, tokens.logEvent],
      useFactory: (db: Kysely<Database>, withProductionScope: WithProductionScope, logEvent: LogEvent) => {
        const model = configuredAnthropicModelPort(settings);
        if (model === undefined) return null;
        logEvent('reasoning.provider_configured', { provider: model.provider, model: model.model });
        return makeProductionReasoningHarness(
          postgresProductionHarnessPorts({
            db,
            withProductionScope,
            enabled: settings.productionEnabled,
            model,
            logEvent,
            settings: productionHarnessSettings(settings, `worker:${process.pid}`),
          }),
        );
      },
    },
    {
      provide: WITH_ROOM_SCOPE,
      inject: [tokens.database],
      useFactory: (db: Kysely<Database>): WithProductionScope =>
        makeWithProductionScope(db, {
          enabled: settings.roomEnabled,
          lockTimeoutMs: scopeLockTimeoutMs,
          scopeId: 'rooms',
        }),
    },
    {
      provide: ROOM_REASONING_HARNESS,
      inject: [tokens.database, WITH_ROOM_SCOPE, tokens.logEvent],
      useFactory: (db: Kysely<Database>, withRoomScope: WithProductionScope, logEvent: LogEvent) =>
        makeProductionReasoningHarness(
          postgresProductionHarnessPorts({
            db,
            withProductionScope: withRoomScope,
            enabled: settings.roomEnabled,
            scopeId: 'rooms',
            model: configuredModelPort(settings),
            logEvent,
            settings: roomHarnessSettings(settings, `worker:${process.pid}`),
          }),
        ),
    },
  ];
}

export { clearReasoning } from './erasure.js';
