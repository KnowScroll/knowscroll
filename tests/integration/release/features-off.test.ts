/**
 * The installed API and worker for somebody without any feature (feature control, D-522), beside somebody with all of them: the second
 * person shows that each thing would have been there. Real processes, real PostgreSQL, no model.
 */
import { randomUUID } from 'node:crypto';
import { isContractProcedure } from '@orpc/contract';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io, type Socket } from 'socket.io-client';
import {
  FEATURE_NAMES,
  SOCKET_PATH,
  apiContract,
  featuresOfPath,
  socketEvents,
  type OpenExposureRequest,
} from '@knowscroll/contracts';
import { createDatabase, type Database, type DatabaseHandle } from '@knowscroll/backend/infrastructure/postgres';
import { importEditorialScrollUseCase } from '@knowscroll/backend/modules/content/nest-providers';
import { giveOnlyTo, giveToEverybody } from '../support/access.js';
import type { FixturePerson } from '../support/fixtures.js';
import { freePort, startReleaseProcess, waitForHttp, type ReleaseProcess } from '../support/processes.js';
import { recordingPerson } from '../support/recording-person.js';
import { createMigratedDatabase } from '../support/release-database.js';
import { starterSource, textCapabilities } from '../support/scroll.js';
import { seedReel } from '../support/thread-fixtures.js';

interface Route {
  readonly path: string;
  readonly method: string;
}

function routesIn(contract: unknown): Route[] {
  if (!isContractProcedure(contract)) return Object.values(contract as object).flatMap(routesIn);
  const { path = '', method = 'POST' } = contract['~orpc'].route;
  return [{ path, method }];
}

describe('the installed API and worker with every feature off', () => {
  let database: Awaited<ReturnType<typeof createMigratedDatabase>>;
  let handle: DatabaseHandle<Database>;
  let api: ReleaseProcess;
  let worker: ReleaseProcess;
  let origin: string;
  let without: FixturePerson;
  let withAll: FixturePerson;
  let scrollId: string;
  let reelId: string;

  beforeAll(async () => {
    database = await createMigratedDatabase('features_off');
    handle = createDatabase<Database>(
      { url: database.url, applicationName: 'ci-features-off', poolMax: 5, statementTimeoutMs: 15_000 },
      { onIdleClientError: () => undefined },
    );
    const imported = await importEditorialScrollUseCase(handle.db)(starterSource());
    if (imported.kind !== 'imported') throw new Error('CI Scroll refused');
    scrollId = imported.assetId;
    reelId = (await seedReel(handle.db)).assetId;
    without = await recordingPerson(handle);
    withAll = await recordingPerson(handle);
    await giveOnlyTo(handle.db, FEATURE_NAMES, [withAll]);

    origin = `http://127.0.0.1:${await freePort()}`;
    const shared = {
      NODE_ENV: 'test',
      KS_WORLD: 'ci',
      DATABASE_URL: database.url,
      KS_REASONING_PROVIDER: 'none',
      KS_SHUTDOWN_GRACE_SECONDS: '10',
    };
    api = startReleaseProcess('api', 'main', {
      ...shared,
      PORT: new URL(origin).port,
      KS_PUBLIC_ORIGIN: origin,
      KS_AUTH_ADAPTER: 'test-bearer',
      KS_MAIL_SENDER: 'fixture',
      AGENTMAIL_API_KEY: 'fixture-not-a-key',
      AGENTMAIL_INBOX_ID: 'fixture@agentmail.invalid',
    });
    worker = startReleaseProcess('worker', 'main', shared);
    await Promise.all([api.waitForEvent('process.started'), worker.waitForEvent('process.started')]);
    await waitForHttp(`${origin}/health`);
  });

  afterAll(async () => {
    try {
      expect(await worker.stop()).toBe(0);
      expect(await api.stop()).toBe(0);
    } finally {
      await handle.close();
      await database.drop();
    }
  });

  const send = (person: FixturePerson, path: string, body: unknown, method = 'POST') =>
    fetch(origin + path, {
      method,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer test.${person.accountId}`,
        'x-ks-scope': `${person.accountId}:1`,
      },
      ...(method === 'GET' || method === 'HEAD' ? {} : { body: JSON.stringify(body) }),
    });

  const open = (person: FixturePerson, target: { kind: 'reel' | 'scroll'; assetId: string }) =>
    send(person, '/v1/experience/open', {
      commandId: randomUUID(),
      target,
      origin: { kind: 'direct' },
      capabilities: { ...textCapabilities, documentSchemas: ['scroll-document.v1', 'reel-document.v1'] },
    } satisfies OpenExposureRequest);

  /** Opens the Scroll, reads one second of it and waits until the worker has made activity of that. */
  async function read(person: FixturePerson): Promise<void> {
    const opened = await open(person, { kind: 'scroll', assetId: scrollId });
    expect(opened.status).toBe(200);
    const { exposureId, assetRevision } = (await opened.json()) as { exposureId: string; assetRevision: number };
    const sessionId = randomUUID();
    const activation = { commandId: sessionId, exposureId, recordingGeneration: 1 };
    expect((await send(person, '/v1/experience/activate', activation)).status).toBe(200);
    const batch = await send(person, '/v1/observations/recording-batch', {
      version: 'observation-batch.v2',
      recordingGeneration: 1,
      instrumentationVersion: 1,
      events: [
        {
          schemaVersion: 'interaction.v1',
          eventId: randomUUID(),
          sessionId,
          exposureId,
          assetId: scrollId,
          assetRevision,
          deviceSequence: 1,
          occurredAt: new Date().toISOString(),
          kind: 'scroll.active_dwell',
          payload: { activeIntervalsMs: [[0, 1_000]] },
        },
      ],
    });
    expect(await batch.json()).toMatchObject({ result: 'processed', accepted: 1 });
    await expect
      .poll(
        async () =>
          (
            await handle.db
              .selectFrom('identity.universes')
              .select('revision')
              .where('id', '=', person.universeId)
              .executeTakeFirstOrThrow()
          ).revision,
        { timeout: 20_000 },
      )
      .toBeGreaterThan(1);
  }

  const mapStateOf = (person: FixturePerson) =>
    handle.db
      .selectFrom('geography.state')
      .select('desired_revision')
      .where('universe_id', '=', person.universeId)
      .execute();

  it('answers every route of a feature as one that does not exist, and none of them to the other person', async () => {
    const routes = routesIn(apiContract).filter(({ path }) => (featuresOfPath(path) ?? []).length > 0);
    expect(routes.length).toBeGreaterThan(100);
    const seen = async (response: Response) =>
      JSON.stringify([response.status, response.headers.get('cache-control'), await response.text()]);
    const unknown = await seen(await send(without, '/v1/no-such-route', {}));
    expect(unknown).toContain('404');
    const open: string[] = [];
    const closed: string[] = [];
    for (const { path, method } of routes) {
      const [off, on] = [await send(without, path, {}, method), await send(withAll, path, {}, method)];
      const answer = await seen(off);
      if (answer !== unknown) open.push(`${path} ${answer}`);
      if (on.status === 404) closed.push(path);
    }
    expect({ open, closed }).toEqual({ open: [], closed: [] });
  });

  it('tells a closed route and an operator route from a missing one by nothing, whoever asks', async () => {
    /** Status, body and every header but the request's own ID and the clock. */
    const everything = async (response: Response) => {
      const headers = [...response.headers].filter(([name]) => name !== 'x-request-id' && name !== 'date');
      return { status: response.status, headers, body: await response.text() };
    };
    const asked = [
      { method: 'GET', closed: '/v1/rooms/list', operator: '/v1/operator/panels' },
      { method: 'POST', closed: '/v1/rooms/list', operator: `/v1/operator/review/${randomUUID()}/1/release` },
      { method: 'HEAD', closed: '/v1/rooms/list', operator: '/v1/operator/panels' },
    ];
    for (const { method, closed, operator } of asked) {
      const callers = {
        stranger: (path: string) => fetch(origin + path, { method }),
        'no operator': (path: string) => send(without, path, {}, method),
      };
      for (const [caller, ask] of Object.entries(callers)) {
        const missing = await everything(await ask('/v1/operator/no-such-route'));
        expect(missing.status, `${caller} ${method}`).toBe(caller === 'stranger' ? 401 : 404);
        expect(missing.headers).toContainEqual(['cache-control', 'private, no-store']);
        for (const path of [closed, operator])
          expect(await everything(await ask(path)), `${caller} ${method} ${path}`).toEqual(missing);
      }
    }
  });

  it('opens a Reel by its address only for the other person', async () => {
    const target = { kind: 'reel' as const, assetId: reelId };
    const refused = await open(without, target);
    expect({ status: refused.status, body: (await refused.json()) as unknown }).toMatchObject({
      status: 404,
      body: { code: 'ASSET_NOT_FOUND' },
    });
    expect((await open(withAll, target)).status).toBe(200);
  });

  it('names the Scroll of a Reel to somebody without Reels, and nothing for a Reel that has none', async () => {
    const source = starterSource() as { publication: { explanationUnitId: string } };
    const twin = await seedReel(handle.db, { unit: source.publication.explanationUnitId });
    const scrollOf = async (assetId: string) => {
      const answer = await send(without, `/v1/experience/reels/${assetId}/scroll`, undefined, 'GET');
      return { status: answer.status, body: (await answer.json()) as unknown };
    };
    expect(await scrollOf(twin.assetId)).toEqual({ status: 200, body: { scroll: { assetId: scrollId } } });
    expect(await scrollOf(reelId)).toEqual({ status: 200, body: { scroll: null } });
    expect(await scrollOf(randomUUID())).toEqual({ status: 200, body: { scroll: null } });
    // A Scroll is not a Reel: the read leads nowhere from one.
    expect(await scrollOf(scrollId)).toEqual({ status: 200, body: { scroll: null } });
  });

  it('asks for a map only when the other person reads', async () => {
    await read(without);
    await read(withAll);
    await expect.poll(() => mapStateOf(withAll), { timeout: 20_000 }).toHaveLength(1);
    expect(await mapStateOf(without)).toEqual([]);
  });

  it('leaves a kept Reel out of both lists of what is kept, and shows it to the other person', async () => {
    const kept = async (person: FixturePerson) => {
      await handle.db
        .insertInto('experience.saved_items')
        .values(
          [reelId, scrollId].map((id) => ({
            universe_id: person.universeId,
            asset_id: id,
            asset_revision: 1,
            saved_at: new Date(),
          })),
        )
        .execute();
      const lists = ['/v1/saved?limit=20', '/v1/saved?pagination=saved-page.v1&filter=all&limit=20'];
      return Promise.all(
        lists.map(async (path) => {
          const { items } = (await (await send(person, path, {}, 'GET')).json()) as { items: { assetId: string }[] };
          return items.map((item) => item.assetId).sort();
        }),
      );
    };
    expect(await kept(without)).toEqual([[scrollId], [scrollId]]);
    expect(await kept(withAll)).toEqual([[reelId, scrollId].sort(), [reelId, scrollId].sort()]);
  });

  // Last: from here on everybody has every feature.
  it('tells the open app of the person whose features changed, and nobody else’s', async () => {
    const told: string[] = [];
    const sockets: Socket[] = [];
    try {
      for (const [name, person] of Object.entries({ without, withAll })) {
        const socket = io(origin, {
          path: SOCKET_PATH,
          transports: ['websocket'],
          auth: { token: `test.${person.accountId}`, scope: `${person.accountId}:1` },
          reconnection: false,
        });
        sockets.push(socket);
        socket.on(socketEvents.scopeResync, (hint: { reason: string }) => told.push(`${name} ${hint.reason}`));
        await new Promise<void>((resolve, reject) => {
          socket.once('connect', resolve);
          socket.once('connect_error', reject);
        });
      }
      await giveToEverybody(handle.db, FEATURE_NAMES);
      await expect.poll(() => told, { timeout: 10_000 }).toEqual(['without features_changed']);
    } finally {
      for (const socket of sockets) socket.disconnect();
    }
  });
});
