import { StyleSheet, View } from 'react-native';
import { questionReplyLine } from '@knowscroll/client-core';
import type { QuestionReply } from '@knowscroll/contracts';
import { borderWidth, content, elevation, layout, radius, spacing } from '@knowscroll/design-tokens';
import { Button, Text } from '@knowscroll/ui';

/**
 * A person answered a question the member left (R3 F frame 4): who, and how long it took, from the server's own facts. It names the
 * person and nothing else about them, and is gone once the member opens the answer or says they saw it. In the room only: no push
 * exists, and nothing here claims anyone is online.
 */
export function QuestionReplyCard({
  reply,
  busy,
  onRead,
  onDismiss,
}: {
  readonly reply: QuestionReply;
  readonly busy: boolean;
  readonly onRead: () => void;
  readonly onDismiss: () => void;
}) {
  return (
    <View
      style={styles.reply}
      testID={`question-reply-${reply.discussionId}`}
      role="region"
      accessibilityLabel="A person answered your question"
    >
      <Text variant="ui" testID="question-reply-line">
        {questionReplyLine(reply)}
      </Text>
      <Text variant="bodyS" color={content.ink2} numberOfLines={2}>
        {reply.title}
      </Text>
      <View style={styles.actions}>
        <Button label="Read it" size="sm" variant="primary" busy={busy} onPress={onRead} testID="question-reply-read" />
        <Button
          label="Got it"
          size="sm"
          variant="ghost"
          busy={busy}
          onPress={onDismiss}
          testID="question-reply-dismiss"
        />
      </View>
    </View>
  );
}

const card = {
  gap: spacing[2],
  padding: spacing[3],
  marginHorizontal: layout.gutter,
  marginVertical: spacing[2],
  borderWidth: borderWidth.regular,
  borderColor: content.ink,
  borderRadius: radius.card,
  backgroundColor: content.paper,
} as const;

const styles = StyleSheet.create({
  reply: { ...card, backgroundColor: content.paper, boxShadow: elevation.raised },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[2] },
});
