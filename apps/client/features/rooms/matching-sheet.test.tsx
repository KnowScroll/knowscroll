import type * as React from 'react';
import type * as ClientCore from '@knowscroll/client-core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { MatchingSheet } from './matching-sheet';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ navigate: jest.fn(), push: mockPush, replace: jest.fn(), canGoBack: () => false }),
}));
// The one refusal the person can act on is a problem the transport raises; the sheet is tested on what client-core makes of it
// (matchmaker.test.ts in client-core tests the classification itself).
let mockRefusal: { kind: 'needs_profile' } | undefined;
jest.mock('@knowscroll/client-core', () => {
  const actual = jest.requireActual<typeof ClientCore>('@knowscroll/client-core');
  return {
    ...actual,
    setMatchmakerOptIn: (...args: Parameters<typeof actual.setMatchmakerOptIn>) =>
      mockRefusal === undefined ? actual.setMatchmakerOptIn(...args) : Promise.resolve(mockRefusal),
  };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const id = (n: number) => `0199e000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const optIn = (patch: Record<string, unknown> = {}) => ({
  version: 'matchmaker.v1',
  scope: { accountId: id(2), privacyEpoch: 1 },
  enabled: false,
  notifyOnMatch: true,
  profileClaimed: true,
  ...patch,
});

function scopeOf(
  read: () => Promise<unknown>,
  set: (input: Record<string, unknown>) => Promise<unknown> = (input) => Promise.resolve(optIn(input)),
) {
  const sets: Record<string, unknown>[] = [];
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const scope = {
    active: true,
    queryClient,
    queryKey: (...parts: readonly (string | number)[]) => ['scope', 'test', ...parts],
    api: {
      matchmaker: {
        readOptIn: read,
        setOptIn: (input: Record<string, unknown>) => {
          sets.push(input);
          return set(input);
        },
      },
    },
  } as unknown as AccountScope;
  return { scope, sets, queryClient };
}

const open = async (scope: AccountScope, queryClient: QueryClient, onClose = jest.fn()) => {
  await render(
    <QueryClientProvider client={queryClient}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <MatchingSheet scope={scope} visible onClose={onClose} />
      </DisplayProvider>
    </QueryClientProvider>,
  );
  return onClose;
};

beforeEach(() => {
  mockPush.mockClear();
  mockRefusal = undefined;
});

describe('saying yes to matching (V6_P01)', () => {
  it('says what matching is and is not, in the four lines, before it asks', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.resolve(optIn()));
    await open(scope, queryClient);
    // The title is there at once; the words wait for the opt-in, so the test waits for them.
    expect(
      await screen.findByText(
        'KnowScroll can put you in a small room with 4 to 8 people who keep reading the same things as you. You don’t know them yet.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('Meet people who read what you read')).toBeOnTheScreen();
    for (const line of [
      'They see your first name, your face and the room’s topic.',
      'They never see your universe, what you read, or why you were matched.',
      'Nobody can join on their own. KnowScroll picks who is in.',
      'Leave any room any time. Block or report anyone.',
    ])
      expect(screen.getByText(line)).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Match me with readers' })).toBeChecked();
    expect(screen.getByText('At most 3 rooms at a time')).toBeOnTheScreen();
    expect(screen.getByText('You can turn it off in Settings. Your rooms stay.')).toBeOnTheScreen();
  });

  it('turns matching on with one command, and closes', async () => {
    const { scope, queryClient, sets } = scopeOf(() => Promise.resolve(optIn()));
    const onClose = await open(scope, queryClient);
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn on matching' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(sets).toEqual([{ version: 'matchmaker.v1', enabled: true }]);
  });

  it('turns on nothing while the switch is off, because yes is the person’s to say', async () => {
    const { scope, queryClient, sets } = scopeOf(() => Promise.resolve(optIn()));
    await open(scope, queryClient);
    await fireEvent.press(await screen.findByRole('switch', { name: 'Match me with readers' }));
    expect(screen.getByRole('button', { name: 'Turn on matching' })).toBeDisabled();
    expect(sets).toEqual([]);
  });

  it('asks a person with no claimed profile to claim one first, and offers no Turn on', async () => {
    const { scope, queryClient, sets } = scopeOf(() => Promise.resolve(optIn({ profileClaimed: false })));
    await open(scope, queryClient);
    expect(await screen.findByText('Claim a profile first')).toBeOnTheScreen();
    expect(
      screen.getByText('The people in a room see your name and face, so matching needs a public profile.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Turn on matching' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Claim a profile' }));
    expect(mockPush).toHaveBeenCalledWith('/friends');
    expect(sets).toEqual([]);
  });

  it('says the same when the server says the profile is missing after all', async () => {
    mockRefusal = { kind: 'needs_profile' };
    const { scope, queryClient } = scopeOf(() => Promise.resolve(optIn()));
    const onClose = await open(scope, queryClient);
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn on matching' }));
    expect(await screen.findByText('Claim a profile first')).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('says plainly when it could not be turned on, and stays open to try again', async () => {
    const { scope, queryClient } = scopeOf(
      () => Promise.resolve(optIn()),
      () => Promise.reject(new TypeError('fetch failed')),
    );
    const onClose = await open(scope, queryClient);
    await fireEvent.press(await screen.findByRole('button', { name: 'Turn on matching' }));
    expect(await screen.findByText('Couldn’t turn on matching.')).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Turn on matching' })).toBeOnTheScreen();
  });

  it('offers nothing before the opt-in is read, or when it cannot be', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.reject(new TypeError('fetch failed')));
    await open(scope, queryClient);
    expect(await screen.findByText('Matching isn’t available right now.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Turn on matching' })).toBeNull();
  });
});
