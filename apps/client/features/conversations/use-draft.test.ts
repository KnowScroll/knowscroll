import type { useEffect } from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { talkServer } from '@knowscroll/client-core/talk-fixture';
import { useDraft } from './use-draft';

let mockFocused = true;
jest.mock('expo-router', () => {
  const { useEffect: useEffectOf } = jest.requireActual<{ useEffect: typeof useEffect }>('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) =>
      useEffectOf(() => (mockFocused ? effect() : undefined), [effect, mockFocused]),
  };
});
beforeEach(() => {
  mockFocused = true;
});

describe('what is written and not sent yet', () => {
  it('is there again after leaving, and gone once it is sent', async () => {
    const { scope } = talkServer();
    const first = await renderHook(() => useDraft(scope, 'draft.one'));
    await act(() => first.result.current[1]('half a thou'));
    await first.unmount();
    const second = await renderHook(() => useDraft(scope, 'draft.one'));
    expect(second.result.current[0]).toBe('half a thou');
    await act(() => second.result.current[1](''));
    expect(scope.storage.get('draft.one')).toBeUndefined();
    await second.unmount();
    scope.end();
  });

  it('is read again when the page is in front again: the chat can be open a second time over it', async () => {
    const { scope } = talkServer();
    const under = await renderHook(() => useDraft(scope, 'draft.one'));
    mockFocused = false;
    await under.rerender({});
    const over = await renderHook(() => useDraft(scope, 'draft.one'));
    await act(() => over.result.current[1]('written on the other page'));
    expect(under.result.current[0]).toBe('');
    mockFocused = true;
    await under.rerender({});
    expect(under.result.current[0]).toBe('written on the other page');
    await over.unmount();
    await under.unmount();
    scope.end();
  });
});
