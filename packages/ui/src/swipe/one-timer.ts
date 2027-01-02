/** Something that happens later. What is asked for after it takes its place. */
export interface OneTimer {
  readonly after: (ms: number, act: () => void) => void;
  readonly clear: () => void;
}

export function createOneTimer(): OneTimer {
  let later: ReturnType<typeof setTimeout> | undefined;
  const clear = () => clearTimeout(later);
  return {
    after: (ms, act) => {
      clear();
      later = setTimeout(act, ms);
    },
    clear,
  };
}
