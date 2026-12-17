import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { ShownReaction } from '@knowscroll/client-core';
import type { MessageReactionKind, PublicPersonRef } from '@knowscroll/contracts';
import { borderWidth, content, radius, spacing } from '@knowscroll/design-tokens';
import { BottomSheet, ReactionGlyph, Text, toggleSemantics, useFocusRing, useReactionName } from '@knowscroll/ui';
import { PersonAvatar } from './person-avatar';

const ART = 26;

/** One person and everything they gave this message. */
interface Reactor {
  readonly person: PublicPersonRef;
  readonly you: boolean;
  readonly kinds: readonly MessageReactionKind[];
}

const nameless: PublicPersonRef = { kind: 'person', personId: '', handle: '', displayName: 'You' };

/** Each person once: you first, then the others by name. Kinds stay in the order they have on the message. */
function reactorsOf(reactions: readonly ShownReaction[], own: PublicPersonRef | undefined): Reactor[] {
  const kindsOf = (has: (reaction: ShownReaction) => boolean) => reactions.filter(has).map(({ kind }) => kind);
  const others = new Map(reactions.flatMap((reaction) => reaction.others).map((person) => [person.personId, person]));
  const mine = kindsOf((reaction) => reaction.mine);
  return [
    ...(mine.length === 0 ? [] : [{ person: own ?? nameless, you: true, kinds: mine }]),
    ...[...others.values()]
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
      .map((person) => ({
        person,
        you: false,
        kinds: kindsOf((reaction) => reaction.others.some(({ personId }) => personId === person.personId)),
      })),
  ];
}

/**
 * Who reacted to a message: everyone, or the people behind one kind. It names only the people the reader may see (the
 * server left out anyone they blocked) and carries no time. Your own row takes yours back, and at the foot you can add
 * yours to what others gave: an emoji somebody found does not have to be looked for again (D-516).
 */
export function ReactorSheet({
  visible,
  reactions,
  own,
  onReact,
  onClose,
}: {
  readonly visible: boolean;
  readonly reactions: readonly ShownReaction[];
  /** The reader, for the letter on their face. A chat they never wrote in does not hold it yet. */
  readonly own: PublicPersonRef | undefined;
  /** Absent where nothing can be said any more. */
  readonly onReact: ((kind: MessageReactionKind, present: boolean) => void) | undefined;
  readonly onClose: () => void;
}) {
  const [picked, setPicked] = useState<MessageReactionKind | undefined>(undefined);
  if (!visible && picked !== undefined) setPicked(undefined);
  // The last one of the chosen kind may be taken back while the sheet is open.
  const only = reactions.some(({ kind }) => kind === picked) ? picked : undefined;
  const shown = only === undefined ? reactions : reactions.filter(({ kind }) => kind === only);
  const theirs = onReact === undefined ? [] : shown.filter(({ mine }) => !mine);
  const total = reactions.reduce((sum, { count }) => sum + count, 0);
  return (
    <BottomSheet visible={visible} title="Reactions" onClose={onClose}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filters}
        contentContainerStyle={styles.filterRow}
      >
        <Filter label="All" count={total} chosen={only === undefined} onPress={() => setPicked(undefined)} />
        {reactions.map(({ kind, count }) => (
          <Filter key={kind} kind={kind} count={count} chosen={only === kind} onPress={() => setPicked(kind)} />
        ))}
      </ScrollView>
      <View style={styles.people}>
        <View role="list" accessibilityLabel="People who reacted">
          {reactorsOf(shown, own).map((reactor, index) => (
            <View
              key={reactor.you ? 'you' : reactor.person.personId}
              role="listitem"
              testID={reactor.you ? 'reactor-you' : `reactor-${reactor.person.personId}`}
              style={index === 0 ? null : styles.rule}
            >
              <ReactorRow
                reactor={reactor}
                onTakeBack={reactor.you && onReact !== undefined ? (kind) => onReact(kind, false) : undefined}
              />
            </View>
          ))}
        </View>
        {theirs.length === 0 ? null : (
          <View style={styles.rule}>
            <View style={styles.person}>
              <Text variant="ui" color={content.ink2} style={styles.add}>
                Add yours
              </Text>
              <View style={styles.kinds}>
                {theirs.map(({ kind }) => (
                  <KindButton key={kind} kind={kind} does="Add" onPress={() => onReact?.(kind, true)} />
                ))}
              </View>
            </View>
          </View>
        )}
      </View>
    </BottomSheet>
  );
}

function Filter({
  kind,
  label,
  count,
  chosen,
  onPress,
}: {
  readonly kind?: MessageReactionKind;
  readonly label?: string;
  readonly count: number;
  readonly chosen: boolean;
  readonly onPress: () => void;
}) {
  const focus = useFocusRing('onLight');
  const nameOf = useReactionName();
  const ink = chosen ? content.paper : content.ink;
  return (
    <Pressable
      {...focus.props}
      {...toggleSemantics(chosen)}
      accessibilityLabel={`${kind === undefined ? 'All' : nameOf(kind)}, ${String(count)}`}
      onPress={onPress}
      style={[styles.filter, { backgroundColor: chosen ? content.ink : content.paper2 }, focus.style]}
    >
      {kind === undefined ? null : <ReactionGlyph kind={kind} size={ART - 2} />}
      <Text variant="uiS" color={ink}>
        {label === undefined ? String(count) : `${label} ${String(count)}`}
      </Text>
    </Pressable>
  );
}

function ReactorRow({
  reactor: { person, you, kinds },
  onTakeBack,
}: {
  readonly reactor: Reactor;
  readonly onTakeBack: ((kind: MessageReactionKind) => void) | undefined;
}) {
  const focus = useFocusRing('onLight');
  const nameOf = useReactionName();
  const [first, ...more] = kinds;
  const words = (
    <>
      <PersonAvatar person={person} you={you} size={40} />
      <View style={styles.words}>
        <Text variant="ui" color={content.ink} numberOfLines={1}>
          {you ? 'You' : person.displayName}
        </Text>
        {onTakeBack === undefined ? null : (
          <Text variant="meta" color={content.ink2}>
            Tap to take back
          </Text>
        )}
      </View>
    </>
  );
  // One reaction: the whole row is its button. Several: each is its own, so it is clear which one goes.
  if (onTakeBack !== undefined && first !== undefined && more.length === 0)
    return (
      <Pressable
        {...focus.props}
        accessibilityRole="button"
        accessibilityLabel={`Take back your ${nameOf(first)}`}
        onPress={() => onTakeBack(first)}
        style={[styles.person, focus.style]}
      >
        {words}
        <ReactionGlyph kind={first} size={ART} />
      </Pressable>
    );
  return (
    <View style={styles.person}>
      {words}
      <View style={[styles.kinds, onTakeBack === undefined ? styles.still : null]}>
        {kinds.map((kind) =>
          onTakeBack === undefined ? (
            <View key={kind} role="img" accessible accessibilityLabel={nameOf(kind)}>
              <ReactionGlyph kind={kind} size={ART} />
            </View>
          ) : (
            <KindButton key={kind} kind={kind} does="Take back" onPress={() => onTakeBack(kind)} />
          ),
        )}
      </View>
    </View>
  );
}

function KindButton({
  kind,
  does,
  onPress,
}: {
  readonly kind: MessageReactionKind;
  readonly does: 'Take back' | 'Add';
  readonly onPress: () => void;
}) {
  const focus = useFocusRing('onLight');
  const nameOf = useReactionName();
  return (
    <Pressable
      {...focus.props}
      accessibilityRole="button"
      accessibilityLabel={`${does} your ${nameOf(kind)}`}
      onPress={onPress}
      style={[styles.kind, focus.style]}
    >
      <ReactionGlyph kind={kind} size={ART} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  filters: { flexGrow: 0, flexShrink: 0 },
  filterRow: { gap: spacing[2], paddingVertical: spacing[1] },
  filter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
    height: 44,
    paddingHorizontal: spacing[4],
    borderRadius: radius.pill,
  },
  people: { paddingTop: spacing[2], paddingBottom: spacing[2] },
  rule: { borderTopWidth: borderWidth.hairline, borderTopColor: content.rule },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing['1.5'], minHeight: 64, borderRadius: radius.md },
  words: { flex: 1, minWidth: 0, marginLeft: spacing['1.5'] },
  /** Somebody can give many: they go on under each other, and the name keeps its room. */
  kinds: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', flexShrink: 1, maxWidth: '64%' },
  still: { gap: spacing['1.5'], paddingVertical: spacing[2] },
  add: { flex: 1 },
  kind: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
});
