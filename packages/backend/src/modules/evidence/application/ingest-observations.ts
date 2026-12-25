import {
  OBSERVATION_LIMITS,
  ObservationBatchRequestSchema,
  RecordingObservationBatchRequestSchema,
  type InteractionEvent,
  type ObservationBatchResponse,
} from '@knowscroll/contracts';
import { isReadingInteractionAllowed, type ReadingFacts } from '../../content/public.js';
import type { PersonalAuthority, PersonalScopeTx, RecordingScopeTx, ScopeRefusal } from '../../identity/public.js';
import { boundIntervals, boundOccurredAt, elapsedCapMs } from '../domain/bounds.js';
import type { ExposureLineage } from '../domain/exposure-lineage.js';
import { OBSERVATION_BOUNDS_V1 } from '../domain/policy.js';
import type { IngestObservationsPorts, IntakeState, NewObservation, RecordedEvent } from './ports.js';

export interface IngestObservationsCommand {
  /** Which recorder build produced the batch. */
  readonly version?: 'observation-batch.v2';
  readonly recordingGeneration?: number;
  readonly instrumentationVersion: number;
  readonly events: readonly InteractionEvent[];
}

export type IngestObservationsRefusal =
  'batch_too_large' | 'invalid_input' | 'recording_required' | 'epoch_changed' | 'universe_unavailable';

type EventResult = ObservationBatchResponse['results'][number];
type RejectionReason = Extract<EventResult, { status: 'rejected' }>['reason'];

export type IngestObservationsResult =
  | {
      readonly kind: 'ingested';
      readonly recordingGeneration: number;
      readonly results: readonly EventResult[];
      readonly accepted: number;
      readonly duplicates: number;
      readonly rejected: number;
      /** The universe revision under the lock; observations change nothing a client reads. */
      readonly revision: number;
    }
  | {
      readonly kind: 'not_recorded';
      readonly reason: 'recording_paused' | 'recording_generation_stale';
      readonly recordingGeneration: number;
      readonly currentGeneration: number;
      readonly revision: number;
    }
  | { readonly kind: 'refused'; readonly reason: IngestObservationsRefusal };

/** What the intake loaded for one exposure of the batch, kept for the rest of the batch. */
interface ExposureState {
  readonly exposure: ExposureLineage;
  readonly facts: ReadingFacts | undefined;
  readonly descriptorSha256?: string;
}

/** What one batch is stored under, fixed before its first event is looked at. */
interface BatchContext {
  readonly cap: RecordingScopeTx;
  /** Sent through the recording-aware protocol: its sessions are the server's, and so is their clock. */
  readonly versioned: boolean;
  readonly instrumentationVersion: number;
  readonly receivedAt: Date;
}

/** One event after the checks that need no other event: refused, or whose it is and when its clock began. */
type CheckedEvent =
  | { readonly event: InteractionEvent; readonly state: ExposureState | undefined; readonly refusal: RejectionReason }
  | {
      readonly event: InteractionEvent;
      readonly state: ExposureState;
      readonly refusal?: undefined;
      readonly clockStartedAt: Date;
    };

/** An exposure's intake while the batch is decided. */
interface OpenIntake {
  readonly exposureId: string;
  count: number;
  nextSeq: number;
  accepted: number;
}

/**
 * `ingestObservations`: durable intake of a recorder's batch (`POST /v1/observations/batch`). The
 * acknowledgement means **stored**, never projected (blueprint §19): a projection job is enqueued in
 * the same transaction (pg-boss is the only outbox) and its progress is a separate watermark.
 *
 * Authority: the caller's account and universe at a privacy epoch, rechecked under the personal
 *   root lock. The owner and epoch come from the authenticated scope, never from the client; every
 *   event's exposure must belong to that universe and epoch.
 * Steps (one transaction, blueprint §19): lock → load what the events refer to, evidence's own tables
 *   in one statement each for the whole batch (every other command of this person waits for the
 *   lock, so a round trip per event is a round trip for them too) → decide each event, in order: the
 *   exposure exists in this universe and epoch (`exposure_unknown`; unknown and foreign are
 *   indistinguishable), the event's asset and revision are the exposure's (`lineage_mismatch`), the
 *   exposure is activated (`exposure_not_active`), every block ID exists in that immutable revision
 *   (`block_unknown`), the recorder session fits the protocol (`lineage_mismatch`), the event ID is
 *   new: stored before, or accepted earlier in this batch, it is a retry that counts nothing
 *   (`duplicate`) or a reuse for other content (`lineage_mismatch`), the event is not too old
 *   (`too_old`; a future `occurredAt` is clamped), the exposure's intake limit is not reached
 *   (`exposure_event_limit`) → claims are bounded (intervals and offsets cannot exceed the wall time
 *   elapsed since activation; the stored payload is the bounded one) → insert the accepted
 *   observations in one statement → enqueue one projection job per exposure that gained an
 *   observation → commit.
 * Side effects: `evidence.observations` and one pg-boss job per touched exposure, all or nothing.
 *   No receipt (observations are not commands: their idempotency is the event ID), no revision bump
 *   and no notice (nothing a client reads changed until the projection commits), no network call.
 * Failure/retry: any exception rolls back the whole batch and retrying with the same event IDs is
 *   safe. Every per-event status is final: the client removes the event from its outbox.
 * Invariants: personal simulation parameter values never reach here (the payload schemas carry
 *   block IDs, kinds and numbers only, D-012); the stored payload is bounded and size-checked.
 */
export function makeIngestObservations(ports: IngestObservationsPorts) {
  return async function ingestObservations(
    authority: PersonalAuthority,
    command: IngestObservationsCommand,
  ): Promise<IngestObservationsResult> {
    if (command === null || typeof command !== 'object') return { kind: 'refused', reason: 'invalid_input' };
    if (new TextEncoder().encode(JSON.stringify(command)).length > OBSERVATION_LIMITS.maxBatchBytes)
      return { kind: 'refused', reason: 'batch_too_large' };
    const versioned = Object.hasOwn(command, 'version') || Object.hasOwn(command, 'recordingGeneration');
    const parsed = versioned
      ? RecordingObservationBatchRequestSchema.safeParse(command)
      : ObservationBatchRequestSchema.safeParse(command);
    if (!parsed.success) return { kind: 'refused', reason: 'invalid_input' };
    // Zod clones the validated original before the first authority wait. Never read a mutable
    // caller reference later or let an unknown retry acquire a different generation/body.
    command = parsed.data;
    const entered = await ports.withPersonalScope(authority, async (scope): Promise<IngestObservationsResult> => {
      if ((await ports.fenceOwn(scope)).kind !== 'active') return { kind: 'refused', reason: 'universe_unavailable' };
      const gated = await ports.fenceRecording(scope, versioned ? command.recordingGeneration : undefined);
      if (gated.kind !== 'recording') {
        if (versioned && (gated.kind === 'paused' || gated.kind === 'stale'))
          return {
            kind: 'not_recorded',
            reason: gated.kind === 'paused' ? 'recording_paused' : 'recording_generation_stale',
            recordingGeneration: command.recordingGeneration!,
            currentGeneration: gated.currentGeneration,
            revision: scope.revisionAtEntry,
          };
        return {
          kind: 'refused',
          reason: gated.kind === 'unavailable' ? 'universe_unavailable' : 'recording_required',
        };
      }
      const cap = gated.scope;
      const batch: BatchContext = {
        cap,
        versioned,
        instrumentationVersion: command.instrumentationVersion,
        receivedAt: ports.now(),
      };
      const checked = await checkLineage(ports, scope, batch, command.events);
      const sound = checked.filter((entry) => entry.refusal === undefined);
      const recorded = await ports.findEvents(
        cap,
        sound.map((entry) => entry.event.eventId),
      );
      const stored = await ports.readIntakeStates(scope, [...new Set(sound.map((entry) => entry.state.exposure.id))]);
      const { results, observations, intakes } = decideEvents(ports, batch, checked, recorded, stored);
      if ((await ports.insertObservations(cap, observations)) !== observations.length)
        throw new Error('OBSERVATION_EVENT_ID_RACE');
      for (const intake of intakes) {
        if (intake.accepted > 0) {
          await ports.enqueueProjection(cap, {
            v: versioned ? 2 : 1,
            ...(versioned ? { recordingGeneration: cap.generation } : {}),
            universeId: authority.universeId,
            privacyEpoch: authority.privacyEpoch,
            exposureId: intake.exposureId,
          });
        }
      }
      const countOf = (status: EventResult['status']) => results.filter((result) => result.status === status).length;
      return {
        kind: 'ingested',
        recordingGeneration: cap.generation,
        results,
        accepted: countOf('accepted'),
        duplicates: countOf('duplicate'),
        rejected: countOf('rejected'),
        revision: scope.revisionAtEntry,
      };
    });
    return entered.kind === 'entered' ? entered.value : { kind: 'refused', reason: refusalOfScope(entered.refusal) };
  };
}

export type IngestObservations = ReturnType<typeof makeIngestObservations>;

/** Loads each exposure the batch names once, keyed by its ID as the client wrote it. */
async function loadExposures(
  ports: IngestObservationsPorts,
  scope: PersonalScopeTx,
  cap: RecordingScopeTx,
  events: readonly InteractionEvent[],
): Promise<ReadonlyMap<string, ExposureState>> {
  const states = new Map<string, ExposureState>();
  for (const exposureId of new Set(events.map((event) => event.exposureId))) {
    const exposure = await ports.readExposure(scope, exposureId);
    if (exposure === undefined || exposure.privacyEpoch !== scope.authority.privacyEpoch) continue;
    const facts = await ports.readReadingFacts(scope, exposure.assetId, exposure.assetRevision);
    const descriptor = await ports.readSegment(cap, exposure.id);
    const descriptorSha256 =
      descriptor?.recordingGeneration === cap.generation &&
      descriptor.exposure.exposureId === exposure.id &&
      descriptor.exposure.assetId === exposure.assetId &&
      descriptor.exposure.assetRevision === exposure.assetRevision &&
      descriptor.firstEligibleActivationAt !== undefined
        ? descriptor.attributionSha256
        : undefined;
    states.set(exposureId, { exposure, facts, ...(descriptorSha256 ? { descriptorSha256 } : {}) });
  }
  return states;
}

/**
 * Checks each event's exposure, revision and blocks, then its recorder session: a recording-aware
 * event needs the session the server started for that exposure, a legacy one must not claim any.
 */
async function checkLineage(
  ports: IngestObservationsPorts,
  scope: PersonalScopeTx,
  { cap, versioned }: BatchContext,
  events: readonly InteractionEvent[],
): Promise<readonly CheckedEvent[]> {
  const states = await loadExposures(ports, scope, cap, events);
  const lineage = events.map((event): CheckedEvent => {
    const state = states.get(event.exposureId);
    const refusal = refusalOf(event, state);
    if (refusal !== undefined || state?.exposure.activatedAt === undefined)
      return { event, state, refusal: refusal ?? 'exposure_unknown' };
    return { event, state, clockStartedAt: state.exposure.activatedAt };
  });
  const sessions = await ports.readRecordingSessions(cap, [
    ...new Set(lineage.filter((entry) => entry.refusal === undefined).map((entry) => entry.event.sessionId)),
  ]);
  return lineage.map((entry): CheckedEvent => {
    if (entry.refusal !== undefined) return entry;
    const session = sessions.get(entry.event.sessionId.toLowerCase());
    if (!versioned) return session === undefined ? entry : { ...entry, refusal: 'lineage_mismatch' };
    return session?.current === true && session.exposureId === entry.state.exposure.id
      ? { ...entry, clockStartedAt: session.startedAt }
      : { ...entry, refusal: 'lineage_mismatch' };
  });
}

/**
 * Decides every event in the order it was sent, against what is stored and what this batch accepted
 * before it. Reads and writes nothing: the caller stores `observations`.
 */
function decideEvents(
  ports: Pick<IngestObservationsPorts, 'hashEvent' | 'newId'>,
  batch: BatchContext,
  checked: readonly CheckedEvent[],
  recorded: ReadonlyMap<string, RecordedEvent>,
  stored: ReadonlyMap<string, IntakeState>,
): {
  readonly results: readonly EventResult[];
  readonly observations: readonly NewObservation[];
  readonly intakes: Iterable<OpenIntake>;
} {
  const known = new Map(recorded);
  const observations: NewObservation[] = [];
  const intakes = new Map<string, OpenIntake>();
  // Opened at the first mention of the ID as written. The same ID in another letter case is a second
  // intake, which starts after what the batch accepted until then.
  const intakeOf = (writtenId: string, exposureId: string): OpenIntake => {
    let intake = intakes.get(writtenId);
    if (intake === undefined) {
      const { count, maxSeq } = stored.get(exposureId) ?? { count: 0, maxSeq: 0 };
      const earlier = observations.filter((observation) => observation.exposureId === exposureId).length;
      intake = { exposureId, count: count + earlier, nextSeq: maxSeq + earlier + 1, accepted: 0 };
      intakes.set(writtenId, intake);
    }
    return intake;
  };
  const decide = (entry: CheckedEvent): EventResult => {
    const { event, state } = entry;
    const refused = (reason: RejectionReason): EventResult => ({ eventId: event.eventId, status: 'rejected', reason });
    const intake = state && intakeOf(event.exposureId, state.exposure.id);
    if (entry.refusal !== undefined || intake === undefined) return refused(entry.refusal ?? 'exposure_unknown');
    const wireSha256 = ports.hashEvent({
      clockDomain: batch.versioned ? 'session' : 'legacy',
      recordingGeneration: batch.cap.generation,
      instrumentationVersion: batch.instrumentationVersion,
      event,
    });
    const prior = known.get(event.eventId.toLowerCase());
    if (prior)
      // Pre-envelope rows cannot prove the original body, especially after timestamp/interval clamping.
      return prior.generation === batch.cap.generation && prior.wireSha256 === wireSha256
        ? { eventId: event.eventId, status: 'duplicate' }
        : refused('lineage_mismatch');
    const occurred = boundOccurredAt(new Date(event.occurredAt), batch.receivedAt, OBSERVATION_BOUNDS_V1);
    if (occurred.kind === 'too_old') return refused('too_old');
    if (intake.count >= OBSERVATION_LIMITS.maxEventsPerExposure) return refused('exposure_event_limit');
    const capMs = elapsedCapMs(entry.clockStartedAt, batch.receivedAt, OBSERVATION_BOUNDS_V1);
    observations.push(
      observationOf(ports.newId(), batch, entry.state, event, { seq: intake.nextSeq, wireSha256, occurred, capMs }),
    );
    known.set(event.eventId.toLowerCase(), { generation: batch.cap.generation, wireSha256 });
    intake.nextSeq += 1;
    intake.count += 1;
    intake.accepted += 1;
    return { eventId: event.eventId, status: 'accepted' };
  };
  return { results: checked.map(decide), observations, intakes: intakes.values() };
}

/** The row an accepted event becomes: its claims bounded, inside the envelope that proves the original. */
function observationOf(
  id: string,
  batch: BatchContext,
  state: ExposureState,
  event: InteractionEvent,
  accepted: {
    readonly seq: number;
    readonly wireSha256: string;
    readonly occurred: { readonly occurredAt: Date; readonly clamped: boolean };
    readonly capMs: number;
  },
): NewObservation {
  const bounded = boundPayload(event, accepted.capMs);
  return {
    id,
    eventId: event.eventId,
    sessionId: event.sessionId,
    deviceSequence: event.deviceSequence,
    exposureId: state.exposure.id,
    seq: accepted.seq,
    assetId: event.assetId,
    assetRevision: event.assetRevision,
    kind: event.kind,
    instrumentationVersion: batch.instrumentationVersion,
    occurredAt: accepted.occurred.occurredAt,
    receivedAt: batch.receivedAt,
    bounded: bounded.bounded || accepted.occurred.clamped,
    payload: {
      recording: {
        v: 1,
        clockDomain: batch.versioned ? 'session' : 'legacy',
        wireSha256: accepted.wireSha256,
        descriptorEligible: state.descriptorSha256 !== undefined,
        ...(state.descriptorSha256 ? { descriptorSha256: state.descriptorSha256 } : {}),
      },
      body: bounded.payload,
    },
    recordingGeneration: batch.cap.generation,
  };
}

/**
 * Why one event cannot be accepted, or `undefined` when its lineage holds: the exposure is the
 * caller's, the event names the exposure's asset and revision, the exposure is active, and every
 * block ID the event names exists in that immutable revision.
 */
function refusalOf(event: InteractionEvent, state: ExposureState | undefined): RejectionReason | undefined {
  if (state === undefined) return 'exposure_unknown';
  const { exposure, facts } = state;
  if (event.assetId !== exposure.assetId || event.assetRevision !== exposure.assetRevision) return 'lineage_mismatch';
  if (exposure.activatedAt === undefined) return 'exposure_not_active';
  if (facts === undefined) return 'lineage_mismatch';
  if (event.kind !== 'reel.playback' && facts.reelDurationMs !== undefined) return 'lineage_mismatch';
  const known = new Set<string>([...facts.blocks.map((block) => block.id), ...facts.nested.map((block) => block.id)]);
  switch (event.kind) {
    case 'reel.playback':
      return facts.reelDurationMs !== undefined &&
        event.payload.samples.every((sample) => sample.mediaMs[1] <= facts.reelDurationMs!)
        ? undefined
        : 'lineage_mismatch';
    case 'scroll.block_coverage':
      return event.payload.blocks.every((block) => known.has(block.blockId)) ? undefined : 'block_unknown';
    case 'scroll.block_interaction': {
      const block = [...facts.blocks, ...facts.nested].find((item) => item.id === event.payload.blockId);
      if (block === undefined) return 'block_unknown';
      return isReadingInteractionAllowed(block.type, event.payload.kind) ? undefined : 'interaction_kind_invalid';
    }
    case 'scroll.active_dwell':
      return undefined;
  }
}

/**
 * Bounds an event's claims against the wall time elapsed since activation (`capMs`): intervals and
 * offsets beyond it are clipped, never trusted. The stored payload is the bounded one.
 */
function boundPayload(
  event: InteractionEvent,
  capMs: number,
): { readonly payload: { readonly [key: string]: unknown }; readonly bounded: boolean } {
  switch (event.kind) {
    case 'reel.playback': {
      let bounded = false;
      const samples = event.payload.samples.flatMap((sample) => {
        const [from, to] = sample.activeMs;
        const end = Math.min(to, Math.floor(capMs));
        if (end !== to) bounded = true;
        if (end <= from) return [];
        const mediaEnd = Math.min(sample.mediaMs[1], sample.mediaMs[0] + end - from);
        if (mediaEnd <= sample.mediaMs[0]) return [];
        return [{ activeMs: [from, end], mediaMs: [sample.mediaMs[0], mediaEnd] }];
      });
      return { payload: { samples }, bounded };
    }
    case 'scroll.block_coverage': {
      let bounded = false;
      const blocks = event.payload.blocks.map((block) => {
        const clipped = boundIntervals(block.intervalsMs, capMs);
        bounded ||= clipped.bounded;
        return { blockId: block.blockId, intervalsMs: clipped.intervals, peakFraction: block.peakFraction };
      });
      return { payload: { blocks }, bounded };
    }
    case 'scroll.active_dwell': {
      const clipped = boundIntervals(event.payload.activeIntervalsMs, capMs);
      return { payload: { activeIntervalsMs: clipped.intervals }, bounded: clipped.bounded };
    }
    case 'scroll.block_interaction': {
      const atMs = Math.min(event.payload.atMs, Math.floor(capMs));
      return {
        payload: { blockId: event.payload.blockId, kind: event.payload.kind, atMs },
        bounded: atMs !== event.payload.atMs,
      };
    }
  }
}

function refusalOfScope(refusal: ScopeRefusal): IngestObservationsRefusal {
  switch (refusal.kind) {
    case 'epoch_changed':
      return 'epoch_changed';
    case 'universe_missing':
    case 'universe_suspended':
    case 'account_mismatch':
      return 'universe_unavailable';
  }
}
