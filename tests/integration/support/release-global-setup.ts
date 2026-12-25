import { randomBytes } from 'node:crypto';
import type { TestProject } from 'vitest/node';
import { TEST_DATABASE_PREFIX, databaseUrl, quoteIdentifier, withAdmin } from './admin.js';
import { startReleaseProcess } from './processes.js';

declare module 'vitest' {
  export interface ProvidedContext {
    /** A database the deployed `migrate.js` has migrated, which each release test file clones. */
    releaseTemplate: string;
  }
}

/**
 * Migrates one template database with the deployed release's own `migrate.js`, once for the run. `boot.test.ts`
 * still migrates an empty database itself and checks what the command says.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const template = `${TEST_DATABASE_PREFIX}release_${randomBytes(4).toString('hex')}_template`;
  const drop = () =>
    withAdmin(async (client) => {
      await client.query(`drop database if exists ${quoteIdentifier(template)} with (force)`);
    });
  await withAdmin((client) => client.query(`create database ${quoteIdentifier(template)}`));
  const migrate = startReleaseProcess('api', 'migrate', { DATABASE_URL: databaseUrl(template), KS_WORLD: 'ci' });
  try {
    const code = await migrate.exited();
    if (code !== 0) throw new Error(`migrate.js exited ${String(code)}\n${migrate.rawOutput()}`);
  } catch (error) {
    // `exited` gives up after a while and leaves the process running: stop it before its database goes.
    await migrate.stop('SIGKILL').catch(() => undefined);
    await drop();
    throw error;
  }
  project.provide('releaseTemplate', template);
  return drop;
}
