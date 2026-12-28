import { appearances, defaultAppearance, type Appearance } from '@knowscroll/design-tokens';

/**
 * What a person chose for this device in Account (P01 Accessibility & playback, Notifications).
 * Device settings, not account settings: they change how this screen looks and plays, they are
 * not private data, and they survive signing out and a privacy clear.
 */
export interface DevicePreferences {
  /** Follow the system's reduce-motion setting, or always reduce motion in the app. */
  readonly motion: 'device' | 'reduce';
  /** The system's text size, or larger steps on top of it. */
  readonly textSize: 'device' | 'larger' | 'largest';
  /** Reels open with sound; off, a Reel opens muted and can be unmuted on the Reel. */
  readonly reelSound: boolean;
  /** Show the "Ready" notice over the encounter where a request was made. */
  readonly readyNotices: boolean;
  /**
   * Show a banner when someone writes to the person or mentions them while they are elsewhere in the app (D-508). Talk's own
   * marks stay either way. It replaces `mentionBanners`, which was about mentions in rooms alone: off there is off here.
   */
  readonly chatBanners: boolean;
  /** Show a banner when KnowScroll matches the person into a new room. The invitation in Talk stays either way. A switch apart from the chat banners. */
  readonly inviteBanners: boolean;
  /** On a desktop, Talk's list beside an open chat was put away (#1055). The button for it is in the chat, not in Account. */
  readonly chatListHidden: boolean;
  /** Emoji move wherever they are written. Reduced motion stops them too. */
  readonly movingEmoji: boolean;
  /** Back, Like, Save and the rest stay on the page while a Scroll is read. Off: they step back and come when they are wanted (#1109). */
  readonly keepControls: boolean;
  /** The skin tone of the hands and people in the emoji picker: 0 is the yellow one, 5 the darkest. */
  readonly emojiTone: 0 | 1 | 2 | 3 | 4 | 5;
  /** The emoji used last here, the newest first, as they stand in a message. */
  readonly lastEmoji: readonly string[];
  /**
   * Light or Dark for the whole app: the shell, Settings, Talk, rooms, sheets and the reader's
   * controls (#666). Dark is the default. It replaces D-151's Talk-only `talkTheme`, which is read
   * once to carry an earlier choice over and is never written again.
   */
  readonly appearance: Appearance;
  /** Whether this device draws the Universe's new look: a per-device trial switch, off by default. */
  readonly universeTrial: boolean;
  /** Whether this device shows a small frame-rate readout over the Universe, for checking speed: off by default. */
  readonly universeFrameRate: boolean;
}

export const defaultDevicePreferences: DevicePreferences = {
  motion: 'device',
  textSize: 'device',
  reelSound: true,
  readyNotices: true,
  chatBanners: true,
  inviteBanners: true,
  chatListHidden: false,
  movingEmoji: true,
  keepControls: false,
  emojiTone: 0,
  lastEmoji: [],
  appearance: defaultAppearance,
  universeTrial: false,
  universeFrameRate: false,
};

/** How much each text size step multiplies the system's size. */
export const textSizeFactor: Readonly<Record<DevicePreferences['textSize'], number>> = {
  device: 1,
  larger: 1.15,
  largest: 1.3,
};

/** More than one row of the picker on any screen. */
const MOST_LAST_EMOJI = 24;
const tones = [0, 1, 2, 3, 4, 5] as const;

/** These with one more that was just used, which comes first. */
export const withLastEmoji = (last: readonly string[], emoji: string): readonly string[] =>
  [emoji, ...last.filter((one) => one !== emoji)].slice(0, MOST_LAST_EMOJI);

const motionChoices: readonly DevicePreferences['motion'][] = ['device', 'reduce'];
const textSizeChoices: readonly DevicePreferences['textSize'][] = ['device', 'larger', 'largest'];

/** D-151 kept the Talk theme as `talkTheme`; its two values carry over to the two appearances. */
const appearanceFromTalkTheme: Readonly<Record<string, Appearance>> = { paper: 'light', sky: 'dark' };

function readAppearance(record: Record<string, unknown>): Appearance {
  const chosen = appearances.find((choice) => choice === record.appearance);
  if (chosen !== undefined) return chosen;
  const earlier =
    typeof record.talkTheme === 'string' && Object.hasOwn(appearanceFromTalkTheme, record.talkTheme)
      ? appearanceFromTalkTheme[record.talkTheme]
      : undefined;
  return earlier ?? defaultAppearance;
}

/**
 * Reads stored preferences. Anything missing, misspelt or of the wrong kind falls back to its
 * default, so an older or damaged value never blocks the app. A value stored before Appearance
 * existed keeps its Talk choice: Paper becomes Light and the dark sky becomes Dark; a stored
 * `appearance` always wins over a leftover `talkTheme`. The result is rebuilt field by field, so a
 * choice this version no longer has (a trial switch) is read past and gone at the next write.
 */
export function parseDevicePreferences(stored: string | null | undefined): DevicePreferences {
  if (stored === null || stored === undefined) return defaultDevicePreferences;
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return defaultDevicePreferences;
  }
  if (typeof value !== 'object' || value === null) return defaultDevicePreferences;
  const record = value as Record<string, unknown>;
  const defaults = defaultDevicePreferences;
  return {
    motion: motionChoices.find((choice) => choice === record.motion) ?? defaults.motion,
    textSize: textSizeChoices.find((choice) => choice === record.textSize) ?? defaults.textSize,
    reelSound: typeof record.reelSound === 'boolean' ? record.reelSound : defaults.reelSound,
    readyNotices: typeof record.readyNotices === 'boolean' ? record.readyNotices : defaults.readyNotices,
    chatBanners: [record.chatBanners, record.mentionBanners, defaults.chatBanners].find(
      (choice) => typeof choice === 'boolean',
    )!,
    inviteBanners: typeof record.inviteBanners === 'boolean' ? record.inviteBanners : defaults.inviteBanners,
    chatListHidden: typeof record.chatListHidden === 'boolean' ? record.chatListHidden : defaults.chatListHidden,
    movingEmoji: typeof record.movingEmoji === 'boolean' ? record.movingEmoji : defaults.movingEmoji,
    keepControls: typeof record.keepControls === 'boolean' ? record.keepControls : defaults.keepControls,
    emojiTone: tones.find((tone) => tone === record.emojiTone) ?? defaults.emojiTone,
    lastEmoji: Array.isArray(record.lastEmoji)
      ? [...new Set(record.lastEmoji.filter((emoji) => typeof emoji === 'string'))].slice(0, MOST_LAST_EMOJI)
      : defaults.lastEmoji,
    appearance: readAppearance(record),
    universeTrial: typeof record.universeTrial === 'boolean' ? record.universeTrial : defaults.universeTrial,
    universeFrameRate:
      typeof record.universeFrameRate === 'boolean' ? record.universeFrameRate : defaults.universeFrameRate,
  };
}

/**
 * Whether the stored value must be written again in today's shape: it still carries D-151's
 * `talkTheme` or has no `appearance`, so the carried-over choice becomes the only theme preference
 * on this device and no second, conflicting one is left behind.
 */
export function needsRewrite(stored: string | null | undefined): boolean {
  if (stored === null || stored === undefined) return false;
  try {
    const value: unknown = JSON.parse(stored);
    if (typeof value !== 'object' || value === null) return false;
    return 'talkTheme' in value || !('appearance' in value);
  } catch {
    return false;
  }
}
