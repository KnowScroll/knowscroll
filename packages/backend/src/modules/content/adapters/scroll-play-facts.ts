import { sql, type RawBuilder } from 'kysely';
import { callsOf, SCROLL_DOCUMENT_V2_SCHEMA_VERSION } from '@knowscroll/scroll-model';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { notRetired } from './retirement-sql.js';
import { notUnderReview } from './review-gate-sql.js';
import { readStoredScroll } from './stored-scroll.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import type { ReadScrollPlayFacts, ScrollCallFacts, ScrollPlayFacts } from '../public.js';

/**
 * See `ReadScrollPlayFacts`. Reads the stored consumer document of one Scroll revision (never its
 * provenance), on the client path (structure and bounds; admission already proved the rest), and
 * keeps only what judging a pick, showing a call to a thread and awarding the landmark need. A revision the review gate holds or rejected reads as
 * absent, like every read that takes an exact revision from its caller (D-138), and so does a revision of an asset that is not admitted (withdrawn,
 * D-418): a call is never judged against a Scroll nobody is served. An older revision of an admitted asset still reads, as for a person who
 * opened it before a correction, unless one in a newer format retired it (D-435): then it reads as absent. No lock and no
 * network. A person locks at most four calls a Scroll, so nothing is cached: every read asks the
 * gate again.
 */
export const readScrollPlayFacts: ReadScrollPlayFacts = (scope, assetId, revision) =>
  readFacts(scope, assetId, revision, notRetired('revision.asset_id', 'revision.revision'));

/** See `READ_SENT_SCROLL_PLAY_FACTS`. The review gate and a withdrawal still hide the question: those say that its words must not be shown. */
export const readSentScrollPlayFacts: ReadScrollPlayFacts = (scope, assetId, revision) =>
  readFacts(scope, assetId, revision, sql`true`);

async function readFacts(
  scope: PersonalScopeTx,
  assetId: string,
  revision: number,
  served: RawBuilder<unknown>,
): Promise<ScrollPlayFacts | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('content.asset_revisions as revision')
    .innerJoin('content.assets as asset', 'asset.id', 'revision.asset_id')
    .select('revision.document')
    .where('revision.asset_id', '=', assetId)
    .where('revision.revision', '=', revision)
    .where('asset.kind', '=', 'scroll')
    .where('asset.status', '=', 'admitted')
    .where(sql<boolean>`${notUnderReview('revision.asset_id', 'revision.revision')}`)
    .where(sql<boolean>`${served}`)
    .executeTakeFirst();
  // Only a v2 ever had calls.
  const scroll = readStoredScroll(row?.document);
  if (scroll?.schemaVersion !== SCROLL_DOCUMENT_V2_SCHEMA_VERSION) return undefined;
  const calls = callsOf(scroll).map((call): ScrollCallFacts => ({
    stopId: call.id,
    kind: call.kind,
    optionCount: call.options.length,
    prompt: call.prompt,
    options: call.options,
    answer: call.answer,
    explain: call.explain,
    twist: call.twist,
    commonGuess:
      call.kind === 'call_it' && call.commonGuess?.source.reviewed === true
        ? { option: call.commonGuess.option, source: call.commonGuess.source.label }
        : undefined,
  }));
  return { calls, landmark: scroll.landmark };
}
