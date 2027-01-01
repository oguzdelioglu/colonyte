// Shaders of the bees of a swarm for which there is no model. Each is a small picture. In flight it circles on its own way
// around the queen, and the later ones follow on the way that she took. At rest it sits on the bark in the beard that hangs
// below her: an egg, cut in half, that grows from the middle.
import { FOG, SHADOW } from '../../engine/light.ts';
import { WORLD } from '../common/glsl.ts';

/** Number of points of the way behind the queen. */
export const TRAIL_POINTS = 8;

export const SWARM_VERTEX = `
// where the queen was in the last seconds, relative to the camera, the newest first
uniform vec3 uTrail[${TRAIL_POINTS}];
// number of all bees, share of those that have come out and of those that sit, radius of the cloud
uniform float uCount, uShare, uSettled, uSpread;
// direction away from the bark, where nobody flies
uniform vec3 uAway;
// the beard: its middle relative to the camera, the directions out of the bark, up and to the side, its half sizes
uniform vec3 uBeard, uOut, uUp, uSide, uSize;
${WORLD}
out vec3 vP, vN;
out vec2 vU;
flat out vec3 vS;

float h1(float n) {
  return fract(sin(n * 127.1) * 43758.5453);
}

vec3 onTrail(float share) {
  float at = share * ${TRAIL_POINTS - 1}.;
  int i = min(int(at), ${TRAIL_POINTS - 2});
  return mix(uTrail[i], uTrail[i + 1], at - float(i));
}

// Place of a bee in the air at time t, relative to the camera.
vec3 placeOf(float id, float t) {
  vec3 pace = .8 + 1.5 * vec3(h1(id + .21), h1(id + .43), h1(id + .57)),
    turn = 6.2832 * vec3(h1(id + .81), h1(id + .63), h1(id + .29));
  float reach = uSpread * (.25 + .75 * sqrt(h1(id)));
  vec3 o = vec3(
    sin(t * pace.x + turn.x) + .35 * sin(t * pace.y * 2.3 + turn.z),
    .72 * sin(t * pace.y + turn.y) + .25 * sin(t * pace.z * 2.1 + turn.x),
    cos(t * pace.z + turn.z) + .35 * cos(t * pace.x * 1.9 + turn.y)
  ) * reach * .8;
  // nobody flies into the trunk
  float depth = dot(o, uAway);
  o += uAway * (abs(depth) - depth);
  // the trembling of the flight
  o += .5 * sin(t * (vec3(9., 11., 10.) + 4. * pace.zxy) + turn.yzx);
  float lag = h1(id + .13);
  return onTrail(lag * lag) + o;
}

void main() {
  float id = float(gl_InstanceID),
    t = uCam.w,
    order = (id + .5) / uCount;
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vU = c;
  vS = vec3(0.);
  vN = vec3(0., 1., 0.);
  gl_Position = vec4(2., 2., 2., 1.);
  float isOut = smoothstep(0., .06, uShare * 1.06 - h1(id + .91));
  if (isOut <= 0.) return;

  // in the air the picture looks at the camera and lies along the way
  vec3 p = placeOf(id, t);
  p.y = max(p.y, groundAt(p.xz + uCam.xz).x - uCam.y + 4.);
  vec3 D = normalize(p),
    way = placeOf(id, t + .03) - p,
    X = way - D * dot(way, D) + vec3(1e-4, 0., 0.);
  // whoever flies towards the camera looks shorter
  float turned = mix(.6, 1., length(X) / max(length(way), 1e-4));
  X = normalize(X);
  vec3 Y = normalize(cross(X, D)),
    N = -D;

  // on the bark it lies on the egg; the seats are ordered like the seeds of a sunflower, from the middle outwards
  float sits = smoothstep(0., .09, uSettled * 1.09 - order);
  if (sits > 0.) {
    float angle = id * 2.39996,
      far = sqrt(order),
      edge = sqrt(max(uSettled, 1e-3)),
      height = sqrt(max(0., 1. - far * far / (edge * edge)));
    vec2 q = vec2(cos(angle), sin(angle)) * far;
    vec3 seat = uBeard + uSide * q.x * uSize.x + uUp * q.y * uSize.y + uOut * (.35 + height * edge * uSize.z),
      n = normalize(
        uSide * q.x / uSize.x + uUp * q.y / uSize.y + uOut * (height * edge + .3) / uSize.z
      );
    float heading = (h1(id + .47) - .5) * 1.7 + .2 * sin(t * (.3 + .5 * h1(id + .33)) + id);
    vec3 head = uUp * cos(heading) + uSide * sin(heading);
    head = normalize(head - n * dot(head, n));
    p = mix(p, seat, sits);
    X = normalize(mix(X, head, sits));
    Y = normalize(mix(Y, cross(n, head), sits));
    N = normalize(mix(N, n, sits));
    turned = mix(turned, 1., sits);
  }

  float d = length(p),
    // from afar at least as large as a pixel, but fainter
    s = max(.95, d * .0015);
  // near bees in the air are models
  float seen = mix(smoothstep(20., 32., d), 1., sits) * min(1., .95 / s + .25);
  vS = vec3(h1(id + .37), isOut * seen, sits);
  vN = N + Y * c.y * .9 + X * c.x * .25;
  vP = p + X * c.x * s * turned + Y * c.y * s;
  gl_Position = uVP * vec4(vP, 1.);
}`;

export const SWARM_FRAGMENT = `
in vec3 vP, vN;
// x: forwards, y: to the left
in vec2 vU;
// a random number of the bee, visibility, whether it sits
flat in vec3 vS;
out vec4 o;
${SHADOW}
${FOG}

// Coverage of an ellipse with middle m and half axes r; w: size of a pixel.
float oval(vec2 p, vec2 m, vec2 r, float w) {
  float e = w / r.y;
  return smoothstep(1. + e, 1. - e, length((p - m) / r));
}

void main() {
  vec2 u = vec2(vU.x, abs(vU.y));
  float w = fwidth(vU.y) * .8,
    abdomen = oval(u, vec2(-.34, 0.), vec2(.43, .2), w),
    thorax = oval(u, vec2(.2, 0.), vec2(.22, .19), w),
    head = oval(u, vec2(.46, 0.), vec2(.13, .15), w),
    body = max(abdomen, max(thorax, head)),
    // the wings are a blur in flight and lie on the back at rest
    beat = oval(u, vec2(.06, .5), vec2(.28, .46), .3) * .2,
    folded = oval(mat2(.95, .31, -.31, .95) * (u - vec2(-.3, .23)), vec2(0.), vec2(.44, .13), w),
    wing = mix(beat, folded * .3, vS.z),
    // at rest it darkens its neighbours
    shade = vS.z * .72 * smoothstep(1., .3, length(u / vec2(1., .62))),
    // narrow amber rings, the widest at the front of the abdomen
    ring = smoothstep(.25, .8, sin(vU.x * 25. + 2.1)) * smoothstep(-.78, -.1, vU.x),
    fine = smoothstep(.3, .08, w),
    // the flank turns away from the light
    flank = 1. - .55 * smoothstep(.08, .2, u.y) * fine;
  vec3 dark = vec3(.026, .016, .01),
    amber = mix(vec3(.2, .082, .014), vec3(.33, .15, .03), vS.x),
    shell = mix(dark, amber, mix(.3, ring, fine)) * flank;
  shell = mix(shell, vec3(.125, .076, .03) * (.75 + .5 * vS.x) * flank, thorax);
  shell = mix(shell, dark, head * (1. - thorax));
  vec3 N = normalize(vN);
  float sh = sunShadow(vP, N * .4),
    cover = body + wing * (1. - body),
    a = cover + shade * (1. - cover);
  if (a * vS.y < .004) discard;
  vec3 sun = uSunCol.rgb * sh / 3.1416,
    sky = uAmb.rgb * (.55 + .35 * N.y);
  float facing = dot(N, uSunDir.xyz);
  // the hair also catches light from the side, and the sun shines through the wings
  vec3 onBody = sun * max(facing + .4, 0.) / 1.4 + sky,
    onWing = mix(sun * (.4 + .6 * abs(facing)) + sky, onBody, vS.z),
    // the wings lie over the body at rest
    glass = mix(vec3(.42, .4, .35), vec3(.2, .16, .11), vS.z),
    c = mix(shell, glass, folded * vS.z * .3) * onBody * body + glass * onWing * wing * (1. - body);
  o = vec4(applyFog(c / max(cover, 1e-3), vP) * cover, a) * vS.y;
}`;
