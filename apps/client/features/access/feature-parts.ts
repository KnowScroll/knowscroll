import type { FeatureName } from '@knowscroll/contracts';
import { content, space } from '@knowscroll/design-tokens';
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
  | 'button:visitors'
  | 'button:format'
  | 'button:talk'
  | 'start:thread'
  | 'start:room'
  | 'list:reels'
  | 'play:reels'
  | 'keep:reels'
  | 'ask:format'
  | 'words:reel'
  | 'words:universe'
  | 'words:talk'
  | 'words:threads'
  | 'words:rooms'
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
  /** The colour its screens stand on, for the moment in which it is not known yet whether they are there. */
  readonly ground: string;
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
    ground: space.s0,
    parts: [
      'button:format',
      'keys:format',
      'keys:video',
      'list:reels',
      'play:reels',
      'keep:reels',
      'ask:format',
      'words:reel',
    ],
  },
  universe: {
    tab: 'universe',
    screens: ['/universe', '/visit/[handle]'],
    ground: space.s0,
    parts: ['button:your_universe', 'button:visit', 'button:visitors', 'keys:universe', 'words:universe'],
  },
  talk: {
    tab: 'conversations',
    screens: ['/conversations'],
    ground: space.s0,
    parts: [
      'read:chats',
      'button:talk',
      'share:conversation',
      'share:challenge',
      'keys:challenge',
      'keys:talk',
      'banners:chats',
      'words:talk',
    ],
  },
  threads: {
    screens: ['/threads'],
    ground: space.s0,
    parts: ['read:threads', 'share:thread', 'share:moment', 'keys:moment', 'start:thread', 'words:threads'],
  },
  rooms: {
    screens: ['/rooms', '/account/matching'],
    ground: content.paper,
    parts: [
      'read:rooms',
      'read:matching',
      'read:notices',
      'read:stations',
      'start:room',
      'settings:matching',
      'keys:rooms',
      'banners:invites',
      'words:rooms',
    ],
  },
};

/** The address of a route file or a navigator's route name: groups like `(tabs)`, `index` and `_layout` are not part of it. */
export const screenAddress = (route: string): string =>
  `/${route
    .split('/')
    .filter((part) => part !== '' && part !== 'index' && part !== '_layout' && !/^\(.*\)$/.test(part))
    .join('/')}`;

const features = Object.entries(FEATURE_PARTS) as readonly (readonly [FeatureName, FeatureParts])[];

export const featureOfPart = (part: Part): FeatureName | undefined =>
  features.find(([, { parts }]) => parts.includes(part))?.[0];

export const featureOfTab = (tab: Destination): FeatureName | undefined =>
  features.find(([, owned]) => owned.tab === tab)?.[0];

export const featureOfScreen = (address: string): FeatureName | undefined =>
  features.find(([, { screens }]) => screens.some((own) => address === own || address.startsWith(`${own}/`)))?.[0];
