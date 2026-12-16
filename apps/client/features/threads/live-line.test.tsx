import { act, render, screen } from '@testing-library/react-native';
import type { ThreadPlace } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { LiveLine, useMovedOn } from './live-line';
import { asha, at, meera, places, ravi } from './thread-test-people';

/** A thread whose places change while it is open. */
function Thread({ now, told = true }: { readonly now: readonly ThreadPlace[]; readonly told?: boolean }) {
  return <LiveLine moved={useMovedOn(now, told)} top={116} />;
}
const thread = (now: readonly ThreadPlace[], told?: boolean) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: false }}>
    <Thread now={now} told={told} />
  </DisplayProvider>
);
const pass = async (time: number) => {
  for (let spent = 0; spent < time; spent += 50) await act(() => jest.advanceTimersByTime(50));
};
const onThree = [places[0]!, at(ravi, 3), places[2]!];

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('a friend who moves on while the thread is open (D-509)', () => {
  it('is said for three seconds, politely, and then it is gone', async () => {
    const view = await render(thread(places));
    // There before it says anything, or a screen reader would not hear it.
    expect(screen.getByTestId('live-line')).toHaveProp('role', 'status');
    expect(screen.queryByText(/moved on/)).toBeNull();
    await view.rerender(thread(onThree));
    expect(screen.getByText('Ravi Menon moved on to Part 3')).toBeTruthy();
    await pass(2900);
    expect(screen.getByText('Ravi Menon moved on to Part 3')).toBeTruthy();
    await pass(600);
    expect(screen.queryByText(/moved on/)).toBeNull();
  });

  it('gives way to the next one, which has its own three seconds', async () => {
    const view = await render(thread(places));
    await view.rerender(thread(onThree));
    await pass(2000);
    await view.rerender(thread([places[0]!, at(ravi, 3), at(meera, 2)]));
    expect(screen.getByText('Meera Iyer moved on to Part 2')).toBeTruthy();
    await pass(2000);
    expect(screen.getByText('Meera Iyer moved on to Part 2')).toBeTruthy();
  });

  it('is never said about what was there when the thread opened, or came while it was not in front', async () => {
    const view = await render(thread([], false));
    await view.rerender(thread(places, true));
    expect(screen.queryByText(/moved on/)).toBeNull();
    await view.rerender(thread(places, false));
    await view.rerender(thread(onThree, false));
    await view.rerender(thread(onThree, true));
    expect(screen.queryByText(/moved on/)).toBeNull();
  });

  it('is never about the person themself', async () => {
    const view = await render(thread(places));
    await view.rerender(thread([at(asha, 2), places[1]!, places[2]!]));
    expect(screen.queryByText(/moved on/)).toBeNull();
  });
});
