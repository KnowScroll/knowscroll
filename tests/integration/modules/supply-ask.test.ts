import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CreateContentRequest } from '@knowscroll/contracts';
import { exportCurrentPerson, personalStores } from '@knowscroll/backend/erasure-registry';
import { eraseUniverse } from '@knowscroll/backend/infrastructure/erasure';
import { makeEnqueueJob } from '@knowscroll/backend/infrastructure/jobs';
import {
  fencePersonalRecording,
  makeWithPersonalScope,
  type Database,
} from '@knowscroll/backend/infrastructure/postgres';
import { CATALOGUE } from '@knowscroll/backend/modules/content';
import { contentProviders } from '@knowscroll/backend/modules/content/nest-providers';
import { experienceEvidenceReadProviders } from '@knowscroll/backend/modules/experience/nest-providers';
import { FENCE_PERSONAL_RECORDING } from '@knowscroll/backend/modules/identity';
import { identityScopeOwnerProviders } from '@knowscroll/backend/modules/identity/nest-providers';
import { READ_EXPLORATION_SNAPSHOT } from '@knowscroll/backend/modules/personal-context';
import {
  CREATE_CONTENT_REQUEST,
  READ_CONTENT_REQUEST,
  RETRY_CONTENT_REQUEST,
  type CreateRequest,
  type ReadRequest,
  type RetryRequest,
} from '@knowscroll/backend/modules/supply';
import { SUPPLY_PORTS, supplyProviders } from '@knowscroll/backend/modules/supply/nest-providers';
import { standingValues } from '../support/access.js';
import { storyClient } from '../support/capabilities.js';
import { catalogueOf } from '../support/catalogue.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { fixtureModel } from '../support/fixture-model.js';
import type { FixtureModelPort } from '../support/fixture-model-port.js';
import type { FixturePerson } from '../support/fixtures.js';
import { openActive } from '../support/observations.js';
import { buildFromProviders } from '../support/providers.js';
import { recordingEntries } from '../support/recording-harness.js';
import { clearRecordingPerson, recordingPerson } from '../support/recording-person.js';
import { scrollUseCases } from '../support/scroll.js';
import { serveRecipe, type StoredStory } from '../support/story.js';

const QUESTION = 'Why does the far side stay cold in its summer?';

/** What is left of "You asked" (D-536): an older app may still send a question from a Scroll, and the words in it are the person's. */
describe('A question asked from a Scroll (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let content: Awaited<ReturnType<typeof scrollUseCases>>;
  let model: FixtureModelPort;
  let story: StoredStory;
  let create: CreateRequest;
  let read: ReadRequest;
  let retry: RetryRequest;
  const withScope = () => makeWithPersonalScope(database.db, { lockTimeoutMs: 5000 });

  function build() {
    const tokens = {
      withPersonalScope: Symbol('scope'),
      enqueueJob: Symbol('enqueue'),
      config: Symbol('config'),
      recordingHarness: Symbol('recording-harness'),
    };
    const providers = supplyProviders(tokens);
    const values = new Map<symbol, unknown>([
      [CATALOGUE, catalogueOf(database.db)],
      [tokens.withPersonalScope, withScope()],
      [tokens.enqueueJob, makeEnqueueJob(content.boss)],
      [tokens.config, { makesStories: true, supplyCreateDailyCap: 10, supplyPlannerCreateDailyCap: 10 }],
      [FENCE_PERSONAL_RECORDING, fencePersonalRecording],
      [READ_EXPLORATION_SNAPSHOT, content.readExploration],
      ...recordingEntries(database.db, model, tokens.recordingHarness),
      ...identityScopeOwnerProviders().map((p) => [p.provide, p.useValue] as const),
      ...contentProviders().map((p) => [p.provide, p.useValue] as const),
      ...standingValues(database.db),
      ...experienceEvidenceReadProviders().map((p) => [p.provide, p.useValue] as const),
    ]);
    const get = <T>(token: symbol): T => {
      const value = buildFromProviders(providers, token, values);
      values.set(token, value);
      return value as T;
    };
    get(SUPPLY_PORTS);
    create = get(CREATE_CONTENT_REQUEST);
    read = get(READ_CONTENT_REQUEST);
    retry = get(RETRY_CONTENT_REQUEST);
  }

  beforeAll(async () => {
    database = await createTestDatabase<Database>('supply_ask');
    story = await serveRecipe(database.db, 'seasons');
    content = await scrollUseCases(database, { recording: true });
    model = fixtureModel(() => ({ kind: 'success', text: '{}' }), { label: 'supply-ask-CI-fixture' });
    build();
  });
  afterAll(async () => {
    await content.close();
    await database.drop();
  });

  async function reader() {
    const person = await recordingPerson(database);
    return { person, exposure: await openActive(content, person, story) };
  }
  const askCommand = (
    exposure: Awaited<ReturnType<typeof reader>>['exposure'],
    over: { stop?: string; recordingGeneration?: number } = {},
  ): CreateContentRequest => ({
    version: 'content-request.v1',
    commandId: randomUUID(),
    intent: {
      kind: 'ask',
      source: { exposureId: exposure.exposureId, assetId: exposure.assetId, assetRevision: exposure.assetRevision },
      anchor: { kind: 'stop', stopId: over.stop ?? story.document.paragraphs[1]!.id },
      question: QUESTION,
      recordingGeneration: over.recordingGeneration ?? 1,
    },
    language: 'en',
    capabilities: storyClient,
  });
  async function asked(person: FixturePerson, exposure: Awaited<ReturnType<typeof reader>>['exposure']) {
    const result = await create(person.authority, askCommand(exposure));
    if (result.kind !== 'ok') throw new Error(`CI ask refused: ${result.reason}`);
    return result.value.requestId;
  }
  const requestsOf = (person: FixturePerson) =>
    database.db.selectFrom('supply.requests').select('id').where('universe_id', '=', person.universeId).execute();

  it('is closed at once as switched off, with no job and no model call, and cannot be tried again', async () => {
    const { person, exposure } = await reader();
    const requestId = await asked(person, exposure);
    expect(await read(person.authority, { requestId })).toMatchObject({
      kind: 'ok',
      value: { status: 'unavailable', reason: 'budget_unavailable', limit: { kind: 'off' } },
    });
    const jobs = await sql`select 1 from pgboss.job
      where name in ('supply.resolve-request', 'content.produce-scroll')`.execute(database.db);
    expect(jobs.rows).toEqual([]);
    expect(model.calls).toEqual([]);
    const again = await retry(person.authority, {
      version: 'content-request-retry.v1',
      commandId: randomUUID(),
      requestId,
    });
    expect(again).toMatchObject({ kind: 'ok', value: { outcome: 'not_retryable' } });
  });

  it('is refused while recording is paused, at an old generation and for a part the Scroll does not have', async () => {
    const { person, exposure } = await reader();
    expect(await create(person.authority, askCommand(exposure, { stop: 'p99' }))).toEqual({
      kind: 'refused',
      reason: 'source_unavailable',
    });
    expect(await create(person.authority, askCommand(exposure, { recordingGeneration: 7 }))).toEqual({
      kind: 'refused',
      reason: 'recording_stale',
    });
    await sql`update identity.universes set recording_on = false, recording_generation = 2
      where id = ${person.universeId}::uuid`.execute(database.db);
    expect(await create(person.authority, askCommand(exposure, { recordingGeneration: 2 }))).toEqual({
      kind: 'refused',
      reason: 'recording_paused',
    });
    expect(await requestsOf(person)).toEqual([]);
  });

  it('is in the person’s export, and goes with an erasure and with Clear exploration', async () => {
    const first = await reader();
    await asked(first.person, first.exposure);
    const exported = await withScope()(first.person.authority, (tx) =>
      exportCurrentPerson(tx, { accountId: first.person.accountId }, () => Promise.resolve(new Set<string>())),
    );
    expect(JSON.stringify(exported)).toContain(QUESTION);
    expect((await withScope()(first.person.authority, (tx) => eraseUniverse(tx, personalStores))).kind).toBe('entered');
    expect(await requestsOf(first.person)).toEqual([]);

    const second = await reader();
    await asked(second.person, second.exposure);
    await clearRecordingPerson(database, content.boss, second.person);
    expect(await requestsOf(second.person)).toEqual([]);
  });
});
