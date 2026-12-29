/** Something that is loaded once, when it is first needed, and that many parts of the page wait for. */
export interface Late<Value> {
  readonly now: () => Value | null;
  readonly load: () => void;
  readonly follow: (listener: () => void) => () => void;
}

/** A load that fails is tried again the next time somebody asks: a phone loses its network for a moment. */
export function createLate<Value>(fetch: () => Promise<Value>): Late<Value> {
  const listeners = new Set<() => void>();
  let value: Value | null = null;
  let loading = false;
  return {
    now: () => value,
    load() {
      if (loading || value !== null) return;
      loading = true;
      fetch().then(
        (loaded) => {
          value = loaded;
          for (const listener of listeners) listener();
        },
        () => {
          loading = false;
        },
      );
    },
    follow(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
