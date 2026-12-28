import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import { useDisplay } from '../../display/display';
import { useFocusRing } from '../../display/focus-ring';
import { toggleSemantics } from '../../display/semantics';
import { Icon } from '../../icons/icon';
import type { IconName } from '../../icons/icon-paths';
import { storyStyle } from './story-type';
import { sizeAt } from './type-size';

const { controls, colour } = story;

/** A control that lies over the picture. */
export const solidControl = {
  height: controls.height,
  borderRadius: controls.radius,
  borderWidth: 1,
  borderColor: colour.controlEdge,
  backgroundColor: colour.control,
} as const;

/** The one row at the top: back, what is being read, and the way to its Reel. */
export function StoryTopRow({
  title,
  back,
  children,
}: {
  readonly title: string;
  readonly back: { readonly label: string; readonly onPress: () => void };
  /** The switch between Reel and Scroll. */
  readonly children?: ReactNode;
}) {
  const { textScale } = useDisplay();
  const focus = useFocusRing('onDark');
  return (
    <View style={styles.row}>
      <Pressable
        {...focus.props}
        role="button"
        accessibilityLabel={back.label}
        onPress={back.onPress}
        style={[solidControl, styles.back, focus.style]}
      >
        <Icon name="back" size={20} color={colour.strong} />
      </Pressable>
      <View style={[solidControl, styles.title]}>
        <Text
          numberOfLines={1}
          allowFontScaling={false}
          style={[storyStyle('control', sizeAt('control', textScale)), { color: colour.strong }]}
        >
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

export interface StoryAction {
  readonly icon: IconName;
  /** The word on the button. */
  readonly label: string;
  /** What it does, for a screen reader, when the word alone does not say it. */
  readonly spoken?: string;
  readonly on?: boolean;
  readonly busy?: boolean;
  readonly onPress: () => void;
}

/** Larger letters than this leave no room for words under five buttons in a row: the pictures stay, and the names for a screen reader. */
const WORDS_UP_TO = 1.3;

function ActionButton({ action, words }: { readonly action: StoryAction; readonly words: boolean }) {
  const focus = useFocusRing('onDark');
  const { textScale } = useDisplay();
  const { icon, label, spoken, on, busy = false, onPress } = action;
  const shade = on === true ? colour.mark : colour.short;
  return (
    <Pressable
      {...focus.props}
      {...(on === undefined ? { role: 'button' as const } : toggleSemantics(on))}
      accessibilityLabel={spoken ?? label}
      aria-busy={busy}
      onPress={busy ? undefined : onPress}
      style={[styles.action, focus.style]}
    >
      <Icon name={icon} size={19} color={shade} filled={on === true} />
      {words ? (
        <Text
          numberOfLines={1}
          allowFontScaling={false}
          style={[storyStyle('control', sizeAt('control', textScale) - 1), { color: shade }]}
        >
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** The one row at the foot: everything that can be done with the Scroll. */
export function StoryActions({ actions }: { readonly actions: readonly StoryAction[] }) {
  const { textScale } = useDisplay();
  return (
    <View role="group" aria-label="This Scroll" style={[solidControl, styles.actions]}>
      {actions.map((action) => (
        <ActionButton key={action.label} action={action} words={textScale <= WORDS_UP_TO} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: controls.gap, height: controls.height },
  back: { width: controls.height, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, minWidth: 0, justifyContent: 'center', paddingHorizontal: 13 },
  actions: { flexDirection: 'row', width: '100%', maxWidth: controls.actionsWidth, alignSelf: 'center' },
  action: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: controls.radius,
  },
});
