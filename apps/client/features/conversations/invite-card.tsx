import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, spacing, universe } from '@knowscroll/design-tokens';
import { Banner, CardButton, Text, printedSurface } from '@knowscroll/ui';

/** The band at the top of an invitation: the night sky it came through. */
const BAND = '#0E1A3A';

export interface InviteCardProps {
  /** What the card is, for a screen reader: "Thread: Moon & tides". */
  readonly label: string;
  /** "Thread", "New room". */
  readonly tag: string;
  /** Who it is from. */
  readonly from: string;
  readonly children: ReactNode;
  readonly testID: string;
}

/**
 * An invitation, on paper above Talk's list (D-506): a dark band with what it is and who it is from, and under it what
 * the person is asked to join. A thread's and a room's look the same.
 */
export function InviteCard({ label, tag, from, children, testID }: InviteCardProps) {
  return (
    // Paper stays paper on either ground (D-154), so its words keep their ink (#666).
    <View role="region" aria-label={label} style={styles.card} testID={testID} {...printedSurface()}>
      <View style={styles.band}>
        <View style={styles.tag}>
          <Text variant="monoXs" color={universe.paper}>
            {tag}
          </Text>
        </View>
        <Text variant="monoXs" color="rgba(255,253,242,0.85)" style={styles.from}>
          {from}
        </Text>
      </View>
      <View style={styles.body}>{children}</View>
    </View>
  );
}

export interface InviteAnswersProps {
  /** None when there is nothing to join any more, or the person has said yes. */
  readonly join?: { readonly label: string; readonly testID: string } | undefined;
  readonly notNowTestID: string;
  /** The answer on its way. */
  readonly answering: 'yes' | 'no' | undefined;
  /** The last answer did not get through. */
  readonly notice?: { readonly lead: string; readonly message: string } | undefined;
  readonly onAnswer: (answer: 'yes' | 'no') => void;
}

/** The two answers to an invitation. "Not now" tells nobody. */
export function InviteAnswers({ join, notNowTestID, answering, notice, onAnswer }: InviteAnswersProps) {
  return (
    <>
      {notice === undefined ? null : <Banner kind="error" lead={notice.lead} message={notice.message} />}
      <View style={styles.answers}>
        {join === undefined ? null : (
          <View style={styles.answer}>
            <CardButton
              wide
              kind="main"
              label={join.label}
              busy={answering === 'yes'}
              busyLabel="Joining"
              disabled={answering === 'no'}
              onPress={() => onAnswer('yes')}
              testID={join.testID}
            />
          </View>
        )}
        <View style={styles.answer}>
          <CardButton
            wide
            label="Not now"
            busy={answering === 'no'}
            busyLabel="Putting away"
            disabled={answering === 'yes'}
            onPress={() => onAnswer('no')}
            testID={notNowTestID}
          />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: -spacing[1],
    marginBottom: spacing[2],
    overflow: 'hidden',
    borderRadius: 24,
    backgroundColor: universe.paper,
    boxShadow: '0px 5px 0px 0px rgba(0,0,0,0.3)',
  },
  band: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: spacing['3.5'],
    paddingVertical: spacing['2.5'],
    backgroundColor: BAND,
  },
  tag: {
    minHeight: 22,
    justifyContent: 'center',
    paddingHorizontal: spacing[2],
    borderRadius: radius.pill,
    borderWidth: 1.3,
    borderColor: universe.paper,
  },
  from: { flexShrink: 1 },
  body: { gap: spacing[2], paddingTop: spacing[3], paddingHorizontal: spacing[4], paddingBottom: spacing[4] },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], paddingTop: spacing[1] },
  /** Two side by side, or one under the other where large words need the width. */
  answer: { flexGrow: 1, flexBasis: 130 },
});
