import { sql, type Kysely } from 'kysely';
import type { ReelAttemptItem, ReelOrderItem } from '@knowscroll/contracts';
import type { Database } from '../../../../infrastructure/postgres/database.js';
import { OPERATOR_WORLDS } from '../../../identity/public.js';
import type { OperatorReelOrders } from '../../application/cutroom-v2/operator-orders.js';

/** The most orders one read returns, and the most attempts shown for one order. */
export const MAX_ORDERS = 200;
export const MAX_ATTEMPTS = 50;

interface OrderRow {
  id: string;
  recipe_key: string;
  twin_title: string | null;
  research: boolean;
  fixture: boolean;
  created_at: Date;
}

interface AttemptRow {
  order_id: string;
  take: number;
  origin: 'sent' | 'adopted';
  state: string;
  job_status: string | null;
  outcome_code: string | null;
  reserved_at: Date;
  finished_at: Date | null;
  cost_usd: string | null;
  approved: boolean | null;
  selected_cut: number | null;
  publish_code: string | null;
  coverage_code: string | null;
  published_at: Date | null;
  asset_id: string | null;
  asset_revision: number | null;
}

const iso = (date: Date): string => date.toISOString();

function attemptOf(row: AttemptRow): ReelAttemptItem {
  return {
    take: row.take,
    origin: row.origin,
    state: row.state,
    jobStatus: row.job_status,
    outcomeCode: row.outcome_code,
    reservedAt: iso(row.reserved_at),
    finishedAt: row.finished_at === null ? null : iso(row.finished_at),
    costUsd: row.cost_usd === null ? null : Number(row.cost_usd),
    approved: row.approved,
    selectedCut: row.selected_cut,
    publishCode: row.publish_code,
    coverageCode: row.coverage_code,
    publishedAt: row.published_at === null ? null : iso(row.published_at),
    asset: row.asset_id === null ? null : { assetId: row.asset_id, revision: row.asset_revision! },
  };
}

/**
 * Builds the operator's list of cutroom-v2 Reel orders over the two ledger tables (migration 0130) and the twin's title. Plain
 * selects, no write, no provider. Outside an operator world (live) every call is the not-operator answer, as the review screen's.
 */
export function makeOperatorReelOrders(ports: {
  readonly db: Kysely<Database>;
  readonly isOperator: (accountId: string) => Promise<boolean>;
  readonly world: string;
}): OperatorReelOrders {
  const { db } = ports;
  return {
    async list(accountId) {
      if (!OPERATOR_WORLDS.includes(ports.world) || !(await ports.isOperator(accountId)))
        return { kind: 'not_operator' };
      const { rows: orders } = await sql<OrderRow>`
        select o.id, o.recipe_key, r.title as twin_title, o.research, o.fixture, o.created_at
        from content.cutroom_v2_orders o
        left join content.asset_revisions r on r.asset_id = o.twin_asset_id and r.revision = o.twin_revision
        order by o.created_at desc, o.id desc
        limit ${MAX_ORDERS}`.execute(db);
      if (orders.length === 0) return { kind: 'listed', orders: { orders: [], totalCostUsd: 0 } };
      const { rows: attempts } = await sql<AttemptRow>`
        select order_id, take, origin, state, job_status, outcome_code, reserved_at, finished_at, cost_usd, approved,
               selected_cut, publish_code, coverage_code, published_at, asset_id, asset_revision
        from content.cutroom_v2_attempts
        where order_id = any(${orders.map((order) => order.id)}::uuid[])
        order by order_id, take`.execute(db);
      const byOrder = new Map<string, ReelAttemptItem[]>();
      let total = 0;
      for (const row of attempts) {
        const item = attemptOf(row);
        total += item.costUsd ?? 0;
        const list = byOrder.get(row.order_id) ?? [];
        list.push(item);
        byOrder.set(row.order_id, list);
      }
      const listed: ReelOrderItem[] = orders.map((order) => ({
        orderId: order.id,
        recipe: order.recipe_key,
        twinTitle: order.twin_title,
        research: order.research,
        fixture: order.fixture,
        createdAt: iso(order.created_at),
        // The newest takes are the ones worth reading when an order has more than the page shows.
        attempts: (byOrder.get(order.id) ?? []).slice(-MAX_ATTEMPTS),
      }));
      return { kind: 'listed', orders: { orders: listed, totalCostUsd: Math.round(total * 1_000_000) / 1_000_000 } };
    },
  };
}
