import { Platform, StyleSheet, View } from 'react-native';
import {
  borderWidth,
  content,
  dimension,
  elevation,
  radius,
  space,
  spacing,
  talkThemes,
} from '@knowscroll/design-tokens';
import { useDisplay } from '../display/display';
import { navigationContainerSemantics } from '../display/semantics';
import { glassBlur } from '../talk/glass';
import { DestinationItem } from './destination-item';
import { destinations, type Destination, type DestinationEntry } from './destinations';

export interface TabBarProps {
  /** The destinations this person has; all four when it is not given. */
  readonly items?: readonly DestinationEntry[];
  /** The current destination; `null` on screens that belong to none (the account stack). */
  readonly active: Destination | null;
  readonly onSelect: (destination: Destination) => void;
  /** `paper` (ink pill) on content screens, `space` on the universe, `daylight` (white glass) on Talk's light ground. */
  readonly tone?: 'paper' | 'space' | 'daylight';
  /** Talk has something unread (a description and a dot, never a count). */
  readonly unread?: boolean;
  /** The address of each destination; on the web the items become real links. */
  readonly hrefFor?: (destination: Destination) => string;
  /** `glass` marks the current tab with the 13 % white pill of the Universe's dark bar; the others keep the cobalt pill. */
  readonly mark?: 'accent' | 'glass';
}

/**
 * The phone tab bar (NavBar.html): a floating pill, labels under icons. On compact phones
 * (≤ 360) the items are icon-only and the labels become their accessible names (V01). The pill
 * is positioned by the screen (the 96 px slot); this component draws only the pill.
 */
export function TabBar({
  items = destinations,
  active,
  onSelect,
  tone = 'paper',
  unread = false,
  hrefFor,
  mark = 'accent',
}: TabBarProps) {
  const { breakpoint } = useDisplay();
  const compact = breakpoint === 'compact';
  return (
    <View
      {...navigationContainerSemantics('Primary')}
      style={[styles.pill, compact ? styles.pillCompact : null, styles[tone], tone === 'daylight' ? glassBlur() : null]}
    >
      {items.map((destination) => (
        <DestinationItem
          key={destination.id}
          id={destination.id}
          label={destination.label}
          icon={destination.icon}
          current={destination.id === active}
          unread={destination.id === 'conversations' && unread}
          showLabel={!compact}
          width={compact ? dimension.navItemCompact.width : dimension.navItem.width}
          height={compact ? dimension.navItemCompact.height : dimension.navItem.height}
          radius={compact ? dimension.navItemCompact.radius : radius.navItem}
          href={hrefFor?.(destination.id)}
          ground={grounds[tone]}
          onLight={tone === 'daylight'}
          onSelect={onSelect}
          mark={mark}
        />
      ))}
    </View>
  );
}

/** What is behind an item, for the unread dot's cut-out ring. The glass itself is see-through, so Daylight's is its look over the sky. */
const grounds = { paper: content.nav, space: space.s1, daylight: '#F3F6FB' } as const;

const daylight = talkThemes.daylight.bar;

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignSelf: 'center',
    gap: spacing[1],
    padding: spacing['1.5'],
    borderRadius: radius.navPill,
  },
  pillCompact: { padding: dimension.navPillCompactPadding, borderRadius: radius.navPillCompact },
  paper: { backgroundColor: content.nav, boxShadow: elevation.navPaper },
  space: { backgroundColor: space.s1, boxShadow: elevation.navSpace },
  daylight: {
    // Glass only where what is behind it can be blurred. Elsewhere the rows that pass under it would be read through it.
    backgroundColor: Platform.OS === 'web' ? daylight.fill : 'rgba(255,255,255,0.95)',
    borderWidth: borderWidth.hairline,
    borderColor: daylight.edge,
    boxShadow: '0px 8px 28px 0px rgba(21,48,42,0.12)',
  },
});
