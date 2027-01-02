import { StyleSheet, View } from 'react-native';
import { borderWidth, content, dimension, layout, radius, space, spacing, talkThemes } from '@knowscroll/design-tokens';
import { navigationContainerSemantics } from '../display/semantics';
import { Text } from '../text/text';
import { AccountButton } from './account-button';
import { DestinationItem } from './destination-item';
import { destinations, type Destination, type DestinationEntry } from './destinations';

export interface NavRailProps {
  /** The destinations this person has; all four when it is not given. */
  readonly items?: readonly DestinationEntry[];
  readonly active: Destination | null;
  readonly onSelect: (destination: Destination) => void;
  /** Tablet (600–1023): 76 px. Desktop (≥ 1024): 88 px with the K mark and the account avatar. */
  readonly size: 'tablet' | 'desktop';
  /** The space tone adds the cream hairline against the map (D02); `daylight` is pale, for Talk's light ground (D-503). */
  readonly tone?: 'paper' | 'space' | 'daylight';
  readonly unread?: boolean;
  /** Desktop only: the account avatar at the bottom of the rail. */
  readonly account?: {
    readonly onPress: () => void;
    readonly current: boolean;
    readonly initial?: string;
    readonly href?: string;
  };
  /** The address of each destination; on the web the items become real links. */
  readonly hrefFor?: (destination: Destination) => string;
  /** `dot` marks the current destination with a bold word and a yellow dot (the Universe's desktop rail, D02). */
  readonly mark?: 'accent' | 'dot';
}

/** The ink navigation rail of tablets and desktops (V01 `.tnav`, D01–D05 `.rnav`). */
export function NavRail({
  items = destinations,
  active,
  onSelect,
  size,
  tone = 'paper',
  unread = false,
  account,
  hrefFor,
  mark = 'accent',
}: NavRailProps) {
  const desktop = size === 'desktop';
  const light = tone === 'daylight';
  return (
    <View
      style={[
        styles.rail,
        { width: desktop ? layout.railDesktop : layout.railTablet, paddingVertical: desktop ? spacing[5] : spacing[7] },
        tone === 'space' ? styles.spaceEdge : light ? styles.daylight : null,
      ]}
    >
      {desktop ? (
        <View
          style={styles.mark}
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <Text variant="title" color={light ? content.accent : content.continue}>
            K
          </Text>
        </View>
      ) : null}
      <View {...navigationContainerSemantics('Primary')} style={styles.items}>
        {items.map((destination) => (
          <DestinationItem
            key={destination.id}
            id={destination.id}
            label={destination.label}
            icon={destination.icon}
            current={destination.id === active}
            unread={destination.id === 'conversations' && unread}
            showLabel
            width={desktop ? dimension.railItemDesktop.width : dimension.railItemTablet.width}
            height={desktop ? dimension.railItemDesktop.height : dimension.railItemTablet.height}
            radius={desktop ? radius.edgeTab : radius.lg}
            href={hrefFor?.(destination.id)}
            ground={light ? '#F3F6FB' : content.nav}
            onLight={light}
            onSelect={onSelect}
            mark={desktop ? mark : 'accent'}
          />
        ))}
      </View>
      {desktop && account !== undefined ? (
        <View style={styles.account}>
          <AccountButton
            onPress={account.onPress}
            href={account.href}
            current={account.current}
            initial={account.initial}
            size={40}
            surface={light ? 'light' : 'dark'}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { alignItems: 'center', backgroundColor: content.nav, gap: spacing[2], alignSelf: 'stretch' },
  spaceEdge: { borderRightWidth: borderWidth.hairline, borderRightColor: space.orbit },
  daylight: {
    backgroundColor: 'rgba(255,255,255,0.5)',
    borderRightWidth: borderWidth.hairline,
    borderRightColor: talkThemes.daylight.line,
  },
  mark: { marginBottom: spacing['3.5'] },
  items: { alignItems: 'center', gap: spacing[2] },
  account: { marginTop: 'auto' },
});
