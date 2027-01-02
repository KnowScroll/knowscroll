import { CancelledError } from '@tanstack/react-query';
import {
  apiProblem,
  recordingCommandFields,
  freezeRecordingCommand,
  feedbackFor,
  ScopeEndedError,
  type AccountScope,
  type AvailableRegionPreview,
  type KeepPlaceHandle,
  type KeepPlaceState,
} from '@knowscroll/client-core';
import { ActivateOfferResponseSchema } from '@knowscroll/contracts';
import type {
  ApplyActionRequest,
  ActivateExposureRequest,
  EncounterOffer,
  ExposureContextResponse,
  KeepEntryRef,
  NavigateExperienceRequest,
  NavigationOutcome,
  CoverPass,
} from '@knowscroll/contracts';
import { afterPendingBack } from '../../platform/after-pending-back';
import { createRequestSession, type AskAnchor, type RequestMode } from '../requests/request-session';
import { savedRemovalFor, type SavedRemovalState } from '../saved/saved-query';
import { ENCOUNTER_CAPABILITIES } from './capabilities';
import {
  coveredOffers,
  createCoverHands,
  dealOf,
  type CoverHand,
  type CoveredOffer,
  type ReadyOutcome,
} from './cover-hand';
import { createEncounterHistory, type EncounterEntry } from './encounter-history';
import { createEntryActions } from './entry-actions';
import { createKeepCheckpoint } from './keep-checkpoint';
import { loadEntry, type EntryOrigin, type OfferActivation } from './load-entry';
import { regionOpening } from './region-opening';
import {
  keepBridgeFor,
  refreshKeep,
  sameKeep,
  keepPositionFor,
  topOf,
  opensAt,
  type AvailableKeep,
} from '../saved/keep-place-bridge';

export type { CoverHand, CoveredOffer } from './cover-hand';
export type EncounterPhase =
  | 'keep_blocked'
  | 'idle'
  | 'covers'
  | 'opening'
  | 'ready_offer'
  | 'activating'
  | 'active'
  | 'pending'
  | 'exhausted'
  | 'offline'
  | 'error'
  | 'stale'
  | 'revoked';
export interface EncounterState {
  readonly phase: EncounterPhase;
  readonly entry?: EncounterEntry;
  readonly trail: readonly EncounterEntry[];
  readonly outcome?: NavigationOutcome;
  /**
   * E08 "Somewhere new": the offers a discovery returned, waiting for the person to pick one. Nothing
   * is activated until they do, so looking at the choices records nothing.
   */
  readonly choices?: readonly EncounterOffer[];
  /** The hand of Scroll covers on screen (#745), or none. Nothing in it is opened until the person taps a cover. */
  readonly covers?: CoverHand;
  /** While nothing more is ready: the covers after which that was so. Back leads to them. */
  readonly stoppedAfter?: CoverHand | undefined;
  readonly actionPending?: boolean;
  readonly actionFailed?: boolean;
  /** The ready Reel or Scroll the person asked for and opened from its notice; the encounter says so (E07). */
  readonly askedFor?: { readonly assetId: string; readonly kind: 'reel' | 'scroll' };
  readonly overlay: boolean;
  readonly overlayOwner?: 'path' | 'request' | 'share' | 'feedback';
  /** Where the feedback sheet opens: its menu, or straight on a form (a long-press, or a row of ⋯). */
  readonly feedbackStart?: 'menu' | 'content_error' | 'abuse';
  readonly surfaceRevision: number;
  readonly contextReady?: boolean;
  readonly keepPlace?: KeepPlaceState;
  readonly removal?: SavedRemovalState;
}
type Intent = NavigateExperienceRequest['intent'];
/** Passes and cover time are personal: they are sent only with a command made while recording is on (an odd generation). */
const recordingOn = (fields: { recordingGeneration?: number } | undefined) =>
  fields?.recordingGeneration !== undefined && fields.recordingGeneration % 2 === 1;
/**
 * A move to a new subject names the format the person is in, so "next" stays a Reel after a Reel and a
 * Scroll after a Scroll; the other moves are not about format. The server falls back to the other
 * format only when nothing of this one is left.
 */
const inFormat = (intent: Intent, format: 'reel' | 'scroll'): Intent =>
  intent.mode === 'vertical' ? { ...intent, format } : intent;
interface Work {
  region?: true;
  /**
   * E08: stop at the ready offers and let the person pick one before anything is activated. `back` is
   * what to show again if they leave without picking; `picked` is set once they have.
   */
  choose?: { readonly back: Pick<EncounterState, 'phase' | 'outcome'>; picked?: true };
  /**
   * A move the system chooses: its Scroll offers become covers instead of opening. They join the hand they were asked from, or are a new
   * hand: over the entry on screen, or over nothing, as the first page there is.
   */
  deal?: 'over_entry' | 'over_nothing' | { readonly hand: CoverHand };
  /** Opening the cover that is up in this hand. */
  fromCover?: CoverHand;
  /** What opening it reports: how long its cover was on screen, and covers passed before it. */
  coverReport?: { readonly coverMs: number; readonly passes: readonly CoverPass[] };
  uncertain?: boolean;
  keep?: { mode: 'resume' | 'top'; expected?: AvailableKeep; selected?: KeepEntryRef; handle?: KeepPlaceHandle };
  command: (fields: { recordingGeneration?: number }) => Promise<NavigationOutcome>;
  commandFields?: { recordingGeneration?: number };
  activationBody?: ActivateExposureRequest;
  outcome?: NavigationOutcome;
  activateId: string;
  activation?: OfferActivation;
  entry?: EncounterEntry;
}

/** Phases a Scroll keeps the screen through: read, or left while the next one opens. */
const SCROLL_ON_SCREEN: ReadonlySet<EncounterPhase> = new Set(['active', 'opening', 'ready_offer', 'activating']);

/** The cover an entry comes from: the one that was opened, or the last one, when no Scroll was left and a Reel came after it. */
const coverOf = (work: Work | undefined): CoverHand | undefined =>
  work?.fromCover ?? (typeof work?.deal === 'object' ? work.deal.hand : undefined);
const placeOf = (hand: CoverHand) => ({ handId: hand.id, index: hand.index });
const originOf = (work: Work | undefined): EntryOrigin => ({
  fromKeep: work?.keep !== undefined,
  ...(coverOf(work) ? { fromCover: placeOf(coverOf(work)!) } : {}),
  // Both the offer's original producer and activation must belong to this generation.
  ...(work?.commandFields?.recordingGeneration !== undefined &&
  work.activationBody?.recordingGeneration === work.commandFields.recordingGeneration
    ? {
        recording: {
          recordingGeneration: work.commandFields.recordingGeneration,
          recordingSessionId: work.activateId,
        },
      }
    : {}),
});

/** One in-memory controller per AccountScope. Component unmounts park; only scope end disposes. */
export function createEncounterSession(scope: AccountScope, newId: () => string) {
  const history = createEncounterHistory(scope, 20, (entry, captured) => checkpoint.record(entry, captured));
  const removal = savedRemovalFor(scope, newId);
  const feedback = feedbackFor({ scope, newId });
  const listeners = new Set<() => void>();
  let state: EncounterState = { phase: 'idle', trail: [], overlay: false, surfaceRevision: 0 };
  let live = true;
  let foreground = false;
  let busy = false;
  let work: Work | undefined;
  let regionOrigin: { returnToMap: () => void; label: string; entry?: string; returned: boolean } | undefined;
  let latestSession: { sessionId: string; intentRevision: number } | undefined;
  /** The last decision that offered anything. "More covers" goes on from it, while nothing else moved the session on. */
  let latestDecision: ReadyOutcome | undefined;
  /** What is done in place of an open that the server refused. It starts once that open has unwound. */
  let instead: (() => void) | undefined;
  let contextSerial = 0;
  const valid = () => live && scope.active;
  const publish = (patch: Partial<EncounterState> = {}) => {
    if (!valid()) return;
    state = { ...state, ...patch, entry: history.current(), trail: history.list() };
    listeners.forEach((listener) => listener());
  };
  const hands = createCoverHands(newId);
  const checkpoint = createKeepCheckpoint({
    scope,
    valid,
    current: () => history.current(),
    inFront: () => foreground && !state.overlay,
    active: () => state.phase === 'active',
    publish: (keepPlace) => publish({ keepPlace }),
  });
  const actions = createEntryActions({
    scope,
    newId,
    valid,
    current: () => history.current(),
    moving: () => work !== undefined,
    publish,
    saved: (entry) => void checkpoint.saveActualPlace(entry),
    rereadContext: (entry) => context(entry),
  });
  const removalOff = removal.subscribe(() => {
    if (!valid()) return;
    publish({ removal: removal.getState() });
    if (removal.getState().status === 'confirmed') void refreshContext();
  });
  const latest = (session: { sessionId: string; intentRevision: number } | undefined) => {
    if (
      session &&
      (!latestSession ||
        latestSession.sessionId !== session.sessionId ||
        session.intentRevision > latestSession.intentRevision)
    )
      latestSession = session;
  };
  const context = async (entry: EncounterEntry) => {
    const response = await scope.queryClient.fetchQuery({
      queryKey: scope.queryKey('encounter', 'context', entry.exposureId),
      queryFn: () => scope.api.experience.exposureContext({ exposureId: entry.exposureId }),
      staleTime: 0,
    });
    if (!valid()) return;
    if (
      response.exposureId !== entry.exposureId ||
      response.assetId !== entry.offer.assetId ||
      response.assetRevision !== entry.offer.assetRevision ||
      response.session?.sessionId !== entry.sessionId
    )
      throw new Error('context_lineage');
    entry.context = response;
    latest(response.session);
  };
  async function refreshContext() {
    const entry = history.current();
    if (!entry || !valid()) return;
    const serial = ++contextSerial;
    try {
      await context(entry);
      if (valid() && serial === contextSerial && history.current() === entry) publish({ contextReady: true });
    } catch (error) {
      if (valid() && serial === contextSerial && history.current() === entry) {
        if (state.phase === 'stale' && apiProblem(error)?.status !== 404) publish({ contextReady: false });
        else fail(error);
      }
    }
  }
  function fail(error: unknown) {
    // A refetch that a newer one replaced (after a removal, say) says nothing about the network.
    if (!valid() || error instanceof ScopeEndedError || error instanceof CancelledError) return;
    const problem = apiProblem(error);
    if (
      problem?.code === 'INTENT_REVISION_STALE' ||
      problem?.code === 'ASSET_REVISION_STALE' ||
      problem?.code === 'OFFER_UNAVAILABLE'
    ) {
      work = undefined; // This old intent must never be automatically resubmitted with a new revision.
      history.park();
      publish({ phase: 'stale', contextReady: false, covers: undefined });
      void refreshContext();
      return;
    }
    if (
      problem &&
      ['NOT_FOUND', 'ASSET_NOT_FOUND', 'UNAUTHENTICATED', 'PRIVACY_EPOCH_CHANGED', 'UNIVERSE_UNAVAILABLE'].includes(
        problem.code,
      )
    ) {
      history.park();
      work = undefined;
      publish({ phase: 'revoked', covers: undefined });
      return;
    }
    // A failure is shown on its own screen with its retry, never behind a cover that can no longer move.
    publish({ phase: problem ? 'error' : 'offline', covers: undefined });
  }
  async function run() {
    if (busy || !valid() || !work) return;
    busy = true;
    const current = work;
    const offeredBefore = current.outcome !== undefined;
    try {
      if (current.keep && (current.keep.mode === 'resume' || current.keep.selected) && !current.outcome) {
        const fresh =
          current.keep.handle &&
          (await (current.keep.mode === 'resume'
            ? refreshKeep(scope, current.keep.handle)
            : refreshKeep(scope, current.keep.handle, true)));
        if (!valid() || work !== current) return;
        if (
          !fresh ||
          (current.keep.selected &&
            (fresh.entry.assetId !== current.keep.selected.assetId ||
              fresh.entry.assetRevision !== current.keep.selected.assetRevision ||
              fresh.entry.savedEntryId !== current.keep.selected.savedEntryId)) ||
          (current.keep.mode === 'resume' &&
            (fresh.status !== 'available' || !current.keep.expected || !sameKeep(fresh, current.keep.expected)))
        ) {
          publish({ phase: 'keep_blocked' });
          return;
        }
      }
      if (!current.outcome) {
        publish({ phase: current.fromCover ? 'activating' : 'opening', actionFailed: false });
        current.commandFields ??= Object.freeze(await recordingCommandFields(scope));
        if (!valid() || work !== current) return;
        current.outcome = await current.command(current.commandFields);
        if (!valid() || work !== current) return;
        latest(current.outcome);
        if (current.outcome.status === 'ready') latestDecision = current.outcome;
      }
      const outcome = current.outcome;
      if (outcome.status !== 'ready') {
        current.keep?.handle?.release();
        work = undefined;
        const { fromCover, deal } = current;
        // The Scroll of an earlier cover is gone since: others come in its place.
        if (fromCover) instead = () => moreAfter(fromCover);
        else {
          const stoppedAfter = typeof deal === 'object' ? deal.hand : undefined;
          publish({ phase: outcome.status, outcome, covers: undefined, stoppedAfter });
        }
        return;
      }
      publish({ phase: 'ready_offer', outcome });
      if (current.choose && !current.choose.picked && outcome.bufferedOffers.length > 0) {
        publish({ choices: [outcome.offer, ...outcome.bufferedOffers] });
        return;
      }
      const covered = current.deal ? coveredOffers(outcome) : undefined;
      if (covered) {
        dealHand(outcome, covered, current);
        return;
      }
      // Prepared offers cannot activate while the tab/app is backgrounded.
      if (!foreground) return;
      history.park();
      publish({ phase: 'activating', choices: undefined });
      if (!current.activation) {
        const body = current.activationBody ?? (await activationBodyOf(current, outcome));
        current.activationBody = body;
        if (!valid() || work !== current) return;
        const activated = ActivateOfferResponseSchema.parse(await scope.api.experience.activateExposure(body));
        if (!valid() || work !== current) return;
        if (
          activated.commandId !== current.activateId ||
          activated.sessionId !== outcome.sessionId ||
          activated.intentRevision !== outcome.intentRevision ||
          activated.kind !== outcome.offer.metadata.kind ||
          activated.offerId !== outcome.offer.offerId ||
          activated.assetId !== outcome.offer.assetId ||
          activated.assetRevision !== outcome.offer.assetRevision
        )
          throw new Error('activation_lineage');
        current.activation = activated;
      }
      current.entry ??= await loadEntry(
        { scope, newId, valid, origin: () => originOf(work), contextLoaded: (response) => latest(response.session) },
        outcome.offer,
        current.activation,
      );
      if (!valid() || work !== current) {
        current.entry?.recorder.end();
        return;
      }
      if (current.keep) {
        await context(current.entry);
        if (!valid() || work !== current || !foreground) return;
        if (current.keep.mode === 'resume' || current.keep.selected) {
          const fresh =
            current.keep.handle &&
            (await (current.keep.mode === 'resume'
              ? refreshKeep(scope, current.keep.handle)
              : refreshKeep(scope, current.keep.handle, true)));
          if (!valid() || work !== current) return;
          if (
            !fresh ||
            (current.keep.selected &&
              (fresh.entry.assetId !== current.keep.selected.assetId ||
                fresh.entry.assetRevision !== current.keep.selected.assetRevision ||
                fresh.entry.savedEntryId !== current.keep.selected.savedEntryId)) ||
            (current.keep.mode === 'resume' &&
              (fresh.status !== 'available' || !current.keep.expected || !sameKeep(fresh, current.keep.expected)))
          ) {
            publish({ phase: 'keep_blocked' });
            return;
          }
          if (current.keep.mode === 'resume' && fresh.status === 'available') {
            current.entry.position = keepPositionFor(current.entry, fresh);
            if (!current.entry.position) {
              publish({ phase: 'keep_blocked' });
              return;
            }
          }
        }
        if (current.keep.mode === 'top') current.entry.position = topOf(current.entry);
        current.entry.restored = true;
        current.keep.handle?.release();
        current.keep.handle = undefined;
      }
      checkpoint.release();
      history.push(current.entry);
      if (current.region && regionOrigin) regionOrigin.entry = current.entry.exposureId;
      work = undefined;
      publish({ phase: 'active', outcome: undefined, covers: undefined });
    } catch (error) {
      if (current.region && valid() && work === current) {
        const problem = apiProblem(error);
        if (!problem || problem.status >= 500) current.uncertain = true;
        if (current.uncertain) {
          // A later refusal does not prove an earlier ambiguous send was never committed.
          history.park();
          publish({ phase: problem ? 'error' : 'offline', covers: undefined });
          return;
        }
      }
      if (current.keep && valid() && work === current) publish({ phase: 'keep_blocked', covers: undefined });
      else if (coverOf(current) && valid() && work === current && spentOffer(error)) {
        work = undefined;
        instead = afterRefusal(
          coverOf(current)!,
          current.fromCover === undefined ? 'more' : offeredBefore ? 'old' : 'new',
        );
      } else fail(error);
    } finally {
      busy = false;
      const next = instead;
      instead = undefined;
      next?.();
    }
  }
  /**
   * The activation of an offer, made once and reused unchanged on a retry. A cover's report rides on its own activation,
   * and only while recording is on: paused, nothing personal is sent.
   */
  async function activationBodyOf(current: Work, outcome: ReadyOutcome): Promise<ActivateExposureRequest> {
    const fields = await recordingCommandFields(scope);
    const report = current.coverReport && recordingOn(fields) ? current.coverReport : undefined;
    return freezeRecordingCommand({
      ...fields,
      ...(report ? { coverMs: report.coverMs } : {}),
      ...(report && report.passes.length > 0 ? { passes: [...report.passes] } : {}),
      commandId: current.activateId,
      target: {
        kind: 'offer',
        sessionId: outcome.sessionId,
        offerId: outcome.offer.offerId,
        expectedIntentRevision: outcome.intentRevision,
      },
    });
  }
  /**
   * A refusal that means the offer itself can no longer be opened (it outlived its fifteen minutes, or its Scroll went),
   * as opposed to the network, the account, or a session another tab moved on, which the stale screen handles.
   */
  function spentOffer(error: unknown) {
    return apiProblem(error)?.code === 'OFFER_UNAVAILABLE';
  }
  /**
   * What is done when the server refuses the offer of a cover, or of what came after the last one. Never "Your path changed": an old offer has
   * outlived its time, so its Scroll is asked for by name; a new one is gone, so others come. No Scroll was left and the Reel that came is
   * refused: the last cover is there again, and the person asks for more or not.
   */
  function afterRefusal(cover: CoverHand, offer: 'old' | 'new' | 'more'): () => void {
    if (offer === 'more') return () => toCover({ hand: cover, index: cover.index });
    return offer === 'old' ? () => openByName(cover) : () => moreAfter(cover);
  }
  /** Shows the Scroll offers of a system-chosen move as covers; the entry on screen is put down, not left. */
  function dealHand(outcome: ReadyOutcome, offers: readonly CoveredOffer[], { commandFields, deal }: Work) {
    work = undefined;
    history.park();
    const over = { origin: deal === 'over_nothing' ? undefined : history.current()?.exposureId };
    const hand = hands.deal({ outcome, offers, commandFields }, typeof deal === 'object' ? deal : over);
    publish({ phase: 'covers', outcome: undefined, covers: hand });
    clockCover();
  }
  /** Starts the clock of the cover on screen now. A cover counts only while Explore is in front. */
  function clockCover() {
    hands.startClock(foreground && state.phase === 'covers' ? state.covers : undefined);
  }
  /** Moves the hand on screen to another of its covers. */
  function showCover(index: number) {
    const hand = hands.last();
    if (!hand || state.covers !== hand || index < 0 || index >= hand.offers.length || work || busy) return false;
    // Moving down past a cover passes it; moving back up to an earlier one passes nothing.
    if (index > hand.index) hands.pass(hand, 'next_cover');
    publish({ covers: hands.turnTo(hand, index) });
    clockCover();
    return true;
  }
  /** Back from the covers: to the entry the hand was dealt over, at its place. With none, Back is not Explore's to take. */
  function leaveCovers() {
    const shown = state.covers;
    if (!shown?.origin) return false;
    if (history.current()?.exposureId !== shown.origin && !history.restore(shown.origin)) return false;
    hands.pass(shown, 'left');
    checkpoint.release();
    contextSerial += 1;
    publish({ phase: 'active', outcome: undefined, covers: undefined });
    return true;
  }
  /** The cover that Back from this entry leads to: the one it was opened from, or came after. */
  function coverBefore(
    entry: EncounterEntry | undefined,
  ): { readonly hand: CoverHand; readonly index: number } | undefined {
    if (!entry?.fromCover) return undefined;
    const hand = hands.find(entry.fromCover.handId);
    return hand && { hand, index: entry.fromCover.index };
  }
  /** On the page that says that nothing more is ready: the hand after which that was so. */
  const stoppedAfter = () =>
    state.phase === 'exhausted' || state.phase === 'pending' ? state.stoppedAfter : undefined;
  /** The cover that Back leads to from what is on screen. */
  function coverToReturnTo(): ReturnType<typeof coverBefore> {
    const hand = stoppedAfter();
    return hand ? { hand, index: hand.index } : coverBefore(history.current());
  }
  /** The cover after the one this Scroll was opened from: it can be shown without asking the server. */
  function coverAfter(entry: EncounterEntry): ReturnType<typeof coverBefore> {
    const before = coverBefore(entry);
    if (before === undefined || hands.isOld(before.hand)) return undefined;
    const index = before.index + 1;
    return index < before.hand.offers.length ? { hand: before.hand, index } : undefined;
  }
  /** To a cover from what came after it, with the rest of its hand. */
  function toCover({ hand, index }: NonNullable<ReturnType<typeof coverBefore>>) {
    // Step back over the Scroll to the entry the hand was dealt over, so leaving the covers later lands there.
    if (hand.origin !== undefined && history.list().at(-2)?.exposureId === hand.origin) history.back();
    else history.park();
    checkpoint.release();
    contextSerial += 1;
    actions.giveUp();
    // After many Scrolls the entry they were dealt over is forgotten: then nothing lies behind these covers.
    const known = history.list().some(({ exposureId }) => exposureId === hand.origin);
    publish({
      phase: 'covers',
      outcome: undefined,
      covers: hands.turnTo(known ? hand : hands.withNothingBehind(hand), index),
    });
    clockCover();
    return true;
  }
  /** A Scroll with nothing before it. It has the whole phone, so Back must lead to a page with the tab bar. */
  const onFirstScroll = () =>
    history.current()?.kind === 'scroll' && SCROLL_ON_SCREEN.has(state.phase) && state.covers === undefined;
  /**
   * Back from a first Scroll that did not come from a cover (from Keep, a link): the last covers dealt, or fresh ones. Nothing lies behind
   * them: Back must not lead into the Scroll that was just left.
   */
  function toTopicPage() {
    if (!onFirstScroll()) return false;
    actions.giveUp();
    const hand = hands.last();
    if (hand === undefined || hands.isOld(hand)) return deal('over_nothing');
    history.park();
    checkpoint.release();
    contextSerial += 1;
    publish({ phase: 'covers', outcome: undefined, covers: hands.withNothingBehind(hand) });
    clockCover();
    return true;
  }
  /**
   * More covers after these, without opening any of them (#748): the request names the session's last decision, so the server
   * deals Scrolls this session has not dealt, and carries the covers passed since the last report.
   */
  function moreAfter(hand: CoverHand) {
    const goesOn = latestDecision !== undefined && latestDecision.intentRevision === latestSession?.intentRevision;
    const after = goesOn ? { decisionId: latestDecision!.decisionId, format: 'scroll' as const } : undefined;
    return deal({ hand }, after && { after, passes: hands.takePasses() });
  }
  /** More covers after the ones on screen. `way` is how the one that is up was left. */
  function moreCovers(shown: CoverHand, way: CoverPass['way']) {
    if (!free()) return false;
    hands.pass(shown, way);
    return moreAfter(shown);
  }
  /** Opens the Scroll of a cover without its offer. */
  function openByName(hand: CoverHand) {
    const { assetId, assetRevision } = hand.offers[hand.index]!;
    begin(openCommand({ kind: 'return', assetId, assetRevision }), { fromCover: hand });
  }
  const begin = (
    command: Work['command'],
    how: Pick<
      Work,
      'keep' | 'region' | 'choose' | 'deal' | 'fromCover' | 'outcome' | 'commandFields' | 'coverReport'
    > = {},
  ) => {
    if (!valid() || work || busy || actions.running()) return;
    // A move the person names (Keep, a region, a requested Scroll) leaves the cover on screen behind, a pass, and takes the
    // covers down: its own screens show from here.
    if (state.covers && !how.deal && !how.fromCover) {
      hands.pass(state.covers, 'left');
      publish({ covers: undefined });
    }
    work = { ...how, command, activateId: newId() };
    void run();
  };
  type OpenTarget = { kind: 'discover' } | { kind: 'return'; assetId: string; assetRevision: number };
  interface MoreAfter {
    readonly after: { readonly decisionId: string; readonly format: 'reel' | 'scroll' };
    readonly passes: readonly CoverPass[];
  }
  /** One request to the server for something to show, sent again unchanged on a retry. */
  const openCommand = (asked: OpenTarget, more?: MoreAfter): Work['command'] => {
    const target = freezeRecordingCommand(asked);
    const commandId = newId();
    const session = latestSession
      ? { sessionId: latestSession.sessionId, expectedIntentRevision: latestSession.intentRevision }
      : undefined;
    return async (fields) => {
      const common = freezeRecordingCommand({
        ...fields,
        commandId,
        ...(session ? { session } : {}),
        capabilities: ENCOUNTER_CAPABILITIES,
        ...(more && session ? { after: more.after } : {}),
        // Passes are personal: sent only with a command made while recording is on.
        ...(more && more.passes.length > 0 && recordingOn(fields) ? { passes: [...more.passes] } : {}),
      });
      const result =
        target.kind === 'discover'
          ? await scope.api.experience.openExposure({ ...common, target })
          : await scope.api.experience.openExposure({ ...common, target });
      if (!result.status) throw new Error('expected_navigation_outcome');
      return result;
    };
  };
  /** Nothing is on its way, so a new move can start. */
  const free = () => valid() && !work && !busy && !actions.running() && !actions.waiting();
  const deal = (onto: NonNullable<Work['deal']>, more?: MoreAfter) => {
    if (!free()) return false;
    regionOrigin = undefined;
    begin(openCommand({ kind: 'discover' }, more), { deal: onto });
    return true;
  };
  const open = (target: OpenTarget, how: Pick<Work, 'keep' | 'choose'> = {}) => {
    if (!valid() || work || busy || actions.running()) return false;
    // Nobody can ask for a failed command again on a page that is gone.
    if (state.phase === 'revoked') actions.end();
    if (target.kind === 'discover' && !how.choose && !how.keep) {
      const hand = stoppedAfter();
      return hand ? moreAfter(hand) : deal('over_entry');
    }
    if (!free()) return false;
    regionOrigin = undefined;
    begin(openCommand(target), how);
    return true;
  };
  /**
   * The part of the app that the entry on screen belongs to was taken away: on to something else, as soon as nothing is under way. A
   * command that failed is given up, since nobody can ask for it again on a page that is gone. False while it has to wait.
   */
  const leaveTakenAway = () => {
    if (!valid() || work || busy || actions.running()) return false;
    actions.end();
    if (state.overlay) setOverlay(false);
    return open({ kind: 'discover' });
  };
  const requestSource = () => {
    const entry = history.current();
    if (!valid() || !entry || state.phase !== 'active') return undefined;
    const context = entry.context;
    if (
      context.exposureId !== entry.exposureId ||
      context.assetId !== entry.offer.assetId ||
      context.assetRevision !== entry.offer.assetRevision
    )
      return undefined;
    if (
      context.session &&
      (context.session.sessionId !== entry.sessionId || latestSession?.sessionId !== entry.sessionId)
    )
      return undefined;
    return {
      exposureId: entry.exposureId,
      assetId: entry.offer.assetId,
      assetRevision: entry.offer.assetRevision,
      ...(context.session
        ? { session: { sessionId: entry.sessionId, expectedIntentRevision: latestSession!.intentRevision } }
        : {}),
    };
  };
  const requests = createRequestSession(scope, newId, requestSource, (target) => {
    if (!foreground || state.overlayOwner !== 'request') return false;
    if (!open(target)) return false;
    setOverlay(false);
    const status = requests.getState().status;
    if (status?.status === 'ready' && status.content.assetId === target.assetId) {
      // Opened: the "ready" notice has done its job; the encounter itself says it is the one asked for.
      requests.dismissNotice();
      publish({ askedFor: { assetId: target.assetId, kind: status.content.metadata.kind } });
    }
    return true;
  });
  const setOverlay = (
    overlay: boolean,
    overlayOwner: 'path' | 'request' | 'share' | 'feedback' = 'path',
    feedbackStart?: 'menu' | 'content_error' | 'abuse',
  ) => {
    if (overlay) history.park();
    else {
      const entry = history.current();
      if (entry) {
        entry.restored = true;
        // A sheet is not a departure: a Reel that was playing under it plays on when it closes.
        entry.resumePlaying = entry.position?.kind === 'reel' && entry.position.playing;
      }
    }
    requests.visible(overlay && overlayOwner === 'request' && foreground);
    publish({
      overlay,
      overlayOwner: overlay ? overlayOwner : undefined,
      feedbackStart: overlay && overlayOwner === 'feedback' ? feedbackStart : undefined,
      surfaceRevision: state.surfaceRevision + (overlay ? 0 : 1),
    });
  };
  const restore = (exposureId: string) => {
    if (work || busy || !history.restore(exposureId)) return;
    checkpoint.release();
    contextSerial += 1;
    requests.visible(false);
    publish({ phase: 'active', outcome: undefined, overlay: false, overlayOwner: undefined, covers: undefined });
  };
  /**
   * "Not interested" on the encounter in front: saved first, then on to the next subject. A failed save
   * moves nothing, and asking again repeats it with the same command ID. True once the move is under way.
   */
  async function notInterested() {
    const entry = history.current();
    if (!entry || !valid() || state.phase !== 'active' || busy || work || actions.running()) return false;
    const failed = feedback.getState().notInterested;
    const again = failed.status === 'failed' && failed.step === 'mark' && failed.assetId === entry.offer.assetId;
    const saved = again
      ? (await feedback.retryNotInterested()).done
      : await feedback.markNotInterested(entry.offer.assetId, entry.exposureId);
    if (!saved || !valid() || history.current() !== entry) return saved;
    // The sheet the row was in closes only once the save is kept; a failed save leaves it open to retry.
    if (state.overlay) setOverlay(false);
    navigate({ mode: 'vertical', direction: 'next' });
    return true;
  }
  /** Takes "Not interested" back and, if the person was moved on, returns them to where they were. */
  async function undoNotInterested() {
    const taken = await feedback.undoNotInterested();
    if (taken.done && taken.resume !== undefined && valid()) restore(taken.resume);
    return taken.done;
  }
  /** Repeats the save or the Undo that failed, with the same command ID. */
  async function retryNotInterested() {
    const failed = feedback.getState().notInterested;
    if (failed.status !== 'failed') return false;
    if (failed.step === 'mark') return notInterested();
    const step = await feedback.retryNotInterested();
    if (step.done && step.resume !== undefined && valid()) restore(step.resume);
    return step.done;
  }
  const navigate = (intent: Intent) => {
    const entry = history.current();
    if (
      !entry ||
      !latestSession ||
      !valid() ||
      work ||
      busy ||
      actions.waiting() ||
      state.phase === 'stale' ||
      state.phase === 'revoked'
    )
      return;
    const input = freezeRecordingCommand({
      commandId: newId(),
      sessionId: entry.sessionId,
      expectedIntentRevision: latestSession.intentRevision,
      from: { offerId: entry.offer.offerId, exposureId: entry.exposureId },
      intent: inFormat(intent, entry.offer.metadata.kind),
    });
    begin(
      (fields) => scope.api.experience.navigate({ ...input, ...fields }),
      intent.mode === 'vertical' ? { deal: 'over_entry' } : {},
    );
  };
  /** Leaves the E08 picker without choosing: back to the ending it came from. */
  function leaveChoices() {
    const back = work?.choose?.back;
    if (!back || busy) return false;
    work = undefined;
    publish({ ...back, choices: undefined });
    return true;
  }
  const end = () => {
    if (!live) return;
    live = false;
    removalOff();
    checkpoint.end();
    work?.keep?.handle?.release();
    work?.entry?.recorder.end();
    work = undefined;
    hands.end();
    regionOrigin = undefined;
    actions.end();
    history.end();
    latestSession = undefined;
    latestDecision = undefined;
    state = { phase: 'revoked', trail: [], overlay: false, surfaceRevision: 0 };
    listeners.forEach((listener) => listener());
    listeners.clear();
  };
  scope.onEnd?.(end);
  return {
    getState: () => state,
    subscribe(this: void, listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    open,
    leaveTakenAway,
    /** `alternate` opens the card's other format of the same explanation, exactly, when the card names one (#709). */
    openRegion(
      displayed: AvailableRegionPreview,
      label: string,
      returnToMap: () => void,
      choice: 'encounter' | 'alternate' = 'encounter',
    ) {
      if (!valid() || work || busy || actions.running() || actions.waiting()) return false;
      const command = regionOpening(scope, newId, displayed, choice, latestSession);
      if (!command) return false;
      regionOrigin = { returnToMap, label, returned: false };
      begin(command, { region: true });
      publish();
      return true;
    },
    openKept(
      target: { assetId: string; assetRevision: number },
      mode: 'resume' | 'top',
      expected?: AvailableKeep,
      selected?: KeepEntryRef,
    ) {
      if (!valid() || work || busy || actions.running() || actions.waiting()) return false;
      if (
        mode === 'resume' &&
        (!expected ||
          expected.entry.assetId !== target.assetId ||
          expected.place.status !== 'set' ||
          !opensAt(expected, target.assetRevision))
      )
        return false;
      const ref = { assetId: target.assetId, assetRevision: target.assetRevision };
      const membership = selected ?? expected?.entry;
      if (membership && membership.assetId !== target.assetId) return false;
      const handle =
        mode === 'resume' || membership
          ? keepBridgeFor(scope).retain({
              assetId: membership?.assetId ?? ref.assetId,
              assetRevision: membership?.assetRevision ?? ref.assetRevision,
            })
          : undefined;
      if ((mode === 'resume' || membership) && !handle) return false;
      const accepted = open({ kind: 'return', ...ref }, { keep: { mode, expected, selected: membership, handle } });
      if (!accepted) handle?.release();
      return accepted;
    },
    startKeepFromTop() {
      if (!valid() || !work?.keep || busy || state.phase !== 'keep_blocked') return;
      work.keep.mode = 'top';
      // Starting at the top changes position choice, never the displayed membership binding.
      if (!work.keep.selected) {
        work.keep.handle?.release();
        work.keep.handle = undefined;
      }
      void run();
    },
    leaveKeep() {
      if (busy || !work?.keep) return false;
      work.keep.handle?.release();
      work.entry?.recorder.end();
      work = undefined;
      publish({ phase: history.current() ? 'active' : 'idle' });
      return true;
    },
    keepThisPlace: () => checkpoint.keepThisPlace(),
    retryKeep: () => checkpoint.handleFor()?.retry() ?? false,
    refreshKeep: () => checkpoint.handleFor()?.refresh(),
    resolveKeepConflict: (choice: 'server' | 'candidate') => checkpoint.handleFor()?.resolveConflict(choice) ?? false,
    navigate,
    /**
     * E08 "Something different": asks for a fresh subject and, when the feed offers more than one,
     * stops at the offers so the person picks. With a single offer it opens it as before. After covers, covers come: they are the choice.
     */
    chooseDirection() {
      const hand = stoppedAfter();
      if (hand) return moreAfter(hand);
      return open({ kind: 'discover' }, { choose: { back: { phase: state.phase, outcome: state.outcome } } });
    },
    /** Opens the picked offer; the others stay unactivated and unrecorded. */
    pickDirection(offerId: string) {
      const outcome = work?.outcome;
      if (!work?.choose || outcome?.status !== 'ready' || busy) return;
      const picked = [outcome.offer, ...outcome.bufferedOffers].find((offer) => offer.offerId === offerId);
      if (!picked) return;
      const others = [outcome.offer, ...outcome.bufferedOffers].filter((offer) => offer.offerId !== offerId);
      work.choose.picked = true;
      work.outcome = { ...outcome, offer: picked, bufferedOffers: others };
      void run();
    },
    leaveChoices,
    /**
     * Opens the cover on screen. Its offer can be opened until something newer was dealt or its life is over; after that its Scroll is
     * asked for by name, so a tap is never answered with "Your path changed" or with another cover.
     */
    openCover() {
      const shown = state.covers;
      if (!shown || shown !== hands.last() || !free()) return false;
      const picked = shown.offers[shown.index]!;
      hands.openShown(shown);
      if (!hands.canOpen(shown, latestSession)) {
        openByName(shown);
        return true;
      }
      const { outcome, commandFields } = dealOf(shown);
      const others = [outcome.offer, ...outcome.bufferedOffers].filter((offer) => offer.offerId !== picked.offerId);
      // The contract's bound; the server clamps it again to the time since the offer was made, on its own clock.
      const coverMs = Math.min(900_000, Math.round(hands.timeOnScreen(picked.offerId)));
      begin(() => Promise.resolve(outcome), {
        outcome: { ...outcome, offer: picked, bufferedOffers: others },
        ...(commandFields ? { commandFields } : {}),
        fromCover: shown,
        coverReport: { coverMs, passes: hands.takePasses() },
      });
      return true;
    },
    /** The next cover of the hand; after the last, more of them are asked for. */
    nextCover() {
      const shown = state.covers;
      if (!shown || shown !== hands.last()) return false;
      return shown.index < shown.offers.length - 1 ? showCover(shown.index + 1) : moreCovers(shown, 'more_covers');
    },
    /** The one before: a cover, or, before the first of them, the Reel or Scroll that they were dealt over. */
    previousCover() {
      const shown = state.covers;
      if (shown === undefined || shown !== hands.last() || work || busy) return false;
      return shown.index > 0 ? showCover(shown.index - 1) : leaveCovers();
    },
    coverBefore,
    coverAfter,
    /**
     * From the end of a Scroll to that cover. Back goes where it would have gone from the cover before. The hand may have grown too old
     * while the person read: then a next one is asked for. A second press finds the first one under way.
     */
    goToCoverAfter(entry: EncounterEntry) {
      if (!valid() || history.current() !== entry || state.phase !== 'active' || work || busy) return;
      const after = coverAfter(entry);
      if (after) toCover(after);
      else navigate({ mode: 'vertical', direction: 'next' });
    },
    requests,
    openRequest(mode: RequestMode = 'topic', anchor?: AskAnchor) {
      if (!valid() || state.phase !== 'active' || busy || work || actions.running()) return;
      if (requests.show(mode, anchor)) setOverlay(true, 'request');
    },
    /** The share sheet: an overlay like the menu, so playback pauses under it and Back closes it. */
    openShare() {
      if (!valid() || state.phase !== 'active' || busy || work || actions.running()) return;
      setOverlay(true, 'share');
    },
    /**
     * P03: the feedback sheet over the encounter, on its menu or straight on a form. An overlay like the
     * others, so playback pauses under it and the position it captures is the moment a report points to.
     */
    openFeedback(start: 'menu' | 'content_error' | 'abuse' = 'menu') {
      if (!valid() || state.phase !== 'active' || busy || work || actions.running()) return;
      setOverlay(true, 'feedback', start);
    },
    feedback,
    notInterested,
    undoNotInterested,
    retryNotInterested,
    /** Opens the finished requested content from the ready notice, without a second tap on the sheet. */
    async openReadyRequest() {
      if (!valid() || state.phase !== 'active' || busy || work || actions.running()) return false;
      if (!requests.show(requests.getState().mode)) return false;
      setOverlay(true, 'request');
      return requests.openReady();
    },
    retry() {
      if (state.phase === 'stale') return;
      if (work) {
        void run();
        return;
      }
      const entry = history.current();
      if (!entry || !valid()) return;
      void context(entry)
        .then(() => {
          if (valid() && history.current() === entry)
            publish({ phase: 'active', surfaceRevision: state.surfaceRevision + 1 });
        })
        .catch(fail);
    },
    acknowledgeStale() {
      if (valid() && state.phase === 'stale' && state.contextReady)
        publish({ phase: history.current() ? 'active' : 'idle', surfaceRevision: state.surfaceRevision + 1 });
    },
    refreshContext,
    acceptContext(exposureId: string, response: ExposureContextResponse) {
      const entry = history.current();
      if (!valid() || !entry || entry.exposureId !== exposureId) return;
      if (
        response.exposureId !== exposureId ||
        response.assetId !== entry.offer.assetId ||
        response.assetRevision !== entry.offer.assetRevision ||
        response.session?.sessionId !== entry.sessionId
      ) {
        fail(new Error('context_lineage'));
        return;
      }
      latest(response.session);
      if (entry.context === response) return;
      entry.context = response;
      publish();
    },
    contextFailure(exposureId: string, error: unknown) {
      if (valid() && history.current()?.exposureId === exposureId) fail(error);
    },
    setForeground(value: boolean) {
      const returning = value && !foreground;
      foreground = value;
      if (value && regionOrigin) regionOrigin.returned = false;
      requests.visible(value && state.overlayOwner === 'request' && state.overlay);
      if (returning) {
        const entry = history.current();
        if (entry?.started) history.returnPaused(entry);
        publish({ surfaceRevision: state.surfaceRevision + 1 });
      }
      if (!value) {
        history.park();
        checkpoint.release();
        hands.stopClock();
      } else if (returning && state.covers && !hands.isOld(state.covers)) clockCover();
      // Re-entering the route resumes a prepared offer, never an uncertain command automatically.
      if (value && work && !busy && state.phase === 'ready_offer') void run();
      // A person who comes back to old covers finds new ones after them.
      if (returning && state.covers && !work && !busy && hands.isOld(state.covers)) moreCovers(state.covers, 'left');
    },
    bindSurface(entry: EncounterEntry, surface: NonNullable<EncounterEntry['surface']>) {
      if (valid() && !entry.disposed && foreground && history.current() === entry) {
        entry.surface = surface;
        if (entry.context.actions.saved) checkpoint.ensure(entry);
      }
    },
    mediaGrant(entry: EncounterEntry) {
      return {
        active: () => valid() && !entry.disposed,
        get: () => (valid() && !entry.disposed && entry.kind === 'reel' ? entry.mediaGrant : undefined),
        set: (grant: { path: string; expiresAt: string }) => {
          if (valid() && !entry.disposed && entry.kind === 'reel') entry.mediaGrant = grant;
        },
      };
    },
    mount(entry: EncounterEntry) {
      if (!valid() || entry.disposed || !foreground || history.current() !== entry || state.overlay) return;
      if (entry.kind === 'scroll') entry.recorder.start();
      if (entry.suspended) entry.recorder.resume();
      entry.suspended = false;
      entry.started = true;
    },
    park(entry?: EncounterEntry) {
      if (!entry || history.current() === entry) {
        history.park();
        checkpoint.release();
      }
    },
    done() {
      requests.visible(false);
      history.park();
      publish({
        phase: 'exhausted',
        outcome: undefined,
        overlay: false,
        overlayOwner: undefined,
        covers: undefined,
        stoppedAfter: undefined,
      });
    },
    back() {
      if (!valid()) return false;
      if (state.choices) return leaveChoices();
      if (state.overlay) {
        const entry = history.current();
        if (entry) entry.restored = true;
        setOverlay(false);
        return true;
      }
      if (
        regionOrigin &&
        !regionOrigin.returned &&
        (work?.region ||
          !regionOrigin.entry ||
          history.current()?.exposureId === regionOrigin.entry ||
          !history.canBack())
      ) {
        const origin = regionOrigin;
        origin.returned = true;
        foreground = false;
        requests.visible(false);
        history.park();
        checkpoint.release();
        publish({ overlay: false, overlayOwner: undefined });
        // The encounter's own history marker is popped by an asynchronous Back; the map is opened after it lands.
        afterPendingBack(origin.returnToMap);
        return true;
      }
      if (work || busy) return false;
      if (state.covers) return leaveCovers();
      const cover = coverToReturnTo();
      if (cover) return toCover(cover);
      if (!history.back()) return toTopicPage();
      checkpoint.release();
      contextSerial += 1;
      // No read, command, activation, or new recorder on Back. Latest server intent remains independent.
      publish({ phase: 'active', outcome: undefined });
      return true;
    },
    restore,
    setOverlay,
    resumeCurrent() {
      if (!work && valid())
        publish({ phase: 'active', outcome: undefined, surfaceRevision: state.surfaceRevision + 1 });
    },
    act(kind: ApplyActionRequest['kind']) {
      const entry = history.current();
      if (!entry || actions.running() || work || !valid()) return;
      if (kind === 'unsave') {
        if (actions.waiting()) return;
        const displayed = state.keepPlace?.snapshot;
        const savedEntryId =
          displayed &&
          displayed.status !== 'not_saved' &&
          displayed.entry.assetId === entry.offer.assetId &&
          displayed.entry.assetRevision === entry.offer.assetRevision
            ? displayed.entry.savedEntryId
            : undefined;
        void removal.prepare({
          savedEntryId,
          assetId: entry.offer.assetId,
          assetRevision: entry.offer.assetRevision,
          metadata: entry.offer.metadata,
        });
        return;
      }
      if (kind === 'save') history.capture();
      actions.send(entry, kind);
    },
    undoRemoval: removal.undo,
    retryRemoval: removal.retry,
    retryAction() {
      actions.retry();
    },
    /**
     * U04: where this entry was opened from when it is the encounter a region card opened, for the chip
     * that returns there. Gone once the person has returned or moved on to another entry.
     */
    regionOriginOf(entry: EncounterEntry): string | undefined {
      return regionOrigin && !regionOrigin.returned && regionOrigin.entry === entry.exposureId
        ? regionOrigin.label
        : undefined;
    },
    canBack: () => {
      if (!valid()) return false;
      if (state.choices !== undefined) return true;
      // On covers, Back is Explore's only when there is an entry the hand was dealt over to return to.
      if (state.covers !== undefined) return state.covers.origin !== undefined;
      if (coverToReturnTo()) return true;
      return (regionOrigin ? !regionOrigin.returned : history.canBack()) || onFirstScroll();
    },
    end,
  };
}
export type EncounterSession = ReturnType<typeof createEncounterSession>;
