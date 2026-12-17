import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ShownReaction } from '@knowscroll/client-core';
import { MAX_REACTION_KINDS } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { AppEmoji } from '../../providers/emoji';
import { DevicePreferencesProvider } from '../../providers/device-preferences';
import { ChatMessage } from './chat-message';
import { placeViews } from './talk-test-places';

jest.mock('../emoji/load-emoji-list', () => ({
  fetchEmojiList: () => Promise.resolve(jest.requireActual<object>('@knowscroll/client-core/emoji-list')),
}));
let mockKept: string | null = null;
jest.mock('../../platform/device-preferences-store', () => ({
  devicePreferencesStore: {
    read: () => mockKept,
    write: (value: string) => {
      mockKept = value;
    },
  },
}));

const person = (n: number, displayName: string) => ({
  kind: 'person' as const,
  personId: `0199a000-0000-7000-8000-00000000000${String(n)}`,
  handle: `p${String(n)}`,
  displayName,
});
const elif = person(1, 'Elif');
const ravi = person(2, 'Ravi Menon');
const theirs = (kind: string): ShownReaction => ({ kind, mine: false, count: 1, others: [ravi] });
const mine = (kind: string): ShownReaction => ({ kind, mine: true, count: 1, others: [] });

const onReact = jest.fn();
const page = (reactions: readonly ShownReaction[], open: boolean) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <DevicePreferencesProvider>
      <AppEmoji>
        <ChatMessage
          sequence={1}
          at={new Date('2026-12-18T08:00:00.000Z')}
          name="Ravi Menon"
          mine={false}
          reactions={reactions}
          own={elif}
          body={{ kind: 'text', text: 'we won' }}
          copyText="we won"
          lit={false}
          onReact={open ? onReact : undefined}
          onJump={jest.fn()}
        />
      </AppEmoji>
    </DevicePreferencesProvider>
  </DisplayProvider>
);
const show = (reactions: readonly ShownReaction[] = [], open = true) => render(page(reactions, open));
const openAll = async () => {
  await fireEvent(screen.getByTestId('bubble-1', { includeHiddenElements: true }), 'keyDown', {
    key: 'e',
    preventDefault: jest.fn(),
  });
  await fireEvent.press(screen.getByRole('button', { name: 'More emoji' }));
  await waitFor(() => expect(screen.getByLabelText('cheering blob')).toBeOnTheScreen());
};
const gone = () => waitFor(() => expect(screen.queryByLabelText('Message options')).toBeNull());

beforeEach(() => {
  placeViews();
  onReact.mockClear();
  mockKept = null;
});

describe('a reaction with any emoji (D-516)', () => {
  it('is picked from all emoji behind the +, and then the chat comes back', async () => {
    await show();
    await openAll();
    await fireEvent.press(screen.getByLabelText('cheering blob'));
    expect(onReact).toHaveBeenCalledTimes(1);
    expect(onReact).toHaveBeenCalledWith(':blob-cheer:', true);
    await gone();
    // It is among the last used, here and in the message box.
    expect(mockKept).toContain(':blob-cheer:');
  });

  it('has the skin tone of this device', async () => {
    mockKept = JSON.stringify({ emojiTone: 3 });
    await show();
    await openAll();
    await fireEvent.changeText(screen.getByLabelText('Search emoji'), 'thumbs up');
    await fireEvent.press(await screen.findByLabelText('thumbs up'));
    expect(onReact).toHaveBeenCalledWith('👍🏽', true);
  });

  it('goes away when the chat ends meanwhile, and the actions come back', async () => {
    await show();
    await openAll();
    await screen.rerender(page([], false));
    expect(screen.queryByLabelText('cheering blob')).toBeNull();
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Copy' }));
    expect(onReact).not.toHaveBeenCalled();
    expect(mockKept ?? '').not.toContain('blob-cheer');
  });

  it('that you gave already stays, and nothing is sent', async () => {
    await show([mine(':blob-cheer:')]);
    await openAll();
    await fireEvent.press(within(screen.getByTestId('emoji-picker')).getByLabelText('cheering blob'));
    expect(onReact).not.toHaveBeenCalled();
    await gone();
  });

  it('is taken back with one tap, like the five', async () => {
    await show([mine(':party-parrot:')]);
    await fireEvent.press(screen.getByRole('button', { name: 'party parrot, 1 person, including you' }));
    expect(onReact).toHaveBeenCalledWith(':party-parrot:', false);
  });

  it('shows who gave it, and can be joined from there', async () => {
    await show([theirs('heart'), theirs(':party-parrot:'), mine('🎉')]);
    await fireEvent.press(screen.getByRole('button', { name: 'party parrot, 1 person' }));
    const row = screen.getByTestId(`reactor-${ravi.personId}`);
    expect(within(row).getByLabelText('party parrot')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Take back your 🎉' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Add your 🎉' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Add your party parrot' }));
    expect(onReact).toHaveBeenCalledWith(':party-parrot:', true);
  });

  it('cannot be joined, nor any other given, once nothing can be said here', async () => {
    await show([theirs(':party-parrot:')], false);
    await fireEvent.press(screen.getByRole('button', { name: 'party parrot, 1 person' }));
    expect(screen.queryByRole('button', { name: /^Add your/ })).toBeNull();
  });

  describe('on a message with twenty different ones', () => {
    const twenty = Array.from({ length: MAX_REACTION_KINDS }, (_, n) => theirs(String.fromCodePoint(0x1f600 + n)));
    const why = 'This message has 20 different reactions. You can still add to one of them.';

    it('says why another one cannot be given, and gives one that is there', async () => {
      await show(twenty);
      await openAll();
      await fireEvent.press(screen.getByLabelText('cheering blob'));
      expect(screen.getByText(why)).toBeOnTheScreen();
      expect(onReact).not.toHaveBeenCalled();
      await fireEvent.changeText(screen.getByLabelText('Search emoji'), 'grinning face');
      await fireEvent.press(await screen.findByLabelText('grinning face'));
      expect(onReact).toHaveBeenCalledWith('😀', true);
      await gone();
    });

    it('says so for one of the five too', async () => {
      await show(twenty);
      await fireEvent(screen.getByTestId('bubble-1'), 'keyDown', { key: 'e', preventDefault: jest.fn() });
      await fireEvent.press(screen.getByRole('togglebutton', { name: 'Heart' }));
      expect(screen.getByText(why)).toBeOnTheScreen();
      expect(onReact).not.toHaveBeenCalled();
    });
  });
});
