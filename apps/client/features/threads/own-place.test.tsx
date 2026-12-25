import { act, renderHook } from '@testing-library/react-native';
import { createAccountScope, memoryStore, type AccountScope } from '@knowscroll/client-core';
import { useOwnPlace } from './own-place';

const threadId = '0199a000-0000-7000-8000-000000000060';

function scopeWith(store = memoryStore()): AccountScope {
  return createAccountScope({
    account: {
      accountId: '0199a000-0000-7000-8000-000000000001',
      universeId: '0199a000-0000-7000-8000-000000000002',
      privacyEpoch: 1,
      email: 'place@threads.test',
    },
    baseUrl: 'https://place.threads.test',
    authorization: () => undefined,
    store,
    fetch: () => Promise.resolve(new Response('{}', { status: 404 })),
  });
}

describe('the person’s own place in a thread', () => {
  it('keeps the selected episode on this device only', async () => {
    const scope = scopeWith();
    const first = await renderHook(() => useOwnPlace(scope, threadId));
    await act(() => first.result.current.select('episode-2'));
    const later = await renderHook(() => useOwnPlace(scope, threadId));
    expect(later.result.current.selected).toBe('episode-2');
  });
});
