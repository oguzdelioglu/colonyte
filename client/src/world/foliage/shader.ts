// Shaders of the leaf cards: tree crowns, pine needles and ivy.
import { FOG, PBR, SHADOW } from '../../engine/light.ts';
import { CLEAR, WIND, WORLD } from '../common/glsl.ts';

/** Texture position in a cell of the 2×2 leaf atlas. */
export const ATLAS_CELL = `
vec2 cellUv(vec2 u, float k) {
  return (clamp(u, .004, .996) + vec2(mod(k, 2.), floor(k * .5))) * .5;
}
`;

export const LEAF_VERTEX = `
layout(location = 0) in vec2 aC;
layout(location = 1) in vec4 iP; // position, size
layout(location = 2) in vec4 iN; // normal of the crown, seed
layout(location = 3) in vec4 iK; // atlas cell, rotation, fixed to a surface, inner occlusion
${WORLD}
${WIND}
${ATLAS_CELL}
out vec3 vP, vN;
out vec2 vU;
flat out vec4 vK;
out vec2 vC;
#ifdef DEPTH
uniform mat4 uLight;
uniform vec3 uSide, uTop;
#endif

void main() {
  vec3 c = iP.xyz - uCam.xyz;
  float sd = iN.w,
    dec = step(iK.x, .5),
    grow = mix(1., smoothstep(-.02, .30, uSea.w > -1. ? 1. : 1.), dec);
  vec2 sw = swayAt(iP.xz + iP.y * .3) * iP.w * .055;
  c += vec3(sw.x, sw.x * .25, sw.y);
  vec3 X,
    Y,
    D = normalize(c);
#ifdef DEPTH
  // cards face the sun in the shadow pass and the camera otherwise
  X = uSide;
  Y = uTop;
#else
  X = normalize(cross(D, vec3(0., 1., .001)));
  Y = cross(X, D);
#endif
  // ivy lies on the trunk, pine twigs hang outwards
  if (iK.z > .5) {
    vec3 n = normalize(iN.xyz);
    X = normalize(cross(vec3(0., 1., 0.), n));
    Y = normalize(cross(n, X) + n * .35);
  } else if (iK.x > .5 && iK.x < 1.5) {
    vec3 o = normalize(vec3(iN.x, 0., iN.z) + 1e-4);
    Y = normalize(-o * .85 + vec3(0., .32, 0.));
    X = normalize(cross(Y, D) + 1e-4);
  }
  float a = iK.y + (iK.x < .5 ? sin(uCam.w * .9 + sd * 30.) * .03 : 0.),
    co = cos(a),
    si = sin(a);
  vec2 q = mat2(co, si, -si, co) * aC * iP.w * grow;
  if (iK.x > .5 && iK.x < 1.5) q = aC * iP.w * vec2(1., -1.);
  vec3 p = c + X * q.x + Y * q.y;
  vP = p;
  vN = normalize(iN.xyz + (X * aC.x + Y * aC.y) * .55);
  vU = cellUv(aC * .5 + .5, iK.x);
  vK = vec4(sd, iK.x, iK.w, fract(sd * 91.7));
  vC = aC;
#ifdef DEPTH
  gl_Position = uLight * vec4(p, 1.);
  gl_Position.z = max(gl_Position.z, -gl_Position.w);
#else
  gl_Position = uVP * vec4(p, 1.);
#endif
}`;

/** Leaves drop in small patches: uFall 0 is a full crown, 1 a bare one. */
const LEAF_FALL = `
uniform sampler2D uLeaf;
uniform float uFall;
in vec2 vU;
flat in vec4 vK;
in vec2 vC;

// Opacity of a texel; twigs stay when the leaf patch has dropped.
float cover(vec4 t) {
  float dec = step(vK.y, .5),
    gone = dec
      * step(1. - uFall, fract(vK.w * 7.3 + floor(vC.x * 3. + 3.) * .37 + floor(vC.y * 3. + 3.) * .61));
  return t.a * (1. - gone * step(.4, t.g));
}`;

export const LEAF_FRAGMENT = `
in vec3 vP, vN;
out vec4 o;
${CLEAR}
${WORLD}
${SHADOW}
${FOG}
${PBR}
${LEAF_FALL}

void main() {
  vec4 t = texture(uLeaf, vU);
  // sharp edge about one pixel wide
  float a = cover(t);
  a = (a - .45) / max(fwidth(a), .02) + .5;
  if (a < .3) discard;
  clearView(vP);
  vec3 al;
  float leaf = smoothstep(.3, .7, t.g);
  // green of oak, pine and ivy
  vec3 gr = vK.y < .5
    ? mix(vec3(.060, .110, .016), vec3(.135, .180, .030), vK.w * .6 + t.b * .4)
    : vK.y < 1.5
      ? mix(vec3(.022, .052, .020), vec3(.060, .100, .034), t.b)
      : mix(vec3(.026, .066, .016), vec3(.060, .115, .026), t.b);
  // autumn colours and fresh green of the oak
  if (vK.y < .5) {
    vec3 au = mix(vec3(.34, .105, .014), vec3(.42, .27, .03), fract(vK.w * 3.7 + t.b * .3));
    gr = mix(gr, au, smoothstep(vK.w * .55, vK.w * .55 + .4, uSea.y * 1.1));
    gr = mix(gr, gr * vec3(1.25, 1.18, .8), max(uSea.x - .8, 0.) * 2.);
  }
  // twig or leaf, then snow
  al = mix(vec3(.085, .062, .042), gr * (t.r * 1.9), leaf);
  al = mix(
    al,
    vec3(.72, .77, .84),
    uSea.z * smoothstep(-.1, .75, vN.y + t.r * .3 - .2) * (vK.y > .5 ? .8 : .5)
  );
  // light, also from behind through the leaf
  vec3 N = normalize(vN),
    V = -normalize(vP),
    L = uSunDir.xyz;
  float sh = sunShadow(vP, N * 2.),
    nl = dot(N, L);
  vec3 tr = al * vec3(1.35, 1.2, .5);
  vec3 c = uSunCol.rgb * sh / PI
      * (
        al * max(nl * .8 + .2, 0.) + tr * max(-nl * .6 + .25, 0.) * leaf
          + tr * leaf * pow(max(dot(-V, L), 0.), 6.) * 1.6
      ) * vK.z + uAmb.rgb * al * (.65 + .5 * N.y) * vK.z * 1.2;
  c += uSunCol.rgb * sh * leaf * pow(max(dot(N, normalize(L + V)), 0.), 18.) * .02;
  // bee vision
  if (uMisc.x > 0.) {
    float l = dot(c, vec3(.3, .6, .1));
    c = mix(c, vec3(l * .5, l * .6, l * .42), uMisc.x * .8);
  }
  o = vec4(applyFog(c, vP), clamp(a, 0., 1.));
}`;

export const LEAF_DEPTH_FRAGMENT = `
out vec4 o;
${LEAF_FALL}

void main() {
  vec4 t = texture(uLeaf, vU);
  if (cover(t) < .5) discard;
  o = vec4(1.);
}`;
