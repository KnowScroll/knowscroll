import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { createAccountScope, memoryStore, type AccountScope } from '@knowscroll/client-core';
import type { ReelAttemptItem, ReelOrderItem, ReelOrders } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { ReelOrders as ReelOrdersList } from './reel-orders-screen';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) };
jest.setTimeout(30_000);
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));

/** The Reel orders screen over a labelled fixture `fetch`: authored examples of what the contract allows, not records of any run. */
const account = {
  accountId: '0199a000-0000-7000-8000-00000000000a',
  universeId: '0199a000-0000-7000-8000-0000000000aa',
  privacyEpoch: 1,
  email: 'a@operator.test',
};
const REEL = '0199a000-0000-7000-8000-0000000000cc';
const problem = (code: string, status: number) => ({
  type: `tag:knowscroll,2026:problem:${code}`,
  title: code,
  status,
  code,
});
const json = (status: number, body: unknown, type = 'application/json'): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': type } });

const attempt = (overrides: Partial<ReelAttemptItem> = {}): ReelAttemptItem => ({
  take: 1,
  origin: 'sent',
  state: 'accepted',
  jobStatus: 'done',
  outcomeCode: null,
  reservedAt: '2026-12-01T09:00:00.000Z',
  finishedAt: '2026-12-01T09:20:00.000Z',
  costUsd: 1.25,
  approved: true,
  selectedCut: 2,
  publishCode: null,
  coverageCode: 'mapped',
  publishedAt: '2026-12-01T09:30:00.000Z',
  asset: { assetId: REEL, revision: 1 },
  ...overrides,
});
const order = (overrides: Partial<ReelOrderItem> = {}): ReelOrderItem => ({
  orderId: 'order-1',
  recipe: 'broad-street',
  twinTitle: 'The pump on Broad Street',
  research: false,
  fixture: false,
  createdAt: '2026-12-01T08:00:00.000Z',
  attempts: [attempt()],
  ...overrides,
});
const fixture: ReelOrders = {
  orders: [
    order(),
    order({
      orderId: 'order-2',
      recipe: 'second',
      twinTitle: null,
      research: true,
      attempts: [
        attempt({
          take: 1,
          state: 'refused',
          jobStatus: null,
          outcomeCode: 'busy',
          finishedAt: null,
          costUsd: null,
          approved: null,
          selectedCut: null,
          coverageCode: null,
          publishedAt: null,
          asset: null,
        }),
        attempt({
          take: 2,
          approved: false,
          selectedCut: null,
          costUsd: 0.75,
          publishCode: 'not_approved',
          coverageCode: null,
          publishedAt: null,
          asset: null,
        }),
      ],
    }),
    order({ orderId: 'order-3', recipe: 'third', attempts: [] }),
  ],
  totalCostUsd: 2,
};

async function mount(answer: () => Response) {
  const scope: AccountScope = createAccountScope({
    account,
    baseUrl: 'https://app.operator.test',
    fetch: () => Promise.resolve(answer()),
    authorization: () => undefined,
    store: memoryStore(),
  });
  await render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <QueryClientProvider client={scope.queryClient}>
        <ReelOrdersList scope={scope} />
      </QueryClientProvider>
    </DisplayProvider>,
  );
}

beforeEach(() => mockRouter.push.mockClear());

describe('the Reel orders page', () => {
  it('shows each order with its attempts, the verdict, the cost, the codes and the total', async () => {
    await mount(() => json(200, fixture));
    expect(await screen.findByRole('header', { name: 'Reel orders' })).toBeOnTheScreen();
    // The header shows before the orders arrive; wait for the orders, not only the header (it raced on a loaded runner).
    expect(await screen.findByText('3 orders · total cost $2.00')).toBeOnTheScreen();
    expect(screen.getByText('broad-street')).toBeOnTheScreen();
    expect(screen.getAllByText(/The pump on Broad Street · no research · ordered 2026-12-01 08:00 UTC/)).toHaveLength(
      2,
    );
    expect(screen.getByText(/no twin Scroll · with research/)).toBeOnTheScreen();
    expect(screen.getByText('verdict: approved · cut 2 selected · cost $1.25')).toBeOnTheScreen();
    expect(screen.getByText('verdict: not approved · cost $0.75')).toBeOnTheScreen();
    expect(screen.getByText('outcome: busy')).toBeOnTheScreen();
    expect(screen.getByText('publish: not approved')).toBeOnTheScreen();
    expect(screen.getByText('coverage: mapped')).toBeOnTheScreen();
    expect(screen.getByText('verdict: none yet · cost not known')).toBeOnTheScreen();
    expect(screen.getByText('No request has been made for this order.')).toBeOnTheScreen();
  });

  it('links only a published attempt to its Reel, and offers no action', async () => {
    await mount(() => json(200, fixture));
    const link = await screen.findByTestId(`reel-link-${REEL}`);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getAllByRole('button').map((button) => button.props.accessibilityLabel as string)).toEqual([
      'Back to the Operator screen',
      'Read the orders again',
    ]);
    await fireEvent.press(link);
    expect(mockRouter.push).toHaveBeenCalledWith(`/reel/${REEL}`);
  });

  it('says plainly that there are no orders', async () => {
    await mount(() => json(200, { orders: [], totalCostUsd: 0 }));
    expect(await screen.findByText('No orders yet')).toBeOnTheScreen();
  });

  it('shows an account that is not an operator the same page as an unknown address', async () => {
    await mount(() => json(404, problem('NOT_FOUND', 404), 'application/problem+json'));
    expect(await screen.findByText("This page isn't here")).toBeOnTheScreen();
    expect(screen.queryByText('Reel orders')).toBeNull();
  });
});
