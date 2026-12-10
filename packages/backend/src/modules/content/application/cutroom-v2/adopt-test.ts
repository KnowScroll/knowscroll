import { CutroomV2ResultSchema } from '../../domain/cutroom-v2/result.js';
import type { AttemptRecord, CutroomV2Ports, NewOrder } from './ports.js';

export type AdoptResult =
  | {
      readonly kind: 'refused';
      readonly code:
        | 'world'
        | 'fixture_database'
        | 'engine_down'
        | 'result_absent'
        | 'result_unreadable'
        | 'recipe_unknown'
        | 'twin_missing'
        | 'order_not_fixture';
    }
  | {
      readonly kind: 'adopted' | 'unchanged';
      readonly orderId: string;
      readonly attemptId: string;
      readonly take: number;
    };

const FIXTURE_WORLDS: readonly string[] = ['ci', 'local'];
const sentinelRecipe = 'test-cut';

const summarise = (kind: 'adopted' | 'unchanged', attempt: AttemptRecord): AdoptResult => ({
  kind,
  orderId: attempt.orderId,
  attemptId: attempt.id,
  take: attempt.take,
});

/**
 * Takes a test cut of cutroom-v2 into a CI or local database as a fixture order and an adopted attempt (D-467). The cut was made by an
 * older cutroom-v2 with no request id and no verdict a person gave, so it can never be a real Reel: `follow` records its `approved` and
 * ignores it, the Reel is titled "[Test cut] ...", marked `fixture`, carries `testMaterial` and gets no coverage.
 *
 * With a recipe the cut joins that local Scroll's unit and topic, so the Reel/Scroll switch shows locally; without one it has a unit
 * of its own (`test-cut-<job>`). Refused outside worlds `ci` and `local` and in any database not named `ks_it_*` or
 * `knowscroll_fixture_*`; the database refuses it too. Adopting a job twice changes nothing.
 */
export function makeAdoptTest(ports: CutroomV2Ports) {
  return async (command: { readonly jobId: string; readonly recipeKey?: string }): Promise<AdoptResult> => {
    if (!FIXTURE_WORLDS.includes(ports.world)) return { kind: 'refused', code: 'world' };
    if (!(await ports.worldFacts.fixtureDatabase())) return { kind: 'refused', code: 'fixture_database' };
    const earlier = await ports.ledger.adoptedFor(command.jobId);
    if (earlier !== undefined) return summarise('unchanged', earlier);
    const answered = await ports.client.result(command.jobId);
    if (answered.kind !== 'found')
      return { kind: 'refused', code: answered.kind === 'absent' ? 'result_absent' : 'engine_down' };
    let parsed;
    try {
      parsed = CutroomV2ResultSchema.safeParse(JSON.parse(answered.value.body));
    } catch {
      return { kind: 'refused', code: 'result_unreadable' };
    }
    if (!parsed.success) return { kind: 'refused', code: 'result_unreadable' };
    const { data: result } = parsed;
    const facts = result.facts.filter((fact) => fact.source !== 'derived').map(({ id, text }) => ({ id, text }));
    let order: NewOrder;
    if (command.recipeKey === undefined) {
      order = {
        recipeKey: sentinelRecipe,
        twin: null,
        explanationUnitId: `test-cut-${command.jobId}`.slice(0, 160),
        topicId: sentinelRecipe,
        research: false,
        facts,
        requestText: (result.question || result.title || command.jobId).slice(0, 4000),
        fixture: true,
      };
    } else {
      const recipe = await ports.worldFacts.recipeOf(command.recipeKey);
      if (recipe === undefined) return { kind: 'refused', code: 'recipe_unknown' };
      const twin = await ports.worldFacts.twinOf(recipe.assetId);
      if (twin === undefined || twin.explanationUnitId !== recipe.explanationUnitId)
        return { kind: 'refused', code: 'twin_missing' };
      order = {
        recipeKey: command.recipeKey,
        twin: { assetId: twin.assetId, revision: twin.revision },
        explanationUnitId: recipe.explanationUnitId,
        topicId: recipe.topicId,
        research: false,
        facts,
        requestText: `${twin.title}. ${twin.dek}`.slice(0, 4000),
        fixture: true,
      };
    }
    const stored = await ports.ledger.ensureOrder(order);
    if (!stored.fixture) return { kind: 'refused', code: 'order_not_fixture' };
    const requestId = `ks-adopt-${ports.newId().replaceAll('-', '')}`;
    const attempt = await ports.ledger.adopt({
      orderId: stored.id,
      requestId,
      requestUtf8: JSON.stringify({ adopted: command.jobId }),
      jobId: command.jobId,
    });
    if (attempt === undefined) return { kind: 'refused', code: 'result_unreadable' };
    return summarise('adopted', attempt);
  };
}
