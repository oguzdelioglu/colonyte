// Shaders of the solid things: one program for all materials, selected per vertex.
import { HOLE } from '../../../../shared/hollows.ts';
import { POND } from '../../../../shared/world.ts';
import { ENV, FOG, NOISE, PBR, SHADOW } from '../../engine/light.ts';
import { CLEAR, WIND, WORLD } from '../common/glsl.ts';
import { Material } from './material.ts';
import { INTERIOR_LIGHT, PAPER_BROOD } from './shader-interior.ts';

export const PROPS_VERTEX = `
layout(location = 0) in vec3 aP;
layout(location = 1) in vec4 aN;
layout(location = 2) in vec3 aQ;
layout(location = 3) in uvec4 aM; // material, seed, tint, extra value of the material
${WIND}
out vec3 vP, vN, vQ;
out float vAo;
flat out int vM;
flat out vec3 vS;
#ifdef DEPTH
uniform mat4 uLight;
#else
uniform vec3 uGate; // the entrance of the hive
uniform float uDrift; // how much snow lies in it

// Thickness of the snow in the entrance: heaps to both sides of the floor, a path between them, little above.
float drift(vec3 g) {
  float r = max(length(g.xy), .1),
    floorward = smoothstep(.35, -.75, g.y / r),
    heap = mix(.25, 1.7, smoothstep(.22, .78, abs(g.x) / r));
  return uDrift * mix(.35, heap, floorward) * (1. + .3 * sin(g.z * 1.1 + g.x * 2.3))
    * smoothstep(-22., -5., g.z) * smoothstep(9.5, 5.5, r);
}
#endif

void main() {
  vP = aP - uCam.xyz;
  vN = aN.xyz;
#ifndef DEPTH
  // where the landing board begins the surface stays, or there would be a gap between the two
  if (int(aM.x) == ${Material.gate}) vP += vN * drift(aP - uGate) * (1. - smoothstep(0., .3, aQ.z));
#endif
  // the leaves of the reeds move in the wind, their stalks are solid and stand still
  if (int(aM.x) == ${Material.reed} && aM.w > 0u) vP.xz += swayAt(aP.xz) * aQ.z;
  vAo = aN.w;
  vQ = aQ;
  vM = int(aM.x);
  vS = vec3(aM.yzw) / 255.;
#ifdef DEPTH
  gl_Position = uLight * vec4(vP, 1.);
  gl_Position.z = max(gl_Position.z, -gl_Position.w);
#else
  gl_Position = uVP * vec4(vP, 1.);
#endif
}`;

export const PROPS_FRAGMENT = `
in vec3 vP, vN, vQ;
in float vAo;
flat in int vM;
flat in vec3 vS;
out vec4 o;
uniform vec3 uGate; // the entrance of the hive
uniform float uDrift; // how much snow lies in it
${NOISE}
${WORLD}
${CLEAR}
${SHADOW}
${FOG}
${PBR}
${ENV}
// Result of the material: height for the relief, colour, roughness.
float H;
vec3 A;
float R;

// Furrowed bark. k: frequency, c0: colour of the furrows, c1: of the ridges.
void bark(vec2 q, float k, vec3 c0, vec3 c1) {
  vec4 a = nz(q * vec2(.030, .0085) * k),
    b = nz(q * vec2(.085, .022) * k + a.rg * .12),
    c = nz(q * .31 + 3.);
  float r = 1. - abs(b.r * 2. - 1.),
    fur = smoothstep(.62, .98, r);
  H = -(fur * 1.1) + c.r * .35 + b.b * .35 + a.g * .3;
  A = mix(c1, c0, clamp(fur * 1.2 + (.5 - c.r) * .6, 0., 1.));
  A *= .75 + .5 * c.a;
}

// Normal bent by the slope of the height h on the screen.
vec3 bumped(vec3 N, vec3 p, float h, float k) {
  vec3 sx = dFdx(p),
    sy = dFdy(p);
  float hx = dFdx(h) * k,
    hy = dFdy(h) * k;
  vec3 r1 = cross(sy, N),
    r2 = cross(N, sx);
  float d = dot(sx, r1);
  vec3 g = sign(d) * (hx * r1 + hy * r2);
  return normalize(abs(d) * N - g);
}
${INTERIOR_LIGHT}
${PAPER_BROOD}

// Relief of deep snow (cm): soft, without an edge anywhere.
float snowHeaps(vec2 p) {
  vec2 q = p + 1.7 * sin(p.yx * .35 + vec2(0., 2.));
  return .7 * sin(q.x * .62) * sin(q.y * .74 + 1.) + .28 * sin(q.x * 1.31 + 2.) * sin(q.y * 1.17);
}

// Wax and propolis on the wall of the hive chamber.
void chamber(vec3 W, vec3 n) {
  vec4 a = tri(W * .035, n),
    b = tri(W * vec3(.16, .05, .16), n),
    c = tri(W * .4, n);
  A = mix(vec3(.23, .135, .062), vec3(.47, .315, .165), a.r * .5 + b.r * .5);
  float pr = smoothstep(.52, .72, a.g + b.b * .25);
  A = mix(A, vec3(.27, .125, .035), pr * .6);
  R = mix(.78, .52, pr);
  H = b.r * .7 + c.r * .15 + pr * .35;
}

void main() {
  if (vM == ${Material.reed}) clearView(vP);
  vec3 W = vP + uCam.xyz,
    N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 N0 = N;
  float dist = length(vP),
    fine = 1. - smoothstep(10., 60., dist),
    K = 1.;
  H = 0.;
  R = .85;
  // inn: inside the hive, moss: cover, trans: light through thin parts, seam: where two meshes meet, dark: no light gets in
  float inn = 0., moss = 0., trans = 0., seam = 0., dark = 0.;
  if (vM == ${Material.oak}) {
    vec3 g = W - uGate;
    // the area around the entrance is a mesh of its own
    if (g.z > -30. && g.z < 14. && length(g.xy) < 14.6 && g.y > -6.2) discard;
    bark(vQ.xy, 1., vec3(.030, .021, .014), vec3(.165, .120, .080));
    moss = smoothstep(
      .45,
      .75,
      nz(vQ.xy * .012 + .2).g + .45 * smoothstep(70., 0., vQ.y) + .28 * (-N0.z) - .12
    );
    K = 1.15;
  } else if (vM == ${Material.gate}) {
    // lip and tunnel: bark of the trunk outside, smooth healed bark on the lip, propolis varnish inside
    if (vQ.z > .64) discard;
    seam = smoothstep(.02, .5, vQ.z);
    vec3 g = W - uGate;
    float r = length(g.xy),
      cal = smoothstep(12.2, 8.8, r + nz(vQ.xy * .09).r * 1.6),
      deep = smoothstep(-20., -24., g.z),
      tun = max(smoothstep(8.2, 5.4, r) * smoothstep(-.6, -4.5, g.z), deep);
    cal = max(cal, deep);
    bark(vQ.xy, 1., vec3(.030, .021, .014), vec3(.165, .120, .080));
    moss = smoothstep(
        .45,
        .75,
        nz(vQ.xy * .012 + .2).g + .45 * smoothstep(70., 0., vQ.y) + .28 * (-N0.z) - .12
      ) * (1. - cal);
    vec4 b = tri(W * .15, N0),
      c = tri(W * .47, N0),
      e = tri(vec3(W.xy * .21, W.z * .062), N0);
    float rg = .5 + .5 * sin(r * 2.7 + b.g * 7.);
    vec3 lp = mix(vec3(.085, .060, .040), vec3(.235, .176, .122), rg * .3 + b.r * .7) * (.82 + .32 * c.r);
    A = mix(A, lp, cal);
    H = mix(H, rg * .20 + b.r * .34 + c.r * .10, cal);
    float dr = smoothstep(.45, .75, e.r + b.b * .25);
    vec3 pr = mix(vec3(.205, .118, .054), vec3(.088, .036, .012), dr) * (.78 + .4 * b.r);
    A = mix(A, pr, tun);
    H = mix(H, e.r * .5 + b.r * .22 + c.r * .06, tun);
    R = mix(.85, mix(.72, .54, dr), tun);
    if (deep > 0. && r > 5.) {
      vec3 a1 = A;
      float h1 = H,
        r1 = R,
        q = smoothstep(5.2, 8.4, r) * deep;
      chamber(W, N0);
      A = mix(a1, A, q);
      H = mix(h1, H, q);
      R = mix(r1, R, q);
    }
    K = 1.;
  } else if (vM == ${Material.knot}) {
    // bark that turns into healed wood, in rings around the darkness
    vec4 b = tri(W * .15, N0),
      c = tri(W * .47, N0);
    bark(vec2(W.x - W.z, W.y), 1.2, vec3(.030, .021, .014), vec3(.165, .120, .080));
    float rg = .5 + .5 * sin(vQ.z * 3.1 + b.g * 6.),
      healed = smoothstep(${(HOLE.radius * 1.75).toFixed(2)}, ${(HOLE.radius * 1.3).toFixed(2)}, vQ.z + b.r * 1.6);
    A = mix(A, mix(vec3(.05, .034, .022), vec3(.165, .115, .074), rg * .4 + b.r * .6) * (.75 + .4 * c.r), healed);
    H = mix(H, rg * .3 + b.r * .5 + c.r * .15, healed);
    dark = smoothstep(${(HOLE.radius * 1.14).toFixed(2)}, ${(HOLE.radius * 0.9).toFixed(2)}, vQ.z);
    seam = smoothstep(${(HOLE.radius * 1.8).toFixed(2)}, ${(HOLE.radius * 2.3).toFixed(2)}, vQ.z);
  } else if (vM == ${Material.pine}) {
    vec4 a = nz(vQ.xy * vec2(.045, .016)),
      c = nz(vQ.xy * .27);
    float cr = smoothstep(.0, .22, nz(vQ.xy * vec2(.062, .024) + a.rg * .08).b);
    H = cr * 1.2 + c.r * .3;
    A = mix(vec3(.045, .022, .012), mix(vec3(.21, .105, .052), vec3(.26, .15, .09), c.r), cr)
      * (.75 + .5 * c.a);
    moss = smoothstep(.62, .8, a.g + .35 * smoothstep(50., 0., vQ.y)) * .7;
    K = 1.2;
  } else if (vM == ${Material.limb}) {
    vec4 c = nz(vQ.xy * vec2(.12, .03));
    A = mix(vec3(.05, .036, .024), vec3(.15, .112, .078), c.r);
    H = c.r;
  } else if (vM == ${Material.plank}) {
    vec4 a = nz(vec2(vQ.x * .0065 + vS.x * 7., vQ.y * .16 + vS.x * 3.)),
      b = nz(vec2(vQ.x * .03, vQ.y * .62 + vS.x));
    float gr = a.r * .6 + b.r * .5;
    H = gr * .5 + b.a * .1;
    A = mix(vec3(.105, .082, .060), vec3(.265, .225, .175), gr);
    if (vS.y > .4) {
      vec3 pt = mix(vec3(.60, .62, .58), vec3(.36, .47, .50), step(.7, vS.y));
      A = mix(A, pt * (.85 + .2 * b.r), smoothstep(.36, .46, nz(vQ.xy * vec2(.012, .03) + vS.x).g + .12));
    }
    moss = smoothstep(.7, .85, nz(W.xz * .02).g + .2 * N0.y) * .5;
  } else if (vM == ${Material.stone}) {
    vec4 a = tri(W * .021 + vS.x, N0),
      b = tri(W * .12, N0),
      c = tri(W * .62, N0);
    A = mix(vec3(.115, .112, .105), vec3(.30, .285, .255), a.r * .6 + b.r * .45);
    A = mix(A, vec3(.42, .40, .36), smoothstep(.7, .9, b.g) * .5);
    A *= .72 + .5 * c.a;
    float li = smoothstep(.70, .78, tri(W * .075 + 5., N0).g);
    A = mix(A, mix(vec3(.38, .36, .13), vec3(.33, .37, .30), step(.5, a.b)), li * .75);
    H = a.r * 1.4 + b.r * .6 + c.r * .18;
    R = .82;
    moss = smoothstep(.52, .78, a.g + N0.y * .22 - .02 * (W.y - vQ.y)) * .9;
  } else if (vM == ${Material.clay}) {
    vec4 a = tri(W * .03 + vS.x, N0),
      b = tri(W * .25, N0);
    A = mix(vec3(.30, .115, .050), vec3(.46, .205, .105), a.r) * (.85 + .3 * b.r);
    A = mix(A, vec3(.55, .50, .42), smoothstep(.62, .85, a.g) * .35);
    H = b.r * .25 + .25 * sin(vQ.y * 2.6);
    R = .8;
  } else if (vM == ${Material.soil}) {
    vec4 a = tri(W * .05, N0),
      b = tri(W * .31, N0);
    A = mix(vec3(.030, .019, .010), vec3(.095, .062, .034), a.r * .4 + b.r * .6);
    H = b.r * 1.2 + a.r;
    R = .95;
  } else if (vM == ${Material.paper}) {
    vec4 a = nz(vQ.xz * .05);
    float r = length(vQ.xz),
      band = .5 + .5 * sin(r * 3.4 + a.r * 7. + nz(vQ.xz * .21).r * 2.);
    A = mix(vec3(.150, .104, .062), vec3(.335, .262, .176), band * .55 + a.r * .45);
    H = band * .25 + nz(vQ.xz * .6).r * .2;
    R = .92;
  } else if (vM == ${Material.stem}) {
    vec4 a = nz(vQ.xy * vec2(.2, .05));
    A = mix(vec3(.46, .40, .31), vec3(.66, .61, .50), a.r);
    H = a.r * .3;
    R = .7;
    trans = .25;
  } else if (vM == ${Material.cap}) {
    float u = N0.y,
      rr = length(vQ.xz),
      an = atan(vQ.z, vQ.x);
    vec4 a = nz(vQ.xz * .07 + vS.x),
      b = nz(vQ.xz * .21 + vS.x * 3.),
      f = nz(vec2(an * 2.5464791, rr * .06) + vS.x),
      c = nz(vQ.xz * .83);
    vec3 top = vS.y > .5
      ? mix(vec3(.40, .022, .008), vec3(.56, .050, .012), a.r)
      : mix(vec3(.20, .092, .036), vec3(.40, .24, .11), a.r * .7 + f.r * .3);
    A = top * (.72 + .34 * f.r + .22 * c.r);
    H = f.r * .22 + c.r * .14;
    R = .36 + .2 * c.r;
    if (vS.y > .5) {
      // white flakes of the fly agaric
      vec2 g = vQ.xz * (1. + .5 * (1. - max(u, 0.))) * .60 + vS.x * 9.;
      vec2 i0 = floor(g);
      float w = 0., hh = 0.;
      for (int j = -1; j <= 1; j++)
        for (int i = -1; i <= 1; i++) {
          vec2 id = i0 + vec2(i, j);
          float r1 = hash2(id * 3.1 + 1.),
            r2 = hash2(id * 5.3 + 7.);
          if (r2 < .30) continue;
          vec2 q = id + .5 + (vec2(r1, fract(r1 * 57.)) - .5) * .62;
          float rad = mix(.13, .36, fract(r2 * 31.)),
            d = length(g - q + (b.rg - .5) * .22);
          float k = smoothstep(rad, rad * .66, d);
          w = max(w, k);
          hh = max(hh, k * (1.25 - .6 * d / rad));
        }
      A = mix(A, vec3(.60, .55, .44) * (.8 + .4 * c.r), w);
      H = mix(H, hh * 1.1 + c.r * .2, w);
      R = mix(R, .85, w);
    }
    // gills
    if (u < -.05) {
      float gl = .5 + .5 * sin(an * 78.);
      A = mix(vec3(.22, .165, .11), vec3(.60, .53, .41), gl) * (.8 + .3 * b.r);
      H = .42 * gl;
      R = .8;
    }
    trans = .2;
  } else if (vM == ${Material.lily}) {
    float an = atan(vQ.z, vQ.x),
      r = length(vQ.xz);
    float v = abs(sin(an * 9. + vS.x * 6.));
    A = mix(
      vec3(.060, .135, .030),
      vec3(.105, .190, .045),
      smoothstep(.0, .12, v) * .5 + nz(vQ.xz * .05).r * .5
    );
    A = mix(A, vec3(.17, .20, .055), smoothstep(.12, .0, v) * .5);
    A = mix(A, vec3(.22, .09, .035), smoothstep(.86, 1., r / max(vS.z * 60., 1.)) * .6);
    R = .28;
    H = -smoothstep(.1, .0, v) * .15;
    trans = .3;
    if (N0.y < 0.) A *= .5;
  } else if (vM == ${Material.fungus}) {
    // vQ.y: share of the fungus on the surface; where it grows into the trunk both meshes fade to the same dark
    // bark
    if (vQ.y < (N0.y < -.35 || length(W.xy - uGate.xy) > 13.6 ? .04 : .48)) discard;
    float r = length(vQ.xz) / max(vS.z * 30., .1);
    float b = .5 + .5 * sin(r * 26. + nz(vQ.xz * .05).r * 5.);
    A = mix(vec3(.115, .060, .028), vec3(.33, .215, .115), b * .7 + .3 * nz(vQ.xz * .1).r);
    A = mix(A, vec3(.40, .325, .225), smoothstep(.84, .99, r));
    if (N0.y < -.1) A = vec3(.38, .31, .21);
    H = b * .4;
    R = .6;
    seam = smoothstep(1.02, .66, vQ.y);
  } else if (vM == ${Material.hive}) {
    {
      vec3 g = W - uGate;
      // hole of the exit in the wall of the chamber
      if (g.z > -34. && length(g.xy) < 9.6) discard;
    }
    inn = smoothstep(27., 3., W.z - uGate.z + 26.0 + 0.);
    chamber(W, N0);
  } else if (vM == ${Material.rot}) {
    vec4 a = nz(vQ.xy * vec2(.018, .005)),
      b = nz(vQ.xy * vec2(.095, .016) + a.rg * .1),
      c = tri(W * .17, N0);
    float cr = smoothstep(.40, .62, b.r);
    A = mix(vec3(.120, .072, .038), vec3(.320, .205, .112), cr * .55 + a.g * .45) * (.72 + .5 * c.r);
    A = mix(A, vec3(.36, .30, .20), smoothstep(.68, .84, c.g + a.b * .12) * .32);
    H = cr * .9 + c.r * .4;
    R = .9;
    K = .85;
  } else if (vM == ${Material.log}) {
    bark(vQ.xy, 1.5, vec3(.036, .026, .018), vec3(.17, .135, .100));
    {
      vec4 mg = nz(vQ.xy * .017 + vS.x),
        mh = nz(vQ.xy * .09);
      moss = smoothstep(.62, .84, mg.g * .75 + N0.y * .24 + mh.r * .22) * .92;
    }
    K = 1.35;
  } else if (vM == ${Material.reed}) {
    // vS.y: the head; vQ: across the leaf, height, sway; vS.z: share of the leaf from its root to its tip
    float fresh = uSea.x * (1. - uSea.y) * (1. - .7 * uSea.z),
      age = nz(vec2(vS.x * 3.1, W.y * .008)).g;
    if (vS.y > .5) {
      vec4 b = tri(W * .9, N0);
      A = mix(vec3(.050, .021, .009), vec3(.135, .064, .028), b.r * .7 + .3 * nz(W.xz * .3 + W.y * .05).r);
      // velvet: brighter at the edge
      A *= 1. + 1.3 * pow(1. - max(dot(N0, -vP / dist), 0.), 2.);
      H = b.r * .35;
      R = .95;
    } else {
      // from afar the veins are finer than a pixel
      float across = vQ.x * 19. + vS.x * 9.,
        veins = .5 + .5 * sin(across) * (1. - smoothstep(.5, 1.8, fwidth(across))),
        low = smoothstep(14., 1., W.y - ${POND.level.toFixed(1)}),
        tip = smoothstep(.55, 1., vS.z + (age - .5) * .7);
      vec3 green = mix(vec3(.050, .098, .020), vec3(.105, .165, .036), age),
        straw = mix(vec3(.235, .165, .070), vec3(.38, .285, .130), age);
      A = mix(green, vec3(.190, .205, .085), low * .6);
      A = mix(A, straw, clamp(tip * .75 + (1. - fresh) * (.55 + .6 * age), 0., 1.));
      A *= .87 + .16 * veins;
      H = veins * .05;
      R = .52;
      trans = vS.z > 0. ? .6 : .12;
    }
  } else {
    // water lily: greenish base, pink inside, white tip; yellow stamens
    float g = .5 + .5 * cos(vQ.x * 13.);
    A = mix(
        vec3(.40, .42, .20),
        mix(vec3(.60, .27, .40), vec3(.66, .60, .63), smoothstep(.12, .85, vQ.y + (vS.x - .5) * .3)),
        smoothstep(0., .2, vQ.y)
      ) * (.86 + .14 * g);
    H = g * .06;
    R = .48;
    trans = .85;
    if (vS.y > .5) {
      A = mix(vec3(.55, .30, .02), vec3(.78, .50, .04), smoothstep(.3, 1.2, vQ.y));
      trans = .2;
    }
  }
  // dark bark where two meshes meet
  if (seam > .004) {
    float s = seam * (.8 + .35 * nz(W.xz * .13).r);
    A = mix(A, vec3(.092, .056, .030) * (.7 + .6 * nz(W.xz * .31).r), clamp(s, 0., 1.) * .86);
    H *= 1. - seam * .6;
    R = mix(R, .86, seam);
    moss *= 1. - seam;
    K = mix(K, 1., seam);
  }
  // moss
  vec4 mz = tri(W * .33, N0);
  if (moss > .01) {
    A = mix(A, mix(vec3(.020, .034, .009), vec3(.078, .098, .024), mz.r * .6 + mz.a * .5), moss);
    H = mix(H, mz.r * 1.1 + mz.a * .5, moss);
    R = mix(R, .95, moss);
  }
  // snow, but not inside
  float buried = 0.,
    snow = uSea.z * smoothstep(.42, .70, N0.y + mz.r * .35 - .1)
    * (1. - step(.5, float(vM == ${Material.hive} || vM == ${Material.rot} || vM == ${Material.paper})));
  if (vM == ${Material.gate}) {
    // the traffic of the bees keeps the mouth free, until more snow drifts in than they can carry out
    vec3 g = W - uGate;
    float r = length(g.xy),
      cover = smoothstep(.26, .60, uDrift * 1.15 + N0.y * .45 + (mz.r - .5) * .9 - .55) * smoothstep(-25., -12., g.z);
    snow = max(snow * smoothstep(5.6, 8., r), cover * smoothstep(12., 8.5, r));
  } else if (vM == ${Material.fungus}) {
    float flatness = smoothstep(.1, .5, N0.y);
    snow = max(snow, smoothstep(.3, .7, uDrift * 1.3 + mz.r - .5) * flatness);
    buried = smoothstep(.1, .5, max(uDrift, uSea.z)) * flatness;
  }
  A = mix(A, vec3(.72, .77, .84), snow);
  // the bark shows through a thin layer, but the flat shelf in front of the entrance disappears below soft heaps
  H *= 1. - snow * .8;
  if (buried > 0.) H = mix(H, snowHeaps(W.xz) + nz(W.xz * .6).r * .08, buried);
  N = bumped(N, vP, H, K * mix(.10, .5, fine));
  // light
  bool nest = vM == ${Material.rot} || vM == ${Material.paper},
    hole = vM == ${Material.hive} || vM == ${Material.gate};
  float wet = nest ? 0. : uSea.w * (1. - snow) * (1. - inn),
    occ = vAo * (1. - .45 * max(0., -H) * .6) * (1. - .42 * seam) * (1. - .97 * dark);
  if (vM == ${Material.paper} && abs(N0.y) > .9)
    brood(vQ, vP / dist, vS.z * 30., sign(N0.y), A, R, N, occ, trans);
  vec3 V = -vP / dist,
    rf = reflect(-V, N);
  vec4 nL = nest ? nestLight(W, N) : hole ? gateLight(W, N, rf) : vec4(0., 0., 0., 1.);
  if (vM == ${Material.gate})
    inn = smoothstep(4., 24., uGate.z - W.z) * smoothstep(9., 6., length(W.xy - uGate.xy));
  A *= 1. - .35 * wet;
  R = mix(R, .3, wet * .7);
  vec3 L = uSunDir.xyz,
    lit = N0;
  if (vM == ${Material.reed} && vS.z > 0.) {
    // a leaf is thin: its shadow is sampled on the side of the sun, so that it does not darken itself
    float facing = dot(N0, L);
    lit *= (facing < 0. ? -1. : 1.) * (.5 + 1.1 * (1. - abs(facing)));
  }
  float sh = inn > .98 ? 0. : sunShadow(vP, lit) * (1. - inn) * (1. - dark),
    nl = dot(N, L);
  if (hole || (vM == ${Material.fungus} && seam > 0.))
    sh *= length(W.xy - uGate.xy) > 7.2 && W.z > uGate.z - 20.
      ? 1.
      : mouthSun(W - uGate, vec3(0., 0., 1.), -1.6, 4.7, L);
  if (nest) {
    sh *= mouthSun(W - uNest.xyz, uNestAx, uNest.w, 21.5, L);
    if (vM == ${Material.paper})
      // contact shadows of the insects on the comb
      for (int i = 0; i < 8; i++) {
        vec4 B = uBlob[i];
        if (B.w <= 0.) break;
        vec3 r = B.xyz - vP;
        float h = dot(r, N0);
        if (h < -.2 || h > 4.) continue;
        vec3 lt = r - N0 * h;
        occ *= 1. - .62 * exp(-dot(lt, lt) / (B.w * B.w * (1. + h * .4)) * 1.4) * smoothstep(4., .3, h);
      }
  }
  vec3 amb = nest || hole ? nL.rgb : mix(envAt(N, 1., 0.), envAt(N, 1., 1.), inn);
  vec3 c = A * (uSunCol.rgb * (max(nl, 0.) + trans * max(-nl, 0.) * .6) * sh / PI + amb * occ);
  vec2 d = dfg(N, V, R);
  c += (
    uSunCol.rgb * sh * max(nl, 0.) * ggx(L, V, N, R)
      + mix(envAt(rf, R, 0.), envAt(rf, R, 1.), inn) * (.04 * d.x + d.y) * occ * nL.a
        * (
          vM == ${Material.gate}
            ? mix(
              1.,
              .35,
              max(
                smoothstep(1., 5., uGate.z - W.z) * smoothstep(8.4, 5.6, length(W.xy - uGate.xy)),
                smoothstep(20., 24., uGate.z - W.z)
              )
            )
            : 1.
        )
  );
  if (nest) c += A * nL.rgb * trans * .8;
  {
    // Daylight falls in through the entrance. For eyes that are used to the hive, everything behind it is dazzling.
    vec3 g = W - uGate;
    float day = mix(1., .06, uSunDir.w) * smoothstep(-22., -40., uCam.z - uGate.z),
      r = length(g.xy);
    if (day > 0. && r < 40. && g.z > -48.) {
      float way = smoothstep(-42., -22., g.z) * smoothstep(9.8, 6.6, r) * smoothstep(20., 9., g.z);
      c = mix(c, vec3(2.1, 1.72, 1.08) * (.5 + .5 * smoothstep(-36., -10., g.z)), way * day * .82);
      if (vM == ${Material.hive} && N0.z < -.3 || vM != ${Material.hive} && r < 26. && g.z < -8.) {
        // the light streams over the wall around the hole in uneven rays
        float an = atan(g.y, g.x),
          rays = .72 + .16 * sin(an * 7. + 1.) + .12 * sin(an * 17. + 2.);
        c += (A * 1.3 + .10) * vec3(1., .84, .54) * exp(-max(r - 7., 0.) * .085) * smoothstep(36., 16., r) * rays * 2.4 * day;
      }
    }
  }
  // bee vision
  if (uMisc.x > 0.) {
    float l = dot(c, vec3(.3, .6, .1));
    c = mix(c, vec3(l * .6, l * .62, l * .66), uMisc.x * .7);
  }
  o = vec4(inn > .5 ? c : applyFog(c, vP), 1.);
}`;
