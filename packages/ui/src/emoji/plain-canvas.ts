type GetContext = (this: unknown, kind: string, setting?: object) => unknown;

/**
 * Runs the player's drawing with every canvas it makes in ordinary memory, not on the graphics card. For each mask in an
 * emoji it draws on a helper canvas and copies it back, and waiting for the card held up the page for up to half a second.
 * The player has no setting for this. Nothing else can run before `run` is done, so no other canvas is touched.
 */
export function inPlainMemory<T>(run: () => T): T {
  const kinds = [
    HTMLCanvasElement.prototype,
    ...(typeof OffscreenCanvas === 'undefined' ? [] : [OffscreenCanvas.prototype]),
  ] as unknown as { getContext: GetContext }[];
  const before = kinds.map((kind) => kind.getContext);
  for (const [n, kind] of kinds.entries()) {
    const get = before[n];
    kind.getContext = function (name, setting) {
      return get?.call(this, name, { ...setting, willReadFrequently: true });
    };
  }
  try {
    return run();
  } finally {
    for (const [n, kind] of kinds.entries()) {
      const get = before[n];
      if (get !== undefined) kind.getContext = get;
    }
  }
}
