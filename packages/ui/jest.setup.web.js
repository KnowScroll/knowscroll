// jsdom has no media queries, and Reanimated asks for the reduced-motion one as it loads. Tests pin motion through
// `DisplayProvider`, so the answer here is always "no preference".
globalThis.matchMedia ??= (media) => ({
  media,
  matches: false,
  onchange: null,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  addListener: () => undefined,
  removeListener: () => undefined,
  dispatchEvent: () => false,
});
