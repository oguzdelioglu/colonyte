// Shaders of the effects: every particle and mark is one instanced quad.

/** Shapes. 0-9 face the camera, 10-19 stretch along their direction, 20+ lie on a surface. */
export const Shape = {
  fluff: 1,
  flash: 2,
  wave: 3,
  glow: 4,
  hex: 5,
  dust: 6,
  halo: 7,
  drop: 10,
  streak: 11,
  arrow: 12,
  beam: 13,
  ring: 20,
  aim: 21,
} as const;

export const EFFECTS_VERTEX = `
layout(location = 0) in vec4 iA; // position, size
layout(location = 1) in vec4 iB; // direction, shape
layout(location = 2) in vec4 iC; // colour, strength
layout(location = 3) in vec4 iD; // age 0..1, seed, rotation or half length, opacity over the background
out vec2 vU;
out vec4 vC;
flat out vec4 vK;

void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vU = c;
  vC = iC;
  vK = vec4(iB.w, iD.xy, iD.w);
  int k = int(iB.w + .5);
  vec3 p = iA.xyz, X, Y;
  float s = iA.w;
  // lies on a surface; iB.xyz is its normal
  if (k >= 20) {
    vec3 n = normalize(iB.xyz),
      a = abs(n.y) < .95 ? vec3(0., 1., 0.) : vec3(1., 0., 0.),
      x = normalize(cross(a, n)),
      y = cross(n, x);
    float q = cos(iD.z),
      w = sin(iD.z);
    X = (x * q + y * w) * s;
    Y = (y * q - x * w) * s;
  } else if (k == 12) {
    // arrow: always faces the camera and turns towards its direction on the screen
    vec3 v = normalize(p),
      d = normalize(iB.xyz),
      e = d - v * dot(d, v);
    float l = length(e);
    e = l > .03 ? e / l : vec3(uView[0][1], uView[1][1], uView[2][1]);
    Y = e * iD.z * mix(.72, 1., l);
    X = normalize(cross(e, v)) * s;
  // stretched along its direction
  } else if (k >= 10) {
    vec3 d = normalize(iB.xyz + vec3(1e-5));
    X = normalize(cross(d, p + vec3(1e-4, 0., 0.))) * s;
    Y = d * iD.z;
  } else {
    // faces the camera; hexagons tumble
    vec3 R = vec3(uView[0][0], uView[1][0], uView[2][0]),
      U = vec3(uView[0][1], uView[1][1], uView[2][1]);
    float q = cos(iD.z),
      w = sin(iD.z);
    X = (R * q + U * w) * s;
    Y = (U * q - R * w) * s;
    if (k == 5) X *= cos(iD.x * (9. + 9. * iD.y) + iD.y * 20.);
  }
  gl_Position = uVP * vec4(p + X * c.x + Y * c.y, 1.);
}`;

/** Colours are meant for the brightness on the screen, so the exposure is divided out again. */
export const EFFECTS_FRAGMENT = `
in vec2 vU;
in vec4 vC;
flat in vec4 vK;
out vec4 o;

// Distance of a point from the centre of a hexagon.
float hexD(vec2 p) {
  p = abs(p);
  return max(p.x, p.x * .5 + p.y * .8660254);
}

// Soft bell curve of width w.
float g(float x, float w) {
  return exp(-x * x / (w * w));
}

void main() {
  // r: distance from the centre, t: age, a: coverage, e: undoes the exposure, T: time
  int k = int(vK.x + .5);
  float r = length(vU),
    t = vK.y,
    a = 0.,
    e = 1. / max(uEnvK.z, .12),
    T = uCam.w;
  vec3 c = vC.rgb;
  if (k == 1) {
    a = smoothstep(.16, .02, abs(vU.x - .5 * vU.y * vU.y + .2)) * smoothstep(1., .6, abs(vU.y));
    c *= .8;
  } else if (k == 2) {
    float an = atan(vU.y, vU.x);
    a = g(r, .34) * 1.6 + pow(abs(cos(an * 3.)), 30.) * smoothstep(1., .05, r) * .9
      + g(hexD(vU) - .62 * (.35 + t), .05) * .6;
    a *= (1. - t) * (1. - t);
  } else if (k == 3) {
    a = g(hexD(vU) - .86, .045 + .05 * t) * (1. - t);
  } else if (k == 4) {
    a = (g(r, .22) * 1.2 + g(r, .5) * .35) * smoothstep(1., .8, r);
  } else if (k == 5) {
    float d = hexD(vU);
    a = smoothstep(.86, .80, d);
    c *= (.62 + .5 * smoothstep(-.6, .7, vU.y + vU.x * .5)) + .35 * smoothstep(.12, .0, abs(d - .7));
  } else if (k == 6) {
    a = pow(max(1. - r, 0.), 1.5) * (1. - t) * .55;
  } else if (k == 7) {
    a = g(r - .74, .07) * .55 + g(r, .52) * .30;
    a *= smoothstep(1., .9, r);
  } else if (k == 10) {
    float y = vU.y * .5 + .5,
      w = mix(.12, 1., sqrt(y)) * sqrt(max(1. - pow(max(vU.y, 0.), 2.), 0.));
    float d = abs(vU.x) / max(w, .02);
    a = smoothstep(1., .75, d) * smoothstep(-1., -.6, vU.y);
    c *= .55 + .75 * d * d;
    c += vec3(1., .85, .55) * g(length(vU - vec2(-.25, .42)), .2) * 1.3;
  } else if (k == 11) {
    a = g(vU.x, .32) * smoothstep(1., .2, abs(vU.y)) * (1. - t);
  } else if (k == 12) {
    float d = abs(vU.x) * .72 + vU.y;
    a = smoothstep(.05, .16, d + .42) * smoothstep(.42, .30, d + .10) * smoothstep(1., .86, abs(vU.x));
  } else if (k == 13) {
    float y = vU.y * .5 + .5,
      x = vU.x;
    a = (g(x, .50) * .50 + g(x, .20) * .62) * smoothstep(1., .15, y) * smoothstep(.0, .03, y);
    a = min(a * (.86 + .24 * sin((y * 9. - T * 2.4) * 6.2832 * .5)), 1.);
    c = mix(c, vec3(1., .93, .66), g(x, .13) * .6);
  } else if (k == 20) {
    float d = hexD(vU);
    a = g(d - .84, .022) * 1.25 + g(d - .84, .085) * .42;
    float an = atan(vU.y, vU.x) / 6.2832;
    a *= .72 + .42 * smoothstep(.30, .0, abs(fract(an * 3. - T * .5) - .5));
    a += smoothstep(.84, .0, d) * .05 * (1. + sin(T * 4.2));
  } else if (k == 21) {
    float q = 1. - .16 * (.5 + .5 * sin(T * 6.)),
      an = atan(vU.y, vU.x);
    a = g(r - .62 * q, .045) * smoothstep(.18, .30, abs(fract(an / 6.2832 * 3. + .25) - .5)) * 1.2
      + g(r, .09) * .9 + g(r - .62 * q, .16) * .2;
    a *= smoothstep(1., .9, r);
  }
  a *= vC.a;
  if (a < .002) discard;
  o = vec4(c * a * e, a * vK.w);
}`;
