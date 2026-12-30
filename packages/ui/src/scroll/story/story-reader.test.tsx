import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createRef } from 'react';
import { AppState, Text } from 'react-native';
import type { createLate as createLateType } from './late';
import { sharesOf } from './shares';
import { StoryCover } from './story-cover';
import { readerWith, sampleScroll as scroll, scrolledTo, showReader } from '../../test-support/story-reader';
import type { ReaderHandle } from '../reader/reader-commands';

// Jest has no `import()`, so the drawings of a phone are handed over directly.
jest.mock('./stage/load-stage', () => {
  const { createLate } = jest.requireActual<{ createLate: typeof createLateType }>('./late');
  const svgStage = jest.requireActual<object>('./stage/svg-stage');
  const late = (value: object) =>
    createLate(() => Promise.resolve(value), { isOn: () => true, whenBack: () => undefined });
  return { lateStage: late(svgStage), lateMoreThings: late({}) };
});

const firstId = scroll.paragraphs[0]!.id;
const lastId = scroll.paragraphs.at(-1)!.id;

it('draws every paragraph in the words of the Scroll, each once, with what its picture shows', async () => {
  await showReader();
  for (const { id } of scroll.paragraphs) expect(screen.getByTestId(`story-paragraph-${id}`)).toBeOnTheScreen();
  await waitFor(() => expect(screen.getAllByText(/^Picture: /)).toHaveLength(scroll.paragraphs.length));
});

it('draws the picture as SVG, hidden from the screen reader', async () => {
  await showReader();
  const picture = () => screen.getByTestId('story-picture', { includeHiddenElements: true });
  await waitFor(() => expect(picture().children).toHaveLength(1));
  expect(screen.queryByTestId('story-picture')).toBeNull();
});

it('tells which paragraph is read while the page is scrolled, and hides the controls on the way on', async () => {
  const onStopChange = jest.fn();
  await showReader({ onStopChange });
  const takesTouch = () =>
    screen.getByTestId('story-actions', { includeHiddenElements: true }).props.pointerEvents as string;
  expect(onStopChange).toHaveBeenLastCalledWith(undefined);
  await fireEvent.scroll(screen.getByTestId('story-page'), scrolledTo(500));
  await waitFor(() => expect(onStopChange).toHaveBeenLastCalledWith(firstId));
  expect(takesTouch()).toBe('none');
  await fireEvent.scroll(screen.getByTestId('story-page'), scrolledTo(470));
  expect(takesTouch()).toBe('box-none');
});

it('tells the reading record which paragraph was on the screen, one at a time and none on the cover', async () => {
  const seen: string[] = [];
  const observer = {
    onBlockVisibility: ({ blockId, visibleFraction }: { blockId: string; visibleFraction: number }) =>
      void seen.push(`${blockId} ${visibleFraction === 1 ? 'on' : 'off'}`),
    onActivity: jest.fn(),
  };
  await showReader({ observer });
  expect(seen).toEqual([]);
  await fireEvent.scroll(screen.getByTestId('story-page'), scrolledTo(500));
  await waitFor(() => expect(seen).toEqual([`${firstId} on`]));
  await fireEvent.scroll(screen.getByTestId('story-page'), scrolledTo(99_999));
  await waitFor(() => expect(seen).toEqual([`${firstId} on`, `${firstId} off`, `${lastId} on`]));
  await fireEvent.scroll(screen.getByTestId('story-page'), scrolledTo(0));
  await waitFor(() => expect(seen.at(-1)).toBe(`${lastId} off`));
});

it('stops the reading record while the app is in the background', async () => {
  // React Native's own stand-in is watched, and stays for the other tests.
  const listen = jest.spyOn(AppState, 'addEventListener');
  const active: boolean[] = [];
  await showReader({
    observer: { onBlockVisibility: jest.fn(), onActivity: (event) => void active.push(event.active) },
  });
  const appIs = async (state: 'active' | 'background') => {
    await act(() => listen.mock.calls.filter(([event]) => event === 'change').forEach(([, tell]) => tell(state)));
  };
  await appIs('active');
  await appIs('background');
  await appIs('active');
  expect(active.slice(-3)).toEqual([true, false, true]);
});

it('comes back to its place while the page settles, and leaves the reader alone once they have dragged it themselves', async () => {
  const onStopChange = jest.fn();
  await showReader({ onStopChange, initialStopId: lastId });
  const page = screen.getByTestId('story-page');
  const settles = () => fireEvent(page, 'contentSizeChange', 360, 99_999);
  // The page is somewhere else because its content got another height.
  await fireEvent.scroll(page, scrolledTo(500));
  await settles();
  expect(onStopChange).toHaveBeenLastCalledWith(lastId);
  await fireEvent(page, 'scrollBeginDrag');
  await fireEvent.scroll(page, scrolledTo(500));
  await settles();
  expect(onStopChange).toHaveBeenLastCalledWith(firstId);
});

it('opens at the paragraph it is told to, and an unknown one opens it at its cover', async () => {
  const onStopChange = jest.fn();
  await showReader({ onStopChange, initialStopId: lastId });
  expect(onStopChange).toHaveBeenLastCalledWith(lastId);
  await act(() => screen.unmount());
  await showReader({ onStopChange, initialStopId: 'nobody' });
  expect(onStopChange).toHaveBeenLastCalledWith(undefined);
});

it('says that the reader is on the cover, which is no paragraph, and otherwise which one is being read', async () => {
  const handleRef = createRef<ReaderHandle>();
  const page = () => screen.getByTestId('story-page');
  await showReader({ handleRef });
  expect(handleRef.current!.capture()).toEqual({ kind: 'cover' });
  await fireEvent.scroll(page(), scrolledTo(500));
  await waitFor(() => expect(handleRef.current!.capture()).toEqual({ kind: 'paragraph', stopId: firstId }));
  await fireEvent.scroll(page(), scrolledTo(99_999));
  await waitFor(() => expect(handleRef.current!.capture()).toEqual({ kind: 'paragraph', stopId: lastId }));
  await fireEvent.scroll(page(), scrolledTo(0));
  await waitFor(() => expect(handleRef.current!.capture()).toEqual({ kind: 'cover' }));
});

it('moves the slider between two shares at once for a reader who wants stills', async () => {
  const [index] = sharesOf(scroll).keys();
  await showReader({ initialStopId: scroll.paragraphs[index!]!.id });
  const picture = () => JSON.stringify(screen.toJSON());
  const slider = () => screen.getAllByTestId('story-share', { includeHiddenElements: true })[0]!;
  const second = picture();
  await fireEvent(slider(), 'responderRelease', { nativeEvent: { locationX: 0 } });
  await waitFor(() => expect(picture()).not.toBe(second));
  await fireEvent(slider(), 'responderRelease', { nativeEvent: { locationX: 360 } });
  await waitFor(() => expect(picture()).toBe(second));
});

it('says when the picture is pale at the top, where a phone shows its clock over it', async () => {
  const onPaleTop = jest.fn();
  await showReader({ onPaleTop });
  // The money is left on the road at dusk, and the mills stand under a day sky.
  expect(onPaleTop).toHaveBeenLastCalledWith(false);
  const byDay = scroll.staging.stages.find((stage) => stage.kind === 'scene' && stage.light === 'day');
  const [first] = byDay!.beats;
  await act(() => screen.unmount());
  await showReader({ onPaleTop, initialStopId: first!.p });
  await waitFor(() => expect(onPaleTop).toHaveBeenLastCalledWith(true));
  await act(() => screen.unmount());
  await showReader({ onPaleTop, initialStopId: lastId });
  await waitFor(() => expect(onPaleTop).toHaveBeenLastCalledWith(false));
});

it('stays there to be asked for the place while the screen draws again with new functions', async () => {
  const handleRef = jest.fn();
  await showReader({ handleRef, onTextVersion: () => undefined });
  handleRef.mockClear();
  await screen.rerender(readerWith({ handleRef, onTextVersion: () => undefined }));
  expect(handleRef).not.toHaveBeenCalled();
});

it('starts with the pictures in words where the person had asked for it, and tells of every change', async () => {
  const onTextVersion = jest.fn();
  const handleRef = createRef<ReaderHandle>();
  await showReader({ startsWithTextVersion: true, onTextVersion, handleRef });
  await waitFor(() => expect(screen.getAllByTestId('story-picture-words')).toHaveLength(scroll.paragraphs.length));
  await act(() => void handleRef.current!.toggleTextVersion());
  expect(screen.queryByTestId('story-picture-words')).toBeNull();
  await act(() => void handleRef.current!.toggleTextVersion());
  expect(onTextVersion.mock.calls).toEqual([[false], [true]]);
});

it('offers what comes next, or what the screen puts at the end instead', async () => {
  const onPress = jest.fn();
  await showReader({ next: { label: 'Next', title: 'Oil', onPress } });
  await fireEvent.press(screen.getByRole('button', { name: 'Next. Oil' }));
  expect(onPress).toHaveBeenCalledTimes(1);
  await act(() => screen.unmount());
  await showReader({ endSlot: <Text>I’ve finished this part</Text> });
  expect(screen.getByText('I’ve finished this part')).toBeOnTheScreen();
});

it('has a cover for the feed that opens with a tap anywhere and has its own way on and back', async () => {
  const [open, next, previous] = [jest.fn(), jest.fn(), jest.fn()];
  await render(
    <StoryCover
      title={scroll.title}
      dek={scroll.dek}
      foot="3 min"
      picture={scroll.staging}
      paused
      safeTop={24}
      open={{ word: 'Read', label: `Read ${scroll.title}`, onPress: open }}
      next={{ label: 'Next cover', onPress: next }}
      previous={{ label: 'Cover before', onPress: previous }}
    />,
  );
  expect(screen.getByRole('header', { name: /The money left by coach/ })).toBeOnTheScreen();
  await fireEvent(screen.getByTestId('story-dek'), 'responderRelease');
  await fireEvent.press(screen.getByTestId('story-cover-read'));
  await fireEvent.press(screen.getByTestId('story-cover-next'));
  await fireEvent.press(screen.getByTestId('story-cover-previous'));
  expect([open, next, previous].map((each) => each.mock.calls.length)).toEqual([2, 1, 1]);
});
