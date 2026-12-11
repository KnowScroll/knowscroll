/**
 * The galaxy's renderer comes in on first use, never with the main bundle. It goes through the one door to three.js
 * (`../../space/universe-gl.ts`), so three.js keeps a single chunk of its own.
 */
export const loadGalaxyRenderer = () =>
  import('../../space/universe-gl').then(({ createGalaxyRenderer }) => ({ createGalaxyRenderer }));
