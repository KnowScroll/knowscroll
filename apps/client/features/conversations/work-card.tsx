import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import type { ConversationContentProjection, EncounterMetadata } from '@knowscroll/contracts';
import { borderWidth, content, radius, spacing, universe } from '@knowscroll/design-tokens';
import { CardButton, printedSurface, Tag, Text, useDisplay, useTalkTheme } from '@knowscroll/ui';
import { MarkedText } from '../talk-search/marked-text';
import { PartWorldBand } from '../threads/part-world-band';

/** Wide enough for its two buttons side by side. With larger text the second goes under the first. */
const WIDTH = { phone: 286, desktop: 330 };

/** "Read" a Scroll, "watch" a Reel. */
export const togetherLabel = (kind: EncounterMetadata['kind']): string =>
  kind === 'reel' ? 'Watch together' : 'Read together';

/** The paper of a shared card, for one that is there and for one that is still on its way. */
export function WorkPaper({
  assetId,
  metadata,
  updated = false,
  note,
  found,
  children,
}: {
  readonly assetId: string;
  readonly metadata: EncounterMetadata;
  readonly updated?: boolean;
  readonly note?: string | undefined;
  /** What a search looked for, to mark it in the note. */
  readonly found?: string | undefined;
  readonly children?: ReactNode;
}) {
  const theme = useTalkTheme();
  const { breakpoint } = useDisplay();
  const width = breakpoint === 'desktop' ? WIDTH.desktop : WIDTH.phone;
  return (
    // Paper on either ground (D-145), so its words keep their ink (#666).
    <View style={[styles.card, { width, boxShadow: theme.card.shadow }]} {...printedSurface()} testID="work-card">
      <PartWorldBand assetId={assetId} height={92} />
      <View style={styles.body}>
        <View style={styles.kind}>
          <Text variant="label" color={universe.ink2}>
            {metadata.kind === 'reel' ? 'Reel' : 'Scroll'}
          </Text>
          {updated ? <Tag variant="corrected" label="Updated" /> : null}
        </View>
        <Text variant="cardTitle" color={universe.ink} numberOfLines={3}>
          {metadata.title}
        </Text>
        {metadata.summary === '' ? null : (
          <Text variant="meta" color={universe.ink2} numberOfLines={2}>
            {metadata.summary}
          </Text>
        )}
        {note === undefined ? null : (
          <MarkedText variant="bodyS" color={universe.ink} style={styles.note} found={found}>
            {note}
          </MarkedText>
        )}
        {children}
      </View>
    </View>
  );
}

export interface WorkCardProps {
  readonly card: ConversationContentProjection;
  readonly note?: string | undefined;
  readonly found?: string | undefined;
  /** The challenge this card carries, drawn under its buttons (D-245). */
  readonly challenge?: ReactNode;
  /** Starts a thread about it with the other person. Absent when none can be started. */
  readonly onTogether?: (() => void) | undefined;
}

/**
 * A Reel or Scroll shared in a direct chat (D-505): its world, what it is, and two ways on. It shows only public
 * metadata and is never playback, or proof that anyone watched. Opening it goes to its own page, where the reader's own
 * encounter begins; reading it together makes a thread for the same two people, and starts nothing for either of them.
 * A corrected one opens the updated version; a withdrawn one stays in the chat as a quiet note.
 */
export function WorkCard({ card, note, found, challenge, onTogether }: WorkCardProps) {
  const router = useRouter();
  if (card.status === 'unavailable')
    return (
      <View style={[styles.card, { width: WIDTH.phone }, styles.gone]} {...printedSurface()}>
        <Text variant="bodyS" color={universe.ink}>
          This content is no longer available.
        </Text>
        <Text variant="meta" color={universe.ink2}>
          The message stays; the content doesn’t.
        </Text>
      </View>
    );
  const corrected = card.status === 'corrected';
  const metadata = corrected ? card.current.metadata : card.metadata;
  const word = metadata.kind === 'reel' ? 'Reel' : 'Scroll';
  const path = `/${metadata.kind}/${card.target.assetId}`;
  return (
    <WorkPaper assetId={card.target.assetId} metadata={metadata} updated={corrected} note={note} found={found}>
      <View style={styles.actions}>
        <CardButton
          kind="ink"
          label={corrected ? `Open updated ${word}` : `Open ${word}`}
          href={path}
          small
          inMessage
          onPress={() => router.push(path)}
          accessibilityHint={corrected ? 'Opens the revised version, not the one first shared' : undefined}
        />
        {onTogether === undefined ? null : (
          <CardButton
            label={togetherLabel(metadata.kind)}
            small
            inMessage
            onPress={onTogether}
            accessibilityHint="Starts a thread about this with the same person"
            testID="together"
          />
        )}
      </View>
      {challenge}
    </WorkPaper>
  );
}

const styles = StyleSheet.create({
  card: {
    maxWidth: '100%',
    borderRadius: radius.panel,
    backgroundColor: universe.paper,
    overflow: 'hidden',
  },
  body: { padding: spacing['3.5'], paddingTop: spacing[3], gap: 5 },
  kind: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  note: { marginTop: spacing[1] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: 7 },
  gone: {
    borderWidth: borderWidth.regular,
    borderStyle: 'dashed',
    borderColor: content.muted,
    padding: spacing[4],
    gap: spacing[2],
  },
});
