/** Ambient light inside the hive as GLSL: amber glow through the wax and daylight from the entrance. */
export const HIVE_SKY = `
uniform vec4 uHiveSky; // rgb: light from the entrance, a: warmth

vec3 sky(vec3 d) {
  // dark floor, amber ceiling and a warm band at eye level
  vec3 c = mix(vec3(.060, .034, .015), vec3(.36, .235, .115), smoothstep(-.7, .6, d.y));
  c += vec3(.42, .20, .055) * (.35 + .65 * uHiveSky.a) * pow(max(1. - abs(d.y), 0.), 3.) * .35;
  // daylight from the entrance
  float k = max(dot(d, normalize(vec3(0., -.25, 1.))), 0.);
  c += uHiveSky.rgb * (smoothstep(.86, .98, k) * 5. + pow(k, 5.) * .45);
  // two warm lights through the wax
  float q = max(dot(d, normalize(vec3(.35, .86, .2))), 0.);
  c += vec3(1., .62, .26) * smoothstep(.90, .97, q) * 2.3;
  float r = max(dot(d, normalize(vec3(-.8, .35, -.4))), 0.);
  c += vec3(1., .5, .16) * smoothstep(.93, .98, r) * 1.6;
  // slow variation, so that reflections are not uniform
  c *= .8 + .4 * smoothstep(-.3, .6, sin(d.x * 9.) * sin(d.z * 8. + 1.) * sin(d.y * 7.));
  return c;
}`;
