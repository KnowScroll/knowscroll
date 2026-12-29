import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { DisplayProvider } from '@knowscroll/ui';
import { ThreadPlus, type ThreadPlusProps } from './thread-plus';
import { one, part, three } from './thread-test-people';

const did = { onClose: jest.fn(), onMoment: jest.fn() };
beforeEach(() => Object.values(did).forEach((each) => each.mockClear()));
const plus = (over: Partial<ThreadPlusProps> = {}, visible = true) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <ThreadPlus visible={visible} from={undefined} part={three[1]} playing={undefined} {...did} {...over} />
  </DisplayProvider>
);
const rows = () => screen.getAllByRole('menuitem').map((row) => row.props['accessibilityLabel'] as string);

describe('the + of a thread (D-509)', () => {
  it('shares a moment of the part that is yours, or of the Reel that plays', async () => {
    const view = await render(plus());
    expect(screen.getByText('Open Part 2 and pick a bit to post')).toBeOnTheScreen();
    await view.rerender(plus({ playing: part(1, { kind: 'reel' }) }));
    expect(screen.getByText('Post the bit you’re watching')).toBeOnTheScreen();
    await view.rerender(plus({ part: one() }));
    expect(screen.getByText('Open it and pick a bit to post')).toBeOnTheScreen();
  });

  it('never offers other Reels or Scrolls', async () => {
    await render(plus());
    expect(screen.queryByText(/Share a Reel/)).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it('does it once the menu has gone', async () => {
    const view = await render(plus());
    await fireEvent.press(screen.getByText('Share a moment'));
    expect(did.onClose).toHaveBeenCalledTimes(1);
    await view.rerender(plus({}, false));
    await waitFor(() => expect(did.onMoment).toHaveBeenCalledWith(three[1]));
  });
});
