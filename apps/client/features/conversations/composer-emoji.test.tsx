import { useState } from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { DevicePreferencesProvider } from '../../providers/device-preferences';
import { Composer } from './composer';

const mockFetchList = jest.fn(() => Promise.resolve(jest.requireActual<object>('@knowscroll/client-core/emoji-list')));
jest.mock('../emoji/load-emoji-list', () => ({ fetchEmojiList: () => mockFetchList() }));

let mockKept: string | null = null;
jest.mock('../../platform/device-preferences-store', () => ({
  devicePreferencesStore: {
    read: () => mockKept,
    write: (value: string) => {
      mockKept = value;
    },
  },
}));

const onSend = jest.fn();

function Box({ first = '' }: { readonly first?: string }) {
  const [value, setValue] = useState(first);
  return (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <DevicePreferencesProvider>
        <Composer name="Ravi" value={value} onChange={setValue} onSend={onSend} />
      </DevicePreferencesProvider>
    </DisplayProvider>
  );
}

const box = () => screen.getByLabelText('Message Ravi');
const text = () => box().props['value'] as string;
const write = async (words: string) => {
  await fireEvent(box(), 'focus');
  await fireEvent.changeText(box(), words);
};
const openAll = async () => {
  await fireEvent.press(screen.getByLabelText('Emoji'));
  await waitFor(() => expect(screen.getByLabelText('cheering blob')).toBeOnTheScreen());
};

beforeEach(() => {
  onSend.mockClear();
  mockKept = null;
});

// First, because the list is fetched once for the whole app.
it('says when the emoji could not be loaded, and tries again when they are opened again', async () => {
  mockFetchList.mockRejectedValueOnce(new Error('no net'));
  await render(<Box />);
  await fireEvent.press(screen.getByLabelText('Emoji'));
  await waitFor(() => expect(screen.getByText(/The emoji did not load/)).toBeOnTheScreen());
  await fireEvent(box(), 'focus');
  await waitFor(() => expect(screen.queryByTestId('emoji-picker')).toBeNull());
  await openAll();
  expect(screen.queryByText(/The emoji did not load/)).toBeNull();
});

it('does not send with the Enter that only ends a word on a Japanese keyboard', async () => {
  const original = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  try {
    await render(<Box first="つき" />);
    const enter = (nativeEvent: object) => fireEvent(box(), 'keyPress', { nativeEvent, preventDefault: jest.fn() });
    await enter({ key: 'Enter', isComposing: true });
    await enter({ key: 'Enter', isComposing: false, keyCode: 229 });
    expect(onSend).not.toHaveBeenCalled();
    await enter({ key: 'Enter', isComposing: false, keyCode: 13 });
    expect(onSend).toHaveBeenCalledWith('つき');
  } finally {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
  }
});

describe('typing a code', () => {
  it('offers the emoji that fit after a colon and two letters, and puts the picked one in its place', async () => {
    await render(<Box />);
    await write('See you :p');
    expect(screen.queryByLabelText('Emoji that fit')).toBeNull();
    await write('See you :par');
    await waitFor(() => expect(screen.getByLabelText('Emoji that fit')).toBeOnTheScreen());
    expect(screen.getByText(':party-parrot:')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('partying face'));
    expect(text()).toBe('See you 🥳');
    expect(screen.queryByLabelText('Emoji that fit')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Send message'));
    expect(onSend).toHaveBeenCalledWith('See you 🥳');
  });

  it('turns a whole code into its emoji, and leaves a time and an address alone', async () => {
    await render(<Box />);
    await write('so :ta');
    await waitFor(() => expect(screen.getByLabelText('Emoji that fit')).toBeOnTheScreen());
    await write('so :tada:');
    expect(text()).toBe('so 🎉');
    for (const words of ['at 10:30', 'http://ab', 'well :nope:']) {
      await write(words);
      expect(text()).toBe(words);
      expect(screen.queryByLabelText('Emoji that fit')).toBeNull();
    }
  });
});

describe('the picker', () => {
  it('stays open for several, puts each where the cursor is, and says what it added', async () => {
    await render(<Box first="We did it" />);
    await openAll();
    await fireEvent.press(screen.getByLabelText('cheering blob'));
    expect(text()).toBe('We did it:blob-cheer:');
    expect(screen.getByText('cheering blob added')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('green parrot'));
    expect(text()).toBe('We did it:blob-cheer::green-parrot:');
    expect(screen.getByTestId('emoji-picker')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Send message'));
    expect(onSend).toHaveBeenCalledWith('We did it:blob-cheer::green-parrot:');
    await waitFor(() => expect(screen.queryByTestId('emoji-picker')).toBeNull());
  });

  it('finds by name, and says so when nothing fits', async () => {
    await render(<Box />);
    await openAll();
    await fireEvent.changeText(screen.getByLabelText('Search emoji'), 'octop');
    await waitFor(() => expect(screen.getByLabelText('octopus')).toBeOnTheScreen());
    expect(screen.queryByLabelText('cheering blob')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Search emoji'), 'qqq');
    await waitFor(() => expect(screen.getByText('No emoji for “qqq”.')).toBeOnTheScreen());
  });

  it('keeps the skin tone and the ones used last', async () => {
    const { unmount } = await render(<Box />);
    await openAll();
    expect(screen.queryByText('LAST USED')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Skin tone: yellow'));
    await fireEvent.press(screen.getByLabelText('Skin tone: medium'));
    await fireEvent.changeText(screen.getByLabelText('Search emoji'), 'thumbs up');
    await waitFor(() => expect(screen.queryByLabelText('cheering blob')).toBeNull());
    await fireEvent.press(screen.getByLabelText('thumbs up'));
    expect(text()).toBe('👍🏽');
    await unmount();
    await render(<Box />);
    await openAll();
    expect(screen.getByText('LAST USED')).toBeOnTheScreen();
    expect(screen.getByLabelText('Skin tone: medium')).toBeOnTheScreen();
    expect(screen.getAllByLabelText('thumbs up').length).toBeGreaterThan(0);
  });

  it('never makes a message too long to send', async () => {
    const full = 'a'.repeat(1995);
    await render(<Box first={full} />);
    await openAll();
    await fireEvent.press(screen.getByLabelText('cheering blob'));
    expect(text()).toBe(full);
    expect(screen.getByText('The message is full')).toBeOnTheScreen();
  });

  it('gives its place to the keyboard when the box is pressed', async () => {
    await render(<Box />);
    await openAll();
    await fireEvent(box(), 'focus');
    await waitFor(() => expect(screen.queryByTestId('emoji-picker')).toBeNull());
  });
});
