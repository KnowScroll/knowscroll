import { act, renderHook } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { ReaderHandle, ReaderPlace } from '@knowscroll/ui';
import { requestHarness } from '../requests/request-session.fixture';
import { openedSample as scroll } from './opened-scroll.fixture';
import { useOwnPlace } from './use-own-place';

const second = scroll.document.paragraphs[1]!.id;
let here: ReaderPlace;
const reader = { current: { capture: () => here } as ReaderHandle };

/** One visit to the Scroll's own address on this device. */
const visit = async (scope: AccountScope) =>
  (await renderHook(() => useOwnPlace(scope, scroll, reader))).result.current;

it('has no place to keep on the cover, so that a Save there does not skip the cover the next time', async () => {
  const { scope } = requestHarness();
  here = { kind: 'cover' };
  const first = await visit(scope);
  await act(() => {
    first.stopChanged(undefined);
    expect(first.capture()).toBeUndefined();
  });
  expect((await visit(scope)).resumed).toBeUndefined();
});

it('keeps the paragraph being read, also when the person looks at the cover once more', async () => {
  const { scope } = requestHarness();
  here = { kind: 'paragraph', stopId: second };
  const first = await visit(scope);
  await act(() => {
    expect(first.capture()).toEqual({ kind: 'scroll', blockId: second, offsetWithinBlock: 0 });
    here = { kind: 'cover' };
    expect(first.capture()).toBeUndefined();
  });
  expect((await visit(scope)).resumed).toBe(second);
});
