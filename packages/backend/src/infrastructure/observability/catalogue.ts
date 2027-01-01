/**
 * The diagnostic event catalogue: the only names `logEvent` accepts, each with its severity and
 * the fields it may carry. Adding an event is a reviewed change to this file.
 *
 * Field vocabulary follows blueprint §26. Which of these fields reach which sink is decided by
 * the sink projection in `log-event.ts`, not by callers.
 */
export type Severity = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

/** Field names and the value type each accepts. Values are validated at runtime too. */
export interface FieldTypes {
  // Correlation vocabulary (blueprint §26). Personal-linkable IDs never reach the journal.
  operationId: string;
  requestId: string;
  commandId: string;
  eventId: string;
  causationId: string;
  correlationId: string;
  encounterId: string;
  exposureId: string;
  decisionId: string;
  demandId: string;
  jobId: string;
  runId: string;
  attemptId: string;
  proposalId: string;
  deltaId: string;
  receiptId: string;
  contentRevisionId: string;
  traceId: string;
  spanId: string;
  // Operational facts
  /** The eight-hex label of one canary run (D-413): the disposable accounts' addresses carry it; it names no person. */
  canaryRun: string;
  outcome: string;
  reasonCode: string;
  durationMs: number;
  method: string;
  route: string;
  status: number;
  queue: string;
  retryCount: number;
  count: number;
  /** Page finding by web search (#895): searches sent, pages that became candidates, pages refused. Counts only. */
  searched: number;
  eligible: number;
  refused: number;
  /** What a paid job cost, in millionths of a US dollar (cutroom-v2, #911): a count, so it needs no decimal point. */
  costMicros: number;
  /** The period a count was taken over or an age was measured against, in seconds. */
  windowSeconds: number;
  revision: number;
  migration: string;
  signal: string;
  pid: number;
  nodeVersion: string;
  context: string;
  /** Configuration problems as `VARIABLE: kind_code`, never values. */
  problems: readonly string[];
  // Model execution (blueprint §26 "Record policy/model/prompt … versions"): codes and counts only.
  provider: string;
  model: string;
  /** The role (`<module>.<role>`) whose prompt was sent. */
  role: string;
  /** The harness framing version (`hp2` today); the role version is on the attempt record. */
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cachedTokens: number;
  /** Quota preflight observation: remaining percentage of the current interval / week. */
  quotaIntervalPercent: number;
  quotaWeeklyPercent: number;
  /** Any thrown value; `logEvent` sanitises it to class, code and frames. */
  error: unknown;
}

export type FieldName = keyof FieldTypes;

interface EventSpec {
  readonly severity: Severity | 'by-call';
  readonly module: string;
  readonly fields: readonly FieldName[];
}

export const diagnosticCatalogue = {
  'process.started': { severity: 'info', module: 'process', fields: ['pid', 'nodeVersion'] },
  'process.stopping': { severity: 'info', module: 'process', fields: ['signal'] },
  'process.stopped': { severity: 'info', module: 'process', fields: ['durationMs', 'outcome'] },
  'process.start_failed': { severity: 'fatal', module: 'process', fields: ['reasonCode', 'error'] },
  'process.stop_failed': { severity: 'error', module: 'process', fields: ['reasonCode', 'error'] },
  'process.crashed': { severity: 'fatal', module: 'process', fields: ['reasonCode', 'error'] },
  'config.invalid': { severity: 'fatal', module: 'config', fields: ['problems'] },
  'framework.message': {
    severity: 'by-call',
    module: 'framework',
    fields: ['context', 'reasonCode', 'route', 'method', 'error'],
  },
  'http.request_completed': {
    severity: 'info',
    module: 'http',
    fields: ['requestId', 'method', 'route', 'status', 'durationMs', 'outcome', 'reasonCode'],
  },
  'http.unexpected_error': { severity: 'error', module: 'http', fields: ['requestId', 'method', 'route', 'error'] },
  'http.retryable_failure': { severity: 'warn', module: 'http', fields: ['requestId', 'reasonCode', 'error'] },
  'database.idle_client_error': { severity: 'error', module: 'postgres', fields: ['error'] },
  'jobs.error': { severity: 'error', module: 'jobs', fields: ['error'] },
  'jobs.warning': { severity: 'warn', module: 'jobs', fields: ['reasonCode'] },
  'jobs.work_skipped': { severity: 'info', module: 'jobs', fields: ['queue', 'reasonCode'] },
  'jobs.consumer_registered': { severity: 'info', module: 'jobs', fields: ['queue', 'count'] },
  'jobs.schedule_removed': { severity: 'warn', module: 'jobs', fields: ['queue'] },
  'jobs.consumers_draining': { severity: 'info', module: 'jobs', fields: ['count'] },
  'jobs.job_failed': {
    severity: 'warn',
    module: 'jobs',
    fields: ['queue', 'jobId', 'retryCount', 'reasonCode', 'error'],
  },
  'relay.listening': { severity: 'info', module: 'notices', fields: ['reasonCode'] },
  'relay.disconnected': { severity: 'warn', module: 'notices', fields: ['reasonCode', 'error'] },
  'relay.notice_rejected': { severity: 'warn', module: 'notices', fields: ['reasonCode'] },
  'relay.sink_failed': { severity: 'error', module: 'notices', fields: ['reasonCode', 'error'] },
  'realtime.connection_refused': { severity: 'info', module: 'realtime', fields: ['reasonCode', 'error'] },
  'realtime.subscription_refused': { severity: 'info', module: 'realtime', fields: ['reasonCode', 'error'] },
  'realtime.access_revoked': { severity: 'info', module: 'realtime', fields: ['count'] },
  'realtime.relay_failed': { severity: 'error', module: 'realtime', fields: ['reasonCode', 'error'] },
  'realtime.heartbeat_failed': { severity: 'warn', module: 'realtime', fields: ['reasonCode', 'error'] },
  'realtime.typing_failed': { severity: 'warn', module: 'realtime', fields: ['reasonCode', 'error'] },
  'realtime.sockets_reauthenticated': { severity: 'info', module: 'realtime', fields: ['reasonCode', 'count'] },
  // Identity (S1.3). Never an address, token, link, cookie or key: outcomes and codes only.
  'identity.sign_in_requested': { severity: 'info', module: 'identity', fields: ['requestId', 'outcome'] },
  // Once per window per budget (domain, world, client): the alert that sign-in mail is throttled.
  'identity.sign_in_budget_full': { severity: 'warn', module: 'identity', fields: ['reasonCode'] },
  // The scheduled sweep (worker, every 15 minutes): how many expired links and ended sessions went.
  'identity.sign_in_records_swept': { severity: 'info', module: 'identity', fields: ['count'] },
  'identity.sign_in_mail': {
    severity: 'by-call',
    module: 'identity',
    fields: ['outcome', 'reasonCode', 'status', 'durationMs'],
  },
  'identity.signed_in': {
    severity: 'info',
    module: 'identity',
    fields: ['requestId', 'outcome', 'reasonCode', 'context'],
  },
  'identity.sign_in_refused': { severity: 'info', module: 'identity', fields: ['requestId', 'reasonCode'] },
  'identity.signed_out': { severity: 'info', module: 'identity', fields: ['requestId', 'count', 'reasonCode'] },
  'identity.origin_refused': {
    severity: 'warn',
    module: 'identity',
    fields: ['requestId', 'method', 'route', 'reasonCode'],
  },
  'identity.operator_sign_in': { severity: 'by-call', module: 'identity', fields: ['outcome', 'reasonCode', 'error'] },
  // Account deletion (D-043): outcomes and durations only. No account, universe or receipt id.
  'identity.account_deletion_requested': { severity: 'info', module: 'identity', fields: ['requestId', 'outcome'] },
  'identity.account_deletion_processed': {
    severity: 'info',
    module: 'identity',
    fields: ['outcome', 'durationMs'],
  },
  'identity.account_deletions_recovered': { severity: 'info', module: 'identity', fields: ['count'] },
  'identity.data_export_built': { severity: 'info', module: 'identity', fields: ['outcome', 'durationMs'] },
  'reasoning.admission_refused': {
    severity: 'info',
    module: 'reasoning',
    fields: ['runId', 'provider', 'model', 'role', 'promptVersion', 'reasonCode'],
  },
  'reasoning.attempt_reserved': {
    severity: 'info',
    module: 'reasoning',
    fields: ['attemptId', 'runId', 'provider', 'model', 'role', 'promptVersion', 'count'],
  },
  'reasoning.quota_observed': {
    severity: 'info',
    module: 'reasoning',
    fields: [
      'attemptId',
      'runId',
      'provider',
      'model',
      'role',
      'promptVersion',
      'outcome',
      'reasonCode',
      'quotaIntervalPercent',
      'quotaWeeklyPercent',
    ],
  },
  'reasoning.attempt_dispatched': {
    severity: 'info',
    module: 'reasoning',
    fields: ['attemptId', 'runId', 'provider', 'model', 'role', 'promptVersion'],
  },
  // Content admission (the operator command): outcome and codes only, never the source's text.
  'content.scroll_admitted': {
    severity: 'by-call',
    module: 'content',
    fields: ['outcome', 'reasonCode', 'count', 'error'],
  },
  // An operator's decision on a v2 library Scroll at the review gate (D-138): the recipe key (`context`), what
  // happened (`outcome`: released, already_released, rejected, already_rejected or refused), the revision and,
  // for a refusal, its code. Never text of the Scroll or the reason given. Who and when are in `content.revision_reviews`.
  'content.review_decided': {
    severity: 'by-call',
    module: 'content',
    fields: ['context', 'outcome', 'reasonCode', 'revision'],
  },
  // One delivery of the production job of a library recipe: the recipe key (`context`), the final
  // outcome and its first code, and how many paid attempts the job holds. Never a draft or research.
  'content.scroll_production_finished': {
    severity: 'info',
    module: 'content',
    fields: ['context', 'outcome', 'reasonCode', 'count', 'durationMs'],
  },
  // One delivery of the support check of a stored library Scroll revision (D-415): the library recipe key (`context`, `unknown_recipe` for
  // an asset the plan does not name), what became of it (`outcome`: stored, reused, paused, not_found, skipped), the stored state's code and the
  // revision. `count` is the paid requests it sent. Never a sentence, a passage or a note of the checker.
  'content.library_support_checked': {
    severity: 'info',
    module: 'content',
    fields: ['context', 'outcome', 'reasonCode', 'revision', 'count', 'durationMs'],
  },
  // The sweep that hands held library revisions with no support check to the check queue (D-415): how many it handed over. Counts only.
  'content.library_support_swept': { severity: 'info', module: 'content', fields: ['count'] },
  // A Scroll the release policy released by itself (#674, D-418): the topic (`context`) and the revision. Never the Scroll. Who and when are in
  // `content.revision_reviews` (`decided_by` is `policy:<name>`).
  'content.release_policy_released': {
    severity: 'info',
    module: 'content',
    fields: ['context', 'outcome', 'revision'],
  },
  // One pass of the release policy's sweep (#674, D-418), logged only when the switch is on: `outcome` released, none_released or cap_reached, the
  // number released and, when something stayed held, the code most of the looked-at Scrolls stayed held for. Counts and codes only.
  'content.release_policy_swept': {
    severity: 'info',
    module: 'content',
    fields: ['outcome', 'count', 'reasonCode'],
  },
  // An operator's change to the release policy (#674, D-418): the topic (`context`, none for a withdrawal of a Scroll with no topic) and what happened
  // (`outcome`: approved, already_approved, revoked, already_revoked, withdrawn, already_withdrawn or refused with its code). Never the Scroll.
  'content.release_policy_changed': {
    severity: 'by-call',
    module: 'content',
    fields: ['context', 'outcome', 'reasonCode', 'revision'],
  },
  // The send of a revision's check after the delivery that held it failed. The sweep sends it again; nothing is lost. Codes only.
  'content.library_support_not_queued': {
    severity: 'warn',
    module: 'content',
    fields: ['context', 'revision', 'error'],
  },
  // A topic catalogue release was made without a deploy (#674, D-419): the topics that became servable once the library had released
  // supply for them. A count and a code only: no topic, no label, no meaning.
  'content.catalogue_released': { severity: 'info', module: 'content', fields: ['outcome', 'count'] },
  // One pass of topic growth (#674, D-422) that read links or proposed a place: `outcome` is done, admitted, paused or busy and `count` the topics
  // it admitted (not servable yet). Counts and codes only: no page, no topic, no label.
  'content.topic_growth': { severity: 'info', module: 'content', fields: ['outcome', 'count'] },
  // One run of the gap loop's page finding (#895): `context` is the catalogue topic id, `searched` the web searches sent, `count` the pages fetched, `eligible` and `refused`
  // what became of them, `outcome` done or failed and `reasonCode` why a run stopped early. Counts and codes only: no query, no address, no title, no result.
  'content.pages_found': {
    severity: 'info',
    module: 'content',
    fields: ['outcome', 'reasonCode', 'context', 'searched', 'count', 'eligible', 'refused', 'error'],
  },
  // The end of one cutroom-v2 job, read by `follow` (#911): the attempt and job ids, the outcome (`done_approved`, `done_not_approved` or
  // `failed`), `cost_not_reported` as the code when a failed job left no cost, and the cost in millionths of a dollar. No result text.
  'content.cutroom_v2_job_finished': {
    severity: 'info',
    module: 'content',
    fields: ['attemptId', 'jobId', 'outcome', 'reasonCode', 'costMicros'],
  },
  // Evidence intake (API) and projection (worker). Counts and codes; no event, block or exposure
  // content (D-017); personal-linkable IDs are withheld from the journal by the sink projection.
  'evidence.observations_ingested': {
    severity: 'info',
    module: 'evidence',
    fields: ['requestId', 'count', 'outcome', 'reasonCode'],
  },
  // The scheduled decision prune (#674): rows deleted, and `partial` when a universe was left for the next pass. Counts only.
  'composer.decisions_pruned': { severity: 'info', module: 'composer', fields: ['outcome', 'count'] },
  // The scheduled cover-outcome prune (#748): rows deleted, and `partial` when a universe was left for the next pass. Counts only.
  'experience.cover_outcomes_pruned': { severity: 'info', module: 'experience', fields: ['outcome', 'count'] },
  'composer.buffer_prepared': {
    severity: 'info',
    module: 'composer',
    fields: ['outcome', 'reasonCode', 'count', 'durationMs'],
  },
  // Branches of content threads settled by the sweep (D-049): a count only, never a thread or a person.
  'scenarios.branches_resolved': { severity: 'info', module: 'scenarios', fields: ['count'] },
  // Places given their look by the operator's backfill (D-102): a count only.
  'scenes.looks_backfilled': { severity: 'info', module: 'scenes', fields: ['count'] },
  // A place left without a look, or a scene refused because the plan and its stored objects disagree (D-102): a code only.
  'scenes.look_refused': { severity: 'warn', module: 'scenes', fields: ['reasonCode'] },
  'evidence.reading_projected': {
    severity: 'info',
    module: 'evidence',
    fields: ['outcome', 'reasonCode', 'exposureId', 'durationMs'],
  },
  'reasoning.attempt_settled': {
    severity: 'info',
    module: 'reasoning',
    fields: [
      'attemptId',
      'runId',
      'provider',
      'model',
      'role',
      'promptVersion',
      'outcome',
      'reasonCode',
      'durationMs',
      'inputTokens',
      'outputTokens',
      'reasoningTokens',
      'cachedTokens',
    ],
  },
  'reasoning.attempt_written_off': {
    severity: 'warn',
    module: 'reasoning',
    fields: ['attemptId', 'outcome', 'reasonCode'],
  },
  // Once at worker start: which provider the harness will use (`none` when unconfigured). Never a key.
  'reasoning.provider_configured': { severity: 'info', module: 'reasoning', fields: ['provider', 'model'] },
  // A crash left attempts `dispatched`; the sweep moved them to `unknown` for an operator.
  'reasoning.dispatched_swept': { severity: 'warn', module: 'reasoning', fields: ['count'] },
  // The sweep closed personal runs a role left admitted and idle; the role starts a new run when it next needs one.
  'reasoning.idle_runs_closed': { severity: 'info', module: 'reasoning', fields: ['count'] },
  'reasoning.requests_purged': { severity: 'info', module: 'reasoning', fields: ['count'] },
  // The quiet sweep (D-104): how many universes with a place due to go quiet it handed to a settle.
  'geography.quiet_swept': { severity: 'info', module: 'geography', fields: ['count'] },
  // One universe's settle: what it did (a code) and how many places changed activity. No person, no place.
  'geography.quiet_settled': { severity: 'info', module: 'geography', fields: ['outcome', 'count'] },
  // The maps started for people who have the Universe and whose reading waited (D-522): how many. No person.
  'geography.waiting_maps_started': { severity: 'info', module: 'geography', fields: ['count'] },
  // The operator's backfill of groups for one universe (#871): how many stars it grouped. No person, no star, no group name.
  'geography.groups_backfilled': { severity: 'info', module: 'geography', fields: ['count'] },
  // The matchmaker's sweep of due inputs (#965): how many universes it handed to a refresh. No person.
  'matchmaker.inputs_swept': { severity: 'info', module: 'matchmaker', fields: ['count'] },
  // One universe's refresh of what matching reads: what it did (a code). No person, no planet, no star.
  'matchmaker.inputs_refreshed': { severity: 'info', module: 'matchmaker', fields: ['outcome'] },
  // One nightly match: `eligible` people were in the pool, `refused` of them did not qualify when their own scope checked them, and
  // `count` groups were proposed. Counts only: no person, no topic, no reason.
  'matchmaker.match_ran': { severity: 'info', module: 'matchmaker', fields: ['count', 'eligible', 'refused'] },
  // The nightly pass queued rooms to be written: how many, of the groups it proposed (`matchmaker.match_ran`). No person, no topic.
  'matchmaker.rooms_queued': { severity: 'info', module: 'matchmaker', fields: ['count'] },
  // One step of a settle changed this many engine rooms: `outcome` is opened, lapsed, topped_up, rested or deleted. No room, no person.
  'matchmaker.rooms_settled': { severity: 'info', module: 'matchmaker', fields: ['outcome', 'count'] },
  // One room written for one group: `outcome` is invited, too_few, dropped, not_covered or not_written. No room, no person, no topic.
  'matchmaker.room_written': { severity: 'info', module: 'matchmaker', fields: ['outcome'] },
  // An engine room's operator control or a matchmaker command: `outcome` is `<command>:<result>`, `reasonCode` who ran it (`cli:<name>`), `context` the room when there is one, `count` how many accounts a forced room names (never which). No person, no message.
  'rooms.operator_action': { severity: 'info', module: 'rooms', fields: ['outcome', 'reasonCode', 'context', 'count'] },
  // An operator's forced room: `outcome` is queued, no_group or not_writing, and `count` how many accounts it named (never which).
  'matchmaker.room_forced': { severity: 'info', module: 'matchmaker', fields: ['outcome', 'count'] },
  // A save of feature control (D-522): `outcome` is saved, stale, refused (`reasonCode` says why) or not_admin. No person, no group, no feature.
  'access.save': { severity: 'info', module: 'access', fields: ['outcome', 'reasonCode', 'revision'] },
  // A member asked for a Reel of a library Scroll (#966): `outcome` is posted (the library had it), already_there, queued, joined, or refused. No person, no room, no Scroll.
  'rooms.reel_asked': { severity: 'info', module: 'rooms', fields: ['outcome'] },
  // One step of the Reel queue's feed (#966): `outcome` is placed, in_progress, busy, engine_down, held, made, failed, refused, gave_up or waiting, `count` how many requests it settled or moved. No person, no room, no Scroll.
  'rooms.reel_fed': { severity: 'info', module: 'rooms', fields: ['outcome', 'count'] },
  // A request for a Reel is past the time the world expects a job to take (3 hours) and its attempt is still open, so it keeps waiting and is not given up on (#966): `outcome` is running or waiting. No person, no room, no Scroll. An operator looks at `cutroom2 status`.
  'rooms.reel_attempt_slow': { severity: 'warn', module: 'rooms', fields: ['outcome'] },
  // The feed placed (or joined) an order and no request was left to hold it, because its room or its asker's account was deleted in between (#966): `outcome` is placed or in_progress. The attempt is followed by the next turn all the same. No person, no room, no Scroll.
  'rooms.reel_attempt_unowned': { severity: 'warn', module: 'rooms', fields: ['outcome'] },
  // A room's look by the residents' heartbeat failed for one room: its slug and the sanitised error. The other rooms are still looked at and the job retries.
  'rooms.feed_room_failed': { severity: 'warn', module: 'rooms', fields: ['context', 'error'] },
  // A member joined by a link and the friend request that follows the join failed (a lock timeout, say). The join stands. No room, link or person.
  'rooms.link_join_friend_request_failed': { severity: 'warn', module: 'rooms', fields: ['error'] },
  // A deleted room's rows were removed (#963): how many. No room, no person, no word.
  'rooms.room_purged': { severity: 'info', module: 'rooms', fields: ['count'] },
  // The sweep found deleted rooms that still held rows and handed them to their purge: how many rooms.
  'rooms.deleted_rooms_swept': { severity: 'info', module: 'rooms', fields: ['count'] },
  // The daily purge removed reports about deleted accounts whose 90 days were over (D-055).
  'feedback.reports_purged': { severity: 'info', module: 'feedback', fields: ['count'] },
  // The scheduled purge removed Quick answers whose day was over (D-253).
  'supply.quick_answers_purged': { severity: 'info', module: 'supply', fields: ['count'] },
  // The same job closed Quick answers still waiting after the wait limit (a job that never ran) and cleared their words (D-255).
  'supply.quick_answers_given_up': { severity: 'info', module: 'supply', fields: ['count'] },
  // The gap loop (#674, D-414): one scan of the library for holes (how many gaps it opened) and one pass of the brief job (how many
  // proposing attempts it made). Counts and codes only: no planet, no recipe, no text.
  'supply.gaps_scanned': { severity: 'info', module: 'supply', fields: ['outcome', 'count'] },
  'supply.gaps_briefed': { severity: 'info', module: 'supply', fields: ['outcome', 'count'] },
  // A count for the gap loop could not be recorded (the PostgreSQL error code, or `error`); the navigation or the ask that knew it went on without it.
  'supply.gap_signal_failed': { severity: 'warn', module: 'supply', fields: ['reasonCode'] },
  'composer.gap_signal_failed': { severity: 'warn', module: 'composer', fields: ['reasonCode'] },
  'reasoning.purge_failed': { severity: 'warn', module: 'reasoning', fields: ['error'] },
  // A refused production answer could not be kept for diagnosis; the attempt's outcome is unchanged.
  'reasoning.rejected_answer_not_recorded': { severity: 'warn', module: 'reasoning', fields: ['attemptId', 'error'] },
  'migrate.started': { severity: 'info', module: 'migrate', fields: ['count'] },
  'migrate.completed': { severity: 'info', module: 'migrate', fields: ['count', 'migration', 'durationMs'] },
  'migrate.failed': { severity: 'fatal', module: 'migrate', fields: ['migration', 'reasonCode', 'error'] },
  // A step the migration could not finish but the release can run without (the ops reader role is missing).
  'migrate.warning': { severity: 'warn', module: 'migrate', fields: ['reasonCode'] },
  // Operator reads (D-044): who may look is checked on the server for every call. Counts and codes only.
  'operator.read': { severity: 'info', module: 'operator', fields: ['route', 'outcome', 'count'] },
  'operator.refused': { severity: 'warn', module: 'operator', fields: ['route', 'reasonCode'] },
  // The hourly watchdog (D-411): a health rule fired. A rule code, a count, the window it counted over and, where it
  // applies, a queue, a module or an outcome code. Never an ID of a person or a record, and nothing is repaired.
  'watchdog.alert': {
    severity: 'warn',
    module: 'operator',
    fields: ['reasonCode', 'count', 'windowSeconds', 'queue', 'context', 'outcome'],
  },
  // A watchdog rule could not be read (the view is missing or the read timed out); the other rules still ran.
  'watchdog.rule_skipped': { severity: 'warn', module: 'operator', fields: ['reasonCode'] },
  // The post-deploy canary (D-413): the run id goes to stderr at the start so a killed run's accounts can be found again.
  'operator.canary_started': { severity: 'info', module: 'operator', fields: ['canaryRun', 'count'] },
  'operator.canary_stopped': { severity: 'warn', module: 'operator', fields: ['canaryRun', 'reasonCode', 'count'] },
} as const satisfies Record<string, EventSpec>;

export type DiagnosticEvent = keyof typeof diagnosticCatalogue;

type FieldsOf<E extends DiagnosticEvent> = (typeof diagnosticCatalogue)[E]['fields'][number];

/** The fields a call to `logEvent(event, …)` may pass: only those the catalogue lists for it. */
export type EventFields<E extends DiagnosticEvent> = {
  readonly [K in FieldsOf<E>]?: FieldTypes[K];
} & ((typeof diagnosticCatalogue)[E]['severity'] extends 'by-call'
  ? { readonly severity: Severity }
  : { readonly severity?: never });
