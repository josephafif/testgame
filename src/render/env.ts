import * as THREE from 'three';
import { clamp, lerp } from '../core/math';

/**
 * Light and weather. A run starts in the blue hour, meets the sunrise, and is back in the
 * dark under the northern lights before the next dawn. Time is measured in metres skied.
 */
interface Key {
  d: number; az: number; el: number;
  sun: number; sunI: number; top: number; mid: number; hor: number; mist: number;
  amb: number; ambI: number; gnd: number; gndI: number; glow: number; glowI: number;
  fog: number; stars: number; aurora: number; exp: number; lamp: number;
}
export const DAY_LENGTH = 4620;

const KEYS: Key[] = [
  { d: 0,    az: -30, el: 5,  sun: 0xff9a62, sunI: 0.62, top: 0x0e1f45, mid: 0x3a5688, hor: 0xf0a27c, mist: 0x5c6f9c, amb: 0x5f82c4, ambI: 0.60, gnd: 0x44558a, gndI: 0.30, glow: 0xff7e48, glowI: 0.85, fog: 430, stars: 0.55, aurora: 0.42, exp: 1.42, lamp: 1.0 },
  { d: 380,  az: -28, el: 8,  sun: 0xffa566, sunI: 1.25, top: 0x25477f, mid: 0x7c96bd, hor: 0xffc69a, mist: 0x92a0c0, amb: 0x7a9ad2, ambI: 0.56, gnd: 0x7480a8, gndI: 0.30, glow: 0xff9a55, glowI: 1.1, fog: 440, stars: 0.0, aurora: 0.0, exp: 1.3, lamp: 0.5 },
  { d: 950,  az: -34, el: 17, sun: 0xffd3a0, sunI: 1.32, top: 0x2f68ab, mid: 0x86b2d6, hor: 0xf6e0c6, mist: 0xaebfd4, amb: 0x86aee0, ambI: 0.56, gnd: 0x94a2bc, gndI: 0.30, glow: 0xffc98a, glowI: 0.75, fog: 480, stars: 0, aurora: 0, exp: 1.08, lamp: 0.12 },
  { d: 1700, az: -52, el: 31, sun: 0xffeccb, sunI: 1.28, top: 0x1f63b4, mid: 0x6fabdf, hor: 0xd8eaf4, mist: 0xb4cbe0, amb: 0x84b4ec, ambI: 0.58, gnd: 0x9cb4d0, gndI: 0.30, glow: 0xfff0d0, glowI: 0.45, fog: 560, stars: 0, aurora: 0, exp: 1.02, lamp: 0.05 },
  { d: 2250, az: 36,  el: 14, sun: 0xffc27a, sunI: 1.5, top: 0x3a68a4, mid: 0x9ab2c8, hor: 0xffdca6, mist: 0xb9b6bf, amb: 0x8aa2d0, ambI: 0.54, gnd: 0xa694a0, gndI: 0.30, glow: 0xffb45e, glowI: 1.05, fog: 470, stars: 0, aurora: 0, exp: 1.08, lamp: 0.35 },
  { d: 2720, az: 34,  el: 6,  sun: 0xff8a54, sunI: 1.1, top: 0x2b2f66, mid: 0x9a6a92, hor: 0xffa070, mist: 0x8a6f93, amb: 0x8478b8, ambI: 0.56, gnd: 0x7c5f88, gndI: 0.30, glow: 0xff6a3c, glowI: 1.15, fog: 420, stars: 0.1, aurora: 0, exp: 1.32, lamp: 0.85 },
  { d: 3000, az: 34,  el: 4,  sun: 0xd46a6a, sunI: 0.0, top: 0x141c46, mid: 0x3c4378, hor: 0xb2718a, mist: 0x4a4a78, amb: 0x5a68a8, ambI: 0.56, gnd: 0x44446c, gndI: 0.28, glow: 0xd45c58, glowI: 0.5, fog: 370, stars: 0.6, aurora: 0.25, exp: 1.45, lamp: 1 },
  { d: 3060, az: -42, el: 30, sun: 0x9fc0ff, sunI: 0.0, top: 0x0f1a40, mid: 0x2c3a6c, hor: 0x7b6a90, mist: 0x3c4670, amb: 0x4f66a8, ambI: 0.55, gnd: 0x3c4468, gndI: 0.27, glow: 0x9a6a80, glowI: 0.25, fog: 360, stars: 0.75, aurora: 0.4, exp: 1.5, lamp: 1 },
  { d: 3350, az: -42, el: 34, sun: 0xa9c8ff, sunI: 0.62, top: 0x060d26, mid: 0x122a52, hor: 0x2c5a78, mist: 0x24405f, amb: 0x3c62a4, ambI: 0.50, gnd: 0x2c426c, gndI: 0.26, glow: 0x9fc4ff, glowI: 0.2, fog: 370, stars: 1, aurora: 1, exp: 1.55, lamp: 1 },
  { d: 4150, az: -46, el: 28, sun: 0xa9c8ff, sunI: 0.62, top: 0x060d28, mid: 0x142a56, hor: 0x35597e, mist: 0x2a4066, amb: 0x3e60a4, ambI: 0.52, gnd: 0x30446e, gndI: 0.26, glow: 0x9fc4ff, glowI: 0.2, fog: 370, stars: 1, aurora: 1, exp: 1.55, lamp: 1 },
  { d: 4400, az: -46, el: 24, sun: 0xa9c0ff, sunI: 0.0, top: 0x0a1534, mid: 0x26406f, hor: 0x9a7f8c, mist: 0x43547f, amb: 0x4f6eb0, ambI: 0.56, gnd: 0x3c4c78, gndI: 0.28, glow: 0xe07850, glowI: 0.4, fog: 390, stars: 0.8, aurora: 0.8, exp: 1.5, lamp: 1 },
  { d: 4440, az: -30, el: 3,  sun: 0xff9058, sunI: 0.0, top: 0x0b1838, mid: 0x2c4876, hor: 0xb88a88, mist: 0x495a86, amb: 0x5472b4, ambI: 0.57, gnd: 0x3f4f7c, gndI: 0.29, glow: 0xf07c4c, glowI: 0.55, fog: 400, stars: 0.7, aurora: 0.7, exp: 1.48, lamp: 1 },
];

const U = <T>(value: T) => ({ value });
export const LIGHTS = 6;

/** Uniforms shared by every material in the world. */
export const env = {
  uTime: U(0),
  uSunDir: U(new THREE.Vector3(0, 1, 0)), uSunCol: U(new THREE.Color()),
  uTop: U(new THREE.Color()), uMid: U(new THREE.Color()), uHor: U(new THREE.Color()), uMist: U(new THREE.Color()),
  uAmb: U(new THREE.Color()), uGnd: U(new THREE.Color()), uGlow: U(new THREE.Color()),
  uFog: U(450), uStars: U(0), uAurora: U(0), uLamp: U(1),
  uPL: U(Array.from({ length: LIGHTS }, () => new THREE.Vector4(0, -9999, 0, 1))),
  uPC: U(Array.from({ length: LIGHTS }, () => new THREE.Color(0, 0, 0))),
  uNoise: U<THREE.Texture | null>(null),
  uTrack: U<THREE.Texture | null>(null), uTrackC: U(new THREE.Vector3(0, 0, 0)),
  uWind: U(1),
};
export const grade = { exposure: 1.2 };

const ca = new THREE.Color(), cb = new THREE.Color();
const mix = (out: THREE.Color, a: number, b: number, t: number, ia = 1, ib = 1) => {
  ca.set(a).multiplyScalar(ia); cb.set(b).multiplyScalar(ib);
  out.copy(ca).lerp(cb, t);
};

export function setTimeOfDay(metres: number) {
  const d = ((metres % DAY_LENGTH) + DAY_LENGTH) % DAY_LENGTH;
  let i = 0;
  while (i < KEYS.length - 1 && KEYS[i + 1].d <= d) i++;
  const a = KEYS[i], b = KEYS[(i + 1) % KEYS.length], bd = i === KEYS.length - 1 ? DAY_LENGTH : b.d;
  const t = clamp((d - a.d) / (bd - a.d)), k = t * t * (3 - 2 * t);
  mix(env.uSunCol.value, a.sun, b.sun, k, a.sunI, b.sunI);
  mix(env.uTop.value, a.top, b.top, k); mix(env.uMid.value, a.mid, b.mid, k);
  mix(env.uHor.value, a.hor, b.hor, k); mix(env.uMist.value, a.mist, b.mist, k);
  mix(env.uAmb.value, a.amb, b.amb, k, a.ambI, b.ambI); mix(env.uGnd.value, a.gnd, b.gnd, k, a.gndI, b.gndI);
  mix(env.uGlow.value, a.glow, b.glow, k, a.glowI, b.glowI);
  const jump = Math.abs(a.az - b.az) > 60; // Sun and moon trade places while both are dark.
  const az = THREE.MathUtils.degToRad(jump ? (k < 0.5 ? a.az : b.az) : lerp(a.az, b.az, k));
  const el = THREE.MathUtils.degToRad(jump ? (k < 0.5 ? a.el : b.el) : lerp(a.el, b.el, k));
  env.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  env.uFog.value = lerp(a.fog, b.fog, k); env.uStars.value = lerp(a.stars, b.stars, k); env.uAurora.value = lerp(a.aurora, b.aurora, k);
  env.uLamp.value = lerp(a.lamp, b.lamp, k);
  grade.exposure = lerp(a.exp, b.exp, k);
}

/** Tiling noise: r = soft fbm, g = second fbm, b = white, a = ridges. */
export function makeNoiseTexture(size = 256): THREE.DataTexture {
  let s = 1234567;
  const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 4294967296;
  const layer = (oct: number, base: number, ridge = false) => {
    const out = new Float32Array(size * size);
    let amp = 1, sum = 0, f = base;
    for (let o = 0; o < oct; o++, f *= 2, amp *= 0.5) {
      const gx = new Float32Array(f * f), gy = new Float32Array(f * f);
      for (let i = 0; i < f * f; i++) { const a = rnd() * 6.283; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const px = (x / size) * f, py = (y / size) * f, xi = Math.floor(px), yi = Math.floor(py), fx = px - xi, fy = py - yi;
        const q = (cx: number, cy: number) => { const j = ((yi + cy) % f) * f + ((xi + cx) % f); return gx[j] * (fx - cx) + gy[j] * (fy - cy); };
        const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
        const n = lerp(lerp(q(0, 0), q(1, 0), u), lerp(q(0, 1), q(1, 1), u), v) * 1.5;
        out[y * size + x] += amp * (ridge ? 1 - Math.abs(n) * 2.2 : n * 0.5 + 0.5);
      }
      sum += amp;
    }
    for (let i = 0; i < out.length; i++) out[i] /= sum;
    return out;
  };
  const r = layer(5, 4), g = layer(4, 8), a = layer(3, 6, true), data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = clamp(r[i]) * 255; data[i * 4 + 1] = clamp(g[i]) * 255; data[i * 4 + 2] = rnd() * 255; data[i * 4 + 3] = clamp(a[i]) * 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
