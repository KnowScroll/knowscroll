import type { Href } from 'expo-router';
import type { Appearance } from '@knowscroll/design-tokens';
import type { DevicePreferences } from './device-preferences';

const appearanceLabel: Readonly<Record<Appearance, string>> = { light: 'Light', dark: 'Dark' };

/** One page of the settings: a row on Account, and a line in the list beside each page on a desktop. */
export interface SettingsPageEntry {
  readonly id: 'requests' | 'friends' | 'appearance' | 'notifications' | 'matching' | 'accessibility' | 'privacy';
  readonly title: string;
  readonly description: (preferences: DevicePreferences) => string;
  readonly href: Href;
}

/** The pages of the settings, in the order the design draws them (D05 `.sn`). Both lists are drawn from this one. */
export const SETTINGS_PAGES: readonly SettingsPageEntry[] = [
  {
    id: 'requests',
    title: 'Your requests',
    description: () => 'What you asked KnowScroll to make',
    href: '/account/requests',
  },
  {
    id: 'friends',
    title: 'Friends & visibility',
    description: () => 'Who you know, and who can visit your universe',
    href: '/friends',
  },
  {
    id: 'appearance',
    title: 'Appearance',
    description: ({ appearance }) => `Light or dark · ${appearanceLabel[appearance]}`,
    href: '/account/appearance',
  },
  {
    id: 'notifications',
    title: 'Notifications',
    description: () => 'What KnowScroll tells you about',
    href: '/account/notifications',
  },
  { id: 'matching', title: 'Matching', description: () => 'Meet readers in small rooms', href: '/account/matching' },
  {
    id: 'accessibility',
    title: 'Accessibility & playback',
    description: () => 'Motion, text size, sound',
    href: '/account/accessibility',
  },
  {
    id: 'privacy',
    title: 'Privacy & history',
    description: () => 'Recording, export, clear exploration, delete',
    href: '/account/privacy',
  },
];
