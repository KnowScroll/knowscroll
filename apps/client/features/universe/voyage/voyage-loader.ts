/**
 * The seam between the trial's stage and three.js. The stage and the controller reach the main bundle, the driver does
 * not, so the driver is loaded here, on the first draw, and handed to the map's renderer.
 */
import type { loadSpaceRenderer } from '../space/load-space-renderer';
import type { VoyageControl } from './voyage-control';

/**
 * Loads the map's own renderer with the trial's camera driving it, on first use. Both come in on demand through
 * `universe-gl.ts`, the one door to three.js, so none of it is in the bundle every other screen loads: this file is the
 * only place that asks for the driver at runtime.
 */
export const loadVoyageRenderer =
  (control: VoyageControl): typeof loadSpaceRenderer =>
  () =>
    import('../space/universe-gl').then((gl) => ({
      createSpaceRenderer: (surface, definition, options) =>
        gl.createSpaceRenderer(surface, definition, { ...options, driver: gl.createVoyageDriver(control) }),
    }));
