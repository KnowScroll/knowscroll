/** The galaxy's renderer, three.js and its shaders come in on first use, never with the main bundle. */
export const loadGalaxyRenderer = () => import('./galaxy-renderer');
