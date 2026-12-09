import {
  ConfigurationError,
  readContentOperatorConfig,
  readResearchSearchOperatorConfig,
} from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  SEARCH_STATES,
  fetchResearchPage,
  listSearches,
  makeFindPages,
  serperSearch,
  writeOffSearch,
  type SearchState,
} from '@knowscroll/backend/modules/content/nest-providers';

type Print = (result: Record<string, unknown>) => void;

const USAGE_FIND = 'content find-pages --topic <planet id> [--facet <facet id>] [--dry-run]';
const USAGE_LEDGER = `content search-ledger [--day <YYYY-MM-DD>] [--state ${SEARCH_STATES.join('|')}] [--limit <1-500>]`;
const USAGE_SETTLE = 'content search-settle --id <search id> --reason <text>';

const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export interface FindPagesOptions {
  readonly topic: string | undefined;
  readonly facet: string | undefined;
  readonly dryRun: boolean;
}

/**
 * `content find-pages --topic <planet id> [--facet <facet id>] [--dry-run]`: looks for new research pages for a planet by web search (#895),
 * the step the gap loop runs itself. Every query is restricted to a host on the research list; a result off the list is dropped by code; each
 * result that is kept is fetched with the same fetch every research page goes through and counted the way evidence counts it, and a page that
 * gives a writer enough is stored as a candidate for the brief role. `--dry-run` reads the library only and prints the hosts, the queries (built
 * from catalogue labels) and what the planet already holds: nothing is searched, fetched or written. A real run needs
 * `KS_RESEARCH_SEARCH_ENABLED=1`, a daily cap above 0 and `SERPER_API_KEY` in the shell's environment (the same settings the worker reads); it
 * counts against the same daily cap, one provider call each, written to the ledger before and after, never retried. Output is counts and codes:
 * no result title, no snippet, no page text.
 *
 * Exit status: 0 done, 2 refused, disabled or ended early (a search failed, the cap was reached), 1 a failure.
 */
export async function findPagesCommand(options: FindPagesOptions, print: Print, logEvent: LogEvent): Promise<number> {
  if (options.topic === undefined || options.topic === '' || options.facet === '') {
    print({ result: 'usage', usage: USAGE_FIND });
    return 2;
  }
  try {
    const content = readContentOperatorConfig(process.env);
    const settings = readResearchSearchOperatorConfig(process.env);
    const database = createDatabase<Database>(content.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    const abort = new AbortController();
    const stop = () => abort.abort();
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    try {
      const findPages = makeFindPages({
        db: database.db,
        search: settings.serper === undefined ? undefined : serperSearch(settings.serper),
        read: (url) => fetchResearchPage(url),
        dailyCap: settings.enabled ? settings.dailyCap : 0,
      });
      const result = await findPages(
        {
          topicId: options.topic,
          ...(options.facet === undefined ? {} : { facetId: options.facet }),
          purpose: 'operator',
          dryRun: options.dryRun,
        },
        abort.signal,
      );
      print({ command: 'content find-pages', ...(options.dryRun ? { dryRun: true } : {}), ...result });
      if (result.kind === 'done' && result.stopped === undefined) return 0;
      return result.kind === 'dry_run' ? 0 : 2;
    } finally {
      process.off('SIGTERM', stop);
      process.off('SIGINT', stop);
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'find_pages_failed', error });
    return 1;
  }
}

/**
 * `content search-ledger [--day <YYYY-MM-DD>] [--state <s>] [--limit <n>]`: the ledger of web searches, newest first, with the counts by state
 * for the day (or for every day kept): who asked, the planet and facet, the host, the state, the outcome code, the HTTP status, how many results
 * came back and when. It holds no query text, no snippet and no result. Read-only; the shared database only.
 */
export async function searchLedgerCommand(
  options: { readonly day: string | undefined; readonly state: string | undefined; readonly limit: string | undefined },
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
  const state: SearchState | undefined = SEARCH_STATES.find((candidate) => candidate === options.state);
  const limit = options.limit === undefined ? 100 : Number(options.limit);
  if (
    (options.state !== undefined && state === undefined) ||
    (options.day !== undefined && !DAY.test(options.day)) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 500
  ) {
    print({ result: 'usage', usage: USAGE_LEDGER });
    return 2;
  }
  try {
    const config = readContentOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const listed = await listSearches(database.db, {
        ...(state === undefined ? {} : { state }),
        ...(options.day === undefined ? {} : { day: options.day }),
        limit,
      });
      print({ command: 'content search-ledger', ...listed });
      return 0;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'search_ledger_failed', error });
    return 1;
  }
}

/**
 * `content search-settle --id <search id> --reason <text>`: an operator's settlement of a search whose outcome is unknown (the request may have
 * been served and a credit spent; the answer never reached the worker). The row moves to `written_off` with who and why. It sends nothing (the
 * same query is not sent again that UTC day) and does not prove the provider did nothing: it records that a person looked. Only a search in state `unknown` may be settled.
 * Shared database only: no provider.
 *
 * Exit status: 0 settled, 2 bad usage, no such search, or not unknown, 1 a failure.
 */
export async function searchSettleCommand(
  options: { readonly id: string | undefined; readonly reason: string | undefined; readonly decidedBy: string },
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
  const reason = options.reason?.trim();
  if (
    options.id === undefined ||
    !UUID.test(options.id) ||
    reason === undefined ||
    reason === '' ||
    reason.length > 500
  ) {
    print({ result: 'usage', usage: USAGE_SETTLE });
    return 2;
  }
  try {
    const config = readContentOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const result = await writeOffSearch(database.db, options.id.toLowerCase(), options.decidedBy, reason);
      print({ command: 'content search-settle', result });
      return result === 'written_off' ? 0 : 2;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'search_settle_failed', error });
    return 1;
  }
}
