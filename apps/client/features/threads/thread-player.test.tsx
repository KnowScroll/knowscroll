import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Keyboard } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { ReelDocument, ThreadEpisode } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { ThreadPlayer, type ThreadPlayerProps } from './thread-player';
import { one, part } from './thread-test-people';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
// What plays the Reel has its own test. Here it only stands for "it opened" and "it played to its end".
interface Playing {
  readonly active: boolean;
  readonly startNow?: boolean;
  readonly onOpened: (document: ReelDocument) => void;
  readonly onFinished?: () => void;
}
const mockPlaying = jest.fn<null, [Playing]>(() => null);
jest.mock('./reel-encounter', () => ({ ReelEncounter: (props: Playing) => mockPlaying(props) }));
const playing = () => mockPlaying.mock.calls.at(-1)![0];

const reel = part(2, { kind: 'reel' });
const document = { assetId: reel.assetId, revision: 1, durationMs: 20_000 } as unknown as ReelDocument;
const did = { onPlace: jest.fn(), onShareMoment: jest.fn(), onClose: jest.fn() };
const player = (episode: ThreadEpisode = reel, over: Partial<ThreadPlayerProps> = {}) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <ThreadPlayer
      scope={undefined as unknown as AccountScope}
      episode={episode}
      paused={false}
      positionRef={{ current: null }}
      {...did}
      {...over}
    />
  </DisplayProvider>
);

beforeEach(() => {
  mockPlaying.mockClear();
  mockPush.mockClear();
  Object.values(did).forEach((one) => one.mockClear());
});

describe('a Reel playing over a thread (D-509)', () => {
  it('plays at once, and says which part it is', async () => {
    await render(player());
    expect(playing()).toMatchObject({ active: true, startNow: true });
    expect(screen.getByText('Part 2 · Reel')).toBeTruthy();
    expect(screen.getByText('Twice a month')).toBeTruthy();
  });

  it('tells the thread once the part is open, and once it has played to its end', async () => {
    await render(player());
    expect(did.onPlace).not.toHaveBeenCalled();
    await act(() => playing().onOpened(document));
    expect(did.onPlace).toHaveBeenLastCalledWith(2, 'on');
    await act(() => playing().onFinished?.());
    expect(did.onPlace).toHaveBeenLastCalledWith(2, 'finished');
    expect(did.onPlace).toHaveBeenCalledTimes(2);
  });

  it('tells nothing where the thread is about one thing', async () => {
    await render(player(one({ kind: 'reel' })));
    await act(() => playing().onOpened(document));
    expect(playing().onFinished).toBeUndefined();
    expect(did.onPlace).not.toHaveBeenCalled();
  });

  it('pauses under a sheet, and folds without ending', async () => {
    const view = await render(player());
    await view.rerender(player(reel, { paused: true }));
    expect(playing().active).toBe(false);
    await view.rerender(player());
    await fireEvent.press(screen.getByRole('button', { name: 'Fold the player' }));
    expect(playing().active).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Open the player' }));
    expect(playing().active).toBe(true);
  });

  it('makes room for the keyboard', async () => {
    const listen = jest.spyOn(Keyboard, 'addListener');
    await render(player());
    const shown = listen.mock.calls.find(([event]) => event === 'keyboardDidShow')![1];
    await act(() => shown({} as never));
    expect(screen.getByRole('button', { name: 'Open the player' })).toBeTruthy();
    expect(playing().active).toBe(false);
  });

  it('shares a moment once there is one, opens the full screen, and goes away', async () => {
    await render(player());
    expect(screen.queryByTestId('share-a-moment')).toBeNull();
    await act(() => playing().onOpened(document));
    await fireEvent.press(screen.getByTestId('share-a-moment'));
    expect(did.onShareMoment).toHaveBeenCalledWith({ document, positionMs: 0 });
    await fireEvent.press(screen.getByRole('link', { name: 'Full screen' }));
    expect(mockPush).toHaveBeenCalledWith(`/reel/${reel.assetId}`);
    await fireEvent.press(screen.getByRole('button', { name: 'Put the player away' }));
    expect(did.onClose).toHaveBeenCalledTimes(1);
  });
});
