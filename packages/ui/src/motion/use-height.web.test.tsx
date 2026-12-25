import { View } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { useHeight } from './use-height.web';

type Watcher = (entries: readonly { readonly contentRect: { readonly height: number } }[]) => void;

/** The browser's own observer, which jsdom does not have: a test says what it saw. */
const watchers: { readonly tell: Watcher; readonly seen: unknown[]; stopped: boolean }[] = [];
class FakeObserver {
  private readonly mine;
  constructor(tell: Watcher) {
    this.mine = { tell, seen: [] as unknown[], stopped: false };
    watchers.push(this.mine);
  }
  observe(node: unknown) {
    this.mine.seen.push(node);
  }
  unobserve() {
    return undefined;
  }
  disconnect() {
    this.mine.stopped = true;
  }
}

function Box({ onHeight }: { readonly onHeight: (height: number) => void }) {
  return <View {...useHeight(onHeight)} />;
}

it('hears a new height from the browser itself, at once, and with the newest listener', async () => {
  Object.defineProperty(globalThis, 'ResizeObserver', { value: FakeObserver, configurable: true });
  const [first, second] = [jest.fn(), jest.fn()];
  const view = await render(<Box onHeight={first} />);
  // React Native Web makes one of its own, for views with `onLayout`; it watches nothing here.
  const watching = () => watchers.filter(({ seen }) => seen.length > 0);
  expect(watching()).toHaveLength(1);
  const [ours] = watching();
  await act(() => ours!.tell([{ contentRect: { height: 120.5 } }]));
  expect(first).toHaveBeenCalledWith(120.5);
  await view.rerender(<Box onHeight={second} />);
  expect(watching()).toEqual([ours]);
  await act(() => ours!.tell([{ contentRect: { height: 168 } }]));
  expect(second).toHaveBeenCalledWith(168);
  expect(first).toHaveBeenCalledTimes(1);
  await view.unmount();
  expect(ours!.stopped).toBe(true);
});
