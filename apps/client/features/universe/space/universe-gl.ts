/**
 * The one door to three.js. Every renderer that draws with it (the map, the first open, the crossing, the trial's
 * camera driver, the gallery's galaxy) is gathered here, and every loader (`load-space-renderer.ts`,
 * `load-crossing-renderer.ts`, `../voyage/voyage-loader.ts`, `../voyage/galaxy/load-galaxy-renderer.ts`) imports this
 * file and nothing else on demand. Metro's chunking puts a module that two lazy chunks share into `__common`, which
 * every first visit downloads; with four doors, three.js was shared and so landed there. With one door three.js has one
 * owner, a chunk of its own that loads when the Universe first draws. `universe-gl.test.ts` holds the rule: nothing
 * outside this chunk imports three.js.
 */
export { createCrossingRenderer } from '../crossing/crossing-renderer';
export { createGalaxyRenderer } from '../voyage/galaxy/galaxy-renderer';
export { createVoyageDriver } from '../voyage/voyage-driver';
export { createFirstOpenRenderer } from './first-open-renderer';
export { createSpaceRenderer } from './space-renderer';
