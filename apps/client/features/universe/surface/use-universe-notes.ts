/** What your own Universe has the note line say (Round 7.3): Lately turned on, and "Home." after the crossing home. */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  answerHomeNote,
  homeNote,
  homeNoteAsked,
  lastLandedLabel,
  LATELY_NOTE,
  showNote,
  subscribeNote,
} from '../universe-note';
import type { UniverseMapSession, UniverseViewState } from '../universe-session';

export function useUniverseNotes({
  own,
  session,
  state,
}: {
  readonly own: boolean;
  readonly session: UniverseMapSession;
  readonly state: UniverseViewState;
}) {
  // The new look's note line (Round 7.3): Lately turned on, and "Home." after the crossing home. Only on your own Universe.
  const latelyWas = useRef(state.lately);
  useEffect(() => {
    const was = latelyWas.current;
    latelyWas.current = state.lately;
    if (own && !was && state.lately) showNote(LATELY_NOTE, 'own');
  }, [own, state.lately]);
  // The film home asked for "Home." (a friend's screen asks, this one answers once its map is in hand): where you last
  // landed, when that place is still here, else nothing.
  const homeAsked = useSyncExternalStore(subscribeNote, homeNoteAsked, homeNoteAsked);
  const mapKnown = state.read.status !== 'idle' && state.read.status !== 'loading';
  useEffect(() => {
    if (!own || !homeAsked || !mapKnown) return;
    const text = homeNote(lastLandedLabel(state.lastPlace, session.places()));
    answerHomeNote();
    if (text !== null) showNote(text, 'own');
  }, [own, homeAsked, mapKnown, state.lastPlace, session]);
}
