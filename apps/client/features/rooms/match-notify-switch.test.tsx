import type * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { DisplayProvider } from '@knowscroll/ui';
import { MatchNotifySwitch } from './match-notify-switch';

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
const show = (scope: AccountScope, queryClient: QueryClient) =>
  render(
    <QueryClientProvider client={queryClient}>
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>
        <MatchNotifySwitch scope={scope} />
      </DisplayProvider>
    </QueryClientProvider>,
  );

describe('"Tell me when I’m matched" (V6_P08)', () => {
  it('says it applies to all rooms and shows the setting the server holds', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.resolve(optIn({ notifyOnMatch: true })));
    await show(scope, queryClient);
    expect(await screen.findByRole('switch', { name: 'Tell me when I’m matched into a new room' })).toBeChecked();
    expect(screen.getByText('Applies to all rooms')).toBeOnTheScreen();
  });

  it('sends only this switch, whether or not matching is on, and shows it changed', async () => {
    const { scope, queryClient, sets } = scopeOf(() => Promise.resolve(optIn({ enabled: false })));
    await show(scope, queryClient);
    await fireEvent.press(await screen.findByRole('switch', { name: 'Tell me when I’m matched into a new room' }));
    await waitFor(() => expect(sets).toEqual([{ version: 'matchmaker.v1', notifyOnMatch: false }]));
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Tell me when I’m matched into a new room' })).not.toBeChecked(),
    );
  });

  it('puts the old setting back, and says so, when the server does not take the change', async () => {
    const { scope, queryClient } = scopeOf(
      () => Promise.resolve(optIn()),
      () => Promise.reject(new TypeError('fetch failed')),
    );
    await show(scope, queryClient);
    await fireEvent.press(await screen.findByRole('switch', { name: 'Tell me when I’m matched into a new room' }));
    expect(await screen.findByText('Couldn’t save that. Nothing changed.')).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Tell me when I’m matched into a new room' })).toBeChecked();
  });

  it('draws nothing until the setting has been read, and nothing when it cannot be', async () => {
    const { scope, queryClient } = scopeOf(() => Promise.reject(new TypeError('fetch failed')));
    await show(scope, queryClient);
    await waitFor(() => expect(screen.queryByRole('switch')).toBeNull());
  });
});
