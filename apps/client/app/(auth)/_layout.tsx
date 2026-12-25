import { Stack } from 'expo-router';
import { screenLoadLayout } from '../../platform/screen-load-boundary';

/** Sign-in and recovery (A01–A02, S1.3 #226): welcome, email form, link sent, redeem, recover. */
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} screenLayout={screenLoadLayout} />;
}
