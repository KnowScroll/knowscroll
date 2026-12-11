import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space, spacing } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import type { FormationPresentationState } from '@knowscroll/client-core';
import type { FormationPresentationFact } from '@knowscroll/contracts';
import { SpaceChip } from '../../space-chip';
import type { UniverseViewSession } from '../../universe-session';
import { DESKTOP_WIDTH } from '../label-bands';
import { birthOf } from './birth-hold';
import { BIRTH_SECONDS } from './birth-curve';
import type { SkyBirthStore } from './sky-birth';

/** The least a story must have been on screen to be acknowledged as shown (the protocol's full duration). */
const SHOWN_AFTER_MS = 2400;
/** A planet alone grows in quicker than that, and is shown for the full duration. */
const PLANET_ALONE_MS = SHOWN_AFTER_MS;
/** Where the line stands: as the flight line does (`voyage-stage.tsx`). */
const LINE_TOP = { phone: 226, desktopShare: 0.2 } as const;

/** How far from the top the line stands in a window of this size: a share of the height from the desktop width, else a fixed line. */
export const birthLineTop = (width: number, height: number): number =>
  width >= DESKTOP_WIDTH ? height * LINE_TOP.desktopShare : LINE_TOP.phone;

/**
 * The formation story told in the sky (the trial look): the same protocol as the card (`formation-presentation.tsx`),
 * mounted once, completed once it has played, skipped by a tap before the full duration, by Skip, Escape or Back, or
 * by leaving. The birth itself is drawn by the stage from {@link SkyBirthStore.play}; this draws only the line, a
 * Skip chip and what a screen reader hears. Once shown, the camera goes to the new planet, as the card's Done does.
 */
export function SkyBirthPresenter({
  session,
  state,
  fact,
  store,
}: {
  readonly session: UniverseViewSession;
  readonly state: FormationPresentationState;
  readonly fact: FormationPresentationFact;
  readonly store: SkyBirthStore;
}) {
  const controller = session.formation;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const birth = useMemo(() => birthOf(fact), [fact]);
  const planet = useMemo(() => fact.targets.find((target) => target.objectId === birth?.planetId), [fact, birth]);
  const startedAt = useRef<number | null>(null);

  // Ends the story as shown when it has been on screen long enough, and goes to its planet; skips it otherwise.
  const finish = useCallback(() => {
    const begun = startedAt.current;
    if (begun !== null && performance.now() - begun >= SHOWN_AFTER_MS && controller.complete(fact)) {
      store.end(fact.transitionId);
      session.dismissFormation(fact);
      return;
    }
    controller.skip(fact);
  }, [controller, fact, session, store]);

  useEffect(() => {
    if (state.status !== 'ready' || birth === null || planet === undefined) return;
    if (!controller.mounted(fact)) return;
    startedAt.current = performance.now();
    store.play({
      transitionId: fact.transitionId,
      kind: birth.kind,
      systemId: birth.systemId ?? planet.parentId ?? '',
      planetId: birth.planetId,
      startedAt: startedAt.current,
    });
  }, [controller, fact, birth, planet, state.status, store]);

  useEffect(() => {
    if (state.status !== 'presenting' || birth === null) return;
    const lasts = birth.kind === 'star' ? BIRTH_SECONDS * 1000 : PLANET_ALONE_MS;
    const timer = setTimeout(finish, lasts);
    return () => clearTimeout(timer);
  }, [birth, finish, state.status]);

  useEffect(
    () => () => {
      controller.unmounted(fact);
      store.end(fact.transitionId);
    },
    [controller, fact, store],
  );

  // On the web the keyboard is handed to Skip, as the card hands it to its own, and back when the story goes.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const previous = document.activeElement;
    let live = true;
    queueMicrotask(() => {
      if (live) document.querySelector<HTMLElement>('[data-testid="universe-birth-chip"] [role="button"]')?.focus();
    });
    return () => {
      live = false;
      if (session.getState().read.active && previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [session]);

  const line = birth?.kind === 'star' ? 'A new star · tap to skip' : 'A new planet · tap to skip';
  const top = birthLineTop(width, height);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" testID="universe-birth">
      {/* Anywhere on the screen is the skip, as a flight's is: for a finger only. The chip below is the keyboard's and a
      screen reader's, so this layer is neither a tab stop nor a second button read out. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        focusable={false}
        tabIndex={-1}
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        onPress={finish}
        testID="universe-birth-skip"
      />
      <View pointerEvents="none" style={[styles.line, { top }]}>
        <Text variant="label" color={space.label} align="center">
          {line}
        </Text>
      </View>
      <View
        pointerEvents="box-none"
        style={[styles.chip, { bottom: insets.bottom + spacing[6] }]}
        testID="universe-birth-chip"
      >
        <SpaceChip label="Skip" variant="ghost" onPress={finish} />
      </View>
      {/* Heard once when the story starts; the canvas itself is hidden from assistive technology. */}
      <View accessibilityLiveRegion="polite" role="status" style={styles.unseen} testID="universe-birth-said">
        <Text variant="ui">{planet === undefined ? '' : `A new place: ${planet.label}`}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { position: 'absolute', left: spacing[4], right: spacing[4] },
  chip: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  unseen: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
