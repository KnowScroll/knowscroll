/** Persisted bounded appearance. Meaning, evidence and acknowledgement remain with their owners. */
export type {
  ProjectScene,
  BackfillSceneLooks,
  ReadOwnSceneManifest,
  ReadOwnSceneChunk,
  ReadOwnSceneSky,
} from './application/ports.js';
export { projectSceneQueue, backfillLooksQueue } from './events.js';
export const PROJECT_SCENE = Symbol('scenes.project');
export const BACKFILL_SCENE_LOOKS = Symbol('scenes.backfillLooks');
export const READ_OWN_SCENE_MANIFEST = Symbol('scenes.readManifest');
export const READ_OWN_SCENE_CHUNK = Symbol('scenes.readChunk');
export const READ_OWN_SCENE_SKY = Symbol('scenes.readSky');

export type { FormationUseCases } from './application/ports.js';
export { expireFormationQueue, recoverFormationQueue } from './events.js';
export const FORMATION_PRESENTATIONS = Symbol('scenes.formationPresentations');

/** The mark of the moment a subject becomes a galaxy: read, claim, finish (#982, D-493). Own scope only. */
export type { GalaxyMomentUseCases } from './application/ports.js';
export const GALAXY_MOMENTS = Symbol('scenes.galaxyMoments');
