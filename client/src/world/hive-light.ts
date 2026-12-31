/**
 * Ambient light inside the hive as GLSL: an amber glow through the wax. Daylight is only a soft share from the side of
 * the entrance: a reflection does not know where it is, so a bright spot in here would shine on every wall like an exit.
 */
export const HIVE_SKY = `
uniform vec4 uHiveSky; // rgb: light from the entrance, a: warmth

vec3 sky(vec3 d) {
  // warm floor, light ceiling and a golden band at eye level
  vec3 c = mix(vec3(.23, .145, .070), vec3(.74, .56, .33), smoothstep(-.8, .6, d.y));
  c += vec3(.62, .36, .13) * (.35 + .65 * uHiveSky.a) * pow(max(1. - abs(d.y), 0.), 3.) * .35;
  // daylight from the entrance
  float k = max(dot(d, normalize(vec3(0., -.25, 1.))), 0.);
  c += uHiveSky.rgb * pow(k, 3.) * .3;
  // two warm lights through the wax
  float q = max(dot(d, normalize(vec3(.35, .86, .2))), 0.);
  c += vec3(1., .62, .26) * smoothstep(.80, .97, q) * .7;
  float r = max(dot(d, normalize(vec3(-.8, .35, -.4))), 0.);
  c += vec3(1., .5, .16) * smoothstep(.83, .98, r) * .5;
  // slow variation, so that reflections are not uniform
  c *= .8 + .4 * smoothstep(-.3, .6, sin(d.x * 9.) * sin(d.z * 8. + 1.) * sin(d.y * 7.));
  return c;
}`;
