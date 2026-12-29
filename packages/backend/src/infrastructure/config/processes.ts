import {
  ROOM_PRIVATE_MEMBERS_DEFAULT,
  ROOM_PRIVATE_MEMBERS_MAX,
  ROOM_PRIVATE_PER_MAKER_DEFAULT,
  ROOM_PRIVATE_PER_MAKER_MAX,
  ROOM_STARS_PER_DAY_DEFAULT,
  ROOM_STARS_PER_DAY_MAX,
} from '@knowscroll/contracts';
import { z } from 'zod';
import {
  ConfigurationError,
  PortSchema,
  PostgresUrlSchema,
  WorldSchema,
  checkEnvironment,
  combineChecks,
  positiveInteger,
  type Checked,
  type Environment,
} from './environment.js';
import { OPERATOR_WORLDS, operatorAddressMatcher } from '../../modules/identity/public.js';
import {
  cutroomV2TokenVariable,
  cutroomV2UrlVariable,
  reelsPublishUnapprovedVariable,
} from './cutroom-v2-variables.js';
import { checkReleaseIdentity, type ReleaseIdentity } from './release.js';

/** Connection settings for one process's PostgreSQL pool. `url` is a credential: never log it. */
export interface DatabaseSettings {
  readonly url: string;
  readonly applicationName: string;
  readonly poolMax: number;
  readonly statementTimeoutMs: number;
}

/**
 * How the API resolves an authenticated caller. `session` (the default and the only production
 * adapter): the identity module's sessions, from the web cookie or a native bearer token (S1.3).
 * `test-bearer`: a CI fixture that trusts `Bearer test.<accountId>`; refused unless
 * `NODE_ENV=test` and `KS_WORLD` is `ci` or `local`.
 */
export type AuthAdapter = 'session' | 'test-bearer';

/**
 * How sign-in mail is sent. `agentmail` (the default; production accepts nothing else): one
 * request to AgentMail per link (`AGENTMAIL_API_KEY` and `AGENTMAIL_INBOX_ID` are credentials:
 * never log them). `fixture`: a CI fixture that records each mail (to `KS_FIXTURE_MAIL_FILE` when
 * set); refused unless `NODE_ENV=test` and `KS_WORLD` is `ci` or `local`.
 */
export type MailSettings =
  | {
      readonly sender: 'agentmail';
      readonly apiKey: string;
      readonly inboxId: string;
      readonly baseUrl: string;
      readonly timeoutMs: number;
    }
  | { readonly sender: 'fixture'; readonly outboxFile: string | undefined };

/** Sign-in settings of the API (D-007, D-022). */
export interface IdentitySettings {
  /** The world's own origin (`KS_PUBLIC_ORIGIN`): links point here and browser requests must come from it. */
  readonly publicOrigin: string;
  /** HTTPS origin: the session cookie is `__Host-` prefixed and Secure. */
  readonly secureCookies: boolean;
  readonly mail: MailSettings;
  /**
   * `KS_ALLOW_OPERATOR_SIGN_IN=1` in an allow-listed world (dev, stage, ci, local) with a
   * disposable-address pattern (`KS_OPERATOR_SIGN_IN_PATTERN`): operator-minted links may be
   * redeemed here, for addresses the pattern matches only. `undefined` everywhere else.
   */
  readonly operatorSignIn: { readonly pattern: string } | undefined;
  /**
   * `KS_NATIVE_SIGN_IN_BINDING=1`: native apps may bind their links with a code challenge.
   * Off by default on every world until the native app ships (re-review N1): while off, a
   * request carrying a challenge is refused (422).
   */
  readonly nativeSignInBinding: boolean;
}

/** The real AgentMail API; a different base URL is accepted only outside production (tests). */
export const AGENTMAIL_BASE_URL = 'https://api.agentmail.to';

/** The only worlds in which test-only adapters may run. */
export const TEST_ADAPTER_WORLDS: readonly string[] = ['ci', 'local'];

export interface ApiConfig extends ReleaseIdentity {
  readonly mediaRoot?: string;
  readonly database: DatabaseSettings;
  readonly listen: { readonly host: string; readonly port: number };
  readonly bodyLimitBytes: number;
  readonly shutdownGraceMs: number;
  /** Personal-scope lock wait; always shorter than the statement timeout. */
  readonly scopeLockTimeoutMs: number;
  readonly authAdapter: AuthAdapter;
  /** How long a socket subscription's authorisation may be reused before it is rechecked. */
  readonly socketAuthorisationCacheMs: number;
  readonly identity: IdentitySettings;
  /**
   * Addresses (or one-`*` patterns) whose accounts may use the operator routes and the Operator
   * screen (`KS_OPERATOR_ACCOUNTS`, D-044). Empty means nobody can.
   */
  readonly operatorAccounts: readonly string[];
  /** Shared Scroll productions that people's requests may start per UTC day; 0 turns Create off. */
  readonly supplyCreateDailyCap: number;
  /** Productions the Planner's demand may start per UTC day; never above `supplyCreateDailyCap`. */
  readonly supplyPlannerCreateDailyCap: number;
  /** New Scrolls from stored recipes Create may start per UTC day, for whoever asks; counted apart from the two caps above (D-412). */
  readonly supplyGrowthDailyCap: number;
  /** `KS_SUPPLY_GROWTH_ENABLED`: the gap loop notices content running out and proposes recipes for it (D-414). Off unless set. */
  readonly supplyGrowthEnabled: boolean;
  /** `KS_MADE_TO_ORDER_ENABLED`: the Scrolls made for one person or one branch (You asked, What if, Another perspective). Off unless set to `1`, in every world (D-436). */
  readonly madeToOrderEnabled: boolean;
  /**
   * `KS_LIVE_PICTURES_ENABLED`: the document request carries live code programs (model-written interactive pictures, #895, D-480) to a
   * client that declared it can run them. Off unless set to `1`, and refused outside `dev`, `ci` and `local`: stage and live never serve one.
   */
  readonly livePicturesEnabled: boolean;
  /** Ask orders (a short Scroll made for a person's question, D-218) Quartermaster may make per UTC day; 0 turns them off. */
  readonly supplyAskDailyCap: number;
  /** Ask orders one person may have made per UTC day. */
  readonly supplyAskPersonDailyCap: number;
  /** Quick answers (a short unchecked answer about selected words, D-253) the world may have per UTC day; 0 turns them off. */
  readonly supplyQuickAnswerDailyCap: number;
  /** Quick answers one person may ask per UTC day. */
  readonly supplyQuickAnswerPersonDailyCap: number;
  /** Branches of threads Quartermaster may order per UTC day (D-049); 0 turns scenario Create off. */
  readonly supplyScenarioDailyCap: number;
  /** Branches one thread may have ordered per UTC day (D-076, T3 Q8). */
  readonly supplyScenarioThreadDailyCap: number;
  /**
   * `KS_REASONING_ROOM_ENABLED`: residents may speak unprompted (D-162). The API schedules their checks only when it
   * is on, so a world that leaves it off queues nothing. The worker reads the same variable.
   */
  readonly roomResidentsEnabled: boolean;
  /** `KS_ROOMS_STARS_PER_DAY`: the most stars one room earns on a UTC day (D-174); three unless a world raises it. */
  readonly roomStarsPerDay: number;
  /**
   * What a private room allows: `KS_ROOMS_PRIVATE_MAX_MEMBERS` (people in one room, 20) and `KS_ROOMS_PRIVATE_PER_MAKER` (rooms one
   * person may make, 5).
   */
  readonly privateRooms: { readonly maxMembers: number; readonly perMaker: number };
  /** `KS_ROOMS_INVITE_LINK_DAYS`: how long a private room's invite link works (7). */
  readonly roomInviteLinkDays: number;
  /** `KS_MATCHMAKER_OPEN_AT`: how many yeses open an engine room (2). The API opens a room when a person's yes makes this many. */
  readonly matchmakerOpenAt: number;
  /** `KS_MATCHMAKER_MAX_ENGINE_ROOMS` (3): the most engine rooms, and waiting invitations, one person holds. The API checks it when a "not now" becomes a yes. */
  readonly matchmakerMaxEngineRooms: number;
  /** `KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS` (30): how long a "Not now" keeps the topic from the person. The API writes it when the answer is given. */
  readonly matchmakerDeclineCooldownDays: number;
  /** "Make it a Reel": whether the world has a Reel maker and the three daily limits. The API counts an ask against them (the engine's token is never read here). */
  readonly roomReel: RoomReelSettings;
  /**
   * What the residents of a room may spend unprompted (v6 5.5): `KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE` (0.34, about one turn for
   * three human messages) and `KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR` (2, for each hour one person has the room open). The API
   * publishes them in the room's limits; the worker spends by them.
   */
  readonly roomResidentAllowance: { readonly perMessage: number; readonly perPersonHour: number };
  /** `KS_COMPOSER_POLICY`: the policy navigation ranks new decisions under (D-190). */
  readonly composerPolicy: 'v0' | 'v1' | 'v2' | 'v3';
}

/**
 * What "Make it a Reel" allows in a world (Rooms v6 5.7, D-500). `enabled` says the world has a Reel maker (cutroom-v2) behind the queue:
 * without it a Scroll that has no Reel yet is answered "Reels can't be made here yet" and nothing is queued. The three caps count the asks
 * of one UTC day that need the engine (queued, being made or made; never a failed one, never a Reel the library already held): one person's
 * (`KS_ROOMS_REEL_PERSON_DAILY_CAP`, 2), one room's (`KS_ROOMS_REEL_ROOM_DAILY_CAP`, 3) and the whole world's
 * (`KS_ROOMS_REEL_WORLD_DAILY_CAP`, 20). A cap of 0 turns asking off for that bound.
 */
export interface RoomReelSettings {
  readonly enabled: boolean;
  readonly personDailyCap: number;
  readonly roomDailyCap: number;
  readonly worldDailyCap: number;
}

/**
 * A Reel for every library Scroll (#1063, D-517; the worker alone reads these). With `enabled`, the Reel queue's turn orders the oldest
 * admitted factual Scroll that has no Reel, when no room asked for one, while the world's cutroom-v2 attempts are under `dailyCap` for the
 * UTC day and their cost is under `spendCapUsd`. Each Scroll may have `takes` attempts that ran the engine. Off by default; caps of 0 order nothing.
 */
export interface LibraryReelSettings {
  readonly enabled: boolean;
  readonly dailyCap: number;
  readonly spendCapUsd: number;
  readonly takes: number;
}

/** The operator sign-in command (`dist/operator.js`), refused unless enabled outside live. */
export interface OperatorConfig {
  readonly world: string;
  readonly database: DatabaseSettings;
  readonly publicOrigin: string;
  readonly scopeLockTimeoutMs: number;
  /** The disposable-address pattern operator links may be issued for. */
  readonly pattern: string;
}

/**
 * The content operator command's configuration (`dist/operator.js content import-editorial`): the
 * world (an allow-listed one) and its database. Nothing about sign-in: admitting shared content
 * touches no person's data.
 */
export interface ContentOperatorConfig {
  readonly world: string;
  readonly database: DatabaseSettings;
}

/**
 * The release policy's switch and cap (#674, D-418): whether the worker may release a held library Scroll by itself, and how many it
 * may release per UTC day. The switch is off in every world until the owner turns it on.
 */
export interface ContentAutoReleaseSettings {
  /** `KS_CONTENT_AUTO_RELEASE_ENABLED`: `1` lets the worker's release step release a held Scroll that the policy allows; anything else keeps every Scroll for a person. */
  readonly enabled: boolean;
  /** `KS_CONTENT_AUTO_RELEASE_DAILY_CAP`: the most Scrolls the policy may release per UTC day. Counted from `content.revision_reviews`, so a restart cannot reset it. */
  readonly dailyCap: number;
}

export interface WorkerConfig extends ReleaseIdentity {
  /** Where the pictures of a story are drawn to be looked at. Always there where `reasoning.story` is (D-526). */
  readonly storyStills?: StoryStillSettings;
  /** Planner execution gate; default off until a separately approved role allowance. */
  readonly plannerEnabled: boolean;
  readonly cartographerEnabled: boolean;
  /** Jev's optional semantic assessment in the Composer buffer job; default off, on for dev. */
  readonly jevEnabled: boolean;
  /** `KS_COMPOSER_POLICY`: the policy the buffer job ranks new decisions under (D-190); default `v0`. */
  readonly composerPolicy: 'v0' | 'v1' | 'v2' | 'v3';
  /** Shared Scroll productions that people's requests may start per UTC day; 0 turns Create off. */
  readonly supplyCreateDailyCap: number;
  /** Productions the Planner's demand may start per UTC day; never above `supplyCreateDailyCap`. */
  readonly supplyPlannerCreateDailyCap: number;
  /** New Scrolls from stored recipes Create may start per UTC day, for whoever asks; counted apart from the two caps above (D-412). */
  readonly supplyGrowthDailyCap: number;
  /** `KS_SUPPLY_GROWTH_ENABLED`: the gap loop notices content running out and proposes recipes for it (D-414). Off unless set. */
  readonly supplyGrowthEnabled: boolean;
  /** `KS_MADE_TO_ORDER_ENABLED`: the Scrolls made for one person or one branch (You asked, What if, Another perspective). Off unless set to `1`, in every world (D-436). */
  readonly madeToOrderEnabled: boolean;
  /** `KS_SUPPLY_GAP_DEPTH_TARGET`: released explanations a planet should have before the gap loop stops calling it shallow (D-414). */
  readonly supplyGapDepthTarget: number;
  /** `KS_SUPPLY_GAP_MAX_ROUNDS`: how many failed production rounds (a rejected take, recipes that all ended) reject a gap (D-414). */
  readonly supplyGapMaxRounds: number;
  /** `KS_TOPIC_GROWTH_ENABLED`: new topics grow under existing systems from candidate pages; needs `supplyGrowthEnabled` too (D-422). Off unless set. */
  readonly topicGrowthEnabled: boolean;
  /** `KS_TOPIC_GROWTH_MAX_PER_SYSTEM`: the most topics (servable or not) a system may hold before growth stops adding to it (D-422). */
  readonly topicGrowthMaxPerSystem: number;
  /** Ask orders (a short Scroll made for a person's question, D-218) Quartermaster may make per UTC day; 0 turns them off. */
  readonly supplyAskDailyCap: number;
  /** Ask orders one person may have made per UTC day. */
  readonly supplyAskPersonDailyCap: number;
  /** Quick answers (a short unchecked answer about selected words, D-253) the world may have per UTC day; 0 turns them off. */
  readonly supplyQuickAnswerDailyCap: number;
  /** Quick answers one person may ask per UTC day. */
  readonly supplyQuickAnswerPersonDailyCap: number;
  /** The production scope generation the `content.produce-scroll` consumer works under. */
  readonly scrollProductionGeneration: number;
  /** The release policy of held library Scrolls (D-418): off unless `KS_CONTENT_AUTO_RELEASE_ENABLED=1`. */
  readonly contentAutoRelease: ContentAutoReleaseSettings;
  /** `KS_ROOMS_STARS_PER_DAY`, as the API reads it: the worker's jobs that can light a star act under the same cap (D-174). */
  readonly roomStarsPerDay: number;
  /** `KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE` and `KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR`, as the API reads them: the worker spends by them. */
  readonly roomResidentAllowance: { readonly perMessage: number; readonly perPersonHour: number };
  /**
   * A scene of the residents of a room (v6 5.4): it starts only after `KS_ROOMS_SCENE_QUIET_MINUTES` (5) without a human message,
   * and at most one begins in `KS_ROOMS_SCENE_EVERY_MINUTES` (15).
   */
  readonly roomScene: { readonly quietMinutes: number; readonly everyMinutes: number };
  /**
   * How the nightly match groups people (v6 5.3): `KS_MATCHMAKER_MIN_GROUP` (4) and `KS_MATCHMAKER_MAX_GROUP` (8) readers in a
   * room, and `KS_MATCHMAKER_MAX_ENGINE_ROOMS` (3), the most engine rooms one person is in at once.
   */
  readonly matchmaker: {
    readonly minGroup: number;
    readonly maxGroup: number;
    readonly maxEngineRooms: number;
    /** `KS_MATCHMAKER_OPEN_AT` (2): how many yeses open a room, for the settle that opens a room two people answered at once. */
    readonly openAt: number;
    /** `KS_MATCHMAKER_INVITE_DAYS` (3): how long an invitation lasts. */
    readonly inviteDays: number;
    /** `KS_MATCHMAKER_ROOMS_PER_NIGHT` (5): the most rooms the nightly pass writes, since a room nobody joins still cost a model call. */
    readonly roomsPerNight: number;
  };
  /** `KS_ROOMS_RESTING_DELETE_DAYS` (60): how long a resting engine room is kept before it is deleted. */
  readonly roomRestingDeleteDays: number;
  /** The same "Make it a Reel" settings as the API reads them, so a mistyped limit fails both processes. The worker places the orders. */
  readonly roomReel: RoomReelSettings;
  /** Whether the worker orders a Reel for every library Scroll, and the limits (#1063, D-517). */
  readonly libraryReel: LibraryReelSettings;
  /**
   * cutroom-v2's address, the Bearer token and the folders its files are copied into, present only where `KS_CUTROOM_V2_URL` and
   * `KS_CUTROOM_V2_TOKEN` are both set (on the server, the worker unit's drop-in reads them from the cutroom-v2 secrets file). The token is a
   * credential: pass it only to the cutroom-v2 client, never to a log. Without it the Reel queue is not served.
   */
  readonly cutroomV2?: {
    readonly origin: string;
    readonly token: string;
    readonly mediaRoot: string;
    readonly ffprobePath: string;
    /** `KS_REELS_PUBLISH_UNAPPROVED` (D-517): publish a playable cut whatever the engine's verdict was. */
    readonly publishUnapproved: boolean;
  };
  readonly database: DatabaseSettings;
  readonly shutdownGraceMs: number;
  /** Personal-scope lock wait; always shorter than the statement timeout. */
  readonly scopeLockTimeoutMs: number;
  /** The reasoning harness: provider, budgets and protected request limits (S2.2). */
  readonly reasoning: ReasoningSettings;
  /** Web search for the gap loop's page finding (D-013, #895): off unless `KS_RESEARCH_SEARCH_ENABLED=1` and a daily cap above 0. */
  readonly researchSearch: ResearchSearchSettings;
}

/**
 * Web search settings (worker and the operator's `content find-pages`). Search is **off in every world** until `KS_RESEARCH_SEARCH_ENABLED=1`
 * and `KS_RESEARCH_SEARCH_DAILY_CAP` is above 0: it then finds pages for the gap loop on the research host list, one provider call each, each
 * one a row of the search ledger. `serper.apiKey` is a credential: pass it only to the Serper adapter, never to a log. It is present exactly
 * when search is enabled.
 */
export interface ResearchSearchSettings {
  readonly enabled: boolean;
  /** Searches per UTC day, counted from the ledger so a restart cannot reset it. 0 means none, whatever `enabled` says. */
  readonly dailyCap: number;
  readonly serper?: { readonly apiKey: string; readonly timeoutMs: number };
}

/** Text models the MiniMax token-plan key serves (`MiniMax-M3.1-Flash-Preview` is not one). */
export const MINIMAX_MODELS = ['MiniMax-M3.1-Flash', 'MiniMax-M3', 'MiniMax-M2.7', 'MiniMax-M2.7-highspeed'] as const;

/** Text models the Anthropic key serves for the Scroll writer and the picture judge (a closed list, as for MiniMax). */
export const ANTHROPIC_MODELS = ['claude-sonnet-5-5'] as const;

/** Daily caps of one budget dimension. */
export interface ReasoningCap {
  readonly requestsPerDay: number;
  readonly tokensPerDay: number;
}

/**
 * Reasoning harness settings (worker only). `provider: none` (the default) means no role can
 * propose: every call is refused before anything is reserved. `minimax.apiKey` is a credential:
 * pass it only to the MiniMax adapter, never to a log.
 */
export interface ReasoningSettings {
  readonly provider: 'none' | 'minimax';
  /** Worker-only nonpersonal production grant; root enabled/generation are checked separately. */
  readonly productionEnabled: boolean;
  /**
   * Residents may speak unprompted (D-162): the rooms scope's switch. Off by default; the `rooms` root in the
   * database (`reasoning.production_scopes`) must be enabled at `roomGeneration` too.
   */
  readonly roomEnabled: boolean;
  /** The generation of the `rooms` root this worker's resident jobs run under. */
  readonly roomGeneration: number;
  /**
   * `KS_ROOMS_FEED_ENABLED`: residents post finds about library assets and keep the room's memory current on their own
   * rhythm (v3 R-8, D-248). Off by default, and it needs `roomEnabled`: the heartbeat's calls are paid by the rooms scope.
   */
  readonly roomFeedEnabled: boolean;
  readonly minimax?: {
    readonly apiKey: string;
    readonly model: (typeof MINIMAX_MODELS)[number];
    readonly requestTimeoutMs: number;
    readonly quotaFloorPercent: number;
  };
  /**
   * The Anthropic provider (Claude Sonnet, #895): the Scroll writer's second arm and the picture judge. Present only when
   * `KS_SCROLL_WRITER_ANTHROPIC_ENABLED=1` (it is then an error to have no valid key); the MiniMax `provider` setting is not
   * touched by it. `apiKey` is a credential: pass it only to the Anthropic adapter, never to a log. The two role caps are the
   * writer arm's role (`content.scroll-writer.anthropic`) and the judge's (`content.picture-judge`): each has its own, so
   * neither shares the MiniMax writer's budget (D-197 amended).
   */
  readonly anthropic?: {
    readonly apiKey: string;
    readonly model: (typeof ANTHROPIC_MODELS)[number];
    readonly requestTimeoutMs: number;
    readonly writerCap: ReasoningCap;
    readonly judgeCap: ReasoningCap;
    /** The Sonnet support check's own role cap (`content.library-support-check.anthropic`, D-484): used only when `supportRepairChecker` is `anthropic`. */
    readonly supportCheckCap: ReasoningCap;
  };
  /**
   * Who checks a draft's sentences against their passages before a Scroll is held (`KS_SCROLL_SUPPORT_REPAIR_CHECKER`, D-484): `minimax` (the default) is
   * the library support check's role over MiniMax; `anthropic` is a text-only Sonnet check under a role of its own with its own small cap, and needs the
   * Anthropic provider (`KS_SCROLL_WRITER_ANTHROPIC_ENABLED=1`). A world's choice, not a writer's: both writer arms are checked by it.
   */
  readonly supportRepairChecker: 'minimax' | 'anthropic';
  /**
   * The off switch of the writer stage's support repair (`KS_SCROLL_SUPPORT_REPAIR`, D-487): `on` (the default) checks a draft's sentences against their
   * passages and sends the unsupported ones back once; `off` holds a take as it was held before D-484, with no check and no repair. The Ansible role sets it
   * for the dev world only.
   */
  readonly supportRepair: 'on' | 'off';
  /**
   * The live code writer's own role cap (`content.live-picture-writer`, #895, D-480): `KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY` and
   * `..._TOKENS_PER_DAY`, both or neither. Absent (the default, in every world) the writer may not run: `content live-picture make` refuses.
   * Ansible gives it to dev only.
   */
  readonly livePictureWriterCap?: ReasoningCap;
  /**
   * The live code writer streams its answers (D-485): the idle limit and the overall ceiling of a streamed call, replacing the request
   * deadline for that role alone. Present exactly when `livePictureWriterCap` is (the role cannot run without a cap); defaults 120 s and 900 s.
   */
  readonly livePictureWriterStream?: { readonly idleTimeoutMs: number; readonly ceilingMs: number };
  /**
   * What the steps that make a story may spend a day (`content.story`, D-526): `KS_REASONING_STORY_REQUESTS_PER_DAY` and `..._TOKENS_PER_DAY`,
   * both or neither. Absent (the default, in every world) no story is made. The steps stream their answers, as the live code writer does.
   */
  readonly story?: {
    readonly cap: ReasoningCap;
    readonly stream: { readonly idleTimeoutMs: number; readonly ceilingMs: number };
  };
  readonly caps: {
    readonly global: ReasoningCap;
    /** Per personal scope (one person's universe). */
    readonly scope: ReasoningCap;
    /** The nonpersonal production scope (`scroll-supply`), which seeds and extends the library. */
    readonly productionScope: ReasoningCap;
    /** The nonpersonal rooms scope (`rooms`), which pays for residents speaking on their own (D-162). */
    readonly roomScope: ReasoningCap;
    readonly roleDefault: ReasoningCap;
  };
  /**
   * Whole percent (0 to 100) of the global cap and of each person's cap that background roles
   * (Jev, Cartographer, Planner) may use together; the rest is kept for roles a person asks for.
   */
  readonly backgroundSharePercent: number;
  /**
   * Whole percent (0 to 100) of the global cap that ambient roles (a room's residents speaking on their own)
   * may use together; the rest is kept for roles a person asks for.
   */
  readonly ambientSharePercent: number;
  readonly maxRequestBytes: number;
  readonly requestRetentionSeconds: number;
}

/**
 * The worker operator command's configuration (`dist/operator.js` in the worker release tree: the
 * reasoning write-off). Distinct from {@link OperatorConfig}, the API tree's operator sign-in command.
 */
export interface WorkerOperatorConfig {
  readonly world: string;
  readonly database: DatabaseSettings;
}

/**
 * The dry-run operator commands' settings (`geography dry-run`, `planner dry-run`, D-411): the worker operator's world
 * and database, plus the role switches a real run would meet, which the output reports.
 */
export interface DryRunOperatorConfig extends WorkerOperatorConfig {
  readonly cartographerEnabled: boolean;
  readonly plannerEnabled: boolean;
  /** The longest a dry run waits for the personal root before it gives up. */
  readonly scopeLockTimeoutMs: number;
}

export interface MigrateConfig {
  readonly world: string;
  readonly database: DatabaseSettings;
  /**
   * Whether the world's settings turn web search on (`KS_RESEARCH_SEARCH_ENABLED=1` and `KS_RESEARCH_SEARCH_DAILY_CAP` above 0, #895). The
   * migrate command declares the gap loop's brief queue with the longer claim a look for pages needs only then.
   */
  readonly pageSearch: boolean;
}

/**
 * `KS_SUPPLY_CREATE_DAILY_CAP`: how many shared Scroll productions Quartermaster's Create may start
 * per UTC day (each is one writer call and at most one repair). 0 turns Create off, so a request for
 * missing supply closes honestly. Default 20 in `local`, 0 in every other world (D-037).
 */
const supplyCreateCapVariable = z.coerce.number().int().min(0).max(500).optional();

function supplyCreateDailyCap(configured: number | undefined, world: string): number {
  return configured ?? (world === 'local' ? 20 : 0);
}

/**
 * `KS_SUPPLY_PLANNER_CREATE_DAILY_CAP`: the productions the Planner's own demand may start per UTC day.
 * It is counted apart from people's asks, so the Planner cannot use up what a person's explicit ask
 * needs, and it is never above the cap for people: switching Create off switches it off too. Default 5.
 */
const supplyPlannerCapVariable = z.coerce.number().int().min(0).max(500).default(5);

/**
 * `KS_SUPPLY_GROWTH_DAILY_CAP`: the new Scrolls Create may start per UTC day from stored recipes, for people's asks and the
 * Planner's demand alike (D-412). Every one is held for an operator's read before anyone is served it. It is counted apart
 * from the two caps above, so growth never uses what a person's ask or the Planner needs, and is never subtracted from them.
 * Switching Create off (`KS_SUPPLY_CREATE_DAILY_CAP=0`) stops it too. 0 turns growth off. Default 10.
 */
const supplyGrowthCapVariable = z.coerce.number().int().min(0).max(500).default(10);

/**
 * `KS_SUPPLY_GROWTH_ENABLED`: the gap loop (D-414): the scheduled scan of the library for holes, the readers' counted signals and
 * the brief job that proposes recipes for the most pressing gaps within the growth cap. Off by default in every world: the
 * coordinator turns it on for dev, and nothing about it moves until then (no signal is recorded, no scan runs, no model is asked).
 */
const supplyGrowthEnabledVariable = z.enum(['0', '1']).default('0');

/**
 * `KS_MADE_TO_ORDER_ENABLED`: the Scrolls made to order (D-436): "You asked" (an ask order, a short Scroll made for a question a
 * person asks from a Scroll), "What if" and "Another perspective" (a branch inside a content thread). One switch turns all three off:
 * while it is not `1` nothing makes them (the API refuses every command that would, the worker ends every job that would) and the app
 * shows no way in. Off by default in every world, `local` included. Reading one that already exists is not refused.
 */
const madeToOrderEnabledVariable = z.enum(['0', '1']).default('0');

/**
 * Worlds that may serve live code pictures (`KS_LIVE_PICTURES_ENABLED=1`, #895, D-480): dev, and the two worlds of tests. Stage and live
 * refuse the setting, whatever a settings file says: the owner chose dev only for now.
 */
const LIVE_PICTURE_WORLDS: readonly string[] = ['dev', 'ci', 'local'];

/**
 * `KS_SUPPLY_GAP_DEPTH_TARGET`: how many released explanations a planet should hold before the loop stops calling it shallow
 * (the one value the depth rule reads, D-414). It is never below the floor of three explanations a planet needs. Default 6.
 */
const supplyGapDepthTargetVariable = z.coerce.number().int().min(3).max(50).default(6);

/**
 * `KS_SUPPLY_GAP_MAX_ROUNDS`: the circuit breaker of the gap loop (D-414). A commissioned gap whose take an operator rejected, or whose recipes all
 * ended without a release, goes back to be tried again and a failed production round is counted; at this many the gap is rejected, so a hole
 * nobody can fill is not tried for ever. Default 3.
 */
const supplyGapMaxRoundsVariable = z.coerce.number().int().min(1).max(10).default(3);

/**
 * `KS_TOPIC_GROWTH_ENABLED`: topic growth (D-422): the scheduled step that finds candidate pages from the links of research pages already
 * accepted for recipes, asks the proposal role where one belongs, and admits it as a topic that is not servable until the library has released
 * supply for it. It is part of the gap loop: it also needs `KS_SUPPLY_GROWTH_ENABLED=1`. Off by default in every world.
 */
const topicGrowthEnabledVariable = z.enum(['0', '1']).default('0');

/**
 * `KS_TOPIC_GROWTH_MAX_PER_SYSTEM`: the one size limit of topic growth (D-422): a system that already holds this many topics, servable or not,
 * is offered no more. New systems stay with the owner. The default, 12, leaves the seeded systems (three to four topics each) room to
 * grow several times over before anyone has to look.
 */
const topicGrowthMaxPerSystemVariable = z.coerce.number().int().min(1).max(500).default(12);

/**
 * `KS_SUPPLY_ASK_DAILY_CAP`: how many ask orders (a short Scroll made for one person's question, each one writer call
 * and at most one repair a take) Quartermaster may make per UTC day for the whole world. It is counted apart from every
 * other Create cap. 0 turns ask orders off. Default 20 in `local`, 0 in every other world (D-218).
 */
const supplyAskDailyCapVariable = z.coerce.number().int().min(0).max(500).optional();
/** `KS_SUPPLY_ASK_PERSON_DAILY_CAP`: the ask orders one person may have made per UTC day. Default 5 (D-218). */
const supplyAskPersonCapVariable = z.coerce.number().int().min(1).max(100).default(5);

/**
 * `KS_SUPPLY_QUICK_ANSWER_DAILY_CAP`: how many Quick answers (at most six paid model attempts each: the writer, its support check, one rewrite and its check) the whole world may
 * have per UTC day, counted from a ledger that names no person. 0 turns them off, and a person then sees an honest "not
 * available". Default 20 in `local`, 0 in every other world (D-253).
 */
const supplyQuickAnswerDailyCapVariable = z.coerce.number().int().min(0).max(5000).optional();
/** `KS_SUPPLY_QUICK_ANSWER_PERSON_DAILY_CAP`: the Quick answers one person may ask per UTC day. Default 10 (D-253). */
const supplyQuickAnswerPersonCapVariable = z.coerce.number().int().min(1).max(100).default(10);

/**
 * `KS_SUPPLY_SCENARIO_DAILY_CAP`: how many branches of content threads (a what-if or another perspective,
 * each one writer call and at most one repair) Quartermaster may order per UTC day. It is counted apart
 * from every other Create cap. 0 turns scenario Create off. Default 20 in `local`, 0 in every other
 * world (D-049).
 */
const supplyScenarioDailyCapVariable = z.coerce.number().int().min(0).max(500).optional();
/**
 * `KS_SUPPLY_SCENARIO_THREAD_DAILY_CAP`: the branches one thread may have ordered per UTC day (a what-if or another
 * perspective). Default 5 (D-076, D-211). It replaces `KS_SUPPLY_SCENARIO_THREAD_CAP`, which counted a thread's whole life;
 * that variable is no longer read.
 */
const supplyScenarioThreadCapVariable = z.coerce.number().int().min(1).max(100).default(5);
/**
 * `KS_COMPOSER_POLICY`: the Composer policy new decisions are made under (D-190, D-408). Default `v0`; a world moves to `v1`
 * `v2` or `v3` by configuration once its numbers and rules are deployed. Replay of a stored decision does not read it: a decision
 * names its own policy.
 */
const composerPolicyVariable = z.enum(['v0', 'v1', 'v2', 'v3']).default('v0');

/**
 * `KS_CONTENT_AUTO_RELEASE_ENABLED`: the kill switch of the release policy (D-418). Default `0` in every world: a held library Scroll
 * waits for a person until the owner sets `1`. `KS_CONTENT_AUTO_RELEASE_DAILY_CAP` bounds how many Scrolls the policy releases per UTC
 * day (default 5, at most 500).
 */
const contentAutoReleaseVariables = {
  KS_CONTENT_AUTO_RELEASE_ENABLED: z.enum(['0', '1']).default('0'),
  KS_CONTENT_AUTO_RELEASE_DAILY_CAP: positiveInteger(5, 500),
};

const databaseVariables = {
  DATABASE_URL: PostgresUrlSchema,
  KS_DB_STATEMENT_TIMEOUT_MS: positiveInteger(15_000, 600_000),
};

function databaseSettings(
  parsed: { DATABASE_URL: string; KS_DB_STATEMENT_TIMEOUT_MS: number },
  applicationName: string,
  poolMax: number,
): DatabaseSettings {
  return {
    url: parsed.DATABASE_URL,
    applicationName,
    poolMax,
    statementTimeoutMs: parsed.KS_DB_STATEMENT_TIMEOUT_MS,
  };
}

/**
 * Cross-variable rules, checked after each variable is valid on its own: the lock wait must end
 * before the statement timeout (so a lock wait is reported as retryable busy, not as a cancelled
 * statement), and a test-only adapter needs `NODE_ENV=test` in a CI or local world.
 */
function crossChecks(rules: readonly (readonly [boolean, string])[]): void {
  const problems = rules.filter(([violated]) => violated).map(([, problem]) => problem);
  if (problems.length > 0) throw new ConfigurationError(problems);
}

/**
 * The two rates a room's residents earn unprompted turns by (v6 5.5): a number of turns for each human message and for each hour a
 * person has the room open. A rate may be zero (that source of turns is off), is at most 24 and has at most two decimals, so
 * `0.34` is a rate and `0.3333` is a typing mistake.
 */
const allowanceRate = (fallback: number) =>
  z.coerce
    .number()
    .min(0)
    .max(24)
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-9)
    .default(fallback);
/**
 * The three daily limits of "Make it a Reel" (D-500): one person's, one room's and the world's, in whole asks of a UTC day. 0 turns asking
 * off for that bound, so an owner can rest Reels without a deploy of code.
 */
const reelCap = (fallback: number) => z.coerce.number().int().min(0).max(1_000).default(fallback);
const roomReelVariables = {
  KS_ROOMS_REEL_ENABLED: z.enum(['0', '1']).default('0'),
  KS_ROOMS_REEL_PERSON_DAILY_CAP: reelCap(2),
  KS_ROOMS_REEL_ROOM_DAILY_CAP: reelCap(3),
  KS_ROOMS_REEL_WORLD_DAILY_CAP: reelCap(20),
};
const roomReelVariableNames = Object.keys(roomReelVariables);

/** The values of `roomReelVariables`, as the settings a process holds. */
function roomReelSettings(parsed: {
  readonly KS_ROOMS_REEL_ENABLED: '0' | '1';
  readonly KS_ROOMS_REEL_PERSON_DAILY_CAP: number;
  readonly KS_ROOMS_REEL_ROOM_DAILY_CAP: number;
  readonly KS_ROOMS_REEL_WORLD_DAILY_CAP: number;
}): RoomReelSettings {
  return {
    enabled: parsed.KS_ROOMS_REEL_ENABLED === '1',
    personDailyCap: parsed.KS_ROOMS_REEL_PERSON_DAILY_CAP,
    roomDailyCap: parsed.KS_ROOMS_REEL_ROOM_DAILY_CAP,
    worldDailyCap: parsed.KS_ROOMS_REEL_WORLD_DAILY_CAP,
  };
}

/**
 * A Reel for every library Scroll (#1063, D-517): the switch, the most orders of one UTC day, the most the world's cutroom-v2 attempts may have
 * cost in all (US dollars; the cap counts every attempt of the world), and how many attempts that ran the engine one Scroll may have.
 */
const libraryReelVariables = {
  KS_LIBRARY_REEL_ENABLED: z.enum(['0', '1']).default('0'),
  KS_LIBRARY_REEL_DAILY_CAP: z.coerce.number().int().min(0).max(1_000).default(0),
  KS_LIBRARY_REEL_SPEND_CAP_USD: z.coerce.number().min(0).max(100_000).default(0),
  KS_LIBRARY_REEL_TAKES: z.coerce.number().int().min(1).max(10).default(2),
};
const libraryReelVariableNames = Object.keys(libraryReelVariables);

const roomResidentAllowanceVariables = {
  KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE: allowanceRate(0.34),
  KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR: allowanceRate(2),
};

/**
 * API process configuration. Variables: `DATABASE_URL`, `PORT`, `KS_LISTEN_HOST` (default
 * `127.0.0.1`), `KS_DB_POOL_MAX` (default 10), `KS_DB_STATEMENT_TIMEOUT_MS` (default 15000),
 * `KS_BODY_LIMIT_BYTES` (default 65536), `KS_SHUTDOWN_GRACE_SECONDS` (default 20),
 * `KS_SCOPE_LOCK_TIMEOUT_MS` (default 5000, below the statement timeout), `KS_AUTH_ADAPTER`
 * (default `session`; `test-bearer` only with `NODE_ENV=test` and `KS_WORLD` `ci` or `local`),
 * `KS_SOCKET_AUTH_CACHE_MS` (default 30000, at most 30000), the sign-in variables of
 * {@link checkIdentitySettings}, plus the release identity variables of
 * {@link checkReleaseIdentity}. Throws one `ConfigurationError` listing every problem.
 */
export function readApiConfig(env: Environment): ApiConfig {
  const processCheck = checkEnvironment(
    z.object({
      ...databaseVariables,
      PORT: PortSchema,
      KS_MEDIA_ROOT: z.string().regex(/^\//).optional(),
      KS_LISTEN_HOST: z.string().min(1).default('127.0.0.1'),
      KS_DB_POOL_MAX: positiveInteger(10, 100),
      KS_BODY_LIMIT_BYTES: positiveInteger(65_536, 10 * 1024 * 1024),
      KS_SHUTDOWN_GRACE_SECONDS: positiveInteger(20, 300),
      KS_SCOPE_LOCK_TIMEOUT_MS: positiveInteger(5_000, 60_000),
      KS_AUTH_ADAPTER: z.enum(['session', 'test-bearer']).default('session'),
      KS_SOCKET_AUTH_CACHE_MS: z.coerce.number().int().min(0).max(30_000).default(30_000),
      KS_SUPPLY_CREATE_DAILY_CAP: supplyCreateCapVariable,
      KS_SUPPLY_PLANNER_CREATE_DAILY_CAP: supplyPlannerCapVariable,
      KS_SUPPLY_GROWTH_DAILY_CAP: supplyGrowthCapVariable,
      KS_SUPPLY_GROWTH_ENABLED: supplyGrowthEnabledVariable,
      KS_MADE_TO_ORDER_ENABLED: madeToOrderEnabledVariable,
      KS_LIVE_PICTURES_ENABLED: z.enum(['0', '1']).default('0'),
      KS_SUPPLY_ASK_DAILY_CAP: supplyAskDailyCapVariable,
      KS_SUPPLY_ASK_PERSON_DAILY_CAP: supplyAskPersonCapVariable,
      KS_SUPPLY_QUICK_ANSWER_DAILY_CAP: supplyQuickAnswerDailyCapVariable,
      KS_SUPPLY_QUICK_ANSWER_PERSON_DAILY_CAP: supplyQuickAnswerPersonCapVariable,
      KS_SUPPLY_SCENARIO_DAILY_CAP: supplyScenarioDailyCapVariable,
      KS_SUPPLY_SCENARIO_THREAD_DAILY_CAP: supplyScenarioThreadCapVariable,
      KS_REASONING_ROOM_ENABLED: z.enum(['0', '1']).default('0'),
      KS_ROOMS_STARS_PER_DAY: positiveInteger(ROOM_STARS_PER_DAY_DEFAULT, ROOM_STARS_PER_DAY_MAX),
      KS_ROOMS_PRIVATE_MAX_MEMBERS: positiveInteger(ROOM_PRIVATE_MEMBERS_DEFAULT, ROOM_PRIVATE_MEMBERS_MAX),
      KS_ROOMS_PRIVATE_PER_MAKER: positiveInteger(ROOM_PRIVATE_PER_MAKER_DEFAULT, ROOM_PRIVATE_PER_MAKER_MAX),
      KS_ROOMS_INVITE_LINK_DAYS: positiveInteger(7, 90),
      KS_MATCHMAKER_OPEN_AT: positiveInteger(2, 8),
      KS_MATCHMAKER_MAX_ENGINE_ROOMS: positiveInteger(3, 20),
      KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS: positiveInteger(30, 365),
      ...roomResidentAllowanceVariables,
      ...roomReelVariables,
      KS_COMPOSER_POLICY: composerPolicyVariable,
    }),
    pick(env, [
      'DATABASE_URL',
      'KS_DB_STATEMENT_TIMEOUT_MS',
      'PORT',
      'KS_MEDIA_ROOT',
      'KS_LISTEN_HOST',
      'KS_DB_POOL_MAX',
      'KS_BODY_LIMIT_BYTES',
      'KS_SHUTDOWN_GRACE_SECONDS',
      'KS_SCOPE_LOCK_TIMEOUT_MS',
      'KS_AUTH_ADAPTER',
      'KS_SOCKET_AUTH_CACHE_MS',
      'KS_SUPPLY_CREATE_DAILY_CAP',
      'KS_SUPPLY_PLANNER_CREATE_DAILY_CAP',
      'KS_SUPPLY_GROWTH_DAILY_CAP',
      'KS_SUPPLY_GROWTH_ENABLED',
      'KS_MADE_TO_ORDER_ENABLED',
      'KS_LIVE_PICTURES_ENABLED',
      'KS_SUPPLY_ASK_DAILY_CAP',
      'KS_SUPPLY_ASK_PERSON_DAILY_CAP',
      'KS_SUPPLY_QUICK_ANSWER_DAILY_CAP',
      'KS_SUPPLY_QUICK_ANSWER_PERSON_DAILY_CAP',
      'KS_SUPPLY_SCENARIO_DAILY_CAP',
      'KS_SUPPLY_SCENARIO_THREAD_DAILY_CAP',
      'KS_REASONING_ROOM_ENABLED',
      'KS_ROOMS_STARS_PER_DAY',
      'KS_ROOMS_PRIVATE_MAX_MEMBERS',
      'KS_ROOMS_PRIVATE_PER_MAKER',
      'KS_ROOMS_INVITE_LINK_DAYS',
      'KS_MATCHMAKER_OPEN_AT',
      'KS_MATCHMAKER_MAX_ENGINE_ROOMS',
      'KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS',
      ...Object.keys(roomResidentAllowanceVariables),
      ...roomReelVariableNames,
      'KS_COMPOSER_POLICY',
    ]),
  );
  const [release, parsed, identity, operatorAccounts] = combineChecks(
    checkReleaseIdentity(env),
    processCheck,
    checkIdentitySettings(
      env,
      { nodeEnv: env['NODE_ENV'] ?? 'development', world: env['KS_WORLD'] ?? '' },
      processCheck.ok ? processCheck.value.PORT : 0,
    ),
    checkOperatorAccounts(env, env['KS_WORLD'] ?? ''),
  );
  crossChecks([
    [
      parsed.KS_SCOPE_LOCK_TIMEOUT_MS >= parsed.KS_DB_STATEMENT_TIMEOUT_MS,
      'KS_SCOPE_LOCK_TIMEOUT_MS: must_be_below_statement_timeout',
    ],
    [parsed.KS_AUTH_ADAPTER === 'test-bearer' && release.nodeEnv !== 'test', 'KS_AUTH_ADAPTER: refused_outside_test'],
    [
      parsed.KS_LIVE_PICTURES_ENABLED === '1' && !LIVE_PICTURE_WORLDS.includes(release.world),
      'KS_LIVE_PICTURES_ENABLED: refused_in_this_world',
    ],
    [
      parsed.KS_AUTH_ADAPTER === 'test-bearer' && !TEST_ADAPTER_WORLDS.includes(release.world),
      'KS_AUTH_ADAPTER: refused_in_this_world',
    ],
  ]);
  return {
    ...release,
    database: databaseSettings(parsed, `knowscroll-api-${release.world}`, parsed.KS_DB_POOL_MAX),
    listen: { host: parsed.KS_LISTEN_HOST, port: parsed.PORT },
    bodyLimitBytes: parsed.KS_BODY_LIMIT_BYTES,
    shutdownGraceMs: parsed.KS_SHUTDOWN_GRACE_SECONDS * 1000,
    scopeLockTimeoutMs: parsed.KS_SCOPE_LOCK_TIMEOUT_MS,
    authAdapter: parsed.KS_AUTH_ADAPTER,
    socketAuthorisationCacheMs: parsed.KS_SOCKET_AUTH_CACHE_MS,
    identity,
    operatorAccounts,
    supplyCreateDailyCap: supplyCreateDailyCap(parsed.KS_SUPPLY_CREATE_DAILY_CAP, release.world),
    supplyPlannerCreateDailyCap: parsed.KS_SUPPLY_PLANNER_CREATE_DAILY_CAP,
    supplyGrowthDailyCap: parsed.KS_SUPPLY_GROWTH_DAILY_CAP,
    supplyGrowthEnabled: parsed.KS_SUPPLY_GROWTH_ENABLED === '1',
    madeToOrderEnabled: parsed.KS_MADE_TO_ORDER_ENABLED === '1',
    livePicturesEnabled: parsed.KS_LIVE_PICTURES_ENABLED === '1',
    supplyAskDailyCap: supplyCreateDailyCap(parsed.KS_SUPPLY_ASK_DAILY_CAP, release.world),
    supplyAskPersonDailyCap: parsed.KS_SUPPLY_ASK_PERSON_DAILY_CAP,
    supplyQuickAnswerDailyCap: supplyCreateDailyCap(parsed.KS_SUPPLY_QUICK_ANSWER_DAILY_CAP, release.world),
    supplyQuickAnswerPersonDailyCap: parsed.KS_SUPPLY_QUICK_ANSWER_PERSON_DAILY_CAP,
    supplyScenarioDailyCap: supplyCreateDailyCap(parsed.KS_SUPPLY_SCENARIO_DAILY_CAP, release.world),
    supplyScenarioThreadDailyCap: parsed.KS_SUPPLY_SCENARIO_THREAD_DAILY_CAP,
    roomResidentsEnabled: parsed.KS_REASONING_ROOM_ENABLED === '1',
    roomStarsPerDay: parsed.KS_ROOMS_STARS_PER_DAY,
    privateRooms: { maxMembers: parsed.KS_ROOMS_PRIVATE_MAX_MEMBERS, perMaker: parsed.KS_ROOMS_PRIVATE_PER_MAKER },
    roomInviteLinkDays: parsed.KS_ROOMS_INVITE_LINK_DAYS,
    matchmakerOpenAt: parsed.KS_MATCHMAKER_OPEN_AT,
    matchmakerMaxEngineRooms: parsed.KS_MATCHMAKER_MAX_ENGINE_ROOMS,
    matchmakerDeclineCooldownDays: parsed.KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS,
    roomReel: roomReelSettings(parsed),
    roomResidentAllowance: {
      perMessage: parsed.KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE,
      perPersonHour: parsed.KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR,
    },
    composerPolicy: parsed.KS_COMPOSER_POLICY,
    ...(parsed.KS_MEDIA_ROOT === undefined ? {} : { mediaRoot: parsed.KS_MEDIA_ROOT }),
  };
}

const loopbackHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * `KS_PUBLIC_ORIGIN`: a bare `http(s)://host[:port]` origin. Production requires HTTPS, except on a
 * loopback host (the release smoke test runs the production build on 127.0.0.1); elsewhere it
 * defaults to `http://127.0.0.1:<PORT>`.
 */
function checkPublicOrigin(
  value: string | undefined,
  nodeEnv: string,
  port: number,
): { readonly origin?: string; readonly problem?: string } {
  if (value === undefined || value === '') {
    return nodeEnv === 'production'
      ? { problem: 'KS_PUBLIC_ORIGIN: missing_or_wrong_type' }
      : { origin: `http://127.0.0.1:${port}` };
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { problem: 'KS_PUBLIC_ORIGIN: invalid_format' };
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== value.replace(/\/$/, ''))
    return { problem: 'KS_PUBLIC_ORIGIN: invalid_format' };
  if (nodeEnv === 'production' && url.protocol !== 'https:' && !loopbackHosts.has(url.hostname))
    return { problem: 'KS_PUBLIC_ORIGIN: https_required' };
  return { origin: url.origin };
}

/**
 * The API's sign-in variables (D-007, D-022), checked together so every problem is reported:
 * - `KS_PUBLIC_ORIGIN` (see {@link checkPublicOrigin});
 * - `KS_MAIL_SENDER` (default `agentmail`): `agentmail` needs `AGENTMAIL_API_KEY` and
 *   `AGENTMAIL_INBOX_ID` (credentials), takes `AGENTMAIL_TIMEOUT_MS` (default 10000, at most
 *   30000) and, outside production only, `AGENTMAIL_BASE_URL`; `fixture` (with an optional
 *   `KS_FIXTURE_MAIL_FILE`) is refused unless `NODE_ENV=test` in a `ci` or `local` world;
 * - `KS_ALLOW_OPERATOR_SIGN_IN`: unset, or exactly `1`, and then only in an allow-listed world
 *   (`dev`, `stage`, `ci`, `local`) with a valid `KS_OPERATOR_SIGN_IN_PATTERN`;
 * - `KS_NATIVE_SIGN_IN_BINDING`: unset (off) or exactly `1`.
 * Production therefore cannot start without AgentMail fully configured.
 */
function checkIdentitySettings(
  env: Environment,
  release: { readonly nodeEnv: string; readonly world: string },
  port: number,
): Checked<IdentitySettings> {
  const problems: string[] = [];
  const origin = checkPublicOrigin(env['KS_PUBLIC_ORIGIN'], release.nodeEnv, port);
  if (origin.problem !== undefined) problems.push(origin.problem);
  const sender = env['KS_MAIL_SENDER'] ?? 'agentmail';
  let mail: MailSettings | undefined;
  if (sender === 'agentmail') {
    const parsed = checkEnvironment(
      z.object({
        AGENTMAIL_API_KEY: z.string().min(1),
        AGENTMAIL_INBOX_ID: z.string().min(1).max(320),
        AGENTMAIL_BASE_URL: z.url({ protocol: /^https?$/ }).optional(),
        AGENTMAIL_TIMEOUT_MS: positiveInteger(10_000, 30_000),
      }),
      pick(env, ['AGENTMAIL_API_KEY', 'AGENTMAIL_INBOX_ID', 'AGENTMAIL_BASE_URL', 'AGENTMAIL_TIMEOUT_MS']),
    );
    if (!parsed.ok) problems.push(...parsed.problems);
    else if (parsed.value.AGENTMAIL_BASE_URL !== undefined && release.nodeEnv === 'production')
      problems.push('AGENTMAIL_BASE_URL: refused_in_production');
    else
      mail = {
        sender: 'agentmail',
        apiKey: parsed.value.AGENTMAIL_API_KEY,
        inboxId: parsed.value.AGENTMAIL_INBOX_ID,
        baseUrl: (parsed.value.AGENTMAIL_BASE_URL ?? AGENTMAIL_BASE_URL).replace(/\/+$/, ''),
        timeoutMs: parsed.value.AGENTMAIL_TIMEOUT_MS,
      };
  } else if (sender === 'fixture') {
    if (release.nodeEnv !== 'test') problems.push('KS_MAIL_SENDER: refused_outside_test');
    else if (!TEST_ADAPTER_WORLDS.includes(release.world)) problems.push('KS_MAIL_SENDER: refused_in_this_world');
    else mail = { sender: 'fixture', outboxFile: env['KS_FIXTURE_MAIL_FILE'] || undefined };
  } else {
    problems.push('KS_MAIL_SENDER: not_allowed');
  }
  const operator = checkOperatorSignIn(env, release.world);
  problems.push(...operator.problems);
  const binding = env['KS_NATIVE_SIGN_IN_BINDING'];
  if (binding !== undefined && binding !== '' && binding !== '1')
    problems.push('KS_NATIVE_SIGN_IN_BINDING: not_allowed');
  if (problems.length > 0 || origin.origin === undefined || mail === undefined)
    return { ok: false, problems: problems.length > 0 ? problems : ['KS_PUBLIC_ORIGIN: invalid_format'] };
  return {
    ok: true,
    value: {
      publicOrigin: origin.origin,
      secureCookies: origin.origin.startsWith('https:'),
      mail,
      operatorSignIn: operator.pattern === undefined ? undefined : { pattern: operator.pattern },
      nativeSignInBinding: binding === '1',
    },
  };
}

const MAX_OPERATOR_ACCOUNTS = 20;

/**
 * Who may use the operator routes (`KS_OPERATOR_ACCOUNTS`, D-044): a comma-separated list of
 * addresses, each in the grammar of `KS_OPERATOR_SIGN_IN_PATTERN` (one address, at most one `*` in
 * the local part, lower case). A pattern with `*` is accepted only in `OPERATOR_WORLDS`; live takes
 * exact addresses only. Unset: on `dev` with operator sign-in enabled, the sign-in pattern (every
 * disposable test account may look); everywhere else nobody.
 */
function checkOperatorAccounts(env: Environment, world: string): Checked<readonly string[]> {
  const configured = env['KS_OPERATOR_ACCOUNTS'];
  if (configured === undefined || configured === '') {
    const pattern = env['KS_OPERATOR_SIGN_IN_PATTERN'];
    const signInOnDev = world === 'dev' && env['KS_ALLOW_OPERATOR_SIGN_IN'] === '1' && pattern;
    return { ok: true, value: signInOnDev ? [signInOnDev] : [] };
  }
  const entries = configured.split(',').map((entry) => entry.trim());
  if (entries.length > MAX_OPERATOR_ACCOUNTS || entries.some((entry) => operatorAddressMatcher(entry) === undefined))
    return { ok: false, problems: ['KS_OPERATOR_ACCOUNTS: invalid_format'] };
  if (entries.some((entry) => entry.includes('*')) && !OPERATOR_WORLDS.includes(world))
    return { ok: false, problems: ['KS_OPERATOR_ACCOUNTS: wildcard_refused_in_this_world'] };
  return { ok: true, value: entries };
}

/**
 * The operator sign-in switch (D-007, review m2/m3): `KS_ALLOW_OPERATOR_SIGN_IN` is unset or
 * exactly `1`; `1` is accepted only in an allow-listed world (`OPERATOR_WORLDS`: dev, stage, ci,
 * local; never live or any other name) and only with `KS_OPERATOR_SIGN_IN_PATTERN`, a
 * disposable-address pattern such as `*@test.knowscroll.space` (one `*` in the local part, a
 * literal domain).
 */
function checkOperatorSignIn(
  env: Environment,
  world: string,
): { readonly pattern?: string; readonly problems: readonly string[] } {
  const flag = env['KS_ALLOW_OPERATOR_SIGN_IN'];
  if (flag === undefined || flag === '') return { problems: [] };
  if (flag !== '1') return { problems: ['KS_ALLOW_OPERATOR_SIGN_IN: not_allowed'] };
  const problems: string[] = [];
  if (!OPERATOR_WORLDS.includes(world)) problems.push('KS_ALLOW_OPERATOR_SIGN_IN: refused_in_this_world');
  const pattern = env['KS_OPERATOR_SIGN_IN_PATTERN'];
  if (pattern === undefined || pattern === '') problems.push('KS_OPERATOR_SIGN_IN_PATTERN: missing_or_wrong_type');
  else if (operatorAddressMatcher(pattern) === undefined) problems.push('KS_OPERATOR_SIGN_IN_PATTERN: invalid_format');
  return problems.length > 0 || pattern === undefined ? { problems } : { pattern, problems };
}

/**
 * The operator sign-in command's configuration (`dist/operator.js`, D-007): `KS_WORLD`,
 * `DATABASE_URL`, `KS_PUBLIC_ORIGIN` (as for the API; required), `KS_DB_STATEMENT_TIMEOUT_MS`,
 * `KS_SCOPE_LOCK_TIMEOUT_MS`, `KS_ALLOW_OPERATOR_SIGN_IN` (exactly `1`) and
 * `KS_OPERATOR_SIGN_IN_PATTERN`. Refused in every world outside `OPERATOR_WORLDS` (live
 * included, whatever it is called). Throws one `ConfigurationError` listing every problem.
 */
export function readOperatorConfig(env: Environment): OperatorConfig {
  const [parsed] = combineChecks(
    checkEnvironment(
      z.object({
        KS_WORLD: WorldSchema,
        ...databaseVariables,
        KS_SCOPE_LOCK_TIMEOUT_MS: positiveInteger(5_000, 60_000),
      }),
      pick(env, ['KS_WORLD', 'DATABASE_URL', 'KS_DB_STATEMENT_TIMEOUT_MS', 'KS_SCOPE_LOCK_TIMEOUT_MS']),
    ),
  );
  const origin = checkPublicOrigin(env['KS_PUBLIC_ORIGIN'] ?? '', 'production', 0);
  const operator = checkOperatorSignIn(env, parsed.KS_WORLD);
  crossChecks([
    [!OPERATOR_WORLDS.includes(parsed.KS_WORLD), 'KS_WORLD: operator_sign_in_refused_in_this_world'],
    [env['KS_ALLOW_OPERATOR_SIGN_IN'] !== '1', 'KS_ALLOW_OPERATOR_SIGN_IN: not_enabled'],
    ...operator.problems
      .filter((problem) => !problem.startsWith('KS_ALLOW_OPERATOR_SIGN_IN'))
      .map((problem) => [true, problem] as const),
    [origin.problem !== undefined, origin.problem ?? ''],
    [
      parsed.KS_SCOPE_LOCK_TIMEOUT_MS >= parsed.KS_DB_STATEMENT_TIMEOUT_MS,
      'KS_SCOPE_LOCK_TIMEOUT_MS: must_be_below_statement_timeout',
    ],
  ]);
  return {
    world: parsed.KS_WORLD,
    database: databaseSettings(parsed, `knowscroll-operator-${parsed.KS_WORLD}`, 2),
    publicOrigin: origin.origin ?? '',
    scopeLockTimeoutMs: parsed.KS_SCOPE_LOCK_TIMEOUT_MS,
    pattern: operator.pattern ?? '',
  };
}

/**
 * The largest request timeout the model transport accepts (`KS_MINIMAX_REQUEST_TIMEOUT_MS`). A job that
 * chains requests must outlast this many of them, so its queue derives its claim time from it.
 */
export const MINIMAX_REQUEST_TIMEOUT_MAX_MS = 300_000;
/** The same ceiling for the Anthropic transport (`KS_ANTHROPIC_REQUEST_TIMEOUT_MS`): the queue claim and the orphan sweep are sized by it. */
export const ANTHROPIC_REQUEST_TIMEOUT_MAX_MS = 300_000;
/**
 * The bounds of a streamed call (D-485). The idle limit stays under undici's own 300 s wait between two chunks of a body, so our timer is the one
 * that fires; the ceiling is the most a streamed call may take in all. Only the live code writer streams, and it is never queued, so
 * `MINIMAX_REQUEST_TIMEOUT_MAX_MS`, which sizes every queue claim, does not change.
 */
export const STREAM_IDLE_TIMEOUT_MIN_MS = 10_000;
export const STREAM_IDLE_TIMEOUT_MAX_MS = 240_000;
export const STREAM_CEILING_MIN_MS = 60_000;
export const STREAM_CEILING_MAX_MS = 1_800_000;

/**
 * The shape the worker accepts for `ANTHROPIC_API_KEY` when the Sonnet writer is switched on: a Console key, `sk-ant-` and a body of
 * letters, digits, hyphens and underscores (the prefix is the `claude-api` documentation's; the body's length is not documented, so
 * only an empty or obviously short value is refused). An organisation admin key (`sk-ant-admin…`) is refused: it can manage the organisation, and this worker must never hold one. The playbook's check on the key file is the same.
 */
const ANTHROPIC_API_KEY_SHAPE = /^sk-ant-(?!admin)[A-Za-z0-9_-]{16,}$/u;

const reasoningVariables = z.object({
  KS_REASONING_PRODUCTION_ENABLED: z.enum(['0', '1']).default('0'),
  KS_REASONING_ROOM_ENABLED: z.enum(['0', '1']).default('0'),
  KS_REASONING_ROOM_GENERATION: positiveInteger(1, 2_147_483_647),
  KS_ROOMS_FEED_ENABLED: z.enum(['0', '1']).default('0'),
  KS_REASONING_PROVIDER: z.enum(['none', 'minimax']).default('none'),
  MINIMAX_API_KEY: z.string().optional(),
  KS_MINIMAX_MODEL: z.enum(MINIMAX_MODELS).default('MiniMax-M3.1-Flash'),
  // A reasoning model thinks before it answers: Scroll writer requests took up to 126 s, so a shorter
  // default would turn a healthy attempt into `unknown` (never resent) after the request left.
  KS_MINIMAX_REQUEST_TIMEOUT_MS: positiveInteger(240_000, MINIMAX_REQUEST_TIMEOUT_MAX_MS),
  // At least 1: a floor of 0 would switch the quota check off.
  KS_MINIMAX_QUOTA_FLOOR_PERCENT: z.coerce.number().int().min(1).max(100).default(25),
  // The Anthropic provider (#895): off by default in every world, and only the worker of a world whose switch is on is given the key.
  KS_SCROLL_WRITER_ANTHROPIC_ENABLED: z.enum(['0', '1']).default('0'),
  ANTHROPIC_API_KEY: z.string().optional(),
  KS_ANTHROPIC_MODEL: z.enum(ANTHROPIC_MODELS).default('claude-sonnet-5-5'),
  KS_ANTHROPIC_REQUEST_TIMEOUT_MS: positiveInteger(240_000, ANTHROPIC_REQUEST_TIMEOUT_MAX_MS),
  // The Sonnet writer arm and the picture judge each have a role cap of their own (they are separate role ids), so neither draws on
  // the MiniMax writer's. The writer's default covers a wave of 11 Scrolls and their repairs; the judge's is small on purpose.
  KS_REASONING_ANTHROPIC_WRITER_REQUESTS_PER_DAY: positiveInteger(150, 1_000_000),
  KS_REASONING_ANTHROPIC_WRITER_TOKENS_PER_DAY: positiveInteger(3_000_000, 1_000_000_000),
  KS_REASONING_PICTURE_JUDGE_REQUESTS_PER_DAY: positiveInteger(40, 1_000_000),
  KS_REASONING_PICTURE_JUDGE_TOKENS_PER_DAY: positiveInteger(400_000, 1_000_000_000),
  // The support repair's checker (D-484): MiniMax's library support check role unless the world says Sonnet. The Sonnet check has a role cap of its
  // own: a Scroll's check is four or five requests of about 10,000 tokens, so 120 requests a day cover about 25 takes and their rechecks.
  KS_SCROLL_SUPPORT_REPAIR_CHECKER: z.enum(['minimax', 'anthropic']).default('minimax'),
  // The support repair's off switch (D-487): on unless the world says off.
  KS_SCROLL_SUPPORT_REPAIR: z.enum(['on', 'off']).default('on'),
  KS_REASONING_SUPPORT_CHECK_REQUESTS_PER_DAY: positiveInteger(120, 1_000_000),
  KS_REASONING_SUPPORT_CHECK_TOKENS_PER_DAY: positiveInteger(1_200_000, 1_000_000_000),
  // The live code writer (MiniMax, #895, D-480) has no default: a world with no cap cannot run it. Both or neither.
  KS_REASONING_STORY_REQUESTS_PER_DAY: z.coerce.number().int().min(1).max(1_000_000).optional(),
  KS_REASONING_STORY_TOKENS_PER_DAY: z.coerce.number().int().min(1).max(1_000_000_000).optional(),
  KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY: z.coerce.number().int().min(1).max(1_000_000).optional(),
  KS_REASONING_LIVE_PICTURE_WRITER_TOKENS_PER_DAY: z.coerce.number().int().min(1).max(1_000_000_000).optional(),
  // The live code writer's answers are streamed (D-485): no byte for this long, or this long in all, and the call is `unknown` (never resent).
  KS_LIVE_PICTURE_WRITER_STREAM_IDLE_MS: z.coerce
    .number()
    .int()
    .min(STREAM_IDLE_TIMEOUT_MIN_MS)
    .max(STREAM_IDLE_TIMEOUT_MAX_MS)
    .default(120_000),
  KS_LIVE_PICTURE_WRITER_STREAM_CEILING_MS: z.coerce
    .number()
    .int()
    .min(STREAM_CEILING_MIN_MS)
    .max(STREAM_CEILING_MAX_MS)
    .default(900_000),
  KS_REASONING_GLOBAL_REQUESTS_PER_DAY: positiveInteger(300, 1_000_000),
  KS_REASONING_GLOBAL_TOKENS_PER_DAY: positiveInteger(3_000_000, 1_000_000_000),
  KS_REASONING_SCOPE_REQUESTS_PER_DAY: positiveInteger(60, 1_000_000),
  KS_REASONING_SCOPE_TOKENS_PER_DAY: positiveInteger(600_000, 1_000_000_000),
  // The production scope writes the whole library (about 70 writer requests, 1.4M tokens) and every
  // Create job after it, so it has its own, larger cap. The global and role caps still bound it.
  KS_REASONING_PRODUCTION_REQUESTS_PER_DAY: positiveInteger(200, 1_000_000),
  KS_REASONING_PRODUCTION_TOKENS_PER_DAY: positiveInteger(3_000_000, 1_000_000_000),
  // The rooms scope pays for residents answering on their own. Its own caps keep a busy room from reaching the
  // whole world's allowance; the global, role and ambient-share caps still bound it.
  KS_REASONING_ROOM_REQUESTS_PER_DAY: positiveInteger(100, 1_000_000),
  KS_REASONING_ROOM_TOKENS_PER_DAY: positiveInteger(1_000_000, 1_000_000_000),
  KS_REASONING_ROLE_REQUESTS_PER_DAY: positiveInteger(200, 1_000_000),
  KS_REASONING_ROLE_TOKENS_PER_DAY: positiveInteger(2_000_000, 1_000_000_000),
  // Background roles run because a person read or swiped, so they stop at half of the global and the
  // personal caps and the other half is always there for what the person asks for. 0 switches them
  // off; 100 keeps nothing back.
  KS_REASONING_BACKGROUND_SHARE_PERCENT: z.coerce.number().int().min(0).max(100).default(50),
  // Ambient roles (residents speaking on their own) stop at this share of the global cap, so the rest is always
  // there for what a person asks for. 0 switches them off; 100 keeps nothing back.
  KS_REASONING_AMBIENT_SHARE_PERCENT: z.coerce.number().int().min(0).max(100).default(30),
  KS_REASONING_MAX_REQUEST_BYTES: positiveInteger(262_144, 262_144),
  KS_REASONING_REQUEST_RETENTION_HOURS: positiveInteger(48, 720),
});

/** Nothing for two minutes is a dead call; the longest answers of the making took thirteen. */
const STORY_STREAM = { idleTimeoutMs: 120_000, ceilingMs: 900_000 } as const;

/**
 * Reasoning variables of the worker (blueprint §15; providers-and-secrets.md). `MINIMAX_API_KEY`
 * is required, and must be a token-plan key (`sk-cp-…`), only when `KS_REASONING_PROVIDER` is
 * `minimax`; `ANTHROPIC_API_KEY` is required, and must be a Console key (`sk-ant-…`), only when
 * `KS_SCROLL_WRITER_ANTHROPIC_ENABLED` is `1`. Neither is ever echoed in a problem.
 */
function reasoningSettings(parsed: z.infer<typeof reasoningVariables>): ReasoningSettings {
  const key = parsed.MINIMAX_API_KEY;
  const anthropicKey = parsed.ANTHROPIC_API_KEY;
  crossChecks([
    [
      parsed.KS_REASONING_PROVIDER === 'minimax' && (key === undefined || key === ''),
      'MINIMAX_API_KEY: missing_or_wrong_type',
    ],
    [
      parsed.KS_REASONING_PROVIDER === 'minimax' &&
        key !== undefined &&
        key !== '' &&
        !/^sk-cp-[A-Za-z0-9_-]{16,}$/.test(key),
      'MINIMAX_API_KEY: invalid_format',
    ],
    [
      (parsed.KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY === undefined) !==
        (parsed.KS_REASONING_LIVE_PICTURE_WRITER_TOKENS_PER_DAY === undefined),
      'KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY: set_both_or_neither_cap',
    ],
    [
      (parsed.KS_REASONING_STORY_REQUESTS_PER_DAY === undefined) !==
        (parsed.KS_REASONING_STORY_TOKENS_PER_DAY === undefined),
      'KS_REASONING_STORY_REQUESTS_PER_DAY: set_both_or_neither_cap',
    ],
    [
      parsed.KS_LIVE_PICTURE_WRITER_STREAM_CEILING_MS < parsed.KS_LIVE_PICTURE_WRITER_STREAM_IDLE_MS,
      'KS_LIVE_PICTURE_WRITER_STREAM_CEILING_MS: below_idle_timeout',
    ],
    [
      parsed.KS_SCROLL_WRITER_ANTHROPIC_ENABLED === '1' && (anthropicKey === undefined || anthropicKey === ''),
      'ANTHROPIC_API_KEY: missing_or_wrong_type',
    ],
    [
      parsed.KS_SCROLL_WRITER_ANTHROPIC_ENABLED === '1' &&
        anthropicKey !== undefined &&
        anthropicKey !== '' &&
        !ANTHROPIC_API_KEY_SHAPE.test(anthropicKey),
      'ANTHROPIC_API_KEY: invalid_format',
    ],
    [
      parsed.KS_SCROLL_SUPPORT_REPAIR_CHECKER === 'anthropic' && parsed.KS_SCROLL_WRITER_ANTHROPIC_ENABLED !== '1',
      'KS_SCROLL_SUPPORT_REPAIR_CHECKER: needs_anthropic_enabled',
    ],
  ]);
  return {
    provider: parsed.KS_REASONING_PROVIDER,
    supportRepairChecker: parsed.KS_SCROLL_SUPPORT_REPAIR_CHECKER,
    supportRepair: parsed.KS_SCROLL_SUPPORT_REPAIR,
    productionEnabled: parsed.KS_REASONING_PRODUCTION_ENABLED === '1',
    roomEnabled: parsed.KS_REASONING_ROOM_ENABLED === '1',
    roomGeneration: parsed.KS_REASONING_ROOM_GENERATION,
    roomFeedEnabled: parsed.KS_ROOMS_FEED_ENABLED === '1',
    ...(parsed.KS_REASONING_PROVIDER === 'minimax' && key !== undefined
      ? {
          minimax: {
            apiKey: key,
            model: parsed.KS_MINIMAX_MODEL,
            requestTimeoutMs: parsed.KS_MINIMAX_REQUEST_TIMEOUT_MS,
            quotaFloorPercent: parsed.KS_MINIMAX_QUOTA_FLOOR_PERCENT,
          },
        }
      : {}),
    ...(parsed.KS_SCROLL_WRITER_ANTHROPIC_ENABLED === '1' && anthropicKey !== undefined
      ? {
          anthropic: {
            apiKey: anthropicKey,
            model: parsed.KS_ANTHROPIC_MODEL,
            requestTimeoutMs: parsed.KS_ANTHROPIC_REQUEST_TIMEOUT_MS,
            writerCap: {
              requestsPerDay: parsed.KS_REASONING_ANTHROPIC_WRITER_REQUESTS_PER_DAY,
              tokensPerDay: parsed.KS_REASONING_ANTHROPIC_WRITER_TOKENS_PER_DAY,
            },
            judgeCap: {
              requestsPerDay: parsed.KS_REASONING_PICTURE_JUDGE_REQUESTS_PER_DAY,
              tokensPerDay: parsed.KS_REASONING_PICTURE_JUDGE_TOKENS_PER_DAY,
            },
            supportCheckCap: {
              requestsPerDay: parsed.KS_REASONING_SUPPORT_CHECK_REQUESTS_PER_DAY,
              tokensPerDay: parsed.KS_REASONING_SUPPORT_CHECK_TOKENS_PER_DAY,
            },
          },
        }
      : {}),
    ...(parsed.KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY !== undefined &&
    parsed.KS_REASONING_LIVE_PICTURE_WRITER_TOKENS_PER_DAY !== undefined
      ? {
          livePictureWriterCap: {
            requestsPerDay: parsed.KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY,
            tokensPerDay: parsed.KS_REASONING_LIVE_PICTURE_WRITER_TOKENS_PER_DAY,
          },
          livePictureWriterStream: {
            idleTimeoutMs: parsed.KS_LIVE_PICTURE_WRITER_STREAM_IDLE_MS,
            ceilingMs: parsed.KS_LIVE_PICTURE_WRITER_STREAM_CEILING_MS,
          },
        }
      : {}),
    ...(parsed.KS_REASONING_STORY_REQUESTS_PER_DAY !== undefined &&
    parsed.KS_REASONING_STORY_TOKENS_PER_DAY !== undefined
      ? {
          story: {
            cap: {
              requestsPerDay: parsed.KS_REASONING_STORY_REQUESTS_PER_DAY,
              tokensPerDay: parsed.KS_REASONING_STORY_TOKENS_PER_DAY,
            },
            stream: STORY_STREAM,
          },
        }
      : {}),
    caps: {
      global: {
        requestsPerDay: parsed.KS_REASONING_GLOBAL_REQUESTS_PER_DAY,
        tokensPerDay: parsed.KS_REASONING_GLOBAL_TOKENS_PER_DAY,
      },
      scope: {
        requestsPerDay: parsed.KS_REASONING_SCOPE_REQUESTS_PER_DAY,
        tokensPerDay: parsed.KS_REASONING_SCOPE_TOKENS_PER_DAY,
      },
      productionScope: {
        requestsPerDay: parsed.KS_REASONING_PRODUCTION_REQUESTS_PER_DAY,
        tokensPerDay: parsed.KS_REASONING_PRODUCTION_TOKENS_PER_DAY,
      },
      roomScope: {
        requestsPerDay: parsed.KS_REASONING_ROOM_REQUESTS_PER_DAY,
        tokensPerDay: parsed.KS_REASONING_ROOM_TOKENS_PER_DAY,
      },
      roleDefault: {
        requestsPerDay: parsed.KS_REASONING_ROLE_REQUESTS_PER_DAY,
        tokensPerDay: parsed.KS_REASONING_ROLE_TOKENS_PER_DAY,
      },
    },
    backgroundSharePercent: parsed.KS_REASONING_BACKGROUND_SHARE_PERCENT,
    ambientSharePercent: parsed.KS_REASONING_AMBIENT_SHARE_PERCENT,
    maxRequestBytes: parsed.KS_REASONING_MAX_REQUEST_BYTES,
    requestRetentionSeconds: parsed.KS_REASONING_REQUEST_RETENTION_HOURS * 3600,
  };
}

/**
 * The shape the worker accepts for `SERPER_API_KEY` when search is on. Serper's documentation does not say how a key looks, so this refuses
 * only what no key can be (an empty value, spaces, quotes, a value of the wrong size) and the playbook's check on the key file is the same.
 */
const SERPER_API_KEY_SHAPE = /^[A-Za-z0-9_-]{20,128}$/u;

/**
 * `KS_RESEARCH_SEARCH_ENABLED` (default `0`), `KS_RESEARCH_SEARCH_DAILY_CAP` (searches per UTC day, default 0, at most 500), `SERPER_API_KEY`
 * (required, and checked for shape, only when search is enabled) and `KS_SERPER_TIMEOUT_MS` (default 15000, at most 30000).
 */
const researchSearchVariables = z.object({
  KS_RESEARCH_SEARCH_ENABLED: z.enum(['0', '1']).default('0'),
  KS_RESEARCH_SEARCH_DAILY_CAP: z.coerce.number().int().min(0).max(500).default(0),
  SERPER_API_KEY: z.string().optional(),
  KS_SERPER_TIMEOUT_MS: positiveInteger(15_000, 30_000),
});

/** Search settings as the worker reads them; the key is never echoed in a problem. */
function researchSearchSettings(parsed: z.infer<typeof researchSearchVariables>): ResearchSearchSettings {
  const enabled = parsed.KS_RESEARCH_SEARCH_ENABLED === '1';
  const key = parsed.SERPER_API_KEY;
  crossChecks([
    [enabled && (key === undefined || key === ''), 'SERPER_API_KEY: missing_or_wrong_type'],
    [enabled && key !== undefined && key !== '' && !SERPER_API_KEY_SHAPE.test(key), 'SERPER_API_KEY: invalid_format'],
  ]);
  return {
    enabled,
    dailyCap: parsed.KS_RESEARCH_SEARCH_DAILY_CAP,
    ...(enabled && key !== undefined ? { serper: { apiKey: key, timeoutMs: parsed.KS_SERPER_TIMEOUT_MS } } : {}),
  };
}

/**
 * The content operator command's configuration (`dist/operator.js content import-editorial`, D-005):
 * `KS_WORLD`, `DATABASE_URL` and `KS_DB_STATEMENT_TIMEOUT_MS`. Refused in every world outside
 * `OPERATOR_WORLDS` (dev, stage, ci, local: live included, whatever it is called), like the
 * operator sign-in command. Throws one `ConfigurationError` listing every problem.
 */
export function readContentOperatorConfig(env: Environment): ContentOperatorConfig {
  const [parsed] = combineChecks(
    checkEnvironment(
      z.object({ KS_WORLD: WorldSchema, ...databaseVariables }),
      pick(env, ['KS_WORLD', 'DATABASE_URL', 'KS_DB_STATEMENT_TIMEOUT_MS']),
    ),
  );
  crossChecks([[!OPERATOR_WORLDS.includes(parsed.KS_WORLD), 'KS_WORLD: operator_command_refused_in_this_world']]);
  return {
    world: parsed.KS_WORLD,
    database: databaseSettings(parsed, `knowscroll-operator-content-${parsed.KS_WORLD}`, 2),
  };
}

/**
 * Worker process configuration. Variables: `DATABASE_URL`, `KS_DB_POOL_MAX` (default 5),
 * `KS_DB_STATEMENT_TIMEOUT_MS`, `KS_SHUTDOWN_GRACE_SECONDS` (default 20),
 * `KS_SCOPE_LOCK_TIMEOUT_MS` (default 5000, below the statement timeout), the reasoning variables
 * of `reasoningVariables` (`KS_REASONING_PROVIDER` default `none`; `MINIMAX_API_KEY` only with
 * `minimax`; caps, model, timeouts and protected-request limits with defaults), plus the release
 * identity variables. Throws one `ConfigurationError` listing every problem.
 */
export function readWorkerConfig(env: Environment): WorkerConfig {
  const [release, parsed, reasoning, search] = combineChecks(
    checkReleaseIdentity(env),
    checkEnvironment(
      z.object({
        ...databaseVariables,
        KS_PLANNER_ENABLED: z.enum(['0', '1']).optional(),
        KS_CARTOGRAPHER_ENABLED: z.enum(['0', '1']).default('0'),
        KS_JEV_ENABLED: z.enum(['0', '1']).default('0'),
        KS_COMPOSER_POLICY: composerPolicyVariable,
        KS_SUPPLY_CREATE_DAILY_CAP: supplyCreateCapVariable,
        KS_SUPPLY_PLANNER_CREATE_DAILY_CAP: supplyPlannerCapVariable,
        KS_SUPPLY_GROWTH_DAILY_CAP: supplyGrowthCapVariable,
        KS_SUPPLY_GROWTH_ENABLED: supplyGrowthEnabledVariable,
        KS_MADE_TO_ORDER_ENABLED: madeToOrderEnabledVariable,
        KS_SUPPLY_GAP_DEPTH_TARGET: supplyGapDepthTargetVariable,
        KS_SUPPLY_GAP_MAX_ROUNDS: supplyGapMaxRoundsVariable,
        KS_TOPIC_GROWTH_ENABLED: topicGrowthEnabledVariable,
        KS_TOPIC_GROWTH_MAX_PER_SYSTEM: topicGrowthMaxPerSystemVariable,
        KS_SUPPLY_ASK_DAILY_CAP: supplyAskDailyCapVariable,
        KS_SUPPLY_ASK_PERSON_DAILY_CAP: supplyAskPersonCapVariable,
        KS_SUPPLY_QUICK_ANSWER_DAILY_CAP: supplyQuickAnswerDailyCapVariable,
        KS_SUPPLY_QUICK_ANSWER_PERSON_DAILY_CAP: supplyQuickAnswerPersonCapVariable,
        KS_SCROLL_PRODUCTION_GENERATION: positiveInteger(1, 2_147_483_647),
        ...contentAutoReleaseVariables,
        KS_ROOMS_STARS_PER_DAY: positiveInteger(ROOM_STARS_PER_DAY_DEFAULT, ROOM_STARS_PER_DAY_MAX),
        ...roomResidentAllowanceVariables,
        KS_ROOMS_SCENE_QUIET_MINUTES: positiveInteger(5, 1_440),
        KS_ROOMS_SCENE_EVERY_MINUTES: positiveInteger(15, 1_440),
        KS_MATCHMAKER_MIN_GROUP: positiveInteger(4, 20),
        KS_MATCHMAKER_MAX_GROUP: positiveInteger(8, 20),
        KS_MATCHMAKER_MAX_ENGINE_ROOMS: positiveInteger(3, 20),
        KS_MATCHMAKER_OPEN_AT: positiveInteger(2, 8),
        KS_MATCHMAKER_INVITE_DAYS: positiveInteger(3, 30),
        KS_MATCHMAKER_ROOMS_PER_NIGHT: positiveInteger(5, 100),
        KS_ROOMS_RESTING_DELETE_DAYS: positiveInteger(60, 3650),
        ...roomReelVariables,
        ...libraryReelVariables,
        KS_REELS_PUBLISH_UNAPPROVED: reelsPublishUnapprovedVariable,
        KS_CUTROOM_V2_URL: cutroomV2UrlVariable.optional(),
        KS_CUTROOM_V2_TOKEN: cutroomV2TokenVariable.optional(),
        KS_MEDIA_ROOT: z.string().regex(/^\//).optional(),
        KS_FFPROBE_PATH: z.string().regex(/^\//).default('/usr/bin/ffprobe'),
        KS_DB_POOL_MAX: positiveInteger(5, 100),
        KS_SHUTDOWN_GRACE_SECONDS: positiveInteger(20, 300),
        KS_SCOPE_LOCK_TIMEOUT_MS: positiveInteger(5_000, 60_000),
      }),
      pick(env, [
        'KS_PLANNER_ENABLED',
        'KS_CARTOGRAPHER_ENABLED',
        'KS_JEV_ENABLED',
        'KS_COMPOSER_POLICY',
        'KS_SUPPLY_CREATE_DAILY_CAP',
        'KS_SUPPLY_PLANNER_CREATE_DAILY_CAP',
        'KS_SUPPLY_GROWTH_DAILY_CAP',
        'KS_SUPPLY_GROWTH_ENABLED',
        'KS_MADE_TO_ORDER_ENABLED',
        'KS_SUPPLY_GAP_DEPTH_TARGET',
        'KS_SUPPLY_GAP_MAX_ROUNDS',
        'KS_TOPIC_GROWTH_ENABLED',
        'KS_TOPIC_GROWTH_MAX_PER_SYSTEM',
        'KS_SUPPLY_ASK_DAILY_CAP',
        'KS_SUPPLY_ASK_PERSON_DAILY_CAP',
        'KS_SUPPLY_QUICK_ANSWER_DAILY_CAP',
        'KS_SUPPLY_QUICK_ANSWER_PERSON_DAILY_CAP',
        'KS_SCROLL_PRODUCTION_GENERATION',
        'KS_CONTENT_AUTO_RELEASE_ENABLED',
        'KS_CONTENT_AUTO_RELEASE_DAILY_CAP',
        'KS_ROOMS_STARS_PER_DAY',
        ...Object.keys(roomResidentAllowanceVariables),
        'KS_ROOMS_SCENE_QUIET_MINUTES',
        'KS_ROOMS_SCENE_EVERY_MINUTES',
        'KS_MATCHMAKER_MIN_GROUP',
        'KS_MATCHMAKER_MAX_GROUP',
        'KS_MATCHMAKER_MAX_ENGINE_ROOMS',
        'KS_MATCHMAKER_OPEN_AT',
        'KS_MATCHMAKER_INVITE_DAYS',
        'KS_MATCHMAKER_ROOMS_PER_NIGHT',
        'KS_ROOMS_RESTING_DELETE_DAYS',
        ...roomReelVariableNames,
        ...libraryReelVariableNames,
        'KS_REELS_PUBLISH_UNAPPROVED',
        'KS_CUTROOM_V2_URL',
        'KS_CUTROOM_V2_TOKEN',
        'KS_MEDIA_ROOT',
        'KS_FFPROBE_PATH',
        'DATABASE_URL',
        'KS_DB_STATEMENT_TIMEOUT_MS',
        'KS_DB_POOL_MAX',
        'KS_SHUTDOWN_GRACE_SECONDS',
        'KS_SCOPE_LOCK_TIMEOUT_MS',
      ]),
    ),
    checkEnvironment(reasoningVariables, pick(env, Object.keys(reasoningVariables.shape))),
    checkEnvironment(researchSearchVariables, pick(env, Object.keys(researchSearchVariables.shape))),
  );
  const storyStills = storyStillsOf(env);
  crossChecks([
    // A story needs its pictures seen, so a budget for stories without the fonts is a mistake and not a smaller setting.
    [
      reasoning.KS_REASONING_STORY_REQUESTS_PER_DAY !== undefined && storyStills === undefined,
      'KS_LIVE_PICTURE_FONT_DIR: missing',
    ],
    [
      parsed.KS_SCOPE_LOCK_TIMEOUT_MS >= parsed.KS_DB_STATEMENT_TIMEOUT_MS,
      'KS_SCOPE_LOCK_TIMEOUT_MS: must_be_below_statement_timeout',
    ],
    [parsed.KS_MATCHMAKER_MIN_GROUP < 2, 'KS_MATCHMAKER_MIN_GROUP: must_be_at_least_two'],
    [
      parsed.KS_MATCHMAKER_MIN_GROUP > parsed.KS_MATCHMAKER_MAX_GROUP,
      'KS_MATCHMAKER_MIN_GROUP: must_not_exceed_max_group',
    ],
    [
      // Reported once: a group below two is already refused above.
      parsed.KS_MATCHMAKER_MIN_GROUP >= 2 && parsed.KS_MATCHMAKER_OPEN_AT > parsed.KS_MATCHMAKER_MIN_GROUP,
      'KS_MATCHMAKER_OPEN_AT: must_not_exceed_min_group',
    ],
    // The engine is reached only with both its address and its token, and only in the worlds that may order a Reel (D-464).
    [
      (parsed.KS_CUTROOM_V2_URL === undefined) !== (parsed.KS_CUTROOM_V2_TOKEN === undefined),
      'KS_CUTROOM_V2_URL: needs_the_token_too',
    ],
    [
      parsed.KS_CUTROOM_V2_URL !== undefined && !OPERATOR_WORLDS.includes(release.world),
      'KS_CUTROOM_V2_URL: refused_in_this_world',
    ],
    [
      parsed.KS_CUTROOM_V2_URL !== undefined && parsed.KS_MEDIA_ROOT === undefined,
      'KS_MEDIA_ROOT: missing_or_wrong_type',
    ],
    [
      parsed.KS_ROOMS_REEL_ENABLED === '1' && parsed.KS_CUTROOM_V2_URL === undefined,
      'KS_ROOMS_REEL_ENABLED: needs_cutroom_v2',
    ],
    [
      parsed.KS_LIBRARY_REEL_ENABLED === '1' && parsed.KS_CUTROOM_V2_URL === undefined,
      'KS_LIBRARY_REEL_ENABLED: needs_cutroom_v2',
    ],
  ]);
  return {
    ...release,
    plannerEnabled: (parsed.KS_PLANNER_ENABLED ?? (release.world === 'local' ? '1' : '0')) === '1',
    cartographerEnabled: parsed.KS_CARTOGRAPHER_ENABLED === '1',
    jevEnabled: parsed.KS_JEV_ENABLED === '1',
    composerPolicy: parsed.KS_COMPOSER_POLICY,
    supplyCreateDailyCap: supplyCreateDailyCap(parsed.KS_SUPPLY_CREATE_DAILY_CAP, release.world),
    supplyPlannerCreateDailyCap: parsed.KS_SUPPLY_PLANNER_CREATE_DAILY_CAP,
    supplyGrowthDailyCap: parsed.KS_SUPPLY_GROWTH_DAILY_CAP,
    supplyGrowthEnabled: parsed.KS_SUPPLY_GROWTH_ENABLED === '1',
    madeToOrderEnabled: parsed.KS_MADE_TO_ORDER_ENABLED === '1',
    supplyGapDepthTarget: parsed.KS_SUPPLY_GAP_DEPTH_TARGET,
    supplyGapMaxRounds: parsed.KS_SUPPLY_GAP_MAX_ROUNDS,
    topicGrowthEnabled: parsed.KS_TOPIC_GROWTH_ENABLED === '1',
    topicGrowthMaxPerSystem: parsed.KS_TOPIC_GROWTH_MAX_PER_SYSTEM,
    supplyAskDailyCap: supplyCreateDailyCap(parsed.KS_SUPPLY_ASK_DAILY_CAP, release.world),
    supplyAskPersonDailyCap: parsed.KS_SUPPLY_ASK_PERSON_DAILY_CAP,
    supplyQuickAnswerDailyCap: supplyCreateDailyCap(parsed.KS_SUPPLY_QUICK_ANSWER_DAILY_CAP, release.world),
    supplyQuickAnswerPersonDailyCap: parsed.KS_SUPPLY_QUICK_ANSWER_PERSON_DAILY_CAP,
    scrollProductionGeneration: parsed.KS_SCROLL_PRODUCTION_GENERATION,
    ...(storyStills === undefined ? {} : { storyStills }),
    contentAutoRelease: {
      enabled: parsed.KS_CONTENT_AUTO_RELEASE_ENABLED === '1',
      dailyCap: parsed.KS_CONTENT_AUTO_RELEASE_DAILY_CAP,
    },
    roomStarsPerDay: parsed.KS_ROOMS_STARS_PER_DAY,
    roomResidentAllowance: {
      perMessage: parsed.KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE,
      perPersonHour: parsed.KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR,
    },
    roomScene: { quietMinutes: parsed.KS_ROOMS_SCENE_QUIET_MINUTES, everyMinutes: parsed.KS_ROOMS_SCENE_EVERY_MINUTES },
    matchmaker: {
      minGroup: parsed.KS_MATCHMAKER_MIN_GROUP,
      maxGroup: parsed.KS_MATCHMAKER_MAX_GROUP,
      maxEngineRooms: parsed.KS_MATCHMAKER_MAX_ENGINE_ROOMS,
      openAt: parsed.KS_MATCHMAKER_OPEN_AT,
      inviteDays: parsed.KS_MATCHMAKER_INVITE_DAYS,
      roomsPerNight: parsed.KS_MATCHMAKER_ROOMS_PER_NIGHT,
    },
    roomRestingDeleteDays: parsed.KS_ROOMS_RESTING_DELETE_DAYS,
    roomReel: roomReelSettings(parsed),
    libraryReel: {
      enabled: parsed.KS_LIBRARY_REEL_ENABLED === '1',
      dailyCap: parsed.KS_LIBRARY_REEL_DAILY_CAP,
      spendCapUsd: parsed.KS_LIBRARY_REEL_SPEND_CAP_USD,
      takes: parsed.KS_LIBRARY_REEL_TAKES,
    },
    ...(parsed.KS_CUTROOM_V2_URL === undefined ||
    parsed.KS_CUTROOM_V2_TOKEN === undefined ||
    parsed.KS_MEDIA_ROOT === undefined
      ? {}
      : {
          cutroomV2: {
            origin: parsed.KS_CUTROOM_V2_URL,
            token: parsed.KS_CUTROOM_V2_TOKEN,
            mediaRoot: parsed.KS_MEDIA_ROOT,
            ffprobePath: parsed.KS_FFPROBE_PATH,
            publishUnapproved: parsed.KS_REELS_PUBLISH_UNAPPROVED === '1',
          },
        }),
    database: databaseSettings(parsed, `knowscroll-worker-${release.world}`, parsed.KS_DB_POOL_MAX),
    shutdownGraceMs: parsed.KS_SHUTDOWN_GRACE_SECONDS * 1000,
    scopeLockTimeoutMs: parsed.KS_SCOPE_LOCK_TIMEOUT_MS,
    reasoning: reasoningSettings(reasoning),
    researchSearch: researchSearchSettings(search),
  };
}

/**
 * The release policy's switch and cap as this shell's environment says them (D-418), read as the worker reads them. The operator's
 * `content policy status` prints it so the operator sees what a worker started from the same environment file would do; it changes nothing.
 * Throws one `ConfigurationError` listing every problem.
 */
export function readContentAutoReleaseSettings(env: Environment): ContentAutoReleaseSettings {
  const [parsed] = combineChecks(
    checkEnvironment(
      z.object(contentAutoReleaseVariables),
      pick(env, ['KS_CONTENT_AUTO_RELEASE_ENABLED', 'KS_CONTENT_AUTO_RELEASE_DAILY_CAP']),
    ),
  );
  return {
    enabled: parsed.KS_CONTENT_AUTO_RELEASE_ENABLED === '1',
    dailyCap: parsed.KS_CONTENT_AUTO_RELEASE_DAILY_CAP,
  };
}

/**
 * Worker operator command configuration (`node dist/operator.js …` in the worker release tree,
 * run from a server shell with the world's environment): `KS_WORLD` (required), `DATABASE_URL` and
 * `KS_DB_STATEMENT_TIMEOUT_MS` (default 30000). Throws one `ConfigurationError` listing every
 * problem. (The API tree's own `dist/operator.js` is `readOperatorConfig`.)
 */
export function readWorkerOperatorConfig(env: Environment): WorkerOperatorConfig {
  const [parsed] = combineChecks(
    checkEnvironment(
      z.object({
        KS_WORLD: WorldSchema,
        DATABASE_URL: PostgresUrlSchema,
        KS_DB_STATEMENT_TIMEOUT_MS: positiveInteger(30_000, 600_000),
      }),
      pick(env, ['KS_WORLD', 'DATABASE_URL', 'KS_DB_STATEMENT_TIMEOUT_MS']),
    ),
  );
  return { world: parsed.KS_WORLD, database: databaseSettings(parsed, `knowscroll-operator-${parsed.KS_WORLD}`, 2) };
}

/**
 * Dry-run command configuration: the worker operator's (`KS_WORLD`, `DATABASE_URL`, `KS_DB_STATEMENT_TIMEOUT_MS`) and the
 * switches `KS_CARTOGRAPHER_ENABLED` (default 0) and `KS_PLANNER_ENABLED` (default 1 in `local`, else 0), read exactly as the
 * worker reads them, so the report says what a real run would meet. Throws one `ConfigurationError` listing every problem.
 */
export function readDryRunOperatorConfig(env: Environment): DryRunOperatorConfig {
  const base = readWorkerOperatorConfig(env);
  const [parsed] = combineChecks(
    checkEnvironment(
      z.object({
        KS_PLANNER_ENABLED: z.enum(['0', '1']).optional(),
        KS_CARTOGRAPHER_ENABLED: z.enum(['0', '1']).default('0'),
      }),
      pick(env, ['KS_PLANNER_ENABLED', 'KS_CARTOGRAPHER_ENABLED']),
    ),
  );
  return {
    ...base,
    cartographerEnabled: parsed.KS_CARTOGRAPHER_ENABLED === '1',
    plannerEnabled: (parsed.KS_PLANNER_ENABLED ?? (base.world === 'local' ? '1' : '0')) === '1',
    scopeLockTimeoutMs: 5_000,
  };
}

/**
 * Migration command configuration: `KS_WORLD` (required), `DATABASE_URL` and
 * `KS_DB_STATEMENT_TIMEOUT_MS` (default 15 minutes). Throws one `ConfigurationError` listing
 * every problem.
 */
export function readMigrateConfig(env: Environment): MigrateConfig {
  const [parsed] = combineChecks(
    checkEnvironment(
      z.object({
        KS_WORLD: WorldSchema,
        DATABASE_URL: PostgresUrlSchema,
        KS_DB_STATEMENT_TIMEOUT_MS: positiveInteger(900_000, 3_600_000),
      }),
      pick(env, ['KS_WORLD', 'DATABASE_URL', 'KS_DB_STATEMENT_TIMEOUT_MS']),
    ),
  );
  return {
    world: parsed.KS_WORLD,
    database: databaseSettings(parsed, `knowscroll-migrate-${parsed.KS_WORLD}`, 2),
    // Read leniently: the worker validates these settings and refuses a bad one, and a typo in a setting of the worker must not stop a deploy.
    pageSearch: env['KS_RESEARCH_SEARCH_ENABLED'] === '1' && Number(env['KS_RESEARCH_SEARCH_DAILY_CAP']) > 0,
  };
}

function pick(env: Environment, names: readonly string[]): Record<string, string | undefined> {
  return Object.fromEntries(names.map((name) => [name, env[name]]));
}

/** Worker operator only: the API never reads or holds the Cutroom origin/artifact root. */
export function readMediaImportConfig(env: Environment) {
  const base = readWorkerOperatorConfig(env);
  crossChecks([[!OPERATOR_WORLDS.includes(base.world), 'KS_WORLD: operator_command_refused_in_this_world']]);
  const [parsed] = combineChecks(
    checkEnvironment(
      z.object({
        KS_MEDIA_ROOT: z.string().regex(/^\//),
        KS_CUTROOM_ARTIFACT_ROOT: z.string().regex(/^\//),
        KS_CUTROOM_ORIGIN: z
          .string()
          .url()
          .refine((value) => {
            const url = new URL(value);
            return (
              url.protocol === 'http:' &&
              ['127.0.0.1', '[::1]'].includes(url.hostname) &&
              url.pathname === '/' &&
              !url.username &&
              !url.password &&
              !url.search &&
              !url.hash
            );
          }),
        KS_FFPROBE_PATH: z.string().regex(/^\//).default('/usr/bin/ffprobe'),
      }),
      pick(env, ['KS_MEDIA_ROOT', 'KS_CUTROOM_ARTIFACT_ROOT', 'KS_CUTROOM_ORIGIN', 'KS_FFPROBE_PATH']),
    ),
  );
  return {
    ...base,
    mediaRoot: parsed.KS_MEDIA_ROOT,
    cutroomOrigin: parsed.KS_CUTROOM_ORIGIN,
    cutroomArtifactRoot: parsed.KS_CUTROOM_ARTIFACT_ROOT,
    ffprobePath: parsed.KS_FFPROBE_PATH,
  };
}

/**
 * The rooms operator's settings (`dist/operator.js rooms feed`, D-248): the world and database, and the rooms scope's
 * harness settings.
 */
export interface RoomOperatorConfig extends ContentOperatorConfig {
  readonly scopeLockTimeoutMs: number;
  readonly reasoning: ReasoningSettings;
  /** What the room's residents may spend, read as the worker reads it: a look that posts a find is bound by the same allowance. */
  readonly roomResidentAllowance: { readonly perMessage: number; readonly perPersonHour: number };
}

/** Refuses worlds outside the content operator allowlist before composing a provider or database. */
export function readRoomOperatorConfig(env: Environment): RoomOperatorConfig {
  const content = readContentOperatorConfig(env);
  const [scope, reasoning] = combineChecks(
    checkEnvironment(
      z.object({
        KS_SCOPE_LOCK_TIMEOUT_MS: positiveInteger(5_000, 60_000),
        ...roomResidentAllowanceVariables,
      }),
      pick(env, ['KS_SCOPE_LOCK_TIMEOUT_MS', ...Object.keys(roomResidentAllowanceVariables)]),
    ),
    checkEnvironment(reasoningVariables, pick(env, Object.keys(reasoningVariables.shape))),
  );
  crossChecks([
    [
      scope.KS_SCOPE_LOCK_TIMEOUT_MS >= content.database.statementTimeoutMs,
      'KS_SCOPE_LOCK_TIMEOUT_MS: must_be_below_statement_timeout',
    ],
  ]);
  return {
    ...content,
    scopeLockTimeoutMs: scope.KS_SCOPE_LOCK_TIMEOUT_MS,
    reasoning: reasoningSettings(reasoning),
    roomResidentAllowance: {
      perMessage: scope.KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE,
      perPersonHour: scope.KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR,
    },
  };
}

/** What the operator's topic growth commands read besides the world and the database (D-422). */
export interface TopicGrowthOperatorConfig {
  readonly topicGrowthMaxPerSystem: number;
}

/** `KS_TOPIC_GROWTH_MAX_PER_SYSTEM` for the operator's `content propose-topic`: the one size limit, read as the worker reads it. */
export function readTopicGrowthOperatorConfig(env: Environment): TopicGrowthOperatorConfig {
  const [parsed] = combineChecks(
    checkEnvironment(
      z.object({ KS_TOPIC_GROWTH_MAX_PER_SYSTEM: topicGrowthMaxPerSystemVariable }),
      pick(env, ['KS_TOPIC_GROWTH_MAX_PER_SYSTEM']),
    ),
  );
  return { topicGrowthMaxPerSystem: parsed.KS_TOPIC_GROWTH_MAX_PER_SYSTEM };
}

/**
 * What the operator's `content find-pages` reads besides the world and the database (#895): the search switch, the daily cap and, when
 * search is on, the key, exactly as the worker reads them. Throws one `ConfigurationError` listing every problem.
 */
export function readResearchSearchOperatorConfig(env: Environment): ResearchSearchSettings {
  const [parsed] = combineChecks(
    checkEnvironment(researchSearchVariables, pick(env, Object.keys(researchSearchVariables.shape))),
  );
  return researchSearchSettings(parsed);
}

/** The bounded, nonpersonal Scroll operator's validated world, database and harness settings. */
export interface ScrollProductionOperatorConfig extends ContentOperatorConfig {
  readonly scopeLockTimeoutMs: number;
  readonly productionGeneration: number;
  readonly reasoning: ReasoningSettings;
}

/**
 * Refuses worlds outside the content operator allowlist before composing a provider or database.
 * Reads the same reasoning caps/transport settings as the worker; defaults never enable spending.
 */
export function readScrollProductionOperatorConfig(env: Environment): ScrollProductionOperatorConfig {
  const content = readContentOperatorConfig(env);
  const [scope, reasoning] = combineChecks(
    checkEnvironment(
      z.object({
        KS_SCOPE_LOCK_TIMEOUT_MS: positiveInteger(5_000, 60_000),
        KS_SCROLL_PRODUCTION_GENERATION: positiveInteger(1, 2_147_483_647),
      }),
      pick(env, ['KS_SCOPE_LOCK_TIMEOUT_MS', 'KS_SCROLL_PRODUCTION_GENERATION']),
    ),
    checkEnvironment(reasoningVariables, pick(env, Object.keys(reasoningVariables.shape))),
  );
  crossChecks([
    [
      scope.KS_SCOPE_LOCK_TIMEOUT_MS >= content.database.statementTimeoutMs,
      'KS_SCOPE_LOCK_TIMEOUT_MS: must_be_below_statement_timeout',
    ],
  ]);
  return {
    ...content,
    scopeLockTimeoutMs: scope.KS_SCOPE_LOCK_TIMEOUT_MS,
    productionGeneration: scope.KS_SCROLL_PRODUCTION_GENERATION,
    reasoning: reasoningSettings(reasoning),
  };
}

/**
 * Where the live code generator finds Chrome and the frame (`content live-picture make`, #895, D-480): the Chrome to drive
 * (`KS_LIVE_PICTURE_CHROME_PATH`, default `/usr/bin/google-chrome`), the folder holding `live-frame.html` and `live-frame.js`, which is the
 * client export the web serves (`KS_LIVE_PICTURE_FRAME_DIR`, required), where the pen's two fonts are looked for (`KS_LIVE_PICTURE_FONT_DIR`,
 * the frame folder when unset), and whether Chrome may start without its own sandbox (`KS_LIVE_PICTURE_CHROME_NO_SANDBOX=1`, off by default).
 */
export interface LivePictureMakeConfig extends ScrollProductionOperatorConfig {
  readonly livePictures: {
    readonly chromePath: string;
    readonly frameDir: string;
    readonly fontDir?: string;
    readonly noSandbox: boolean;
  };
}

/**
 * The live code generator's configuration: the Scroll production operator's (world, database, harness and caps) plus the checker's. Refused in
 * every world but dev, ci and local, like the API's `KS_LIVE_PICTURES_ENABLED`, and in a world where that switch is not `1`: the command never
 * runs where nothing would serve what it makes. Throws one `ConfigurationError` listing every problem.
 */
export function readLivePictureMakeConfig(env: Environment): LivePictureMakeConfig {
  const production = readScrollProductionOperatorConfig(env);
  const [live] = combineChecks(
    checkEnvironment(
      z.object({
        KS_LIVE_PICTURES_ENABLED: z.enum(['0', '1']).default('0'),
        KS_LIVE_PICTURE_CHROME_PATH: z.string().min(1).max(512).default('/usr/bin/google-chrome'),
        KS_LIVE_PICTURE_FRAME_DIR: z.string().min(1).max(512).optional(),
        KS_LIVE_PICTURE_FONT_DIR: z.string().min(1).max(512).optional(),
        KS_LIVE_PICTURE_CHROME_NO_SANDBOX: z.enum(['0', '1']).default('0'),
      }),
      pick(env, [
        'KS_LIVE_PICTURES_ENABLED',
        'KS_LIVE_PICTURE_CHROME_PATH',
        'KS_LIVE_PICTURE_FRAME_DIR',
        'KS_LIVE_PICTURE_FONT_DIR',
        'KS_LIVE_PICTURE_CHROME_NO_SANDBOX',
      ]),
    ),
  );
  crossChecks([
    [!LIVE_PICTURE_WORLDS.includes(production.world), 'KS_WORLD: live_pictures_refused_in_this_world'],
    [live.KS_LIVE_PICTURES_ENABLED !== '1', 'KS_LIVE_PICTURES_ENABLED: not_enabled'],
    [live.KS_LIVE_PICTURE_FRAME_DIR === undefined, 'KS_LIVE_PICTURE_FRAME_DIR: missing'],
  ]);
  return {
    ...production,
    livePictures: {
      chromePath: live.KS_LIVE_PICTURE_CHROME_PATH,
      frameDir: live.KS_LIVE_PICTURE_FRAME_DIR ?? '',
      ...(live.KS_LIVE_PICTURE_FONT_DIR === undefined ? {} : { fontDir: live.KS_LIVE_PICTURE_FONT_DIR }),
      noSandbox: live.KS_LIVE_PICTURE_CHROME_NO_SANDBOX === '1',
    },
  };
}

/** A Chrome that photographs the pictures of a story, and the folder with its two fonts. It is the Chrome of the live pictures, under the same names. */
export interface StoryStillSettings {
  readonly chromePath: string;
  readonly fontDir: string;
  readonly noSandbox: boolean;
}

/** `undefined` without a font folder. */
function storyStillsOf(env: Environment): StoryStillSettings | undefined {
  const [chrome] = combineChecks(
    checkEnvironment(
      z.object({
        KS_LIVE_PICTURE_CHROME_PATH: z.string().min(1).max(512).default('/usr/bin/google-chrome'),
        KS_LIVE_PICTURE_FONT_DIR: z.string().min(1).max(512).optional(),
        KS_LIVE_PICTURE_CHROME_NO_SANDBOX: z.enum(['0', '1']).default('0'),
      }),
      pick(env, ['KS_LIVE_PICTURE_CHROME_PATH', 'KS_LIVE_PICTURE_FONT_DIR', 'KS_LIVE_PICTURE_CHROME_NO_SANDBOX']),
    ),
  );
  return chrome.KS_LIVE_PICTURE_FONT_DIR === undefined
    ? undefined
    : {
        chromePath: chrome.KS_LIVE_PICTURE_CHROME_PATH,
        fontDir: chrome.KS_LIVE_PICTURE_FONT_DIR,
        noSandbox: chrome.KS_LIVE_PICTURE_CHROME_NO_SANDBOX === '1',
      };
}

/** What making a story needs beside the Scroll production operator's settings. */
export interface StoryMakeConfig extends ScrollProductionOperatorConfig {
  readonly stills: StoryStillSettings;
}

/** The settings of `content produce-scroll`. */
export function readStoryMakeConfig(env: Environment): StoryMakeConfig {
  const production = readScrollProductionOperatorConfig(env);
  const stills = storyStillsOf(env);
  crossChecks([
    [production.reasoning.story === undefined, 'KS_REASONING_STORY_REQUESTS_PER_DAY: missing'],
    [stills === undefined, 'KS_LIVE_PICTURE_FONT_DIR: missing'],
  ]);
  if (stills === undefined) throw new Error('STORY_STILLS_MISSING');
  return { ...production, stills };
}
