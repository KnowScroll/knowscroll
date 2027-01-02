import { Stack } from 'expo-router';
import { gatedScreens } from '../../../features/access/screen-gate';

const gatedScreen = gatedScreens('/account', true);

/** The account stack: settings pages (P01–P03, D05) push here as they are built. */
export default function AccountLayout() {
  return <Stack screenOptions={{ headerShown: false }} screenLayout={gatedScreen} />;
}
