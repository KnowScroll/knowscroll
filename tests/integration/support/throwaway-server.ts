import { withAdmin } from './admin.js';

/**
 * On a hosted runner the PostgreSQL server is the job's own container, thrown away with it, so crash safety buys
 * nothing there: these three settings only stop the server waiting for the disk, and no test here crashes it.
 * Only when `CI` is `true`: `ALTER SYSTEM` changes the whole server, which on another machine may hold other data.
 */
export async function skipCrashSafety(): Promise<void> {
  if (process.env['CI'] !== 'true') return;
  await withAdmin(async (client) => {
    for (const setting of ['fsync', 'full_page_writes', 'synchronous_commit'])
      await client.query(`alter system set ${setting} = off`);
    await client.query('select pg_reload_conf()');
  });
}
