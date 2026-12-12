import * as THREE from 'three';
import { additive, hazeUniforms, type Built, type SceneContext } from './context';
import { SUN_FRAGMENT, WORLD_VERTEX } from './shaders';

/**
 * An orange sun with a pulsing haze. The sun is always orange (design rule 4); the system's haze
 * family colours only the halo around it. A quiet system dims the glow.
 */
/** A sun and the one thing a camera move may change about it: how much of its glow shows up close. */
export interface BuiltSun extends Built {
  /**
   * Lights the sun by `share`, 0 to 1 (a finger on its name, `voyage/touch-light.ts`): its two glows swell and shine a
   * little more, shown at once. Only the glows change; the disc does not.
   */
  readonly setLift: (share: number) => void;
  /**
   * Shares of the bloom and the inner glow that show, and of the sun itself (its disc and both glows); 1, 1 and 1 at
   * rest. The trial look shrinks the whole sun away near a planet, whose stop shows no sun.
   */
  readonly setCloseUp: (bloom: number, glow: number, body?: number) => void;
}

/** At a full share of light the sun's glows are drawn this much wider, and shine this much brighter (capped at full). */
const LIFT_SWELL = 0.3;
const LIFT_SHINE = 0.35;

export function makeSun(radius: number, context: SceneContext): BuiltSun {
  const group = new THREE.Group();
  const glowScale = context.calm ? 0.22 : 1;
  const innerOpacity = 0.95 * glowScale;
  const bloomOpacity = 0.85 * glowScale;
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 40, 20),
    new THREE.ShaderMaterial({
      vertexShader: WORLD_VERTEX,
      fragmentShader: SUN_FRAGMENT,
      uniforms: hazeUniforms(context),
    }),
  );
  const inner = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: context.sprites.glow,
      color: new THREE.Color(1, 0.72, 0.38),
      opacity: innerOpacity,
      ...additive,
    }),
  );
  const bloom = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: context.sprites.bloom,
      color: new THREE.Color(1, 0.45, 0.12),
      opacity: bloomOpacity,
      ...additive,
    }),
  );
  group.add(bloom, inner, core);
  let bloomShare = 1;
  let glowShare = 1;
  let bodyShare = 1;
  let lift = 0;
  /** The scene time of the last tick: a change of share is shown at once by ticking again at it. */
  let lastT = 0;
  const tick = (t: number): void => {
    lastT = t;
    const pulse = 1 + 0.05 * Math.sin(t * 1.3);
    const swell = 1 + LIFT_SWELL * lift;
    inner.scale.setScalar(radius * 4.2 * pulse * glowShare * bodyShare * swell);
    bloom.scale.setScalar(radius * 22 * (2 - pulse) * bloomShare * bodyShare * swell);
  };
  tick(0);
  return {
    object: group,
    tick,
    setLift(share) {
      if (share === lift) return;
      lift = share;
      const shine = 1 + LIFT_SHINE * lift;
      inner.material.opacity = Math.min(1, innerOpacity * shine);
      bloom.material.opacity = Math.min(1, bloomOpacity * shine);
      // Shown at once, as a change of the sun's share is: under reduced motion there is no later frame.
      tick(lastT);
    },
    setCloseUp(bloom, glow, body = 1) {
      bloomShare = Math.max(bloom, 1e-3);
      glowShare = Math.max(glow, 1e-3);
      const share = Math.max(body, 1e-3);
      if (share === bodyShare) return;
      bodyShare = share;
      core.scale.setScalar(bodyShare);
      // Only the trial look changes the sun's own share, after the scene has ticked; under reduced motion it draws one
      // still frame, so the new size has to be in that frame, not the next.
      tick(lastT);
    },
  };
}
