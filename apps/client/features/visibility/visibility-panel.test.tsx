import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { friend, id, visitServer } from '@knowscroll/client-core/visit-fixture';
import { DisplayProvider } from '@knowscroll/ui';
import { AccountAccessForTest } from '../../providers/account-access';
import { without } from '../access/access.fixture';
import { VisibilityPanel } from './visibility-panel';

jest.mock('../../platform/command-id', () => {
  let next = 50000;
  return { newCommandId: () => `0199a000-0000-7000-8000-${(next++).toString(16).padStart(12, '0')}` };
});

const panel = (server: ReturnType<typeof visitServer>) => (
  <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
    <VisibilityPanel scope={server.scope} />
  </DisplayProvider>
);
const commandsTo = (server: ReturnType<typeof visitServer>, path: string) =>
  server.requests.filter((request) => request.path === path && 'commandId' in request.body);
const checkedOf = (element: ReturnType<typeof screen.getByRole>) =>
  (element.props as { accessibilityState: { checked: boolean } }).accessibilityState.checked;
const checked = (name: string, role: 'radio' | 'switch') => checkedOf(screen.getByRole(role, { name }));

describe('sharing and visibility settings (labelled in-memory server)', () => {
  it('starts with nothing shared: nobody may visit, no system is shared and availability is hidden', async () => {
    const server = visitServer();
    const rendered = await render(panel(server));
    await screen.findByRole('radio', { name: 'Nobody' });
    expect(checked('Nobody', 'radio')).toBe(true);
    expect(checked('Friends I choose', 'radio')).toBe(false);
    expect(checked('All friends', 'radio')).toBe(false);
    expect(checked('Earth and climate', 'switch')).toBe(false);
    expect(screen.getAllByText('Private · not shown to visitors')).toHaveLength(2);
    expect(checked('Don’t show', 'radio')).toBe(true);
    expect(commandsTo(server, '/v1/social/visibility')).toHaveLength(0);
    await rendered.unmount();
    server.scope.end();
  });

  it('says what a change means: it applies at once, and what was seen cannot be taken back', async () => {
    const server = visitServer();
    const rendered = await render(panel(server));
    await screen.findByRole('radio', { name: 'Nobody' });
    expect(screen.getByText(/can’t\s+be taken back/)).toBeOnTheScreen();
    expect(screen.getByText(/Never shows what you’re watching/)).toBeOnTheScreen();
    expect(screen.getByText(/Regions are never shared/)).toBeOnTheScreen();
    await rendered.unmount();
    server.scope.end();
  });

  it('shares a system with all friends as one saved command, and shows Saved', async () => {
    const server = visitServer();
    const rendered = await render(panel(server));
    await fireEvent.press(await screen.findByRole('radio', { name: 'All friends' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'Earth and climate' }));
    await waitFor(() => expect(checked('Earth and climate', 'switch')).toBe(true));
    expect(screen.getByText('Shared · visitors see its planets')).toBeOnTheScreen();
    await screen.findByText(/Saved\./);
    const last = commandsTo(server, '/v1/social/visibility').at(-1);
    expect(last?.body).toMatchObject({ audience: { mode: 'all_friends' }, sharedSystemIds: [id(100)] });
    expect(checked('All friends', 'radio')).toBe(true);
    await rendered.unmount();
    server.scope.end();
  });

  it('lists friends to choose from under "Friends I choose", and shares with only the ticked ones', async () => {
    const server = visitServer();
    const rendered = await render(panel(server));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Friends I choose' }));
    await fireEvent.press(await screen.findByRole('switch', { name: 'Ravi fixture' }));
    await waitFor(() =>
      expect(commandsTo(server, '/v1/social/visibility').at(-1)?.body).toMatchObject({
        audience: { mode: 'chosen_friends', personIds: [friend.personId] },
      }),
    );
    expect(checkedOf(screen.getByRole('switch', { name: 'Meera fixture' }))).toBe(false);
    await rendered.unmount();
    server.scope.end();
  });

  it('offers Retry when a save gets no answer, and leaves the page as the person set it', async () => {
    const server = visitServer();
    const rendered = await render(panel(server));
    await screen.findByRole('radio', { name: 'Nobody' });
    server.failNext('/v1/social/visibility', 'network');
    await fireEvent.press(screen.getByRole('switch', { name: 'Space' }));
    await screen.findByText('Couldn’t save.');
    expect(checked('Space', 'switch')).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText(/Saved\./);
    expect(server.own.systems.find((system) => system.systemId === id(101))?.shared).toBe(true);
    await rendered.unmount();
    server.scope.end();
  });

  it('changes availability on its own, and never from a heartbeat', async () => {
    const server = visitServer();
    const rendered = await render(panel(server));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Recently active' }));
    await waitFor(() => expect(checked('Recently active', 'radio')).toBe(true));
    expect(server.presence.preference).toBe('recently_active');
    expect(commandsTo(server, '/v1/social/visibility')).toHaveLength(0);
    await rendered.unmount();
    server.scope.end();
  });

  it('starts with Seen on, turns it off with its own command, and says it works both ways', async () => {
    const server = visitServer();
    const rendered = await render(panel(server));
    await screen.findByRole('switch', { name: 'Seen' });
    expect(checked('Seen', 'switch')).toBe(true);
    expect(screen.getByText(/when you’ve read their messages. Turn it off and you won’t see theirs/)).toBeOnTheScreen();
    expect(screen.getByText('Threads and rooms never show Seen or typing.')).toBeOnTheScreen();
    expect(commandsTo(server, '/v1/social/read-receipts')).toHaveLength(0);
    await fireEvent.press(screen.getByRole('switch', { name: 'Seen' }));
    await waitFor(() => expect(checked('Seen', 'switch')).toBe(false));
    expect(server.readReceipts).toEqual({ shared: false, revision: 2 });
    expect(
      screen.getByText(/What you read while it’s off stays unseen, even if you turn it on later/),
    ).toBeOnTheScreen();
    // The audience, the availability choice and typing were not touched.
    expect(commandsTo(server, '/v1/social/visibility')).toHaveLength(0);
    expect(commandsTo(server, '/v1/social/presence/preference')).toHaveLength(0);
    expect(commandsTo(server, '/v1/social/typing')).toHaveLength(0);
    await fireEvent.press(screen.getByRole('switch', { name: 'Seen' }));
    await waitFor(() => expect(server.readReceipts).toEqual({ shared: true, revision: 3 }));
    await rendered.unmount();
    server.scope.end();
  });

  it('starts with showing that the person types on, and turns it off apart from Seen', async () => {
    const server = visitServer();
    const rendered = await render(panel(server));
    const name = 'Show when I’m typing';
    await screen.findByRole('switch', { name });
    expect(checked(name, 'switch')).toBe(true);
    expect(
      screen.getByText('Friends see dots while you write. Turn it off and you won’t see theirs.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('switch', { name }));
    await waitFor(() => expect(checked(name, 'switch')).toBe(false));
    expect(server.typing).toEqual({ shared: false, revision: 2 });
    expect(checked('Seen', 'switch')).toBe(true);
    expect(server.readReceipts.revision).toBe(1);
    await rendered.unmount();
    server.scope.end();
  });

  it('keeps Seen when the typing switch can’t be read', async () => {
    const server = visitServer();
    server.failNext('/v1/social/typing', 'network');
    const rendered = await render(panel(server));
    await screen.findByRole('switch', { name: 'Seen' });
    expect(screen.queryByRole('switch', { name: 'Show when I’m typing' })).toBeNull();
    await rendered.unmount();
    server.scope.end();
  });

  it('says the account is being cleared, not that the settings could not load, and loads them when it is done', async () => {
    const server = visitServer();
    server.failNext('/v1/social/visibility', 'network');
    const clear = {
      title: 'Clearing',
      text: 'Your exploration history and universe are being removed.',
      removing: true,
    };
    const view = (progress: typeof clear | undefined) => (
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <VisibilityPanel scope={server.scope} clear={progress} />
      </DisplayProvider>
    );
    const rendered = await render(view(clear));
    await screen.findByText('Clearing exploration.');
    expect(screen.getByText(/Your sharing settings are back when it is done./)).toBeOnTheScreen();
    expect(screen.queryByText('Couldn’t load your settings.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await rendered.rerender(view(undefined));
    await screen.findByRole('radio', { name: 'Nobody' });
    expect(screen.queryByText('Clearing exploration.')).toBeNull();
    await rendered.unmount();
    server.scope.end();
  });

  it('does not read the settings again when only the status check that its own failure started has finished', async () => {
    const server = visitServer();
    server.failNext('/v1/social/visibility', 'network');
    const checking = { title: 'Checking', text: 'Checking the latest removal status…', removing: false };
    const view = (progress: typeof checking | undefined) => (
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <VisibilityPanel scope={server.scope} clear={progress} />
      </DisplayProvider>
    );
    const rendered = await render(view(checking));
    await screen.findByText('Clearing exploration.');
    await rendered.rerender(view(undefined));
    await screen.findByText('Couldn’t load your settings.');
    expect(server.requests.filter((request) => request.path === '/v1/social/visibility')).toHaveLength(1);
    await rendered.unmount();
    server.scope.end();
  });

  it('says it could not load rather than showing switches that are not there', async () => {
    const server = visitServer();
    server.failNext('/v1/social/visibility', 'network');
    const rendered = await render(panel(server));
    await screen.findByText('Couldn’t load your settings.');
    expect(screen.queryByRole('radio', { name: 'Nobody' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('radio', { name: 'Nobody' });
    await rendered.unmount();
    server.scope.end();
  });
});

/** What a person allowed is stored on the server and goes on, so its switch may not go with the part it belongs to (#1132). */
describe('a permission of a part that is hidden', () => {
  const hidden = (server: ReturnType<typeof visitServer>) => (
    <QueryClientProvider client={server.scope.queryClient}>
      <AccountAccessForTest value={without({ universe: 'hidden', rooms: 'hidden' })}>
        {panel(server)}
      </AccountAccessForTest>
    </QueryClientProvider>
  );

  it.each(['all_friends', 'chosen_friends'])('ends the visits of %s, and is gone the next time', async (mode) => {
    const server = visitServer();
    server.own.audience = mode === 'all_friends' ? { mode } : { mode, personIds: [friend.personId] };
    await render(hidden(server));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Nobody' }));
    await screen.findByText(/Saved\./);
    expect(server.own.audience).toEqual({ mode: 'nobody' });
    // It stays for this visit to the page, so a wrong tap can be taken back.
    expect(checked('Nobody', 'radio')).toBe(true);
    expect(screen.queryByText(/universe|planets|systems/i)).toBeNull();
    await screen.unmount();

    await render(hidden(server));
    await screen.findByRole('switch', { name: 'Seen' });
    expect(screen.queryByRole('radio', { name: 'Nobody' })).toBeNull();
    await screen.unmount();
    server.scope.end();
  });

  it('ends matching, and is gone the next time', async () => {
    const server = visitServer();
    server.matching.enabled = true;
    await render(hidden(server));
    await fireEvent.press(await screen.findByRole('switch', { name: 'Match me with readers' }));
    await waitFor(() => expect(server.matching.enabled).toBe(false));
    // Off, it stays to say so for this visit, and only the page that this person does not have turns it on again.
    await waitFor(() => expect(checked('Match me with readers', 'switch')).toBe(false));
    expect(screen.getByRole('switch', { name: 'Match me with readers' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('switch', { name: 'Match me with readers' }));
    expect(server.matching.enabled).toBe(false);
    expect(screen.queryByText(/\brooms?\b/i)).toBeNull();
    await screen.unmount();

    server.scope.queryClient.clear();
    await render(hidden(server));
    await waitFor(() => expect(server.countOf('/v1/matchmaker/opt-in/read')).toBe(2));
    await screen.findByRole('switch', { name: 'Seen' });
    expect(screen.queryByRole('switch', { name: 'Match me with readers' })).toBeNull();
    await screen.unmount();
    server.scope.end();
  });

  it('is not shown a second time to somebody who has Matching', async () => {
    const server = visitServer();
    server.matching.enabled = true;
    await render(panel(server));
    await screen.findByRole('switch', { name: 'Seen' });
    expect(screen.queryByRole('switch', { name: 'Match me with readers' })).toBeNull();
    await screen.unmount();
    server.scope.end();
  });
});
