import { useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import { Unfold, useTalkTheme } from '@knowscroll/ui';
import { CallCard, type CallCardProps } from './call-card';
import type { useCallInChat } from './use-call-in-chat';

/** With less of the chat to be seen than this, a phone's keyboard most likely, the card is only its top line. */
const ROOM = 340;

/**
 * The call where it stands: last in the chat, under every message, also under those that come later (D-512). It is no
 * message. It makes its own room as it comes and goes, and when a reveal takes the place of another call, that one goes
 * first. While a keyboard leaves no room it is one line, so the message a person just sent can be seen; the line opens it.
 */
export function CallAtEnd({
  at,
  room,
  ...card
}: Pick<CallCardProps, 'everyone' | 'notice' | 'locking'> & {
  readonly at: ReturnType<typeof useCallInChat>;
  /** How much of the chat can be seen, in px. */
  readonly room: number;
}) {
  const theme = useTalkTheme();
  const { shown } = at;
  const [drawn, setDrawn] = useState(shown);
  const same = drawn?.call.part === shown?.call.part;
  if (drawn !== shown && (same || drawn === undefined)) setDrawn(shown);
  const tight = room < ROOM;
  const [opened, setOpened] = useState(false);
  if (!tight && opened) setOpened(false);
  if (drawn === undefined) return null;
  const { call, covered, picked, changed, arrives } = drawn;
  /** Not while it leaves: what is pressed in it then would be for the call that comes after it. */
  const ifHere =
    <Of extends unknown[]>(act: (...of: Of) => void) =>
    (...of: Of) => {
      if (same) act(...of);
    };
  return (
    <View style={styles.place}>
      <Unfold
        key={call.part}
        show={same}
        leaveFor={240}
        above={spacing['2.5']}
        onGone={() => setDrawn(shown)}
        style={[styles.card, { boxShadow: theme.card.shadow }]}
        testID="call-at-end"
      >
        <CallCard
          {...card}
          call={call}
          covered={covered}
          picked={picked}
          arrives={arrives}
          folded={tight && !opened}
          onOpen={() => {
            setOpened(true);
            Keyboard.dismiss();
          }}
          {...(changed ? { notice: 'changed' } : null)}
          onPick={ifHere(at.pick)}
          onLock={ifHere(at.lock)}
          onAway={ifHere(at.away)}
          onShow={ifHere(at.show)}
        />
      </Unfold>
    </View>
  );
}

const styles = StyleSheet.create({
  place: { width: '100%', maxWidth: 460 },
  card: { borderRadius: radius.sheet - 6, backgroundColor: universe.paper },
});
