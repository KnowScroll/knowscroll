import Tabs from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { destinations, useDisplay } from '@knowscroll/ui';
import { AppNavigation, railWidth, usesRail } from '../../features/shell/app-navigation';
import { gatedScreens } from '../../features/access/screen-gate';

const gatedScreen = gatedScreens('', true);

/**
 * The four destinations (D-006 c): Explore · Universe · Talk · Keep, with the account stack as a
 * fifth route that has no tab and is reached from the avatar (`href: null` would make it
 * unreachable in this Expo Router version). Each tab keeps its own state; Back follows the
 * person's own history across tabs.
 *
 * The bar always follows the screens in the document, so keyboard and screen-reader order is top
 * bar → content → navigation (V01): the phone pill floats over the bottom, and on tablets and
 * desktops the rail is placed over a left margin the screens leave free.
 */
export default function TabsLayout() {
  const { breakpoint } = useDisplay();
  const insets = useSafeAreaInsets();
  const railed = usesRail(breakpoint);
  return (
    <Tabs
      backBehavior="history"
      screenLayout={gatedScreen}
      tabBar={(props) => <AppNavigation {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarPosition: railed ? 'right' : 'bottom',
        sceneStyle: railed ? { marginLeft: railWidth(breakpoint) + insets.left } : undefined,
      }}
    >
      {destinations.map(({ id, label }) => (
        <Tabs.Screen key={id} name={id} options={{ title: label }} />
      ))}
      {/* Not a tab: the bar draws only the four destinations; the avatar opens this route. */}
      <Tabs.Screen name="account" options={{ title: 'You' }} />
    </Tabs>
  );
}
