import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { dimension, spacing } from '@knowscroll/design-tokens';
import { StateBlock, useDisplay } from '@knowscroll/ui';
import { useShows } from '../access/shown';
import { usesRail } from '../shell/app-navigation';
import type { StartSomething } from './start-something';
import { useTalkListLook } from './talk-list-look';

/**
 * Talk with nothing in it yet: real conversations only, so there is nothing to list (D-506). A person writes to a friend
 * from here, or meets readers of the same things where that can be offered. Somebody who is signed out has no friends
 * here yet, so their two ways lead to Explore and to Friends.
 */
export function EmptyTalk({ start }: { readonly start?: StartSomething | undefined }) {
  const router = useRouter();
  const { tone } = useTalkListLook();
  const railed = usesRail(useDisplay().breakpoint);
  return (
    <View style={railed ? null : styles.phone}>
      <StateBlock
        tone={tone}
        title="No chats yet"
        body={
          useShows()('start:thread')
            ? 'Share a Scroll with a friend, or read a series together in a thread.'
            : 'Share a Scroll with a friend.'
        }
        actions={
          start === undefined
            ? [
                {
                  label: 'Share something',
                  variant: 'primary',
                  role: 'link',
                  href: '/explore',
                  onPress: () => router.navigate('/explore'),
                },
                {
                  label: 'Invite a friend',
                  variant: 'default',
                  role: 'link',
                  href: '/friends',
                  onPress: () => router.push('/friends'),
                },
              ]
            : [
                { label: 'Message a friend', variant: 'primary', onPress: start.messageFriend },
                ...(start.meet === undefined
                  ? []
                  : [
                      {
                        label: 'Meet people who read what you read',
                        variant: 'default' as const,
                        icon: 'meet' as const,
                        onPress: start.meet,
                      },
                    ]),
              ]
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  /** The frame starts its body right under the header, where the list begins; these words stand lower. */
  phone: { paddingTop: dimension.stateOffsetPhone.talk - spacing[3] },
});
