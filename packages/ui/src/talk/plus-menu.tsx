import { useRef, useState } from 'react';
import { Modal, Platform, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { layer, spacing, talkTiming } from '@knowscroll/design-tokens';
import { dialogHostSemantics } from '../display/semantics';
import type { IconName } from '../icons/icon-paths';
import { FadeIn, PopIn, type Spot } from '../motion';
import { Scrim } from '../overlay/bottom-sheet';
import { Departure } from '../overlay/departure';
import { useOverlayHistory } from '../overlay/overlay-history';
import { usePageInert } from '../overlay/page-inert';
import { MenuList, MenuRow } from './talk-menu';
import { useTalkTheme } from './talk-theme';

const WIDTH = 318;
/** Between the menu and the button it grew from. */
const AIR = 18;
const EDGE = spacing[3];

export interface PlusMenuRow {
  readonly icon: IconName;
  readonly label: string;
  /** One short line on what it does. */
  readonly detail: string;
  /** Runs once the menu has gone, so what it opens never stands under it. */
  readonly onPress: () => void;
  readonly testID?: string | undefined;
}

export interface PlusMenuProps {
  readonly visible: boolean;
  /** The menu's accessible name. */
  readonly label: string;
  /** Where the button that opened it stands in the window. */
  readonly from: Spot | undefined;
  readonly rows: readonly PlusMenuRow[];
  readonly onClose: () => void;
  readonly testID: string;
}

/** What a + offers (D-505): a small paper card that grows out of the button, its rows one after another. */
export function PlusMenu({ visible, label, from, rows, onClose, testID }: PlusMenuProps) {
  const theme = useTalkTheme();
  const window = useWindowDimensions();
  const [present, setPresent] = useState(visible);
  if (visible && !present) setPresent(true);
  useOverlayHistory(visible, onClose);
  usePageInert(present);
  const picked = useRef<() => void>(undefined);
  const gone = () => {
    const run = picked.current;
    picked.current = undefined;
    run?.();
  };
  const width = Math.min(WIDTH, window.width - 2 * EDGE);
  const place: ViewStyle =
    from === undefined
      ? { left: EDGE, bottom: 86 }
      : {
          left: Math.max(EDGE, Math.min(from.x, window.width - width - EDGE)),
          bottom: window.height - from.y + AIR,
        };
  return (
    <Modal
      visible={present}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
      testID={`${testID}-modal`}
      {...dialogHostSemantics(label)}
    >
      <View style={styles.window} pointerEvents={visible ? 'auto' : 'none'}>
        <Departure leaving={!visible} onGone={gone} />
        <FadeIn show={visible} style={[styles.everywhere, { backgroundColor: theme.dim }, blur]}>
          {null}
        </FadeIn>
        <Scrim clear onPress={onClose} testID={`${testID}-scrim`} />
        <PopIn
          show={visible}
          onGone={() => setPresent(false)}
          testID={testID}
          style={[styles.menu, { width, transformOrigin: 'left bottom' }, place]}
        >
          <MenuList label={label}>
            {rows.map((row, n) => (
              <FadeIn key={row.label} delay={n * talkTiming.stagger}>
                <MenuRow
                  icon={row.icon}
                  label={row.label}
                  detail={row.detail}
                  testID={row.testID}
                  onPress={() => {
                    picked.current = row.onPress;
                    onClose();
                  }}
                />
              </FadeIn>
            ))}
          </MenuList>
        </PopIn>
      </View>
    </Modal>
  );
}

/** The web blurs the chat a little under the dim; on a phone the dim alone is drawn. */
const blur = Platform.OS === 'web' ? ({ backdropFilter: 'blur(3px)' } as ViewStyle) : null;

const styles = StyleSheet.create({
  window: { flex: 1 },
  everywhere: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  menu: { position: 'absolute', zIndex: layer.sheet },
});
