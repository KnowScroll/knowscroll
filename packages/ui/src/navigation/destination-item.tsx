import { useId } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { content, dimension, overlay, space, spacing, talkThemes } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { linkPress } from '../display/link';
import { describedByElement, descriptionSemantics, destinationSemantics } from '../display/semantics';
import { Icon } from '../icons/icon';
import { Text } from '../text/text';
import { unreadDescription, type Destination } from './destinations';

export interface DestinationItemProps {
  readonly id: Destination;
  readonly label: string;
  readonly icon: Parameters<typeof Icon>[0]['name'];
  readonly current: boolean;
  readonly unread: boolean;
  readonly showLabel: boolean;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  /** The address (on the web a real `<a href>`, so Enter and open-in-new-tab work). */
  readonly href?: string;
  /** Colour behind the item, for the unread dot's cut-out ring. */
  readonly ground: string;
  readonly onSelect: (id: Destination) => void;
  /** The bar is light (Talk's Daylight): its words are ink and its focus ring cobalt. */
  readonly onLight?: boolean;
  /**
   * How the current destination is marked. `accent` is the cobalt pill; `glass` the 13 % white pill of the
   * Universe's dark bar; `dot` a bold word with a yellow dot under it (the Universe's desktop rail, D02).
   */
  readonly mark?: 'accent' | 'glass' | 'dot';
}

/**
 * One destination in the tab bar or the rail. The accessible name is always the plain label
 * ("Talk"); unread is a separate description, never part of the name (D-006 n). Visually it is
 * the export's "Talk •", or a cream dot on the icon where labels are hidden (never yellow, which
 * means continuation only).
 */
export function DestinationItem({
  id,
  label,
  icon,
  current,
  unread,
  showLabel,
  width,
  height,
  radius,
  href,
  ground,
  onSelect,
  onLight = false,
  mark = 'accent',
}: DestinationItemProps) {
  const focus = useFocusRing(onLight ? 'onLight' : 'onDark');
  const descriptionId = `ks-unread-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const quiet = onLight ? talkThemes.daylight.textQuiet : overlay.onDarkMuted;
  const foreground = current ? (mark === 'accent' ? content.onAccent : space.label) : quiet;
  return (
    <Pressable
      {...focus.props}
      {...destinationSemantics(current, href !== undefined)}
      {...descriptionSemantics(unread ? unreadDescription : undefined, descriptionId)}
      accessibilityLabel={label}
      {...linkPress({ href, onNavigate: () => onSelect(id) })}
      testID={`destination-${id}`}
      style={() => {
        const frame: ViewStyle[] = [styles.item, { width, minHeight: height, borderRadius: radius }];
        if (current) frame.push(mark === 'glass' ? styles.glass : mark === 'dot' ? styles.dotted : styles.current);
        if (focus.style !== undefined) frame.push(focus.style);
        return frame;
      }}
    >
      <View>
        <Icon name={icon} size={22} color={foreground} />
        {unread && !showLabel ? (
          <View
            testID={`destination-${id}-unread`}
            style={[
              styles.dot,
              { backgroundColor: foreground, borderColor: current && mark === 'accent' ? content.accent : ground },
            ]}
          />
        ) : null}
      </View>
      {showLabel ? (
        <Text
          variant="uiLabel"
          color={foreground}
          align="center"
          numberOfLines={1}
          style={current && mark === 'dot' ? styles.bold : null}
        >
          {unread ? `${label} •` : label}
        </Text>
      ) : null}
      {current && mark === 'dot' ? <View aria-hidden style={styles.currentDot} /> : null}
      {unread && describedByElement ? (
        <View nativeID={descriptionId} style={styles.hidden}>
          <Text variant="uiLabel">{unreadDescription}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: { alignItems: 'center', justifyContent: 'center', gap: spacing[1], cursor: 'pointer' as const },
  current: { backgroundColor: content.accent },
  glass: { backgroundColor: 'rgba(255,255,255,0.13)' },
  dotted: { gap: 3 },
  bold: { fontWeight: '800' },
  currentDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: space.focus },
  dot: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: dimension.unreadDot,
    height: dimension.unreadDot,
    borderRadius: dimension.unreadDot / 2,
    borderWidth: 2,
  },
  hidden: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
