import { useCallback, useEffect, useState } from 'react';
import { callInChat, callKey, type CallInChat, type CallThere, type OwnPlace } from '@knowscroll/client-core';
import type { ThreadCall } from '@knowscroll/contracts';
import type { useThreadCalls } from './use-thread-calls';

/** What is at the end of the thread, and what the person picked in it. */
interface There extends CallThere {
  readonly pick?: { readonly key: string; readonly option: number };
  /** The reveal that is new here, by its key: it comes with its motion. */
  readonly arrives?: string | undefined;
}
const NOTHING: There = { part: undefined, held: false, asked: undefined };

export interface CallShown extends CallInChat {
  readonly picked: number | undefined;
  /** The question changed while the person was choosing, so what they picked is gone. */
  readonly changed: boolean;
  readonly arrives: boolean;
}

/**
 * The call at the end of a thread (D-512): which one stands there, the pick in it, and what this device remembers. While
 * another screen is in front nothing changes here, so a reveal that came meanwhile is seen when the person is back.
 */
export function useCallInChat({
  calls,
  own,
  front,
  inView,
}: {
  readonly calls: ReturnType<typeof useThreadCalls>;
  /** The person's own shared place. */
  readonly own: OwnPlace | undefined;
  readonly front: boolean;
  /** The end of the chat can be seen. */
  readonly inView: boolean;
}): {
  readonly shown: CallShown | undefined;
  /** How many times a card was put away here: what had the focus went with it. */
  readonly putAway: number;
  readonly pick: (option: number) => void;
  readonly lock: () => void;
  readonly away: () => void;
  /** Shows the answers the person was not shown unasked. */
  readonly show: () => void;
  /** Brings a part's call back to the end of the chat, whatever it is. */
  readonly bring: (part: number) => void;
} {
  const { controller, state, seen, markSeen, away, setAway } = calls;
  const known = { calls: state.calls, own };
  const [inFront, setInFront] = useState(known);
  if (front && (inFront.calls !== known.calls || inFront.own !== known.own)) setInFront(known);
  const now = front ? known : inFront;
  const [there, setThere] = useState(NOTHING);
  const [putAway, setPutAway] = useState(0);

  const found = callInChat(now.calls, { seen, away, own: now.own }, there);
  const key = found === undefined ? undefined : callKey(found.call);
  const isNew = found?.call.stage === 'revealed' && !found.covered && !seen.has(key!);
  // Adjusted while rendering, so the card does not change the moment its reveal is marked as seen.
  if (found?.call.part !== there.part)
    setThere({ ...NOTHING, part: found?.call.part, arrives: isNew ? key : undefined });
  else if (isNew && there.arrives !== key) setThere({ ...there, arrives: key });

  const reveal = found?.call.stage === 'revealed' && !found.covered ? found.call : undefined;
  useEffect(() => {
    if (reveal !== undefined && front && inView) markSeen(reveal);
  }, [front, inView, markSeen, reveal]);

  const choosing = found?.call.stage === 'open' ? there.pick : undefined;
  const picked = choosing?.key === key ? choosing?.option : undefined;
  const changed = choosing !== undefined && choosing.key !== key;
  const bring = useCallback(
    (part: number) => {
      const call = state.calls.find((one: ThreadCall) => one.part === part);
      if (call === undefined) return;
      setAway(call, false);
      setThere((before) =>
        before.part === part
          ? { ...before, held: true, asked: callKey(call) }
          : { part, held: true, asked: callKey(call) },
      );
    },
    [setAway, state.calls],
  );
  return {
    shown: found === undefined ? undefined : { ...found, picked, changed, arrives: there.arrives === key },
    putAway,
    pick: (option) => {
      if (key !== undefined) setThere({ ...there, held: true, pick: { key, option } });
    },
    lock: () => {
      if (found !== undefined && picked !== undefined) void controller.lock(found.call, picked);
    },
    away: () => {
      if (found === undefined) return;
      if (found.call.stage === 'revealed' && !found.covered) markSeen(found.call);
      else setAway(found.call, true);
      setThere(NOTHING);
      setPutAway(putAway + 1);
    },
    show: () => setThere({ ...there, held: true, asked: key }),
    bring,
  };
}
