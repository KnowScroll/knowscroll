import { StyleSheet, View } from 'react-native';
import { QUICK_ANSWER_LABEL, QUICK_ANSWER_QUESTION_MAX } from '@knowscroll/contracts';
import { QuickAnswerCard } from '@knowscroll/ui';
import { quickAnswerViewOf } from './quick-answer-copy';
import type { ReaderMoves } from './reader-surface-props';
import type { useQuickAnswers } from './use-quick-answers';

/** The quick answer that stands under one paragraph, or null where nothing was asked. */
export function quickAnswerUnder(
  quick: ReturnType<typeof useQuickAnswers>,
  stopId: string,
  { makeScroll, report }: Pick<ReaderMoves, 'makeScroll'> & { readonly report: (quickAnswerId: string) => void },
) {
  const card = quick?.snapshot.cards[stopId];
  // Null and not an empty card: the page makes room for a card wherever there is one.
  if (quick === undefined || card === undefined) return null;
  const answered = card.phase === 'answered' ? card : undefined;
  return (
    <View style={styles.answer}>
      <QuickAnswerCard
        view={quickAnswerViewOf(card, makeScroll !== undefined)}
        label={answered?.label ?? QUICK_ANSWER_LABEL}
        followUpMax={QUICK_ANSWER_QUESTION_MAX}
        onMakeScroll={() => makeScroll?.(stopId, card.passage, answered?.question)}
        onReport={() => {
          if (answered !== undefined) report(answered.id);
        }}
        onFollowUp={(question) => void quick.session.ask({ stopId, passage: card.passage, question })}
        onClose={() => quick.session.dismiss(stopId)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  answer: { marginTop: 18 },
});
