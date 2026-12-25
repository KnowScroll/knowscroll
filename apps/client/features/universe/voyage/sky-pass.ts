/**
 * The trial's way of drawing a frame: the background (the sky shells and the deep field, on their own layer) is drawn
 * alone into a render target, then drawn to the screen in one full-screen pass that bends it round up to six group
 * lenses (`sky-lens.ts`), and everything else (suns, planets, glows, rings, the globe) is drawn over it as it always
 * was, so a body is never bent, only the sky behind it. The profile in the fragment shader mirrors `sourceOf` in
 * `sky-lens.ts`, which is tested.
 *
 * Made once per driver and only used by it: the shipping map draws its one pass as ever and never reaches this file.
 */
import * as THREE from 'three';
import { BACKGROUND_LAYER } from '../space/scene/sky';
import { FADE_END, FADE_START, LENS_SLOTS, type Lens } from './sky-lens';

const VERTEX = /* glsl */ `varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * `lenses[i]` is a lens's centre measured from the bottom left of the view (y up, as the texture is), its group radius R
 * and its Einstein radius θE, all in layout points (`view` is the view's size in the same points; θE 0 is no lens). A
 * pixel at offset `d` from a lens reads the background at `d · (1 - θE² / max(|d|, R)²)` from that lens's centre, the
 * shift faded out between 3R and 6R; shifts add. Where that falls off the picture it is the sky's own colour (the
 * renderer's clear colour, 0x020308), never a smear of the edge.
 *
 * A lens with a `ring` (a black hole's, whose R is its shadow and θE lies outside it) also lights its Einstein ring:
 * where the sky is pulled into a ring round the shadow, at θE from the centre, what is there is made brighter, by the
 * ring's strength, and a little of the galaxy's own warm light is added, so the bent sky reads as a ring. That needs a
 * second loop over the lenses, which costs a full-screen pass about two thirds more on a software renderer, so it is its
 * own program, used only for a frame that has a ring; every other frame uses the bend alone.
 */
const HEAD = /* glsl */ `uniform sampler2D map; uniform vec4 lenses[${LENS_SLOTS}]; uniform vec2 view; varying vec2 vUv;`;
const BEND = /* glsl */ `
void main(){
  vec2 p = vUv * view; vec2 shift = vec2(0.0);
  for (int i = 0; i < ${LENS_SLOTS}; i++) { vec4 l = lenses[i]; if (l.w <= 0.0) continue;
    vec2 d = p - l.xy; float r = length(d); float reach = max(r, l.z);
    shift -= d * (l.w * l.w / (reach * reach)) * (1.0 - smoothstep(${FADE_START.toFixed(1)} * l.z, ${FADE_END.toFixed(1)} * l.z, r)); }
  vec2 src = vUv + shift / view;
  bool off = src.x < 0.0 || src.y < 0.0 || src.x > 1.0 || src.y > 1.0;`;
/** The bend alone: what every frame without a black hole's lens draws, as cheaply as the pass always has. */
const FRAGMENT_BEND = `${HEAD}${BEND}
  gl_FragColor = off ? vec4(0.0078, 0.0118, 0.0314, 1.0) : texture2D(map, src); }`;
/** The bend and the Einstein ring: a second pass over the lenses, so it is only compiled for and used by a frame that has a ring. */
const FRAGMENT_RING = `uniform float rings[${LENS_SLOTS}]; ${HEAD}${BEND}
  vec4 sky = off ? vec4(0.0078, 0.0118, 0.0314, 1.0) : texture2D(map, src);
  float lift = 0.0;
  for (int i = 0; i < ${LENS_SLOTS}; i++) { vec4 l = lenses[i]; if (l.w <= 0.0 || rings[i] <= 0.0) continue;
    float x = (length(p - l.xy) - l.w) / (0.22 * l.w); lift += rings[i] * exp(-x * x); }
  gl_FragColor = vec4(sky.rgb * (1.0 + 3.4 * lift) + vec3(1.0, 0.8, 0.52) * 0.1 * lift, 1.0); }`;

export interface SkyPass {
  /**
   * Draws `space` for one frame: its background bent by `lenses` (layout points, y down, `size` the view's size in
   * layout points), then the rest of the scene over it.
   */
  draw(
    renderer: THREE.WebGLRenderer,
    space: { readonly scene: THREE.Scene; readonly camera: THREE.Camera },
    lenses: readonly Lens[],
    size: { readonly width: number; readonly height: number },
  ): void;
  /**
   * Compiles the Einstein ring's program now, so the first frame that wants it does not stall on the compile (over 100 ms
   * on a phone), and finds out whether it linked. If it did not, the pass keeps to the bend alone for good: the same bend,
   * no ring. Drawing a frame that wants a ring does this itself if it was not done, so it is never skipped; it makes no
   * frame and is safe to call again (it does nothing the second time).
   */
  warm(renderer: THREE.WebGLRenderer): void;
  /** Frees the render target and the pass's own program. */
  dispose(): void;
}

/**
 * How many samples the picture of the sky can have on `gl`. As smooth as the screen's own picture (it is drawn with
 * antialiasing), so with no lens the pass changes nothing; but the phone app's `expo-gl` (the context with `endFrameEXP`)
 * leaves `renderbufferStorageMultisample` out and throws, which made every frame of the trial fail on Android (#1061).
 * There the picture is a plain one.
 */
const SKY_SAMPLES = 4;
const samplesOn = (gl: object): number =>
  typeof (gl as { endFrameEXP?: unknown }).endFrameEXP === 'function' ? 0 : SKY_SAMPLES;

export function createSkyPass(): SkyPass {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    samples: SKY_SAMPLES,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  /** The samples are fixed by the first frame's context, before the picture is first drawn into (and so made). */
  let sampled = false;
  const slots = Array.from({ length: LENS_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0));
  const rings = new Array<number>(LENS_SLOTS).fill(0);
  const view = new THREE.Vector2(1, 1);
  const bend = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT_BEND,
    depthTest: false,
    depthWrite: false,
    uniforms: { map: { value: target.texture }, lenses: { value: slots }, view: { value: view } },
  });
  const ring = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT_RING,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      map: { value: target.texture },
      lenses: { value: slots },
      rings: { value: rings },
      view: { value: view },
    },
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bend);
  quad.frustumCulled = false;
  const screen = new THREE.Scene();
  screen.add(quad);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const buffer = new THREE.Vector2();
  /** Whether the ring's program has been tried, and whether it linked: only a program that linked is ever drawn with. */
  let ringChecked = false;
  let ringUsable = false;

  const warm = (renderer: THREE.WebGLRenderer): void => {
    if (ringChecked) return;
    ringChecked = true;
    const known = renderer.info.programs?.length ?? 0;
    quad.material = ring;
    try {
      renderer.compile(screen, camera);
      const gl = renderer.getContext();
      // A program that did not link is among the ones the compile added: three notes it, and the context says so too.
      ringUsable = !(renderer.info.programs ?? []).slice(known).some((made) => {
        const { diagnostics } = made as { diagnostics?: { runnable?: boolean } };
        return (
          diagnostics?.runnable === false ||
          gl.getProgramParameter(made.program as WebGLProgram, gl.LINK_STATUS) === false
        );
      });
    } catch {
      ringUsable = false;
    } finally {
      quad.material = bend;
    }
  };

  return {
    warm,
    draw(renderer, space, lenses, size) {
      if (!sampled) {
        sampled = true;
        target.samples = samplesOn(renderer.getContext());
      }
      renderer.getDrawingBufferSize(buffer);
      if (target.width !== buffer.x || target.height !== buffer.y) target.setSize(buffer.x, buffer.y);
      view.set(Math.max(1, size.width), Math.max(1, size.height));
      slots.forEach((slot, index) => {
        const lens = lenses[index];
        // The shader measures from the bottom of the view; layout measures from the top.
        if (lens === undefined) slot.set(0, 0, 0, 0);
        else slot.set(lens.x, view.y - lens.y, lens.radius, lens.einstein);
        rings[index] = lens?.ring ?? 0;
      });
      const wantsRing = rings.some((strength) => strength > 0);
      if (wantsRing) warm(renderer);
      quad.material = wantsRing && ringUsable ? ring : bend;

      const layers = space.camera.layers.mask;
      const autoClear = renderer.autoClear;
      try {
        space.camera.layers.set(BACKGROUND_LAYER);
        renderer.setRenderTarget(target);
        renderer.render(space.scene, space.camera);
        renderer.setRenderTarget(null);
        renderer.render(screen, camera);
        // Everything but the background, over the bent picture, depth freshly cleared by the pass above.
        space.camera.layers.mask = layers;
        renderer.autoClear = false;
        renderer.render(space.scene, space.camera);
      } finally {
        space.camera.layers.mask = layers;
        renderer.autoClear = autoClear;
        renderer.setRenderTarget(null);
      }
    },
    dispose() {
      target.dispose();
      quad.geometry.dispose();
      bend.dispose();
      ring.dispose();
    },
  };
}
