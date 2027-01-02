import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { FormatSwitch, IconButton, useDisplay, type FormatAvailability } from '@knowscroll/ui';
import { spacing } from '@knowscroll/design-tokens';
import { Shown } from '../access/shown';
import type { EncounterEntry } from './encounter-history';
import type { EncounterSession } from './encounter-session';

type Format = 'reel' | 'scroll';

/** What the switch offers for the other format: open it, watch it prepare, or ask for it. */
function formatAvailability(entry: EncounterEntry): Record<Format, FormatAvailability> {
  const availability: Record<Format, FormatAvailability> = { reel: 'requestable', scroll: 'requestable' };
  for (const variant of entry.context.variants)
    availability[variant.kind] =
      variant.status === 'ready' ? 'ready' : variant.status === 'pending' ? 'preparing' : 'requestable';
  return availability;
}

/** The Reel/Scroll switch: choosing a ready sibling opens it, a missing one opens the request sheet (E06). */
export function EncounterFormatSwitch({
  entry,
  session,
  showIcons = true,
  terse = false,
}: {
  readonly entry: EncounterEntry;
  readonly session: EncounterSession;
  readonly showIcons?: boolean;
  /** Only "Reel" and "Scroll" are drawn, for a bar with no room for their state (the reader's, on a phone). */
  readonly terse?: boolean;
}) {
  return (
    <Shown part="button:format">
      <FormatSwitch
        selected={entry.kind}
        availability={formatAvailability(entry)}
        showIcons={showIcons}
        terse={terse}
        onSelect={(to) => {
          const sibling = entry.context.variants.find((variant) => variant.kind === to);
          if (sibling?.status === 'ready') session.navigate({ mode: 'variant', to });
          else session.openRequest(to);
        }}
      />
    </Shown>
  );
}

/**
 * The top row of a Reel (E01), over the video: Your Universe at the left, the ⋯ menu, the format switch, and Next ↑ at the right for the
 * times a swipe does not work (V3 Q16, D-246). Account and settings live in the ⋯ menu.
 */
export function EncounterTopBar({
  entry,
  session,
}: {
  readonly entry: EncounterEntry;
  readonly session: EncounterSession;
}) {
  const router = useRouter();
  const { breakpoint } = useDisplay();
  const narrow = breakpoint === 'compact' || breakpoint === 'phone';
  return (
    <View style={styles.bar} pointerEvents="box-none">
      <Shown part="button:your_universe">
        <IconButton
          icon="universe"
          label="Your Universe"
          variant="onMedia"
          onPress={() => router.navigate('/universe')}
        />
      </Shown>
      <View style={styles.spacer} pointerEvents="none" />
      <IconButton icon="more" label="More options" variant="onMedia" onPress={() => session.setOverlay(true)} />
      <EncounterFormatSwitch entry={entry} session={session} showIcons={!narrow} terse={narrow} />
      <IconButton
        icon="arrowUp"
        label="Next topic"
        variant="onMedia"
        onPress={() => session.navigate({ mode: 'vertical', direction: 'next' })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  spacer: { flex: 1 },
});
