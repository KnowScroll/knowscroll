import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { RoomSnippetOpening } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { readResume } from '../encounter/encounter-history';
import { RoomSnippetSheet } from './room-snippet-sheet';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// What a browser does: the Back of the closing sheet lands later, and a screen opened before that is popped with it.
let mockBackLands: (() => void) | undefined;
jest.mock('../../platform/close-then', () => ({
  closeThen: (close: () => void, run: () => void) => {
    close();
    mockBackLands = run;
  },
}));

const id = (n: number) => `0199e000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const about = { version: 'rooms.v1', readId: id(6), scope: { accountId: id(2), privacyEpoch: 1 } } as const;
const scroll = { kind: 'scroll', assetId: id(9), assetRevision: 2, title: 'Nearest in January' } as const;
const passage: Extract<RoomSnippetOpening, { status: 'ready' }> = {
  ...about,
  status: 'ready',
  content: scroll,
  anchor: { kind: 'scroll_passage', blockId: 'p4', start: 0, end: 20, quote: 'Earth is nearest the Sun.' },
  mapped: false,
  settingsReset: false,
};

const onClose = jest.fn();
async function show(opening: RoomSnippetOpening) {
  const kept = new Map<string, string>();
  const scope = {
    active: true,
    storage: { get: (key: string) => kept.get(key), set: (key: string, value: string) => kept.set(key, value) },
    api: { rooms: { openSnippet: () => Promise.resolve(opening) } },
  } as unknown as AccountScope;
  await render(
    <DisplayProvider value={{ width: 360, textScale: 1, reducedMotion: true }}>
      <RoomSnippetSheet scope={scope} roomId={id(3)} discussionId={id(4)} messageId={id(5)} onClose={onClose} />
    </DisplayProvider>,
  );
  return scope;
}
beforeEach(() => {
  mockPush.mockReset();
  onClose.mockReset();
  mockBackLands = undefined;
});

it('opens the Scroll at the paragraph that was quoted, once the sheet has gone', async () => {
  const scope = await show(passage);
  expect(screen.queryByText(/The Scroll changed after this was shared/)).toBeNull();
  await fireEvent.press(await screen.findByRole('button', { name: 'Read the Scroll' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(mockPush).not.toHaveBeenCalled();
  await act(() => mockBackLands?.());
  // The place is of this revision already: an anchor in the address would be looked up a second time among the places of old revisions.
  expect(mockPush).toHaveBeenCalledWith(`/scroll/${id(9)}`);
  expect(readResume(scope, id(9), 2)).toMatchObject({ kind: 'scroll', value: { revision: 2, blockId: 'p4' } });
});

it('says so when the Scroll tells the quoted words in another way now, and keeps the words that were sent', async () => {
  await show({ ...passage, mapped: true });
  expect(await screen.findByText(/The Scroll changed after this was shared/)).toBeOnTheScreen();
  expect(screen.getByText(/Earth is nearest the Sun\./)).toBeOnTheScreen();
});

it('offers the Scroll from its start when nothing tells those words any more', async () => {
  await show({ ...about, status: 'changed', current: scroll });
  await fireEvent.press(await screen.findByRole('button', { name: 'Open the current version' }));
  await act(() => mockBackLands?.());
  expect(mockPush).toHaveBeenCalledWith(`/scroll/${id(9)}`);
});
