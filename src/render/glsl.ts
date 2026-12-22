import { LIGHTS } from './env';

/** Lighting shared by everything, so that snow, wood and wool sit in the same air. */
export const COMMON = /* glsl */ `
uniform float uTime, uFog, uStars, uAurora, uLamp;
uniform vec3 uSunDir, uSunCol, uTop, uMid, uHor, uMist, uAmb, uGnd, uGlow;
uniform vec4 uPL[${LIGHTS}];
uniform vec3 uPC[${LIGHTS}];
uniform sampler2D uNoise;

vec3 skyBase(vec3 d) {
  float h = d.y;
  vec3 c = mix(uHor, uMid, smoothstep(-0.02, 0.24, h));
  c = mix(c, uTop, smoothstep(0.16, 0.72, h));
  c = mix(c, uMist, smoothstep(0.03, -0.2, h));
  float s = max(dot(d, uSunDir), 0.0);
  // The glow hugs the horizon under the sun.
  float flat_ = max(dot(normalize(vec3(d.x, d.y * 2.6, d.z)), normalize(vec3(uSunDir.x, uSunDir.y * 0.7, uSunDir.z))), 0.0);
  c += uGlow * (pow(flat_, 7.0) * 0.30 + pow(s, 40.0) * 0.34);
  return c;
}

vec3 fogged(vec3 col, vec3 wpos) {
  vec3 v = wpos - cameraPosition;
  float L = length(v);
  float f = 1.0 - exp(-pow(L / uFog, 1.7));
  return mix(col, skyBase(v / max(L, 0.001)), f);
}

vec3 lightAt(vec3 N, vec3 wpos, float shadow, float wrap, float ao) {
  float nl = (dot(N, uSunDir) + wrap) / (1.0 + wrap);
  float dif = clamp(nl, 0.0, 1.0);
  dif = dif * mix(1.0, dif, 0.25) * shadow;
  vec3 c = uSunCol * dif + mix(uGnd, uAmb, N.y * 0.5 + 0.5) * ao;
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec3 l = uPL[i].xyz - wpos;
    float d2 = dot(l, l), r = uPL[i].w;
    if (d2 > r * r) continue;
    float fall = 1.0 - d2 / (r * r);
    float n = max(dot(N, l * inversesqrt(d2 + 0.0001)) * 0.7 + 0.3, 0.0);
    c += uPC[i] * n * fall * fall / (1.0 + d2 * 0.09);
  }
  return c;
}
`;

export const HASH = /* glsl */ `
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 hash23(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
`;
