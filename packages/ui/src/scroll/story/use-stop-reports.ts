import { useEffect } from 'react';
import type { StoryFrame } from './frame';
import type { StoryReaderProps } from './story-reader.types';
import { usePaleTop } from './use-pale-top';
import { useReadingReport } from './use-reading-report';

type ReportProps = Pick<StoryReaderProps, 'scroll' | 'observer' | 'paused' | 'onStopChange' | 'onPaleTop'>;

/** Tells the reading record and the screen which paragraph is being read, and the screen how pale the picture is there. */
export function useStopReports(
  { scroll, observer, paused, onStopChange, onPaleTop }: ReportProps,
  frame: StoryFrame,
  /** The paragraph being read, or null on the cover. */
  paragraph: number | null,
): { readonly stopId: string | undefined; readonly isPaleAt: (position: number) => boolean } {
  const stopId = paragraph === null ? undefined : scroll.paragraphs[paragraph]?.id;
  useReadingReport(observer, paused, stopId);
  useEffect(() => {
    onStopChange?.(stopId);
  }, [onStopChange, stopId]);
  const isPaleAt = usePaleTop(scroll.staging, frame);
  const paleTop = isPaleAt(paragraph === null ? 0 : paragraph + 1);
  useEffect(() => {
    onPaleTop?.(paleTop);
  }, [onPaleTop, paleTop]);
  return { stopId, isPaleAt };
}
