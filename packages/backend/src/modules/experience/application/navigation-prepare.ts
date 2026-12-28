import {
  ClientCapabilities,
  type NavigateExperienceRequest,
  type NavigationOutcome,
  type OpenPartRequest,
} from '@knowscroll/contracts';
import {
  assembleSnapshot,
  bufferIsServable,
  evidenceQueryFor,
  readInterestLeads,
  readInterestRollups,
  readRelatedAssetIds,
  readUnseenFirst,
  readVerticalCandidates,
  renderableFormats,
  validAssessments,
  wantsLanes,
  wantsUnseenFirst,
  type ComposerSnapshot,
  type PreparedBuffer,
  type SemanticAssessments,
} from '../../composer/public.js';
import type {
  CatalogueSnapshot,
  ContinuityLink,
  DiscoveryLanes,
  EncounterRef,
  EncounterSnapshot,
  RegionEncounterCandidate,
  UnseenFirst,
} from '../../content/public.js';
import type { GeographyRegionConstraint } from '../../geography/public.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import { originalRecordingGeneration, type CommandKey } from './ports.js';
import type {
  ComposerSession,
  NavigationCommand,
  NavigationPorts,
  NavigationResult,
  StoredOffer,
} from './navigation-ports.js';
import { receipt } from './navigation-receipt.js';
import {
  commandRegion,
  isDiscover,
  isPartOpen,
  isRegionOpen,
  json,
  readWithheld,
  ref,
  refuse,
  same,
} from './navigation-support.js';

type SeriesPosition = NonNullable<EncounterSnapshot['series']>;
type Intent = NavigateExperienceRequest['intent'];
type ExhaustedReason = Extract<NavigationOutcome, { status: 'exhausted' }>['reason'];
type CommandRegion = Extract<Awaited<ReturnType<typeof commandRegion>>, { kind: 'region' | 'none' }>;

/** How the offers will be chosen: ranked now from `snapshot`, or already ranked by the worker. */
export type Ranking =
  | { readonly kind: 'rank'; readonly snapshot: ComposerSnapshot }
  | { readonly kind: 'buffered'; readonly buffer: PreparedBuffer };

/** Everything the committing transaction needs from the preparing one. */
export interface Prepared {
  readonly kind: 'prepared';
  readonly recordingGeneration?: number;
  readonly session: ComposerSession;
  readonly creates: boolean;
  readonly source?: { readonly offerId: string; readonly exposureId: string };
  readonly mode: StoredOffer['mode'];
  readonly links: readonly ContinuityLink[];
  readonly ranking: Ranking;
  readonly reason: ExhaustedReason;
  readonly decisionId: string;
  readonly now: Date;
  /** The Part of a series that was opened from the cover of another (`cover.parts`). */
  readonly part?: SeriesPosition;
  readonly region?: {
    readonly constraint: GeographyRegionConstraint;
    readonly candidates: readonly RegionEncounterCandidate[];
    readonly hasMore: boolean;
  };
}

/** Whether the person named the target of this move. A ranked buffer is a subject move and never does. */
export const namesTarget = (prepared: Prepared): boolean =>
  prepared.ranking.kind === 'rank' && prepared.ranking.snapshot.intent.exactTarget !== undefined;

/** The session, capabilities and (for a move) source content a command starts from. */
interface Start {
  readonly kind: 'started';
  readonly session: ComposerSession;
  readonly creates: boolean;
  readonly existing?: ComposerSession;
  readonly capabilities: unknown;
  readonly formats: readonly ('reel' | 'scroll')[];
  readonly mode: StoredOffer['mode'];
  readonly now: Date;
  readonly source?: { readonly offerId: string; readonly exposureId: string };
  readonly sourceContent?: EncounterSnapshot;
  /** A Part opened from the cover of another, which is `sourceContent`: it was seen, never opened, so there is no `source`. */
  readonly part?: EncounterSnapshot;
  /**
   * "More covers" (#745): a new hand after the session's latest one, in this format, leaving out what this session dealt
   * and nobody opened, so the next hand is not the last one again. Lasts for this one request.
   */
  readonly moreCovers?: { readonly format: 'reel' | 'scroll'; readonly dealt: readonly string[] };
}

/** What a mode's retrieval found, before ranking. */
interface Retrieved {
  readonly kind: 'retrieved';
  readonly candidates: readonly EncounterSnapshot[];
  readonly links: readonly ContinuityLink[];
  readonly exact?: EncounterRef;
  readonly reason: ExhaustedReason;
  readonly regionCandidates: readonly RegionEncounterCandidate[];
  readonly regionHasMore: boolean;
}

/**
 * Transaction 1 of a navigation (blueprint §7): read an authorised snapshot, or return a prior
 * receipt. It makes no lasting intent change. When a valid worker-prepared buffer exists for this
 * exact move it is used instead of retrieving and ranking again.
 */
export async function prepare(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  command: NavigationCommand,
  key: CommandKey,
): Promise<Prepared | NavigationResult> {
  const region = await commandRegion(p, scope, command);
  if (region.kind !== 'region' && region.kind !== 'none') return region;
  const replay = await receipt(p, scope, key, isRegionOpen(command) ? command.capabilities : undefined);
  if (replay) return replay;
  const recording = await p.recording?.fence(scope, originalRecordingGeneration(command));
  if (recording?.kind === 'unavailable') return refuse('SERVICE_UNAVAILABLE');

  const started = await startOf(p, scope, command);
  if (started.kind !== 'started') return started;
  const common = {
    kind: 'prepared' as const,
    ...(recording?.kind === 'recording' ? { recordingGeneration: recording.scope.generation } : {}),
    session: started.session,
    creates: started.creates,
    ...(started.source ? { source: started.source } : {}),
    mode: started.mode,
    ...(started.part?.series ? { part: started.part.series } : {}),
    now: started.now,
  };

  const stored = await storedBuffer(p, scope, command, started, region);
  if (stored.buffer)
    return {
      ...common,
      links: [],
      ranking: { kind: 'buffered', buffer: stored.buffer },
      reason: 'no_eligible_content',
      decisionId: stored.buffer.decisionId,
    };

  const rules = subjectMoveRules(command, started, region);
  // One release of the topic catalogue for the whole move: retrieval's lanes, the roll-ups and the systems frozen into the decision agree.
  const catalogue = await p.catalogue.current();
  const found = await retrieve(p, scope, command, started, region, rules, catalogue);
  if (found.kind !== 'retrieved') return found;
  const related = await relatedAssetIdsOf(p, scope, started, found, rules);
  const { snapshot, truncated } = await rankingInput(
    p,
    scope,
    command,
    started,
    found,
    stored.assessments,
    { ...rules, ...related },
    catalogue,
  );
  return {
    ...common,
    links: found.links,
    ranking: { kind: 'rank', snapshot },
    reason: found.reason,
    decisionId: p.newId(),
    ...(region.kind === 'region'
      ? {
          region: {
            constraint: region.value,
            candidates: found.regionCandidates,
            hasMore: found.regionHasMore || truncated,
          },
        }
      : {}),
  };
}

/** Validates the session and capabilities and reads the source content a move starts from. */
async function startOf(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  command: NavigationCommand,
): Promise<Start | NavigationResult> {
  const isNavigation = 'intent' in command;
  const sessionRef = isNavigation
    ? { sessionId: command.sessionId, expectedIntentRevision: command.expectedIntentRevision }
    : command.session;
  const existing = sessionRef ? await p.readSession(scope, sessionRef.sessionId) : undefined;
  if (sessionRef && !existing) return refuse('NOT_FOUND');
  if (existing && existing.intentRevision !== sessionRef!.expectedIntentRevision)
    return refuse('INTENT_REVISION_STALE');
  const capabilities = isNavigation ? existing!.capabilities : command.capabilities;
  const parsed = ClientCapabilities.safeParse(capabilities);
  if (!parsed.success) return refuse('UNPROCESSABLE_REQUEST');
  const session: ComposerSession = {
    id: existing?.id ?? p.newId(),
    privacyEpoch: scope.authority.privacyEpoch,
    intentRevision: existing ? existing.intentRevision + 1 : 0,
    capabilities: json(capabilities),
  };
  const start: Start = {
    kind: 'started',
    session,
    creates: !existing,
    ...(existing ? { existing } : {}),
    capabilities,
    formats: renderableFormats(parsed.data.documentSchemas),
    mode: isNavigation
      ? command.intent.mode
      : command.target.kind === 'return'
        ? ('return' as const)
        : command.target.kind === 'part'
          ? ('series' as const)
          : ('vertical' as const),
    now: p.now(),
  };
  if (isPartOpen(command)) return partOf(p, scope, command, start);
  if (!isNavigation) return isDiscover(command) && command.after ? moreCoversOf(p, scope, command.after, start) : start;
  const member = await p.readMember(scope, command.sessionId, command.from.offerId, command.from.exposureId);
  if (!member) return refuse('OFFER_UNAVAILABLE');
  const sourceContent = await p.readExactEncounter(scope, { ...ref(member.offer.descriptor), capabilities });
  if (!sourceContent) return refuse('OFFER_UNAVAILABLE');
  return { ...start, source: { ...command.from }, sourceContent };
}

/**
 * A Part asked for from the cover of another (D-528): the offer must be a cover of the session's latest hand that nobody opened, and both must
 * be Parts of one series as it is served now. What the page sends is a claim; the series is read here.
 */
async function partOf(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  command: OpenPartRequest,
  start: Start,
): Promise<Start | NavigationResult> {
  const { offerId, ...target } = command.target;
  const offer = await p.readOffer(scope, offerId);
  if (offer?.sessionId !== start.session.id || Date.parse(offer.expiresAt) <= start.now.getTime())
    return refuse('OFFER_UNAVAILABLE');
  if (offer.intentRevision !== start.existing?.intentRevision) return refuse('INTENT_REVISION_STALE');
  if (await p.readMember(scope, offer.sessionId, offerId)) return refuse('OFFER_UNAVAILABLE');
  const [shown, asked] = [
    await p.readExactEncounter(scope, { ...ref(offer.descriptor), capabilities: start.capabilities }),
    await p.readExactEncounter(scope, { ...ref(target), capabilities: start.capabilities }),
  ];
  const oneSeries =
    shown?.series !== undefined &&
    asked?.series !== undefined &&
    shown.kind === asked.kind &&
    shown.series.seriesId === asked.series.seriesId &&
    shown.series.seriesRevision === asked.series.seriesRevision &&
    shown.series.part !== asked.series.part;
  return oneSeries ? { ...start, sourceContent: shown, part: asked } : refuse('OFFER_UNAVAILABLE');
}

/**
 * A "more covers" request names the decision of the hand it follows: it must be the session's latest, or the person is
 * asking to move on from a hand another tab or device has already moved past.
 */
async function moreCoversOf(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  after: { readonly decisionId: string; readonly format: 'reel' | 'scroll' },
  start: Start,
): Promise<Start | NavigationResult> {
  const existing = start.existing;
  if (!existing) return refuse('NOT_FOUND');
  const covers = await p.readSessionCovers(scope, existing.id);
  if (covers.latest?.decisionId !== after.decisionId || covers.latest.intentRevision !== existing.intentRevision)
    return refuse('INTENT_REVISION_STALE');
  return { ...start, moreCovers: { format: after.format, dealt: covers.dealtNotOpened } };
}

/**
 * What the worker prepared for this exact vertical move: the buffer itself while it is within its
 * life and ranked for the format the move asks for, otherwise only its Jev assessments while those
 * are. Anything else is ranked from scratch.
 */
async function storedBuffer(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  command: NavigationCommand,
  start: Start,
  region: CommandRegion,
): Promise<{ buffer?: PreparedBuffer; assessments?: SemanticAssessments }> {
  if (!p.buffers || !start.existing || !('intent' in command) || command.intent.mode !== 'vertical') return {};
  if (region.kind === 'region') return {};
  // A cache nobody can use again is deleted by the navigation that finds it, so it does not linger.
  await p.buffers.purgeExpired(scope, start.now);
  const buffer = await p.buffers.read(scope, {
    sessionId: command.sessionId,
    intentRevision: start.existing.intentRevision,
    source: command.from,
  });
  if (!buffer) return {};
  // The worker ranked this buffer for the source's own format. A move that asks for another format,
  // or states none, is ranked afresh; the buffer stays until its life ends.
  if (bufferIsServable(buffer, start.now) && command.intent.format === start.sourceContent?.kind) return { buffer };
  const assessments = validAssessments(buffer.assessments, start.now);
  return assessments ? { assessments } : {};
}

/** The rules of a subject move (D-131, D-132, D-136), as snapshot inputs. */
interface SubjectMoveRules {
  readonly stickyFormat?: 'reel' | 'scroll';
  readonly excludeSourceSeries?: true;
  readonly relatedAssetIds?: readonly string[];
}

/**
 * A vertical move is a new subject: it leaves the series the person is in and stays in the format
 * the client names. A move inside a region keeps the region's own scope, where the parts of a series
 * are part of the place the person chose to browse, so it takes neither rule.
 */
function subjectMoveRules(command: NavigationCommand, start: Start, region: CommandRegion): SubjectMoveRules {
  if (start.mode !== 'vertical' || region.kind === 'region') return {};
  const format =
    'intent' in command && command.intent.mode === 'vertical' ? command.intent.format : start.moreCovers?.format;
  return { excludeSourceSeries: true, ...(format ? { stickyFormat: format } : {}) };
}

/**
 * What the Related tab of the thread the person is in reaches (D-136), read once the candidates are
 * known so the other parts of the series can be found among them. Only a subject move asks.
 */
async function relatedAssetIdsOf(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  start: Start,
  found: Retrieved,
  rules: SubjectMoveRules,
): Promise<Pick<SubjectMoveRules, 'relatedAssetIds'>> {
  if (!rules.excludeSourceSeries || !start.sourceContent) return {};
  const related = await readRelatedAssetIds(p.readContinuations, scope, start.sourceContent, found.candidates);
  return related.length > 0 ? { relatedAssetIds: related } : {};
}

/**
 * What a system-chosen move asks of retrieval under policy v2: the person's unseen explanations first, so an explanation they
 * have met is not all that a random slice of a large library holds (D-408). Empty under v0 and v1, which retrieve as before.
 */
async function unseenRetrieval(
  p: NavigationPorts,
  scope: PersonalScopeTx,
): Promise<{ readonly unseenFirst?: UnseenFirst }> {
  return p.readMetUnitIds && wantsUnseenFirst(p.compose)
    ? { unseenFirst: await readUnseenFirst(p.readMetUnitIds, scope) }
    : {};
}

/**
 * What a system-chosen move asks of retrieval under policy v3: named lanes, fed by the person's top long-term interest topics (one
 * index range scan) and the units a valid Planner opportunity names (D-420). Empty under v0 to v2, which retrieve as before.
 */
async function laneRetrieval(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  now: Date,
  catalogue: CatalogueSnapshot,
): Promise<{ readonly lanes?: DiscoveryLanes }> {
  const policy = p.compose.policy;
  return p.readInterestContext && policy && wantsLanes(p.compose)
    ? {
        lanes: await readInterestLeads(
          p.readInterestContext,
          scope,
          { evaluatedAt: now.toISOString(), topK: policy.interestTopK },
          catalogue,
        ),
      }
    : {};
}

/** Retrieves the candidates for the command's mode. */
async function retrieve(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  command: NavigationCommand,
  start: Start,
  region: CommandRegion,
  rules: SubjectMoveRules,
  catalogue: CatalogueSnapshot,
): Promise<Retrieved | NavigationResult> {
  const nothing: Retrieved = {
    kind: 'retrieved',
    candidates: [],
    links: [],
    reason: 'no_eligible_content',
    regionCandidates: [],
    regionHasMore: false,
  };
  switch (start.mode) {
    case 'vertical':
      return region.kind === 'region'
        ? retrieveRegion(p, scope, command, start, region)
        : {
            ...nothing,
            candidates: await readVerticalCandidates(p.readDiscoveryCandidates, scope, {
              ...(start.sourceContent ? { source: start.sourceContent } : {}),
              formats: start.formats,
              capabilities: start.capabilities,
              ...(rules.stickyFormat ? { stickyFormat: rules.stickyFormat } : {}),
              seed: command.commandId,
              ...(await unseenRetrieval(p, scope)),
              ...(await laneRetrieval(p, scope, start.now, catalogue)),
            }),
          };
    case 'return':
      return retrieveReturn(p, scope, command, start);
    case 'variant':
      return 'intent' in command && command.intent.mode === 'variant'
        ? retrieveVariant(p, scope, command.intent, start)
        : nothing;
    case 'series':
    case 'related':
      if (start.part)
        return { ...nothing, candidates: [start.part], exact: ref(start.part), reason: 'series_boundary' };
      return 'intent' in command &&
        (command.intent.mode === 'series' || command.intent.mode === 'related') &&
        start.sourceContent
        ? retrieveContinuation(p, scope, command.intent, start.sourceContent, start.capabilities)
        : nothing;
  }
}

async function retrieveRegion(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  command: NavigationCommand,
  start: Start,
  region: Extract<CommandRegion, { kind: 'region' }>,
): Promise<Retrieved | NavigationResult> {
  const expected = isRegionOpen(command) ? command.expectedEncounter : undefined;
  const result = await p.readRegionCandidates(scope, {
    topicId: region.value.topicId,
    facetId: region.value.facetId,
    truthStatus: region.value.truthStatus,
    capabilities: start.capabilities,
    ...(expected ? { expected: ref(expected) } : {}),
    ...(await unseenRetrieval(p, scope)),
  });
  if (result.kind !== 'read') return refuse('OFFER_UNAVAILABLE');
  const candidates = result.candidates.map((x) => x.encounter);
  const exact = expected ? ref(expected) : undefined;
  if (exact && !candidates.some((candidate) => same(candidate, exact))) return refuse('OFFER_UNAVAILABLE');
  return {
    kind: 'retrieved',
    candidates,
    links: [],
    ...(exact ? { exact } : {}),
    reason: 'no_eligible_content',
    regionCandidates: result.candidates,
    regionHasMore: result.hasMore,
  };
}

async function retrieveReturn(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  command: NavigationCommand,
  start: Start,
): Promise<Retrieved> {
  const target =
    'intent' in command
      ? command.intent.mode === 'return'
        ? ref(command.intent.target)
        : undefined
      : command.target.kind === 'return'
        ? ref(command.target)
        : undefined;
  const candidate = target
    ? await p.readExactEncounter(scope, { ...target, capabilities: start.capabilities })
    : undefined;
  return {
    kind: 'retrieved',
    candidates: candidate ? [candidate] : [],
    links: [],
    ...(target ? { exact: target } : {}),
    reason: 'return_unavailable',
    regionCandidates: [],
    regionHasMore: false,
  };
}

async function retrieveVariant(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  intent: Extract<Intent, { mode: 'variant' }>,
  start: Start,
): Promise<Retrieved> {
  const sibling = start.sourceContent?.siblings.find((s) => s.kind === intent.to);
  const exact = sibling ? ref(sibling) : undefined;
  const candidate = exact
    ? await p.readExactEncounter(scope, { ...exact, capabilities: start.capabilities })
    : undefined;
  const sameExplanation = candidate && candidate.explanationUnitId === start.sourceContent!.explanationUnitId;
  return {
    kind: 'retrieved',
    candidates: sameExplanation ? [candidate] : [],
    links: [],
    ...(exact ? { exact } : {}),
    reason: 'variant_unavailable',
    regionCandidates: [],
    regionHasMore: false,
  };
}

async function retrieveContinuation(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  intent: Extract<Intent, { mode: 'series' | 'related' }>,
  source: EncounterSnapshot,
  capabilities: unknown,
): Promise<Retrieved | NavigationResult> {
  const direction = intent.mode === 'series' ? intent.direction : 'related';
  const reason = intent.mode === 'series' ? 'series_boundary' : 'no_related_ready';
  const expected = intent.expectedContinuation;
  const all = await p.readContinuations(scope, ref(source));
  const link = all.find(
    (l) => l.direction === direction && (!expected || (l.linkId === expected.linkId && same(l.target, expected))),
  );
  if (expected && !link) return refuse('OFFER_UNAVAILABLE');
  const exact = link ? ref(link.target) : undefined;
  const candidate = exact ? await p.readExactEncounter(scope, { ...exact, capabilities }) : undefined;
  return {
    kind: 'retrieved',
    candidates: candidate ? [candidate] : [],
    links: link ? [link] : [],
    ...(exact ? { exact } : {}),
    reason,
    regionCandidates: [],
    regionHasMore: false,
  };
}

function rankingModeOf(start: Start): ComposerSnapshot['mode'] {
  // A Part turned to on a cover is the exact thing the person named, as a return is; there is no link to weigh.
  if (start.part) return 'return';
  return start.mode === 'series' || start.mode === 'related' ? 'horizontal' : start.mode;
}

/** Reads Hide, Not interested and prepared context for the retrieved candidates and builds the immutable ranking input. */
async function rankingInput(
  p: NavigationPorts,
  scope: PersonalScopeTx,
  command: NavigationCommand,
  start: Start,
  found: Retrieved,
  assessments: SemanticAssessments | undefined,
  rules: SubjectMoveRules,
  catalogue: CatalogueSnapshot,
): Promise<{ snapshot: ComposerSnapshot; truncated: boolean }> {
  const query = evidenceQueryFor(found.candidates, start.now.toISOString());
  const candidateAssetIds = query.candidateAssetIds ?? [];
  const withheld = await readWithheld(p, scope, candidateAssetIds, found.exact !== undefined);
  // More covers leaves out this session's dealt, unopened covers as Hide leaves out a hidden one: frozen into the snapshot.
  const dealt = new Set(start.moreCovers?.dealt ?? []);
  const hiddenAssetIds = [...new Set([...withheld, ...candidateAssetIds.filter((assetId) => dealt.has(assetId))])];
  const evidence = await p.readPrepared(scope, query);
  // Policy v3 shrinks interest and format toward the candidates' systems and the person's overall level (D-420).
  const interest =
    evidence && p.readInterestContext && wantsLanes(p.compose)
      ? await readInterestRollups(
          p.readInterestContext,
          scope,
          found.candidates,
          start.now.toISOString(),
          catalogue.systemOf,
        )
      : undefined;
  const variantFormat = 'intent' in command && command.intent.mode === 'variant' ? command.intent.to : undefined;
  return assembleSnapshot({
    universeId: scope.authority.universeId,
    privacyEpoch: scope.authority.privacyEpoch,
    evaluatedAt: start.now.toISOString(),
    seed: command.commandId,
    mode: rankingModeOf(start),
    ...(start.sourceContent ? { source: start.sourceContent } : {}),
    candidates: found.candidates,
    hiddenAssetIds,
    links: found.links,
    ...(found.exact ? { exactTarget: found.exact } : {}),
    ...(variantFormat ? { variantFormat } : {}),
    ...rules,
    ...(evidence ? { evidence } : {}),
    ...(interest ? { interest } : {}),
    ...(assessments ? { semanticAssessments: assessments } : {}),
    fallbackContextWatermark: `unprepared:${String(scope.revisionAtEntry)}`,
    hashCatalogWatermarks: (watermarks) => p.hashRequest('content-candidate-watermarks', [...watermarks]),
    systemOf: catalogue.systemOf,
  });
}
