/** Something that is loaded once, when it is first needed, and that many parts of the page wait for. */
export interface Late<Value> {
  readonly now: () => Value | null;
  /** It did not come although the network is there. Only loading the page again can help: after a deploy the file may be gone. */
  readonly missing: () => boolean;
  readonly load: () => void;
  readonly follow: (listener: () => void) => () => void;
}

export interface Network {
  readonly isOn: () => boolean;
  /** Calls back once, when the network returns. The same callback given twice is called once. */
  readonly whenBack: (callback: () => void) => void;
}

/** A phone loses its network for a moment: a load that fails is tried again after each of these waits, and then given up. */
const WAITS = [1_000, 4_000];

/** After it was given up it is tried again only when the network returns, or when another part of the page asks for it. */
export function createLate<Value>(fetch: () => Promise<Value>, network: Network): Late<Value> {
  const listeners = new Set<() => void>();
  let value: Value | null = null;
  let missing = false;
  let loading = false;
  const tell = () => {
    for (const listener of listeners) listener();
  };
  const attempt = (waits: readonly number[]): void => {
    fetch().then(
      (loaded) => {
        value = loaded;
        missing = false;
        tell();
      },
      () => {
        const [wait, ...later] = waits;
        if (wait !== undefined) {
          setTimeout(() => attempt(later), wait);
          return;
        }
        loading = false;
        missing = network.isOn();
        network.whenBack(load);
        tell();
      },
    );
  };
  const load = (): void => {
    if (loading || value !== null) return;
    loading = true;
    attempt(WAITS);
  };
  return {
    now: () => value,
    missing: () => missing,
    load,
    follow(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
