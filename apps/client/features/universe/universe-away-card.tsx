import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import { space } from '@knowscroll/design-tokens';
import { Button, Text } from '@knowscroll/ui';
import { GlassSheet, SheetAction } from './glass-sheet';
import { awayTitle, markAwayShown, quietLine, readAway } from './universe-away';
import { isQuiet, type UniverseIndex } from './universe-layout';

export const AWAY_KICKER = 'While you were away';
export const AWAY_CALM = 'Their light is calm, not gone';

/**
 * "While you were away": the card a return after two weeks or more opens on. A title that says how long, one
 * line of what is true now, and, with a place the ship last landed, "Carry on where I was". A close button and Escape put it
 * away; Escape is heard here and goes no further. On the web it takes the keyboard when it opens.
 */
export function AwayCard({
  title,
  line,
  plural,
  onCarryOn,
  onClose,
}: {
  readonly title: string;
  readonly line: string;
  /** More than one star is quiet: "Their light" rather than "Its". */
  readonly plural: boolean;
  /** Present when the ship last landed somewhere still on the map. */
  readonly onCarryOn?: () => void;
  readonly onClose: () => void;
}) {
  return (
    <GlassSheet
      testID="universe-away-card"
      label={AWAY_KICKER}
      kicker={AWAY_KICKER}
      title={title}
      titleTestID="universe-away-title"
      closeTestID="universe-away-close"
      keyboard="takes"
      onClose={onClose}
    >
      <View style={styles.body}>
        <Text variant="body" color="#ffffff" testID="universe-away-line">
          {line}
        </Text>
        <Text variant="bodyS" color={space.label2}>
          {plural ? AWAY_CALM : 'Its light is calm, not gone'}
        </Text>
      </View>
      {onCarryOn === undefined ? null : (
        <SheetAction>
          <Button label="Carry on where I was" variant="space" onPress={onCarryOn} testID="universe-away-carry-on" />
        </SheetAction>
      )}
    </GlassSheet>
  );
}

/**
 * The returning card for the person's own Universe in the new look. It is read once, when the screen mounts, from the
 * `seenAt` the Universe stored (`readAway`), and is offered only when there is something true to say beyond how long it has
 * been: stars that are quiet now. Its first showing is recorded on this device (never a server), so it does not come again
 * for that return. It goes for good when it is closed, when the ship carries on, or when the person leaves the whole
 * universe; while something else is open it waits without being recorded.
 */
export function useAwayCard({
  scope,
  index,
  allowed,
  atUniverse,
  clear,
  carryOnTo,
  onCarryOn,
  onClosed,
}: {
  readonly scope: AccountScope | undefined;
  readonly index: UniverseIndex;
  /** The new look on the person's own universe, drawn in 3D: the one place the card is ever offered. */
  readonly allowed: boolean;
  /** The whole universe is in view. */
  readonly atUniverse: boolean;
  /** Nothing else is open over the map. */
  readonly clear: boolean;
  /** Where the ship last landed, when that place is still on the map: the action's place. */
  readonly carryOnTo: string | undefined;
  readonly onCarryOn: (placeId: string) => void;
  /** The card was closed by the person: the keyboard goes back to the map. */
  readonly onClosed: () => void;
}): ReactNode {
  const [away] = useState(() => (scope === undefined ? undefined : readAway(scope, Date.now())));
  const [done, setDone] = useState(false);
  const names = useMemo(() => index.systems.filter(isQuiet).map((system) => system.label), [index.systems]);
  const line = quietLine(names);
  const offered = allowed && away !== undefined && line !== undefined && !done;
  const open = offered && atUniverse && clear;
  // Leaving the whole universe puts the card away for good; only where there is a card to put away, so a screen with
  // none (the shipping look, a friend's) never renders twice for it.
  if (away !== undefined && !atUniverse && !done) setDone(true);
  useEffect(() => {
    if (open && scope !== undefined && away !== undefined) markAwayShown(scope, away, Date.now());
  }, [open, scope, away]);
  if (!open || away === undefined || line === undefined) return null;
  return (
    <AwayCard
      title={awayTitle(away.awayMs)}
      line={line}
      plural={names.length > 1}
      {...(carryOnTo === undefined
        ? {}
        : {
            onCarryOn: () => {
              setDone(true);
              onCarryOn(carryOnTo);
            },
          })}
      onClose={() => {
        setDone(true);
        onClosed();
      }}
    />
  );
}

const styles = StyleSheet.create({
  body: { gap: 2 },
});
