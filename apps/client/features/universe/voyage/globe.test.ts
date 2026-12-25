import * as THREE from 'three';
import { paletteOf } from '../planet/planet-palette';
import { buildGlobe, chartWorld } from '@knowscroll/scene-core';
import { composeLand, createGlobe, localPointOf, type Globe, type Rgba4 } from './globe';
import { firstPixelNot } from './pixel-checks';
import { BAND_WIDTH, createWorldPainter, worldLookOf } from './world-texture';

const pixels = { width: 4, height: 2, data: new Uint8Array(4 * 2 * 4) };

const uniformsOf = (globe: Globe) => (globe.mesh.material as THREE.ShaderMaterial).uniforms;
const textureOf = (globe: Globe) => uniformsOf(globe).map!.value as THREE.DataTexture | null;
const channelsOf = (globe: Globe, name: string) => (uniformsOf(globe)[name]!.value as THREE.Vector3).toArray();
const haloOf = (globe: Globe) => globe.mesh.children[0] as THREE.Mesh;
/** A `#rrggbb` as its channels over 255, as the palette means it. */
const numbers = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);

describe('where a band point is on the sphere', () => {
  it('follows the shader: longitude is atan(x, z) with band x 0 at -PI, latitude is asin(y)', () => {
    for (const [bandX, latitude] of [
      [0, 0],
      [120, 0.4],
      [240, -0.7],
      [359, 1.2],
      [479, -1.2],
    ] as const) {
      const point = localPointOf(bandX, latitude);
      const u = (Math.atan2(point.x, point.z) / (2 * Math.PI) + 0.5 + 1) % 1;
      expect(u).toBeCloseTo(bandX / BAND_WIDTH, 9);
      expect(Math.asin(point.y)).toBeCloseTo(latitude, 9);
      expect(point.length()).toBeCloseTo(1, 12);
    }
  });

  it('puts the middle of the band, on the equator, facing +z', () => {
    const point = localPointOf(BAND_WIDTH / 2, 0);
    expect([point.x, point.y, point.z].map((value) => Math.round(value))).toEqual([0, 0, 1]);
  });
});

describe('the globe shader', () => {
  it('turns latitude into a row of the 480 by 360 band with the band-size constants', () => {
    const shader = (createGlobe().mesh.material as THREE.ShaderMaterial).fragmentShader;
    expect(shader).toContain('const float K = 76.394373;');
    expect(shader).toContain('float bandY = 180.0 - K * log(tan(PI * 0.25 + lat * 0.5));');
    expect(shader).toContain('float v = bandY / 360.0;');
  });
});

describe('the globe shader, its lighting and its sea', () => {
  it('uses no word GLSL ES 3.00 reserves as a name: only a real draw would show it', () => {
    const globe = createGlobe();
    const shaders = [
      (globe.mesh.material as THREE.ShaderMaterial).fragmentShader,
      (globe.mesh.material as THREE.ShaderMaterial).vertexShader,
      (haloOf(globe).material as THREE.ShaderMaterial).fragmentShader,
      (haloOf(globe).material as THREE.ShaderMaterial).vertexShader,
    ];
    for (const shader of shaders)
      expect(shader.replace(/\/\/.*$/gm, '')).not.toMatch(/\b(flat|smooth|sample|half|fixed|input|output)\b/);
  });

  it('composes the sea in the shader under a premultiplied texture, and lights it with mixes that never go over one', () => {
    const shader = (createGlobe().mesh.material as THREE.ShaderMaterial).fragmentShader;
    expect(shader).toContain('vec3 colour = land.rgb + sea * (1.0 - land.a);');
    expect(shader).toContain('vec3 sea = mix(ball(ballAt), mix(groundTop, groundBottom, fromTop), near);');
    expect(shader).toContain('length(nv.xy - lv.xy * 0.34) / 1.5');
    expect(shader).toContain('0.24 *');
    expect(shader).toContain('(0.62 + 0.26 * back)');
    expect(shader).not.toContain('1.04');
  });

  it('gets the sea, cap and air colours as the palette writes them, not turned into linear light', () => {
    const globe = createGlobe();
    globe.setColours({ sea: '#808080', cap: '#f6fcff', air: '#83f2ea' });
    expect(channelsOf(globe, 'seaLit')).toEqual(numbers('#808080'));
    expect(channelsOf(globe, 'seaLit')[0]).toBeCloseTo(128 / 255, 12);
    expect(channelsOf(globe, 'cap')).toEqual(numbers('#f6fcff'));
    expect(channelsOf(globe, 'rim')).toEqual(numbers('#83f2ea'));
    expect(((haloOf(globe).material as THREE.ShaderMaterial).uniforms.halo!.value as THREE.Vector3).toArray()).toEqual(
      numbers('#83f2ea'),
    );
  });

  it('shows no caps before a texture is worn, and keeps them for a texture that carries no look', () => {
    const globe = createGlobe();
    expect(uniformsOf(globe).capOn!.value).toBe(0);
    globe.setTexture(pixels);
    expect(uniformsOf(globe).capOn!.value).toBe(1);
    globe.setTexture(null);
    expect(uniformsOf(globe).capOn!.value).toBe(0);
  });

  it('takes its sea, halo, rim and caps from the look of the texture it wears, caps only where the palette has them', () => {
    const globe = createGlobe();
    const lush = paletteOf('lush', 0);
    globe.setTexture({ ...pixels, look: worldLookOf(lush) });
    ['seaLit', 'seaMid', 'seaDeep', 'seaDark'].forEach((name, at) =>
      expect(channelsOf(globe, name)).toEqual(numbers(lush.sea[at]!)),
    );
    expect(channelsOf(globe, 'groundTop')).toEqual(numbers(lush.flatSea[0]));
    expect(channelsOf(globe, 'groundBottom')).toEqual(numbers(lush.flatSea[1]));
    expect(channelsOf(globe, 'rim')).toEqual(numbers(lush.rim));
    expect(uniformsOf(globe).capOn!.value).toBe(0);
    const frozen = paletteOf('frozen', 30);
    globe.setTexture({ ...pixels, look: worldLookOf(frozen) });
    expect(uniformsOf(globe).capOn!.value).toBe(1);
    expect(channelsOf(globe, 'cap')).toEqual(numbers(frozen.cloud[0]));
    expect(channelsOf(globe, 'groundTop')).toEqual(numbers(frozen.flatSea[0]));
    // Cleared, it falls back to the colours it was given.
    globe.setColours({ sea: '#102030', cap: '#ffffff', air: '#445566' });
    globe.setTexture(null);
    expect(channelsOf(globe, 'seaDark')).toEqual(numbers('#102030'));
    expect(channelsOf(globe, 'groundTop')).toEqual(numbers('#102030'));
  });

  it('shows the real sea before the texture is ready when it is given the look with the colours', () => {
    const globe = createGlobe();
    const ocean = paletteOf('ocean', 0);
    globe.setColours({ sea: ocean.sea[0], cap: ocean.cloud[0], air: ocean.atmosphere, look: worldLookOf(ocean) });
    expect(channelsOf(globe, 'seaDeep')).toEqual(numbers(ocean.sea[2]));
    expect(channelsOf(globe, 'groundBottom')).toEqual(numbers(ocean.flatSea[1]));
  });

  it('measures the screen the flat sea is laid over from the renderer as it draws, or from setScreen', () => {
    const globe = createGlobe();
    const renderer = { getDrawingBufferSize: (target: THREE.Vector2) => target.set(1170, 2532) };
    globe.mesh.onBeforeRender(
      renderer as unknown as THREE.WebGLRenderer,
      null as never,
      null as never,
      null as never,
      null as never,
      null as never,
    );
    expect((uniformsOf(globe).resolution!.value as THREE.Vector2).toArray()).toEqual([1170, 2532]);
    globe.setScreen(390, 844);
    expect((uniformsOf(globe).resolution!.value as THREE.Vector2).toArray()).toEqual([390, 844]);
  });
});

describe('the halo of air', () => {
  it('is one child of the globe, facing the camera, that does not write depth', () => {
    const globe = createGlobe();
    expect(globe.mesh.children).toHaveLength(1);
    const halo = haloOf(globe);
    expect((halo.material as THREE.ShaderMaterial).transparent).toBe(true);
    expect((halo.material as THREE.ShaderMaterial).depthWrite).toBe(false);
    const shader = (halo.material as THREE.ShaderMaterial).fragmentShader;
    expect(shader).toContain('0.36');
    expect(shader).toContain('0.9648');
    expect(shader).toContain('0.3752');
    expect((halo.material as THREE.ShaderMaterial).vertexShader).toContain('1.34');
  });

  it('takes the globe opacity and fades away as the ground comes near', () => {
    const globe = createGlobe();
    const halo = haloOf(globe).material as THREE.ShaderMaterial;
    globe.setLight(new THREE.Vector3(1, 0, 0), 0.25, 0.6);
    expect(halo.uniforms.opacity!.value).toBe(0.6);
    expect(halo.uniforms.near!.value).toBe(0.25);
    expect(haloOf(globe).visible).toBe(true);
    globe.setLight(new THREE.Vector3(1, 0, 0), 1, 1);
    expect(haloOf(globe).visible).toBe(false);
    globe.setLight(new THREE.Vector3(1, 0, 0), 0, 0);
    expect(haloOf(globe).visible).toBe(false);
    globe.setLight(new THREE.Vector3(1, 0, 0), 0, 1);
    expect(haloOf(globe).visible).toBe(true);
  });

  it('is freed with the globe', () => {
    const globe = createGlobe();
    const geometry = jest.spyOn(haloOf(globe).geometry, 'dispose');
    const material = jest.spyOn(haloOf(globe).material as THREE.Material, 'dispose');
    globe.dispose();
    expect(geometry).toHaveBeenCalledTimes(1);
    expect(material).toHaveBeenCalledTimes(1);
  });
});

describe('the globe texture', () => {
  it('wears a painted world as a repeating, linear, mipmap-free RGBA texture, not flipped', () => {
    const globe = createGlobe();
    globe.setTexture(pixels);
    const texture = textureOf(globe)!;
    expect(texture.image).toMatchObject({ width: 4, height: 2, data: pixels.data });
    expect(texture.format).toBe(THREE.RGBAFormat);
    expect(texture.type).toBe(THREE.UnsignedByteType);
    expect(texture.wrapS).toBe(THREE.RepeatWrapping);
    expect(texture.wrapT).toBe(THREE.ClampToEdgeWrapping);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
    expect(texture.magFilter).toBe(THREE.LinearFilter);
    expect(texture.generateMipmaps).toBe(false);
    expect(texture.flipY).toBe(false);
    expect(texture.colorSpace).toBe(THREE.NoColorSpace);
    expect(texture.version).toBeGreaterThan(0);
    expect(uniformsOf(globe).painted!.value).toBe(1);
    globe.dispose();
  });

  it('frees the texture it wore when the next arrives, when it is cleared and when the globe goes', () => {
    const globe = createGlobe();
    globe.setTexture(pixels);
    const first = textureOf(globe)!;
    const freeFirst = jest.spyOn(first, 'dispose');
    globe.setTexture(pixels);
    expect(freeFirst).toHaveBeenCalledTimes(1);
    const second = textureOf(globe)!;
    expect(second).not.toBe(first);
    const freeSecond = jest.spyOn(second, 'dispose');
    globe.setTexture(null);
    expect(freeSecond).toHaveBeenCalledTimes(1);
    expect(textureOf(globe)).toBeNull();
    expect(uniformsOf(globe).painted!.value).toBe(0);
    globe.setTexture(pixels);
    const last = textureOf(globe)!;
    const freeLast = jest.spyOn(last, 'dispose');
    globe.dispose();
    expect(freeLast).toHaveBeenCalledTimes(1);
  });
});

describe('the mask and the weather of the whole-band texture on the globe', () => {
  const layered = {
    ...pixels,
    closed: new Uint8Array(4 * 2),
    weather: { width: 4, height: 2, data: new Uint8Array(4 * 2 * 4) },
  };
  const closedOf = (globe: Globe) => uniformsOf(globe).closedMap!.value as THREE.DataTexture | null;
  const weatherOf = (globe: Globe) => uniformsOf(globe).weatherMap!.value as THREE.DataTexture | null;

  it('reads land not reached off a one-byte, linear, unpadded texture and the weather off an RGBA one, only when the texture has them', () => {
    const globe = createGlobe();
    globe.setTexture(pixels);
    expect(closedOf(globe)).toBeNull();
    expect(weatherOf(globe)).toBeNull();
    expect(uniformsOf(globe).closedOn!.value).toBe(0);
    expect(uniformsOf(globe).weatherOn!.value).toBe(0);
    globe.setTexture(layered);
    const closed = closedOf(globe)!;
    expect(closed.image).toMatchObject({ width: 4, height: 2, data: layered.closed });
    expect(closed.format).toBe(THREE.RedFormat);
    expect(closed.type).toBe(THREE.UnsignedByteType);
    expect(closed.unpackAlignment).toBe(1);
    expect(closed.wrapS).toBe(THREE.RepeatWrapping);
    expect(closed.minFilter).toBe(THREE.LinearFilter);
    expect(closed.magFilter).toBe(THREE.LinearFilter);
    expect(closed.generateMipmaps).toBe(false);
    const weather = weatherOf(globe)!;
    expect(weather.image).toMatchObject({ width: 4, height: 2, data: layered.weather.data });
    expect(weather.format).toBe(THREE.RGBAFormat);
    expect(weather.wrapS).toBe(THREE.RepeatWrapping);
    expect(uniformsOf(globe).closedOn!.value).toBe(1);
    expect(uniformsOf(globe).weatherOn!.value).toBe(1);
    globe.dispose();
  });

  it('shifts the globe grey to the ground grey and takes the weather off, only as the camera comes down', () => {
    const globe = createGlobe();
    const shader = (globe.mesh.material as THREE.ShaderMaterial).fragmentShader;
    expect(shader).toContain('float groundNear = smoothstep(0.5, 1.0, near);');
    expect(shader).toContain('land.rgb += closedShift * texture2D(closedMap, uv).r * closedOn * groundNear * land.a;');
    expect(shader).toContain('vec4 weather = texture2D(weatherMap, uv) * weatherOn * (1.0 - groundNear);');
    expect(shader).toContain('land = weather + land * (1.0 - weather.a);');
    const look = worldLookOf(paletteOf('lush', 0));
    globe.setTexture({ ...layered, look });
    const { globe: from, ground: to } = look.closedGrey;
    expect(channelsOf(globe, 'closedShift')).toEqual(to.map((channel, at) => (channel - from[at]!) / 255));
  });

  it('frees both when the next texture arrives, when it is cleared and when the globe goes', () => {
    const globe = createGlobe();
    globe.setTexture(layered);
    const first = [closedOf(globe)!, weatherOf(globe)!];
    const freeFirst = first.map((texture) => jest.spyOn(texture, 'dispose'));
    globe.setTexture(layered);
    for (const free of freeFirst) expect(free).toHaveBeenCalledTimes(1);
    const second = [closedOf(globe)!, weatherOf(globe)!];
    const freeSecond = second.map((texture) => jest.spyOn(texture, 'dispose'));
    globe.setTexture(null);
    for (const free of freeSecond) expect(free).toHaveBeenCalledTimes(1);
    expect(closedOf(globe)).toBeNull();
    expect(weatherOf(globe)).toBeNull();
    globe.setTexture(layered);
    const last = [closedOf(globe)!, weatherOf(globe)!];
    const freeLast = last.map((texture) => jest.spyOn(texture, 'dispose'));
    globe.dispose();
    for (const free of freeLast) expect(free).toHaveBeenCalledTimes(1);
  });
});

/**
 * `composeLand` is the shader's two lines as numbers (premultiplied, 0 to 1); the shader's text is held to it above.
 */
describe('how the globe lays weather over land and recolours land not reached', () => {
  const lush = paletteOf('lush', 0);
  const { globe: globeGrey, ground: groundGrey } = worldLookOf(lush).closedGrey;
  const shift = groundGrey.map((channel, at) => (channel - globeGrey[at]!) / 255) as [number, number, number];
  const solid = (colour: readonly number[]): Rgba4 => [colour[0]! / 255, colour[1]! / 255, colour[2]! / 255, 1];
  const NO_WEATHER: Rgba4 = [0, 0, 0, 0];
  /** A cloud half there: premultiplied, so the colour is the cloud's times 0.5. */
  const CLOUD: Rgba4 = [0.5 * 0.96, 0.5 * 0.98, 0.5, 0.5];
  const close = (got: Rgba4, wanted: Rgba4) => got.forEach((value, at) => expect(value).toBeCloseTo(wanted[at]!, 9));

  it('is the weather laid over the land, premultiplied, from orbit (groundNear 0): the picture the band had with its clouds in it', () => {
    const land = solid(globeGrey);
    // Over sea nothing is there but the cloud; over land the land shows through what the cloud lets by.
    close(composeLand([0, 0, 0, 0], 0, CLOUD, shift, 0), CLOUD);
    const over = composeLand(land, 1, CLOUD, shift, 0);
    close(over, [CLOUD[0] + land[0] * 0.5, CLOUD[1] + land[1] * 0.5, CLOUD[2] + land[2] * 0.5, 1]);
    // From orbit land not reached keeps the globe's grey: the shift does nothing.
    close(composeLand(land, 1, NO_WEATHER, shift, 0), land);
    // A texel that is all weather and all land is just the weather.
    close(composeLand(land, 1, [1, 1, 1, 1], shift, 0), [1, 1, 1, 1]);
  });

  it('is the land alone on the ground (groundNear 1): no weather, and land not reached in the ground grey', () => {
    const closed = composeLand(solid(globeGrey), 1, CLOUD, shift, 1);
    close(closed, solid(groundGrey));
    // Land that is not closed keeps its colour; so does the sea.
    const open = solid([95, 211, 111]);
    close(composeLand(open, 0, CLOUD, shift, 1), open);
    close(composeLand([0, 0, 0, 0], 0, CLOUD, shift, 1), [0, 0, 0, 0]);
  });

  it('shifts only as much as the texel is land, so a coast stays premultiplied and never goes dark or past one', () => {
    for (const alpha of [0, 0.2, 0.5, 0.9, 1]) {
      const edge: Rgba4 = [
        (globeGrey[0] / 255) * alpha,
        (globeGrey[1] / 255) * alpha,
        (globeGrey[2] / 255) * alpha,
        alpha,
      ];
      const got = composeLand(edge, 1, NO_WEATHER, shift, 1);
      close(got, [(groundGrey[0] / 255) * alpha, (groundGrey[1] / 255) * alpha, (groundGrey[2] / 255) * alpha, alpha]);
      for (const channel of got.slice(0, 3)) {
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(got[3] + 1e-12);
      }
    }
  });

  it('goes from the one to the other as the camera comes down, weather fading and grey shifting with the same factor', () => {
    const land = solid(globeGrey);
    const half = composeLand(land, 1, CLOUD, shift, 0.5);
    const weather = CLOUD.map((value) => value * 0.5) as unknown as Rgba4;
    const shifted: Rgba4 = [land[0] + shift[0] * 0.5, land[1] + shift[1] * 0.5, land[2] + shift[2] * 0.5, 1];
    close(half, [
      weather[0] + shifted[0] * (1 - weather[3]),
      weather[1] + shifted[1] * (1 - weather[3]),
      weather[2] + shifted[2] * (1 - weather[3]),
      1,
    ]);
  });

  it('shows land not reached in the ground grey and no weather over the whole of a band painted alone, as under reduced motion, which has no patch', () => {
    const world = buildGlobe({ seed: '1234567890abcdef1234567890abcdef', type: 'lush', variant: 0, siteCount: 12 });
    const chart = chartWorld(
      world,
      [0, 2, 3, 5, 8].map((site) => ({ objectId: `region-${site}`, site })),
    );
    const painter = createWorldPainter({ world, chart, palette: lush, width: 512, height: 256 });
    while (!painter.step(Infinity));
    const band = painter.result();
    let closedTexels = 0;
    let weatherTexels = 0;
    const read = (data: Uint8Array, at: number): Rgba4 => [
      data[at * 4]! / 255,
      data[at * 4 + 1]! / 255,
      data[at * 4 + 2]! / 255,
      data[at * 4 + 3]! / 255,
    ];
    const composed = (at: number) =>
      composeLand(read(band.data, at), band.closed![at]! / 255, read(band.weather!.data, at), shift, 1);
    const holds = (at: number) => {
      const land = read(band.data, at);
      const weather = read(band.weather!.data, at);
      const got = composed(at);
      // No weather: the texel is the band's own, and where land not reached is flat grey (its ink and a texel at its edge are
      // not) it is the ground grey, to within a byte's rounding.
      if (band.closed![at] === 255) {
        const flat =
          land[3] === 1 &&
          [0, 1, 2].every((channel) => Math.round(land[channel]! * 255) === Math.round(globeGrey[channel]!));
        if (!flat) return true;
        if (!got.every((value, channel) => Math.abs(value - solid(groundGrey)[channel]!) <= 1 / 255)) return false;
        closedTexels += 1;
        // The closeness `close` asks for above (`toBeCloseTo` to 9 places).
      } else if (!got.every((value, channel) => Math.abs(value - land[channel]!) < 5e-10)) return false;
      if (weather[3] > 0) weatherTexels += 1;
      return true;
    };
    const wrong = firstPixelNot({ width: 512, height: 256 }, holds, (at) => ({
      found: composed(at),
      expected: band.closed![at] === 255 ? solid(groundGrey) : read(band.data, at),
    }));
    expect(wrong).toBeNull();
    // There was land not reached and weather to take off, so the checks above looked at something.
    expect(closedTexels).toBeGreaterThan(1000);
    expect(weatherTexels).toBeGreaterThan(1000);
  });
});

describe('the ground patch on the globe', () => {
  const patchPixels = { width: 3, height: 5, data: new Uint8Array(3 * 5 * 4) };
  const patchOf = (globe: Globe) => uniformsOf(globe).patchMap!.value as THREE.DataTexture | null;

  it('blends the patch over the whole-band texture inside its window with a soft edge, in the shader', () => {
    const shader = (createGlobe().mesh.material as THREE.ShaderMaterial).fragmentShader;
    expect(shader).toContain('uniform sampler2D patchMap;');
    expect(shader).toContain('uniform vec4 patchBox;');
    // The window's column wraps round the seam; its rows are the band's rows (the shader's own `bandY`).
    expect(shader).toContain('mod(uv.x * 480.0 - patchBox.x, 480.0), bandY - patchBox.y');
    expect(shader).toContain('smoothstep(0.0, 10.0, fromEdge)');
    expect(shader).toContain(
      'mix(land, texture2D(patchMap, clamp(inPatch / patchBox.zw, 0.0, 1.0)), patchShown) * painted',
    );
    // The sea still goes under whatever land is there, patch or not.
    expect(shader).toContain('vec3 colour = land.rgb + sea * (1.0 - land.a);');
  });

  it('wears none until it is given one', () => {
    const globe = createGlobe();
    expect(patchOf(globe)).toBeNull();
    expect(uniformsOf(globe).patchOn!.value).toBe(0);
  });

  it('wears a patch as a clamped, linear, mipmap-free RGBA texture over its window, the left edge brought into the band', () => {
    const globe = createGlobe();
    globe.setPatch(patchPixels, { x: -20, y: 100, width: 60, height: 90 });
    const texture = patchOf(globe)!;
    expect(texture.image).toMatchObject({ width: 3, height: 5 });
    expect(texture.wrapS).toBe(THREE.ClampToEdgeWrapping);
    expect(texture.wrapT).toBe(THREE.ClampToEdgeWrapping);
    expect(texture.minFilter).toBe(THREE.LinearFilter);
    expect(texture.magFilter).toBe(THREE.LinearFilter);
    expect(texture.generateMipmaps).toBe(false);
    expect(texture.flipY).toBe(false);
    expect(texture.version).toBeGreaterThan(0);
    expect((uniformsOf(globe).patchBox!.value as THREE.Vector4).toArray()).toEqual([460, 100, 60, 90]);
    expect(uniformsOf(globe).patchOn!.value).toBe(1);
    globe.setPatch(patchPixels, { x: 500, y: 10, width: 40, height: 40 });
    expect((uniformsOf(globe).patchBox!.value as THREE.Vector4).x).toBe(20);
    globe.dispose();
  });

  it('keeps the whole-band texture while a patch comes and goes', () => {
    const globe = createGlobe();
    globe.setTexture(pixels);
    const band = textureOf(globe);
    globe.setPatch(patchPixels, { x: 0, y: 0, width: 10, height: 10 });
    expect(textureOf(globe)).toBe(band);
    globe.setPatch(null, null);
    expect(textureOf(globe)).toBe(band);
    expect(uniformsOf(globe).painted!.value).toBe(1);
    globe.dispose();
  });

  it('frees the patch it wore when the next arrives, when it is cleared and when the globe goes', () => {
    const globe = createGlobe();
    globe.setPatch(patchPixels, { x: 0, y: 0, width: 10, height: 10 });
    const first = patchOf(globe)!;
    const freeFirst = jest.spyOn(first, 'dispose');
    globe.setPatch(patchPixels, { x: 5, y: 0, width: 10, height: 10 });
    expect(freeFirst).toHaveBeenCalledTimes(1);
    const second = patchOf(globe)!;
    expect(second).not.toBe(first);
    const freeSecond = jest.spyOn(second, 'dispose');
    globe.setPatch(null, null);
    expect(freeSecond).toHaveBeenCalledTimes(1);
    expect(patchOf(globe)).toBeNull();
    expect(uniformsOf(globe).patchOn!.value).toBe(0);
    globe.setPatch(patchPixels, { x: 0, y: 0, width: 10, height: 10 });
    const last = jest.spyOn(patchOf(globe)!, 'dispose');
    globe.dispose();
    expect(last).toHaveBeenCalledTimes(1);
  });
});
