import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type HostInstance } from 'react-native';
import { borderWidth, radius, spacing } from '@knowscroll/design-tokens';
import { useFocusRing } from '../display/focus-ring';
import { PopIn, type Spot } from '../motion';
import { Text } from '../text/text';
import { ReactionGlyph } from './reaction-glyph';
import { useReactionName, type ReactionKind } from './reaction-kinds';
import { useTalkTheme } from './talk-theme';

const CHIP = 32;
const ART = 24;
/** A chip is drawn at 32 px and answers to a finger on 44. */
const slop = { top: 6, bottom: 6, left: 2, right: 2 };

/** One reaction on a message: how many people chose it, and whether the reader is one. */
export interface ChipReaction {
  readonly kind: ReactionKind;
  readonly count: number;
  readonly mine: boolean;
}

export interface ReactionChipsProps {
  readonly reactions: readonly ChipReaction[];
  /** The side the message sits on. */
  readonly align: 'start' | 'end';
  /** One tap on your own takes it off. Absent where nothing can be said any more: a tap then shows who. */
  readonly onTakeBack?: ((kind: ReactionKind) => void) | undefined;
  readonly onWho: () => void;
  /** The reaction that is still flying here: its place is told, and a chip nobody else gave is drawn once it has landed. */
  readonly landing?: ReactionKind | undefined;
  readonly onPlace?: ((spot: Spot) => void) | undefined;
}

/** The reactions as they are now, with each one that has just gone still where it was, behind the same neighbour. */
function withLeaving(now: readonly ChipReaction[], before: readonly ChipReaction[]): ChipReaction[] {
  const all = [...now];
  before.forEach((reaction, n) => {
    if (now.some(({ kind }) => kind === reaction.kind)) return;
    const neighbour = before[n - 1]?.kind;
    all.splice(all.findIndex(({ kind }) => kind === neighbour) + 1, 0, reaction);
  });
  return all;
}

/**
 * The reactions on a message, on the lower edge of its bubble. Yours have a cobalt ring. They wrap to a second line, pop
 * in when they come and shrink away when they go.
 */
export function ReactionChips({ reactions, align, onTakeBack, onWho, landing, onPlace }: ReactionChipsProps) {
  /** What was drawn last, so one that was taken off can leave before it goes. */
  const [drawn, setDrawn] = useState(reactions);
  /** Already there when the chat opened: they do not pop in. */
  const [settled, setSettled] = useState<ReadonlySet<ReactionKind>>(() => new Set(reactions.map(({ kind }) => kind)));
  const now = new Map(reactions.map((reaction) => [reaction.kind, reaction]));
  const before = new Map(drawn.map((reaction) => [reaction.kind, reaction]));
  if (reactions.some(({ kind, count }) => before.get(kind)?.count !== count)) setDrawn(withLeaving(reactions, drawn));
  // Somebody else's chip stays in sight while yours flies to it, so it does not pop in again when yours lands.
  if (landing !== undefined && (now.get(landing)?.count ?? 0) > 1 && !settled.has(landing))
    setSettled(new Set([...settled, landing]));
  const gone = (kind: ReactionKind) => {
    setDrawn((all) => all.filter((reaction) => reaction.kind !== kind));
    setSettled((all) => new Set([...all].filter((each) => each !== kind)));
  };

  if (drawn.length === 0) return null;
  return (
    <View style={[styles.row, align === 'end' ? styles.end : null]} testID="reaction-chips">
      {drawn.map((reaction) => {
        const { kind } = reaction;
        const shown = now.get(kind);
        if (kind === landing && shown !== undefined)
          return <KeptPlace key={`${kind}-place`} reaction={shown} onPlace={onPlace} />;
        return (
          <PopIn
            key={kind}
            show={shown !== undefined}
            arrives={!settled.has(kind)}
            onGone={() => gone(kind)}
            testID={`reaction-pop-${kind}`}
          >
            <Chip reaction={shown ?? reaction} leaving={shown === undefined} onTakeBack={onTakeBack} onWho={onWho} />
          </PopIn>
        );
      })}
    </View>
  );
}

function Chip({
  reaction: { kind, count, mine },
  leaving = false,
  onTakeBack,
  onWho,
}: {
  readonly reaction: ChipReaction;
  readonly leaving?: boolean;
  readonly onTakeBack: ReactionChipsProps['onTakeBack'];
  readonly onWho: () => void;
}) {
  const theme = useTalkTheme();
  const focus = useFocusRing(theme.focusTone);
  const nameOf = useReactionName();
  const people = count === 1 ? '1 person' : `${String(count)} people`;
  const takesBack = mine && onTakeBack !== undefined;
  return (
    <Pressable
      {...focus.props}
      accessibilityRole="button"
      accessibilityLabel={`${nameOf(kind)}, ${people}${mine ? ', including you' : ''}`}
      accessibilityHint={takesBack ? 'Takes back your reaction' : 'Shows who reacted'}
      disabled={leaving}
      onPress={takesBack ? () => onTakeBack(kind) : onWho}
      onLongPress={onWho}
      hitSlop={slop}
      testID={`reaction-chip-${kind}`}
      style={[
        styles.chip,
        { backgroundColor: theme.pill.fill, boxShadow: theme.pill.shadow },
        mine
          ? { borderColor: theme.pill.mine, borderWidth: 2.5 }
          : { borderColor: theme.pill.edge, borderWidth: theme.pill.edge === 'transparent' ? 0 : borderWidth.hairline },
        count > 1 ? styles.counted : null,
        focus.style,
      ]}
    >
      <ReactionGlyph kind={kind} size={ART} />
      {count > 1 ? (
        <Text variant="uiS" color={theme.pill.text}>
          {String(count)}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Holds the room a flying reaction will need, and says where its drawing goes in the window. */
function KeptPlace({
  reaction,
  onPlace,
}: {
  readonly reaction: ChipReaction;
  readonly onPlace: ReactionChipsProps['onPlace'];
}) {
  const place = useRef<HostInstance>(null);
  const tell = useEffectEvent((spot: Spot) => onPlace?.(spot));
  useEffect(() => {
    // A frame later the list has followed its end, so the place is where the chip will be seen.
    const frame = requestAnimationFrame(() =>
      place.current?.measureInWindow((x, y, width, height) =>
        tell({ x: x + (reaction.count > 1 ? 5 : (width - ART) / 2), y: y + (height - ART) / 2, size: ART }),
      ),
    );
    return () => cancelAnimationFrame(frame);
  }, [reaction.count]);
  return (
    <View
      ref={place}
      collapsable={false}
      style={{ opacity: reaction.count > 1 ? 1 : 0 }}
      testID={`reaction-place-${reaction.kind}`}
    >
      <Chip reaction={reaction} leaving onTakeBack={undefined} onWho={() => undefined} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: -spacing[2],
    paddingHorizontal: 6,
    maxWidth: 300,
    zIndex: 1,
  },
  end: { justifyContent: 'flex-end' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[1],
    // Taller when the text is: a number at 200 % needs more than 32 px.
    minHeight: CHIP,
    minWidth: CHIP + 2,
    borderRadius: radius.pill,
  },
  counted: { paddingLeft: 5, paddingRight: 10 },
});
