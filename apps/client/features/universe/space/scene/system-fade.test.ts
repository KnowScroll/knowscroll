import * as THREE from 'three';
import { inverseSmoothstep, systemFade } from './system-fade';

const smoothstep = (u: number): number => u * u * (3 - 2 * u);

describe('stepping a solar system back toward the sky', () => {
  it('inverts the haze’s curve', () => {
    for (const value of [0.05, 0.3, 0.5, 0.65, 0.9]) expect(smoothstep(inverseSmoothstep(value))).toBeCloseTo(value, 9);
  });

  it('hazes the system by the share it is stepped back, at its distance, and dims its glows by the same', () => {
    const root = new THREE.Group();
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ opacity: 0.8 }));
    root.add(glow);
    const fog = new THREE.Vector2();
    const fade = systemFade(root, fog);
    fade.set(0.35, 40);
    expect(smoothstep(Math.min(1, 40 / fog.y))).toBeCloseTo(0.65, 6);
    expect(glow.material.opacity).toBeCloseTo(0.8 * 0.35, 9);
    fade.set(1, 40);
    expect(fog.x).toBeGreaterThan(1e6);
    // With the scene's own range it is that range at a share of 1.
    fade.set(1, 40, [12, 26]);
    expect([fog.x, fog.y]).toEqual([12, 26]);
    expect(glow.material.opacity).toBeCloseTo(0.8, 9);
  });
});
