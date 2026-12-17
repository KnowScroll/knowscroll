import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { personColours, talkMotion } from '@knowscroll/design-tokens';
import { REACTION_LABELS } from '@knowscroll/ui';
import { AppEmoji } from '../../providers/emoji';
import { placeViews } from '../conversations/talk-test-places';
import { TalkGalleryScreen, talkGalleryMarker } from './talk-gallery-screen';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams, useRouter: () => ({ push: jest.fn() }) }));

beforeEach(() => {
  mockParams = {};
});

describe('the Talk gallery', () => {
  it('shows every reaction, every person colour and every move by name', async () => {
    await render(<TalkGalleryScreen />);
    expect(screen.getByTestId(talkGalleryMarker)).toBeOnTheScreen();
    for (const label of Object.values(REACTION_LABELS)) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    for (const name of Object.keys(personColours)) expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    for (const move of Object.keys(talkMotion)) expect(screen.getByText(new RegExp(`^${move}`))).toBeOnTheScreen();
  });

  it('shows Talk’s two grounds with a chat on each, and what a message can look like there', async () => {
    await render(<TalkGalleryScreen />);
    expect(screen.getAllByTestId('talk-ground', { includeHiddenElements: true })).toHaveLength(23);
    for (const name of ['sky', 'daylight']) {
      expect(screen.getByTestId(`talk-gallery-${name}`)).toBeOnTheScreen();
      expect(screen.getByTestId(`talk-gallery-messages-${name}`)).toBeOnTheScreen();
    }
  });

  it('has Talk’s list on both grounds, where the last one can write and goes to the top', async () => {
    mockParams = { motion: 'reduce' };
    await render(<TalkGalleryScreen />);
    const top = () => screen.getByTestId('gallery-row-sky-0');
    expect(top()).toHaveTextContent(/Ravi Menon/);
    await fireEvent.press(screen.getByRole('button', { name: 'The last one writes' }));
    expect(top()).toHaveTextContent(/Venkatanarasimharajuvaripeta/);
    for (const key of ['mentions', 'count', 'muted', 'open'])
      expect(screen.getByTestId(`gallery-row-daylight-${key}`)).toBeOnTheScreen();
  });

  it('has a search, with what is typed marked in a name and in messages', async () => {
    await render(<TalkGalleryScreen />);
    const sky = within(screen.getByTestId('talk-gallery-search-sky'));
    const marks = sky.getAllByTestId('found-words');
    ['Tide', 'tide', 'Tide'].forEach((word, n) => expect(marks[n]).toHaveTextContent(word));
    await fireEvent.changeText(sky.getByLabelText('Search names and messages, sky'), 'bulge');
    expect(sky.getAllByTestId('found-words')).toHaveLength(1);
    expect(sky.getByRole('button', { name: 'Back to latest' })).toBeOnTheScreen();
  });

  it('has emoji among words, alone and big, and every party emoji', async () => {
    await render(
      <AppEmoji>
        <TalkGalleryScreen />
      </AppEmoji>,
    );
    const sky = within(screen.getByTestId('talk-gallery-emoji-sky'));
    expect(sky.getAllByTestId('big-emoji')).toHaveLength(3);
    expect(sky.getAllByTestId('party-blob-cheer')).toHaveLength(2);
  });

  it('has a friend who types, and sends or stops', async () => {
    mockParams = { motion: 'reduce' };
    await render(<TalkGalleryScreen />);
    const dots = () => screen.queryAllByText('Ravi Menon is typing');
    const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
    expect(dots()).toHaveLength(0);
    await press('Ravi types');
    expect(dots()).toHaveLength(2);
    await press('Ravi sends it');
    expect(dots()).toHaveLength(0);
    expect(screen.getAllByText('ohh. that’s the second bulge')).toHaveLength(2);
    await press('Ravi types');
    await press('Ravi stops');
    await waitFor(() => expect(dots()).toHaveLength(0));
    expect(screen.getAllByText('ohh. that’s the second bulge')).toHaveLength(2);
  });

  it('has the banners of a message, a mention and several chats', async () => {
    await render(<TalkGalleryScreen />);
    const names = screen.getAllByTestId('banner-open').map((one) => one.props['accessibilityLabel'] as string);
    expect(names).toEqual([
      'Ravi Menon: Did you see the second part? The Sun bit is wild. Open the chat',
      expect.stringMatching(/^Meera Iyer mentioned you: .* Open Moon and tides at the message$/),
      expect.stringMatching(/^3 new messages: .* Open Talk$/),
    ]);
  });

  it('opens the card behind a name', async () => {
    placeViews();
    mockParams = { motion: 'reduce' };
    await render(<TalkGalleryScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Open Ravi Menon’s card' }));
    expect(await screen.findByText('@gallery.ravi')).toBeOnTheScreen();
    expect(screen.getByText('Thread · you, Ravi Menon and Meera Iyer')).toBeOnTheScreen();
  });

  it('has a thread’s header on both grounds, with the card behind it', async () => {
    placeViews();
    mockParams = { motion: 'reduce' };
    await render(<TalkGalleryScreen />);
    for (const ground of ['sky', 'daylight'])
      for (const kind of ['series', 'long'])
        expect(screen.getByTestId(`talk-gallery-thread-${kind}-${ground}`)).toBeOnTheScreen();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Open the thread card' })[0]!);
    expect(await screen.findByText('Next for you · Ravi Menon is on it')).toBeOnTheScreen();
    for (const words of ['Call it', 'Called', 'Revealed']) expect(screen.getByText(words)).toBeOnTheScreen();
  });

  it('has a friend who moves on in a thread, which is said for a moment', async () => {
    mockParams = { motion: 'reduce' };
    await render(<TalkGalleryScreen />);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Ravi moves on' })[0]!);
    expect(await screen.findByText('Ravi Menon moved on to Part 3')).toBeOnTheScreen();
  });

  it('has a call to play, from its first look to the reveal', async () => {
    mockParams = { motion: 'reduce' };
    await render(<TalkGalleryScreen />);
    const played = within(screen.getByTestId('talk-gallery-call-sky'));
    await fireEvent.press(played.getAllByRole('radio', { name: 'Option B. At half moon' })[0]!);
    await fireEvent.press(played.getAllByRole('button', { name: 'Lock it in' })[0]!);
    await fireEvent.press(await played.findByRole('button', { name: 'Reveal' }));
    expect(played.getAllByText('At half moon the two pulls work against each other.')).toHaveLength(2);
  });

  it('opens the menu of a message box’s +', async () => {
    placeViews();
    mockParams = { motion: 'reduce' };
    await render(<TalkGalleryScreen />);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Share or start' })[0]!);
    expect(await screen.findByRole('menuitem', { name: 'Start a thread' })).toBeOnTheScreen();
  });

  it('plays a move again when asked', async () => {
    await render(<TalkGalleryScreen />);
    expect(screen.getByTestId('talk-gallery-move-pop-0')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Play pop' }));
    expect(screen.getByTestId('talk-gallery-move-pop-1')).toBeOnTheScreen();
  });

  it('can be opened with motion turned down, and turned back up', async () => {
    mockParams = { motion: 'reduce' };
    await render(<TalkGalleryScreen />);
    const less = screen.getByRole('switch', { name: 'Less motion' });
    expect(less).toBeChecked();
    expect(screen.getByText(/^pop · 150 ms/)).toBeOnTheScreen();
    await fireEvent.press(less);
    expect(less).not.toBeChecked();
    expect(screen.getByText(/^pop · 320 ms/)).toBeOnTheScreen();
  });
});
