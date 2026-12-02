/**
 * The GLSL of the space views, from the v2.1 "Space views" design (`new-universe.html`) minus the
 * dashed route line the design has dropped. three.js adds the version line, the precision
 * statements and the built-in uniforms (`modelMatrix`, `viewMatrix`, `cameraPosition`, ...).
 */

/** Haze: far things melt into the sky colour, and a quiet ("calm") system goes grey. */
const HAZE = /* glsl */ `uniform vec3 fogCol; uniform vec2 fogR; uniform float calm;
vec3 haze(vec3 col, vec3 w){ float g = dot(col, vec3(.3,.59,.11)); col = mix(col, vec3(g) * .7, calm * .85); float f = smoothstep(fogR.x, fogR.y, length(cameraPosition - w)); return mix(col, fogCol, f * .6); }`;

export const WORLD_VERTEX = /* glsl */ `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** Soft day side, coloured night side, warm twilight band, broad atmosphere rim. */
export const PLANET_FRAGMENT = /* glsl */ `uniform sampler2D map; uniform vec3 sun; uniform vec3 atmo; uniform float cloudLayer;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; ${HAZE}
void main(){
  vec3 N = normalize(vN), L = normalize(sun - vW), V = normalize(cameraPosition - vW);
  vec4 tx = texture2D(map, vUv); vec3 base = cloudLayer > .5 ? vec3(1.0) : tx.rgb;
  float nd = dot(N, L), lit = smoothstep(-.14, .06, nd) * .58 + smoothstep(.34, .5, nd) * .42;
  vec3 col = mix(base * vec3(.2, .18, .42), base * vec3(1.06, 1.0, .94), lit);
  col += vec3(1.0, .45, .28) * exp(-pow((nd - .02) / .17, 2.0)) * .26;
  float fr = pow(1.0 - max(dot(N, V), 0.0), 2.0);
  col = mix(col, atmo, fr * smoothstep(-.35, .45, nd) * .8);
  col += atmo * fr * fr * .3 * (1.0 - lit);
  col += vec3(1.0) * smoothstep(.962, .975, dot(N, normalize(L + V))) * (cloudLayer > .5 ? 0.0 : .32);
  gl_FragColor = vec4(haze(col, vW), cloudLayer > .5 ? tx.a * (.3 + .7 * lit) : 1.0);
}`;

export const ATMOSPHERE_FRAGMENT = /* glsl */ `uniform vec3 color; uniform vec3 sun; uniform float strength; uniform float calm; uniform vec3 fogCol; uniform vec2 fogR; varying vec3 vN; varying vec3 vW;
void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float x = 1.0 - max(dot(N, V), 0.0);
  float g = smoothstep(.02, .32, x) * (1.0 - smoothstep(.32, 1.0, x)); float s = .3 + .7 * smoothstep(-.5, .6, dot(N, normalize(sun - vW)));
  float f = 1.0 - smoothstep(fogR.x, fogR.y, length(cameraPosition - vW)) * .6;
  gl_FragColor = vec4(color * g * s * strength * (1.0 - calm * .9) * f, 1.0); }`;

/** The sun is always orange; the haze family colours only the halo around it. */
export const SUN_FRAGMENT = /* glsl */ `varying vec2 vUv; varying vec3 vN; varying vec3 vW; ${HAZE}
void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float nv = max(dot(N, V), 0.0);
  vec3 col = mix(vec3(1.0, .42, .08), vec3(1.0, .7, .3), smoothstep(0.0, .5, nv)); col = mix(col, vec3(1.0, .93, .78), smoothstep(.55, .95, nv));
  gl_FragColor = vec4(haze(col * 1.08, vW), 1.0); }`;

/** The coloured haze around a sun, with two slow spiral arms. */
export const HALO_FRAGMENT = /* glsl */ `uniform vec3 c1; uniform vec3 c2; uniform float strength; uniform float calm; uniform float time; varying vec2 vUv;
void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard; float a = atan(p.y, p.x);
  float arms = .5 + .5 * cos(2.0 * (a + log(r + .05) * 2.2) - time * .15);
  float i = pow(1.0 - r, 2.2) * (.55 + .45 * arms * smoothstep(.1, .6, r));
  vec3 col = mix(c1, c2, smoothstep(.1, .9, r)); float g = dot(col, vec3(.3,.59,.11)); col = mix(col, vec3(g) * .5, calm);
  gl_FragColor = vec4(col * i * strength * (1.0 - calm * .7), 1.0); }`;

export const RING_VERTEX = /* glsl */ `varying vec3 vW; varying vec2 vL; void main(){ vL = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export const RING_FRAGMENT = /* glsl */ `uniform sampler2D map; uniform vec3 sun; uniform vec3 pc; uniform float pr; uniform float rIn; uniform float rOut; uniform float opacity; varying vec3 vW; varying vec2 vL; ${HAZE}
void main(){ float u = (length(vL) - rIn) / (rOut - rIn); if (u < 0.0 || u > 1.0) discard; vec4 t = texture2D(map, vec2(u, .5));
  vec3 L = normalize(sun - vW), oc = vW - pc; float b = dot(oc, L), c = dot(oc, oc) - pr * pr; float sh = (b * b - c > 0.0 && b < 0.0) ? 1.0 : 0.0;
  gl_FragColor = vec4(haze(t.rgb * mix(vec3(1.05, 1.0, .95), vec3(.2, .18, .42), sh * .85), vW), t.a * opacity); }`;

/** Background stars: three shells that drift against each other, plus a few near motes. */
export const STAR_VERTEX = /* glsl */ `attribute float aSize; attribute vec3 aCol; attribute float aPh; uniform float time; uniform float pr; uniform float atten; uniform float wob;
varying vec3 vC; varying float vA;
void main(){ vec3 p = position + wob * vec3(sin(time * .13 + aPh * 9.0), cos(time * .11 + aPh * 7.0) * .6, sin(time * .09 + aPh * 5.0) * .4);
  vec4 mv = modelViewMatrix * vec4(p, 1.0); vC = aCol; vA = .72 + .28 * sin(time * (.4 + aPh * 1.4) + aPh * 6.2831);
  float s = aSize * pr; if (atten > 0.0) s *= atten / -mv.z; gl_PointSize = s; gl_Position = projectionMatrix * mv; }`;

export const STAR_FRAGMENT = /* glsl */ `uniform float opacity; varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - .5); float a = pow(smoothstep(.5, 0.0, d), 1.6); gl_FragColor = vec4(vC * a * vA * opacity * 1.35, 1.0); }`;

/**
 * The deep field's far smudges (the trial look's bent sky only): faint soft ovals, each turned its own way, drawn as
 * point sprites. Round stars bend into blurs; an oval is stretched round a mass into an arc, which is what the eye reads
 * as a bend. `aPh` (0 to 1) is the oval's angle.
 */
export const SMUDGE_VERTEX = /* glsl */ `attribute float aSize; attribute vec3 aCol; attribute float aPh; uniform float time; uniform float pr;
varying vec3 vC; varying float vTurn;
void main(){ vC = aCol; vTurn = aPh * 3.14159; gl_PointSize = aSize * pr; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const SMUDGE_FRAGMENT = /* glsl */ `uniform float opacity; varying vec3 vC; varying float vTurn;
void main(){ vec2 p = gl_PointCoord - .5; float c = cos(vTurn), s = sin(vTurn);
  vec2 q = vec2(c * p.x + s * p.y, (-s * p.x + c * p.y) * 2.2); float a = pow(smoothstep(.5, 0.0, length(q)), 1.5);
  gl_FragColor = vec4(vC * a * opacity, 1.0); }`;

/**
 * The trial look's star boxes (`sky-boxes.ts`, `voyage/star-boxes.ts`). A star at rest is a point sprite, one vertex; a
 * star seen while the camera moves fast is one quad drawn from its head to the point it was at `uTau` seconds ago (a
 * round-capped line as wide as the star), four vertices from the same shader. The wrap, the fades and the streak are
 * all here, per vertex; the CPU gives only the camera. The maths is mirrored by `voyage/star-boxes.ts`, which is tested.
 *
 * `uCam` is the camera in the box lattice's frame and `uVel` its velocity (mock units, world axes). The star is wrapped
 * in the lattice's own axes into the cube centred half a side ahead of the camera (`inside`), so it is a real place and the
 * sky holds still as the view turns; its place relative to the camera is then turned into view space (`viewMatrix`) and
 * scaled by `uInv` (scene units a mock unit stands for) into the camera's own projection. `uView` is the view's size in layout points, which star sizes and streak lengths are measured in. As a
 * point (`STAR_POINT`) the star is the geometry's `position`; as a quad it is the instance's `aStar`, and `position` is the
 * quad's corner.
 */
export const STAR_BOX_VERTEX = /* glsl */ `
#ifndef STAR_POINT
attribute vec3 aStar;
#endif
attribute float aSize;
uniform float uSide; uniform float uWeight; uniform vec3 uCam; uniform vec3 uVel; uniform float uTau; uniform float uInv; uniform vec2 uView; uniform float pr;
varying vec2 vAt; varying float vLen; varying float vRad; varying float vAlpha;
vec2 toPoints(vec3 p){ vec4 c = projectionMatrix * vec4(p * uInv, 1.0); return c.xy / c.w * .5 * uView; }
void main(){
#ifdef STAR_POINT
  vec3 aStar = position;
#endif
  float L = uSide; mat3 turn = mat3(viewMatrix);
  vec3 fwd = -vec3(turn[0][2], turn[1][2], turn[2][2]);
  vec3 inside = mod(aStar - uCam - fwd * (.5 * L) + .5 * L, L) - .5 * L;
  vec3 e = turn * (fwd * (.5 * L) + inside);
  float dz = -e.z; vec2 d = e.xy;
  vec3 edge = 1.0 - smoothstep(.4 * L, .5 * L, abs(inside));
  float fade = smoothstep(.015 * L, .1 * L, dz) * (1.0 - smoothstep(.72 * L, L, dz)) * edge.x * edge.y * edge.z;
  if (uWeight * fade < .002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float size = aSize * clamp(.55 + .105 * L / dz, .6, 1.7);
  float rad = max(.5 * size, .75 / pr);
  vAlpha = uWeight * fade * .9 * min(1.0, size / (2.0 * rad));
  vec3 head = vec3(d, -dz); vec2 h = toPoints(head);
#ifdef STAR_POINT
  vAt = vec2(0.0); vLen = 0.0; vRad = rad;
  gl_PointSize = 2.0 * rad * pr; gl_Position = vec4(h / (.5 * uView), 0.0, 1.0);
#else
  vec2 tail = h;
  if (uTau > 0.0) {
    vec3 past = head + turn * uVel * uTau; if (-past.z <= 1.0) past.z = head.z;
    vec2 t = toPoints(past); float reach = length(t - h); if (reach > 1.6 && reach < 400.0) tail = t; }
  vec2 line = tail - h; float len = length(line); vec2 dir = len > 1e-3 ? line / len : vec2(1.0, 0.0);
  float along = mix(-rad, len + rad, position.x); float across = position.y * rad;
  vec2 at = h + dir * along + vec2(-dir.y, dir.x) * across;
  vAt = vec2(along, across); vLen = len; vRad = rad;
  gl_Position = vec4(at / (.5 * uView), 0.0, 1.0);
#endif
}`;

/**
 * The distance from the fragment to the star's line, in star widths, drawn solid with a soft rim, as the prototype's
 * stars and strokes are (the shells' soft glow would blur a star one pixel wide to nothing): a dot where the line has no
 * length (a point sprite is that dot, from its own coordinate).
 */
export const STAR_BOX_FRAGMENT = /* glsl */ `varying vec2 vAt; varying float vLen; varying float vRad; varying float vAlpha;
void main(){
#ifdef STAR_POINT
  float d = length(gl_PointCoord - .5);
#else
  float d = length(vec2(vAt.x - clamp(vAt.x, 0.0, vLen), vAt.y)) / (2.0 * vRad);
#endif
  float a = 1.0 - smoothstep(.3, .5, d); gl_FragColor = vec4(vec3(1.0, .99, .95) * a * vAlpha, 1.0); }`;

/** Cartoon nebula: crisp candy dots with a shine, spiralling inward along arms. */
export const NEBULA_VERTEX = /* glsl */ `attribute float aRho; attribute float aArm; attribute float aJit; attribute float aSize; attribute float aH; attribute vec3 aCol;
uniform float time; uniform float R; uniform float pr; uniform float arms; varying vec3 vC; varying float vA;
void main(){ float rho = .05 + .95 * fract(aRho - time * .016); float a = aArm * 6.28318 / arms + log(rho / .05) * 1.25 + time * .2 + aJit;
  vec3 p = vec3(cos(a) * rho * R, aH * R * (.2 + rho * .6), sin(a) * rho * R); vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vC = mix(vec3(1.0, .96, .86), aCol, smoothstep(.04, .32, rho)); vA = smoothstep(1.0, .86, rho) * smoothstep(.05, .1, rho);
  gl_PointSize = aSize * pr * (24.0 / -mv.z) * (.85 + .15 * sin(time * 3.0 + aJit * 30.0)); gl_Position = projectionMatrix * mv; }`;

export const NEBULA_FRAGMENT = /* glsl */ `varying vec3 vC; varying float vA;
void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard; float a = smoothstep(.5, .36, d);
  vec3 c = mix(vC, vec3(1.0), smoothstep(.2, 0.0, length(gl_PointCoord - vec2(.38, .36))) * .55); gl_FragColor = vec4(c, a * vA); }`;

/**
 * The far field (D-417): a system too far to be drawn in full is one glow point, an orange core in the haze of its
 * family, so a map of thousands of systems is one draw call. `k` is the pixels one world unit spans at distance one,
 * `worldSize` the width of a point in world units; a hidden point (its system is drawn in full) leaves the clip volume.
 */
export const FAR_VERTEX = /* glsl */ `attribute vec3 aInner; attribute vec3 aOuter; attribute float aCalm; attribute float aOn;
uniform float pr; uniform float k; uniform float worldSize; uniform float share; uniform vec2 fogR;
varying vec3 vI; varying vec3 vO; varying float vCalm; varying float vFog;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vec4 mv = viewMatrix * w; vI = aInner; vO = aOuter; vCalm = aCalm;
  vFog = smoothstep(fogR.x, fogR.y, length(cameraPosition - w.xyz));
  float s = worldSize * k * pr / max(-mv.z, 0.1);
  gl_PointSize = clamp(s, 2.0 * pr, 72.0 * pr) * share;
  gl_Position = aOn > 0.5 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0); }`;

export const FAR_FRAGMENT = /* glsl */ `varying vec3 vI; varying vec3 vO; varying float vCalm; varying float vFog;
void main(){ float d = length(gl_PointCoord - .5) * 2.0; if (d > 1.0) discard;
  float core = smoothstep(.34, .0, d); float halo = smoothstep(1.0, .08, d);
  vec3 col = vec3(1.0, .72, .38) * core * 1.15 + mix(vI, vO, smoothstep(.1, .9, d)) * halo * .6;
  float g = dot(col, vec3(.3, .59, .11)); col = mix(col, vec3(g) * .7, vCalm * .85) * mix(1.0, .6, vCalm);
  gl_FragColor = vec4(col * (1.0 - vFog * .6), 1.0); }`;
