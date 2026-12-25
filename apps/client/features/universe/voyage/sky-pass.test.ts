import * as THREE from 'three';
import { createSkyPass } from './sky-pass';
import type { Lens } from './sky-lens';

/**
 * The sky pass against a stand-in renderer: it records which program the full-screen quad is drawn with, and what the
 * compile of the ring's program left behind, so no GPU is needed.
 */
interface MadeProgram {
  readonly program: object;
  readonly diagnostics?: { readonly runnable: boolean };
}
function standIn(
  compile: (programs: MadeProgram[]) => void = (programs) => programs.push({ program: {} }),
  context: object = {},
) {
  const programs: MadeProgram[] = [];
  const quadPrograms: string[] = [];
  /** How many samples each picture the pass drew into had, when it was drawn into. */
  const targetSamples: number[] = [];
  let compiles = 0;
  const gl = { LINK_STATUS: 35714, getProgramParameter: () => true, ...context };
  const renderer = {
    autoClear: true,
    info: { programs },
    getContext: () => gl,
    getDrawingBufferSize: (into: THREE.Vector2) => into.set(200, 100),
    setRenderTarget: (target: THREE.WebGLRenderTarget | null) => {
      if (target !== null) targetSamples.push(target.samples);
    },
    compile: () => {
      compiles += 1;
      compile(programs);
    },
    render: (scene: THREE.Scene) => {
      const quad = scene.children[0];
      if (quad instanceof THREE.Mesh && quad.material instanceof THREE.ShaderMaterial)
        quadPrograms.push(quad.material.fragmentShader.includes('rings') ? 'ring' : 'bend');
    },
  };
  return {
    renderer: renderer as unknown as THREE.WebGLRenderer,
    quadPrograms,
    targetSamples,
    compiles: () => compiles,
  };
}

const SPACE = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera() };
const SIZE = { width: 200, height: 100 };
const PLAIN: Lens = { x: 100, y: 50, radius: 20, einstein: 10 };
const HOLE: Lens = { ...PLAIN, ring: 0.8 };

describe('the sky pass picks its program', () => {
  it('draws the bend alone with no lens, and with a lens that has no ring', () => {
    const { renderer, quadPrograms, compiles } = standIn();
    const pass = createSkyPass();
    pass.draw(renderer, SPACE, [], SIZE);
    pass.draw(renderer, SPACE, [PLAIN], SIZE);
    expect(quadPrograms).toEqual(['bend', 'bend']);
    // The ring's program is never compiled for a frame that does not want it.
    expect(compiles()).toBe(0);
  });

  it('draws the ring program once a lens has a ring above 0, and the bend again when it goes', () => {
    const { renderer, quadPrograms } = standIn();
    const pass = createSkyPass();
    pass.draw(renderer, SPACE, [HOLE], SIZE);
    pass.draw(renderer, SPACE, [{ ...HOLE, ring: 0 }], SIZE);
    pass.draw(renderer, SPACE, [HOLE], SIZE);
    expect(quadPrograms).toEqual(['ring', 'bend', 'ring']);
  });

  it('compiles the ring program ahead when asked, and only once', () => {
    const { renderer, quadPrograms, compiles } = standIn();
    const pass = createSkyPass();
    pass.warm(renderer);
    pass.warm(renderer);
    expect(compiles()).toBe(1);
    pass.draw(renderer, SPACE, [HOLE], SIZE);
    expect(compiles()).toBe(1);
    expect(quadPrograms).toEqual(['ring']);
  });

  it('keeps to the bend for good when the ring program did not link, so the sky never goes black', () => {
    const failed = (programs: MadeProgram[]): number =>
      programs.push({ program: {}, diagnostics: { runnable: false } });
    const { renderer, quadPrograms, compiles } = standIn(failed);
    const pass = createSkyPass();
    pass.warm(renderer);
    pass.draw(renderer, SPACE, [HOLE], SIZE);
    pass.draw(renderer, SPACE, [HOLE], SIZE);
    expect(quadPrograms).toEqual(['bend', 'bend']);
    expect(compiles()).toBe(1);
  });

  it('also keeps to the bend when the context says the program did not link, or the compile throws', () => {
    const unlinked = standIn();
    (unlinked.renderer.getContext() as unknown as { getProgramParameter: () => boolean }).getProgramParameter = () =>
      false;
    const first = createSkyPass();
    first.draw(unlinked.renderer, SPACE, [HOLE], SIZE);
    expect(unlinked.quadPrograms).toEqual(['bend']);

    const thrown = standIn(() => {
      throw new Error('compile failed');
    });
    const second = createSkyPass();
    second.draw(thrown.renderer, SPACE, [HOLE], SIZE);
    second.draw(thrown.renderer, SPACE, [HOLE], SIZE);
    expect(thrown.quadPrograms).toEqual(['bend', 'bend']);
    expect(thrown.compiles()).toBe(1);
  });

  it('judges the ring program by the programs the compile added, not by older ones', () => {
    const { renderer, quadPrograms } = standIn();
    (renderer.info.programs as unknown as MadeProgram[]).push({ program: {}, diagnostics: { runnable: false } });
    const pass = createSkyPass();
    pass.draw(renderer, SPACE, [HOLE], SIZE);
    expect(quadPrograms).toEqual(['ring']);
  });
});

describe('the picture the sky is drawn into', () => {
  it('is multisampled on the web, as smooth as the screen', () => {
    const { renderer, targetSamples } = standIn();
    const pass = createSkyPass();
    pass.draw(renderer, SPACE, [], SIZE);
    pass.draw(renderer, SPACE, [PLAIN], SIZE);
    expect(targetSamples).toEqual([4, 4]);
  });

  it('is a plain one in the phone app, whose expo-gl cannot make a multisampled one (#1061)', () => {
    // expo-gl's context is the one with `endFrameEXP`; its `renderbufferStorageMultisample` throws "isn't implemented yet".
    const { renderer, targetSamples } = standIn(undefined, { endFrameEXP: () => undefined });
    const pass = createSkyPass();
    pass.draw(renderer, SPACE, [], SIZE);
    pass.draw(renderer, SPACE, [HOLE], SIZE);
    expect(targetSamples).toEqual([0, 0]);
  });
});
