/** A star or planet born in the sky (`birth/`): how big each held or growing place is drawn, and where the core stands on screen. */
import * as THREE from 'three';
import type { BuiltSpace } from '../space/scene/build-scene';
import { projectDisc } from './screen-projection';
import type { ViewSize } from './voyage-chains';
import type { VoyageControl } from './voyage-control';

export function createDriverBirth(control: VoyageControl) {
  /** The star whose core the stage draws this frame (`birth/`), and the birth's time; null for none. */
  let coreWanted: { readonly systemId: string; readonly t: number; readonly first: boolean } | null = null;
  const corePoint = new THREE.Vector3();
  return {
    /**
     * A new star or planet held back for its birth in the sky, growing in, or being born (`birth/`): after `showOnly`,
     * which sets what is drawn afresh.
     */
    grow(space: BuiltSpace) {
      const birth = control.birth?.frame(performance.now()) ?? null;
      if (birth !== null) {
        const far = new Set<string>();
        for (const [id, scale] of birth.grow) if (space.grow(id, scale) === 'far' && scale < 1) far.add(id);
        control.birth?.placeFar(far);
      }
      coreWanted = birth?.core ?? null;
    },
    /** Where the held or opening star's sun stands on screen, and its size there at full growth; null off screen. */
    placeCore(space: BuiltSpace, size: ViewSize) {
      const holder = control.birth;
      if (holder === undefined || holder === null) return;
      const wanted = coreWanted;
      const anchor =
        wanted === null
          ? undefined
          : space.anchors.find((candidate) => candidate.kind === 'system' && candidate.id === wanted.systemId);
      if (wanted === null || anchor === undefined) {
        holder.placeCore(null);
        return;
      }
      anchor.object.getWorldPosition(corePoint);
      const disc = projectDisc(corePoint, anchor.radius, space.camera, size);
      if (disc === null) {
        holder.placeCore(null);
        return;
      }
      holder.placeCore({ x: disc.x, y: disc.y, sunPx: disc.radiusPx, t: wanted.t, first: wanted.first });
    },
  };
}
