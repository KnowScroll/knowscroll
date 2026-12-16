import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { useKept } from './use-kept';

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const saved = (n: number, more: object = {}) => ({
  savedEntryId: id(500 + n),
  assetId: id(n),
  assetRevision: 1,
  savedAt: '2026-12-10T10:00:00.000Z',
  kind: 'scroll',
  availability: 'available',
  metadata: { kind: 'scroll', title: `Scroll ${String(n)}`, summary: '', language: 'en' },
  ...more,
});
const CURSOR = `ksp1_${'A'.repeat(43)}`;
const page = (items: readonly object[], more: object = {}) => ({
  pagination: 'saved-page.v1',
  consistency: 'live',
  scope: { accountId: id(1), privacyEpoch: 1 },
  filter: 'all',
  limit: 20,
  revision: 1,
  items,
  continuation: { status: 'end' },
  ...more,
});
async function kept(listSaved: jest.Mock) {
  const scope = {
    active: true,
    account: { accountId: id(1), privacyEpoch: 1 },
    queryKey: (...parts: unknown[]) => parts,
    api: { experience: { listSaved } },
  } as unknown as AccountScope;
  const { result } = await renderHook(() => useKept(scope, true));
  return result;
}
const titles = (state: ReturnType<typeof useKept>) =>
  state.status === 'ready' ? state.items.map(({ metadata }) => metadata.title) : state.status;

describe('what a person kept, to share', () => {
  it('is the newest first, at the revision that stands now, without what was withdrawn', async () => {
    const result = await kept(
      jest
        .fn()
        .mockResolvedValue(
          page([
            saved(1, { availability: 'corrected', currentAssetRevision: 4 }),
            saved(2, { availability: 'withdrawn', metadata: undefined }),
            saved(3),
          ]),
        ),
    );
    await waitFor(() => expect(titles(result.current)).toEqual(['Scroll 1', 'Scroll 3']));
    expect(result.current).toMatchObject({ items: [{ assetId: id(1), assetRevision: 4 }, { assetRevision: 1 }] });
  });

  it('reads what was kept before that when it is asked to, and shows each once', async () => {
    const listSaved = jest
      .fn()
      .mockResolvedValueOnce(page([saved(1), saved(2)], { continuation: { status: 'more', cursor: CURSOR } }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(page([saved(2), saved(3)], { requestCursor: CURSOR }));
    const result = await kept(listSaved);
    await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', older: 'more' }));
    await act(() => result.current.again());
    await waitFor(() => expect(result.current).toMatchObject({ status: 'ready', older: 'failed' }));
    expect(titles(result.current)).toEqual(['Scroll 1', 'Scroll 2']);
    await act(() => result.current.again());
    await waitFor(() => expect(titles(result.current)).toEqual(['Scroll 1', 'Scroll 2', 'Scroll 3']));
    expect(result.current).toMatchObject({ older: 'none' });
    expect(listSaved).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: CURSOR }), expect.anything());
  });

  it('says when it could not be read, and reads it again', async () => {
    const result = await kept(
      jest
        .fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValue(page([saved(1)])),
    );
    await waitFor(() => expect(result.current.status).toBe('failed'));
    await act(() => result.current.again());
    await waitFor(() => expect(titles(result.current)).toEqual(['Scroll 1']));
  });
});
