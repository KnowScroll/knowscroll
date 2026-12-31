import type { FeatureName } from '@knowscroll/contracts';
import type { Destination } from '@knowscroll/ui';
import type { SettingsPageEntry } from '../account/settings-pages';

/**
 * A piece of the app that a feature can own: a row, a button, a group of keys, a choice, or a read the app repeats by itself.
 * A part that no feature below owns is always there.
 */
export type Part =
  | `settings:${SettingsPageEntry['id']}`
  | 'keys:universe'
  | 'keys:talk'
  | 'keys:rooms'
  | 'keys:format'
  | 'keys:video'
  | 'keys:challenge'
  | 'keys:moment'
  | 'banners:chats'
  | 'banners:invites'
  | 'share:conversation'
  | 'share:thread'
  | 'share:moment'
  | 'share:challenge'
  | 'button:your_universe'
  | 'button:visit'
  | 'button:format'
  | 'button:talk'
  | 'start:thread'
  | 'start:room'
  | 'list:reels'
  | 'read:chats'
  | 'read:threads'
  | 'read:rooms'
  | 'read:matching'
  | 'read:notices'
  | 'read:stations';

export interface FeatureParts {
  /** Stays in the bar while the feature is coming, and goes when it is hidden. */
  readonly tab?: Destination;
  /** The addresses of its screens, as `shell/route-map.test.ts` writes them. An address below one of them belongs to it too. */
  readonly screens: readonly string[];
  /** There only while the person has the feature. */
  readonly parts: readonly Part[];
}

/**
 * The one registry of feature control in the app (#1132, D-522): what goes with each feature. The lists, buttons and reads ask for
 * their own part (`shown.tsx`) and the navigators for their screens (`screen-gate.tsx`), so no screen knows a feature's name.
 */
export const FEATURE_PARTS: Readonly<Record<FeatureName, FeatureParts>> = {
  reels: {
    screens: ['/reel/[assetId]'],
    parts: ['button:format', 'keys:format', 'keys:video', 'list:reels'],
  },
  universe: {
    tab: 'universe',
    screens: ['/universe', '/visit/[handle]'],
    parts: ['button:your_universe', 'button:visit', 'keys:universe'],
  },
  talk: {
    tab: 'conversations',
    screens: ['/conversations'],
    parts: [
      'read:chats',
      'button:talk',
      'share:conversation',
      'share:challenge',
      'keys:challenge',
      'keys:talk',
      'banners:chats',
    ],
  },
  threads: {
    screens: ['/threads'],
    parts: ['read:threads', 'share:thread', 'share:moment', 'keys:moment', 'start:thread'],
  },
  rooms: {
    screens: ['/rooms', '/account/matching'],
    parts: [
      'read:rooms',
      'read:matching',
      'read:notices',
      'read:stations',
      'start:room',
      'settings:matching',
      'keys:rooms',
      'banners:invites',
    ],
  },
};

const features = Object.entries(FEATURE_PARTS) as readonly (readonly [FeatureName, FeatureParts])[];

export const featureOfPart = (part: Part): FeatureName | undefined =>
  features.find(([, { parts }]) => parts.includes(part))?.[0];

export const featureOfTab = (tab: Destination): FeatureName | undefined =>
  features.find(([, owned]) => owned.tab === tab)?.[0];

export const featureOfScreen = (address: string): FeatureName | undefined =>
  features.find(([, { screens }]) => screens.some((own) => address === own || address.startsWith(`${own}/`)))?.[0];
