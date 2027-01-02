/** How long a picture has been on the screen before it leans, and how long it leans. */
const AFTER_MS = 800;
const LEANS_MS = 1500;

export interface Hint {
  /** The picture is there, and the person may be left to look at it. */
  readonly start: () => void;
  /** The person touched it, pressed a key or reads on. It does not start again on this picture. */
  readonly end: () => void;
  /** Something lies over it. It may start again. */
  readonly stop: () => void;
}

/** The first time a person meets something with parts, it leans to the side once and shows the edge of the next one. */
export function createHint(lean: () => boolean, back: () => void): Hint {
  let later: ReturnType<typeof setTimeout> | undefined;
  let leaning = false;
  let over = false;
  const stop = () => {
    clearTimeout(later);
    if (leaning) back();
    leaning = false;
  };
  return {
    start: () => {
      if (over) return;
      clearTimeout(later);
      later = setTimeout(() => {
        leaning = lean();
        if (!leaning) return;
        over = true;
        later = setTimeout(stop, LEANS_MS);
      }, AFTER_MS);
    },
    stop,
    end: () => {
      over = true;
      stop();
    },
  };
}
