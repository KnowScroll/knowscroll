import { useEffect, useEffectEvent, useState } from 'react';
import { useFoundHere, type FoundMessage } from './found-message';

/**
 * Brings the message a search found into the chat that is open here. It can be from long ago, so the messages around it are
 * asked for first.
 */
export function useOpenFound({
  ready,
  openAt,
}: {
  /** The chat has been read. */
  readonly ready: boolean;
  readonly openAt: (sequence: number, around: string) => Promise<boolean>;
}): {
  /** The message, once the chat has it. */
  readonly found: FoundMessage | undefined;
  /** The page was opened for it and does not have it yet: nothing else is shown, so that the chat is never seen at its end first. */
  readonly waits: boolean;
  readonly failed: boolean;
  readonly again: () => void;
} {
  const here = useFoundHere();
  const found = here?.found;
  const [opened] = useState(found);
  const [tries, setTries] = useState(0);
  const [answer, setAnswer] = useState<{ readonly found: FoundMessage; readonly there: boolean }>();
  /** The chat stands at its end then, so what is new there can be read. */
  const staysAtTheEnd = useEffectEvent(() => here?.sawLatest());
  useEffect(() => {
    if (found === undefined || !ready) return;
    let wanted = true;
    void openAt(found.sequence, found.around).then((there) => {
      if (!wanted) return;
      setAnswer({ found, there });
      if (!there) staysAtTheEnd();
    });
    return () => {
      wanted = false;
    };
  }, [found, ready, openAt, tries]);
  const answered = found !== undefined && answer?.found === found ? answer : undefined;
  return {
    found: answered?.there === true ? found : undefined,
    waits: found !== undefined && found === opened && answered === undefined,
    failed: answered?.there === false,
    again: () => setTries((n) => n + 1),
  };
}
