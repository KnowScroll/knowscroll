import { StyleSheet, View } from 'react-native';
import { radius } from '@knowscroll/design-tokens';
import { Drawing } from './drawing';
import { SCENES } from './scenes';

const PHONE = { width: 300, height: 600 };
const still = [
  {
    kind: 'group',
    at: { x: -55, y: -75, turn: 0, scale: 0.5 },
    shapes: SCENES.rooms({ ...PHONE, time: 1, open: 0, pull: 0 }),
  },
] as const;
const draw = () => still;

/** The door of the rooms' page, small and still. */
export default function MiniRooms() {
  return (
    <View style={styles.picture}>
      <Drawing draw={draw} running={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  picture: { flex: 1, borderRadius: radius.md, overflow: 'hidden' },
});
