/**
 * The black hole from outside, in one pass (the prototype's `drawHole`, `Universe.dc.html` 1669-1681; the map's section
 * 3.1). It is drawn on one square that always faces the camera, centred on the galaxy's middle, in units of the hole's
 * radius `br`: a warm glow out to 6.5 br; two jets along the disc's axis; the hot disc round it as glowing gas (the
 * owner's round 1: soft lanes at the prototype's radii, not drawn rings) with a thickness, flared a little above and
 * below its plane, cream and brighter on the side turning toward you and dim orange on the other, its back half behind the
 * hole and its front half over it; the far side of the disc bent up over the top by the hole's pull as a broad arch
 * (round 2: clearer, brightest close to the shadow), and a fainter, thinner image of its underside beneath; the black
 * disc with a faint warm limb inside its edge so it is round; the photon ring on the shadow with its soft halo; and
 * seven bright knots of gas going round. The hole is the only body in it, and nothing here bends: the sky behind it is
 * bent by the sky pass's lens (`sky-pass.ts`), with its Einstein ring, as every bend in the new look is.
 *
 * The square is `QUAD_RADII` hole radii across in radius. Output is premultiplied: the light adds to what is behind it,
 * and the black disc covers it (`One, OneMinusSrcAlpha`).
 */

/** Half the square's side, in hole radii: room for the glow (6.5) and the jets (5.5 along the axis). */
export const QUAD_RADII = 7;

export const BLACK_HOLE_VERTEX = /* glsl */ `varying vec2 vP;
uniform float quad;
void main(){ vP = (uv - 0.5) * 2.0 * quad; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * `axis`: the disc's axis on screen, as a unit direction (y up); `axisLength`: how much of the axis shows (0 face on, 1
 * edge on); `spin`: 1 or -1, which side of the disc turns toward you; `pxPerRadius`: layout points in one hole radius,
 * so a line is never thinner than a point; `time` and `motion` (0 under reduced motion: the knots and jets hold still);
 * `alpha` fades the whole hole with distance.
 */
export const BLACK_HOLE_FRAGMENT = /* glsl */ `varying vec2 vP;
uniform vec2 axis; uniform float axisLength; uniform float spin; uniform float pxPerRadius;
uniform float time; uniform float motion; uniform float alpha;
const vec3 CREAM = vec3(1.0, 0.965, 0.84);
const vec3 WARM = vec3(1.0, 0.77, 0.47);
const vec3 EMBER = vec3(1.0, 0.47, 0.235);
float band(float x, float centre, float halfWidth){ return 1.0 - smoothstep(halfWidth * 0.55, halfWidth, abs(x - centre)); }
float bump(float x, float centre, float width){ float d = (x - centre) / width; return exp(-d * d); }
vec3 discColour(float across, out float strength){
  float s = clamp((spin * across + 3.6) / 7.2, 0.0, 1.0);
  strength = mix(1.0, mix(0.86, 0.4, smoothstep(0.5, 1.0, s)), smoothstep(0.0, 0.5, s));
  return s < 0.5 ? mix(CREAM, WARM, s * 2.0) : mix(WARM, EMBER, (s - 0.5) * 2.0);
}
// The gas of the disc at a radius (in hole radii, measured on the disc's own plane) and an angle round it: a soft sheet
// from 1.5 to 4, brighter in four soft lanes at the prototype's radii, broken into streaks that wind round and drift.
float gas(float rho, float phi, float px, float drift){
  float sheet = smoothstep(1.3, 1.75, rho) * (1.0 - smoothstep(2.9, 4.1, rho)) * 0.32;
  float lanes = 0.0;
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float width = max(px, 0.3 - fk * 0.04);
    float off = (rho - (1.75 + fk * 0.5)) / width;
    lanes += exp(-off * off) * (0.55 - fk * 0.1);
  }
  float streaks = 0.78 + 0.22 * sin(phi * 9.0 + rho * 6.0 - drift * 3.0) * sin(phi * 4.0 - rho * 3.0 + drift);
  return (sheet + lanes) * streaks;
}
void main(){
  vec2 major = vec2(axis.y, -axis.x);
  float a = dot(vP, major); float b = dot(vP, axis);
  float squash = max(0.06, sqrt(max(0.0, 1.0 - axisLength * axisLength)));
  float rho = length(vec2(a, b / squash));
  float r = length(vP);
  float px = 1.0 / max(pxPerRadius, 0.001);
  vec3 add = vec3(0.0);
  // The glow round it.
  float g = r / 6.5;
  float glow = g < 0.12 ? 0.5 : g < 0.5 ? mix(0.5, 0.14, (g - 0.12) / 0.38) : mix(0.14, 0.0, clamp((g - 0.5) / 0.5, 0.0, 1.0));
  add += mix(vec3(1.0, 0.84, 0.59), vec3(1.0, 0.59, 0.27), smoothstep(0.12, 0.6, g)) * glow;
  // Two jets along the axis, flickering a little.
  float flicker = (motion > 0.5 ? 0.8 + 0.2 * sin(time * 6.3) : 1.0) * 0.6;
  float along = abs(b) / max(5.5 * axisLength, 0.001);
  if (axisLength > 0.1 && along < 1.0) {
    float width = mix(0.11, 0.25, along);
    float jet = (1.0 - smoothstep(width * 0.4, width, abs(a))) * (1.0 - smoothstep(0.0, 1.0, along));
    add += mix(vec3(0.88, 0.94, 1.0), vec3(0.63, 0.78, 1.0), along) * jet * flicker * 0.8;
  }
  // The disc: glowing gas with thickness. It is taken at three heights along the axis, a little above and below its plane
  // and wider the further out, so it is a flared sheet with a soft edge and not a line. The near half (below the axis)
  // is in front of the hole. The side turning toward you is cream and brighter, the other dim orange (Doppler).
  float strength; vec3 disc = discColour(a, strength);
  float phi = atan(b / squash, a);
  float drift = motion > 0.5 ? time * 0.35 : 0.0;
  float lift = 0.08 * rho * squash;
  float ring = 0.6 * gas(rho, phi, px, drift);
  ring += 0.2 * gas(length(vec2(a, (b - lift) / squash)), atan((b - lift) / squash, a), px, drift);
  ring += 0.2 * gas(length(vec2(a, (b + lift) / squash)), atan((b + lift) / squash, a), px, drift);
  bool front = b < 0.0;
  // The far side of the disc, bent up over the top of the hole by its pull: an arch of the same gas, brightest close to the
  // shadow, fading toward its ends at the sides; and a fainter, thinner image of the underside beneath the shadow.
  float cosUp = b / max(r, 0.001);
  float archAngle = atan(b, a);
  float archStreaks = 0.8 + 0.2 * sin(archAngle * 11.0 - drift * 2.0 + r * 5.0);
  float archShape = 0.9 * bump(r, 1.3, 0.075) + 0.3 * bump(r, 1.6, 0.17) + 0.1 * smoothstep(1.2, 1.7, r) * (1.0 - smoothstep(1.9, 2.9, r));
  float over = archShape * archStreaks * smoothstep(-0.12, 0.5, cosUp);
  float under = (bump(r, 1.2, 0.06) + 0.25 * bump(r, 1.42, 0.1)) * archStreaks * smoothstep(0.1, -0.7, cosUp) * 0.5;
  add += disc * strength * (over + under);
  // Seven bright knots of gas going round, on the half they are on.
  float knotsFront = 0.0; float knotsBack = 0.0;
  for (int k = 0; k < 7; k++) {
    float fk = float(k);
    float turn = fk * 2.4 + (motion > 0.5 ? time : 0.0) * 1.4 / pow(1.0 + 0.2 * fk, 1.5);
    float kr = 1.7 + 0.24 * fk;
    vec2 knot = major * (kr * cos(turn)) + axis * (kr * sin(turn) * squash);
    float spot = 1.0 - smoothstep(max(px, 0.07) * 0.5, max(px, 0.07), length(vP - knot));
    if (sin(turn) < 0.0) knotsFront += spot; else knotsBack += spot;
  }
  vec3 knotColour = vec3(1.0, 0.99, 0.95) * 0.8;
  if (!front) add += disc * strength * ring + knotColour * knotsBack;
  // The photon ring: the light that went round the hole once, a thin bright ring on the shadow with a soft halo outside
  // it, brighter on the side turning toward you. It and the arch are the hole's own bent light.
  float toward = 0.72 + 0.28 * clamp(spin * a * 0.5, -1.0, 1.0);
  float photon = (band(r, 1.05, max(px, 0.05) * 0.6) + 0.35 * bump(r, 1.13, 0.16) * smoothstep(0.98, 1.06, r)) * toward;
  // The hole: black. Only what is in front of it is drawn over it. Its edge, just inside the rim, holds a faint warm light
  // bent round from behind it, so it reads as a round body and not a flat cut-out.
  float hole = 1.0 - smoothstep(1.0 - px, 1.0, r);
  vec3 colour = add * (1.0 - hole);
  colour += vec3(1.0, 0.957, 0.84) * 0.95 * photon;
  colour += vec3(0.34, 0.16, 0.06) * 0.22 * smoothstep(0.7, 1.0, r) * hole * toward;
  if (front) colour += disc * strength * ring + knotColour * knotsFront;
  gl_FragColor = vec4(colour * alpha, hole * alpha);
}`;
