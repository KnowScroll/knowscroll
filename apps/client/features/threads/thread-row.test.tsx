import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, Text, View } from 'react-native';
import type { ThreadSummary } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { ChatHeader } from '../conversations/chat-header';
import { ChatOpening } from '../conversations/chat-opening';
import { ThreadRow } from './thread-row';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const asha = { kind: 'person' as const, personId: id(10), handle: 'ci.asha', displayName: 'Asha' };
const summary = (patch: Partial<ThreadSummary> = {}): ThreadSummary => ({
  thread: { threadId: id(1), membershipId: id(2), membershipRevision: 1 },
  root: {
    status: 'available',
    target: { assetId: id(30), assetRevision: 1 },
    metadata: { kind: 'scroll', title: 'Tides', summary: '', language: 'en' },
  },
  state: 'joined',
  ownPersonId: id(11),
  people: [asha],
  latestMessageSequence: 0,
  own: { readThroughSequence: 0, muted: false },
  lastActivityAt: '2026-10-24T08:00:00.000Z',
  ...patch,
});
const show = (item: ThreadSummary) =>
  render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <ThreadRow item={item} />
    </DisplayProvider>,
  );

describe('a thread row in Talk', () => {
  const worlds = (name: string) => screen.queryAllByTestId(name, { includeHiddenElements: true });

  it('shows the worlds of a series: the one it began on, and a plain one for each of the next two', async () => {
    await show(summary({ series: { part: 2, total: 7 } }));
    expect(worlds('painted-world')).toHaveLength(1);
    expect(worlds('plain-world')).toHaveLength(2);
    // There is no room for the part in the row; its name says it.
    expect(screen.getByRole('link', { name: /^Thread Tides, part 2 of 7, / })).toBeOnTheScreen();
  });

  it('shows one world for a single Scroll or Reel, and a plain one when that is gone', async () => {
    await show(summary());
    expect(worlds('painted-world')).toHaveLength(1);
    expect(worlds('plain-world')).toHaveLength(0);
    await screen.unmount();
    await show(summary({ root: { status: 'unavailable', target: { assetId: id(30), assetRevision: 1 } } }));
    expect(worlds('painted-world')).toHaveLength(0);
    expect(worlds('plain-world')).toHaveLength(1);
  });

  it('has the bell that is off when the person muted it, and says so', async () => {
    await show(summary({ own: { readThroughSequence: 0, muted: true } }));
    expect(screen.getByTestId(`talk-thread-${id(1)}-muted`, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByRole('link', { name: /, muted, / })).toBeOnTheScreen();
  });
});

describe('opening a thread from Talk’s list in a phone’s browser (D-509)', () => {
  /** Where a browser would say that everything is: Jest lays nothing out. */
  type Placed = { getBoundingClientRect?: () => { left: number; top: number; width: number } };
  const placed = (View as unknown as { prototype: Placed }).prototype;
  let web: jest.ReplaceProperty<typeof Platform.OS>;
  beforeEach(() => {
    jest.useFakeTimers();
    web = jest.replaceProperty(Platform, 'OS', 'web');
  });
  afterEach(() => {
    web.restore();
    delete placed.getBoundingClientRect;
    jest.useRealTimers();
  });

  it('flies the worlds from the row into the header', async () => {
    const hidden = { includeHiddenElements: true };
    const ground = { width: 390, textScale: 1, reducedMotion: false };
    placed.getBoundingClientRect = () => ({ left: 16, top: 140, width: 52 });
    const list = await render(
      <DisplayProvider value={ground}>
        <ThreadRow item={summary({ series: { part: 1, total: 3 } })} />
      </DisplayProvider>,
    );
    await fireEvent.press(screen.getByRole('link', { name: /^Thread Tides/ }));
    await list.unmount();
    placed.getBoundingClientRect = () => ({ left: 135, top: 12, width: 120 });
    await render(
      <DisplayProvider value={ground}>
        <ChatOpening chatId={id(1)}>
          <ChatHeader name="Tides" face={() => <Text>the worlds</Text>} />
        </ChatOpening>
      </DisplayProvider>,
    );
    await fireEvent(screen.getByTestId('chat-face', hidden), 'layout', { nativeEvent: { layout: {} } });
    expect(screen.getByTestId('flying-face', hidden)).toHaveTextContent('the worlds');
    for (let n = 0; n < 20; n += 1) await act(() => jest.advanceTimersByTime(50));
    expect(screen.queryByTestId('flying-face', hidden)).toBeNull();
    expect(screen.getByTestId('chat-face')).toBeOnTheScreen();
  });
});

describe('a thread that a search found', () => {
  const found = (width: number) =>
    render(
      <DisplayProvider value={{ width, textScale: 1, reducedMotion: true }}>
        <ThreadRow
          item={summary({
            people: [asha, { ...asha, personId: id(11), handle: 'ci.me', displayName: 'Me' }],
            latestMessageSequence: 4,
          })}
          found="tide"
        />
      </DisplayProvider>,
    );

  it('says who is in it, with the words marked in its name and no marks', async () => {
    await found(390);
    expect(screen.getByTestId('found-words')).toHaveTextContent('Tide');
    expect(screen.getByText('Thread · you and Asha')).toBeOnTheScreen();
    expect(screen.queryByTestId(`talk-thread-${id(1)}-dot`, { includeHiddenElements: true })).toBeNull();
  });

  it('counts the people in Talk’s column, which has no room for their names', async () => {
    await found(1440);
    expect(screen.getByText('Thread · 2 people')).toBeOnTheScreen();
  });
});
