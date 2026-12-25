import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { FoundInChat, opensAtFound, useFoundHere, useStandsBack, type FoundMessage } from './found-message';
import { useOpenFound } from './use-open-found';

const found: FoundMessage = { chatId: 'chat', messageId: 'm12', sequence: 12, around: 'kch1_around', words: 'tide' };
const inChat = ({ children }: { children: ReactNode }) => <FoundInChat chatId="chat">{children}</FoundInChat>;

describe('a message that a search found, and the page of its chat', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is there when the page opens for it, and not for the page after that', async () => {
    opensAtFound(found);
    const first = await renderHook(() => useFoundHere(), { wrapper: inChat });
    expect(first.result.current?.found).toEqual(found);
    const second = await renderHook(() => useFoundHere(), { wrapper: inChat });
    expect(second.result.current?.found).toBeUndefined();
  });

  it('is handed over once for two presses in a row: the second opens nothing', async () => {
    expect(opensAtFound(found)).toBe(true);
    expect(opensAtFound({ ...found })).toBe(false);
    expect(opensAtFound({ ...found, messageId: 'm13' })).toBe(true);
    await renderHook(() => useFoundHere(), { wrapper: inChat });
    // That page has opened, so the same message can be opened again.
    expect(opensAtFound(found)).toBe(true);
    await renderHook(() => useFoundHere(), { wrapper: inChat });
  });

  it('waits for a page that is slow to open, stays out of another chat, and out of a page that opens much later', async () => {
    const start = Date.now();
    opensAtFound(found);
    const clock = jest.spyOn(Date, 'now').mockReturnValue(start + 5000);
    const slow = await renderHook(() => useFoundHere(), { wrapper: inChat });
    expect(slow.result.current?.found).toEqual(found);
    clock.mockRestore();
    opensAtFound({ ...found, chatId: 'another' });
    const other = await renderHook(() => useFoundHere(), { wrapper: inChat });
    expect(other.result.current?.found).toBeUndefined();
    const now = Date.now();
    opensAtFound(found);
    jest.spyOn(Date, 'now').mockReturnValue(now + 20_000);
    const late = await renderHook(() => useFoundHere(), { wrapper: inChat });
    expect(late.result.current?.found).toBeUndefined();
  });

  it('keeps what is new from counting as read, until the person has been at the newest message', async () => {
    const { result } = await renderHook(() => ({ here: useFoundHere(), back: useStandsBack() }), { wrapper: inChat });
    expect(result.current.back).toBe(false);
    await act(() => result.current.here?.show(found));
    expect(result.current.back).toBe(true);
    await act(() => result.current.here?.sawLatest());
    expect(result.current.back).toBe(false);
    expect(result.current.here?.found).toEqual(found);
    await act(() => result.current.here?.show(found));
    expect(result.current.back).toBe(true);
    await act(() => result.current.here?.backToLatest());
    expect(result.current).toMatchObject({ back: false, here: { found: undefined } });
  });
});

describe('the way to that message in its chat', () => {
  const setup = (openAt: (sequence: number, around: string) => Promise<boolean>) =>
    renderHook(
      ({ ready }: { ready: boolean }) => ({
        open: useOpenFound({ ready, openAt }),
        here: useFoundHere(),
        back: useStandsBack(),
      }),
      { wrapper: inChat, initialProps: { ready: false } },
    );

  it('waits for the chat and then for what is around the message', async () => {
    opensAtFound(found);
    let answer = (_there: boolean): void => undefined;
    const openAt = jest.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
    const { result, rerender } = await setup(openAt);
    expect(result.current.open).toMatchObject({ waits: true, found: undefined });
    expect(openAt).not.toHaveBeenCalled();
    await rerender({ ready: true });
    expect(openAt).toHaveBeenCalledWith(12, 'kch1_around');
    await act(() => answer(true));
    expect(result.current.open).toMatchObject({ waits: false, found, failed: false });
    expect(result.current.back).toBe(true);
  });

  it('shows the chat at its end when the message did not come, and can be asked again', async () => {
    opensAtFound(found);
    const openAt = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { result, rerender } = await setup(openAt);
    await rerender({ ready: true });
    expect(result.current.open).toMatchObject({ waits: false, found: undefined, failed: true });
    // Whether the newest message is in view is for the list to say: until then nothing new counts as read.
    expect(result.current.back).toBe(true);
    await act(() => result.current.open.again());
    expect(result.current.open).toMatchObject({ found, failed: false });
    expect(result.current.back).toBe(true);
  });

  it('never hides a chat that is open already', async () => {
    const openAt = jest.fn(() => new Promise<boolean>(() => undefined));
    const { result, rerender } = await setup(openAt);
    await rerender({ ready: true });
    await act(() => result.current.here?.show(found));
    expect(openAt).toHaveBeenCalledTimes(1);
    expect(result.current.open.waits).toBe(false);
  });
});
