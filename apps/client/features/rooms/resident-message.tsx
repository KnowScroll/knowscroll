import { StyleSheet, View } from 'react-native';
import type {
  AiContributionKind,
  ResidentColour,
  ResidentRole,
  RoomKit,
  RoomMessageAsk,
  RoomSpeechTrigger,
} from '@knowscroll/contracts';
import { content, spacing } from '@knowscroll/design-tokens';
import { Button, Text } from '@knowscroll/ui';
import { AiLabel } from './ai-label';
import { ResidentMark, residentColourOf } from './identity/room-emblem';
import { useGroundInk, useQuietButton, useResidentInk } from './identity/room-ground';
import { askedLine } from './ask-words';

/** What an AI contribution is, in words: "A counterexample", never a score. */
export const KIND_WORDS = {
  conversation: 'Reply',
  explanation: 'Explanation',
  assumption: 'An assumption to check',
  perspective: 'Another perspective',
  counterexample: 'A counterexample',
  find: 'A find',
} as const satisfies Record<AiContributionKind, string>;

/**
 * Why a resident spoke without being asked, in one line. Built from the trigger the server names, never from
 * anything the model wrote, so it can only say what the room's rules did.
 */
export const WHY_WORDS = {
  unanswered_question: 'Answering a question nobody had answered yet',
  conversation_starter: 'Starting a conversation after a quiet spell',
  overstated_claim: 'Asking about something said very strongly',
  answer_overstated: 'Replying to something said very strongly above',
  feed_find: 'Found something in the library that this room has not seen',
  scene: 'Talking it over while you are here',
  room_opened: 'The room opened',
} as const satisfies Record<RoomSpeechTrigger, string>;

/** What a scene's last line says about itself: it is the one that asks a person in. */
export const ASKS_IN_WORDS = 'Asks a person in';

/**
 * The head of a resident's message: its name, the AI label that never comes off, what kind of contribution it is and
 * why it spoke: because a member asked ("Asked by Lena · The other side") or, when it spoke on its own, the reason the
 * room's rules named. The name goes first, so a reader sees who is speaking and, beside it, that it is an AI.
 */
export function ResidentHeader({
  name,
  label,
  suggestion,
  trigger,
  asksIn = false,
  ask,
  ownPersonId,
  kit,
  resident,
}: {
  readonly name: string;
  readonly label: string;
  readonly suggestion: AiContributionKind | undefined;
  readonly trigger: RoomSpeechTrigger | undefined;
  /** This is the last line of a scene, the one that asks a person in. */
  readonly asksIn?: boolean;
  readonly ask?: RoomMessageAsk | undefined;
  readonly ownPersonId?: string | undefined;
  /** The room's kit and which resident this is: the mark it wears in this room (D-170). Absent, no mark is drawn. */
  readonly kit?: RoomKit | undefined;
  readonly resident?: { readonly role: ResidentRole; readonly colour: ResidentColour } | undefined;
}) {
  // Straight on the room's ground (General) these lines take the kit's ink; on a plain page they keep paper's.
  const ink = useGroundInk(content.ink);
  const inkSoft = useGroundInk(content.ink2);
  const nameInk = useResidentInk(resident === undefined ? content.ink : residentColourOf(resident.colour));
  return (
    <View style={styles.head} testID="resident-header">
      <View style={styles.line}>
        {kit === undefined || resident === undefined ? null : (
          <ResidentMark kit={kit} resident={resident} testID="resident-mark" />
        )}
        <Text variant="ui" color={resident === undefined ? ink : nameInk} testID="resident-name">
          {name}
        </Text>
        <AiLabel label={label} ringLabel="resident, AI" />
        {suggestion === undefined ? null : (
          <Text variant="metaS" color={inkSoft}>
            {KIND_WORDS[suggestion]}
          </Text>
        )}
      </View>
      {trigger === undefined ? null : (
        <Text variant="metaS" color={inkSoft} testID="resident-why">
          {asksIn ? ASKS_IN_WORDS : WHY_WORDS[trigger]}
        </Text>
      )}
      {ask === undefined ? null : (
        <Text variant="metaS" color={inkSoft} testID="resident-asked">
          {askedLine(ask, ownPersonId)}
        </Text>
      )}
    </View>
  );
}

/**
 * The one line a Quieter reader sees in place of a resident's unprompted message. The words are one tap away.
 */
export function FoldedResident({ name, onShow }: { readonly name: string; readonly onShow: () => void }) {
  const ink = useGroundInk(content.ink2);
  const quiet = useQuietButton();
  return (
    <View style={styles.line} testID="resident-folded">
      <Text variant="metaS" color={ink}>
        {name} added something.
      </Text>
      <Button label="Show" size="sm" variant={quiet} onPress={onShow} testID="resident-show" />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing[1] },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing[2] },
});
