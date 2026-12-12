import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { AccountScope, PlaceGroupsRead } from '@knowscroll/client-core';
import { useReadPlaceGroups } from './use-place-groups';

const mockRead = jest.fn<Promise<PlaceGroupsRead>, [AccountScope, AbortSignal | undefined]>();
jest.mock('@knowscroll/client-core', () => ({
  readPlaceGroups: (scope: AccountScope, signal?: AbortSignal) => mockRead(scope, signal),
}));

const scopeOf = (): AccountScope => ({ active: true }) as unknown as AccountScope;
/** A read that holds these stars, each in a cluster of its own in one supercluster. */
const readOf = (...systemIds: string[]): PlaceGroupsRead =>
  ({
    status: 'ready',
    groups: {
      superclusters: [{ id: 'S', name: 'Sciences' }],
      clusters: systemIds.map((id) => ({ id: `c-${id}`, name: `Cluster ${id}`, superclusterId: 'S' })),
      stars: systemIds.map((id) => ({ systemId: id, clusterId: `c-${id}` })),
      galaxies: [],
    },
  }) as unknown as PlaceGroupsRead;
const failed: PlaceGroupsRead = { status: 'unavailable', reason: 'network' };

type Props = {
  scope: AccountScope;
  enabled?: boolean;
  ids: readonly string[];
  storyOpen?: boolean;
  frontRuns?: number;
};
const hook = (props: Props) =>
  renderHook(
    (now: Props) =>
      useReadPlaceGroups(now.scope, now.enabled ?? true, now.ids, now.storyOpen ?? false, now.frontRuns ?? 1),
    {
      initialProps: props,
    },
  );

beforeEach(() => mockRead.mockReset());

describe('reading the groups on the device', () => {
  it('reads once on mount for a map with stars, and nothing for a map with none or with the switch off', async () => {
    mockRead.mockResolvedValue(readOf('a', 'b'));
    const none = await hook({ scope: scopeOf(), ids: [] });
    const off = await hook({ scope: scopeOf(), ids: ['a'], enabled: false });
    expect(mockRead).not.toHaveBeenCalled();
    expect(none.result.current).toBeNull();
    expect(off.result.current).toBeNull();
    const { result } = await hook({ scope: scopeOf(), ids: ['a', 'b'] });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(mockRead).toHaveBeenCalledTimes(1);
    expect(result.current!.groups.starIn.get('a')).toEqual({ cluster: 'c-a', supercluster: 'S' });
    expect(result.current!.placement.stars.has('b')).toBe(true);
  });

  it('reads again when a star arrives, never for the same stars again, and keeps the same object when nothing changed', async () => {
    mockRead.mockResolvedValueOnce(readOf('a')).mockResolvedValueOnce(readOf('a')).mockResolvedValue(readOf('a', 'b'));
    const scope = scopeOf();
    const { result, rerender } = await hook({ scope, ids: ['a'] });
    await waitFor(() => expect(result.current).not.toBeNull());
    const first = result.current;
    // The same set in another array, in another order: no read.
    await rerender({ scope, ids: [...['a']] });
    expect(mockRead).toHaveBeenCalledTimes(1);
    // A formation arrives: one more read. It learned nothing new here (the first answer again), so the object is kept.
    await rerender({ scope, ids: ['a', 'b'] });
    await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current).toBe(first));
    // The read still lacks "b" (an ungrouped star): that alone is no reason to read again.
    await rerender({ scope, ids: ['b', 'a'] });
    expect(mockRead).toHaveBeenCalledTimes(2);
  });

  it('keeps the last good read when a later one fails, and has none until the first good one', async () => {
    mockRead.mockResolvedValueOnce(failed).mockResolvedValueOnce(readOf('a')).mockResolvedValue(failed);
    const scope = scopeOf();
    const { result, rerender } = await hook({ scope, ids: ['x'] });
    await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(1));
    expect(result.current).toBeNull();
    await rerender({ scope, ids: ['a'] });
    await waitFor(() => expect(result.current).not.toBeNull());
    const good = result.current;
    await rerender({ scope, ids: ['a', 'b'] });
    await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(3));
    expect(result.current).toBe(good);
  });

  it('drops what another account read at once, in the same render', async () => {
    mockRead.mockResolvedValue(readOf('a'));
    const one = scopeOf();
    const { result, rerender } = await hook({ scope: one, ids: ['a'] });
    await waitFor(() => expect(result.current).not.toBeNull());
    mockRead.mockImplementation(() => new Promise(() => {}));
    await rerender({ scope: scopeOf(), ids: ['a'] });
    expect(result.current).toBeNull();
  });

  it('holds back the first groups an account ever has while a story is told, then hands them on; one that already has groups adopts at once', async () => {
    mockRead.mockResolvedValueOnce(readOf('a')).mockResolvedValue(readOf('a', 'b'));
    const scope = scopeOf();
    const { result, rerender } = await hook({ scope, ids: ['a'], storyOpen: true });
    await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(1));
    // The read is in hand, and the ladder has not moved.
    expect(result.current).toBeNull();
    await rerender({ scope, ids: ['a'], storyOpen: false });
    await waitFor(() => expect(result.current).not.toBeNull());
    // A new star formed under a story: the groups the account already has take it at once.
    await rerender({ scope, ids: ['a', 'b'], storyOpen: true });
    await waitFor(() => expect(result.current?.groups.starIn.has('b')).toBe(true));
  });

  it('reads again when the screen comes to the front only while the read lacks a star, once for each time', async () => {
    mockRead.mockResolvedValue(readOf('a'));
    const scope = scopeOf();
    const { result, rerender } = await hook({ scope, ids: ['a', 'ungrouped'], frontRuns: 1 });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(mockRead).toHaveBeenCalledTimes(1);
    await rerender({ scope, ids: ['a', 'ungrouped'], frontRuns: 2 });
    await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(2));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockRead).toHaveBeenCalledTimes(2);
    // A read that lacks nothing is not made again for a return.
    const whole = await hook({ scope, ids: ['a'], frontRuns: 1 });
    await waitFor(() => expect(whole.result.current).not.toBeNull());
    const before = mockRead.mock.calls.length;
    await whole.rerender({ scope, ids: ['a'], frontRuns: 2 });
    expect(mockRead.mock.calls.length).toBe(before);
  });

  it('sends one read when the screen comes to the front while the mount read is still on its way, and none more for an empty answer until the next return', async () => {
    let answer: (read: PlaceGroupsRead) => void = () => {};
    mockRead.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const scope = scopeOf();
    const { result, rerender } = await hook({ scope, ids: ['a'], frontRuns: 0 });
    await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(1));
    // The focus effect bumps the count right after the first render: nothing is aborted, nothing is sent again.
    await rerender({ scope, ids: ['a'], frontRuns: 1 });
    expect(mockRead).toHaveBeenCalledTimes(1);
    expect(mockRead.mock.calls[0]![1]!.aborted).toBe(false);
    await act(() => {
      answer(readOf());
    });
    expect(result.current).toBeNull();
    expect(mockRead).toHaveBeenCalledTimes(1);
  });
});
