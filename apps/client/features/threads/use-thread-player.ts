import { useRef, useState } from 'react';
import type { ReelDocument } from '@knowscroll/contracts';
import type { ReelControls, ReelPositionHandle } from '@knowscroll/ui';

/** What the Reel does, for the round button in the header. `opening` is before its first picture is there. */
export type PlayerState = 'opening' | 'playing' | 'paused' | 'ended' | 'failed';

/** A Reel moment the person is about to share: the revision actually playing and where it was. */
interface ShareableMoment {
  readonly document: ReelDocument;
  readonly positionMs: number;
}

/** The Reel an open thread plays, and what its screen can do with it (D-509). Nothing plays until `watch`. */
export function useThreadPlayer() {
  /** `time` counts the tries: pressing Watch after a Reel could not be opened is a new one. */
  const [reel, setReel] = useState<{ readonly assetId: string; readonly time: number }>();
  const [state, setState] = useState<PlayerState>('opening');
  const [document, setDocument] = useState<ReelDocument>();
  const [moment, setMoment] = useState<ShareableMoment>();
  /** The player was just put away, and its buttons with it: the focus goes back to the conversation. */
  const [putAway, setPutAway] = useState(false);
  const positionRef = useRef<ReelPositionHandle>(null);
  const controlsRef = useRef<ReelControls>(null);
  const toggle = () => controlsRef.current?.toggle();
  const positionMs = () => positionRef.current?.capture()?.positionMs;
  return {
    reel,
    /** It is open, so a moment of it can be shared. */
    opened: document !== undefined,
    state,
    putAway,
    moment,
    positionMs,
    positionRef,
    controlsRef,
    /** Is there already: it plays on, when a sheet or the person had stopped it. */
    watch: (assetId: string) => {
      if (reel?.assetId === assetId && state !== 'failed') {
        // After the sheet this was pressed in has closed, which may give the playing back by itself.
        setTimeout(() => {
          if (positionRef.current?.capture()?.playing === false) toggle();
        }, 0);
        return;
      }
      setPutAway(false);
      setState('opening');
      setDocument(undefined);
      setReel({ assetId, time: (reel?.time ?? 0) + 1 });
    },
    toggle,
    onState: setState,
    onOpened: setDocument,
    onClose: () => {
      setReel(undefined);
      setDocument(undefined);
      setPutAway(true);
    },
    /** Asks which moment of it to share. Nothing happens before it is open. */
    share: () => {
      if (document !== undefined) setMoment({ document, positionMs: positionMs() ?? 0 });
    },
    shared: () => setMoment(undefined),
  };
}
