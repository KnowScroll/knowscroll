import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { ChatHeader, type ChatHeaderProps } from './chat-header';
import { placeViews } from './talk-test-places';

beforeEach(placeViews);

const face = jest.fn((size: number) => <Text>{`face ${String(size)}`}</Text>);
const header = (props: Partial<ChatHeaderProps> = {}, width = 390) =>
  render(
    <DisplayProvider value={{ width, textScale: 1, reducedMotion: true }}>
      <ChatHeader name="Ravi Menon" face={face} {...props} />
    </DisplayProvider>,
  );

describe('the header of a chat', () => {
  it('has the name as the page’s heading, and one button for the face and the name', async () => {
    const onOpen = jest.fn();
    await header({ onOpen });
    expect(screen.getByRole('header', { name: 'Ravi Menon' })).toBeOnTheScreen();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Open Ravi Menon’s card' }));
    // It says where the face is, so the face can travel to the card.
    expect(onOpen).toHaveBeenCalledWith({ x: 16, y: 400, size: 237 });
  });

  it('opens the card from the name while there is no face yet', async () => {
    const onOpen = jest.fn();
    await header({ face: undefined, onOpen });
    await fireEvent.press(screen.getByRole('button', { name: 'Open Ravi Menon’s card' }));
    expect(onOpen).toHaveBeenCalledWith({ x: 16, y: 400, size: 237 });
  });

  it('has no button when there is no card to open', async () => {
    await header({ face: undefined, name: 'Conversation' });
    expect(screen.getByRole('header', { name: 'Conversation' })).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    [0, 'Back to Talk', undefined],
    [1, 'Back to Talk, 1 chat waiting', '1'],
    [3, 'Back to Talk, 3 chats waiting', '3'],
    [140, 'Back to Talk, 140 chats waiting', '99+'],
  ])('goes back, and says that %i others wait', async (waiting, name, shown) => {
    const onPress = jest.fn();
    await header({ back: { waiting, onPress } });
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(onPress).toHaveBeenCalledTimes(1);
    if (shown === undefined) expect(screen.queryByText('0')).toBeNull();
    else expect(screen.getByText(shown)).toBeOnTheScreen();
  });

  it.each([
    [0, 'Show the chat list'],
    [1, 'Show the chat list, 1 chat waiting'],
    [3, 'Show the chat list, 3 chats waiting'],
  ])('brings the list back where it was put away, and says that %i others wait (#1055)', async (waiting, name) => {
    const onPress = jest.fn();
    await header({ back: { waiting, onPress, to: 'list' } }, 1440);
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is read from left to right: Back, then who it is', async () => {
    await header({ back: { waiting: 0, onPress: jest.fn() }, onOpen: jest.fn() });
    expect(screen.getAllByRole('button').map((button) => String(button.props['accessibilityLabel']))).toEqual([
      'Back to Talk',
      'Open Ravi Menon’s card',
    ]);
  });

  it('draws the face at 54 px on a phone and 46 on a desktop', async () => {
    await header();
    expect(screen.getByText('face 54')).toBeOnTheScreen();
    await screen.unmount();
    await header({}, 1440);
    expect(screen.getByText('face 46')).toBeOnTheScreen();
  });
});
