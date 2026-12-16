import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { NextPartButton, PlayingPartButton } from './next-part-button';
import { one, part } from './thread-test-people';

const hidden = { includeHiddenElements: true };
const words = () => screen.queryByTestId('next-part-words', hidden);
const pass = async (time: number) => {
  for (let done = 0; done < time; done += 50)
    await act(() => {
      jest.advanceTimersByTime(50);
    });
};
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

/** What this device remembers. */
const device = () => {
  const kept = new Map<string, string>();
  return {
    get: (key: string) => kept.get(key),
    set: (key: string, value: string) => void kept.set(key, value),
    remove: (key: string) => void kept.delete(key),
  };
};
const onOpen = jest.fn();
const button = (episode = part(2), storage = device()) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: false }}>
    <NextPartButton episode={episode} storage={storage} onOpen={onOpen} />
  </DisplayProvider>
);

describe('the round button of a thread (D-509)', () => {
  it('reads a Scroll and watches a Reel, by name', async () => {
    const view = await render(button());
    await fireEvent.press(screen.getByRole('button', { name: 'Read Part 2' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await view.rerender(button(part(2, { kind: 'reel' })));
    expect(screen.getByRole('button', { name: 'Watch Part 2' })).toBeTruthy();
    await view.rerender(button(one()));
    expect(screen.getByRole('button', { name: 'Read it' })).toBeTruthy();
  });

  it('shows its words for four seconds, the first time on this device and never again', async () => {
    const storage = device();
    const first = await render(button(part(2), storage));
    await pass(1000);
    expect(words()).not.toBeNull();
    await pass(2800);
    expect(words()).not.toBeNull();
    await pass(1200);
    expect(words()).toBeNull();
    await first.unmount();
    await render(button(part(2), storage));
    await pass(1000);
    expect(words()).toBeNull();
  });

  it('does not say its words twice to a screen reader', async () => {
    await render(button());
    await pass(1000);
    expect(screen.queryByTestId('next-part-words')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});

it('plays and pauses the Reel that is in the player, by name', async () => {
  const onToggle = jest.fn();
  const playing = (is: boolean, episode = part(2, { kind: 'reel' })) => (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: false }}>
      <PlayingPartButton episode={episode} playing={is} onToggle={onToggle} />
    </DisplayProvider>
  );
  const view = await render(playing(true));
  await fireEvent.press(screen.getByRole('button', { name: 'Pause Part 2' }));
  expect(onToggle).toHaveBeenCalledTimes(1);
  await view.rerender(playing(false));
  expect(screen.getByRole('button', { name: 'Play Part 2' })).toBeTruthy();
  await view.rerender(playing(false, one({ kind: 'reel' })));
  expect(screen.getByRole('button', { name: 'Play it' })).toBeTruthy();
});
