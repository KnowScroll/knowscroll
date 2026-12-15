import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, Text, View } from 'react-native';
import type { DirectConversationSummary } from '@knowscroll/contracts';
import { DisplayProvider, TalkThemeProvider } from '@knowscroll/ui';
import { ChatHeader } from './chat-header';
import { ChatOpening } from './chat-opening';
import { PersonRow } from './person-row';

const mockPush = jest.fn<void, [string]>();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const ravi = { kind: 'person' as const, personId: id(11), handle: 'ci.ravi', displayName: 'Ravi' };
const item: DirectConversationSummary = {
  conversation: { conversationId: id(1), membershipId: id(2), membershipRevision: 1 },
  peer: ravi,
  latestMessageSequence: 0,
  own: { readThroughSequence: 0, muted: false },
};

/** Where a browser would say that everything is: Jest lays nothing out. */
type Placed = { getBoundingClientRect?: () => { left: number; top: number; width: number } };
const placed = (View as unknown as { prototype: Placed }).prototype;
let place = { left: 20, top: 300, width: 46 };

beforeEach(() => mockPush.mockClear());

const show = (node: React.ReactNode, { width = 390, reducedMotion = false } = {}) =>
  render(
    <DisplayProvider value={{ width, textScale: 1, reducedMotion }}>
      <TalkThemeProvider>{node}</TalkThemeProvider>
    </DisplayProvider>,
  );
const page = (chatId: string) => (
  <ChatOpening chatId={chatId}>
    <ChatHeader name="Ravi" face={(size) => <Text>{`R ${String(size)}`}</Text>} />
  </ChatOpening>
);
const hidden = { includeHiddenElements: true };
const face = () => screen.getByTestId('chat-face', hidden);
const flying = () => screen.queryByTestId('flying-face', hidden);
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

/** Presses Ravi's row in the list, and then shows the page that it opens. */
async function open(chatId = id(1), options?: { width?: number; reducedMotion?: boolean }) {
  const list = await show(<PersonRow item={item} current={false} />, options);
  await fireEvent.press(screen.getByRole('link', { name: /^Ravi/ }));
  await list.unmount();
  place = { left: 168, top: 12, width: 54 };
  await show(page(chatId), options);
  await fireEvent(face(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 54, height: 54 } } });
}

describe('opening a chat from Talk’s list in a phone’s browser (D-506)', () => {
  let web: jest.ReplaceProperty<typeof Platform.OS>;
  beforeEach(() => {
    jest.useFakeTimers();
    web = jest.replaceProperty(Platform, 'OS', 'web');
    place = { left: 20, top: 300, width: 46 };
    placed.getBoundingClientRect = () => place;
  });
  afterEach(() => {
    web.restore();
    delete placed.getBoundingClientRect;
    jest.useRealTimers();
  });

  it('flies the face from its row to the header, where the real one waits until it lands', async () => {
    await open();
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(flying()).toHaveTextContent('R 54');
    expect(face()).toHaveStyle({ opacity: 0 });
    await wait(1000);
    expect(flying()).toBeNull();
    expect(face()).not.toHaveStyle({ opacity: 0 });
  });

  it('flies nothing in a chat that was opened in another way', async () => {
    await open(id(9));
    expect(flying()).toBeNull();
    expect(face()).not.toHaveStyle({ opacity: 0 });
  });

  it('flies nothing long after the press', async () => {
    const list = await show(<PersonRow item={item} current={false} />);
    await fireEvent.press(screen.getByRole('link', { name: /^Ravi/ }));
    await list.unmount();
    await wait(5000);
    await show(page(id(1)));
    expect(face()).not.toHaveStyle({ opacity: 0 });
  });

  it('shows the header’s own face when it takes too long to find its place', async () => {
    const list = await show(<PersonRow item={item} current={false} />);
    await fireEvent.press(screen.getByRole('link', { name: /^Ravi/ }));
    await list.unmount();
    await show(page(id(1)));
    expect(face()).toHaveStyle({ opacity: 0 });
    await wait(700);
    expect(face()).not.toHaveStyle({ opacity: 0 });
    await fireEvent(face(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 54, height: 54 } } });
    expect(flying()).toBeNull();
  });

  it.each([
    ['for somebody who wants less motion', { reducedMotion: true }],
    ['on a desktop, where the list stays beside the chat', { width: 1440 }],
  ])('flies nothing %s', async (_why, options) => {
    await open(id(1), options);
    expect(flying()).toBeNull();
    expect(face()).not.toHaveStyle({ opacity: 0 });
  });
});

it('leaves opening a chat to the system in the app', async () => {
  await open();
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(flying()).toBeNull();
  expect(face()).not.toHaveStyle({ opacity: 0 });
});
