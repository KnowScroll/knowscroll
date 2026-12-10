import { createContext, useContext, useMemo, type ReactElement, type ReactNode } from 'react';
import type { LivePicture } from '@knowscroll/scroll-model';

/**
 * The live code programs the server sent with a Scroll's document (#895, D-477), by the id of the picture each is for. The reader
 * puts them here once and a picture asks for its own, so no figure, hold or cover has to pass them along. Without a provider (a
 * client that did not declare the capability, a world with the switch off, a Scroll with none) every picture asks and gets nothing:
 * it is drawn as always.
 */
const NONE: ReadonlyMap<string, LivePicture> = new Map();
const Programs = createContext<ReadonlyMap<string, LivePicture>>(NONE);

export function LiveProgramsProvider({
  programs,
  children,
}: {
  readonly programs: readonly LivePicture[] | undefined;
  readonly children: ReactNode;
}): ReactElement {
  const byPicture = useMemo(
    () => (programs === undefined || programs.length === 0 ? NONE : new Map(programs.map((p) => [p.pictureId, p]))),
    [programs],
  );
  return <Programs.Provider value={byPicture}>{children}</Programs.Provider>;
}

/** The program stored for this picture of the document, if the server sent one. */
export function useLiveProgram(pictureId: string): LivePicture | undefined {
  return useContext(Programs).get(pictureId);
}
