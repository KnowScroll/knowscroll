import { accessCommand } from './access-operator.js';
import { canaryCommand } from './canary-operator.js';
import { pruneBackfillCommand, replayPolicyCommand } from './composer-operator.js';
import { rebuildInterestRollupsCommand } from './evidence-operator.js';
import {
  admitContinuityCommand,
  produceLibraryCommand,
  productionStatusCommand,
  regenerateCommand,
} from './library-operator.js';
import { dryRunCommand } from './dry-run-operator.js';
import { backfillGroupsCommand, correctNamesCommand, reconcileCoverageCommand } from './geography-operator.js';
import { journeyCommand } from './journey-operator.js';
import { catalogueCommand } from './catalogue-operator.js';
import { cleanupOldScrollsCommand } from './old-scroll-cleanup-operator.js';
import { proposeRecipesCommand, recipesCommand, retireRecipeCommand } from './recipes-operator.js';
import { livePictureCommand } from './live-picture-operator.js';
import { livePictureMakeCommand } from './live-picture-make-operator.js';
import { findPagesCommand, searchLedgerCommand, searchSettleCommand } from './research-search-operator.js';
import { proposeTopicCommand, topicCandidatesCommand, topicDecisionCommand } from './topic-operator.js';
import { cutroom2Command } from './cutroom2-operator.js';
import { reelCommand } from './reel-operator.js';
import { matchmakerCommand } from './matchmaker-operator.js';
import { roomsCommand } from './rooms-operator.js';
import { backfillLooksCommand } from './scenes-operator.js';
import {
  expireStalePlannedDemandCommand,
  recoverOpenDemandCommand,
  settleGapCommand,
  supplyGapsCommand,
} from './supply-operator.js';
import { approveTopicCommand, revokeTopicCommand, statusCommand, withdrawCommand } from './policy-operator.js';
import { rejectCommand, releaseCommand, reviewListCommand, reviewShowCommand } from './review-operator.js';
import { supportCheckReplayCommand } from './support-check-operator.js';
import { writerSpikeV3BlindCommand } from './writer-spike-v3-blind.js';
import { writerSpikeV3Command } from './writer-spike-v3-operator.js';
import { makeCutroomReelImporter } from '@knowscroll/backend/modules/content/nest-providers';
import { userInfo } from 'node:os';
import { parseArgs } from 'node:util';
import {
  ConfigurationError,
  commitForDiagnostics,
  readWorkerOperatorConfig,
  readContentOperatorConfig,
  readScrollProductionOperatorConfig,
  readMediaImportConfig,
  worldForDiagnostics,
} from '@knowscroll/backend/infrastructure/config';
import { createEventLog } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, makeWithProductionScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  reasoningOperatorFor,
  configuredModelPort,
  configuredAnthropicModelPort,
  makeProductionReasoningHarness,
  productionHarnessSettings,
  postgresProductionHarnessPorts,
} from '@knowscroll/backend/reasoning/nest-providers';
import {
  MAX_TAKE_NUMBER,
  parseProductionRecipe,
  REQUEST_BOUND_PER_TOPIC,
  requestBoundOf,
} from '@knowscroll/backend/modules/content';
import {
  produceScrollUseCase,
  readmitCoverageUseCase,
  SUPPORT_CHECKER_ROLE_IDS,
} from '@knowscroll/backend/modules/content/nest-providers';
import { writerArmOf } from './library-operator.js';
import { reconcileCoverageDirty } from '@knowscroll/backend/modules/personal-context/nest-providers';

/**
 * `node dist/operator.js <area> <command> [options]`: operator commands of the worker release,
 * run from a server shell with the world's environment (`KS_WORLD`, `DATABASE_URL`). Results are
 * one JSON line on stdout; diagnostics (typed `logEvent` records) go to stderr.
 *
 *   reasoning write-off --attempt <uuid> --reason <text>   unknown → written_off, reason and `cli:<name>` recorded
 *   reasoning unknown [--limit <n>]                        attempts awaiting reconciliation
 *   reasoning sweep-dispatched [--older-than-seconds <n>]  attempts a crash left dispatched -> unknown
 *   reasoning purge-expired                                delete expired protected requests
 *   reasoning rejected [--limit <n>]                       refused answers of Scroll production, newest first
 *   reasoning rejected --attempt <uuid>                    one refused answer with its text and findings
 *   access grant-admin (--email <address> | --account <uuid>) | access report   the first admin of feature control and the way back in; who has each feature, since when, and its mark (access-operator.ts, D-522)
 *   canary run [--personas <ids>] [--base-url <url>] [--speed <1-60|max>] [--many <n>] [--wait <seconds>] [--timeout <minutes>] [--keep] [--strict] [--allow-stage]   post-deploy canary: disposable accounts drive the public API, algorithm invariants are judged, accounts are deleted; a signal or the timeout stops it and deletes them; counts and codes only (canary-operator.ts, #674, D-413)
 *   canary cleanup [--run <id>] [--dry-run]   finds this world's canary-<run>-<persona> accounts again and deletes them through the account flow; counts only
 *   reel check|order|follow|receive|status|write-off|settle  Reels from Cutroom (reel-operator.ts, docs/v2/operations/cutroom-and-spend.md)
 *   cutroom2 follow|import|publish|status|write-off|adopt-test  Reels from cutroom-v2: follow a job, copy and publish an approved cut, write off an unknown attempt, adopt a test cut in ci or local (cutroom2-operator.ts, #911, D-466, D-467)
 *   journey <id> | journey --account <accountId> [--json]    one record's journey across modules (journey-operator.ts, docs/v2/operations/looking-at-the-system.md)
 *   rooms write-cast | hide-message | remove-person | close | feed commands   the operator's controls over engine rooms (rooms-operator.ts)
 *   evidence rebuild-interest-rollups [--max-universes <1-5000>]   one-off: build every person's interest roll-ups from their topic rows (run before Composer policy v3 is switched on); idempotent, counts only (evidence-operator.ts, D-420)
 *   composer prune-backfill [--max-universes <1-5000>]   one-off: delete old expired Composer decisions nothing holds, no lookback, in bounded batches; counts only (composer-operator.ts, #674)
 *   geography dry-run --universe <uuid> | planner dry-run --universe <uuid>   what one Cartographer or Planner run would do for one universe now: READ ONLY, rolled back, no model, counts and codes only (dry-run-operator.ts, D-411)
 *   geography reconcile-coverage [--universe <uuid>] [--dry-run]   one-time: mark every topic that has a support key dirty, so the Cartographer reads each once, newest first, in paced batches; counts only, no model, no run (geography-operator.ts, D-416)
 *   geography correct-names [--universe <uuid>] [--dry-run]   one-off: make every place whose label is not its catalogue name due now, so the quiet sweep and settle put each name right by the rules, with no model and no run; counts only (geography-operator.ts, #929, D-477)
 *   geography backfill-groups [--dry-run] [--limit <n>]   one-off: group every person's existing stars at once, by code and with no model, instead of at their next Cartographer run; a new group takes its first star's name (geography-operator.ts, #871, D-446)
 *   composer replay-policy --since <date> [--limit <n>] [--intent-weight <x>] [--recent-topic-penalty <x>] [--sweep]   stored vertical decisions re-run under Composer policy v0 and v1; counts only (composer-operator.ts, D-190)
 *   rooms hide-message --room <uuid> --message <uuid> | rooms remove-person --room <uuid> --account <uuid> | rooms close --room <uuid>   an engine room's three operator controls: hide a message, remove a person, close the room; recorded with who ran them (rooms-operator.ts, v6 5.2)
 *   matchmaker run-now | matchmaker force --accounts <uuid,uuid,uuid,uuid>   run tonight's match now (the nightly limit holds), or make one room now for these accounts where they qualify, skipping only the closeness ranking and the nightly limit (dev, stage, ci and local; matchmaker-operator.ts, v6 5.3)
 *   rooms feed --room <slug> [--dry-run]   one look by a room's residents: its memory and a find about a library asset (rooms-feed-operator.ts, D-248)
 *   scenes backfill-looks [--dry-run] [--limit <n>]       give worlds projected before looks existed their look; moves no slot, seed, family or anchor (scenes-operator.ts, D-102)
 *   content writer-spike-v3 --topics <keys> --arms <a,b> [--raw-dir <dir>] [--out <file>] [--concurrency <1-4>] [--spike-id <id>]   the document v3 writer on the spike's recipes, one reply (a) or prose then staging (b); admits and publishes nothing (writer-spike-v3-operator.ts, #771)
 *   content writer-spike-v3-blind --in <out file> --page <html file> --key <key file> [--seed <n>]   the accepted documents of that spike as one local page to read blind, and the key to open after (writer-spike-v3-blind.ts, #771)
 *   content cleanup-old-scrolls (--dry-run | --run)   removes every scroll-document.v1 and v2 Scroll and everything that points at them from this database (worlds local, ci and dev only), keeping accounts, document v3 Scrolls and Reels: clears every account's reading history with the product's Clear, then removes the rest in one transaction; one JSON summary of counts and ids (old-scroll-cleanup-operator.ts, docs/v2/operations/scroll-cleanup.md, D-437)
 *   content propose-recipes --topic <planet id> [--facet <facet id>] [--retry <1-2>] [--dry-run]   the brief role drafts recipes for a planet that exists; code accepts them as stored `checked` recipes (recipes-operator.ts, D-412)
 *   content recipes [--status <s>]                          the stored recipes with their standing, and why one is stopped (`stoppedBy`); no body text (recipes-operator.ts, D-412, D-482)
 *   content recipe retire --key <recipe key> --reason "<why>"   retire one stored recipe by hand: never chosen again, a queued job for it ends without a model request; the reason is kept (recipes-operator.ts, D-482)
 *   content propose-topic --page <url> [--dry-run]             the proposal role places a candidate page as a new topic under an existing system; code admits it, not servable until the library has supply (topic-operator.ts, D-422)
 *   content topic-candidates [--status <s>]                    the candidate pages code found, with their status and verdict; no page text (topic-operator.ts, D-422)
 *   content topic approve --topic <id> | content topic reject --topic <id>   the owner's decision on a topic that grew; it is not servable until approved (topic-operator.ts, D-422)
 *   content find-pages --topic <planet id> [--facet <facet id>] [--dry-run]   new research pages for a planet by web search, on the research host list only; off unless KS_RESEARCH_SEARCH_ENABLED=1 and a daily cap above 0; --dry-run prints the queries and sends nothing (research-search-operator.ts, #895)
 *   content search-ledger [--day <YYYY-MM-DD>] [--state <s>] [--limit <n>]   the ledger of web searches, counts by state and no query text (research-search-operator.ts, #895)
 *   content search-settle --id <search id> --reason <text>   write off a search of unknown outcome; sends nothing (research-search-operator.ts, #895)
 *   content live-picture put --asset <uuid> --revision <n> --picture <picture id> --file <take.json> [--score <0-10>] [--model <name>] | list [--asset <uuid>] | retire --asset <uuid> --revision <n> --picture <picture id>   live code pictures (D-480): store a model-written program (a prototype take file) for one picture of a stored document v3 revision after the store-time check, list the stored ones, or retire one so the fixed picture is drawn again; no model call, nothing is run (live-picture-operator.ts, #895)
 *   content live-picture candidates [--limit <1-500>]   the pictures of served mechanism Scrolls that may get a live program, with whether one is stored; reads only (live-picture-make-operator.ts, #895, D-483)
 *   content live-picture make --asset <uuid> --revision <n> --picture <picture id> [--best <1-5>] [--rounds <0-4>] [--dry-run]   MiniMax writes a live program (best of three, repaired from the checker's fault lines), the checker runs it in a network-blocked Chrome under time limits, the strict Sonnet judge scores it, and it is stored at 6 of 10 or more; dev, ci and local only (live-picture-make-operator.ts, #895, D-483)
 *   content catalogue sync [--dry-run] | content catalogue status   the topic catalogue as data: import the library plan as the next release, make topics with released supply servable (catalogue-operator.ts, D-419)
 *   content catalogue set-question --node <id> --question <text> [--dry-run]   set or change the question of one system or topic by an operator release; refuses a facet, a retired node and text that is not one short question (catalogue-operator.ts, #976, D-490)
 *   content regenerate --only <keys|all-published> [--writer minimax|anthropic] [--dry-run | --estimate]   another take of a served library Scroll, stored held until release; `--writer anthropic` sends the Sonnet writer's takes (its own three per recipe, D-477) and `--estimate` prints their cost with no model call (library-operator.ts, D-197, D-477)
 *   content review-list [--all] [--show-check] | review-show --asset <id> [--revision <n>] [--sources] [--show-check]   library v2 Scrolls held for review, and their text with the answer check (review-operator.ts, D-138, D-198)
 *   content release --asset <id> --revision <n> | reject --asset <id> --revision <n> --reason <text>   the two decisions; both are recorded with who and when
 *   content policy approve-topic --topic <id> | revoke-topic --topic <id> | withdraw --asset <id> --revision <n> | status   the release policy of held library Scrolls (off until KS_CONTENT_AUTO_RELEASE_ENABLED=1): approve or revoke a topic once, withdraw a Scroll the policy released and revoke its topic, and counts (policy-operator.ts, D-418)
 *   content support-check-replay --assets <id[:revision],…> --max-requests <n> [--checker minimax|anthropic]   the support repair's check (D-484) on stored revisions, held, released, rejected or served: prints each sentence it marks, with what the library support check had stored; repairs and stores nothing (support-check-operator.ts)
 *   content support-check-replay [--since <ISO date>] [--limit <n>] --max-requests <n> [--fail-on-partial]   the library support check measured against the operator's own release and reject decisions: runs it over decided revisions that have no result, prints the agreement over the decisions made with no result in existence (support-check-operator.ts, D-415)
 *
 * Exit status: 0 done, 2 refused or not applicable (bad usage, not unknown, missing), 1 failure.
 * MiniMax offers no request lookup: an `unknown` attempt is never resent; a write-off records the
 * unresolved liability and its reason, and does not prove that the provider stopped work.
 */
const usage =
  'usage: operator.js access grant-admin (--email <address> | --account <uuid>) | operator.js access report | operator.js geography dry-run --universe <uuid> | operator.js geography reconcile-coverage [--universe <uuid>] [--dry-run] | operator.js geography correct-names [--universe <uuid>] [--dry-run] | operator.js geography backfill-groups [--dry-run] [--limit <1-1000>] | operator.js planner dry-run --universe <uuid> | operator.js evidence rebuild-interest-rollups [--max-universes <1-5000>] | operator.js composer prune-backfill [--max-universes <1-5000>] | operator.js composer replay-policy --since <ISO date> [--limit <1-20000>] [--intent-weight <0-1>] [--recent-topic-penalty <0-1>] [--sweep] | operator.js scenes backfill-looks [--dry-run] [--limit <1-1000>] | operator.js rooms write-cast --room <uuid> --roles <roles> | rooms feed (see `rooms` for its options) | rooms hide-message --room <uuid> --message <uuid> | rooms remove-person --room <uuid> --account <uuid> | rooms close --room <uuid> | matchmaker run-now | matchmaker force --accounts <uuid,uuid,...> | operator.js journey <id> | journey --account <accountId> [--json] | operator.js reel <check | order | follow | receive | status | write-off | settle> (see `reel` for its options) | operator.js cutroom2 <follow | import | publish | status | write-off | adopt-test> (see `cutroom2` for its options) | operator.js content produce-scroll --topic <recipe key> [--take <1-6>] [--writer minimax|anthropic] [--dry-run] [--resume] | operator.js content writer-spike-v3 --topics <recipe keys> --arms <a,b> [--raw-dir <absolute dir>] [--out <file>] [--concurrency <1-4>] [--spike-id <id>] | operator.js content writer-spike-v3-blind --in <out file> --page <html file> --key <key file> [--seed <n>] | operator.js content produce-library [--only <keys>] [--writer minimax|anthropic] [--interactive-first] [--dry-run] | operator.js content cleanup-old-scrolls (--dry-run | --run) | operator.js content propose-recipes --topic <planet id> [--facet <facet id>] [--retry <1-2>] [--dry-run] | operator.js content propose-recipes --topic <planet id> [--facet <facet id>] [--dry-run] | operator.js content recipes [--status checked | queued | produced | retired] | operator.js content propose-topic --page <url> [--dry-run] | operator.js content topic-candidates [--status pending | eligible | operator.js content catalogue sync [--dry-run] | content catalogue status | content catalogue set-question --node <id> --question <text> [--dry-run] | operator.js content regenerate --only <keys|all-published> [--writer minimax|anthropic] [--dry-run | --estimate] | operator.js content production-status [--only <keys>] [--writer minimax|anthropic] | operator.js supply recover-open-demand [--dry-run] | operator.js supply expire-stale-planned-demand [--dry-run] [--limit <1-1000>] | operator.js supply gaps [--status open | briefed | commissioned | closed | rejected | proposed | refused | admitted | blocked_unknown] | operator.js content topic approve --topic <topic id> | content topic reject --topic <topic id> | operator.js content find-pages --topic <planet id> [--facet <facet id>] [--dry-run] | operator.js content search-ledger [--day <YYYY-MM-DD>] [--state reserved | ok | failed | unknown | written_off] [--limit <1-500>] | operator.js content search-settle --id <search id> --reason <text> | supply gaps settle --key <hex> [--reopen | --close] | operator.js content readmit-coverage [--dry-run] | operator.js content admit-continuity [--dry-run] | operator.js content review-list [--all] [--show-check] | content review-show --asset <uuid> [--revision <n>] [--sources] [--show-check] | operator.js content review-list [--all] | content review-show --asset <uuid> [--revision <n>] [--sources] | content release --asset <uuid> --revision <n> | content reject --asset <uuid> --revision <n> --reason <text> | operator.js content policy approve-topic --topic <id> | content policy revoke-topic --topic <id> | content policy withdraw --asset <uuid> --revision <n> | content policy status | operator.js content support-check-replay [--since <ISO date>] [--limit <1-500>] --max-requests <0-1000> [--fail-on-partial] | operator.js content support-check-replay [--since <ISO date>] [--limit <1-500>] --max-requests <0-1000> | operator.js reasoning write-off --attempt <uuid> --reason <text> | reasoning unknown [--limit <n>] | reasoning sweep-dispatched [--older-than-seconds <n>] | reasoning purge-expired | reasoning rejected [--limit <n>] [--attempt <uuid>] | operator.js canary run [--personas <ids>] [--base-url <url>] [--speed <1-60 | max>] [--many <1-60>] [--wait <seconds>] [--timeout <minutes>] [--keep] [--strict] [--allow-stage] | operator.js canary cleanup [--run <id>] [--dry-run] | max>] [--many <1-60>] [--wait <seconds>] [--keep] | operator.js content live-picture put --asset <uuid> --revision <n> --picture <picture id> --file <take.json> [--score <0-10>] [--model <name>] | content live-picture list [--asset <uuid>] | content live-picture retire --asset <uuid> --revision <n> --picture <picture id> | content live-picture candidates [--limit <1-500>] | content live-picture make --asset <uuid> --revision <n> --picture <picture id> [--best <1-5>] [--rounds <0-4>] [--dry-run] | operator.js content recipe retire --key <recipe key> --reason <why> | operator.js content support-check-replay --assets <id[:revision],…> --max-requests <0-500> [--checker minimax|anthropic]';

const operatorName = /^[a-z_][a-z0-9_.-]{0,31}$/;

/**
 * Who ran the command, for the write-off record: the user behind `sudo` (`SUDO_USER`), else the
 * login user, as `cli:<name>`; `cli:unknown` when neither is a plain user name (the same rule as
 * the API tree's operator command).
 */
function operatorSource(env: NodeJS.ProcessEnv): string {
  const candidates = [env['SUDO_USER'], env['USER'], env['LOGNAME']];
  try {
    candidates.push(userInfo().username);
  } catch {
    // No passwd entry for this uid: the environment's names are all there is.
  }
  const name = candidates.find((candidate) => candidate !== undefined && operatorName.test(candidate));
  return `cli:${name ?? 'unknown'}`;
}

function print(result: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

async function main(): Promise<number> {
  const logEvent = createEventLog({
    service: 'operator',
    environment: worldForDiagnostics(process.env),
    revision: commitForDiagnostics(process.env),
    destination: process.stderr,
  });
  if (process.argv[2] === 'access')
    return accessCommand(process.argv.slice(3), print, logEvent, operatorSource(process.env));
  if (process.argv[2] === 'canary')
    return canaryCommand(process.argv.slice(3), print, logEvent, operatorSource(process.env));
  // Its `--run` is a switch, where `content import-cutroom-reel --run` below takes a value, so it parses its own arguments.
  if (process.argv[2] === 'content' && process.argv[3] === 'cleanup-old-scrolls')
    return cleanupOldScrollsCommand(process.argv.slice(2), print, logEvent);
  if (process.argv[2] === 'content' && process.argv[3] === 'live-picture') {
    // `candidates` and `make` read the world's reasoning settings and drive Chrome (#895, D-483); `put`, `list` and `retire` call no model.
    if (process.argv[4] === 'candidates' || process.argv[4] === 'make')
      return livePictureMakeCommand(process.argv.slice(2), print, logEvent, { source: operatorSource(process.env) });
    return livePictureCommand(process.argv.slice(2), print, logEvent);
  }
  if (process.argv[2] === 'reel') return reelCommand(process.argv.slice(3), print, logEvent);
  if (process.argv[2] === 'cutroom2') return cutroom2Command(process.argv.slice(3), print, logEvent);
  if (process.argv[2] === 'journey') return journeyCommand(process.argv.slice(3), print, logEvent);
  if (process.argv[2] === 'rooms')
    return roomsCommand(process.argv.slice(3), print, logEvent, operatorSource(process.env));
  if (process.argv[2] === 'matchmaker')
    return matchmakerCommand(process.argv.slice(3), print, logEvent, operatorSource(process.env));
  if (process.argv[2] === 'geography' && process.argv[3] === 'reconcile-coverage')
    return reconcileCoverageCommand(process.argv.slice(2), print, logEvent);
  if (process.argv[2] === 'geography' && process.argv[3] === 'correct-names')
    return correctNamesCommand(process.argv.slice(2), print, logEvent);
  if (process.argv[2] === 'geography' && process.argv[3] === 'backfill-groups')
    return backfillGroupsCommand(process.argv.slice(2), print, logEvent);
  if (process.argv[2] === 'geography' || process.argv[2] === 'planner')
    return dryRunCommand(process.argv.slice(2), print, logEvent);
  let args;
  try {
    args = parseArgs({
      args: process.argv.slice(2),
      options: {
        topic: { type: 'string' },
        facet: { type: 'string' },
        page: { type: 'string' },
        retry: { type: 'string' },
        status: { type: 'string' },
        key: { type: 'string' },
        reopen: { type: 'boolean', default: false },
        close: { type: 'boolean', default: false },
        only: { type: 'string' },
        writer: { type: 'string' },
        estimate: { type: 'boolean', default: false },
        'interactive-first': { type: 'boolean', default: false },
        'dry-run': { type: 'boolean', default: false },
        resume: { type: 'boolean', default: false },
        take: { type: 'string' },
        run: { type: 'string' },
        script: { type: 'string' },
        fixture: { type: 'boolean' },
        attempt: { type: 'string' },
        reason: { type: 'string' },
        limit: { type: 'string' },
        'older-than-seconds': { type: 'string' },
        topics: { type: 'string' },
        out: { type: 'string' },
        concurrency: { type: 'string' },
        'spike-id': { type: 'string' },
        arms: { type: 'string' },
        'raw-dir': { type: 'string' },
        in: { type: 'string' },
        seed: { type: 'string' },
        asset: { type: 'string' },
        revision: { type: 'string' },
        all: { type: 'boolean', default: false },
        sources: { type: 'boolean', default: false },
        'show-check': { type: 'boolean', default: false },
        'fail-on-partial': { type: 'boolean', default: false },
        since: { type: 'string' },
        'max-requests': { type: 'string' },
        assets: { type: 'string' },
        checker: { type: 'string' },
        'intent-weight': { type: 'string' },
        'max-universes': { type: 'string' },
        'recent-topic-penalty': { type: 'string' },
        sweep: { type: 'boolean', default: false },
        day: { type: 'string' },
        state: { type: 'string' },
        id: { type: 'string' },
        node: { type: 'string' },
        question: { type: 'string' },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    print({ result: 'usage', usage });
    return 2;
  }
  const [area, command] = args.positionals;
  if (area === 'content' && command === 'produce-scroll' && args.positionals.length === 2) {
    const topic = parseProductionRecipe(args.values.topic);
    if (topic === undefined) {
      print({ result: 'topic_refused', requestBound: REQUEST_BOUND_PER_TOPIC });
      return 2;
    }
    const take = args.values.take === undefined ? 1 : Number(args.values.take);
    if (!Number.isInteger(take) || take < 1 || take > MAX_TAKE_NUMBER) {
      print({ result: 'take_refused', maxTakeNumber: MAX_TAKE_NUMBER });
      return 2;
    }
    const arm = writerArmOf(args.values.writer);
    if (arm === undefined) {
      print({ result: 'writer_refused', writers: ['minimax', 'anthropic'] });
      return 2;
    }
    try {
      // Both dry and real paths validate the allowlisted world before touching the database/provider.
      if (args.values['dry-run']) {
        readContentOperatorConfig(process.env);
        print({
          command: 'content produce-scroll',
          writer: arm,
          outcome: 'dry_run',
          requestBound: requestBoundOf(topic),
        });
        return 0;
      }
      const contentConfig = readScrollProductionOperatorConfig(process.env);
      const contentDatabase = createDatabase<Database>(contentConfig.database, {
        onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
      });
      const abort = new AbortController();
      const stop = () => abort.abort();
      process.once('SIGTERM', stop);
      process.once('SIGINT', stop);
      try {
        const withScope = makeWithProductionScope(contentDatabase.db, {
          enabled: contentConfig.reasoning.productionEnabled,
          lockTimeoutMs: contentConfig.scopeLockTimeoutMs,
        });
        const model = configuredModelPort(contentConfig.reasoning);
        const harness = makeProductionReasoningHarness(
          postgresProductionHarnessPorts({
            db: contentDatabase.db,
            withProductionScope: withScope,
            enabled: contentConfig.reasoning.productionEnabled,
            model,
            logEvent,
            settings: productionHarnessSettings(contentConfig.reasoning, operatorSource(process.env)),
          }),
        );
        // The Sonnet harness: the same ledger, scope and caps over the Anthropic port, built only for `--writer anthropic` or for a world whose support
        // repair is checked by Sonnet (`KS_SCROLL_SUPPORT_REPAIR_CHECKER=anthropic`, D-484), and only when this shell holds the key and the switch (the
        // same variables the worker reads).
        const checkedBySonnet = contentConfig.reasoning.supportRepairChecker === 'anthropic';
        const sonnet =
          arm === 'anthropic' || checkedBySonnet ? configuredAnthropicModelPort(contentConfig.reasoning) : undefined;
        const anthropicConfig = contentConfig.reasoning.anthropic;
        if ((arm === 'anthropic' || checkedBySonnet) && (sonnet === undefined || anthropicConfig === undefined)) {
          print({
            result: 'writer_unavailable',
            writer: arm,
            needs: 'KS_SCROLL_WRITER_ANTHROPIC_ENABLED=1 and ANTHROPIC_API_KEY',
          });
          return 2;
        }
        const sonnetHarness =
          sonnet === undefined
            ? undefined
            : makeProductionReasoningHarness(
                postgresProductionHarnessPorts({
                  db: contentDatabase.db,
                  withProductionScope: withScope,
                  enabled: contentConfig.reasoning.productionEnabled,
                  model: sonnet,
                  logEvent,
                  settings: productionHarnessSettings(contentConfig.reasoning, operatorSource(process.env)),
                }),
              );
        const produce = produceScrollUseCase({
          db: contentDatabase.db,
          authority: { scopeId: 'scroll-supply', generation: contentConfig.productionGeneration },
          withScope,
          harness,
          model: model?.model ?? 'none',
          supportRepair: contentConfig.reasoning.supportRepair,
          ...(sonnet === undefined || sonnetHarness === undefined || anthropicConfig === undefined
            ? {}
            : {
                anthropic: { harness: sonnetHarness, model: sonnet.model, budget: anthropicConfig.writerCap },
                ...(checkedBySonnet
                  ? {
                      supportChecker: {
                        name: 'anthropic' as const,
                        harness: sonnetHarness,
                        roleId: SUPPORT_CHECKER_ROLE_IDS.anthropic,
                        budget: anthropicConfig.supportCheckCap,
                      },
                    }
                  : {}),
              }),
        });
        print({
          command: 'content produce-scroll',
          writer: arm,
          requestBound: requestBoundOf(topic),
          outcome: 'starting',
        });
        const result = await produce(topic, false, abort.signal, args.values.resume, take, arm);
        print({ command: 'content produce-scroll', writer: arm, ...result });
        return result.outcome === 'published' ? 0 : 2;
      } finally {
        process.off('SIGTERM', stop);
        process.off('SIGINT', stop);
        await contentDatabase.close();
      }
    } catch (error) {
      if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
      else logEvent('process.crashed', { reasonCode: 'scroll_production_failed', error });
      return 1;
    }
  }
  if (area === 'content' && command === 'writer-spike-v3' && args.positionals.length === 2)
    return writerSpikeV3Command(
      {
        topics: args.values.topics,
        arms: args.values.arms,
        rawDir: args.values['raw-dir'],
        out: args.values.out,
        concurrency: args.values.concurrency,
        spikeId: args.values['spike-id'],
        dispatchedBy: operatorSource(process.env),
      },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'writer-spike-v3-blind' && args.positionals.length === 2)
    return writerSpikeV3BlindCommand(
      { in: args.values.in, page: args.values.page, key: args.values.key, seed: args.values.seed },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'produce-library' && args.positionals.length === 2)
    return produceLibraryCommand(
      {
        ...(args.values.only === undefined ? {} : { only: args.values.only }),
        ...(args.values.writer === undefined ? {} : { writer: args.values.writer }),
        interactiveFirst: args.values['interactive-first'],
        dryRun: args.values['dry-run'],
      },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'catalogue' && args.positionals.length === 3)
    return catalogueCommand(
      {
        subcommand: args.positionals[2],
        dryRun: args.values['dry-run'],
        node: args.values.node,
        question: args.values.question,
      },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'propose-recipes' && args.positionals.length === 2)
    return proposeRecipesCommand(
      {
        topic: args.values.topic,
        facet: args.values.facet,
        retry: args.values.retry,
        dryRun: args.values['dry-run'],
        dispatchedBy: operatorSource(process.env),
      },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'recipes' && args.positionals.length === 2)
    return recipesCommand({ status: args.values.status }, print, logEvent);
  if (area === 'content' && command === 'recipe' && args.positionals.length === 3)
    return retireRecipeCommand(
      { subcommand: args.positionals[2], key: args.values.key, reason: args.values.reason },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'propose-topic' && args.positionals.length === 2)
    return proposeTopicCommand(
      { page: args.values.page, dryRun: args.values['dry-run'], dispatchedBy: operatorSource(process.env) },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'topic-candidates' && args.positionals.length === 2)
    return topicCandidatesCommand({ status: args.values.status }, print, logEvent);
  if (area === 'content' && command === 'topic' && args.positionals.length === 3)
    return topicDecisionCommand(
      { decision: args.positionals[2], topic: args.values.topic, decidedBy: operatorSource(process.env) },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'find-pages' && args.positionals.length === 2)
    return findPagesCommand(
      { topic: args.values.topic, facet: args.values.facet, dryRun: args.values['dry-run'] },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'search-ledger' && args.positionals.length === 2)
    return searchLedgerCommand(
      { day: args.values.day, state: args.values.state, limit: args.values.limit },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'search-settle' && args.positionals.length === 2)
    return searchSettleCommand(
      { id: args.values.id, reason: args.values.reason, decidedBy: operatorSource(process.env) },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'regenerate' && args.positionals.length === 2)
    return regenerateCommand(
      {
        ...(args.values.only === undefined ? {} : { only: args.values.only }),
        ...(args.values.writer === undefined ? {} : { writer: args.values.writer }),
        dryRun: args.values['dry-run'],
        estimate: args.values.estimate,
      },
      print,
      logEvent,
    );
  if (area === 'evidence' && command === 'rebuild-interest-rollups' && args.positionals.length === 2)
    return rebuildInterestRollupsCommand({ maxUniverses: args.values['max-universes'] }, print, logEvent);
  if (area === 'composer' && command === 'prune-backfill' && args.positionals.length === 2)
    return pruneBackfillCommand({ maxUniverses: args.values['max-universes'] }, print, logEvent);
  if (area === 'composer' && command === 'replay-policy' && args.positionals.length === 2)
    return replayPolicyCommand(
      {
        since: args.values.since,
        limit: args.values.limit,
        intentWeight: args.values['intent-weight'],
        recentTopicPenalty: args.values['recent-topic-penalty'],
        sweep: args.values.sweep,
      },
      print,
      logEvent,
    );
  if (area === 'scenes' && command === 'backfill-looks' && args.positionals.length === 2)
    return backfillLooksCommand({ dryRun: args.values['dry-run'], limit: args.values.limit }, print, logEvent);
  if (area === 'content' && command === 'review-list' && args.positionals.length === 2)
    return reviewListCommand({ all: args.values.all, showCheck: args.values['show-check'] }, print, logEvent);
  if (area === 'content' && command === 'review-show' && args.positionals.length === 2)
    return reviewShowCommand(
      {
        ...(args.values.asset === undefined ? {} : { asset: args.values.asset }),
        ...(args.values.revision === undefined ? {} : { revision: args.values.revision }),
        sources: args.values.sources,
        showCheck: args.values['show-check'],
      },
      print,
      (text) =>
        process.stdout.write(`${text}
`),
      logEvent,
    );
  if (area === 'content' && command === 'support-check-replay' && args.positionals.length === 2)
    return supportCheckReplayCommand(
      {
        since: args.values.since,
        limit: args.values.limit,
        maxRequests: args.values['max-requests'],
        failOnPartial: args.values['fail-on-partial'],
        assets: args.values.assets,
        checker: args.values.checker,
        dispatchedBy: operatorSource(process.env),
      },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'policy' && args.positionals.length === 3) {
    const decidedBy = operatorSource(process.env);
    const subcommand = args.positionals[2];
    if (subcommand === 'approve-topic')
      return approveTopicCommand({ topic: args.values.topic, decidedBy }, print, logEvent);
    if (subcommand === 'revoke-topic')
      return revokeTopicCommand({ topic: args.values.topic, decidedBy }, print, logEvent);
    if (subcommand === 'withdraw')
      return withdrawCommand({ asset: args.values.asset, revision: args.values.revision, decidedBy }, print, logEvent);
    if (subcommand === 'status') return statusCommand(print, logEvent);
  }
  if (area === 'content' && command === 'release' && args.positionals.length === 2)
    return releaseCommand(
      {
        ...(args.values.asset === undefined ? {} : { asset: args.values.asset }),
        ...(args.values.revision === undefined ? {} : { revision: args.values.revision }),
        decidedBy: operatorSource(process.env),
      },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'reject' && args.positionals.length === 2)
    return rejectCommand(
      {
        ...(args.values.asset === undefined ? {} : { asset: args.values.asset }),
        ...(args.values.revision === undefined ? {} : { revision: args.values.revision }),
        ...(args.values.reason === undefined ? {} : { reason: args.values.reason }),
        decidedBy: operatorSource(process.env),
      },
      print,
      logEvent,
    );
  if (area === 'supply' && command === 'recover-open-demand' && args.positionals.length === 2)
    return recoverOpenDemandCommand({ dryRun: args.values['dry-run'] }, print, logEvent);
  if (area === 'supply' && command === 'expire-stale-planned-demand' && args.positionals.length === 2)
    return expireStalePlannedDemandCommand(
      { dryRun: args.values['dry-run'], limit: args.values.limit },
      print,
      logEvent,
    );
  if (area === 'supply' && command === 'gaps' && args.positionals.length === 2)
    return supplyGapsCommand({ status: args.values.status }, print, logEvent);
  if (area === 'supply' && command === 'gaps' && args.positionals.length === 3 && args.positionals[2] === 'settle')
    return settleGapCommand(
      { key: args.values.key, reopen: args.values.reopen, close: args.values.close },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'production-status' && args.positionals.length === 2)
    return productionStatusCommand(
      {
        ...(args.values.only === undefined ? {} : { only: args.values.only }),
        ...(args.values.writer === undefined ? {} : { writer: args.values.writer }),
      },
      print,
      logEvent,
    );
  if (area === 'content' && command === 'admit-continuity' && args.positionals.length === 2)
    return admitContinuityCommand({ dryRun: args.values['dry-run'] }, print, logEvent);
  if (area === 'content' && command === 'readmit-coverage' && args.positionals.length === 2) {
    // Decides coverage again for generated Scrolls from the current plan. Shared content only: no
    // provider, personal root or network. Refused outside the operator worlds before the database.
    try {
      const config = readContentOperatorConfig(process.env);
      const contentDatabase = createDatabase<Database>(config.database, {
        onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
      });
      try {
        const { changedUnits, ...summary } = await readmitCoverageUseCase(contentDatabase.db)({
          dryRun: args.values['dry-run'],
        });
        // What Content trusts changed for these units: the topics that hold them are judged again (#674, D-416).
        const marked = changedUnits.length
          ? await reconcileCoverageDirty(contentDatabase.db, { units: changedUnits, dryRun: false })
          : { universes: 0, topics: 0 };
        print({ command: 'content readmit-coverage', ...summary, changedUnits: changedUnits.length, remarked: marked });
        return 0;
      } finally {
        await contentDatabase.close();
      }
    } catch (error) {
      if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
      else logEvent('process.crashed', { reasonCode: 'readmit_coverage_failed', error });
      return 1;
    }
  }
  if (area === 'content' && command === 'import-cutroom-reel' && args.positionals.length === 2) {
    if (!args.values.run || !args.values.script) {
      print({
        result: 'usage',
        usage: 'content import-cutroom-reel --run <uuid> --script <name> [--fixture (ci/local only)]',
      });
      return 2;
    }
    try {
      const settings = readMediaImportConfig(process.env);
      const database = createDatabase<Database>(settings.database, {
        onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
      });
      try {
        const result = await makeCutroomReelImporter(
          database.db,
          settings,
        )({ runId: args.values.run, script: args.values.script, fixture: args.values.fixture });
        print({ command: 'content import-cutroom-reel', ...result });
        return result.kind === 'refused' ? 2 : 0;
      } finally {
        await database.close();
      }
    } catch (error) {
      if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
      else logEvent('process.crashed', { reasonCode: 'media_import_failed' });
      return 1;
    }
  }
  const known =
    area === 'reasoning' &&
    (command === 'write-off' ||
      command === 'unknown' ||
      command === 'sweep-dispatched' ||
      command === 'purge-expired' ||
      command === 'rejected');
  if (!known || args.positionals.length !== 2) {
    print({ result: 'usage', usage });
    return 2;
  }
  let config;
  try {
    config = readWorkerOperatorConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.start_failed', { reasonCode: 'config_failed', error });
    return 1;
  }
  const database = createDatabase<Database>(config.database, {
    onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
  });
  const operator = reasoningOperatorFor(database.db, logEvent);
  try {
    switch (command) {
      case 'write-off': {
        if (args.values.attempt === undefined || args.values.reason === undefined) {
          print({ result: 'usage', usage });
          return 2;
        }
        const result = await operator.writeOff(args.values.attempt, args.values.reason, operatorSource(process.env));
        print({ command: 'reasoning write-off', result: result.kind, ...result });
        return result.kind === 'written_off' ? 0 : 2;
      }
      case 'unknown': {
        const limit = args.values.limit === undefined ? 50 : Number(args.values.limit);
        if (!Number.isInteger(limit) || limit < 1) {
          print({ result: 'usage', usage });
          return 2;
        }
        const attempts = await operator.listUnknown(limit);
        print({
          command: 'reasoning unknown',
          result: 'listed',
          attempts: attempts.map((attempt) => ({
            ...attempt,
            dispatchedAt: attempt.dispatchedAt === null ? null : attempt.dispatchedAt.toISOString(),
          })),
        });
        return 0;
      }
      case 'sweep-dispatched': {
        const olderThan =
          args.values['older-than-seconds'] === undefined ? 900 : Number(args.values['older-than-seconds']);
        if (!Number.isInteger(olderThan) || olderThan < 0) {
          print({ result: 'usage', usage });
          return 2;
        }
        print({
          command: 'reasoning sweep-dispatched',
          result: 'swept',
          count: await operator.sweepStaleDispatched(olderThan),
        });
        return 0;
      }
      case 'purge-expired': {
        print({ command: 'reasoning purge-expired', result: 'purged', count: await operator.purgeExpired() });
        return 0;
      }
      case 'rejected': {
        if (args.values.attempt !== undefined) {
          const shown = await operator.showRejectedAnswer(args.values.attempt);
          print({ command: 'reasoning rejected', ...shown });
          return shown.kind === 'found' ? 0 : 2;
        }
        const limit = args.values.limit === undefined ? 20 : Number(args.values.limit);
        if (!Number.isInteger(limit) || limit < 1) {
          print({ result: 'usage', usage });
          return 2;
        }
        print({ command: 'reasoning rejected', result: 'listed', answers: await operator.listRejectedAnswers(limit) });
        return 0;
      }
    }
  } catch (error) {
    logEvent('process.crashed', { reasonCode: 'operator_failed', error });
    return 1;
  } finally {
    await database.close();
  }
}

process.exitCode = await main();
