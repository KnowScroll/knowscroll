import { useEffect, useState, useSyncExternalStore } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { space, spacing } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import { currentNote, NOTE_FADE_MS, subscribeNote, type NoteOwner } from '../universe-note';

/** The prototype's mono line is laid over the sky with a black halo, so it reads over pale land too. */
const HALO = { textShadowColor: '#000', textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 } } as const;

/**
 * The note line (Round 7.3, "MV 2.3"): one line of yellow mono over the chips, standing five seconds and then gone (the
 * five seconds, and the last fifth of a second it fades out in, are the store's: `universe-note.ts`). It is a polite live
 * region, mounted empty and kept, so a screen reader says each note once as it arrives and never again. With reduced
 * motion there is no fade: it is there, and then gone. The new look only: the screen draws none with the switch off.
 */
export function NoteLine({ reducedMotion, owner }: { readonly reducedMotion: boolean; readonly owner: NoteOwner }) {
  const standing = useSyncExternalStore(subscribeNote, currentNote, currentNote);
  // A note raised by the other Universe (a guest's note after Leave, Lately just before a visit) is not this line's.
  const note = standing?.owner === owner ? standing : null;
  const [opacity] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const id = note?.id;
  const ending = note?.ending === true;
  const useNativeDriver = Platform.OS !== 'web';
  // Each note comes in: with motion it fades up, otherwise it is simply there.
  useEffect(() => {
    if (id === undefined) return;
    if (reducedMotion) {
      opacity.setValue(1);
      return;
    }
    opacity.setValue(0);
    const fade = Animated.timing(opacity, { toValue: 1, duration: NOTE_FADE_MS, useNativeDriver });
    fade.start();
    return () => fade.stop();
  }, [id, reducedMotion, opacity, useNativeDriver]);
  // In its last moments it fades out, with motion.
  useEffect(() => {
    if (!ending || reducedMotion) return;
    const fade = Animated.timing(opacity, { toValue: 0, duration: NOTE_FADE_MS, useNativeDriver });
    fade.start();
    return () => fade.stop();
  }, [ending, reducedMotion, opacity, useNativeDriver]);
  return (
    <View pointerEvents="none" role="status" aria-live="polite" testID="universe-note-line">
      {note === null ? null : (
        <Animated.View style={[styles.line, { opacity }]}>
          <Text variant="label" color={space.focus} style={HALO} testID="universe-note">
            {note.text}
          </Text>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { paddingBottom: spacing[2] },
});
