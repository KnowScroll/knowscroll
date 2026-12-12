import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { RoomInhabitant } from '@knowscroll/contracts';
import { borderWidth, content, spacing } from '@knowscroll/design-tokens';
import { Icon, Text } from '@knowscroll/ui';
import { AiLabel } from './ai-label';

/** The room's written guidelines, folded until asked for. */
export function Guidelines({ text }: { readonly text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.guidelines}>
      <Pressable role="button" aria-expanded={open} onPress={() => setOpen(!open)} style={styles.guidelinesToggle}>
        <Text variant="ui">Room guidelines</Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={18} color={content.ink} />
      </Pressable>
      {open ? (
        <Text variant="bodyS" color={content.ink2}>
          {text}
        </Text>
      ) : null}
    </View>
  );
}

/** Who the room has beside people: the labelled AI inhabitants. */
export function WhoIsHere({
  inhabitants,
  stacked,
}: {
  readonly inhabitants: readonly RoomInhabitant[];
  /** Each label above its words, for a narrow column (D04's left pane). */
  readonly stacked?: boolean;
}) {
  return (
    <View style={styles.who} role="list" accessibilityLabel="Who is here to help">
      <Text variant="monoXs" color={content.ink2}>
        Who’s here to help
      </Text>
      {inhabitants.map((entry) => (
        <View
          key={entry.residentId}
          role="listitem"
          style={[styles.whoRow, stacked === true ? styles.whoRowStacked : null]}
        >
          <AiLabel label={entry.label} />
          <Text variant="bodyS">{`${entry.name}: ${entry.blurb.charAt(0).toLowerCase()}${entry.blurb.slice(1)}`}</Text>
        </View>
      ))}
      {inhabitants.length === 0 ? null : (
        <Text variant="meta" color={content.ink2}>
          AI inhabitants are labelled and never pretend to be people.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  who: { gap: spacing[2], paddingTop: spacing[2], borderTopWidth: borderWidth.hairline, borderTopColor: content.rule },
  whoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], minHeight: 44 },
  whoRowStacked: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: spacing['0.5'],
    minHeight: 0,
    paddingVertical: spacing[1],
  },
  guidelines: { gap: spacing[1] },
  guidelinesToggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
