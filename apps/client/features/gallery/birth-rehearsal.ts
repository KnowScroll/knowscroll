/**
 * `?scene=voyage&birth=1` of the developer space gallery: the birth of a first star, rehearsed over the labelled sample
 * places with no account. The page starts on an empty universe; a moment later the sample's first star (with its
 * planets) arrives, and a story for it is "read" and "claimed" by this script instead of a server. The stage, its hold
 * and the driver are the Universe's own; only the story's source is authored here. Nothing is sent anywhere.
 */
import type { FormationPresentationState, UniverseSceneState } from '@knowscroll/client-core';
import type { FormationPresentationFact } from '@knowscroll/contracts';
import { BIRTH_SECONDS } from '../universe/voyage/birth/birth-curve';
import type { FormationSource, SkyBirthStore } from '../universe/voyage/birth/sky-birth';
import type { SampleScene } from './sample-universe';

/** When the first star arrives, and how long its story takes to be read and claimed, in ms. */
export const REHEARSAL_ARRIVES_MS = 1200;
const REHEARSAL_CLAIMED_MS = 400;

/** Where the rehearsal is: the page reports it (`voyage-birth-phase`) so a test waits on it, never on a moment. */
export type RehearsalPhase = 'empty' | 'held' | 'playing' | 'done' | 'card';

export interface BirthRehearsal {
  /** The sample's first star alone, with its planets and their regions. */
  readonly firstStar: SampleScene;
  readonly formation: FormationSource;
  /** Plays the script once: `show` is told the scene to draw and `phase` each step. Returns a stop. */
  readonly run: (
    store: SkyBirthStore,
    show: (scene: SampleScene) => void,
    phase: (phase: RehearsalPhase) => void,
  ) => () => void;
}

/**
 * The geography a stage reads to tell a new place from an old one (`use-birth-hold.ts`), for the sample places shown: a
 * friend's-map session, which the gallery draws with, keeps none. Only what that reading needs is filled in.
 */
export function rehearsedGeography(scene: SampleScene): UniverseSceneState['geography'] {
  const objects = scene.descriptors.map((descriptor) => ({
    id: descriptor.objectId,
    kind: descriptor.kind,
    parent: { id: descriptor.parentId ?? '' },
  }));
  // Authored for the gallery: the stage reads `objects` alone (ids, kinds and parents).
  return { objects } as unknown as UniverseSceneState['geography'];
}

export const EMPTY_SAMPLE: SampleScene = { descriptors: [], looks: [], stations: [] };

export function createBirthRehearsal(scene: SampleScene): BirthRehearsal {
  const system = scene.descriptors.find((descriptor) => descriptor.kind === 'system');
  const own = new Set(system === undefined ? [] : [system.objectId]);
  for (const descriptor of scene.descriptors) if (own.has(descriptor.parentId ?? '')) own.add(descriptor.objectId);
  for (const descriptor of scene.descriptors) if (own.has(descriptor.parentId ?? '')) own.add(descriptor.objectId);
  const descriptors = scene.descriptors.filter((descriptor) => own.has(descriptor.objectId));
  const firstStar: SampleScene = {
    descriptors,
    looks: scene.looks.filter((look) => own.has(look.objectId)),
    stations: [],
  };
  const star = descriptors.find((descriptor) => descriptor.kind === 'star');
  const planet = descriptors.find((descriptor) => descriptor.kind === 'planet');
  const revision = { revision: 1, structureRevision: 1, activityRevision: 0 };
  const target = (objectId: string, parentId: string, kind: 'system' | 'star' | 'planet', label: string) => ({
    objectId,
    parentId,
    kind,
    objectRevision: 1,
    label,
    truthStatus: 'factual' as const,
  });
  const fact: FormationPresentationFact | null =
    system === undefined || star === undefined || planet === undefined
      ? null
      : {
          transitionId: '0199e000-0000-7000-8000-00000000b127',
          recordedAt: new Date(0).toISOString(),
          geography: revision,
          targets: [
            target(system.objectId, system.parentId ?? system.objectId, 'system', 'A sample star'),
            target(star.objectId, system.objectId, 'star', 'A sample star'),
            target(planet.objectId, system.objectId, 'planet', 'A sample planet'),
          ],
          sequence: {
            kind: 'planet',
            planetId: planet.objectId,
            newSystem: { systemId: system.objectId, starId: star.objectId },
            durationMs: 2400,
          },
        };
  let state: FormationPresentationState = { status: 'idle' };
  const listeners = new Set<() => void>();
  const set = (next: FormationPresentationState) => {
    state = next;
    for (const listener of [...listeners]) listener();
  };
  const formation: FormationSource = {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    firstStar,
    formation,
    run(store, show, phase) {
      const timers: ReturnType<typeof setTimeout>[] = [];
      const at = (ms: number, step: () => void) => timers.push(setTimeout(step, ms));
      phase('empty');
      at(REHEARSAL_ARRIVES_MS, () => {
        set({ status: 'reading' });
        show(firstStar);
        phase('held');
      });
      at(REHEARSAL_ARRIVES_MS + REHEARSAL_CLAIMED_MS, () => {
        if (fact === null || planet === undefined || system === undefined) return;
        set({ status: 'ready', fact });
        if (store.modeFor(fact) !== 'sky') {
          set({ status: 'final' });
          phase('card');
          return;
        }
        store.play({
          transitionId: fact.transitionId,
          kind: 'star',
          systemId: system.objectId,
          planetId: planet.objectId,
          startedAt: performance.now(),
        });
        set({ status: 'presenting', fact });
        phase('playing');
        at(BIRTH_SECONDS * 1000, () => {
          store.end(fact.transitionId);
          set({ status: 'final' });
          phase('done');
        });
      });
      return () => timers.forEach(clearTimeout);
    },
  };
}
