import { QueryClientProvider, focusManager } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createQueryClient, type AccountScope } from '@knowscroll/client-core';
import { useRoomList } from '../rooms/use-room';
import { useNotices } from './use-notices';

jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('../../platform/command-id', () => {
  let next = 50000;
  return { newCommandId: () => `0199c000-0000-7000-8000-${(next++).toString(16).padStart(12, '0')}` };
});

/** A scope on the real query defaults (a read stays fresh for 30 s) and a server that counts how it is read. */
function scopeWithReads() {
  const queryClient = createQueryClient();
  const reads = { notices: 0, rooms: 0 };
  const scope = {
    active: true,
    id: 'scope-1',
    queryClient,
    queryKey: (...parts: (string | number)[]) => ['scope', 'scope-1', ...parts],
    api: {
      notices: {
        read: () => {
          reads.notices++;
          return Promise.resolve({ version: 'notices.v1', items: [] });
        },
      },
      rooms: {
        list: () => {
          reads.rooms++;
          return Promise.resolve({ version: 'rooms.v1', items: [] });
        },
      },
    },
  } as unknown as AccountScope;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { scope, reads, wrapper };
}

/** The page is hidden and shown again, as the browser's visibilitychange tells TanStack Query. */
async function cameBack() {
  await act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

afterEach(() => focusManager.setFocused(undefined));

describe('what a person coming back to the app is told (Rooms v6 notices)', () => {
  it('reads the notices again on a focus even when they were read a moment ago', async () => {
    const { scope, reads, wrapper } = scopeWithReads();
    const hook = await renderHook(() => useNotices(scope), { wrapper });
    await waitFor(() => expect(hook.result.current.data).toEqual([]));
    expect(reads.notices).toBe(1);
    await cameBack();
    await waitFor(() => expect(reads.notices).toBe(2));
  });

  it("reads Talk's rooms again on a focus even when they were read a moment ago, so a new mention shows its badge", async () => {
    const { scope, reads, wrapper } = scopeWithReads();
    const hook = await renderHook(() => useRoomList(scope), { wrapper });
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    expect(reads.rooms).toBe(1);
    await cameBack();
    await waitFor(() => expect(reads.rooms).toBe(2));
  });
});
