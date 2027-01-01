// Parts of the props shader for the inside of the hornet log and of the hive tunnel.

/** Light that reaches a point inside the log or the tunnel. */
export const INTERIOR_LIGHT = `
// uNest: centre and half length of the log, uNestAx: axis towards its mouth.
uniform vec4 uNest;
uniform vec3 uNestAx;
uniform vec4 uBlob[8]; // insects standing on the paper comb

// Inside the hornet log: daylight enters only through the mouth and fades with the depth; a warm reflection from
// the walls remains, as bright as it is for eyes that are used to the dark.
vec4 nestLight(vec3 W, vec3 n) {
  vec3 q = W - uNest.xyz,
    M = uNestAx * uNest.w - q;
  float D = length(M),
    dep = max(uNest.w - dot(q, uNestAx), 0.);
  vec3 m = M / max(D, 1e-3);
  float ff = 462. / (462. + D * D),
    wr = max(dot(n, m) * .75 + .25, 0.);
  vec3 in1 = envAt(n, 1., 1.);
  in1 = mix(vec3(dot(in1, vec3(.3, .6, .1))), in1, .62) * vec3(1.04, 1., .94);
  return vec4(envAt(uNestAx, 1., 0.) * ff * wr * 4.4 + in1 * (1.3 + .9 * exp(-dep * .018)), ff);
}

// Hive tunnel: daylight near the mouth, the amber light of the hive further in. w: visible share of the reflected
// sky.
vec4 gateLight(vec3 W, vec3 n, vec3 rf) {
  vec3 M = vec3(uGate.xy, uGate.z - 1.2) - W;
  float r = length(M.xy),
    dep = max(M.z, 0.) * max(smoothstep(8.4, 5.6, r), step(20., M.z)),
    D = max(length(M), 1e-3);
  vec3 m = M / D;
  float ff = 26. / (26. + D * D),
    wr = max(dot(n, m) * .65 + .35, 0.),
    k = smoothstep(.4, 5., dep);
  vec3 c = mix(envAt(n, 1., 0.), envAt(vec3(0., .28, .96), 1., 0.) * ff * wr * 2.4, k)
    + envAt(n, 1., 1.) * smoothstep(1.5, 22., dep);
  return vec4(c, mix(1., smoothstep(-.22, .12, dot(rf, m) - D / sqrt(D * D + 21.)), k));
}

// Does the sun ray come in through the mouth of the tube? 1 = lit.
float mouthSun(vec3 q, vec3 ax, float hf, float r, vec3 L) {
  float a = dot(q, ax),
    la = dot(L, ax),
    o = smoothstep(hf, hf + 1.2, a);
  // in front of the mouth nothing is in the way
  if (la < .02) return max(o, smoothstep(hf - 1., hf + 1., a));
  vec3 h = q + L * (max(hf - a, 0.) / la);
  return max(o, smoothstep(r * 1.05, r * .95, length(h - ax * dot(h, ax))));
}
`;

/** The paper comb of the hornets: hexagonal cells with eggs, larvae and pupae under silk caps. */
export const PAPER_BROOD = `
// The nest: 0..1, how far the cells of each comb reach, and the share of them that is in use.
uniform vec2 uBrood;

// Distance of a point from the centre of a hexagon.
float hexD6(vec2 p) {
  p = abs(p);
  return max(p.x, dot(p, vec2(.5, .8660254)));
}

// One cell of the paper comb: replaces colour A, roughness R, normal N and occlusion; tr: translucency.
void brood(
  vec3 q,
  vec3 d,
  float R0,
  float up,
  inout vec3 A,
  inout float R,
  inout vec3 N,
  inout float occ,
  out float tr
) {
  const float K = 1.02;
  tr = 0.;
  vec2 h = q.xz * K,
    s = vec2(1., 1.7320508),
    p1 = mod(h, s) - s * .5,
    p2 = mod(h - s * .5, s) - s * .5,
    g = dot(p1, p1) < dot(p2, p2) ? p1 : p2,
    id = h - g;
  float e = hexD6(g),
    rr = length(id) / K / R0,
    fw = fwidth(h.x) + fwidth(h.y),
    rn = hash2(id * 3. + vS.x * 50. + 7.),
    r2 = hash2(id * 5. + vS.x * 31. + 90.);
  // a young nest has few cells: new ones are added at the edge
  float reach = mix(.34, .90, uBrood.x);
  if (rr > reach) return;
  float ring = rr / reach * .90 + (rn - .5) * .30 + .30 * (1. - uBrood.x);
  // where the first hornets have hatched the cells are empty; pupae around them, then larvae, eggs at the edge
  int t = ring < .24 || fract(r2 * 7.) >= uBrood.y ? 0 : ring < .52 ? 3 : ring < .80 ? 2 : 1;
  // the ray into the cell
  float wall = smoothstep(.415 - fw * .6, .455 + fw * .6, e);
  vec3 rd = vec3(d.x * K, abs(d.y) * K, d.z * K);
  rd /= length(rd);
  vec2 o = g;
  vec3 ia = A * .5,
    n = vec3(0., 1., 0.);
  float ao = 1., ir = .9, z = 0.;
  // nearest of the six walls
  float te = 1e9;
  vec2 wn = vec2(0.);
  for (int k = 0; k < 6; k++) {
    float a = float(k) * 1.0471976;
    vec2 v = vec2(cos(a), sin(a));
    float dn = dot(v, rd.xz);
    if (dn > 1e-4) {
      float tt = (.44 - dot(v, o)) / dn;
      if (tt < te) {
        te = max(tt, 0.);
        wn = v;
      }
    }
  }
  float D = t == 3 ? .0 : 1.25,
    tf = D / max(rd.y, .05);
  z = min(te, tf) * rd.y;
  if (te < tf) n = vec3(-wn.x, .15, -wn.y);
  ao = mix(1., .10, sat(z * 1.05));
  // silk cap of a pupa
  if (t == 3) {
    float k = max(1. - dot(g, g) * 4.6, 0.);
    n = normalize(vec3(g.x * 2.3, 1., g.y * 2.3) + vec3(nz(h * .9).r - .5, 0., nz(h * .9).g - .5) * .8);
    ia = mix(vec3(.38, .335, .255), vec3(.60, .555, .455), k) * (.86 + .24 * r2);
    ao = .72 + .28 * k;
    tr = .10;
    ir = .75;
  // larva with its head towards the opening
  } else if (t == 2) {
    float L = mix(.34, .62, r2),
      rad = mix(.33, .40, rn);
    vec3 c = vec3((r2 - .5) * .10, L + rad * .55, (rn - .5) * .10),
      oc = vec3(o.x, 0., o.y) - c;
    float b = dot(oc, rd),
      q2 = b * b - dot(oc, oc) + rad * rad;
    if (q2 > 0.) {
      float tt = -b - sqrt(q2);
      if (tt < min(te, tf) + .02 && tt > 0.) {
        vec3 hp = oc + rd * tt;
        vec3 m = hp / rad;
        m.y = -m.y;
        n = normalize(m);
        float an = rn * 6.2831853,
          ca = cos(an),
          sa = sin(an);
        vec2 fc = mat2(ca, sa, -sa, ca) * m.xz + vec2(0., .14);
        float l = length(fc * vec2(1., 1.18)),
          hd = smoothstep(.50, .44, l);
        ia = vec3(.70, .60, .42) * (.86 + .14 * sin(length(m.xz) * 17.));
        ia = mix(
          ia * mix(1., .55, smoothstep(.62, .48, l)),
          mix(vec3(.50, .30, .13), vec3(.66, .45, .22), smoothstep(-.3, .4, fc.y)),
          hd
        );
        // two jaws and the line on the forehead
        vec2 mn = vec2(abs(fc.x) - .13, fc.y + .20);
        ia = mix(ia, vec3(.10, .035, .014), smoothstep(.115, .075, length(mn * vec2(1.35, .8))) * hd);
        ia *= 1. - .25 * hd * smoothstep(.03, .0, abs(fc.x)) * step(0., fc.y);
        ir = .5;
        ao = mix(1., .42, sat((c.y + hp.y) * 1.1));
        tr = .16;
      }
    }
  // egg
  } else if (t == 1) {
    vec3 a = vec3(.18 * (rn - .5), 1.1, .0);
    vec2 cl = o + rd.xz * (1.1 / max(rd.y, .05)) - a.xz;
    if (length(cl * vec2(1., .55)) < .085 && te > tf - .4) {
      ia = vec3(.84, .80, .70);
      ao = .45;
      n = vec3(0., 1., 0.);
    }
  }
  // paper wall
  vec3 rim = mix(A * 1.05, vec3(.50, .42, .31), .35) * (.86 + .28 * nz(h * .33).r);
  A = mix(ia, rim, wall);
  R = mix(ir, .9, wall);
  n = normalize(mix(n, vec3(-g.x * .8, 1., -g.y * .8), wall));
  n.y *= up;
  N = normalize(n);
  occ *= mix(ao, 1., wall);
  tr *= 1. - wall;
  // far away: one average tone per cell
  float far = smoothstep(.22, .7, fw);
  if (far > 0.) {
    vec3 mc = t == 3 ? vec3(.47, .43, .35) : t == 2 ? vec3(.34, .28, .20) : vec3(.10, .075, .05);
    A = mix(A, mix(mc, rim, .35), far);
    N = normalize(mix(N, vec3(0., up, 0.), far));
    occ = mix(occ, .8, far);
  }
}
`;
