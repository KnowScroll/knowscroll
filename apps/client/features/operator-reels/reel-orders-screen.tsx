import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isReviewNotFound, reelOrdersQueryOptions, type AccountScope } from '@knowscroll/client-core';
import type { ReelOrderItem } from '@knowscroll/contracts';
import { borderWidth, content, layout, spacing } from '@knowscroll/design-tokens';
import { Button, ErrorState, IconButton, RowLink, Skeleton, StateBlock, Text } from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import { useAccountScope } from '../../providers/account-scope';
import { NotFoundScreen } from '../not-found/not-found-screen';
import { ReviewChip } from '../operator-review/review-parts';
import { attemptLines, dollars, orderLine, reelHref } from './reel-orders-copy';

function OrderCard({ order, onOpen }: { readonly order: ReelOrderItem; readonly onOpen: (href: string) => void }) {
  return (
    <View style={styles.order} testID={`reel-order-${order.orderId}`}>
      <Text variant="title">{order.recipe}</Text>
      <Text variant="meta" color={content.ink2}>
        {orderLine(order)}
      </Text>
      {order.attempts.length === 0 ? (
        <Text variant="bodyS" color={content.ink2}>
          No request has been made for this order.
        </Text>
      ) : null}
      {order.attempts.map((attempt) => {
        const [head, ...rest] = attemptLines(attempt);
        return (
          <View
            key={attempt.take}
            style={styles.attempt}
            testID={`reel-attempt-${order.orderId}-${String(attempt.take)}`}
          >
            <View style={styles.chips}>
              {attempt.approved === true ? <ReviewChip text="Approved" tone="ok" /> : null}
              {attempt.approved === false ? <ReviewChip text="Not approved" tone="attention" /> : null}
              {attempt.asset === null ? null : <ReviewChip text="Published" tone="ok" />}
            </View>
            <Text variant="bodyS">{head}</Text>
            {rest.map((line) => (
              <Text key={line} variant="meta" color={content.ink2}>
                {line}
              </Text>
            ))}
            {attempt.asset === null ? null : (
              <RowLink
                label={`Open the published Reel of take ${String(attempt.take)}, revision ${String(attempt.asset.revision)}.`}
                href={reelHref(attempt.asset.assetId)}
                onPress={() => onOpen(reelHref(attempt.asset!.assetId))}
                testID={`reel-link-${attempt.asset.assetId}`}
              >
                <Text variant="bodyS">{`Open the Reel (revision ${String(attempt.asset.revision)})`}</Text>
              </RowLink>
            )}
          </View>
        );
      })}
    </View>
  );
}

/**
 * The Reel orders cutroom-v2 made (`/operator/reels`, #913): each order with its attempts, what they cost, the verdict, the codes
 * the publish and coverage steps recorded and a link to each published Reel. Read-only: no action here. Operators only: anyone
 * else is shown the unknown-page screen, as the server answers them 404.
 */
export function ReelOrders({ scope }: { readonly scope: AccountScope }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const list = useQuery(reelOrdersQueryOptions(scope.api));
  useDocumentTitle('Reel orders');
  if (list.isError && isReviewNotFound(list.error)) return <NotFoundScreen />;
  const data = list.data;
  return (
    <ScrollView
      role="main"
      style={styles.ground}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing[3] }]}
      testID="reel-orders"
    >
      <View style={styles.column}>
        <View style={styles.bar}>
          <IconButton icon="back" label="Back to the Operator screen" onPress={() => router.push('/operator')} />
          <Text variant="label" color={content.ink2}>
            Operator · not consumer UI
          </Text>
        </View>
        <Text variant="page" heading={1}>
          Reel orders
        </Text>
        <Text variant="bodyS" color={content.ink2}>
          The Reels cutroom-v2 was asked to make, newest first, with every attempt, what it cost and whether it was
          published. This page only reads.
        </Text>
        {data === undefined ? null : (
          <Text
            variant="bodyS"
            testID="reel-total"
          >{`${String(data.orders.length)} orders · total cost ${dollars(data.totalCostUsd)}`}</Text>
        )}
        <View style={styles.refresh}>
          <Button
            label="Refresh"
            size="sm"
            variant="default"
            busy={list.isFetching}
            busyLabel="Reading"
            onPress={() => void list.refetch()}
            accessibilityLabel="Read the orders again"
          />
        </View>
        {list.isPending ? <Skeleton rows={3} label="Loading Reel orders" /> : null}
        {list.isError ? (
          <ErrorState
            title="Could not read the orders"
            body="The Reel orders could not be read. Nothing was changed."
            onRetry={() => void list.refetch()}
          />
        ) : null}
        {data?.orders.length === 0 ? (
          <StateBlock
            testID="reel-orders-empty"
            title="No orders yet"
            body="No Reel has been ordered from cutroom-v2."
          />
        ) : null}
        {data === undefined
          ? null
          : data.orders.map((order) => (
              <OrderCard key={order.orderId} order={order} onOpen={(href) => router.push(href)} />
            ))}
      </View>
    </ScrollView>
  );
}

/** `/operator/reels`. */
export function ReelOrdersScreen() {
  const { state } = useAccountScope();
  if (state.status !== 'signed_in') return <NotFoundScreen />;
  return <ReelOrders scope={state.scope} />;
}

const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: content.paper },
  content: { paddingHorizontal: layout.gutter, paddingBottom: spacing[18], alignItems: 'center' },
  column: { width: '100%', maxWidth: layout.blockDesktop, gap: spacing[3] },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  refresh: { flexDirection: 'row' },
  order: {
    gap: spacing[2],
    paddingVertical: spacing[3],
    borderBottomWidth: borderWidth.hairline,
    borderBottomColor: content.rule,
  },
  attempt: { gap: spacing[1], paddingLeft: spacing[3] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
});
