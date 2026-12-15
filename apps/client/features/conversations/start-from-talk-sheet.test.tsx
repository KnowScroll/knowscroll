import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { TALK_QUERY_KEY } from '@knowscroll/client-core';
import { createdThread, id, peer, talkServer } from '@knowscroll/client-core/talk-fixture';
import { DisplayProvider } from '@knowscroll/ui';
import { StartFromTalkSheet } from './start-from-talk-sheet';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('../../providers/account-scope', () => ({ useAccountInitial: () => 'A' }));
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID(),
}));
beforeEach(() => mockPush.mockClear());

const tides = { assetId: id(77), kind: 'scroll', title: 'Why the Moon pulls the sea' } as const;
const spring = { assetId: id(78), kind: 'reel', title: 'Twice a month' } as const;
const friendRow = () => screen.findByRole('checkbox', { name: new RegExp(`^${peer.displayName}`) });
const title = () => screen.getByRole('header', { name: 'Start a thread' });

async function open(kept: readonly { assetId: string; kind: 'reel' | 'scroll'; title: string }[] = [tides, spring]) {
  const server = talkServer();
  server.keeps(kept);
  const onClose = jest.fn();
  await render(
    <QueryClientProvider client={server.scope.queryClient}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <StartFromTalkSheet visible scope={server.scope} onClose={onClose} />
      </DisplayProvider>
    </QueryClientProvider>,
  );
  const created = () => server.requests.filter(({ path }) => path.endsWith('/threads/create'));
  return { server, created, onClose };
}

describe('Start a thread from Talk', () => {
  it('asks what it is about, then who with, and makes it only at the end', async () => {
    const { server, created, onClose } = await open();
    expect(title()).toBeOnTheScreen();
    expect(screen.getByText('Pick what it starts with.')).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: `${tides.title}, Scroll` }));
    expect(await screen.findByText('Who is it with? You can pick up to 8 friends.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    await fireEvent.press(await friendRow());
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText(`You and ${peer.displayName}. You can invite more people later.`)).toBeOnTheScreen();
    expect(created()).toHaveLength(0);
    const again = jest.spyOn(server.scope.queryClient, 'invalidateQueries');
    await fireEvent.press(screen.getByRole('button', { name: 'Start thread' }));
    const openIt = await screen.findByRole('button', { name: 'Open thread' });
    // Talk's list behind the sheet reads its threads again, so the new one is there.
    expect(again).toHaveBeenCalledWith({ queryKey: server.scope.queryKey(TALK_QUERY_KEY, 'threads') });
    await fireEvent.press(openIt);
    expect(created()).toHaveLength(1);
    expect(created()[0]?.body).toMatchObject({ root: { assetId: tides.assetId }, friendPersonIds: [peer.personId] });
    expect(onClose).toHaveBeenCalled();
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(expect.stringContaining(`/threads/${createdThread.threadId}`)),
    );
    server.scope.end();
  });

  it('keeps the name and the friends when something else is picked', async () => {
    const { server, created } = await open();
    await fireEvent.press(await screen.findByRole('button', { name: `${tides.title}, Scroll` }));
    await fireEvent.press(await friendRow());
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    await fireEvent.changeText(screen.getByLabelText('Thread name (optional)'), 'Moon & tides');
    await fireEvent.press(screen.getByRole('button', { name: 'Choose another' }));
    await fireEvent.press(await screen.findByRole('button', { name: `${spring.title}, Reel` }));
    // The friends were picked already, so it goes straight back to the form.
    expect(screen.getByLabelText('Thread name (optional)')).toHaveProp('value', 'Moon & tides');
    await fireEvent.press(screen.getByRole('button', { name: 'Change who is in it' }));
    expect(await friendRow()).toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Start thread' }));
    await screen.findByText('Thread started');
    expect(created()[0]?.body).toMatchObject({ root: { assetId: spring.assetId }, name: 'Moon & tides' });
    server.scope.end();
  });

  it('leads to Explore when nothing was kept', async () => {
    const { server, onClose } = await open([]);
    expect(
      await screen.findByText('Nothing kept yet. Keep a Reel or Scroll, then start a thread about it.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Find something in Explore' }));
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/explore'));
    server.scope.end();
  });
});
