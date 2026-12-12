/**
 * Steps a whole built solar system back toward the sky, for the galaxy (#928): the cluster's other stars while you are at
 * a galaxy, and the galaxy's own stars as the camera leaves it. Nothing is resized or bent: the sun and the planets melt
 * toward the sky's colour through the haze every lit material already has (`hazeUniforms`: the system is built with its
 * own fog range, which this moves; the haze takes a colour at most 0.6 of the way), and the soft glows lose their light.
 * At a share of 1 the system is as built.
 */
import * as THREE from 'three';

/** Out of reach: no haze at all. */
const NO_HAZE = 1e9;

/** The `u` in 0..1 where `smoothstep(0, 1, u)` is `value`: the inverse of the curve the haze follows. */
export function inverseSmoothstep(value: number): number {
  const clamped = Math.min(1, Math.max(0, value));
  return 0.5 - Math.sin(Math.asin(1 - 2 * clamped) / 3);
}

export interface SystemFade {
  /**
   * Draws the system at `share` (1 as built, 0 as far back as the haze takes it), seen from `distance` away. At a share of 1 the
   * haze is `rest` (the scene's own range, which moves with the camera) or, with none, absent.
   */
  set(share: number, distance: number, rest?: readonly [number, number]): void;
}

/**
 * `fog` must be the vector the system was built with (`{ ...context, fog }`), so moving it touches this system alone.
 * The glows' opacities are read once, as built, and scaled from there each time.
 */
export function systemFade(root: THREE.Object3D, fog: THREE.Vector2): SystemFade {
  const glows: { material: THREE.SpriteMaterial; built: number }[] = [];
  root.traverse((node) => {
    if (node instanceof THREE.Sprite && node.material.opacity > 0)
      glows.push({ material: node.material, built: node.material.opacity });
  });
  return {
    set(share, distance, rest) {
      const back = 1 - Math.min(1, Math.max(0, share));
      // The haze at the system's distance is `smoothstep(0, far, distance)`, so it is `back` of the most when
      // `distance / far` is the curve's inverse of `back`.
      const reach = inverseSmoothstep(back);
      if (back <= 0 || reach <= 0) fog.set(...(rest ?? [NO_HAZE, NO_HAZE * 2]));
      else fog.set(0, distance / reach);
      for (const glow of glows) glow.material.opacity = glow.built * (1 - back);
    },
  };
}
