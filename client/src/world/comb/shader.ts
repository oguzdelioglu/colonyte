// Shaders of the honeycomb: each fragment intersects its view ray with the hexagonal prism of its cell.
import { COMB } from '../../../../shared/world.ts';
import { ENV, NOISE, PBR } from '../../engine/light.ts';

export const COMB_VERTEX = `
layout(location = 0) in vec3 aP;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec4 aL; // z and y along the comb, side of the comb, 1 on an edge
out vec3 vP, vN;
out vec4 vL;

void main() {
  vP = aP - uCam.xyz;
  vN = aN;
  vL = aL;
  gl_Position = uVP * vec4(vP, 1.);
}`;

/** Cells that can be shown with a hole in the cap at the same time. */
export const MAX_OPEN_CELLS = 3;
/** Line before the shaders for a comb on which bees hatch: such cells have a hole in the cap and real depth. */
export const HATCHING = '#define HATCHING\n';

/** What the contact shadows of the bees leave of the light at P, on a surface with the normal N. */
export const beeShade = (beeCount: number) => `
uniform vec4 uBlob[${beeCount}];

float beeShade(vec3 P, vec3 N) {
  float light = 1.;
  for (int i = 0; i < ${beeCount}; i++) {
    vec4 B = uBlob[i];
    if (B.w <= 0.) break;
    vec3 r = B.xyz - P;
    float h = dot(r, N);
    if (h < -.2 || h > 3.) continue;
    vec3 lat = r - N * h;
    float k = dot(lat, lat) / (B.w * B.w * (1. + h * .5));
    light *= 1. - .62 * exp(-k * 1.5) * smoothstep(3., .2, h);
  }
  return light;
}`;

/** blobCount: number of bees that cast a contact shadow. */
export const combFragment = (blobCount: number) => `
in vec3 vP, vN;
in vec4 vL;
out vec4 o;
uniform highp usampler2D uComb;
uniform sampler2D uNoise;
uniform int uSel;
uniform vec4 uWant; // content, lowest and highest level, nearest cell; content -1 means nothing is wanted
uniform float uPulse;
#ifdef HATCHING
uniform vec2 uOpen[${MAX_OPEN_CELLS}]; // number of the cell and size of the hole; -1 for none
#endif
${NOISE}
${PBR}
${ENV}
${beeShade(blobCount)}
const float CW = ${COMB.cell.toFixed(1)},
  RH = ${COMB.row.toFixed(4)},
  WALL = .030;

// Cell of a point on the comb: xy is the cell (column, row), zw its centre.
vec4 cellOf(vec2 p) {
  float v = p.y / RH - .5,
    u = p.x / CW + 29.5;
  vec4 b = vec4(0.);
  float bd = 9.;
  for (int k = 0; k < 2; k++) {
    float r = floor(v) + float(k),
      off = mod(r, 2.) > .5 ? .25 : -.25,
      c = floor(u - off + .5);
    vec2 m = vec2((c - 29.5 + off) * CW, (r + .5) * RH);
    float d = dot(p - m, p - m);
    if (d < bd) {
      bd = d;
      b = vec4(c, r, m);
    }
  }
  return b;
}

// Distance of a point from the centre of a hexagon.
float hexD(vec2 p) {
  p = abs(p);
  return max(p.x, p.x * .5 + p.y * .8660254);
}
int face;

// State of a cell: content in the lower 4 bits, level in the upper 4.
uint cellAt(vec2 c) {
  if (c.x < 0. || c.y < 0. || c.x > 59.5 || c.y > 79.5) return 0u;
  return texelFetch(uComb, ivec2(int(c.x), face * 80 + int(c.y)), 0).r;
}

float h1(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7)) + float(face) * 17.3) * 43758.5453);
}

// Distance along the ray to a capsule from pa to pb, -1 if it misses.
float capsule(vec3 ro, vec3 rd, vec3 pa, vec3 pb, float r) {
  vec3 ba = pb - pa,
    oa = ro - pa;
  float baba = dot(ba, ba),
    bard = dot(ba, rd),
    baoa = dot(ba, oa),
    rdoa = dot(rd, oa),
    oaoa = dot(oa, oa),
    a = baba - bard * bard,
    b = baba * rdoa - baoa * bard,
    c = baba * oaoa - baoa * baoa - r * r * baba,
    h = b * b - a * c;
  if (h >= 0.) {
    float t = (-b - sqrt(h)) / a,
      y = baoa + t * bard;
    if (y > 0. && y < baba) return t;
    vec3 oc = y <= 0. ? oa : ro - pb;
    b = dot(rd, oc);
    c = dot(oc, oc) - r * r;
    h = b * b - c;
    if (h > 0.) return -b - sqrt(h);
  }
  return -1.;
}

// Colour of the wax. old: 0 fresh, 1 dark from use.
vec3 waxCol(float old, float n) {
  return mix(vec3(.76, .485, .165), vec3(.46, .245, .080), old) * (.84 + .32 * n);
}

void main() {
  face = int(vL.z + .5);
  float dist = length(vP);
  vec3 V = -vP / dist,
    Ng = normalize(vN);
  float sg = Ng.x > 0. ? 1. : -1.;
  vec4 nzv = texture(uNoise, vL.xy * .021 + float(face) * .17),
    nf = texture(uNoise, vL.xy * .23);
  vec3 N = Ng, al;
#ifdef HATCHING
  gl_FragDepth = gl_FragCoord.z;
#endif
  float ro = .5, ao = 1., em = 0., tr = 0.;
  // edges of the comb are plain wax
  if (vL.w > .5) {
    al = waxCol(.35, nf.r);
    N = normalize(Ng + vec3(nf.g - .5, nf.b - .5, nf.r - .5) * .5);
    ro = .45;
    ao = .8;
  } else {
    vec2 p = vL.xy;
    // fw: size of a pixel on the comb; t: content, lv: level 0..1, rn: random value of the cell
    float fw = max(length(dFdx(p)), length(dFdy(p)));
    vec4 C = cellOf(p);
    vec2 q = p - C.zw;
    uint b = cellAt(C.xy);
    int t = int(b & 15u);
    float lv = float(b >> 4u) / 15.,
      rn = h1(C.xy),
      row = C.y,
      cy = (row - 47.) / (row > 47. ? 17. : 24.),
      zone = sqrt(pow((C.x - 29.5) / 24., 2.) + cy * cy),
      old = clamp(smoothstep(1.05, .45, zone) * .85 + .12 * nzv.r, 0., 1.);
    vec3 wax = waxCol(t == 0 ? 0. : old, nf.r);
    // e: distance to the cell wall, rim: share of the wax rim
    float e = .3 - hexD(q),
      aa = max(fw * .75, .004),
      rim = 1. - smoothstep(WALL - aa, WALL + aa, e);
    if (t == 0) rim *= .25 + .75 * lv;
    // a worn cell: pieces of its wall have broken off
    if (t == 9) rim *= 1. - smoothstep(.36, .46, texture(uNoise, q * .62 + rn * 7.).g);
    // the view ray in the axes of the cell: x = world z, y = world y, z = depth
    vec3 d = vec3(-V.z, -V.y, abs(dot(V, Ng)));
    d.z = max(d.z, .06);
    vec3 rp = vec3(q, 0.);
    // chew: how close the edge of the hole is
    float chew = 0.;
#ifdef HATCHING
    float hole = -1.;
    for (int i = 0; i < ${MAX_OPEN_CELLS}; i++)
      if (int(uOpen[i].x) == int(C.x) + 60 * int(C.y) + 4800 * face) hole = uOpen[i].y;
    if (hole >= 0. && t == 5) {
      // the jaws begin at one side and go around: the edge is ragged, and at the end only the rim is left
      vec2 bite = vec2(cos(rn * 6.28), sin(rn * 6.28)) * .13 * (1. - hole),
        c = q + d.xy / d.z * .02 - bite;
      float an = atan(c.y, c.x),
        r = hole * .37 * (.80 + .16 * sin(an * 3. + rn * 9.) + .10 * sin(an * 7. + rn * 40.) + .07 * sin(an * 13.));
      if (length(c) < r) t = 2;
      else chew = smoothstep(.055, 0., length(c) - r) * smoothstep(0., .08, hole);
    }
#endif
    // D: depth of the surface inside the cell, cap: closed cells
    float D = t == 0 ? .10 + .9 * lv : 1.0;
    bool cap = false;
    if (t == 5) {
      D = .02;
      cap = true;
    } else if (t == 8 && lv > .99) {
      D = .035;
      cap = true;
    } else if (t == 10) {
      // the cell of a young queen stands on it
      D = .02;
      cap = true;
    } else if (t == 9) D = .17;
    else if (t == 6) D = mix(.90, .16, lv);
    else if (t == 7 || t == 8) D = mix(.90, .10, lv);
    else if (t == 4) D = .93;
#ifdef HATCHING
    if (hole >= 0. && !cap) D = 1.12;
#endif
    // nearest of the six walls
    float ai = .3 - WALL * .8,
      te = 1e9;
    vec2 wn = vec2(0.);
    for (int k = 0; k < 6; k++) {
      float a = float(k) * 1.0471976;
      vec2 n = vec2(cos(a), sin(a));
      float dn = dot(n, d.xy);
      if (dn > 1e-4) {
        float tt = (ai - dot(n, rp.xy)) / dn;
        if (tt < te) {
          te = max(tt, 0.);
          wn = n;
        }
      }
    }
    // the ray hits either a wall or the surface at depth D
    float tf = D / d.z;
    bool wall = te < tf && !cap;
    vec3 hp = rp + d * (wall ? te : tf);
    float dep = clamp(hp.z, 0., 1.);
#ifdef HATCHING
    if (hole >= 0.) {
      vec4 clip = uVP * vec4(vP - V * (wall ? te : tf), 1.);
      gl_FragDepth = clip.z / clip.w * .5 + .5;
    }
#endif
    vec2 lp = hp.xy;
    vec3 n = vec3(0., 0., 1.);
    vec3 ia = wax;
    float ir = .38,
      ia0 = mix(1., .40, pow(dep, .8)) * (.62 + .38 * smoothstep(0., .18, .3 - hexD(lp) + .05));
    if (wall) {
      n = vec3(-wn, .12);
      ia = wax * mix(1.08, .84, dep);
      ia0 *= .95;
      // thin wax lets the light of the neighbouring cells through
      tr = .9 * (1. - .7 * old) * smoothstep(1., .1, dep);
      if ((t == 7 || t == 8) && dep > D - .10) ia *= mix(vec3(1.), vec3(.8, .5, .2), .7);
    // wax cap over a pupa
    } else if (t == 5) {
      float r = length(lp) / .3;
      n = vec3(lp * 2.1 * (1. - .3 * r), 1.) + vec3(nf.g - .5, nf.b - .5, 0.) * .7;
      float g = nf.a;
      ia = mix(vec3(.34, .185, .075), vec3(.60, .385, .180), .45 * rn + .55 * g);
      ia *= .75 + .25 * smoothstep(.3, .2, length(lp));
      ir = .72;
      ia0 = .95;
      // the chewed edge: thin, light and torn
      ia = mix(ia, vec3(.80, .60, .34), chew * .8);
      n = normalize(n + vec3(-lp * 3. + nf.gb - .5, 0.) * chew);
    } else if (t == 10) {
      ir = .5;
      ia0 = .8;
    // wax cap over honey
    } else if (cap) {
      n = vec3(lp * .7, 1.) + vec3(texture(uNoise, p * .61 + rn).rg - .5, 0.) * 1.1;
      ia = mix(vec3(.80, .60, .28), vec3(.92, .80, .53), .5 * rn + .5 * nf.r);
      ir = .34;
      ia0 = .97;
      em = .03;
    // pollen
    } else if (t == 6) {
      vec4 g = texture(uNoise, p * 1.9 + rn);
      float pk = fract(rn * 7.7 + floor(lv * 4.) * .37);
      vec3 pc = pk < .34
        ? vec3(.86, .43, .025)
        : pk < .55
          ? vec3(.78, .55, .07)
          : pk < .72 ? vec3(.45, .24, .05) : pk < .86 ? vec3(.74, .30, .03) : vec3(.20, .14, .17);
      ia = pc * (.55 + .7 * g.a);
      n = vec3((g.rg - .5) * 1.5 + lp * .8, 1.);
      ir = .88;
      ia0 = max(ia0, .45) * (.7 + .3 * g.r);
    // a worn cell has caved in: old, dull wax with cracks and holes
    } else if (t == 9) {
      vec4 g = texture(uNoise, p * .24 + rn * 5.),
        k = texture(uNoise, p * 1.3 + rn);
      float gap = max(
        smoothstep(.050, .006, abs(g.r + (k.r - .5) * .10 - .5)),
        smoothstep(.58, .70, g.g + (k.g - .5) * .12)
      );
      ia = mix(waxCol(.9, k.r) * vec3(.92, .96, 1.1), vec3(.070, .040, .018), gap);
      n = normalize(vec3((g.ba - .5) * 2.4 + (k.rg - .5) * .9, 1.));
      ir = .9;
      ia0 = mix(.92, .35, gap);
    // nectar and honey: deeper liquid absorbs more light
    } else if (t == 7 || t == 8) {
      float th = 1. - D;
      vec3 ab = t == 7 ? vec3(.10, .50, 2.3) : vec3(.18, .85, 4.2);
      ia = waxCol(old * .45, .7) * exp(-ab * (th * 1.35 + .12)) * 1.25;
      n = vec3(-lp * .55 * smoothstep(.12, .27, length(lp)), 1.);
      ir = .07;
      em = t == 8 ? .13 : .06;
      ia0 = max(ia0, .42);
    } else {
      // the bottom: a pyramid with three faces
      float an = atan(lp.y, lp.x);
      float s3 = floor((an + 3.1415927) / 2.0943951);
      float ca = (s3 + .5) * 2.0943951 - 3.1415927;
      n = normalize(vec3(-cos(ca) * .42, -sin(ca) * .42, 1.));
      ia = wax * (t == 1 ? 1.05 : .9);
      ir = t == 1 ? .24 : .5;
      // unfinished or empty cell
      if (t == 0) {
        n = normalize(mix(vec3(0., 0., 1.), n, .5 + .5 * lv));
        ia = waxCol(0., nf.r) * (.8 + .2 * lv);
        ia0 = mix(1., ia0, lv);
      }
      // dirty cell
      if (t == 2) {
        vec4 g = texture(uNoise, p * 1.3 + rn * 3.);
        float m = smoothstep(.42, .62, g.r);
        ia = mix(ia * .6, vec3(.07, .042, .022), m);
        n = normalize(n + vec3(g.rg - .5, 0.) * 1.4 * m);
        ir = .85;
      }
      // larva: a curled, segmented body; small ones float in food
      if (t == 4) {
        float g = mix(.55, 1., smoothstep(0., 1., rn * .4 + .6)),
          R = .128 * g,
          rr = .088 * g,
          a0 = rn * 6.2831853,
          ang = atan(lp.y - 0., lp.x),
          da = abs(mod(ang - a0 + 3.1415927, 6.2831853) - 3.1415927),
          l = length(lp),
          dd = l - R;
        float gap = smoothstep(2.75, 2.55, da);
        vec2 ed = vec2(cos(a0 + sign(sin(ang - a0)) * 2.6), sin(a0 + sign(sin(ang - a0)) * 2.6)) * R;
        float ds = da > 2.6 ? length(lp - ed) : abs(dd);
        float hgt = rr * rr - ds * ds;
        if (hgt > 0.) {
          float hh = sqrt(hgt);
          vec2 rd = da > 2.6 ? (lp - ed) / rr : lp / max(l, 1e-3) * dd / rr;
          float seg = sin(ang * 13.);
          n = normalize(vec3(rd, hh / rr + .15) + vec3(-sin(ang), cos(ang), 0.) * seg * .13);
          ia = vec3(.86, .82, .74) * (.93 + .07 * seg);
          ir = .22;
          ia0 = .92 - .25 * smoothstep(.0, rr, ds);
          tr = .35;
          if (lv < .25) ia *= vec3(.86, .78, .62);
        } else {
          float jl = smoothstep(.25, .7, lv);
          ia = mix(ia, vec3(.78, .75, .66), jl);
          ir = mix(ir, .10, jl);
          n = mix(n, vec3(0., 0., 1.), jl);
          ia0 *= .75;
        }
        if (uMisc.x > 0. && lv < .45) em += uMisc.x * (.6 + .4 * sin(uPulse * 5.)) * (1. - lv * 2.);
      }
      // egg
      if (t == 3) {
        vec3 pa = vec3(.02 * rn, .0, 1.),
          pb = pa + vec3(.05 * (rn - .5), .045, -.30);
        float ct = capsule(rp, d / length(d), pa, pb, .034);
        if (ct > 0.) {
          vec3 h = rp + d / length(d) * ct,
            ba = pb - pa;
          float k = clamp(dot(h - pa, ba) / dot(ba, ba), 0., 1.);
          n = normalize(h - pa - ba * k);
          n.z = -n.z;
          ia = vec3(.90, .89, .84);
          ir = .25;
          ia0 = .85;
          tr = .3;
        }
      }
      if (uMisc.x > 0. && t == 2) em -= uMisc.x * .25;
    }
    // blend the wax rim with the inside of the cell
    vec3 rc = wax * 1.12 * (.92 + .16 * nf.b);
    vec3 rn3 = normalize(
      vec3(-q * 1.6 * smoothstep(WALL * 1.6, 0., e), 1.) + vec3(nf.g - .5, nf.b - .5, 0.) * .35
    );
    al = mix(ia, rc, rim);
    vec3 L3 = normalize(mix(n, rn3, rim));
    ro = mix(ir, .42, rim);
    ao = mix(ia0, 1., rim);
    N = normalize(vec3(L3.z * sg, L3.y, L3.x));
    em *= 1. - rim;
    tr *= 1. - rim;
    // far away: one average tone per cell
    float far = smoothstep(.10, .30, fw);
    if (far > 0.) {
      vec3 mc = t == 5
        ? vec3(.43, .26, .11)
        : t == 6
          ? vec3(.52, .29, .05)
          : t == 7
            ? vec3(.22, .12, .03)
            : t == 8
              ? (lv > .99 ? vec3(.66, .52, .28) : vec3(.24, .11, .02))
              : t == 4
                ? vec3(.50, .43, .32)
                : t == 9 ? vec3(.235, .175, .115) : t == 0 || t == 10 ? wax * .9 : wax * .56;
      al = mix(al, mix(mc, wax, .32), far);
      N = normalize(mix(N, Ng, far));
      ro = mix(ro, .55, far);
      ao = mix(ao, .82, far);
    }
    // wanted cells pulse, the nearest one strongest; the selected cell has a bright rim
    int id = int(C.x) + 60 * int(C.y) + 4800 * face;
    if (uWant.x >= 0. && float(t) == uWant.x && lv * 15. >= uWant.y - .5 && lv * 15. <= uWant.z + .5
      && (t != 0 || lv > 0. || id == int(uWant.w))) {
      bool on = id == int(uWant.w);
      float bk = .5 + .5 * sin(uPulse * 4.2),
        g = smoothstep(.13, .02, abs(e - .045));
      em += on ? g * (1.1 + 1.4 * bk) + .22 * bk : g * (.10 + .55 * bk * bk) + .05 * bk;
      al = mix(al, vec3(1., .74, .22), (on ? .95 : .55) * g);
    }
    if (id == uSel) {
      float g = smoothstep(.10, .02, abs(e - .03));
      em += g * (.9 + .35 * sin(uPulse * 6.));
      al = mix(al, vec3(1., .72, .2), g);
    }
  }
  ao *= beeShade(vP, Ng);
  // light
  vec3 c = al * envAt(N, 1., 1.) * ao * 1.12;
  vec2 dg = dfg(N, V, ro);
  c += envAt(reflect(-V, N), ro, 1.) * (.04 * dg.x + dg.y) * mix(ao, 1., .25);
  c += al * vec3(1., .55, .22) * (em + tr * .10) * 1.1 + al * vec3(.15, .075, .025) * ao;
  o = vec4(c, 1.);
}`;
