import type { GalaxyFallStage } from './galaxy-fall-stage';

/** The fall's stage, in a file of its own. On its own here, because a test cannot fetch a file late. */
export const fetchGalaxyFallStage = (): Promise<typeof GalaxyFallStage> =>
  import('./galaxy-fall-stage').then((module) => module.GalaxyFallStage);
