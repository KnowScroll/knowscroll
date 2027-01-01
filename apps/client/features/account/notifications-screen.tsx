import { View } from 'react-native';
import { content, spacing } from '@knowscroll/design-tokens';
import { SwitchRow, Text } from '@knowscroll/ui';
import { useDevicePreferences } from '../../providers/device-preferences';
import { Shown, useShows } from '../access/shown';
import { SettingsLabel } from './settings-parts';
import { SettingsPage } from './settings-page';

/**
 * `/account/notifications` (P01): the notices KnowScroll shows inside the app. Only things a person
 * asked for appear here; there are no streak or "you missed" reminders to turn off, and no
 * push notifications yet. The choice is kept on this device.
 */
export function NotificationsScreen() {
  const { preferences, update } = useDevicePreferences();
  const shows = useShows();
  return (
    <SettingsPage title="Notifications" current="notifications">
      <Text variant="body">
        {shows('words:talk')
          ? 'Only things you asked for or people said, shown in the app.'
          : 'Only things you asked for, shown in the app.'}
      </Text>
      <SettingsLabel>Notify me</SettingsLabel>
      <SwitchRow
        label="Ready requests"
        description={`A ${shows('words:reel') ? 'Scroll or Reel' : 'Scroll'} you asked for is ready. It is still waiting in Keep if you turn this off.`}
        on={preferences.readyNotices}
        onChange={(readyNotices) => update({ readyNotices })}
      />
      <Shown part="banners:chats">
        <SwitchRow
          label="Chat banners"
          description="A banner when someone writes to you or mentions you while you’re elsewhere in the app. Muted chats never show one."
          on={preferences.chatBanners}
          onChange={(chatBanners) => update({ chatBanners })}
        />
      </Shown>
      <Shown part="banners:invites">
        <SwitchRow
          label="Room invites"
          description="KnowScroll matches you into a new room. The invitation in Talk stays if you turn this off."
          on={preferences.inviteBanners}
          onChange={(inviteBanners) => update({ inviteBanners })}
        />
      </Shown>
      <View style={{ paddingTop: spacing[4], gap: spacing[2] }}>
        <Shown part="banners:chats">
          <Text variant="meta" color={content.ink2}>
            Messages follow each conversation: mute one from its card in Talk.
            <Shown part="banners:invites"> A room has its own Notifications choice in its menu.</Shown>
          </Text>
        </Shown>
        <Text variant="meta" color={content.ink2}>
          We never send streak or "you missed" reminders. This choice is kept on this device.
        </Text>
      </View>
    </SettingsPage>
  );
}
