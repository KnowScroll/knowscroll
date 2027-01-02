import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import type { ConversationContentProjection } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { WorkCard, WorkPaper, type WorkCardProps } from './work-card';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
beforeEach(() => mockPush.mockClear());

const id = (n: number) => `0199a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const metadata = (kind: 'reel' | 'scroll', title = 'Twice a month') => ({
  kind,
  title,
  summary: 'Why tides swing bigger twice a month.',
  language: 'en',
});
const shared = (kind: 'reel' | 'scroll'): ConversationContentProjection => ({
  status: 'available',
  target: { assetId: id(1), assetRevision: 1 },
  metadata: metadata(kind),
});
const draw = (props: Partial<WorkCardProps> = {}) =>
  render(
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
      <WorkCard card={shared('scroll')} {...props} />
    </DisplayProvider>,
  );

describe('a shared Reel or Scroll in a chat', () => {
  it('says what it is, and reads it or reads it together', async () => {
    const onTogether = jest.fn();
    await draw({ note: 'this one explains it', onTogether });
    for (const words of ['Scroll', 'Twice a month', 'Why tides swing bigger twice a month.', 'this one explains it'])
      expect(screen.getByText(words)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('link', { name: 'Open Scroll' }));
    expect(mockPush).toHaveBeenCalledWith(`/scroll/${id(1)}`);
    await fireEvent.press(screen.getByRole('button', { name: 'Read together' }));
    expect(onTogether).toHaveBeenCalledTimes(1);
  });

  it('is watched when it is a Reel', async () => {
    await draw({ card: shared('reel'), onTogether: jest.fn() });
    expect(screen.getByRole('link', { name: 'Open Reel' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Watch together' })).toBeOnTheScreen();
  });

  it('is wider on a desktop, where its two buttons need more room', async () => {
    for (const [width, card] of [
      [390, 286],
      [1440, 330],
    ] as const) {
      await render(
        <DisplayProvider value={{ width }}>
          <WorkPaper assetId={id(1)} metadata={metadata('scroll')} />
        </DisplayProvider>,
      );
      expect(screen.getByTestId('work-card')).toHaveStyle({ width: card });
      await screen.unmount();
    }
  });

  it('offers no thread where none can be started', async () => {
    await draw();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('opens the updated one when it was corrected, and says so', async () => {
    const card: ConversationContentProjection = {
      status: 'corrected',
      target: { assetId: id(1), assetRevision: 1 },
      current: { assetId: id(1), assetRevision: 2, metadata: metadata('scroll', 'Twice a month, corrected') },
    };
    await draw({ card });
    expect(screen.getByText('Twice a month, corrected')).toBeOnTheScreen();
    expect(screen.getByText('Updated')).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Open updated Scroll' })).toBeOnTheScreen();
  });

  it('says it is gone when it was withdrawn, and opens nothing', async () => {
    const card = {
      status: 'unavailable',
      target: { assetId: id(1), assetRevision: 1 },
    } as ConversationContentProjection;
    await draw({ card, onTogether: jest.fn() });
    expect(screen.getByText('This content is no longer available.')).toBeOnTheScreen();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('holds still under a finger that holds it: a long press on a button does not press it', async () => {
    jest.useFakeTimers();
    const onTogether = jest.fn();
    await draw({ onTogether });
    const button = screen.getByRole('button', { name: 'Read together' });
    await userEvent.setup().longPress(button, { duration: 600 });
    expect(onTogether).not.toHaveBeenCalled();
    jest.useRealTimers();
  });
});
