// Fragment shaders of the steps after the scene: depth of field, bloom, light shafts and final colours.
import { TONE } from '../../bee/shaders/tone.ts';

/** Halves the picture and stores the circle of confusion in alpha. */
export const DOF_DOWNSAMPLE = `
in vec2 u;
layout(location = 0) out vec4 o;
// colour and depth of the scene
uniform sampler2D uC, uD;
// focus distance, strength, near plane, far plane
uniform vec4 uP;
// size of a pixel in the texture
uniform vec2 uPx;

// Depth buffer value to distance.
float lin(float z) {
  return 2. * uP.z * uP.w / (uP.w + uP.z - (z * 2. - 1.) * (uP.w - uP.z));
}

// Circle of confusion: negative in front of the focus, positive behind it.
float coc(float d) {
  return clamp((d - uP.x) / d * uP.y, -1., 1.);
}

void main() {
  vec3 c = vec3(0.);
  float m = 0.;
  float wS = 0.;
  for (int i = 0; i < 4; i++) {
    vec2 q = u + (vec2(i & 1, i >> 1) - .5) * uPx;
    vec3 s = min(texture(uC, q).rgb, vec3(14.));
    float k = coc(lin(texture(uD, q).r));
    // bright pixels count less, which avoids flicker
    float w = 1. / (1. + max(s.r, max(s.g, s.b)) * .4);
    c += s * w;
    wS += w;
    // keeps the strongest blur of the four pixels
    m = abs(k) > abs(m) ? k : m;
  }
  o = vec4(c / wS, m);
}`;

/** Blurs along a spiral of samples. */
export const DOF_BOKEH = `
in vec2 u;
out vec4 o;
uniform sampler2D uC;
uniform vec2 uPx;
// largest radius in pixels
uniform float uR;
// number of samples
uniform int uN;

void main() {
  vec4 c = texture(uC, u);
  float own = c.a;
  vec3 s = c.rgb;
  float t = 1.;
  float fg = 0.;
  // golden angle
  const float G = 2.39996323;
  float seed = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * .9;
  for (int i = 1; i <= uN; i++) {
    float r = sqrt(float(i) / float(uN));
    float a = float(i) * G + seed;
    vec4 q = texture(uC, u + vec2(cos(a), sin(a)) * r * uR * uPx);
    float k = abs(q.a);
    // the background does not spill over an object in focus, the foreground does
    float lim = q.a > 0. ? min(k, max(own, 0.) + .02) : k;
    float w = smoothstep(r - .12, r + .02, lim);
    // bright spots become discs of light
    w *= 1. + 2.2 * smoothstep(1.2, 5., dot(q.rgb, vec3(.3, .5, .2)));
    s += q.rgb * w;
    t += w;
    if (q.a < 0.) fg += w;
  }
  // alpha: how much of the blurred picture is used
  o = vec4(s / t, max(smoothstep(.06, .24, abs(own)), clamp(fg / float(uN) * 3.2, 0., 1.)));
}`;

/** Lays the blurred picture over the sharp one. */
export const DOF_COMPOSITE = `
in vec2 u;
out vec4 o;
uniform sampler2D uC, uDof;

void main() {
  vec4 d = texture(uDof, u);
  o = vec4(mix(texture(uC, u).rgb, d.rgb, d.a), 1.);
}`;

/** One step to a smaller picture. */
export const BLOOM_DOWN = `
in vec2 u;
out vec4 o;
uniform sampler2D t;
uniform vec2 uPx;
uniform float uFirst;

// The first step keeps only bright light.
vec3 g(vec2 q) {
  vec3 c = texture(t, q).rgb;
  return uFirst > .5 ? min(c, vec3(12.)) * smoothstep(.75, 2.2, max(c.r, max(c.g, c.b))) : c;
}

void main() {
  vec3 c = g(u) * 4.;
  c += g(u + uPx * vec2(-1., -1.))
    + g(u + uPx * vec2(1., -1.))
    + g(u + uPx * vec2(-1., 1.))
    + g(u + uPx * vec2(1., 1.));
  o = vec4(c / 8., 1.);
}`;

/** One step to a larger picture. */
export const BLOOM_UP = `
in vec2 u;
out vec4 o;
uniform sampler2D t;
uniform vec2 uPx;

void main() {
  vec3 c = texture(t, u).rgb * 4.;
  c += (texture(t, u + uPx * vec2(-1., 0.)).rgb
    + texture(t, u + uPx * vec2(1., 0.)).rgb
    + texture(t, u + uPx * vec2(0., -1.)).rgb
    + texture(t, u + uPx * vec2(0., 1.)).rgb) * 2.;
  c += texture(t, u + uPx).rgb
    + texture(t, u - uPx).rgb
    + texture(t, u + uPx * vec2(1., -1.)).rgb
    + texture(t, u + uPx * vec2(-1., 1.)).rgb;
  o = vec4(c / 16., 1.);
}`;

/** Rays of light around the sun. */
export const LIGHT_SHAFTS = `
in vec2 u;
out vec4 o;
uniform sampler2D uD;
// position of the sun on the screen, strength
uniform vec3 uSunUv;
// aspect ratio
uniform float uAsp;

void main() {
  vec2 d = (uSunUv.xy - u) / 22.;
  vec2 q = u;
  float s = 0.;
  float w = 1.;
  // a random start per pixel hides the steps
  float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  q += d * j;
  // walks towards the sun and counts where the sky is visible
  for (int i = 0; i < 22; i++) {
    float z = texture(uD, q).r;
    s += step(.99999, z) * w;
    w *= .94;
    q += d;
  }
  vec2 k = (u - uSunUv.xy) * vec2(uAsp, 1.);
  o = vec4(vec3(s / 13.) * exp(-dot(k, k) * 1.6) * uSunUv.z, 1.);
}`;

/** Effects of the state of the player, tone mapping and output colours. */
export const FINAL = `
in vec2 u;
out vec4 o;
uniform sampler2D uC, uBloom, uShaft;
// ice at the rim, bloom, light shafts, exposure
uniform vec4 uK;
uniform vec3 uShaftCol, uTint;
// bee vision, pain, saturation, time
uniform vec4 uFx;
// direction of the hit on the screen, its strength, heartbeat at low health
uniform vec4 uHit;
// vignette, aspect ratio
uniform vec2 uVig;
${TONE}
// Centre of the hexagon that contains p: a heavy hit splits the view into the facets of a compound eye.
vec2 facet(vec2 p) {
  const vec2 s = vec2(1., 1.7320508);
  vec4 h = floor(vec4(p, p - vec2(.5, 1.)) / s.xyxy) + .5;
  vec4 d = vec4(p - h.xy * s, p - (h.zw + .5) * s);
  return dot(d.xy, d.xy) < dot(d.zw, d.zw) ? h.xy * s : (h.zw + .5) * s;
}

float random(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Smooth value noise, 0..1.
float noise(vec2 p) {
  vec2 i = floor(p),
    f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(random(i), random(i + vec2(1, 0)), f.x),
    mix(random(i + vec2(0, 1)), random(i + vec2(1, 1)), f.x),
    f.y);
}

// Ice on the picture: needles in the three directions of a crystal, large and small ones.
float needles(vec2 p) {
  float s = 0.;
  p += .05 * vec2(noise(p * 5.), noise(p * 5. + 9.));
  for (int i = 0; i < 3; i++) {
    float a = float(i) * 1.0472 + .35,
      k = float(i) * 17.;
    vec2 q = vec2(p.x * cos(a) + p.y * sin(a), p.y * cos(a) - p.x * sin(a));
    s = max(s, smoothstep(.5, .95, noise(q * vec2(4.5, 46.) + k)));
    s = max(s, .7 * smoothstep(.55, .95, noise(q * vec2(13., 120.) + k + 5.)));
  }
  return s;
}

// Distance from the centre of a hexagon; .5 at its edge.
float hexDistance(vec2 p) {
  p = abs(p);
  return max(dot(p, vec2(.5, .8660254)), p.x);
}

void main() {
  vec2 v = u - .5;
  vec2 q = u;
  vec3 c;
  float edgeDistance = dot(v, v);
  float facets = 0.;
  float cell = 0.;
  // hit: facets at the rim of the view, mostly on the side of the attacker
  if (uHit.z + uHit.w > 0.) {
    vec2 aspect = vec2(uVig.y, 1.);
    vec2 n = normalize(v * aspect + 1e-5);
    float rim = smoothstep(.10, .46, edgeDistance);
    float side = smoothstep(-.15, .95, dot(n, uHit.xy));
    facets = clamp(rim * (uHit.z * (.25 + 1.2 * side) + uHit.w * .75), 0., 1.);
    vec2 g = u * aspect * 15.;
    vec2 f = facet(g);
    cell = smoothstep(.40, .5, hexDistance(g - f));
    q = mix(u, f / 15. / aspect, facets * .8);
    q -= uHit.xy / aspect * uHit.z * .010 * (1. - edgeDistance * 2.);
  }
  // pain: the colours drift apart
  if (uFx.y > 0.) {
    vec2 e = v * uFx.y * .014 + uHit.xy * uHit.z * .004;
    c = vec3(texture(uC, q + e).r, texture(uC, q).g, texture(uC, q - e).b);
  } else c = texture(uC, q).rgb;
  // dark borders between the facets, then bloom, light shafts, exposure and tint
  c *= 1. - facets * cell * .75;
  c += texture(uBloom, u).rgb * uK.y;
  c += uShaftCol * texture(uShaft, u).r * uK.z;
  c *= uK.w * uTint;
  // vision of a bee in three colours: ultraviolet to blue, blue to green, green to red
  if (uFx.x > 0.) {
    float l = dot(c, vec3(.2, .7, .1));
    vec3 b = vec3(c.g * 1.05 + c.b * .1, c.b * .95 + c.g * .25, c.b * .75 + c.r * .12 + l * .1);
    c = mix(c, b * vec3(.92, 1.02, 1.32), uFx.x * .82);
  }
  // tone mapping, saturation, vignette, red rim of pain
  c = aces(c * 1.05);
  float l = dot(c, vec3(.25, .65, .1));
  c = mix(vec3(l), c, uFx.z);
  c *= 1. - uVig.x * edgeDistance * 1.5;
  c = mix(c, vec3(.45, .02, .0) * l * 1.6, uFx.y * smoothstep(.12, .62, edgeDistance * 2.) * .75);
  c += facets * (1. - cell) * vec3(.30, .045, .012) * (.35 + l);
  // cold: ice grows from the rim inwards
  if (uK.x > .004) {
    vec2 p = v * vec2(uVig.y, 1.);
    float growth = smoothstep(1. - .66 * uK.x, 1.12 - .2 * uK.x, sqrt(edgeDistance * 2.) + .22 * (noise(p * 7.) - .4)),
      cover = growth * (.3 + .7 * (growth > 0. ? needles(p) : 0.)) * (.35 + .5 * uK.x);
    c = mix(c, vec3(.56, .72, .86) * (.3 + .9 * l), cover);
  }
  // film grain hides banding in the 8-bit picture
  c = srgb(clamp(c, 0., 1.));
  c += (grain(gl_FragCoord.xy + fract(uFx.w) * 61.) - .5) / 170.;
  o = vec4(c, 1.);
}`;
