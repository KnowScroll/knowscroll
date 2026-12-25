import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { createDatabase, type Database, type DatabaseHandle } from '@knowscroll/backend/infrastructure/postgres';
import {
  freePort,
  releaseDirectory,
  startReleaseProcess,
  stopOnInterrupt,
  waitForHttp,
  type ReleaseProcess,
} from './processes.js';
import { createMigratedDatabase } from './release-database.js';

/**
 * The world one canary test file runs against: a migrated database with the authored starter Scroll, the installed API
 * and worker, and the operator command of the release trees. Each file that calls `canaryWorld` owns its own.
 */
const pattern = '*@test.knowscroll.space';

export function canaryWorld(purpose: string) {
  let database: Awaited<ReturnType<typeof createMigratedDatabase>>;
  let handle: DatabaseHandle<Database>;
  let api: ReleaseProcess;
  let worker: ReleaseProcess;
  let origin: string;
  const outputs: string[] = [];

  /** Runs the worker tree's operator command with a clean environment; stdout and stderr apart. */
  async function operator(tree: 'api' | 'worker', env: Record<string, string>, args: readonly string[]) {
    const child = stopOnInterrupt(
      spawn(process.execPath, [join('dist', 'operator.js'), ...args], {
        cwd: join(releaseDirectory(), tree),
        env: { PATH: process.env['PATH'] ?? '', ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')));
    const code = await new Promise<number | null>((resolve) => child.once('exit', resolve));
    outputs.push(stdout, stderr);
    const lines = stdout.split('\n').filter((line) => line !== '');
    return { code, stdout, stderr, result: oneJsonLine(lines) };
  }
  /** The result of a command that prints exactly one JSON line; `undefined` for any other output (a sign-in link, say). */
  function oneJsonLine(lines: readonly string[]): Record<string, unknown> | undefined {
    if (lines.length !== 1) return undefined;
    try {
      return JSON.parse(lines[0] ?? '') as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }
  /** Starts the worker tree's operator command and hands back its streams, to be signalled while it runs. */
  function spawnCanary(env: Record<string, string>, args: readonly string[]) {
    const child = stopOnInterrupt(
      spawn(process.execPath, [join('dist', 'operator.js'), 'canary', ...args], {
        cwd: join(releaseDirectory(), 'worker'),
        env: { PATH: process.env['PATH'] ?? '', ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')));
    const exited = new Promise<number | null>((resolve) => child.once('exit', resolve)).then((code) => {
      outputs.push(stdout, stderr);
      return code;
    });
    return {
      child,
      exited,
      stdout: () => stdout,
      stderr: () => stderr,
      /** The one JSON line on stdout. */
      result: () => {
        const lines = stdout.split('\n').filter((line) => line !== '');
        expect(lines).toHaveLength(1);
        return JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
      },
    };
  }
  /** Waits, within a bound, for a database condition: a canary reader has opened a Scroll, say. */
  async function until(what: string, condition: () => Promise<boolean>, timeoutMs = 60_000) {
    const deadline = Date.now() + timeoutMs;
    while (!(await condition())) {
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  const exposures = async () => (await handle.db.selectFrom('experience.exposures').select('id').execute()).length;
  const accounts = async () => (await handle.db.selectFrom('identity.accounts').select('id').execute()).length;
  const canaryEnv = () => ({
    KS_WORLD: 'ci',
    DATABASE_URL: database.url,
    KS_PUBLIC_ORIGIN: origin,
    KS_ALLOW_OPERATOR_SIGN_IN: '1',
    KS_OPERATOR_SIGN_IN_PATTERN: pattern,
  });

  beforeAll(async () => {
    database = await createMigratedDatabase(purpose);
    handle = createDatabase<Database>(
      { url: database.url, applicationName: 'knowscroll-it-fixtures', poolMax: 2, statementTimeoutMs: 10_000 },
      { onIdleClientError: () => undefined },
    );
    origin = `http://127.0.0.1:${await freePort()}`;
    // The library of the fixture world: the authored starter Scroll the release tree carries.
    const starter = join(
      releaseDirectory(),
      'api',
      'node_modules',
      '@knowscroll',
      'backend',
      'dist',
      'modules',
      'content',
      'starter',
      'why-the-sky-is-blue.editorial-scroll.json',
    );
    const imported = await operator('api', { KS_WORLD: 'ci', DATABASE_URL: database.url }, [
      'content',
      'import-editorial',
      '--file',
      starter,
    ]);
    expect(imported.code).toBe(0);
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
      KS_AUTH_ADAPTER: 'session',
      KS_ALLOW_OPERATOR_SIGN_IN: '1',
      KS_OPERATOR_SIGN_IN_PATTERN: pattern,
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
      if (worker) expect(await worker.stop()).toBe(0);
      if (api) expect(await api.stop()).toBe(0);
    } finally {
      await handle?.close();
      await database?.drop();
    }
  });

  return {
    operator,
    spawnCanary,
    until,
    exposures,
    accounts,
    canaryEnv,
    /** Everything the operator command printed in this file, for the check that no database URL is among it. */
    outputs,
    db: () => handle.db,
    databaseUrl: () => database.url,
  };
}
