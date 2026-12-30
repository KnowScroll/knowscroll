import { useCallback, useMemo } from 'react';
import type { Staging } from '@knowscroll/scroll-model/stage';
import type { StoryFrame } from './frame';
import { lateStage } from './stage/load-stage';
import { useLate } from './use-late';

/**
 * Tells at which positions the picture is pale at its top, where the title of a cover and the clock of the phone stand on it: what is
 * there has to be dark then. Beside the picture they stand on the dark ground, and before the drawings are here there is only the ground.
 */
export function usePaleTop(staging: Staging | undefined, frame: StoryFrame): (position: number) => boolean {
  const stage = useLate(lateStage);
  const isPale = useMemo(() => staging && stage?.paleTopOf(staging), [stage, staging]);
  return useCallback((position) => !frame.beside && isPale?.(position) === true, [isPale, frame.beside]);
}
