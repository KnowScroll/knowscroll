import type { Kysely } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import type { FakeMp4, FakeResult } from './fake-cutroom-v2.js';

export interface TwinClaimSeed {
  readonly claimId: string;
  readonly statement: string;
  readonly truthState: string;
}

/** `count` claims `c1`..`cN`, all documented unless `states` says otherwise (by position). */
export function claimsOf(count: number, states: readonly string[] = []): TwinClaimSeed[] {
  return Array.from({ length: count }, (_, index) => ({
    claimId: `c${index + 1}`,
    statement: `Claim ${index + 1} of the twin.`,
    truthState: states[index] ?? 'documented',
  }));
}

/**
 * The twin Scroll of a recipe: an admitted factual `scroll-document.v3` whose provenance holds `claims` (CI fixtures: rows the
 * writer's output would be, with no model and no spend).
 */
export async function seedTwin(
  db: Kysely<Database>,
  twin: { readonly assetId: string; readonly explanationUnitId: string },
  claims: readonly TwinClaimSeed[] = claimsOf(8),
  title = '[CI] A twin Scroll',
) {
  await db
    .insertInto('content.assets')
    .values({ id: twin.assetId, revision: 1, kind: 'scroll', status: 'admitted' })
    .execute();
  await db
    .insertInto('content.asset_revisions')
    .values({
      asset_id: twin.assetId,
      revision: 1,
      provenance_kind: 'generated',
      document_version: 'scroll-document.v3',
      document: JSON.stringify({ title, dek: 'A promise of ten or more characters.', framing: { kind: 'factual' } }),
      document_sha256: '0'.repeat(64),
      explanation_unit_id: twin.explanationUnitId,
      language: 'en',
      title,
      reading_facts: JSON.stringify({}),
    })
    .execute();
  await seedTwinProvenance(db, twin.assetId, claims);
}

/** The twin's `scroll-provenance.v3` row, with these claims, for a Scroll that is already stored. */
export async function seedTwinProvenance(
  db: Kysely<Database>,
  assetId: string,
  claims: readonly TwinClaimSeed[] = claimsOf(8),
) {
  await db
    .insertInto('content.asset_provenance')
    .values({
      asset_id: assetId,
      revision: 1,
      provenance_version: 'scroll-provenance.v3',
      provenance: JSON.stringify({ claims }),
    })
    .execute();
}

/**
 * The result of a finished job over a clip: six shots that tile the film, each citing one of the first six supplied facts and
 * speaking one line. `facts` are the facts that were sent, as the engine returns them.
 */
export function resultFor(
  job: { readonly jobId: string; readonly requestId: string },
  facts: readonly { readonly id: string; readonly text: string }[],
  mp4: FakeMp4,
  over: Partial<FakeResult> = {},
): FakeResult {
  const film = mp4.duration_s;
  const step = film / 6;
  const edge = (index: number) => Math.round(Math.min(index * step, film) * 1000) / 1000;
  return {
    contract: 'cutroom-v2.reel-result.v1',
    id: job.jobId,
    request_id: job.requestId,
    status: 'done',
    approved: true,
    selected_cut: 1,
    template: 'breakdown-explainer',
    voice_model: 'test/voice',
    cost_usd: 0.4321,
    film_s: film,
    mp4,
    title: 'How a twin becomes a film',
    question: 'How?',
    answer: 'A short answer a reader can see under the film.',
    facts: facts.map((fact) => ({ ...fact, source: 'supplied' })),
    shots: Array.from({ length: 6 }, (_, index) => ({
      n: index + 1,
      start_s: edge(index),
      end_s: index === 5 ? film : edge(index + 1),
      facts: [facts[index]!.id],
      lines: [
        {
          who: 'narrator',
          text: `Line ${index + 1}.`,
          start_s: edge(index) + 0.1,
          end_s: (index === 5 ? film : edge(index + 1)) - 0.1,
        },
      ],
    })),
    credits: '# Credits\n\n- Voice: synthetic (test/voice): tick the AI-label toggle\n',
    review: { summary: 'Fine.', scores: { hook: 4 } },
    blocking_fails: [],
    ...over,
  };
}
