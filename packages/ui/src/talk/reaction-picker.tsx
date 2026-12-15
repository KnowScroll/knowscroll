import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { radius, talkTiming, universe } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { keyboardFocus } from '../display/keyboard-focus';
import { toggleSemantics } from '../display/semantics';
import { FadeIn, PopIn, useTalkMotion } from '../motion';
import { Text } from '../text/text';
import { pickerLook } from './hold-place';
import { ReactionGlyph } from './reaction-glyph';
import { REACTION_KINDS, REACTION_LABELS, type ReactionKind } from './reaction-kinds';
import { useTalkTheme } from './talk-theme';

export interface ReactionPickerProps {
  /** The reactions the reader already gave: pressed, and picking one takes it back. */
  readonly held: ReadonlySet<ReactionKind>;
  readonly onPick: (kind: ReactionKind) => void;
  /** One reaction's round target, from `holdPlace`. */
  readonly size: number;
  /** The one under a finger that is still down from holding the message. */
  readonly over?: ReactionKind | undefined;
  /** They pop in one after another, from this one out. */
  readonly nearest?: ReactionKind | undefined;
}

/** The five reactions in a pill. The one under the finger, the pointer or the keyboard lifts and shows its name. */
export function ReactionPicker({ held, onPick, size, over, nearest = 'spark' }: ReactionPickerProps) {
  const theme = useTalkTheme();
  const [pointed, setPointed] = useState<ReactionKind | undefined>(undefined);
  const lifted = over ?? pointed;
  const first = REACTION_KINDS.indexOf(nearest);
  return (
    <View
      role="group"
      accessibilityLabel="React"
      style={[styles.pill, { backgroundColor: theme.menu.fill, boxShadow: theme.menu.shadow }]}
      testID="reaction-picker"
    >
      {REACTION_KINDS.map((kind, index) => (
        <PopIn
          key={kind}
          delay={Math.abs(index - first) * talkTiming.stagger}
          style={lifted === kind ? styles.front : null}
        >
          <Choice
            kind={kind}
            size={size}
            held={held.has(kind)}
            lifted={lifted === kind}
            onPick={() => onPick(kind)}
            onPoint={(on) => setPointed((now) => (on ? kind : now === kind ? undefined : now))}
          />
        </PopIn>
      ))}
    </View>
  );
}

function Choice({
  kind,
  size,
  held,
  lifted,
  onPick,
  onPoint,
}: {
  readonly kind: ReactionKind;
  readonly size: number;
  readonly held: boolean;
  readonly lifted: boolean;
  readonly onPick: () => void;
  readonly onPoint: (on: boolean) => void;
}) {
  const theme = useTalkTheme();
  const focus = useFocusRing('onLight');
  const { reduced, timing } = useTalkMotion();
  const up = useSharedValue(0);
  useEffect(() => {
    up.value = withTiming(lifted ? 1 : 0, timing('pop', 200));
  }, [lifted, timing, up]);
  const { lift, grow } = pickerLook;
  const pose = useAnimatedStyle(
    () =>
      reduced
        ? { transform: [{ translateY: 0 }, { scale: 1 }] }
        : { transform: [{ translateY: -lift * up.value }, { scale: 1 + (grow - 1) * up.value }] },
    [grow, lift, reduced],
  );
  const round = { width: size, height: size };
  return (
    <View style={round}>
      <Pressable
        {...focus.props}
        {...toggleSemantics(held)}
        accessibilityLabel={REACTION_LABELS[kind]}
        onPress={onPick}
        onHoverIn={() => onPoint(true)}
        onHoverOut={() => onPoint(false)}
        onFocus={(event) => {
          focus.props.onFocus();
          if (keyboardFocus(event)) onPoint(true);
        }}
        onBlur={() => {
          focus.props.onBlur();
          onPoint(false);
        }}
        testID={`react-${kind}`}
        style={[styles.choice, round, focus.style]}
      >
        <Animated.View
          style={[
            styles.choice,
            round,
            held ? { borderWidth: 2.5, borderColor: theme.pill.mine } : null,
            lifted ? styles.lifted : null,
            pose,
          ]}
        >
          <ReactionGlyph kind={kind} size={size - 10} />
        </Animated.View>
      </Pressable>
      <FadeIn
        show={lifted}
        style={[styles.name, { bottom: size + (reduced ? 10 : lift + size * (grow - 1) * 0.5 + 4) }]}
      >
        <View style={styles.tip} aria-hidden>
          <Text variant="metaS" color={universe.paper} numberOfLines={1}>
            {REACTION_LABELS[kind]}
          </Text>
        </View>
      </FadeIn>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    gap: pickerLook.between,
    paddingHorizontal: pickerLook.sides,
    paddingVertical: pickerLook.ends,
    borderRadius: radius.pill,
  },
  front: { zIndex: 1 },
  choice: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  lifted: { backgroundColor: '#FFFFFF', boxShadow: '0px 8px 20px 0px rgba(0,0,0,0.22)' },
  /** Wider than its reaction, so a long name stays on one line over the middle of it. */
  name: { position: 'absolute', left: -40, right: -40, alignItems: 'center', pointerEvents: 'none' },
  tip: { backgroundColor: universe.ink, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
});
