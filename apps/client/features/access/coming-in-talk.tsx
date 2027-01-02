import { lazy, Suspense } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { radius, space, spacing } from '@knowscroll/design-tokens';
import { Text, useFocusRing } from '@knowscroll/ui';
import { useAccountAccess } from '../../providers/account-access';
import { useTalkListLook } from '../conversations/talk-list-look';
import { COMING_WORDS, ROOMS_CARD_LINE } from './coming/coming-words';
import { loadMiniRooms } from './load-closed-screen';

const MiniRooms = lazy(loadMiniRooms);

/** What is on its way in Talk, under its list: a card that opens the page of rooms, and one quiet line for threads (D-522). */
export function ComingInTalk() {
  const access = useAccountAccess();
  const { quiet } = useTalkListLook();
  if (access.status !== 'known') return null;
  const { rooms, threads } = access.features;
  return (
    <>
      {rooms === 'coming' ? <RoomsCard /> : null}
      {threads === 'coming' ? (
        <Text variant="rowLine" color={quiet} style={styles.quiet} testID="threads-coming">
          {`${COMING_WORDS.threads.title}.`}
        </Text>
      ) : null}
    </>
  );
}

function RoomsCard() {
  const router = useRouter();
  const focus = useFocusRing('onDark');
  return (
    <Pressable
      {...focus.props}
      role="link"
      onPress={() => router.push('/rooms')}
      style={[styles.card, focus.style]}
      testID="rooms-coming"
    >
      <View style={styles.picture}>
        <Suspense fallback={null}>
          <MiniRooms />
        </Suspense>
      </View>
      <View style={styles.words}>
        <Text variant="rowTitle" color={space.label}>
          {COMING_WORDS.rooms.title}
        </Text>
        <Text variant="rowLine" color={space.label2}>
          {ROOMS_CARD_LINE}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    marginTop: spacing[4],
    padding: spacing[3],
    borderRadius: radius.lg,
    backgroundColor: '#101a3c',
  },
  picture: { width: 64, height: 64 },
  words: { flex: 1, minWidth: 0 },
  quiet: { marginTop: spacing[4] },
});
