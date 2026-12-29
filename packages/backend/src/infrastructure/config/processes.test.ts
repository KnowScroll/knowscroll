import { describe, expect, it } from 'vitest';
import {
  ConfigurationError,
  readApiConfig,
  readContentAutoReleaseSettings,
  readMigrateConfig,
  readOperatorConfig,
  readDryRunOperatorConfig,
  readWorkerConfig,
  readWorkerOperatorConfig,
  readReelOperatorConfig,
  readLivePictureMakeConfig,
  readStoryMakeConfig,
  readScrollProductionOperatorConfig,
  readResearchSearchOperatorConfig,
  readTopicGrowthOperatorConfig,
} from './index.js';

const secretUrl = 'postgres://ks_api:hunter2-very-secret@127.0.0.1:5432/knowscroll_v2_dev';
const release = {
  KS_WORLD: 'dev',
  KS_COMMIT: '0123456789abcdef0123456789abcdef01234567',
  KS_ARTIFACT_SHA256: 'a'.repeat(64),
};
/** Fixture sign-in settings a deployed world provides (the key is a fixture, not a credential). */
const agentMail = {
  AGENTMAIL_API_KEY: 'fixture-agentmail-key-hunter2',
  AGENTMAIL_INBOX_ID: 'fixture@agentmail.invalid',
};
const production = { NODE_ENV: 'production', KS_PUBLIC_ORIGIN: 'https://app.dev.knowscroll.space', ...agentMail };

function configurationError(read: () => unknown): ConfigurationError {
  try {
    read();
  } catch (error) {
    if (error instanceof ConfigurationError) return error;
    throw error;
  }
  throw new Error('expected a ConfigurationError');
}

describe('process configuration', () => {
  it('reads a complete production API configuration', () => {
    const config = readApiConfig({ ...production, DATABASE_URL: secretUrl, PORT: '4330', ...release });
    expect(config).toMatchObject({
      nodeEnv: 'production',
      world: 'dev',
      commit: release.KS_COMMIT,
      artifactSha256: release.KS_ARTIFACT_SHA256,
      listen: { host: '127.0.0.1', port: 4330 },
      authAdapter: 'session',
      identity: {
        publicOrigin: 'https://app.dev.knowscroll.space',
        secureCookies: true,
        mail: { sender: 'agentmail', baseUrl: 'https://api.agentmail.to', timeoutMs: 10_000 },
        operatorSignIn: undefined,
        nativeSignInBinding: false,
      },
    });
    expect(config.database.applicationName).toBe('knowscroll-api-dev');
  });

  it('refuses production without release identity', () => {
    const error = configurationError(() => readApiConfig({ ...production, DATABASE_URL: secretUrl, PORT: '4330' }));
    expect(error.problems.map((problem) => problem.split(':')[0])).toEqual([
      'KS_WORLD',
      'KS_COMMIT',
      'KS_ARTIFACT_SHA256',
    ]);
  });

  it('runs the Planner by default only in the local world and keeps KS_PLANNER_ENABLED a switch', () => {
    expect(readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local' }).plannerEnabled).toBe(true);
    expect(
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_PLANNER_ENABLED: '0' }).plannerEnabled,
    ).toBe(false);
    for (const world of ['dev', 'stage', 'ci', 'live'])
      expect(readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: world }).plannerEnabled).toBe(false);
    expect(readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'dev', KS_PLANNER_ENABLED: '1' }).plannerEnabled).toBe(
      true,
    );
    expect(() =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_PLANNER_ENABLED: 'true' }),
    ).toThrow();
  });

  it('keeps Cartographer disabled and validates its separate feature flag', () => {
    expect(readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local' }).cartographerEnabled).toBe(false);
    expect(
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_CARTOGRAPHER_ENABLED: '1' })
        .cartographerEnabled,
    ).toBe(true);
    expect(() =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_CARTOGRAPHER_ENABLED: 'true' }),
    ).toThrow();
  });
  it('keeps Jev off until its switch is explicitly enabled', () => {
    expect(readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local' }).jevEnabled).toBe(false);
    expect(readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_JEV_ENABLED: '1' }).jevEnabled).toBe(true);
    expect(() => readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_JEV_ENABLED: 'true' })).toThrow();
  });
  it('makes Composer decisions under v0 until the world says v1 or v2, in the API and the worker, and refuses any other value', () => {
    const worker = (env: Record<string, string>) =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', ...env });
    const api = (env: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', ...env });
    expect(worker({}).composerPolicy).toBe('v0');
    expect(api({}).composerPolicy).toBe('v0');
    expect(worker({ KS_COMPOSER_POLICY: 'v1' }).composerPolicy).toBe('v1');
    expect(api({ KS_COMPOSER_POLICY: 'v1' }).composerPolicy).toBe('v1');
    expect(worker({ KS_COMPOSER_POLICY: 'v2' }).composerPolicy).toBe('v2');
    expect(api({ KS_COMPOSER_POLICY: 'v2' }).composerPolicy).toBe('v2');
    expect(worker({ KS_COMPOSER_POLICY: 'v3' }).composerPolicy).toBe('v3');
    expect(api({ KS_COMPOSER_POLICY: 'v3' }).composerPolicy).toBe('v3');
    expect(worker({ KS_COMPOSER_POLICY: 'v0' }).composerPolicy).toBe('v0');
    for (const value of ['v4', 'V1', 'V2', 'V3', '1', 'composer-policy.v3', ''])
      expect(() => worker({ KS_COMPOSER_POLICY: value })).toThrow();
    expect(() => api({ KS_COMPOSER_POLICY: 'v4' })).toThrow();
  });
  it('lets Create start productions by default only in the local world, bounded per day', () => {
    const worker = (env: Record<string, string>) => readWorkerConfig({ DATABASE_URL: secretUrl, ...env });
    const api = (env: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', ...env });
    expect(worker({ KS_WORLD: 'local' }).supplyCreateDailyCap).toBe(20);
    expect(api({ KS_WORLD: 'local' }).supplyCreateDailyCap).toBe(20);
    for (const world of ['dev', 'stage', 'ci']) {
      expect(worker({ KS_WORLD: world }).supplyCreateDailyCap).toBe(0);
      expect(api({ KS_WORLD: world }).supplyCreateDailyCap).toBe(0);
    }
    expect(api({ KS_WORLD: 'dev', KS_SUPPLY_CREATE_DAILY_CAP: '8' }).supplyCreateDailyCap).toBe(8);
    expect(worker({ KS_WORLD: 'local', KS_SUPPLY_CREATE_DAILY_CAP: '0' }).supplyCreateDailyCap).toBe(0);
    expect(() => api({ KS_WORLD: 'local', KS_SUPPLY_CREATE_DAILY_CAP: '501' })).toThrow();
    expect(() => worker({ KS_WORLD: 'local', KS_SUPPLY_CREATE_DAILY_CAP: '-1' })).toThrow();
  });
  it('bounds scenario Create by its own daily cap, off outside local, and by a cap per thread per day', () => {
    const api = (env: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', ...env });
    expect(api({ KS_WORLD: 'local' }).supplyScenarioDailyCap).toBe(20);
    for (const world of ['dev', 'stage', 'ci']) expect(api({ KS_WORLD: world }).supplyScenarioDailyCap).toBe(0);
    expect(api({ KS_WORLD: 'dev', KS_SUPPLY_SCENARIO_DAILY_CAP: '6' }).supplyScenarioDailyCap).toBe(6);
    // Five a day per thread (D-076): the old per-life variable is not read any more.
    expect(api({ KS_WORLD: 'dev' }).supplyScenarioThreadDailyCap).toBe(5);
    expect(api({ KS_WORLD: 'dev', KS_SUPPLY_SCENARIO_THREAD_CAP: '6' }).supplyScenarioThreadDailyCap).toBe(5);
    expect(api({ KS_WORLD: 'dev', KS_SUPPLY_SCENARIO_THREAD_DAILY_CAP: '3' }).supplyScenarioThreadDailyCap).toBe(3);
    expect(() => api({ KS_WORLD: 'local', KS_SUPPLY_SCENARIO_DAILY_CAP: '501' })).toThrow();
    expect(() => api({ KS_WORLD: 'local', KS_SUPPLY_SCENARIO_THREAD_DAILY_CAP: '0' })).toThrow();
  });
  it('bounds ask orders by their own daily cap for the world, off outside local, and by a cap for each person, in both processes (D-218)', () => {
    const api = (env: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', ...env });
    const worker = (env: Record<string, string>) =>
      readWorkerConfig({ ...production, ...release, DATABASE_URL: secretUrl, ...env });
    for (const read of [api, worker]) {
      expect(read({ KS_WORLD: 'local' }).supplyAskDailyCap).toBe(20);
      for (const world of ['dev', 'stage', 'ci']) expect(read({ KS_WORLD: world }).supplyAskDailyCap).toBe(0);
      expect(read({ KS_WORLD: 'dev', KS_SUPPLY_ASK_DAILY_CAP: '8' }).supplyAskDailyCap).toBe(8);
      expect(read({ KS_WORLD: 'dev' }).supplyAskPersonDailyCap).toBe(5);
      expect(read({ KS_WORLD: 'dev', KS_SUPPLY_ASK_PERSON_DAILY_CAP: '3' }).supplyAskPersonDailyCap).toBe(3);
      expect(() => read({ KS_WORLD: 'local', KS_SUPPLY_ASK_DAILY_CAP: '501' })).toThrow();
      expect(() => read({ KS_WORLD: 'local', KS_SUPPLY_ASK_PERSON_DAILY_CAP: '0' })).toThrow();
    }
    // The other Create caps are not what turns ask orders on.
    expect(
      api({ KS_WORLD: 'dev', KS_SUPPLY_CREATE_DAILY_CAP: '8', KS_SUPPLY_SCENARIO_DAILY_CAP: '6' }).supplyAskDailyCap,
    ).toBe(0);
  });
  it('names the operator accounts from the list, or from the sign-in pattern on dev only', () => {
    const api = (env: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', ...env });
    const signIn = { KS_ALLOW_OPERATOR_SIGN_IN: '1', KS_OPERATOR_SIGN_IN_PATTERN: '*@test.knowscroll.space' };
    expect(api({ KS_WORLD: 'dev' }).operatorAccounts).toEqual([]);
    expect(api({ KS_WORLD: 'dev', ...signIn }).operatorAccounts).toEqual(['*@test.knowscroll.space']);
    expect(api({ KS_WORLD: 'stage', ...signIn }).operatorAccounts).toEqual([]);
    expect(
      api({ KS_WORLD: 'stage', KS_OPERATOR_ACCOUNTS: 'owner@example.com, *@test.knowscroll.space' }).operatorAccounts,
    ).toEqual(['owner@example.com', '*@test.knowscroll.space']);
    expect(api({ KS_WORLD: 'dev', ...signIn, KS_OPERATOR_ACCOUNTS: 'owner@example.com' }).operatorAccounts).toEqual([
      'owner@example.com',
    ]);
  });
  it('refuses a malformed operator list, and a wildcard on the live world', () => {
    const api = (env: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', ...env });
    expect(api({ KS_WORLD: 'live', KS_OPERATOR_ACCOUNTS: 'owner@example.com' }).operatorAccounts).toEqual([
      'owner@example.com',
    ]);
    expect(configurationError(() => api({ KS_WORLD: 'live', KS_OPERATOR_ACCOUNTS: '*@example.com' })).problems).toEqual(
      ['KS_OPERATOR_ACCOUNTS: wildcard_refused_in_this_world'],
    );
    for (const bad of ['Owner@Example.com', 'a*b*@example.com', 'not-an-address', 'owner@example.com,']) {
      expect(configurationError(() => api({ KS_WORLD: 'dev', KS_OPERATOR_ACCOUNTS: bad })).problems, bad).toEqual([
        'KS_OPERATOR_ACCOUNTS: invalid_format',
      ]);
    }
  });
  it('gives the Planner its own, smaller Create cap, five a day unless set', () => {
    const worker = (env: Record<string, string>) => readWorkerConfig({ DATABASE_URL: secretUrl, ...env });
    const api = (env: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', ...env });
    expect(api({ KS_WORLD: 'dev' }).supplyPlannerCreateDailyCap).toBe(5);
    expect(worker({ KS_WORLD: 'local' }).supplyPlannerCreateDailyCap).toBe(5);
    expect(worker({ KS_WORLD: 'dev', KS_SUPPLY_PLANNER_CREATE_DAILY_CAP: '2' }).supplyPlannerCreateDailyCap).toBe(2);
    expect(api({ KS_WORLD: 'local', KS_SUPPLY_PLANNER_CREATE_DAILY_CAP: '0' }).supplyPlannerCreateDailyCap).toBe(0);
    expect(() => api({ KS_WORLD: 'local', KS_SUPPLY_PLANNER_CREATE_DAILY_CAP: '501' })).toThrow();
    expect(() => worker({ KS_WORLD: 'local', KS_SUPPLY_PLANNER_CREATE_DAILY_CAP: '-1' })).toThrow();
  });
  it('keeps topic growth off in every world until it is switched on, and reads its size limit from one value', () => {
    const worker = (env: Record<string, string>) => readWorkerConfig({ DATABASE_URL: secretUrl, ...env });
    for (const world of ['local', 'dev', 'stage']) expect(worker({ KS_WORLD: world }).topicGrowthEnabled).toBe(false);
    expect(worker({ KS_WORLD: 'dev', KS_TOPIC_GROWTH_ENABLED: '1' }).topicGrowthEnabled).toBe(true);
    expect(worker({ KS_WORLD: 'dev', KS_TOPIC_GROWTH_ENABLED: '0' }).topicGrowthEnabled).toBe(false);
    expect(() => worker({ KS_WORLD: 'dev', KS_TOPIC_GROWTH_ENABLED: 'yes' })).toThrow();
    // Its own switch does not turn on the gap loop, and the gap loop's does not turn it on.
    expect(worker({ KS_WORLD: 'dev', KS_TOPIC_GROWTH_ENABLED: '1' }).supplyGrowthEnabled).toBe(false);
    expect(worker({ KS_WORLD: 'dev', KS_SUPPLY_GROWTH_ENABLED: '1' }).topicGrowthEnabled).toBe(false);
    // One size limit: twelve topics a system unless set, at least one, at most five hundred.
    expect(worker({ KS_WORLD: 'local' }).topicGrowthMaxPerSystem).toBe(12);
    expect(worker({ KS_WORLD: 'local', KS_TOPIC_GROWTH_MAX_PER_SYSTEM: '30' }).topicGrowthMaxPerSystem).toBe(30);
    expect(() => worker({ KS_WORLD: 'local', KS_TOPIC_GROWTH_MAX_PER_SYSTEM: '0' })).toThrow();
    expect(() => worker({ KS_WORLD: 'local', KS_TOPIC_GROWTH_MAX_PER_SYSTEM: '501' })).toThrow();
    // The operator's command reads the same value the same way.
    expect(readTopicGrowthOperatorConfig({}).topicGrowthMaxPerSystem).toBe(12);
    expect(readTopicGrowthOperatorConfig({ KS_TOPIC_GROWTH_MAX_PER_SYSTEM: '7' }).topicGrowthMaxPerSystem).toBe(7);
    expect(() => readTopicGrowthOperatorConfig({ KS_TOPIC_GROWTH_MAX_PER_SYSTEM: 'many' })).toThrow();
  });
  it('gives growth from stored recipes its own cap, ten a day unless set, apart from the two caps above', () => {
    const worker = (env: Record<string, string>) => readWorkerConfig({ DATABASE_URL: secretUrl, ...env });
    const api = (env: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', ...env });
    expect(api({ KS_WORLD: 'dev' }).supplyGrowthDailyCap).toBe(10);
    expect(worker({ KS_WORLD: 'local' }).supplyGrowthDailyCap).toBe(10);
    expect(worker({ KS_WORLD: 'dev', KS_SUPPLY_GROWTH_DAILY_CAP: '3' }).supplyGrowthDailyCap).toBe(3);
    expect(api({ KS_WORLD: 'local', KS_SUPPLY_GROWTH_DAILY_CAP: '0' }).supplyGrowthDailyCap).toBe(0);
    // Setting it changes neither the people's nor the Planner's cap.
    const set = api({ KS_WORLD: 'dev', KS_SUPPLY_GROWTH_DAILY_CAP: '3', KS_SUPPLY_CREATE_DAILY_CAP: '8' });
    expect(set.supplyCreateDailyCap).toBe(8);
    expect(set.supplyPlannerCreateDailyCap).toBe(5);
    expect(() => api({ KS_WORLD: 'local', KS_SUPPLY_GROWTH_DAILY_CAP: '501' })).toThrow();
    expect(() => worker({ KS_WORLD: 'local', KS_SUPPLY_GROWTH_DAILY_CAP: '-1' })).toThrow();
  });
  it('keeps the Scrolls made to order off in every world, local included, until the switch is set to 1', () => {
    const worker = (env: Record<string, string>) => readWorkerConfig({ DATABASE_URL: secretUrl, ...env });
    const api = (env: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', ...env });
    for (const world of ['local', 'dev', 'stage', 'ci']) {
      expect(worker({ KS_WORLD: world }).madeToOrderEnabled).toBe(false);
      expect(api({ KS_WORLD: world }).madeToOrderEnabled).toBe(false);
    }
    expect(worker({ KS_WORLD: 'dev', KS_MADE_TO_ORDER_ENABLED: '1' }).madeToOrderEnabled).toBe(true);
    expect(api({ KS_WORLD: 'dev', KS_MADE_TO_ORDER_ENABLED: '1' }).madeToOrderEnabled).toBe(true);
    expect(worker({ KS_WORLD: 'dev', KS_MADE_TO_ORDER_ENABLED: '0' }).madeToOrderEnabled).toBe(false);
    expect(api({ KS_WORLD: 'dev', KS_MADE_TO_ORDER_ENABLED: '0' }).madeToOrderEnabled).toBe(false);
    // Anything but 0 or 1 is a mistake, never a quiet "on" or "off".
    expect(() => worker({ KS_WORLD: 'dev', KS_MADE_TO_ORDER_ENABLED: 'yes' })).toThrow();
    expect(() => api({ KS_WORLD: 'dev', KS_MADE_TO_ORDER_ENABLED: 'true' })).toThrow();
    // The caps stay what they are: the switch is not a cap, and a cap does not turn the switch on.
    expect(api({ KS_WORLD: 'local', KS_SUPPLY_ASK_DAILY_CAP: '8' }).madeToOrderEnabled).toBe(false);
    expect(api({ KS_WORLD: 'local' }).supplyAskDailyCap).toBe(20);
    expect(api({ KS_WORLD: 'local', KS_MADE_TO_ORDER_ENABLED: '1' }).supplyAskDailyCap).toBe(20);
  });
  it('serves live code pictures only where the switch is set to 1, and only in dev (and the test worlds)', () => {
    const api = (env: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', ...env });
    for (const world of ['local', 'dev', 'stage', 'ci'])
      expect(api({ KS_WORLD: world }).livePicturesEnabled).toBe(false);
    for (const world of ['dev', 'ci', 'local'])
      expect(api({ KS_WORLD: world, KS_LIVE_PICTURES_ENABLED: '1' }).livePicturesEnabled).toBe(true);
    expect(api({ KS_WORLD: 'dev', KS_LIVE_PICTURES_ENABLED: '0' }).livePicturesEnabled).toBe(false);
    // Stage and live refuse the setting whatever a settings file says; the process does not start.
    for (const world of ['stage', 'live', 'production'])
      expect(() => api({ KS_WORLD: world, KS_LIVE_PICTURES_ENABLED: '1' })).toThrow();
    // Off in those worlds is fine; anything but 0 or 1 is a mistake.
    expect(api({ KS_WORLD: 'stage', KS_LIVE_PICTURES_ENABLED: '0' }).livePicturesEnabled).toBe(false);
    expect(() => api({ KS_WORLD: 'dev', KS_LIVE_PICTURES_ENABLED: 'true' })).toThrow();
  });
  it('keeps the gap loop off in every world until it is switched on, and reads its depth target from one value', () => {
    const worker = (env: Record<string, string>) => readWorkerConfig({ DATABASE_URL: secretUrl, ...env });
    const api = (env: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', ...env });
    for (const world of ['local', 'dev', 'stage']) {
      expect(worker({ KS_WORLD: world }).supplyGrowthEnabled).toBe(false);
      expect(api({ KS_WORLD: world }).supplyGrowthEnabled).toBe(false);
    }
    expect(worker({ KS_WORLD: 'dev', KS_SUPPLY_GROWTH_ENABLED: '1' }).supplyGrowthEnabled).toBe(true);
    expect(api({ KS_WORLD: 'dev', KS_SUPPLY_GROWTH_ENABLED: '1' }).supplyGrowthEnabled).toBe(true);
    expect(worker({ KS_WORLD: 'dev', KS_SUPPLY_GROWTH_ENABLED: '0' }).supplyGrowthEnabled).toBe(false);
    expect(() => worker({ KS_WORLD: 'dev', KS_SUPPLY_GROWTH_ENABLED: 'yes' })).toThrow();
    // The switch moves neither the growth cap nor the other caps.
    expect(worker({ KS_WORLD: 'dev', KS_SUPPLY_GROWTH_ENABLED: '1' }).supplyGrowthDailyCap).toBe(10);
    expect(worker({ KS_WORLD: 'local' }).supplyGapDepthTarget).toBe(6);
    expect(worker({ KS_WORLD: 'local', KS_SUPPLY_GAP_DEPTH_TARGET: '9' }).supplyGapDepthTarget).toBe(9);
    // A planet needs three explanations to stop being thin, so a depth target below that is not a target.
    expect(() => worker({ KS_WORLD: 'local', KS_SUPPLY_GAP_DEPTH_TARGET: '2' })).toThrow();
    expect(() => worker({ KS_WORLD: 'local', KS_SUPPLY_GAP_DEPTH_TARGET: '51' })).toThrow();
    // The circuit breaker's bound is one value too: three failed production rounds unless set.
    expect(worker({ KS_WORLD: 'local' }).supplyGapMaxRounds).toBe(3);
    expect(worker({ KS_WORLD: 'local', KS_SUPPLY_GAP_MAX_ROUNDS: '5' }).supplyGapMaxRounds).toBe(5);
    expect(() => worker({ KS_WORLD: 'local', KS_SUPPLY_GAP_MAX_ROUNDS: '0' })).toThrow();
    expect(() => worker({ KS_WORLD: 'local', KS_SUPPLY_GAP_MAX_ROUNDS: '11' })).toThrow();
  });
  it('gives the production scope its own, larger daily caps and leaves the person and global caps alone', () => {
    const caps = readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local' }).reasoning.caps;
    expect(caps.productionScope).toEqual({ requestsPerDay: 200, tokensPerDay: 3_000_000 });
    expect(caps.scope).toEqual({ requestsPerDay: 60, tokensPerDay: 600_000 });
    expect(caps.global).toEqual({ requestsPerDay: 300, tokensPerDay: 3_000_000 });
    const raised = readWorkerConfig({
      DATABASE_URL: secretUrl,
      KS_WORLD: 'local',
      KS_REASONING_PRODUCTION_REQUESTS_PER_DAY: '400',
      KS_REASONING_PRODUCTION_TOKENS_PER_DAY: '6000000',
    }).reasoning.caps;
    expect(raised.productionScope).toEqual({ requestsPerDay: 400, tokensPerDay: 6_000_000 });
    expect(raised.scope).toEqual(caps.scope);
    expect(
      readScrollProductionOperatorConfig({
        DATABASE_URL: secretUrl,
        KS_WORLD: 'local',
        KS_REASONING_PRODUCTION_REQUESTS_PER_DAY: '150',
      }).reasoning.caps.productionScope.requestsPerDay,
    ).toBe(150);
    expect(() =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_REASONING_PRODUCTION_REQUESTS_PER_DAY: '0' }),
    ).toThrow();
  });
  it('keeps the residents’ feed off by default, apart from residents themselves (v3 R-8, D-248)', () => {
    const env = { DATABASE_URL: secretUrl, KS_WORLD: 'local' };
    expect(readWorkerConfig(env).reasoning.roomFeedEnabled).toBe(false);
    expect(readWorkerConfig({ ...env, KS_ROOMS_FEED_ENABLED: '1' }).reasoning).toMatchObject({
      roomFeedEnabled: true,
      roomEnabled: false,
    });
    expect(configurationError(() => readWorkerConfig({ ...env, KS_ROOMS_FEED_ENABLED: 'yes' })).problems).toEqual([
      'KS_ROOMS_FEED_ENABLED: not_allowed',
    ]);
  });
  it('keeps residents off by default, with caps of their own and an ambient share of the global cap (D-162)', () => {
    const env = { DATABASE_URL: secretUrl, KS_WORLD: 'local' };
    const settings = readWorkerConfig(env).reasoning;
    expect(settings).toMatchObject({ roomEnabled: false, roomGeneration: 1, ambientSharePercent: 30 });
    expect(settings.caps.roomScope).toEqual({ requestsPerDay: 100, tokensPerDay: 1_000_000 });
    const dev = readWorkerConfig({
      ...env,
      KS_REASONING_ROOM_ENABLED: '1',
      KS_REASONING_ROOM_REQUESTS_PER_DAY: '150',
      KS_REASONING_ROOM_TOKENS_PER_DAY: '1500000',
      KS_REASONING_AMBIENT_SHARE_PERCENT: '0',
    }).reasoning;
    expect(dev).toMatchObject({ roomEnabled: true, ambientSharePercent: 0 });
    expect(dev.caps.roomScope).toEqual({ requestsPerDay: 150, tokensPerDay: 1_500_000 });
    expect(configurationError(() => readWorkerConfig({ ...env, KS_REASONING_ROOM_ENABLED: 'true' })).problems).toEqual([
      'KS_REASONING_ROOM_ENABLED: not_allowed',
    ]);
    for (const bad of ['101', '-1', '12.5', 'lots'])
      expect(
        configurationError(() => readWorkerConfig({ ...env, KS_REASONING_AMBIENT_SHARE_PERCENT: bad })).problems,
      ).toHaveLength(1);
    // The API reads the same switch, so a world that leaves residents off queues no check for them.
    const api = (extra: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', KS_WORLD: 'local', ...extra });
    expect(api({}).roomResidentsEnabled).toBe(false);
    expect(api({ KS_REASONING_ROOM_ENABLED: '1' }).roomResidentsEnabled).toBe(true);
  });

  it('lets a world raise the stars a room earns in a day from three, within fifty', () => {
    const api = (extra: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', KS_WORLD: 'local', ...extra });
    expect(api({}).roomStarsPerDay).toBe(3);
    expect(api({ KS_ROOMS_STARS_PER_DAY: '12' }).roomStarsPerDay).toBe(12);
    for (const bad of ['0', '51', '2.5', 'many'])
      expect(configurationError(() => api({ KS_ROOMS_STARS_PER_DAY: bad })).problems).toHaveLength(1);
    // The worker's jobs can light a star too, so it reads the same cap.
    const worker = (extra: Record<string, string>) =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', ...extra });
    expect(worker({}).roomStarsPerDay).toBe(3);
    expect(worker({ KS_ROOMS_STARS_PER_DAY: '12' }).roomStarsPerDay).toBe(12);
    expect(configurationError(() => worker({ KS_ROOMS_STARS_PER_DAY: '51' })).problems).toHaveLength(1);
  });

  it('reads the three settings of private rooms, with the design defaults, and refuses a number outside its range', () => {
    const api = (extra: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', KS_WORLD: 'local', ...extra });
    expect(api({}).privateRooms).toEqual({ maxMembers: 20, perMaker: 5 });
    expect(api({}).roomInviteLinkDays).toBe(7);
    const set = api({
      KS_ROOMS_PRIVATE_MAX_MEMBERS: '12',
      KS_ROOMS_PRIVATE_PER_MAKER: '2',
      KS_ROOMS_INVITE_LINK_DAYS: '3',
    });
    expect(set.privateRooms).toEqual({ maxMembers: 12, perMaker: 2 });
    expect(set.roomInviteLinkDays).toBe(3);
    for (const name of ['KS_ROOMS_PRIVATE_MAX_MEMBERS', 'KS_ROOMS_PRIVATE_PER_MAKER', 'KS_ROOMS_INVITE_LINK_DAYS'])
      for (const bad of ['0', '-1', '2.5', 'many', '1000'])
        expect(configurationError(() => api({ [name]: bad })).problems, `${name}=${bad}`).toHaveLength(1);
  });

  it('reads what the residents of a room may spend: two rates in the API and the worker, and the two times of a scene in the worker', () => {
    const api = (extra: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', KS_WORLD: 'local', ...extra });
    const worker = (extra: Record<string, string>) =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', ...extra });
    // The starting values equal `ALLOWANCE_DEFAULTS` in rooms/domain/residents/allowance.ts (the rooms module's own test pins that).
    expect(api({}).roomResidentAllowance).toEqual({ perMessage: 0.34, perPersonHour: 2 });
    expect(worker({}).roomResidentAllowance).toEqual({ perMessage: 0.34, perPersonHour: 2 });
    expect(worker({}).roomScene).toEqual({ quietMinutes: 5, everyMinutes: 15 });
    const set = {
      KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE: '0.5',
      KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR: '3',
      KS_ROOMS_SCENE_QUIET_MINUTES: '10',
      KS_ROOMS_SCENE_EVERY_MINUTES: '30',
    };
    expect(api(set).roomResidentAllowance).toEqual({ perMessage: 0.5, perPersonHour: 3 });
    expect(worker(set).roomResidentAllowance).toEqual({ perMessage: 0.5, perPersonHour: 3 });
    expect(worker(set).roomScene).toEqual({ quietMinutes: 10, everyMinutes: 30 });
    // A rate may be zero (that source of turns is off); a scene time is a whole number of minutes of at least one.
    expect(worker({ KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE: '0' }).roomResidentAllowance.perMessage).toBe(0);
    for (const name of ['KS_ROOMS_RESIDENT_TURNS_PER_MESSAGE', 'KS_ROOMS_RESIDENT_TURNS_PER_PERSON_HOUR'])
      for (const bad of ['-1', '25', 'many', '0.3333'])
        expect(configurationError(() => api({ [name]: bad })).problems, `${name}=${bad}`).toHaveLength(1);
    for (const name of ['KS_ROOMS_SCENE_QUIET_MINUTES', 'KS_ROOMS_SCENE_EVERY_MINUTES'])
      for (const bad of ['0', '-1', '2.5', 'many', '1441'])
        expect(configurationError(() => worker({ [name]: bad })).problems, `${name}=${bad}`).toHaveLength(1);
  });

  it('reads how big a matched room is and how many a person may be in: three numbers in the worker, with checks against each other', () => {
    const worker = (extra: Record<string, string>) =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', ...extra });
    // The starting values equal the matchmaker's own defaults (4 to 8 readers, three engine rooms a person).
    expect(worker({}).matchmaker).toEqual({
      minGroup: 4,
      maxGroup: 8,
      maxEngineRooms: 3,
      openAt: 2,
      inviteDays: 3,
      roomsPerNight: 5,
    });
    expect(worker({}).roomRestingDeleteDays).toBe(60);
    expect(
      worker({ KS_MATCHMAKER_MIN_GROUP: '3', KS_MATCHMAKER_MAX_GROUP: '6', KS_MATCHMAKER_MAX_ENGINE_ROOMS: '2' })
        .matchmaker,
    ).toEqual({ minGroup: 3, maxGroup: 6, maxEngineRooms: 2, openAt: 2, inviteDays: 3, roomsPerNight: 5 });
    for (const name of ['KS_MATCHMAKER_MIN_GROUP', 'KS_MATCHMAKER_MAX_GROUP', 'KS_MATCHMAKER_MAX_ENGINE_ROOMS'])
      for (const bad of ['0', '-1', '2.5', 'many', '21'])
        expect(configurationError(() => worker({ [name]: bad })).problems, `${name}=${bad}`).toHaveLength(1);
    // A room cannot be at once smaller than its smallest size and larger than its largest.
    expect(
      configurationError(() => worker({ KS_MATCHMAKER_MIN_GROUP: '9', KS_MATCHMAKER_MAX_GROUP: '8' })).problems,
    ).toEqual(['KS_MATCHMAKER_MIN_GROUP: must_not_exceed_max_group']);
    // A group of one is not a room of strangers.
    expect(configurationError(() => worker({ KS_MATCHMAKER_MIN_GROUP: '1' })).problems).toEqual([
      'KS_MATCHMAKER_MIN_GROUP: must_be_at_least_two',
    ]);
  });

  it('reads the three daily limits of "Make it a Reel" in the API and the worker, with the design defaults, and refuses a number outside its range', () => {
    const api = (extra: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', KS_WORLD: 'local', ...extra });
    const worker = (extra: Record<string, string>) =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', ...extra });
    const starting = { enabled: false, personDailyCap: 2, roomDailyCap: 3, worldDailyCap: 20 };
    expect(api({}).roomReel).toEqual(starting);
    expect(worker({}).roomReel).toEqual(starting);
    const set = {
      KS_ROOMS_REEL_PERSON_DAILY_CAP: '4',
      KS_ROOMS_REEL_ROOM_DAILY_CAP: '6',
      KS_ROOMS_REEL_WORLD_DAILY_CAP: '50',
    };
    expect(api(set).roomReel).toEqual({ enabled: false, personDailyCap: 4, roomDailyCap: 6, worldDailyCap: 50 });
    expect(worker(set).roomReel).toMatchObject({ personDailyCap: 4, roomDailyCap: 6, worldDailyCap: 50 });
    // A cap of zero rests that bound; a negative, fractional or absurd number is a typing mistake in both processes.
    expect(api({ KS_ROOMS_REEL_WORLD_DAILY_CAP: '0' }).roomReel.worldDailyCap).toBe(0);
    for (const name of Object.keys(set))
      for (const bad of ['-1', '2.5', 'many', '1001']) {
        expect(configurationError(() => api({ [name]: bad })).problems, `api ${name}=${bad}`).toHaveLength(1);
        expect(configurationError(() => worker({ [name]: bad })).problems, `worker ${name}=${bad}`).toHaveLength(1);
      }
  });

  it('reads the switch that publishes a playable cut the engine did not approve (D-517), off unless it is 1', () => {
    const token = 'tok_abcdefghijklmnopqrstuvwxyz0123456789';
    const engine = {
      KS_CUTROOM_V2_URL: 'http://127.0.0.1:8798',
      KS_CUTROOM_V2_TOKEN: token,
      KS_MEDIA_ROOT: '/srv/media',
    };
    const worker = (extra: Record<string, string>) =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', ...extra });
    expect(worker(engine).cutroomV2?.publishUnapproved).toBe(false);
    expect(worker({ ...engine, KS_REELS_PUBLISH_UNAPPROVED: '0' }).cutroomV2?.publishUnapproved).toBe(false);
    expect(worker({ ...engine, KS_REELS_PUBLISH_UNAPPROVED: '1' }).cutroomV2?.publishUnapproved).toBe(true);
    for (const bad of ['yes', '2', 'true', '-1'])
      expect(configurationError(() => worker({ ...engine, KS_REELS_PUBLISH_UNAPPROVED: bad })).problems).toEqual([
        expect.stringMatching(/^KS_REELS_PUBLISH_UNAPPROVED: /),
      ]);
  });

  it('reads the limits of a Reel for every Scroll (#1063, D-517) in the worker, off with no orders by default, and needs the engine when on', () => {
    const token = 'tok_abcdefghijklmnopqrstuvwxyz0123456789';
    const engine = {
      KS_CUTROOM_V2_URL: 'http://127.0.0.1:8798',
      KS_CUTROOM_V2_TOKEN: token,
      KS_MEDIA_ROOT: '/srv/media',
    };
    const worker = (extra: Record<string, string>) =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', ...extra });
    expect(worker({}).libraryReel).toEqual({ enabled: false, dailyCap: 0, spendCapUsd: 0, takes: 2 });
    expect(
      worker({
        ...engine,
        KS_LIBRARY_REEL_ENABLED: '1',
        KS_LIBRARY_REEL_DAILY_CAP: '60',
        KS_LIBRARY_REEL_SPEND_CAP_USD: '31.8',
        KS_LIBRARY_REEL_TAKES: '3',
      }).libraryReel,
    ).toEqual({ enabled: true, dailyCap: 60, spendCapUsd: 31.8, takes: 3 });
    // Without the engine the switch is refused, by its variable's name.
    expect(configurationError(() => worker({ KS_LIBRARY_REEL_ENABLED: '1' })).problems).toEqual([
      'KS_LIBRARY_REEL_ENABLED: needs_cutroom_v2',
    ]);
    // A cap of 0 is allowed (it orders nothing); a negative, fractional or absurd number is a typing mistake.
    expect(worker({ KS_LIBRARY_REEL_DAILY_CAP: '0', KS_LIBRARY_REEL_SPEND_CAP_USD: '0' }).libraryReel).toMatchObject({
      dailyCap: 0,
      spendCapUsd: 0,
    });
    for (const [name, bad] of [
      ['KS_LIBRARY_REEL_ENABLED', 'yes'],
      ['KS_LIBRARY_REEL_DAILY_CAP', '-1'],
      ['KS_LIBRARY_REEL_DAILY_CAP', '2.5'],
      ['KS_LIBRARY_REEL_DAILY_CAP', 'many'],
      ['KS_LIBRARY_REEL_SPEND_CAP_USD', '-0.5'],
      ['KS_LIBRARY_REEL_SPEND_CAP_USD', 'lots'],
      ['KS_LIBRARY_REEL_TAKES', '0'],
      ['KS_LIBRARY_REEL_TAKES', '1.5'],
    ] as const)
      expect(configurationError(() => worker({ [name]: bad })).problems, `${name}=${bad}`).toEqual([
        expect.stringMatching(new RegExp(`^${name}: `)),
      ]);
  });

  it('reads cutroom-v2 in the worker only, needs its address and token together, keeps the token out of every message, and serves the world switch', () => {
    const token = 'tok_abcdefghijklmnopqrstuvwxyz0123456789';
    const engine = {
      KS_CUTROOM_V2_URL: 'http://127.0.0.1:8798',
      KS_CUTROOM_V2_TOKEN: token,
      KS_MEDIA_ROOT: '/srv/media',
    };
    const worker = (extra: Record<string, string>) =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', ...extra });
    // A world without the engine has no settings for it: the Reel queue is not served and the API can still say so.
    expect(worker({}).cutroomV2).toBeUndefined();
    expect(worker(engine).cutroomV2).toEqual({
      origin: 'http://127.0.0.1:8798',
      token,
      mediaRoot: '/srv/media',
      ffprobePath: '/usr/bin/ffprobe',
      publishUnapproved: false,
    });
    expect(worker({ ...engine, KS_FFPROBE_PATH: '/opt/ffprobe' }).cutroomV2?.ffprobePath).toBe('/opt/ffprobe');
    // The address and the token come together, the media folder with them, and only where a Reel may be ordered.
    expect(
      configurationError(() => worker({ KS_CUTROOM_V2_URL: engine.KS_CUTROOM_V2_URL, KS_MEDIA_ROOT: '/srv/media' }))
        .problems,
    ).toEqual(['KS_CUTROOM_V2_URL: needs_the_token_too']);
    expect(
      configurationError(() => worker({ KS_CUTROOM_V2_TOKEN: token, KS_MEDIA_ROOT: '/srv/media' })).problems,
    ).toEqual(['KS_CUTROOM_V2_URL: needs_the_token_too']);
    expect(
      configurationError(() => worker({ KS_CUTROOM_V2_URL: engine.KS_CUTROOM_V2_URL, KS_CUTROOM_V2_TOKEN: token }))
        .problems,
    ).toEqual(['KS_MEDIA_ROOT: missing_or_wrong_type']);
    expect(
      configurationError(() => worker({ ...engine, KS_CUTROOM_V2_URL: 'http://example.com:8798' })).problems,
    ).toEqual(['KS_CUTROOM_V2_URL: invalid_format']);
    const live = configurationError(() => readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'live', ...engine }));
    expect(live.problems).toContain('KS_CUTROOM_V2_URL: refused_in_this_world');
    // A bad token is named by its variable and never by its value.
    const bad = configurationError(() => worker({ ...engine, KS_CUTROOM_V2_TOKEN: 'short token' }));
    expect(bad.problems).toHaveLength(1);
    expect(JSON.stringify(bad.problems)).not.toContain('short token');
    // The world's switch: the API may say Reels are made here only where the worker holds the engine's settings.
    expect(configurationError(() => worker({ KS_ROOMS_REEL_ENABLED: '1' })).problems).toEqual([
      'KS_ROOMS_REEL_ENABLED: needs_cutroom_v2',
    ]);
    expect(worker({ ...engine, KS_ROOMS_REEL_ENABLED: '1' }).roomReel.enabled).toBe(true);
    const api = (extra: Record<string, string>) =>
      readApiConfig({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', KS_WORLD: 'local', ...extra });
    expect(api({ KS_ROOMS_REEL_ENABLED: '1' }).roomReel.enabled).toBe(true);
    // The API never reads the token, whatever the environment holds.
    expect(JSON.stringify(api({ ...engine, KS_ROOMS_REEL_ENABLED: '1' }))).not.toContain(token);
  });

  it('reads when an engine room opens, how long an invitation and a rested room last, and how many rooms a night writes', () => {
    const worker = (extra: Record<string, string>) =>
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', ...extra });
    expect(
      worker({
        KS_MATCHMAKER_OPEN_AT: '3',
        KS_MATCHMAKER_INVITE_DAYS: '5',
        KS_MATCHMAKER_ROOMS_PER_NIGHT: '2',
        KS_ROOMS_RESTING_DELETE_DAYS: '30',
      }),
    ).toMatchObject({
      matchmaker: { openAt: 3, inviteDays: 5, roomsPerNight: 2 },
      roomRestingDeleteDays: 30,
    });
    for (const name of [
      'KS_MATCHMAKER_OPEN_AT',
      'KS_MATCHMAKER_INVITE_DAYS',
      'KS_MATCHMAKER_ROOMS_PER_NIGHT',
      'KS_ROOMS_RESTING_DELETE_DAYS',
    ])
      for (const bad of ['0', '-1', '2.5', 'many'])
        expect(configurationError(() => worker({ [name]: bad })).problems, `${name}=${bad}`).toHaveLength(1);
    // A room cannot need more yeses than it holds people.
    expect(configurationError(() => worker({ KS_MATCHMAKER_OPEN_AT: '5' })).problems).toEqual([
      'KS_MATCHMAKER_OPEN_AT: must_not_exceed_min_group',
    ]);
    const api = (extra: Record<string, string>) =>
      readApiConfig({ ...production, DATABASE_URL: secretUrl, PORT: '4330', ...release, ...extra });
    expect(api({}).matchmakerOpenAt).toBe(2);
    expect(api({ KS_MATCHMAKER_OPEN_AT: '3' }).matchmakerOpenAt).toBe(3);
    // The API checks a changed answer against the limit of rooms, and writes the cooldown a "Not now" starts.
    expect(api({})).toMatchObject({ matchmakerMaxEngineRooms: 3, matchmakerDeclineCooldownDays: 30 });
    expect(api({ KS_MATCHMAKER_MAX_ENGINE_ROOMS: '2', KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS: '7' })).toMatchObject({
      matchmakerMaxEngineRooms: 2,
      matchmakerDeclineCooldownDays: 7,
    });
    for (const name of ['KS_MATCHMAKER_MAX_ENGINE_ROOMS', 'KS_MATCHMAKER_DECLINE_COOLDOWN_DAYS'])
      for (const bad of ['0', '-1', '2.5', 'many'])
        expect(configurationError(() => api({ [name]: bad })).problems, `${name}=${bad}`).toHaveLength(1);
  });

  it('keeps half of every daily cap for roles a person asks for, and reads the share as whole percent', () => {
    const env = { DATABASE_URL: secretUrl, KS_WORLD: 'local' };
    expect(readWorkerConfig(env).reasoning.backgroundSharePercent).toBe(50);
    expect(
      readWorkerConfig({ ...env, KS_REASONING_BACKGROUND_SHARE_PERCENT: '0' }).reasoning.backgroundSharePercent,
    ).toBe(0);
    expect(
      readScrollProductionOperatorConfig({ ...env, KS_REASONING_BACKGROUND_SHARE_PERCENT: '100' }).reasoning
        .backgroundSharePercent,
    ).toBe(100);
    for (const bad of ['101', '-1', '12.5', 'half'])
      expect(
        configurationError(() => readWorkerConfig({ ...env, KS_REASONING_BACKGROUND_SHARE_PERCENT: bad })).problems,
      ).toHaveLength(1);
  });
  it('reads the production generation the Scroll consumer works under', () => {
    expect(readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local' }).scrollProductionGeneration).toBe(1);
    expect(
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_SCROLL_PRODUCTION_GENERATION: '2' })
        .scrollProductionGeneration,
    ).toBe(2);
  });
  it('keeps the release policy off in every world until the owner sets its switch, with a cap of five a day (#674, D-418)', () => {
    for (const world of ['local', 'ci', 'dev', 'stage', 'live'])
      expect(readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: world }).contentAutoRelease).toEqual({
        enabled: false,
        dailyCap: 5,
      });
    const env = { DATABASE_URL: secretUrl, KS_WORLD: 'dev' };
    expect(readWorkerConfig({ ...env, KS_CONTENT_AUTO_RELEASE_ENABLED: '1' }).contentAutoRelease).toEqual({
      enabled: true,
      dailyCap: 5,
    });
    expect(
      readWorkerConfig({ ...env, KS_CONTENT_AUTO_RELEASE_ENABLED: '1', KS_CONTENT_AUTO_RELEASE_DAILY_CAP: '12' })
        .contentAutoRelease,
    ).toEqual({ enabled: true, dailyCap: 12 });
    expect(readWorkerConfig({ ...env, KS_CONTENT_AUTO_RELEASE_ENABLED: '0' }).contentAutoRelease.enabled).toBe(false);
    // Only `0` and `1` are accepted: a switch that read "true" or "yes" as on or as off would be a way to release by accident.
    for (const bad of ['true', 'yes', 'on', ''])
      expect(
        configurationError(() => readWorkerConfig({ ...env, KS_CONTENT_AUTO_RELEASE_ENABLED: bad })).problems,
      ).toEqual(['KS_CONTENT_AUTO_RELEASE_ENABLED: not_allowed']);
    for (const bad of ['0', '501', '-1', '2.5', 'many'])
      expect(() => readWorkerConfig({ ...env, KS_CONTENT_AUTO_RELEASE_DAILY_CAP: bad })).toThrow(ConfigurationError);
  });
  it('reads the release policy’s switch and cap for the operator’s status as the worker reads them', () => {
    expect(readContentAutoReleaseSettings({})).toEqual({ enabled: false, dailyCap: 5 });
    expect(
      readContentAutoReleaseSettings({ KS_CONTENT_AUTO_RELEASE_ENABLED: '1', KS_CONTENT_AUTO_RELEASE_DAILY_CAP: '3' }),
    ).toEqual({ enabled: true, dailyCap: 3 });
    expect(() => readContentAutoReleaseSettings({ KS_CONTENT_AUTO_RELEASE_ENABLED: 'true' })).toThrow(
      ConfigurationError,
    );
  });
  it('defaults the commit and artifact outside production, but never the world', () => {
    const config = readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local' });
    expect(config).toMatchObject({
      nodeEnv: 'development',
      world: 'local',
      commit: 'unknown',
      artifactSha256: 'unknown',
    });
    for (const nodeEnv of [undefined, 'development', 'test']) {
      const env = {
        DATABASE_URL: secretUrl,
        PORT: '4330',
        ...agentMail,
        ...(nodeEnv === undefined ? {} : { NODE_ENV: nodeEnv }),
      };
      expect(configurationError(() => readWorkerConfig(env)).problems).toEqual(['KS_WORLD: missing_or_wrong_type']);
      expect(configurationError(() => readApiConfig(env)).problems).toEqual(['KS_WORLD: missing_or_wrong_type']);
    }
    // A missing world cannot enable the test-only caller adapter.
    expect(
      configurationError(() =>
        readApiConfig({
          NODE_ENV: 'test',
          DATABASE_URL: secretUrl,
          PORT: '4330',
          KS_AUTH_ADAPTER: 'test-bearer',
          KS_MAIL_SENDER: 'fixture',
        }),
      ).problems,
    ).toEqual(['KS_WORLD: missing_or_wrong_type', 'KS_MAIL_SENDER: refused_in_this_world']);
  });

  it('requires the world for the migration command too', () => {
    expect(configurationError(() => readMigrateConfig({ DATABASE_URL: secretUrl })).problems).toEqual([
      'KS_WORLD: missing_or_wrong_type',
    ]);
    const config = readMigrateConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'stage' });
    expect(config.world).toBe('stage');
    expect(config.database.applicationName).toBe('knowscroll-migrate-stage');
    expect(config.pageSearch).toBe(false);
  });

  it('tells the migration command whether the world searches the web, so the brief queue gets the claim that needs (#895)', () => {
    const base = { DATABASE_URL: secretUrl, KS_WORLD: 'dev' };
    const on = { ...base, KS_RESEARCH_SEARCH_ENABLED: '1', KS_RESEARCH_SEARCH_DAILY_CAP: '20' };
    expect(readMigrateConfig(on).pageSearch).toBe(true);
    // Off unless the switch is on and the cap is above 0, as the worker reads them.
    expect(readMigrateConfig(base).pageSearch).toBe(false);
    expect(readMigrateConfig({ ...on, KS_RESEARCH_SEARCH_ENABLED: '0' }).pageSearch).toBe(false);
    expect(readMigrateConfig({ ...on, KS_RESEARCH_SEARCH_DAILY_CAP: '0' }).pageSearch).toBe(false);
    expect(readMigrateConfig({ ...base, KS_RESEARCH_SEARCH_ENABLED: '1' }).pageSearch).toBe(false);
    // A typo in a setting of the worker never stops a deploy: the worker refuses it, not the migration.
    expect(
      readMigrateConfig({ ...base, KS_RESEARCH_SEARCH_ENABLED: 'yes', KS_RESEARCH_SEARCH_DAILY_CAP: 'x' }).pageSearch,
    ).toBe(false);
    // The key is the worker's: the migration neither needs nor reads it.
    expect(readMigrateConfig(on)).not.toHaveProperty('serper');
  });

  it('reports release identity and process problems together', () => {
    const error = configurationError(() =>
      readApiConfig({ NODE_ENV: 'production', DATABASE_URL: 'mysql://x', PORT: 'not-a-port' }),
    );
    expect(error.problems.map((problem) => problem.split(':')[0])).toEqual([
      'KS_WORLD',
      'KS_COMMIT',
      'KS_ARTIFACT_SHA256',
      'DATABASE_URL',
      'PORT',
      'KS_PUBLIC_ORIGIN',
      'AGENTMAIL_API_KEY',
      'AGENTMAIL_INBOX_ID',
    ]);
    for (const problem of error.problems) expect(problem).toMatch(/^[A-Z][A-Z0-9_]*: [a-z_]+$/);
  });

  it('refuses the test-only caller adapter unless NODE_ENV=test in a ci or local world', () => {
    const problemsOf = (env: Record<string, string>) =>
      configurationError(() =>
        readApiConfig({ DATABASE_URL: secretUrl, PORT: '4330', KS_AUTH_ADAPTER: 'test-bearer', ...agentMail, ...env }),
      ).problems;
    expect(problemsOf({ ...production, ...release })).toContain('KS_AUTH_ADAPTER: refused_outside_test');
    expect(problemsOf({ NODE_ENV: 'development', KS_WORLD: 'local' })).toContain(
      'KS_AUTH_ADAPTER: refused_outside_test',
    );
    for (const world of ['dev', 'stage', 'live'])
      expect(problemsOf({ NODE_ENV: 'test', KS_WORLD: world })).toEqual(['KS_AUTH_ADAPTER: refused_in_this_world']);
    for (const world of ['ci', 'local']) {
      expect(
        readApiConfig({
          NODE_ENV: 'test',
          KS_WORLD: world,
          DATABASE_URL: secretUrl,
          PORT: '4330',
          KS_AUTH_ADAPTER: 'test-bearer',
          KS_MAIL_SENDER: 'fixture',
        }).authAdapter,
      ).toBe('test-bearer');
    }
  });

  it('requires the personal-scope lock wait to end before the statement timeout', () => {
    for (const read of [readApiConfig, readWorkerConfig]) {
      const error = configurationError(() =>
        read({
          KS_WORLD: 'local',
          DATABASE_URL: secretUrl,
          PORT: '4330',
          ...agentMail,
          KS_SCOPE_LOCK_TIMEOUT_MS: '20000',
          KS_DB_STATEMENT_TIMEOUT_MS: '15000',
        }),
      );
      expect(error.problems).toEqual(['KS_SCOPE_LOCK_TIMEOUT_MS: must_be_below_statement_timeout']);
    }
  });

  it('never echoes a value in its problems', () => {
    const error = configurationError(() =>
      readApiConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://root:hunter2-very-secret@db/x',
        PORT: 'hunter2-very-secret',
        KS_WORLD: 'Hunter2-Very-Secret',
        KS_COMMIT: 'hunter2-very-secret',
        KS_ARTIFACT_SHA256: 'x',
        KS_PUBLIC_ORIGIN: 'http://hunter2-very-secret.example',
        AGENTMAIL_API_KEY: 'hunter2-very-secret',
        AGENTMAIL_INBOX_ID: 'hunter2-very-secret',
        AGENTMAIL_BASE_URL: 'https://hunter2-very-secret.example',
        KS_ALLOW_OPERATOR_SIGN_IN: 'hunter2-very-secret',
      }),
    );
    expect(error.message).not.toContain('hunter2');
    expect(error.message.toLowerCase()).not.toContain('hunter2');
    expect(error.problems.length).toBeGreaterThan(0);
  });

  describe('sign-in settings (D-007, D-022)', () => {
    const local = { NODE_ENV: 'test', KS_WORLD: 'ci', DATABASE_URL: secretUrl, PORT: '4330' };
    const problemsOf = (env: Record<string, string>) => configurationError(() => readApiConfig(env)).problems;

    it('refuses to start in production without AgentMail fully configured', () => {
      const base = { ...release, NODE_ENV: 'production', DATABASE_URL: secretUrl, PORT: '4330' };
      const origin = { KS_PUBLIC_ORIGIN: 'https://app.dev.knowscroll.space' };
      expect(problemsOf({ ...base, ...origin })).toEqual([
        'AGENTMAIL_API_KEY: missing_or_wrong_type',
        'AGENTMAIL_INBOX_ID: missing_or_wrong_type',
      ]);
      expect(problemsOf({ ...base, ...origin, AGENTMAIL_API_KEY: agentMail.AGENTMAIL_API_KEY })).toEqual([
        'AGENTMAIL_INBOX_ID: missing_or_wrong_type',
      ]);
      expect(problemsOf({ ...base, ...origin, ...agentMail, AGENTMAIL_API_KEY: '' })).toEqual([
        'AGENTMAIL_API_KEY: out_of_range',
      ]);
      // No other base URL (a redirect of the key to another host) in production.
      expect(problemsOf({ ...base, ...origin, ...agentMail, AGENTMAIL_BASE_URL: 'http://127.0.0.1:9' })).toEqual([
        'AGENTMAIL_BASE_URL: refused_in_production',
      ]);
    });

    it('refuses the fixture mail sender outside NODE_ENV=test in a ci or local world', () => {
      expect(
        problemsOf({ ...production, ...release, DATABASE_URL: secretUrl, PORT: '4330', KS_MAIL_SENDER: 'fixture' }),
      ).toEqual(['KS_MAIL_SENDER: refused_outside_test']);
      for (const world of ['dev', 'stage', 'live'])
        expect(problemsOf({ ...local, KS_WORLD: world, KS_MAIL_SENDER: 'fixture' })).toEqual([
          'KS_MAIL_SENDER: refused_in_this_world',
        ]);
      expect(problemsOf({ ...local, KS_MAIL_SENDER: 'file' })).toEqual(['KS_MAIL_SENDER: not_allowed']);
      expect(
        readApiConfig({ ...local, KS_MAIL_SENDER: 'fixture', KS_FIXTURE_MAIL_FILE: '/tmp/outbox' }).identity.mail,
      ).toEqual({ sender: 'fixture', outboxFile: '/tmp/outbox' });
    });

    it('requires an HTTPS public origin in production, except on a loopback host', () => {
      const base = { ...release, ...agentMail, NODE_ENV: 'production', DATABASE_URL: secretUrl, PORT: '4330' };
      expect(problemsOf(base)).toEqual(['KS_PUBLIC_ORIGIN: missing_or_wrong_type']);
      expect(problemsOf({ ...base, KS_PUBLIC_ORIGIN: 'http://app.dev.knowscroll.space' })).toEqual([
        'KS_PUBLIC_ORIGIN: https_required',
      ]);
      expect(problemsOf({ ...base, KS_PUBLIC_ORIGIN: 'https://app.dev.knowscroll.space/path' })).toEqual([
        'KS_PUBLIC_ORIGIN: invalid_format',
      ]);
      expect(readApiConfig({ ...base, KS_PUBLIC_ORIGIN: 'http://127.0.0.1:4399' }).identity).toMatchObject({
        publicOrigin: 'http://127.0.0.1:4399',
        secureCookies: false,
      });
      expect(readApiConfig({ ...local, ...agentMail }).identity.publicOrigin).toBe('http://127.0.0.1:4330');
    });

    const pattern = { KS_OPERATOR_SIGN_IN_PATTERN: '*@test.knowscroll.space' };

    it('keeps native sign-in binding off unless it is exactly 1 (re-review N1)', () => {
      const env = { ...local, ...agentMail };
      expect(readApiConfig(env).identity.nativeSignInBinding).toBe(false);
      expect(readApiConfig({ ...env, KS_NATIVE_SIGN_IN_BINDING: '1' }).identity.nativeSignInBinding).toBe(true);
      for (const value of ['true', 'yes', '0', ' 1'])
        expect(problemsOf({ ...env, KS_NATIVE_SIGN_IN_BINDING: value })).toEqual([
          'KS_NATIVE_SIGN_IN_BINDING: not_allowed',
        ]);
    });

    it('accepts operator sign-in only as exactly 1, with a disposable pattern, in an allow-listed world', () => {
      const env = { ...local, ...agentMail };
      expect(readApiConfig(env).identity.operatorSignIn).toBeUndefined();
      expect(readApiConfig({ ...env, KS_ALLOW_OPERATOR_SIGN_IN: '1', ...pattern }).identity.operatorSignIn).toEqual({
        pattern: '*@test.knowscroll.space',
      });
      for (const value of ['true', 'yes', '0', ' 1'])
        expect(problemsOf({ ...env, KS_ALLOW_OPERATOR_SIGN_IN: value, ...pattern })).toEqual([
          'KS_ALLOW_OPERATOR_SIGN_IN: not_allowed',
        ]);
      expect(problemsOf({ ...env, KS_ALLOW_OPERATOR_SIGN_IN: '1' })).toEqual([
        'KS_OPERATOR_SIGN_IN_PATTERN: missing_or_wrong_type',
      ]);
      for (const bad of ['*@*.test', '*@gmail', 'someone*@*', '*@Test.example.com'])
        expect(problemsOf({ ...env, KS_ALLOW_OPERATOR_SIGN_IN: '1', KS_OPERATOR_SIGN_IN_PATTERN: bad })).toEqual([
          'KS_OPERATOR_SIGN_IN_PATTERN: invalid_format',
        ]);
      // An allow-list (review m3): live, and a production world under any other name, are refused.
      for (const world of ['live', 'prod', 'production', 'live-2'])
        expect(
          configurationError(() =>
            readApiConfig({
              ...production,
              ...release,
              KS_WORLD: world,
              DATABASE_URL: secretUrl,
              PORT: '4310',
              KS_ALLOW_OPERATOR_SIGN_IN: '1',
              ...pattern,
            }),
          ).problems,
          world,
        ).toEqual(['KS_ALLOW_OPERATOR_SIGN_IN: refused_in_this_world']);
    });

    it('refuses the operator command outside dev, stage, ci and local, without the flag, and without a pattern', () => {
      const env = {
        KS_WORLD: 'dev',
        DATABASE_URL: secretUrl,
        KS_PUBLIC_ORIGIN: 'https://app.dev.knowscroll.space',
        ...pattern,
      };
      expect(configurationError(() => readOperatorConfig(env)).problems).toEqual([
        'KS_ALLOW_OPERATOR_SIGN_IN: not_enabled',
      ]);
      expect(
        configurationError(() => readOperatorConfig({ ...env, KS_ALLOW_OPERATOR_SIGN_IN: 'true' })).problems,
      ).toEqual(['KS_ALLOW_OPERATOR_SIGN_IN: not_enabled']);
      for (const world of ['live', 'prod', 'production', 'live-2'])
        expect(
          configurationError(() => readOperatorConfig({ ...env, KS_WORLD: world, KS_ALLOW_OPERATOR_SIGN_IN: '1' }))
            .problems,
          world,
        ).toEqual(['KS_WORLD: operator_sign_in_refused_in_this_world']);
      expect(
        configurationError(() =>
          readOperatorConfig({ ...env, KS_ALLOW_OPERATOR_SIGN_IN: '1', KS_OPERATOR_SIGN_IN_PATTERN: '' }),
        ).problems,
      ).toEqual(['KS_OPERATOR_SIGN_IN_PATTERN: missing_or_wrong_type']);
      expect(readOperatorConfig({ ...env, KS_ALLOW_OPERATOR_SIGN_IN: '1' })).toMatchObject({
        world: 'dev',
        publicOrigin: 'https://app.dev.knowscroll.space',
        pattern: '*@test.knowscroll.space',
        database: { applicationName: 'knowscroll-operator-dev' },
      });
    });
  });

  it('defaults the worker to no reasoning provider, with bounded caps and protected-request limits', () => {
    const config = readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local' });
    expect(config.reasoning).toEqual({
      provider: 'none',
      supportRepairChecker: 'minimax',
      supportRepair: 'on',
      productionEnabled: false,
      roomEnabled: false,
      roomGeneration: 1,
      roomFeedEnabled: false,
      caps: {
        global: { requestsPerDay: 300, tokensPerDay: 3_000_000 },
        scope: { requestsPerDay: 60, tokensPerDay: 600_000 },
        productionScope: { requestsPerDay: 200, tokensPerDay: 3_000_000 },
        roomScope: { requestsPerDay: 100, tokensPerDay: 1_000_000 },
        roleDefault: { requestsPerDay: 200, tokensPerDay: 2_000_000 },
      },
      backgroundSharePercent: 50,
      ambientSharePercent: 30,
      maxRequestBytes: 262_144,
      requestRetentionSeconds: 48 * 3600,
    });
  });

  it('enables nonpersonal production only with the explicit worker setting', () => {
    expect(
      readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_REASONING_PRODUCTION_ENABLED: '1' }).reasoning
        .productionEnabled,
    ).toBe(true);
    expect(
      configurationError(() =>
        readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_REASONING_PRODUCTION_ENABLED: 'true' }),
      ).problems,
    ).toEqual(['KS_REASONING_PRODUCTION_ENABLED: not_allowed']);
  });

  it('requires a token-plan MiniMax key only for the minimax provider, and never echoes it', () => {
    // Fixture keys only.
    const fixtureKey = 'sk-cp-FIXTUREfixtureFIXTUREfixture0000';
    const problemsOf = (env: Record<string, string>) =>
      configurationError(() =>
        readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_REASONING_PROVIDER: 'minimax', ...env }),
      );
    expect(problemsOf({}).problems).toEqual(['MINIMAX_API_KEY: missing_or_wrong_type']);
    const wrongShape = problemsOf({ MINIMAX_API_KEY: 'sk-payg-hunter2-very-secret-key' });
    expect(wrongShape.problems).toEqual(['MINIMAX_API_KEY: invalid_format']);
    expect(wrongShape.message).not.toContain('hunter2');
    expect(
      configurationError(() =>
        readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local', KS_REASONING_PROVIDER: 'openai' }),
      ).problems,
    ).toEqual(['KS_REASONING_PROVIDER: not_allowed']);
    expect(
      configurationError(() =>
        readWorkerConfig({
          DATABASE_URL: secretUrl,
          KS_WORLD: 'local',
          KS_REASONING_PROVIDER: 'minimax',
          MINIMAX_API_KEY: fixtureKey,
          KS_MINIMAX_MODEL: 'MiniMax-M3.1-Flash-Preview',
        }),
      ).problems,
    ).toEqual(['KS_MINIMAX_MODEL: not_allowed']);
    // A floor of 0 would switch the quota preflight off: refused.
    expect(
      configurationError(() =>
        readWorkerConfig({
          DATABASE_URL: secretUrl,
          KS_WORLD: 'local',
          KS_REASONING_PROVIDER: 'minimax',
          MINIMAX_API_KEY: fixtureKey,
          KS_MINIMAX_QUOTA_FLOOR_PERCENT: '0',
        }),
      ).problems,
    ).toEqual(['KS_MINIMAX_QUOTA_FLOOR_PERCENT: out_of_range']);
    const config = readWorkerConfig({
      DATABASE_URL: secretUrl,
      KS_WORLD: 'local',
      KS_REASONING_PROVIDER: 'minimax',
      MINIMAX_API_KEY: fixtureKey,
      KS_REASONING_SCOPE_REQUESTS_PER_DAY: '5',
    });
    expect(config.reasoning.minimax).toEqual({
      apiKey: fixtureKey,
      model: 'MiniMax-M3.1-Flash',
      requestTimeoutMs: 240_000,
      quotaFloorPercent: 25,
    });
    expect(config.reasoning.caps.scope.requestsPerDay).toBe(5);
  });

  it('gives a reasoning request four minutes by default, accepts five and refuses more', () => {
    // A Scroll writer request took up to 126 s on MiniMax-M3.1-Flash; an attempt cut off after the
    // request left is `unknown` and never resent, so the default must not sit near the real latency.
    const env = {
      DATABASE_URL: secretUrl,
      KS_WORLD: 'local',
      KS_REASONING_PROVIDER: 'minimax',
      MINIMAX_API_KEY: 'sk-cp-FIXTUREfixtureFIXTUREfixture0000',
    };
    expect(readWorkerConfig(env).reasoning.minimax?.requestTimeoutMs).toBe(240_000);
    expect(
      readWorkerConfig({ ...env, KS_MINIMAX_REQUEST_TIMEOUT_MS: '300000' }).reasoning.minimax?.requestTimeoutMs,
    ).toBe(300_000);
    expect(
      configurationError(() => readWorkerConfig({ ...env, KS_MINIMAX_REQUEST_TIMEOUT_MS: '300001' })).problems,
    ).toEqual(['KS_MINIMAX_REQUEST_TIMEOUT_MS: out_of_range']);
  });

  it('has the Anthropic provider off by default, and asks for a Console key only when the Sonnet writer is switched on', () => {
    // Fixture keys only.
    const base = { DATABASE_URL: secretUrl, KS_WORLD: 'local' };
    const fixtureKey = 'sk-ant-api03-FIXTUREfixtureFIXTUREfixture0000';
    expect(readWorkerConfig(base).reasoning.anthropic).toBeUndefined();
    // A key in the environment without the switch is ignored, and is not even checked.
    expect(readWorkerConfig({ ...base, ANTHROPIC_API_KEY: 'whatever' }).reasoning.anthropic).toBeUndefined();
    const problemsOf = (env: Record<string, string>) =>
      configurationError(() => readWorkerConfig({ ...base, KS_SCROLL_WRITER_ANTHROPIC_ENABLED: '1', ...env }));
    expect(problemsOf({}).problems).toEqual(['ANTHROPIC_API_KEY: missing_or_wrong_type']);
    expect(problemsOf({ ANTHROPIC_API_KEY: '' }).problems).toEqual(['ANTHROPIC_API_KEY: missing_or_wrong_type']);
    for (const wrong of [
      'sk-cp-hunter2-very-secret-key-000',
      'sk-ant-hunter2',
      'sk-ant-admin01-hunter2-secret-000000',
    ]) {
      const refused = problemsOf({ ANTHROPIC_API_KEY: wrong });
      expect(refused.problems).toEqual(['ANTHROPIC_API_KEY: invalid_format']);
      expect(refused.message).not.toContain('hunter2');
    }
    expect(problemsOf({ ANTHROPIC_API_KEY: fixtureKey, KS_ANTHROPIC_MODEL: 'claude-opus-5-5' }).problems).toEqual([
      'KS_ANTHROPIC_MODEL: not_allowed',
    ]);
    expect(problemsOf({ ANTHROPIC_API_KEY: fixtureKey, KS_ANTHROPIC_REQUEST_TIMEOUT_MS: '300001' }).problems).toEqual([
      'KS_ANTHROPIC_REQUEST_TIMEOUT_MS: out_of_range',
    ]);
    const config = readWorkerConfig({
      ...base,
      KS_SCROLL_WRITER_ANTHROPIC_ENABLED: '1',
      ANTHROPIC_API_KEY: fixtureKey,
      KS_REASONING_ANTHROPIC_WRITER_REQUESTS_PER_DAY: '90',
    });
    expect(config.reasoning.provider).toBe('none');
    expect(config.reasoning.anthropic).toEqual({
      apiKey: fixtureKey,
      model: 'claude-sonnet-5-5',
      requestTimeoutMs: 240_000,
      writerCap: { requestsPerDay: 90, tokensPerDay: 3_000_000 },
      judgeCap: { requestsPerDay: 40, tokensPerDay: 400_000 },
      supportCheckCap: { requestsPerDay: 120, tokensPerDay: 1_200_000 },
    });
  });

  it('has the support repair checked by MiniMax unless the world says Sonnet, which needs the Anthropic provider and has a cap of its own (D-484)', () => {
    const base = { DATABASE_URL: secretUrl, KS_WORLD: 'local' };
    const fixtureKey = 'sk-ant-api03-FIXTUREfixtureFIXTUREfixture0000';
    expect(readWorkerConfig(base).reasoning.supportRepairChecker).toBe('minimax');
    expect(
      readWorkerConfig({ ...base, KS_SCROLL_SUPPORT_REPAIR_CHECKER: 'minimax' }).reasoning.supportRepairChecker,
    ).toBe('minimax');
    // Sonnet without the provider is a configuration error, whatever else is set.
    expect(
      configurationError(() => readWorkerConfig({ ...base, KS_SCROLL_SUPPORT_REPAIR_CHECKER: 'anthropic' })).problems,
    ).toEqual(['KS_SCROLL_SUPPORT_REPAIR_CHECKER: needs_anthropic_enabled']);
    expect(
      configurationError(() => readWorkerConfig({ ...base, KS_SCROLL_SUPPORT_REPAIR_CHECKER: 'gpt' })).problems,
    ).toEqual(['KS_SCROLL_SUPPORT_REPAIR_CHECKER: not_allowed']);
    const sonnet = readWorkerConfig({
      ...base,
      KS_SCROLL_WRITER_ANTHROPIC_ENABLED: '1',
      ANTHROPIC_API_KEY: fixtureKey,
      KS_SCROLL_SUPPORT_REPAIR_CHECKER: 'anthropic',
      KS_REASONING_SUPPORT_CHECK_REQUESTS_PER_DAY: '60',
    });
    expect(sonnet.reasoning.supportRepairChecker).toBe('anthropic');
    expect(sonnet.reasoning.anthropic?.supportCheckCap).toEqual({ requestsPerDay: 60, tokensPerDay: 1_200_000 });
  });

  it('has the support repair on unless the world says off (D-487): `on` and `off` are the only values', () => {
    const base = { DATABASE_URL: secretUrl, KS_WORLD: 'local' };
    expect(readWorkerConfig(base).reasoning.supportRepair).toBe('on');
    expect(readWorkerConfig({ ...base, KS_SCROLL_SUPPORT_REPAIR: 'on' }).reasoning.supportRepair).toBe('on');
    expect(readWorkerConfig({ ...base, KS_SCROLL_SUPPORT_REPAIR: 'off' }).reasoning.supportRepair).toBe('off');
    for (const wrong of ['0', 'false', 'ON', '1', ''])
      expect(configurationError(() => readWorkerConfig({ ...base, KS_SCROLL_SUPPORT_REPAIR: wrong })).problems).toEqual(
        ['KS_SCROLL_SUPPORT_REPAIR: not_allowed'],
      );
  });

  it('has web search off, with a cap of 0 and no key, in every world by default', () => {
    for (const world of ['local', 'dev', 'stage', 'live']) {
      const config = readWorkerConfig({ DATABASE_URL: secretUrl, KS_WORLD: world });
      expect(config.researchSearch).toEqual({ enabled: false, dailyCap: 0 });
    }
    expect(readResearchSearchOperatorConfig({})).toEqual({ enabled: false, dailyCap: 0 });
  });

  it('requires a Serper key in its shape only when search is on, and never echoes it', () => {
    const base = { DATABASE_URL: secretUrl, KS_WORLD: 'local' };
    const on = (env: Record<string, string>) =>
      configurationError(() => readWorkerConfig({ ...base, KS_RESEARCH_SEARCH_ENABLED: '1', ...env }));
    expect(on({}).problems).toEqual(['SERPER_API_KEY: missing_or_wrong_type']);
    const wrongShape = on({ SERPER_API_KEY: 'hunter2 very secret key "quoted"' });
    expect(wrongShape.problems).toEqual(['SERPER_API_KEY: invalid_format']);
    expect(wrongShape.message).not.toContain('hunter2');
    expect(on({ SERPER_API_KEY: 'short' }).problems).toEqual(['SERPER_API_KEY: invalid_format']);
    // A key that is not needed is not checked: search stays off.
    expect(readWorkerConfig({ ...base, SERPER_API_KEY: 'not a key at all' }).researchSearch).toEqual({
      enabled: false,
      dailyCap: 0,
    });
    const fixtureKey = 'FIXTUREserperKEY0123456789abcdef0123';
    expect(
      readWorkerConfig({ ...base, KS_RESEARCH_SEARCH_ENABLED: '1', SERPER_API_KEY: fixtureKey }).researchSearch,
    ).toEqual({
      enabled: true,
      dailyCap: 0,
      serper: { apiKey: fixtureKey, timeoutMs: 15_000 },
    });
    const capped = readWorkerConfig({
      ...base,
      KS_RESEARCH_SEARCH_ENABLED: '1',
      KS_RESEARCH_SEARCH_DAILY_CAP: '25',
      KS_SERPER_TIMEOUT_MS: '30000',
      SERPER_API_KEY: fixtureKey,
    }).researchSearch;
    expect(capped).toEqual({ enabled: true, dailyCap: 25, serper: { apiKey: fixtureKey, timeoutMs: 30_000 } });
    expect(readResearchSearchOperatorConfig({ KS_RESEARCH_SEARCH_ENABLED: '1', SERPER_API_KEY: fixtureKey })).toEqual({
      enabled: true,
      dailyCap: 0,
      serper: { apiKey: fixtureKey, timeoutMs: 15_000 },
    });
    expect(
      configurationError(() => readResearchSearchOperatorConfig({ KS_RESEARCH_SEARCH_ENABLED: '1' })).problems,
    ).toEqual(['SERPER_API_KEY: missing_or_wrong_type']);
  });

  it('bounds the search cap and the switch', () => {
    const base = { DATABASE_URL: secretUrl, KS_WORLD: 'local' };
    expect(() => readWorkerConfig({ ...base, KS_RESEARCH_SEARCH_DAILY_CAP: '501' })).toThrow(ConfigurationError);
    expect(() => readWorkerConfig({ ...base, KS_RESEARCH_SEARCH_DAILY_CAP: '-1' })).toThrow(ConfigurationError);
    expect(() => readWorkerConfig({ ...base, KS_RESEARCH_SEARCH_ENABLED: 'yes' })).toThrow(ConfigurationError);
    expect(() => readWorkerConfig({ ...base, KS_SERPER_TIMEOUT_MS: '30001' })).toThrow(ConfigurationError);
    expect(readWorkerConfig({ ...base, KS_RESEARCH_SEARCH_DAILY_CAP: '500' }).researchSearch.dailyCap).toBe(500);
  });

  it('reads the worker operator command configuration (world and database only)', () => {
    expect(configurationError(() => readWorkerOperatorConfig({ DATABASE_URL: secretUrl })).problems).toEqual([
      'KS_WORLD: missing_or_wrong_type',
    ]);
    const config = readWorkerOperatorConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'dev' });
    expect(config.world).toBe('dev');
    expect(config.database.applicationName).toBe('knowscroll-operator-dev');
  });

  it('reads the dry-run commands configuration: the worker operator’s plus the role switches a real run would meet', () => {
    expect(configurationError(() => readDryRunOperatorConfig({ DATABASE_URL: secretUrl })).problems).toEqual([
      'KS_WORLD: missing_or_wrong_type',
    ]);
    const dev = readDryRunOperatorConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'dev' });
    expect(dev).toMatchObject({ world: 'dev', cartographerEnabled: false, plannerEnabled: false });
    expect(dev.database.applicationName).toBe('knowscroll-operator-dev');
    // The Planner switch defaults on only in `local`, as the worker's does; the Cartographer's always defaults off.
    expect(readDryRunOperatorConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'local' })).toMatchObject({
      cartographerEnabled: false,
      plannerEnabled: true,
    });
    expect(
      readDryRunOperatorConfig({
        DATABASE_URL: secretUrl,
        KS_WORLD: 'dev',
        KS_CARTOGRAPHER_ENABLED: '1',
        KS_PLANNER_ENABLED: '1',
      }),
    ).toMatchObject({ cartographerEnabled: true, plannerEnabled: true });
    expect(
      configurationError(() =>
        readDryRunOperatorConfig({ DATABASE_URL: secretUrl, KS_WORLD: 'dev', KS_CARTOGRAPHER_ENABLED: 'yes' }),
      ).problems,
    ).toEqual(['KS_CARTOGRAPHER_ENABLED: not_allowed']);
  });

  it('defaults every role to MiniMax-M3.1-Flash unless the operator names another model', () => {
    const env = {
      KS_WORLD: 'local',
      DATABASE_URL: secretUrl,
      KS_REASONING_PROVIDER: 'minimax',
      MINIMAX_API_KEY: 'sk-cp-FIXTUREfixtureFIXTUREfixture0000',
    };
    expect(readScrollProductionOperatorConfig(env).reasoning.minimax?.model).toBe('MiniMax-M3.1-Flash');
    expect(
      readScrollProductionOperatorConfig({ ...env, KS_MINIMAX_MODEL: 'MiniMax-M3' }).reasoning.minimax?.model,
    ).toBe('MiniMax-M3');
    expect(
      configurationError(() => readScrollProductionOperatorConfig({ ...env, KS_MINIMAX_MODEL: 'MiniMax-M9' })).problems,
    ).toContain('KS_MINIMAX_MODEL: not_allowed');
  });

  it('keeps Scroll production disabled and pins its expected grant generation explicitly', () => {
    const env = { KS_WORLD: 'local', DATABASE_URL: secretUrl };
    const config = readScrollProductionOperatorConfig(env);
    expect(config.reasoning.provider).toBe('none');
    expect(config.reasoning.productionEnabled).toBe(false);
    expect(config.productionGeneration).toBe(1);
    expect(
      readScrollProductionOperatorConfig({ ...env, KS_SCROLL_PRODUCTION_GENERATION: '2' }).productionGeneration,
    ).toBe(2);
    expect(
      configurationError(() =>
        readScrollProductionOperatorConfig({ ...env, KS_SCROLL_PRODUCTION_GENERATION: '0' }),
      ).problems.some((problem) => problem.startsWith('KS_SCROLL_PRODUCTION_GENERATION:')),
    ).toBe(true);
    expect(
      configurationError(() => readScrollProductionOperatorConfig({ ...env, KS_WORLD: 'live' })).problems,
    ).toContain('KS_WORLD: operator_command_refused_in_this_world');
  });

  it('gives the live code writer a cap of its own only when both halves are set, and no default in any world (#895, D-480)', () => {
    const env = { KS_WORLD: 'dev', DATABASE_URL: secretUrl };
    expect(readScrollProductionOperatorConfig(env).reasoning.livePictureWriterCap).toBeUndefined();
    expect(
      readScrollProductionOperatorConfig({
        ...env,
        KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY: '36',
        KS_REASONING_LIVE_PICTURE_WRITER_TOKENS_PER_DAY: '1200000',
      }).reasoning.livePictureWriterCap,
    ).toEqual({ requestsPerDay: 36, tokensPerDay: 1_200_000 });
    expect(
      configurationError(() =>
        readScrollProductionOperatorConfig({ ...env, KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY: '36' }),
      ).problems,
    ).toEqual(['KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY: set_both_or_neither_cap']);
    expect(() =>
      readScrollProductionOperatorConfig({
        ...env,
        KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY: '0',
        KS_REASONING_LIVE_PICTURE_WRITER_TOKENS_PER_DAY: '1',
      }),
    ).toThrow(ConfigurationError);
  });
});

describe('the live code writer’s streamed call (#895, D-485)', () => {
  const env = {
    KS_WORLD: 'dev',
    DATABASE_URL: secretUrl,
    KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY: '36',
    KS_REASONING_LIVE_PICTURE_WRITER_TOKENS_PER_DAY: '1200000',
  };
  const stream = (extra: Record<string, string> = {}) =>
    readScrollProductionOperatorConfig({ ...env, ...extra }).reasoning.livePictureWriterStream;

  it('is there exactly when the role has a cap, with an idle limit of 120 s and a ceiling of 900 s by default', () => {
    expect(stream()).toEqual({ idleTimeoutMs: 120_000, ceilingMs: 900_000 });
    expect(
      readScrollProductionOperatorConfig({ KS_WORLD: 'dev', DATABASE_URL: secretUrl }).reasoning
        .livePictureWriterStream,
    ).toBeUndefined();
  });

  it('takes both limits from settings, within their bounds, and the ceiling may not be below the idle limit', () => {
    expect(
      stream({ KS_LIVE_PICTURE_WRITER_STREAM_IDLE_MS: '60000', KS_LIVE_PICTURE_WRITER_STREAM_CEILING_MS: '1200000' }),
    ).toEqual({
      idleTimeoutMs: 60_000,
      ceilingMs: 1_200_000,
    });
    for (const [name, value] of [
      ['KS_LIVE_PICTURE_WRITER_STREAM_IDLE_MS', '9999'],
      ['KS_LIVE_PICTURE_WRITER_STREAM_IDLE_MS', '240001'],
      ['KS_LIVE_PICTURE_WRITER_STREAM_CEILING_MS', '59999'],
      ['KS_LIVE_PICTURE_WRITER_STREAM_CEILING_MS', '1800001'],
    ] as const)
      expect(() => stream({ [name]: value }), `${name}=${value}`).toThrow(ConfigurationError);
    expect(
      configurationError(() =>
        stream({ KS_LIVE_PICTURE_WRITER_STREAM_IDLE_MS: '200000', KS_LIVE_PICTURE_WRITER_STREAM_CEILING_MS: '100000' }),
      ).problems,
    ).toEqual(['KS_LIVE_PICTURE_WRITER_STREAM_CEILING_MS: below_idle_timeout']);
  });
});

describe('the settings for making a story', () => {
  const env = {
    KS_WORLD: 'dev',
    DATABASE_URL: 'postgres://worker@127.0.0.1:5999/ks',
    KS_REASONING_STORY_REQUESTS_PER_DAY: '300',
    KS_REASONING_STORY_TOKENS_PER_DAY: '6000000',
    KS_LIVE_PICTURE_FONT_DIR: '/srv/fonts',
  };
  it('reads its budget and the Chrome that photographs the pictures', () => {
    const config = readStoryMakeConfig(env);
    expect(config.reasoning.story?.cap).toEqual({ requestsPerDay: 300, tokensPerDay: 6_000_000 });
    expect(config.stills).toEqual({
      chromePath: '/usr/bin/google-chrome',
      fontDir: '/srv/fonts',
      noSandbox: false,
    });
  });
  it('makes nothing in a world without a budget, and takes no half of one', () => {
    const { KS_REASONING_STORY_REQUESTS_PER_DAY: _requests, ...half } = env;
    const { KS_REASONING_STORY_TOKENS_PER_DAY: _tokens, ...none } = half;
    expect(configurationError(() => readStoryMakeConfig(half)).problems).toContain(
      'KS_REASONING_STORY_REQUESTS_PER_DAY: set_both_or_neither_cap',
    );
    expect(configurationError(() => readStoryMakeConfig(none)).problems).toEqual([
      'KS_REASONING_STORY_REQUESTS_PER_DAY: missing',
    ]);
  });
  it('lets a worker start with a story budget only when it can draw the pictures', () => {
    const worker = { ...env, KS_WORLD: 'local' };
    expect(readWorkerConfig(worker).storyStills).toMatchObject({ fontDir: '/srv/fonts' });
    const { KS_LIVE_PICTURE_FONT_DIR: _fonts, ...blind } = worker;
    expect(configurationError(() => readWorkerConfig(blind)).problems).toEqual(['KS_LIVE_PICTURE_FONT_DIR: missing']);
  });
});

describe('the live code generator’s configuration (#895, D-480)', () => {
  const env = {
    KS_WORLD: 'dev',
    DATABASE_URL: secretUrl,
    KS_LIVE_PICTURES_ENABLED: '1',
    KS_LIVE_PICTURE_FRAME_DIR: '/srv/knowscroll/dev/current/web',
  };

  it('reads where Chrome and the frame are, with Chrome’s own sandbox on unless said otherwise', () => {
    expect(readLivePictureMakeConfig(env).livePictures).toEqual({
      chromePath: '/usr/bin/google-chrome',
      frameDir: '/srv/knowscroll/dev/current/web',
      noSandbox: false,
    });
    expect(
      readLivePictureMakeConfig({
        ...env,
        KS_LIVE_PICTURE_CHROME_PATH: '/opt/chrome/chrome',
        KS_LIVE_PICTURE_FONT_DIR: '/srv/fonts',
        KS_LIVE_PICTURE_CHROME_NO_SANDBOX: '1',
      }).livePictures,
    ).toEqual({
      chromePath: '/opt/chrome/chrome',
      frameDir: '/srv/knowscroll/dev/current/web',
      fontDir: '/srv/fonts',
      noSandbox: true,
    });
    // It carries the production operator's settings too: world, database, the harness and the writer's cap.
    expect(readLivePictureMakeConfig(env)).toMatchObject({ world: 'dev', productionGeneration: 1 });
  });

  it('refuses a world that does not serve live pictures, and a world where the switch is not on, whatever else is set', () => {
    for (const world of ['stage', 'live'])
      expect(
        configurationError(() => readLivePictureMakeConfig({ ...env, KS_WORLD: world })).problems.length,
      ).toBeGreaterThan(0);
    expect(configurationError(() => readLivePictureMakeConfig({ ...env, KS_WORLD: 'stage' })).problems).toContain(
      'KS_WORLD: live_pictures_refused_in_this_world',
    );
    expect(configurationError(() => readLivePictureMakeConfig({ ...env, KS_WORLD: 'live' })).problems).toContain(
      'KS_WORLD: operator_command_refused_in_this_world',
    );
    expect(readLivePictureMakeConfig({ ...env, KS_WORLD: 'ci' }).world).toBe('ci');
    expect(readLivePictureMakeConfig({ ...env, KS_WORLD: 'local' }).world).toBe('local');
    const { KS_LIVE_PICTURES_ENABLED: _on, ...off } = env;
    expect(configurationError(() => readLivePictureMakeConfig(off)).problems).toEqual([
      'KS_LIVE_PICTURES_ENABLED: not_enabled',
    ]);
    expect(
      configurationError(() => readLivePictureMakeConfig({ ...env, KS_LIVE_PICTURES_ENABLED: '0' })).problems,
    ).toEqual(['KS_LIVE_PICTURES_ENABLED: not_enabled']);
  });

  it('needs the frame folder', () => {
    const { KS_LIVE_PICTURE_FRAME_DIR: _dir, ...without } = env;
    expect(configurationError(() => readLivePictureMakeConfig(without)).problems).toEqual([
      'KS_LIVE_PICTURE_FRAME_DIR: missing',
    ]);
  });
});

describe('the Reel operator commands read the pool from the world’s own database settings', () => {
  const inputs = {
    DATABASE_URL: secretUrl,
    KS_WORLD: 'dev',
    KS_MEDIA_ROOT: '/srv/knowscroll/dev/media-v2',
    KS_CUTROOM_ORIGIN: 'http://127.0.0.1:8797',
    KS_CUTROOM_ARTIFACT_ROOT: '/srv/knowscroll/cutroom-pool/artifacts',
  };

  it('points the world’s role and password at knowscroll_pool unless a pool URL is given', () => {
    const config = readReelOperatorConfig(inputs);
    expect(config).toMatchObject({
      world: 'dev',
      mediaRoot: '/srv/knowscroll/dev/media-v2',
      cutroomOrigin: 'http://127.0.0.1:8797',
      ffprobePath: '/usr/bin/ffprobe',
    });
    const pool = new URL(config.poolUrl);
    expect(pool.pathname).toBe('/knowscroll_pool');
    expect(pool.username).toBe('ks_api');
    expect(pool.hostname).toBe('127.0.0.1');
    const explicit = 'postgres://pool_user:other@127.0.0.1:5432/another_pool';
    expect(readReelOperatorConfig({ ...inputs, KS_POOL_DATABASE_URL: explicit }).poolUrl).toBe(explicit);
  });

  it('refuses a live world, a Cutroom that is not on loopback and a pool that is not a Postgres URL, naming no value', () => {
    expect(configurationError(() => readReelOperatorConfig({ ...inputs, KS_WORLD: 'live' })).problems).toContain(
      'KS_WORLD: operator_command_refused_in_this_world',
    );
    for (const origin of ['http://remote.example', 'https://127.0.0.1', 'http://user:secret@127.0.0.1'])
      expect(() => readReelOperatorConfig({ ...inputs, KS_CUTROOM_ORIGIN: origin })).toThrow();
    const error = configurationError(() => readReelOperatorConfig({ ...inputs, KS_POOL_DATABASE_URL: 'mysql://x' }));
    expect(error.problems).toEqual(['KS_POOL_DATABASE_URL: must_be_a_postgres_url']);
    expect(
      configurationError(() => readReelOperatorConfig({ ...inputs, KS_MEDIA_ROOT: undefined })).problems.join(' '),
    ).not.toContain('hunter2');
  });
});
