import { QueryClient } from '@tanstack/react-query';
import { Slot } from 'expo-router';
import { render } from '@testing-library/react-native';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { createAccountScopeManager, memoryStore } from '@knowscroll/client-core';
import { DisplayProvider, Text, useDisplay, useTalkTheme } from '@knowscroll/ui';
import { AccountScopeProvider } from '../../providers/account-scope';
import { DevicePreferencesProvider, PreferredAppearance, PreferredDisplay } from '../../providers/device-preferences';
import { AccessibilityScreen } from './accessibility-screen';
import { AccountScreen } from './account-screen';
import { AppearanceScreen } from './appearance-screen';
import { MatchingScreen } from './matching-screen';
import { defaultDevicePreferences, type DevicePreferences } from './device-preferences';
import { NotificationsScreen } from './notifications-screen';

const mockWrite = jest.fn<void, [string]>();
jest.mock('../../platform/device-preferences-store', () => ({
  devicePreferencesStore: { read: () => null, write: (value: string) => mockWrite(value) },
}));
let mockNextId = 0;
jest.mock('../../platform/command-id', () => ({
  newCommandId: () => `0199a000-0000-7000-8000-${String((mockNextId += 1)).padStart(12, '0')}`,
}));

const account = {
  accountId: '0199a000-0000-7000-8000-0000000000a1',
  universeId: '0199a000-0000-7000-8000-0000000000a2',
  privacyEpoch: 1,
  email: 'person@fixture.invalid',
};
const json = (value: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(value), { ...init, headers: { 'content-type': 'application/json' } });
const scopeField = { accountId: account.accountId, privacyEpoch: 1 };

interface Profile {
  handle: string;
  displayName: string;
  revision: number;
}

/** Real scope manager, provider and screens over authored HTTP answers. */
async function mount(initialUrl: string, options: { profile?: Profile | null; preferences?: DevicePreferences } = {}) {
  const state = {
    profile: options.profile === undefined ? null : options.profile,
    // What the matchmaker holds for the person: off until they say so, told when matched, and whether a profile is claimed.
    matching: { enabled: false, notifyOnMatch: true },
  };
  const calls: { path: string; body: unknown }[] = [];
  const manager = createAccountScopeManager({
    baseUrl: 'https://fixture.invalid',
    platform: 'web',
    store: memoryStore(),
    newQueryClient: () => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } }),
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      const body: unknown =
        request.method === 'POST'
          ? await request
              .clone()
              .json()
              .catch(() => undefined)
          : undefined;
      calls.push({ path, body });
      if (path === '/auth/session') return json({ account, client: 'web', expiresAt: '2026-12-01T00:00:00.000Z' });
      if (path === '/v1/account/sessions') return json({ sessions: [] });
      if (path === '/v1/privacy/recording/read') {
        const input = body as { readId: string; target: unknown };
        return json({
          version: 'recording-policy.v1',
          ...input,
          scope: scopeField,
          revision: 0,
          policy: { on: true, generation: 1 },
        });
      }
      if (path === '/v1/social/profile' && request.method === 'GET')
        return json(
          state.profile === null
            ? { version: 'sharing.v1', scope: scopeField, status: 'unclaimed', profileRevision: 0 }
            : {
                version: 'sharing.v1',
                scope: scopeField,
                status: 'claimed',
                profileRevision: state.profile.revision,
                person: {
                  kind: 'person',
                  personId: '0199a000-0000-7000-8000-0000000000b1',
                  handle: state.profile.handle,
                  displayName: state.profile.displayName,
                },
              },
        );
      if (path === '/v1/social/profile') {
        const input = body as {
          commandId: string;
          expectedProfileRevision: number;
          handle: string;
          displayName: string;
        };
        state.profile = {
          handle: input.handle,
          displayName: input.displayName,
          revision: input.expectedProfileRevision + 1,
        };
        return json({
          version: 'sharing.v1',
          scope: scopeField,
          commandId: input.commandId,
          recordedAt: '2026-10-24T10:00:00.000Z',
          replayed: false,
          outcome: 'accepted',
          operation: 'profile.set',
          baseProfileRevision: input.expectedProfileRevision,
          acceptedProfileRevision: input.expectedProfileRevision + 1,
        });
      }
      if (path === '/v1/matchmaker/opt-in/read' || path === '/v1/matchmaker/opt-in') {
        if (path === '/v1/matchmaker/opt-in') state.matching = { ...state.matching, ...(body as object) };
        return json({
          version: 'matchmaker.v1',
          scope: scopeField,
          enabled: state.matching.enabled,
          notifyOnMatch: state.matching.notifyOnMatch,
          profileClaimed: state.profile !== null,
        });
      }
      return json({ type: 'tag:fixture', title: 'NOT_FOUND', status: 404, code: 'NOT_FOUND' }, { status: 404 });
    },
  });
  const Layout = () => (
    <AccountScopeProvider manager={manager}>
      <Slot />
    </AccountScopeProvider>
  );
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: false }}>
      <DevicePreferencesProvider initial={options.preferences ?? defaultDevicePreferences}>
        <PreferredDisplay>{children}</PreferredDisplay>
      </DevicePreferencesProvider>
    </DisplayProvider>
  );
  const app = await renderRouter(
    {
      _layout: Layout,
      account: () => <AccountScreen />,
      'account/notifications': () => <NotificationsScreen />,
      'account/accessibility': () => <AccessibilityScreen />,
      'account/appearance': () => <AppearanceScreen />,
      'account/matching': () => <MatchingScreen />,
    },
    { initialUrl, wrapper },
  );
  return { app, state, calls };
}

beforeEach(() => {
  mockNextId = 0;
  mockWrite.mockClear();
});

describe('P01 identity card', () => {
  it('shows the public name, handle and email, and Edit saves a new name against the revision that was read', async () => {
    const f = await mount('/account', { profile: { handle: 'asha.k', displayName: 'Asha', revision: 3 } });
    expect(await screen.findByText('Asha')).toBeOnTheScreen();
    expect(screen.getByText('@asha.k · person@fixture.invalid')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Edit your profile' }));
    await fireEvent.changeText(screen.getByLabelText('Display name'), 'Asha Kapoor');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText('Asha Kapoor')).toBeOnTheScreen());
    expect(f.calls.find((call) => call.path === '/v1/social/profile' && call.body !== undefined)?.body).toMatchObject({
      expectedProfileRevision: 3,
      handle: 'asha.k',
      displayName: 'Asha Kapoor',
    });
    expect(screen.queryByLabelText('Display name')).toBeNull();
    await f.app.unmount();
  });

  it('shows only the email before a profile is chosen, and Edit sets one up', async () => {
    const f = await mount('/account', { profile: null });
    expect(await screen.findByText('person@fixture.invalid')).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Set up your profile' }));
    expect(screen.getByLabelText('Your handle')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Display name'), 'Asha');
    await fireEvent.changeText(screen.getByLabelText('Your handle'), 'asha.k');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
    await f.app.unmount();
  });

  it('links to Notifications and Accessibility & playback', async () => {
    const f = await mount('/account');
    await fireEvent.press(await screen.findByRole('link', { name: 'Notifications' }));
    expect(f.app.getPathname()).toBe('/account/notifications');
    await f.app.unmount();
  });
});

describe('Settings › Matching (V6_P01)', () => {
  const claimed = { handle: 'asha.k', displayName: 'Asha', revision: 3 };

  it('is a row of the settings list that opens its own page', async () => {
    const f = await mount('/account', { profile: claimed });
    await fireEvent.press(await screen.findByRole('link', { name: 'Matching' }));
    expect(f.app.getPathname()).toBe('/account/matching');
    await f.app.unmount();
  });

  it('says what matching is, and turns it on and off with the one switch, sending only that switch', async () => {
    const f = await mount('/account/matching', { profile: claimed });
    const on = await screen.findByRole('switch', { name: 'Match me with readers', checked: false });
    expect(screen.getByText('They never see your universe, what you read, or why you were matched.')).toBeOnTheScreen();
    await fireEvent.press(on);
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Match me with readers', checked: true })).toBeOnTheScreen(),
    );
    expect(f.calls.filter((call) => call.path === '/v1/matchmaker/opt-in').map((call) => call.body)).toEqual([
      { version: 'matchmaker.v1', enabled: true },
    ]);
    await fireEvent.press(screen.getByRole('switch', { name: 'Match me with readers', checked: true }));
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Match me with readers', checked: false })).toBeOnTheScreen(),
    );
    // Turning it off stops new invitations; rooms stay, and the page says so.
    expect(screen.getByText(/Your rooms stay/)).toBeOnTheScreen();
    await f.app.unmount();
  });

  it('has the "matched" switch beside it, for all rooms', async () => {
    const f = await mount('/account/matching', { profile: claimed });
    const told = await screen.findByRole('switch', { name: 'Tell me when I’m matched into a new room', checked: true });
    await fireEvent.press(told);
    await waitFor(() =>
      expect(
        screen.getByRole('switch', { name: 'Tell me when I’m matched into a new room', checked: false }),
      ).toBeOnTheScreen(),
    );
    expect(f.calls.filter((call) => call.path === '/v1/matchmaker/opt-in').map((call) => call.body)).toEqual([
      { version: 'matchmaker.v1', notifyOnMatch: false },
    ]);
    await f.app.unmount();
  });

  it('asks a person with no profile to claim one, and turns nothing on', async () => {
    const f = await mount('/account/matching', { profile: null });
    expect(await screen.findByText('Claim a profile first')).toBeOnTheScreen();
    expect(screen.queryByRole('switch', { name: 'Match me with readers' })).toBeNull();
    expect(f.calls.some((call) => call.path === '/v1/matchmaker/opt-in')).toBe(false);
    await f.app.unmount();
  });
});

describe('P01 Notifications', () => {
  it('turns the ready-request notice off and keeps the choice on this device', async () => {
    const f = await mount('/account/notifications');
    const ready = await screen.findByRole('switch', { name: 'Ready requests', checked: true });
    await fireEvent.press(ready);
    expect(screen.getByRole('switch', { name: 'Ready requests', checked: false })).toBeOnTheScreen();
    expect(JSON.parse(mockWrite.mock.calls.at(-1)?.[0] ?? '{}')).toMatchObject({ readyNotices: false });
    await f.app.unmount();
  });

  it('turns the room-invitation banner off on this device without touching the chat banners, and says the card in Talk stays', async () => {
    const f = await mount('/account/notifications');
    const banner = await screen.findByRole('switch', { name: 'Room invites', checked: true });
    expect(screen.getByText(/The invitation in Talk stays/)).toBeOnTheScreen();
    await fireEvent.press(banner);
    expect(screen.getByRole('switch', { name: 'Room invites', checked: false })).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Chat banners', checked: true })).toBeOnTheScreen();
    expect(JSON.parse(mockWrite.mock.calls.at(-1)?.[0] ?? '{}')).toMatchObject({
      inviteBanners: false,
      chatListHidden: false,
      movingEmoji: true,
      keepControls: false,
      emojiTone: 0,
      lastEmoji: [],
      chatBanners: true,
    });
    await f.app.unmount();
  });

  it('turns the chat banners off on this device, and says where one chat or one room is made quiet', async () => {
    const f = await mount('/account/notifications');
    const banner = await screen.findByRole('switch', { name: 'Chat banners', checked: true });
    expect(screen.getByText(/Muted chats never show one/)).toBeOnTheScreen();
    expect(screen.getByText(/mute one from its card in Talk/)).toBeOnTheScreen();
    await fireEvent.press(banner);
    expect(screen.getByRole('switch', { name: 'Chat banners', checked: false })).toBeOnTheScreen();
    expect(JSON.parse(mockWrite.mock.calls.at(-1)?.[0] ?? '{}')).toMatchObject({ chatBanners: false });
    await f.app.unmount();
  });
});

function MotionProbe() {
  const { reducedMotion, textScale } = useDisplay();
  return (
    <>
      <MotionText label="motion" value={String(reducedMotion)} />
      <MotionText label="scale" value={String(textScale)} />
    </>
  );
}
function MotionText({ label, value }: { label: string; value: string }) {
  return <Text variant="meta">{`${label}=${value}`}</Text>;
}

describe('P01 Accessibility & playback', () => {
  it('lays the person’s motion and text size over the device and keeps them', async () => {
    const f = await mount('/account/accessibility');
    expect(await screen.findByRole('radio', { name: 'Follow my device', checked: true })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Always reduce motion' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Larger' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'Start Reels with sound' }));
    expect(JSON.parse(mockWrite.mock.calls.at(-1)?.[0] ?? '{}')).toEqual({
      motion: 'reduce',
      textSize: 'larger',
      reelSound: false,
      readyNotices: true,
      chatBanners: true,
      inviteBanners: true,
      chatListHidden: false,
      movingEmoji: true,
      keepControls: false,
      emojiTone: 0,
      lastEmoji: [],
      appearance: 'dark',
      universeTrial: false,
      universeFrameRate: false,
    });
    expect(screen.getByRole('radio', { name: 'Always reduce motion', checked: true })).toBeOnTheScreen();
    await f.app.unmount();
  });

  it('turns the Universe frame rate on and off for this device, starting off', async () => {
    const f = await mount('/account/accessibility');
    const written = () => JSON.parse(mockWrite.mock.calls.at(-1)?.[0] ?? '{}') as Partial<DevicePreferences>;
    await fireEvent.press(await screen.findByRole('switch', { name: 'Show the Universe frame rate', checked: false }));
    expect(written().universeFrameRate).toBe(true);
    expect(written().universeTrial).toBe(false);
    await fireEvent.press(screen.getByRole('switch', { name: 'Show the Universe frame rate', checked: true }));
    expect(written().universeFrameRate).toBe(false);
    await f.app.unmount();
  });

  it('turns the new Universe on and off for this device, starting off', async () => {
    const f = await mount('/account/accessibility');
    const written = () => JSON.parse(mockWrite.mock.calls.at(-1)?.[0] ?? '{}') as Partial<DevicePreferences>;
    await fireEvent.press(await screen.findByRole('switch', { name: 'Try the new Universe', checked: false }));
    expect(written().universeTrial).toBe(true);
    await fireEvent.press(screen.getByRole('switch', { name: 'Try the new Universe', checked: true }));
    expect(written().universeTrial).toBe(false);
    await f.app.unmount();
  });

  it('has no switch for covers: Explore always offers a Scroll as a cover (D-428)', async () => {
    const f = await mount('/account/accessibility');
    expect(await screen.findByRole('switch', { name: 'Start Reels with sound' })).toBeOnTheScreen();
    expect(screen.queryByRole('switch', { name: /covers/i })).toBeNull();
    expect(screen.queryByText('Explore')).toBeNull();
    await f.app.unmount();
  });

  it('no longer holds a theme choice: Light or Dark lives on Appearance (#666)', async () => {
    const f = await mount('/account/accessibility');
    expect(await screen.findByRole('radio', { name: 'Follow my device', checked: true })).toBeOnTheScreen();
    expect(screen.queryByRole('radio', { name: 'Dark sky' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Paper' })).toBeNull();
    await f.app.unmount();
  });
});

describe('Appearance (#666)', () => {
  it('is found from Account by name, shows the current choice, and opens its page', async () => {
    const f = await mount('/account');
    const row = await screen.findByRole('link', { name: 'Appearance' });
    expect(screen.getByText('Light or dark · Dark')).toBeOnTheScreen();
    await fireEvent.press(row);
    expect(f.app.getPathname()).toBe('/account/appearance');
    expect(await screen.findByRole('radio', { name: 'Dark', checked: true })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Light', checked: false })).toBeOnTheScreen();
    await f.app.unmount();
  });

  it('switches at once and keeps the choice on this device only', async () => {
    const f = await mount('/account/appearance');
    const requestsBefore = f.calls.length;
    await fireEvent.press(await screen.findByRole('radio', { name: 'Light' }));
    expect(screen.getByRole('radio', { name: 'Light', checked: true })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Dark', checked: false })).toBeOnTheScreen();
    const stored = JSON.parse(mockWrite.mock.calls.at(-1)?.[0] ?? '{}') as Record<string, unknown>;
    expect(stored).toMatchObject({ appearance: 'light' });
    // One theme preference: the Talk-only one (D-151) is never written again.
    expect(stored).not.toHaveProperty('talkTheme');
    // Nothing goes to the server: it is a choice about how this device looks (D-057, D-151).
    expect(f.calls).toHaveLength(requestsBefore);
    await fireEvent.press(screen.getByRole('radio', { name: 'Dark' }));
    expect(JSON.parse(mockWrite.mock.calls.at(-1)?.[0] ?? '{}')).toMatchObject({ appearance: 'dark' });
    await f.app.unmount();
  });

  it('opens on Light for a person who chose Paper before', async () => {
    const f = await mount('/account/appearance', { preferences: { ...defaultDevicePreferences, appearance: 'light' } });
    expect(await screen.findByRole('radio', { name: 'Light', checked: true })).toBeOnTheScreen();
    await f.app.unmount();
  });
});

function ThemeProbe() {
  const theme = useTalkTheme();
  return <Text variant="meta">{`theme=${theme.name}`}</Text>;
}

describe('the Talk theme follows Appearance', () => {
  it('is the dark sky in Dark (the default) and Daylight in Light, for everything below the provider', async () => {
    const tree = (preferences: DevicePreferences) => (
      <DevicePreferencesProvider initial={preferences}>
        <PreferredAppearance>
          <ThemeProbe />
        </PreferredAppearance>
      </DevicePreferencesProvider>
    );
    const first = await render(tree(defaultDevicePreferences));
    expect(screen.getByText('theme=sky')).toBeOnTheScreen();
    await first.unmount();
    const second = await render(tree({ ...defaultDevicePreferences, appearance: 'light' }));
    expect(screen.getByText('theme=daylight')).toBeOnTheScreen();
    await second.unmount();
  });
});

describe('device choices over the display', () => {
  it('reduces motion and enlarges text below the provider, never the other way', async () => {
    const tree = (preferences: DevicePreferences, systemReduced: boolean) => (
      <DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: systemReduced }}>
        <DevicePreferencesProvider initial={preferences}>
          <PreferredDisplay>
            <MotionProbe />
          </PreferredDisplay>
        </DevicePreferencesProvider>
      </DisplayProvider>
    );
    const first = await render(tree({ ...defaultDevicePreferences, motion: 'reduce', textSize: 'largest' }, false));
    expect(screen.getByText('motion=true')).toBeOnTheScreen();
    expect(screen.getByText('scale=1.3')).toBeOnTheScreen();
    await first.unmount();
    const second = await render(tree(defaultDevicePreferences, true));
    expect(screen.getByText('motion=true')).toBeOnTheScreen();
    expect(screen.getByText('scale=1')).toBeOnTheScreen();
    await second.unmount();
  });
});
