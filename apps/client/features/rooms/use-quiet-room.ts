import { useRouter } from 'expo-router';
import { useState } from 'react';
import { closeThen } from '../../platform/close-then';
import { discussionHref } from './room-links';

interface QuietRoom {
  readonly questions: { readonly open: boolean; readonly setOpen: (open: boolean) => void };
  /** Opens a question's discussion; from the questions sheet it waits for the sheet's own Back on the web. */
  readonly openQuestion: (discussionId: string) => void;
}

/**
 * What the quiet room (R3 F) needs on a member's screen: whether its questions sheet is open and the way into a question, from the
 * sheet or from the card that says a person answered.
 */
export function useQuietRoom(roomId: string): QuietRoom {
  const router = useRouter();
  const [questioning, setQuestioning] = useState(false);
  return {
    questions: { open: questioning, setOpen: setQuestioning },
    openQuestion(discussionId) {
      const open = () => router.push(discussionHref(roomId, discussionId));
      // From the questions sheet the sheet closes first and the screen opens after its own Back (D-238); from the card there is no sheet.
      if (questioning) closeThen(() => setQuestioning(false), open);
      else open();
    },
  };
}
