import { createRef, useState as mockUseState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Dimensions, Keyboard } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import type { AccountScope } from '@knowscroll/client-core';
import type { ReelDocument, ThreadEpisode } from '@knowscroll/contracts';
import { DisplayProvider, type ReelControls, type ReelPlaybackView } from '@knowscroll/ui';
import { ThreadPlayer, type ThreadPlayerProps } from './thread-player';
import { pictureSize } from './use-player-fold';
import { one, part } from './thread-test-people';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
// What plays the Reel has its own test. Here it only stands for "it opened", "it is at this second" and "it played to its end".
interface Playing {
  readonly active: boolean;
  readonly small: boolean;
  readonly startNow?: boolean;
  readonly own: { readonly draw: (playback: ReelPlaybackView) => React.ReactNode };
  readonly onOpened: (document: ReelDocument) => void;
  readonly onFailed: () => void;
  readonly onFinished?: () => void;
}
let mockAt: ReelPlaybackView | undefined;
let mockShow: (at: ReelPlaybackView) => void = () => undefined;
const mockPlaying = jest.fn<void, [Playing]>();
jest.mock('./reel-encounter', () => ({
  FINISHED_MARGIN_MS: 1000,
  ReelEncounter: (props: Playing) => {
    const [at, setAt] = mockUseState(mockAt);
    mockShow = setAt;
    mockPlaying(props);
    return at === undefined ? null : props.own.draw(at);
  },
}));
const playing = () => mockPlaying.mock.calls.at(-1)![0];
const shows = (at: ReelPlaybackView) => act(() => mockShow(at));

const reel = part(2, { kind: 'reel' });
const document = { assetId: reel.assetId, revision: 1, durationMs: 72_000 } as unknown as ReelDocument;
const did = {
  onOpened: jest.fn(),
  onPlace: jest.fn(),
  onShareMoment: jest.fn(),
  onClose: jest.fn(),
  onState: jest.fn(),
};
const toggleMuted = jest.fn();
const controls = { toggle: jest.fn(), seekBy: jest.fn() };
const controlsRef = createRef<ReelControls>();
const player = (episode: ThreadEpisode = reel, over: Partial<ThreadPlayerProps> = {}) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <ThreadPlayer
      scope={undefined as unknown as AccountScope}
      episode={episode}
      paused={false}
      positionRef={{ current: null }}
      controlsRef={controlsRef}
      {...did}
      {...over}
    />
  </DisplayProvider>
);
const second = (seconds: number, over: Partial<ReelPlaybackView> = {}): ReelPlaybackView => ({
  positionMs: seconds * 1000,
  durationMs: 72_000,
  playing: true,
  status: 'ready',
  muted: false,
  toggleMuted,
  ...over,
});
const state = () => (did.onState.mock.calls.at(-1) as [string] | undefined)?.[0];
const bar = () => within(screen.getByTestId('player-bar'));
const styleNow = (testID: string) =>
  (getAnimatedStyle as unknown as (piece: unknown) => Record<string, number>)(screen.getByTestId(testID));

beforeEach(() => {
  mockAt = undefined;
  controlsRef.current = controls;
  [mockPlaying, mockPush, toggleMuted, controls.toggle, controls.seekBy, ...Object.values(did)].forEach((each) =>
    each.mockClear(),
  );
});

describe('a Reel playing over a thread (D-509)', () => {
  it('plays at once, and says which part it is and how long', async () => {
    await render(player());
    expect(playing()).toMatchObject({ active: true, startNow: true, small: false });
    expect(screen.getByText('Part 2 · Reel')).toBeTruthy();
    expect(screen.getByText('Twice a month')).toBeTruthy();
    expect(state()).toBe('opening');
    await shows(second(18));
    expect(screen.getByText('Part 2 · Reel · 1:12')).toBeTruthy();
    expect(screen.getByTestId('player-line', { includeHiddenElements: true })).toHaveStyle({ width: '25%' });
    expect(state()).toBe('playing');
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

  it('folds to its bar and plays on', async () => {
    mockAt = second(18);
    await render(player());
    await fireEvent.press(screen.getByRole('button', { name: 'Fold the player' }));
    expect(playing()).toMatchObject({ active: true, small: true });
    expect(screen.queryByRole('button', { name: 'Back 10s' })).toBeNull();
    await fireEvent.press(bar().getByRole('button', { name: 'Pause' }));
    expect(controls.toggle).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Open the player' }));
    expect(playing()).toMatchObject({ active: true, small: false });
  });

  it('folds for the keyboard, and plays on', async () => {
    const listen = jest.spyOn(Keyboard, 'addListener');
    await render(player());
    const shown = listen.mock.calls.find(([event]) => event === 'keyboardDidShow')![1];
    await act(() => shown({} as never));
    expect(playing()).toMatchObject({ active: true, small: true });
  });

  describe('under a sheet', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());
    const passes = (ms: number) => act(() => jest.advanceTimersByTime(ms));
    /** The picture says that it stands still, as it does soon after it is paused. */
    const under = async (view: Awaited<ReturnType<typeof render>>) => {
      await view.rerender(player(reel, { paused: true }));
      await shows(second(18, { playing: false }));
    };

    it('pauses, and plays on once the sheet is away', async () => {
      mockAt = second(18);
      const view = await render(player());
      await under(view);
      expect(playing().active).toBe(false);
      await view.rerender(player());
      expect(controls.toggle).not.toHaveBeenCalled();
      await passes(500);
      expect(controls.toggle).toHaveBeenCalledTimes(1);
    });

    it('stays silent while one sheet makes way for another, and plays on after the last', async () => {
      mockAt = second(18);
      const view = await render(player());
      await under(view);
      await view.rerender(player());
      await passes(300);
      await under(view);
      await passes(5000);
      expect(controls.toggle).not.toHaveBeenCalled();
      await view.rerender(player());
      await passes(500);
      expect(controls.toggle).toHaveBeenCalledTimes(1);
    });

    it('never starts what stood still before it', async () => {
      mockAt = second(18, { playing: false });
      const view = await render(player());
      await under(view);
      await view.rerender(player());
      await passes(500);
      expect(controls.toggle).not.toHaveBeenCalled();
    });

    it('leaves alone what the person already plays again', async () => {
      mockAt = second(18);
      const positionRef = {
        current: { capture: () => ({ positionMs: 18_000, playing: true, muted: false }), pause: jest.fn() },
      };
      const view = await render(player(reel, { positionRef }));
      await view.rerender(player(reel, { positionRef, paused: true }));
      await view.rerender(player(reel, { positionRef }));
      await passes(500);
      expect(controls.toggle).not.toHaveBeenCalled();
    });

    it('starts a Reel that was still opening when the sheet came', async () => {
      const view = await render(player());
      await view.rerender(player(reel, { paused: true }));
      await view.rerender(player());
      await passes(500);
      expect(controls.toggle).toHaveBeenCalledTimes(1);
    });
  });

  it('goes back ten seconds, has its sound, the full screen and a moment under its picture', async () => {
    mockAt = second(18);
    await render(player());
    await fireEvent.press(screen.getByRole('button', { name: 'Back 10s' }));
    expect(controls.seekBy).toHaveBeenCalledWith(-10);
    await fireEvent.press(screen.getByRole('button', { name: 'Sound off' }));
    expect(toggleMuted).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('link', { name: 'Full screen' }));
    expect(mockPush).toHaveBeenCalledWith(`/reel/${reel.assetId}`);
    expect(screen.queryByTestId('share-a-moment')).toBeNull();
    await act(() => playing().onOpened(document));
    await fireEvent.press(screen.getByTestId('share-a-moment'));
    expect(did.onOpened).toHaveBeenCalledWith(document);
    expect(did.onShareMoment).toHaveBeenCalledTimes(1);
  });

  it('has its picture in the middle by the layout alone, so a window that changes never puts it outside', async () => {
    await render(player());
    const { width } = pictureSize(Dimensions.get('window').height);
    expect(screen.getByTestId('player-picture')).toHaveStyle({ left: '50%', marginLeft: -width / 2, width });
    // Nothing cuts it off either: a browser stops a Reel that is out of view for a single frame.
    expect(screen.getByTestId('thread-player')).not.toHaveStyle({ overflow: 'hidden' });
  });

  describe('its height', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());
    const drawn = () => act(() => jest.advanceTimersByTime(50));
    const high = async (testID: string, height: number) => {
      await fireEvent(screen.getByTestId(testID), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 360, height } },
      });
      await drawn();
    };

    it('is what its words need, so big letters are not cut or over the picture', async () => {
      const { height } = pictureSize(Dimensions.get('window').height);
      await render(player(part(2, { kind: 'reel', state: 'corrected' })));
      await drawn();
      expect(styleNow('thread-player')).toMatchObject({ height: 58 + height + 14 });
      await high('player-bar', 96);
      await high('player-foot', 40);
      expect(styleNow('thread-player')).toMatchObject({ height: 96 + height + 14 + 40 + 6 });
      expect(styleNow('player-picture')).toMatchObject({ top: 96 });
      await act(() => playing().onFailed());
      await high('player-foot', 80);
      expect(styleNow('thread-player')).toMatchObject({ height: 96 + 80 + 22 });
    });

    it('is its bar alone once it is folded, with the picture in the middle of that', async () => {
      await render(player());
      await fireEvent.press(screen.getByRole('button', { name: 'Fold the player' }));
      await drawn();
      expect(styleNow('player-picture')).toMatchObject({ top: 11, height: 34 });
      expect(styleNow('thread-player')).toMatchObject({ height: 58 });
      await high('player-bar', 96);
      expect(styleNow('player-picture')).toMatchObject({ top: 30, height: 34 });
      expect(styleNow('thread-player')).toMatchObject({ height: 96 });
    });
  });

  it('tells its screen when it waits, has ended or could not be opened', async () => {
    mockAt = second(18, { playing: false });
    await render(player());
    expect(state()).toBe('paused');
    // Some players still say they play on the very last frame: at its end the Reel has ended.
    await shows(second(72));
    expect(state()).toBe('ended');
    await shows(second(71.5));
    expect(state()).toBe('playing');
    await shows(second(72, { playing: false }));
    expect(state()).toBe('ended');
    expect(bar().getByRole('button', { name: 'Play' })).toBeTruthy();
    await act(() => playing().onFailed());
    expect(state()).toBe('failed');
    // Said at once by a screen reader: the focus is on the player, whose name does not change.
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This Reel isn’t available. Check your connection, then try again.',
    );
    expect(screen.queryByRole('button', { name: 'Fold the player' })).toBeNull();
  });

  it('says that it was interrupted, and tries again', async () => {
    mockAt = second(18, { playing: false, status: 'error' });
    await render(player());
    await fireEvent.press(screen.getByRole('button', { name: 'Fold the player' }));
    expect(screen.getByText('Playback interrupted')).toBeTruthy();
    await fireEvent.press(bar().getByRole('button', { name: 'Retry' }));
    expect(controls.toggle).toHaveBeenCalledTimes(1);
  });

  it('says that the part was updated', async () => {
    await render(player(part(2, { kind: 'reel', state: 'corrected' })));
    expect(screen.getByText('Updated. You will see the current version.')).toBeTruthy();
  });

  it('stops at once and goes away with its close button, and with a flick up', async () => {
    await render(player());
    await fireEvent.press(screen.getByRole('button', { name: 'Put the player away' }));
    expect(playing().active).toBe(false);
    await waitFor(() => expect(did.onClose).toHaveBeenCalledTimes(1));
  });

  it('goes away with a flick up on its bar, which is no press of it', async () => {
    await render(player());
    const touch = (y: number) => ({ nativeEvent: { touches: [{ pageX: 100, pageY: y }] } });
    const it = screen.getByTestId('player-bar');
    await fireEvent(it, 'touchStart', touch(140));
    await fireEvent(it, 'touchMove', touch(90));
    // A phone tells of the press before the finger is lifted.
    await fireEvent.press(screen.getByRole('button', { name: 'Fold the player' }));
    expect(playing().small).toBe(false);
    await fireEvent(it, 'touchEnd', { nativeEvent: { touches: [] } });
    await waitFor(() => expect(did.onClose).toHaveBeenCalledTimes(1));
  });
});
