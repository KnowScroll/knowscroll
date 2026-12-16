import type { ReactNode } from 'react';
import { act, render, renderHook, screen } from '@testing-library/react-native';
import { DisplayProvider } from '@knowscroll/ui';
import type { FollowEnd } from '../conversations/use-follow-end';
import { FoundInChat, opensAtFound, useFoundHere, useStandsBack, type FoundMessage } from './found-message';
import { useFoundInList } from './use-found-in-list';
import type { OpenFound } from './use-open-found';

const found: FoundMessage = { chatId: 'chat', messageId: 'm12', sequence: 12, around: 'kch1_around', words: 'tide' };
const inChat = ({ children }: { children: ReactNode }) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <FoundInChat chatId="chat">{children}</FoundInChat>
  </DisplayProvider>
);
const focus = jest.fn();
const jumper = { rowOf: () => ({ focus }) as never, light: jest.fn(), lit: undefined };

interface Given {
  readonly opening: Partial<OpenFound>;
  readonly away: boolean;
}
const setup = (given: Given) =>
  renderHook(
    ({ opening, away }: Given) => {
      const end = { away, centre: (_row, _under, placed) => placed(), toLatest: jest.fn() } as Partial<FollowEnd>;
      const list = useFoundInList({
        opening: { found: undefined, fresh: false, waits: false, failed: false, again: jest.fn(), ...opening },
        end: end as FollowEnd,
        jumper,
        under: 0,
      });
      return { ...list, here: useFoundHere(), back: useStandsBack() };
    },
    { wrapper: inChat, initialProps: given },
  );

describe('a found message among the messages of its chat', () => {
  beforeEach(() => focus.mockClear());

  it('counts what is new as read only once the newest message is in view', async () => {
    opensAtFound(found);
    const { result, rerender } = await setup({ opening: { found }, away: true });
    expect(result.current.back).toBe(true);
    await rerender({ opening: { found }, away: false });
    expect(result.current.back).toBe(false);
  });

  it('counts nothing as read when a press beside the chat did not bring its message, and the chat stands far back', async () => {
    const { result, rerender } = await setup({ opening: {}, away: true });
    await act(() => result.current.here?.show(found));
    await rerender({ opening: { failed: true }, away: true });
    expect(result.current.back).toBe(true);
    await rerender({ opening: { failed: true }, away: false });
    expect(result.current.back).toBe(false);
  });

  it('offers the way back to the newest message then too', async () => {
    const { result } = await setup({ opening: { failed: true }, away: true });
    await render(<>{result.current.foot}</>, { wrapper: inChat });
    expect(screen.getByRole('button', { name: 'Back to latest' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Couldn’t open that message. Try again' })).toBeOnTheScreen();
  });

  it('says that the chat stands at the message, when it was open already', async () => {
    const { result } = await setup({ opening: { found }, away: true });
    await render(<>{result.current.foot}</>, { wrapper: inChat });
    expect(screen.getByText('The chat is at that message now.')).toBeOnTheScreen();
  });
});
