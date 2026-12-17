import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type PressableProps } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { radius, talkTiming, universe } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { keyboardFocus } from '../display/keyboard-focus';
import { toggleSemantics } from '../display/semantics';
import { Icon } from '../icons/icon';
import { FadeIn, PopIn, useTalkMotion } from '../motion';
import { Text } from '../text/text';
import { MORE, pickerLook } from './hold-place';
import { ReactionGlyph } from './reaction-glyph';
import { REACTION_KINDS, REACTION_LABELS, type ReactionKind } from './reaction-kinds';
import { useTalkTheme } from './talk-theme';

export interface ReactionPickerProps {
  /** The reactions the reader already gave: pressed, and picking one takes it back. */
  readonly held: ReadonlySet<ReactionKind>;
  readonly onPick: (kind: ReactionKind) => void;
  /** Opens all emoji: a + behind the five. Absent where there are only the five. */
  readonly onMore?: (() => void) | undefined;
  /** One reaction's round target, from `holdPlace`. */
  readonly size: number;
  /** The one under a finger that is still down from holding the message. */
  readonly over?: ReactionKind | undefined;
  /** They pop in one after another, from this one out. */
  readonly nearest?: (typeof REACTION_KINDS)[number] | undefined;
}

/** The five reactions in a pill, and a + for any other emoji. The one under the finger, the pointer or the keyboard lifts and shows its name. */
export function ReactionPicker({ held, onPick, onMore, size, over, nearest = 'spark' }: ReactionPickerProps) {
  const theme = useTalkTheme();
  const [pointed, setPointed] = useState<ReactionKind | undefined>(undefined);
  const lifted = over ?? pointed;
  const first = REACTION_KINDS.indexOf(nearest);
  /** What the six have in common: when it comes, whether it is lifted, and who points at it. */
  const place = (key: ReactionKind, index: number, choice: (shared: SharedChoice) => ReactNode) => (
    <PopIn key={key} delay={Math.abs(index - first) * talkTiming.stagger} style={lifted === key ? styles.front : null}>
      {choice({
        size,
        lifted: lifted === key,
        onPoint: (on) => setPointed((now) => (on ? key : now === key ? undefined : now)),
      })}
    </PopIn>
  );
  return (
    <View
      role="group"
      accessibilityLabel="React"
      style={[styles.pill, { backgroundColor: theme.menu.fill, boxShadow: theme.menu.shadow }]}
      testID="reaction-picker"
    >
      {REACTION_KINDS.map((kind, index) =>
        place(kind, index, (shared) => (
          <Choice
            {...shared}
            {...toggleSemantics(held.has(kind))}
            name={REACTION_LABELS[kind]}
            ring={held.has(kind)}
            onPress={() => onPick(kind)}
            testID={`react-${kind}`}
          >
            <ReactionGlyph kind={kind} size={size - 10} />
          </Choice>
        )),
      )}
      {onMore === undefined
        ? null
        : place(MORE, REACTION_KINDS.length, (shared) => (
            <Choice
              {...shared}
              accessibilityRole="button"
              aria-haspopup="dialog"
              accessibilityLabel="Any other emoji"
              name="More"
              onPress={onMore}
              testID="react-more"
            >
              <View style={[styles.choice, styles.plus, { width: size - 14, height: size - 14 }]}>
                <Icon name="plus" size={22} color={universe.ink} />
              </View>
            </Choice>
          ))}
    </View>
  );
}

interface SharedChoice {
  readonly size: number;
  readonly lifted: boolean;
  readonly onPoint: (on: boolean) => void;
}

function Choice({
  size,
  lifted,
  onPoint,
  name,
  ring = false,
  children,
  ...press
}: SharedChoice &
  Omit<PressableProps, 'children' | 'style'> & {
    /** Shown over it while it is lifted. */
    readonly name: string;
    /** The reader gave this one. */
    readonly ring?: boolean;
    readonly children: ReactNode;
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
        accessibilityLabel={name}
        {...press}
        {...focus.props}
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
        style={[styles.choice, round, focus.style]}
      >
        <Animated.View
          style={[
            styles.choice,
            round,
            ring ? { borderWidth: 2.5, borderColor: theme.pill.mine } : null,
            lifted ? styles.lifted : null,
            pose,
          ]}
        >
          {children}
        </Animated.View>
      </Pressable>
      <FadeIn
        show={lifted}
        style={[styles.name, { bottom: size + (reduced ? 10 : lift + size * (grow - 1) * 0.5 + 4) }]}
      >
        <View style={styles.tip} aria-hidden>
          <Text variant="metaS" color={universe.paper} numberOfLines={1}>
            {name}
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
  plus: { backgroundColor: universe.paper2 },
  lifted: { backgroundColor: '#FFFFFF', boxShadow: '0px 8px 20px 0px rgba(0,0,0,0.22)' },
  /** Wider than its reaction, so a long name stays on one line over the middle of it. */
  name: { position: 'absolute', left: -40, right: -40, alignItems: 'center', pointerEvents: 'none' },
  tip: { backgroundColor: universe.ink, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
});
