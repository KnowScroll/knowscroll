import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createdThread, id, peer, talkServer } from '@knowscroll/client-core/talk-fixture';
import { DisplayProvider } from '@knowscroll/ui';
import { StartThreadSheet, type StartThreadSheetProps } from './start-thread-sheet';
import type { ThreadRoot } from './thread-roots';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('../../providers/account-scope', () => ({ useAccountInitial: () => 'A' }));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));

const root = (n: number, title: string, kind: 'reel' | 'scroll' = 'scroll'): ThreadRoot => ({
  target: { assetId: id(n), assetRevision: 1 },
  metadata: { kind, title, summary: '', language: 'en' },
});
const tides = root(77, 'Why the Moon pulls the sea');
const spring = root(78, 'Twice a month');

async function open(props: Partial<StartThreadSheetProps> = {}) {
  const server = talkServer();
  const shareFirst = jest.fn();
  const onClose = jest.fn();
  await render(
    <QueryClientProvider client={server.scope.queryClient}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <StartThreadSheet
          visible
          scope={server.scope}
          roots={[tides]}
          peer={peer}
          onShareFirst={shareFirst}
          onClose={onClose}
          {...props}
        />
      </DisplayProvider>
    </QueryClientProvider>,
  );
  const created = () => server.requests.filter((request) => request.path.endsWith('/threads/create'));
  return { server, created, shareFirst, onClose };
}
afterEach(() => mockPush.mockClear());

describe('Start a thread', () => {
  it('says who joins and when, what it is about, and who is in it, before anything is made', async () => {
    const { created } = await open();
    expect(
      screen.getByText(
        `${peer.displayName} joins when they answer. Everyone keeps their own place. Nothing plays together.`,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Why the Moon pulls the sea')).toBeOnTheScreen();
    expect(screen.getByText('Scroll')).toBeOnTheScreen();
    expect(screen.getByText(`You and ${peer.displayName}. You can invite more people later.`)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Choose another' })).toBeNull();
    expect(created()).toHaveLength(0);
  });

  it('makes one thread, says so after the answer, and opens it', async () => {
    const { created, onClose } = await open();
    await fireEvent.changeText(screen.getByLabelText('Thread name (optional)'), 'Moon & tides');
    const start = screen.getByRole('button', { name: 'Start thread' });
    await fireEvent.press(start);
    await fireEvent.press(start);
    expect(await screen.findByText('Thread started')).toBeOnTheScreen();
    expect(created()).toHaveLength(1);
    expect(created()[0]?.body).toMatchObject({
      root: tides.target,
      friendPersonIds: [peer.personId],
      name: 'Moon & tides',
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Open thread' }));
    expect(onClose).toHaveBeenCalled();
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(expect.stringContaining(`/threads/${createdThread.threadId}`)),
    );
  });

  it('is about the newest one shared, and another can be chosen without losing the name', async () => {
    const { created } = await open({ roots: [spring, tides] });
    expect(screen.getByText('Twice a month')).toBeOnTheScreen();
    // Without a name of its own, a thread is called after what it is about.
    expect(screen.getByLabelText('Thread name (optional)')).toHaveProp('placeholder', 'Twice a month');
    expect(screen.queryByText('Why the Moon pulls the sea')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Thread name (optional)'), 'Moon & tides');
    await fireEvent.press(screen.getByRole('button', { name: 'Choose another' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Why the Moon pulls the sea, Scroll' }));
    expect(screen.getByLabelText('Thread name (optional)')).toHaveProp('value', 'Moon & tides');
    await fireEvent.press(screen.getByRole('button', { name: 'Start thread' }));
    await screen.findByText('Thread started');
    expect(created()[0]?.body).toMatchObject({ root: tides.target, name: 'Moon & tides' });
  });

  it('asks to share something first when nothing was', async () => {
    const { shareFirst } = await open({ roots: [] });
    expect(screen.getByText('Share a Reel or Scroll first, then start a thread about it.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Start thread' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Share a Reel or Scroll' }));
    expect(shareFirst).toHaveBeenCalledTimes(1);
  });

  it('keeps the same command for a try after no answer, and says there can’t be two', async () => {
    const { server, created } = await open();
    server.failNext('/v1/social/threads/create', 'lost_response');
    await fireEvent.press(screen.getByRole('button', { name: 'Start thread' }));
    expect(await screen.findByText(/Couldn’t confirm it was started/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Thread started');
    expect(new Set(created().map(({ body }) => (body as { commandId: string }).commandId)).size).toBe(1);
  });

  it('says it can’t be started when it was refused', async () => {
    const { server } = await open();
    server.failNext('/v1/social/threads/create', 'unavailable');
    await fireEvent.press(screen.getByRole('button', { name: 'Start thread' }));
    expect(await screen.findByText(/This can’t be started right now/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Start thread' })).toBeOnTheScreen();
  });

  it('is called what the card’s button said when it came from a card', async () => {
    await open({ together: true });
    expect(screen.getByRole('header', { name: 'Read together' })).toBeOnTheScreen();
    expect(screen.getByText(/This chat stays as it is/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Start thread' })).toBeOnTheScreen();
    await screen.unmount();
    await open({ together: true, roots: [root(5, 'How a tide clock works', 'reel')] });
    expect(screen.getByRole('header', { name: 'Watch together' })).toBeOnTheScreen();
  });
});
