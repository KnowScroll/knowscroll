import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { movedOn, type MovedOn } from '@knowscroll/client-core';
import type { ThreadPlace } from '@knowscroll/contracts';
import { borderWidth, radius, spacing } from '@knowscroll/design-tokens';
import { glassBlur, PopIn, Text, useTalkTheme } from '@knowscroll/ui';
import { useToldToVoiceOver } from '../../platform/told-to-voice-over';
import { PersonAvatar } from '../conversations/person-avatar';

/** How long the line stays. */
const STAYS_MS = 3000;
const FACE = 24;

/**
 * A friend who moved on to a later part just now (D-509). `told` is whether the thread is in front and knows the places:
 * what is read first, and what changed behind another screen, is no news.
 */
export function useMovedOn(places: readonly ThreadPlace[], told: boolean): MovedOn | undefined {
  const [seen, setSeen] = useState({ places, told });
  const [moved, setMoved] = useState<MovedOn>();
  if (seen.places !== places || seen.told !== told) {
    setSeen({ places, told });
    const news = seen.told && told ? movedOn(seen.places, places) : undefined;
    if (news !== undefined) setMoved(news);
  }
  useEffect(() => {
    if (moved === undefined) return undefined;
    const over = setTimeout(() => setMoved(undefined), STAYS_MS);
    return () => clearTimeout(over);
  }, [moved]);
  return moved;
}

/**
 * The line under the header that says so: "Ravi Menon moved on to Part 3". It is said once and kept nowhere, so there is
 * nothing to find between the messages later. `top` is where it stands.
 */
export function LiveLine({ moved, top }: { readonly moved: MovedOn | undefined; readonly top: number }) {
  const theme = useTalkTheme();
  /** What it says while it leaves. */
  const [last, setLast] = useState(moved);
  if (moved !== undefined && moved !== last) setLast(moved);
  useToldToVoiceOver(moved?.words);
  return (
    <View role="status" accessibilityLiveRegion="polite" style={[styles.place, { top }]} testID="live-line">
      {last === undefined ? null : (
        <PopIn
          key={last.words}
          show={moved !== undefined}
          style={[styles.line, { backgroundColor: theme.bar.fill, borderColor: theme.bar.edge }, glassBlur()]}
        >
          <View aria-hidden style={styles.faces}>
            {last.people.slice(0, 2).map((person, index) => (
              <View key={person.personId} style={index === 0 ? null : styles.next}>
                <PersonAvatar person={person} size={FACE} />
              </View>
            ))}
          </View>
          <Text variant="uiS" color={theme.bar.text} style={styles.words}>
            {last.words}
          </Text>
        </PopIn>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: spacing[3], right: spacing[3], alignItems: 'center', pointerEvents: 'none' },
  line: {
    minHeight: 36,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['1.5'],
    paddingVertical: 5,
    paddingLeft: 6,
    paddingRight: spacing['3.5'],
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
  },
  faces: { flexDirection: 'row' },
  next: { marginLeft: -8 },
  words: { flexShrink: 1 },
});
