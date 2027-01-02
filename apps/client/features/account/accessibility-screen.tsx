import { View } from 'react-native';
import { content, spacing } from '@knowscroll/design-tokens';
import { SwitchRow, Text } from '@knowscroll/ui';
import { useDevicePreferences } from '../../providers/device-preferences';
import { Shown, useShows } from '../access/shown';
import { RadioRow } from '../visibility/choice-rows';
import type { DevicePreferences } from './device-preferences';
import { SettingsLabel } from './settings-parts';
import { SettingsPage } from './settings-page';
import { accessibilityTitle } from './settings-pages';

const MOTION_CHOICES: readonly {
  readonly value: DevicePreferences['motion'];
  readonly label: string;
  readonly description: string;
}[] = [
  { value: 'device', label: 'Follow my device', description: 'Motion is reduced when your device asks for it.' },
  {
    value: 'reduce',
    label: 'Always reduce motion',
    description: 'No animation: everything shows its final state.',
  },
];

const TEXT_SIZE_CHOICES: readonly {
  readonly value: DevicePreferences['textSize'];
  readonly label: string;
  readonly description: string;
}[] = [
  { value: 'device', label: 'My device size', description: 'Uses your device or browser size, up to 200%.' },
  { value: 'larger', label: 'Larger', description: 'A little larger than your device size.' },
  { value: 'largest', label: 'Largest', description: 'Larger again. Layouts stack sooner.' },
];

/**
 * `/account/accessibility` (P01): how this device moves, reads and plays. The choices change the
 * app at once and are kept on this device: motion and text size lay over the device's own
 * settings, and a Reel opens with or without sound. Light or Dark lives on its own page, Appearance
 * (#666), which replaced the Talk choice D-151 kept here.
 */
export function AccessibilityScreen() {
  const { preferences, update } = useDevicePreferences();
  const shows = useShows();
  return (
    <SettingsPage title={accessibilityTitle(shows)} current="accessibility">
      <Text variant="body">Follows your device by default. Changes apply at once.</Text>
      <SettingsLabel>Motion</SettingsLabel>
      <View role="radiogroup" aria-label="Motion" style={{ gap: spacing[2] }}>
        {MOTION_CHOICES.map((choice) => (
          <RadioRow
            key={choice.value}
            label={choice.label}
            description={
              choice.value === 'reduce' && shows('words:universe')
                ? 'No animation in the universe. Formation shows its final state.'
                : choice.description
            }
            checked={preferences.motion === choice.value}
            onPress={() => update({ motion: choice.value })}
          />
        ))}
      </View>
      <SwitchRow
        label="Moving emoji"
        description="Off: emoji stand still everywhere. With reduced motion they always do."
        on={preferences.movingEmoji}
        onChange={(movingEmoji) => update({ movingEmoji })}
      />
      <SettingsLabel>Controls</SettingsLabel>
      <SwitchRow
        label="Keep controls on the page"
        description="Off: Back, Like, Save and the rest step back while you read a Scroll, and come when you tap or scroll back."
        on={preferences.keepControls}
        onChange={(keepControls) => update({ keepControls })}
      />
      <SettingsLabel>Text size</SettingsLabel>
      <View role="radiogroup" aria-label="Text size" style={{ gap: spacing[2] }}>
        {TEXT_SIZE_CHOICES.map((choice) => (
          <RadioRow
            key={choice.value}
            label={choice.label}
            description={choice.description}
            checked={preferences.textSize === choice.value}
            onPress={() => update({ textSize: choice.value })}
          />
        ))}
      </View>
      <Text variant="body" style={{ paddingTop: spacing[2] }}>
        This line is the size you chose.
      </Text>
      <Shown part="play:reels">
        <SettingsLabel>Playback</SettingsLabel>
        <SwitchRow
          label="Start Reels with sound"
          description="Off: Reels open muted. Unmute on any Reel."
          on={preferences.reelSound}
          onChange={(reelSound) => update({ reelSound })}
        />
      </Shown>
      <Shown part="words:universe">
        <SettingsLabel>Universe</SettingsLabel>
        <SwitchRow
          label="Try the new Universe"
          description="A test of the Universe's new look. It may be slow or unfinished."
          on={preferences.universeTrial}
          onChange={(universeTrial) => update({ universeTrial })}
        />
        <SwitchRow
          label="Show the Universe frame rate"
          description="A small figure over the Universe, for checking speed."
          on={preferences.universeFrameRate}
          onChange={(universeFrameRate) => update({ universeFrameRate })}
        />
      </Shown>
      <Text variant="meta" color={content.ink2} style={{ paddingTop: spacing[4] }}>
        These choices are kept on this device.
      </Text>
      <SettingsLabel>Emoji credits</SettingsLabel>
      <Text variant="meta" color={content.ink2} testID="emoji-credits">
        Moving emoji: Noto animated emoji by Google, CC BY 4.0, made smaller by us. Blobs: Blob Emoji (blobs.gg), Apache
        2.0. Parrot: Geiger Powell. Names and groups: Emojibase, MIT.
      </Text>
    </SettingsPage>
  );
}
