import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { content } from '@knowscroll/design-tokens';
import { DisplayRoot } from '@knowscroll/ui';
import { AccountAccessProvider } from '../providers/account-access';
import { AccountScopeProvider } from '../providers/account-scope';
import { gatedScreens } from '../features/access/screen-gate';
import { BannerHost } from '../features/notices/banner-host';
import { parseDevicePreferences } from '../features/account/device-preferences';
import { paintAppearance } from '../platform/appearance-page';
import { PageSafeArea } from '../platform/page-safe-area';
import { preloadScreens } from '../platform/screen-preload';
import { devicePreferencesStore } from '../platform/device-preferences-store';
import { DevicePreferencesProvider, PreferredAppearance, PreferredDisplay } from '../providers/device-preferences';
import { AppEmoji } from '../providers/emoji';
import { fontFamilies } from '../theme/fonts';
import { registerPictureFonts } from '../theme/picture-fonts';

// The web page takes the stored appearance while the fonts load, so a Dark page never shows Light first.
paintAppearance(parseDevicePreferences(devicePreferencesStore.read()).appearance);
// The picture styles' fonts are loaded by the picture engine when a style needs them, not here: this only says how.
registerPictureFonts();

/**
 * What the navigator draws under a page. On the web a page's code is asked for the first time the page is opened, and until it
 * is there this is all a person sees: the app's own page colour, and not the navigator's light grey (in Dark it was a flash).
 */
const gatedScreen = gatedScreens('', false);
const navigation = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: content.paper } };

/**
 * Root layout: nothing renders until the bundled fonts are loaded, so text never reflows. The
 * display (window, text size, reduce motion) is read once here for every component, with the
 * person's own device choices laid over it (Account: Accessibility & playback), and the Appearance
 * they chose (Light or Dark, Account: Appearance, #666) is applied once for the whole app. The
 * AccountScope (#226) reads the session once, then gives the tree the query client of the
 * signed-in scope (one per account and privacy epoch) or of the signed-out period, and remounts
 * the tree when that changes, so no state of one account survives into another. The made-to-order switch (D-436) is not read
 * here: only a screen that can show a way into those features reads it (`providers/made-to-order.tsx`).
 * On the web the page's real safe-area insets are given to every screen (`platform/page-safe-area.web.tsx`): the page is
 * drawn edge to edge (`viewport-fit=cover`) and Expo Router's own web provider says zero.
 */
export default function RootLayout() {
  const [loaded, error] = useFonts(fontFamilies);
  const painted = loaded || error !== null;
  // Once the first screen is drawn, the code of the others is fetched while the browser is idle (web only).
  useEffect(() => (painted ? preloadScreens() : undefined), [painted]);
  if (!painted) return null;
  return (
    <PageSafeArea>
      <DisplayRoot>
        <DevicePreferencesProvider>
          <PreferredDisplay>
            <AppEmoji>
              <PreferredAppearance>
                <AccountScopeProvider>
                  <AccountAccessProvider>
                    <StatusBar style="auto" />
                    <ThemeProvider value={navigation}>
                      <Stack screenOptions={{ headerShown: false }} screenLayout={gatedScreen} />
                    </ThemeProvider>
                    <BannerHost />
                  </AccountAccessProvider>
                </AccountScopeProvider>
              </PreferredAppearance>
            </AppEmoji>
          </PreferredDisplay>
        </DevicePreferencesProvider>
      </DisplayRoot>
    </PageSafeArea>
  );
}
