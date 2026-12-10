import type { CutroomV2Ports } from './ports.js';

export interface StatusRow {
  readonly recipe: string;
  readonly research: boolean;
  readonly fixture: boolean;
  readonly attemptId: string;
  readonly take: number;
  readonly state: string;
  readonly jobStatus: string | null;
  readonly approved: boolean | null;
  readonly costUsd: number | null;
  readonly imported: boolean;
  readonly assetId: string | null;
  readonly revision: number | null;
  readonly publishCode: string | null;
  readonly coverageCode: string | null;
}

/** Every order and attempt of this world with what each cost, and the total. Plain facts: no request bytes, no result text. */
export function makeStatus(ports: CutroomV2Ports) {
  return async (): Promise<{ readonly rows: readonly StatusRow[]; readonly totalCostUsd: number }> => {
    const orders = await ports.ledger.list();
    const rows = orders.flatMap(({ order, attempts }) =>
      attempts.map((attempt): StatusRow => ({
        recipe: order.recipeKey,
        research: order.research,
        fixture: order.fixture,
        attemptId: attempt.id,
        take: attempt.take,
        state: attempt.state,
        jobStatus: attempt.jobStatus,
        approved: attempt.approved,
        costUsd: attempt.costUsd,
        imported: attempt.media !== null,
        assetId: attempt.asset?.assetId ?? null,
        revision: attempt.asset?.revision ?? null,
        publishCode: attempt.publishCode,
        coverageCode: attempt.coverageCode,
      })),
    );
    const totalCostUsd = Math.round(rows.reduce((sum, row) => sum + (row.costUsd ?? 0), 0) * 10_000) / 10_000;
    return { rows, totalCostUsd };
  };
}
