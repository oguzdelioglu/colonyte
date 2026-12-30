// GLSL that all surfaces of the world share.

/** Shared uniforms and helpers. uSea: freshness of the green, autumn, snow, wetness. */
export const WORLD = `
uniform sampler2D uNoise, uHeight, uBiome;
uniform vec4 uSea;

vec3 hTex(ivec2 i) {
  vec4 t = texelFetch(uHeight, clamp(i, ivec2(0), ivec2(1023)), 0);
  return vec3(t.x + t.y, t.zw);
}

// Height, normal x, normal z.
vec3 groundAt(vec2 w) {
  vec2 g = (w + 2048.) * .25 - .5;
  ivec2 i = ivec2(floor(g));
  vec2 f = g - vec2(i);
  return mix(
    mix(hTex(i), hTex(i + ivec2(1, 0)), f.x),
    mix(hTex(i + ivec2(0, 1)), hTex(i + ivec2(1, 1)), f.x),
    f.y
  );
}

vec4 biomeAt(vec2 w) {
  return textureLod(uBiome, (w + 2048.) / 4096., 0.);
}

// Shared noise texture.
vec4 nz(vec2 p) {
  return texture(uNoise, p);
}

// Noise projected from three sides, for surfaces without texture coordinates.
vec4 tri(vec3 p, vec3 n) {
  vec3 a = pow(abs(n), vec3(4.));
  a /= a.x + a.y + a.z;
  return texture(uNoise, p.zy) * a.x + texture(uNoise, p.xz) * a.y + texture(uNoise, p.xy) * a.z;
}

// Average colour of the meadow: used by the blades and by the distant ground.
vec3 meadow(vec2 w) {
  vec4 a = textureLod(uNoise, w * .0021, 0.),
    b = textureLod(uNoise, w * .0113 + .3, 0.);
  vec3 c = mix(
    vec3(.040, .078, .010),
    vec3(.098, .140, .022),
    clamp(a.r * 1.5 - .25 + (b.g - .5) * .6, 0., 1.)
  );
  c = mix(c, vec3(.17, .155, .045), clamp((1. - uSea.x) * .55 + (b.r - .55) * .5, 0., .8));
  return mix(c, vec3(.17, .105, .032) * (.7 + .6 * b.g), uSea.y * .72);
}
`;

/** Sideways movement of plants in the wind. `swayAt` in common.ts is the same formula in TypeScript. */
export const WIND = `
vec2 swayAt(vec2 p) {
  float t = uCam.w;
  vec2 d = uWind.xz;
  // g: slow gusts that travel over the meadow, f: quick flutter
  float g = sin(dot(p, vec2(.021, .017)) - t * 1.9) + .6 * sin(dot(p, vec2(-.043, .037)) - t * 2.7 + 1.3),
    f = sin(p.x * .31 + t * 5.1 + p.y * .27) * .35;
  return d * (.45 + .4 * g + f * .5) + vec2(-d.y, d.x) * f * .6;
}
`;

/** Leaves between the camera and the bee dissolve in a dot pattern, and so do those that would touch the lens. */
export const CLEAR = `
uniform vec4 uFocus; // vector from the camera to the bee, body scale

void clearView(vec3 p) {
  // t: position along the line camera to bee, r: radius of the opening, f: remaining visibility
  float t = clamp(dot(p, uFocus.xyz) / max(dot(uFocus.xyz, uFocus.xyz), 1e-4), 0., 1.),
    r = 1.9 * uFocus.w * (1. - smoothstep(.45, .93, t)),
    f = smoothstep(.35, 1.1, length(p));
  if (r > .01) f = min(f, smoothstep(r * .55, r, length(p - uFocus.xyz * t)));
  // interleaved gradient noise as a dither threshold
  if (f < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;
}`;
