import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { borderWidth, content, dimension, radius } from '@knowscroll/design-tokens';
import { Icon, StateBlock, Text } from '@knowscroll/ui';
import { useFormatWords } from '../access/shown';
import { ScreenFrame } from '../shell/screen-frame';

/** S01's empty tile: a dashed 72 px square with the Keep bookmark. */
export function KeepTile() {
  return (
    <View style={styles.tile}>
      <Icon name="keep" size={32} strokeWidth={1.8} />
    </View>
  );
}

/** S01 "Empty · first visit, nothing kept". The only action is the way to something to keep. */
export function EmptyKeepScreen() {
  const router = useRouter();
  const formats = useFormatWords();
  return (
    <ScreenFrame tone="paper" title="Keep">
      <StateBlock
        illustration={<KeepTile />}
        title="Nothing kept yet"
        body={
          <>
            Tap{' '}
            <Text variant="body" color={content.ink} style={styles.emphasis}>
              Save
            </Text>{' '}
            on any {formats} and it lands here, with your place kept.
          </>
        }
        actions={[
          {
            label: 'Go to Explore',
            variant: 'primary',
            role: 'link',
            href: '/explore',
            onPress: () => router.navigate('/explore'),
          },
        ]}
      />
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: dimension.stateTile,
    height: dimension.stateTile,
    borderRadius: radius.panel,
    borderWidth: borderWidth.regular,
    borderStyle: 'dashed',
    borderColor: content.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emphasis: { fontWeight: '700' },
});
