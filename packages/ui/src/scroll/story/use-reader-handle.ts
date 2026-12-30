import { useCallback, useImperativeHandle, useState, type Ref } from 'react';
import type { Scroll } from '@knowscroll/scroll-model';
import type { ReaderHandle } from '../reader/reader-commands';

export interface TextVersion {
  readonly on: boolean;
  readonly toggle: () => void;
}

/** Whether the pictures are in words too. The screen is told, because it may have to build the reader again. */
export function useTextVersion(starts: boolean, onChange: ((on: boolean) => void) | undefined): TextVersion {
  const [on, setOn] = useState(starts);
  const toggle = useCallback(() => {
    setOn(!on);
    onChange?.(!on);
  }, [on, onChange]);
  return { on, toggle };
}

/** What a screen can ask of its reader: where the person is, to go to a paragraph, and the text version. */
export function useReaderHandle(
  handleRef: Ref<ReaderHandle> | undefined,
  scroll: Scroll,
  stopId: string | undefined,
  goTo: (position: number) => void,
  textVersion: TextVersion,
): void {
  const { on, toggle } = textVersion;
  useImperativeHandle(
    handleRef,
    () => ({
      capture: () => (stopId === undefined ? { kind: 'cover' } : { kind: 'paragraph', stopId }),
      jumpToStop: (id) => {
        const index = scroll.paragraphs.findIndex((each) => each.id === id);
        if (index >= 0) goTo(index + 1);
      },
      toggleTextVersion: () => {
        toggle();
        return true;
      },
      view: () => ({ hasTextVersion: true, textVersionOn: on }),
    }),
    [scroll, stopId, goTo, on, toggle],
  );
}
