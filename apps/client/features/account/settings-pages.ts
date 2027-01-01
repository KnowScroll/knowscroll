import type { Href } from 'expo-router';
import type { Appearance } from '@knowscroll/design-tokens';
import type { DevicePreferences } from './device-preferences';

const appearanceLabel: Readonly<Record<Appearance, string>> = { light: 'Light', dark: 'Dark' };

/** The parts of the app that a description names. Spelled out here: the registry of parts itself reads the pages of this file. */
type NamedPart = 'words:universe' | 'play:reels';

/** One page of the settings: a row on Account, and a line in the list beside each page on a desktop. */
export interface SettingsPageEntry {
  readonly id: 'requests' | 'friends' | 'appearance' | 'notifications' | 'matching' | 'accessibility' | 'privacy';
  readonly title: string;
  /** `shows`: which parts of the app the person has, so nothing is named that is not there. */
  readonly description: (preferences: DevicePreferences, shows: (part: NamedPart) => boolean) => string;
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
    description: (_, shows) =>
      shows('words:universe')
        ? 'Who you know, and who can visit your universe'
        : 'Who you know, and what they see of you',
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
    description: (_, shows) => (shows('play:reels') ? 'Motion, text size, sound' : 'Motion, text size'),
    href: '/account/accessibility',
  },
  {
    id: 'privacy',
    title: 'Privacy & history',
    description: () => 'Recording, export, clear exploration, delete',
    href: '/account/privacy',
  },
];
