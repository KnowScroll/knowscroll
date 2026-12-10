import { queryOptions } from '@tanstack/react-query';
import type { ReelOrders } from '@knowscroll/contracts';
import type { ApiClient } from './api-client';

/** Key of the Reel orders query. */
export const operatorReelsKey = ['operator', 'reels'] as const;

/** The cutroom-v2 Reel orders (`GET /v1/operator/reels`). Read again whenever the screen opens; an operator watches a job end. */
export function reelOrdersQueryOptions(api: Pick<ApiClient, 'operator'>) {
  return queryOptions({
    queryKey: operatorReelsKey,
    queryFn: ({ signal }): Promise<ReelOrders> => api.operator.reelOrders(undefined, { signal }),
    staleTime: 0,
  });
}
