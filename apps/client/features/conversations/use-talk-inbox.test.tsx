import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type * as ClientCore from '@knowscroll/client-core';
import type { AccountScope } from '@knowscroll/client-core';
import { useTalkInbox } from './use-talk-inbox';

const mockReadPage = jest.fn();
const mockResend = jest.fn((_scope: AccountScope) => Promise.resolve());
jest.mock('@knowscroll/client-core', () => ({
  ...jest.requireActual<typeof ClientCore>('@knowscroll/client-core'),
  readInboxPage: (): unknown => mockReadPage(),
  resendWaiting: (scope: AccountScope) => mockResend(scope),
}));
jest.mock('../../platform/command-id', () => ({ newCommandId: () => 'command' }));

const scope = { queryKey: (...parts: string[]) => parts } as unknown as AccountScope;

async function read() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = await renderHook(() => useTalkInbox(scope), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  return { view, client };
}
beforeEach(() => mockResend.mockClear());

/** This list is read app-wide, so a message written without a connection goes though its chat was closed (D-504). */
describe('the inbox read and the messages that wait', () => {
  it('sends what waits once a read works', async () => {
    mockReadPage.mockResolvedValue({ items: [], next: undefined });
    const { view, client } = await read();
    await waitFor(() => expect(mockResend).toHaveBeenCalledWith(scope));
    expect(mockResend).toHaveBeenCalledTimes(1);
    await view.unmount();
    client.clear();
  });

  it('keeps them waiting while there is no connection', async () => {
    mockReadPage.mockRejectedValue(new Error('offline'));
    const { view, client } = await read();
    await waitFor(() => expect(view.result.current.failed).toBe(true));
    expect(mockResend).not.toHaveBeenCalled();
    await view.unmount();
    client.clear();
  });
});
