import * as THREE from 'three';
import { env } from './env';
import { COMMON, HASH } from './glsl';

const SHADOW_V = '#include <common>\n#include <shadowmap_pars_vertex>';
const SHADOW_F = '#include <common>\n#include <packing>\n#include <lights_pars_begin>\n#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>';

/** Uniforms are shared by reference with `env`, so one update lights the whole world. */
const shared = () => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...env });

export function snowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true, uniforms: shared(),
    vertexShader: /* glsl */ `
      ${SHADOW_V}
      attribute vec2 aMix;
      varying vec3 vW, vN; varying vec2 vMix;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vW = worldPosition.xyz; vN = normal; vMix = aMix;
        vec3 transformedNormal = normalMatrix * normal;
        #include <shadowmap_vertex>
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }`,
    fragmentShader: /* glsl */ `
      ${SHADOW_F}
      ${COMMON}
      ${HASH}
      uniform sampler2D uTrack; uniform vec3 uTrackC;
      varying vec3 vW, vN; varying vec2 vMix;

      float drift(vec2 p) {
        // Wind-packed ridges: long across the fall line, short along it.
        return texture2D(uNoise, p * vec2(0.031, 0.083)).r * 0.75 + texture2D(uNoise, p * vec2(0.13, 0.29) + 0.37).g * 0.25;
      }
      void main() {
        vec3 N = normalize(vN);
        vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
        vec2 p = vW.xz;
        float ice = vMix.x;
        float macro = texture2D(uNoise, p * 0.0061).r;

        // Rock shows where the snow cannot hold on.
        float rn = texture2D(uNoise, vec2(p.x + p.y, vW.y * 1.7) * 0.045).r;
        float rock = smoothstep(0.70, 0.56, N.y + (rn - 0.5) * 0.34);
        rock = max(rock, vMix.y);

        // Surface detail, fading with distance.
        float near = exp(-dist * 0.022);
        float e = 0.22;
        float h0 = drift(p), hx = drift(p + vec2(e, 0.0)), hz = drift(p + vec2(0.0, e));
        vec3 dn = vec3(h0 - hx, 0.0, h0 - hz) * (1.75 * near + 0.30) * (1.0 - ice * 0.75);
        float grain = texture2D(uNoise, p * 1.9).b;
        dn.xz += (vec2(grain, texture2D(uNoise, p * 1.9 + 0.5).b) - 0.5) * 0.10 * exp(-dist * 0.09);

        // Ski tracks and craters pressed into the snow.
        float track = 0.0;
        vec2 tc = p / 64.0;
        float inT = smoothstep(30.0, 25.0, max(abs(p.x - uTrackC.x), abs(p.y - uTrackC.z)));
        if (inT > 0.0) {
          float px = 1.0 / 1024.0;
          float t0 = texture2D(uTrack, tc).r, tx = texture2D(uTrack, tc + vec2(px, 0.0)).r, tz = texture2D(uTrack, tc + vec2(0.0, px)).r;
          track = t0 * inT;
          dn.xz += vec2(tx - t0, tz - t0) * 1.35 * inT * (1.0 - ice * 0.6);
        }
        vec3 Ns = normalize(N + dn);

        float shadow = getShadowMask();
        // Snow
        vec3 alb = mix(vec3(0.70, 0.79, 0.92), vec3(0.94, 0.95, 0.97), smoothstep(0.3, 0.7, macro));
        alb *= 1.0 - track * 0.16;
        vec3 L = lightAt(Ns, vW, shadow, 0.22, 1.0 - track * 0.25);
        // Light bleeding through the drifts turns the shaded side blue.
        float back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
        vec3 snow = alb * L + vec3(0.10, 0.26, 0.46) * uAmb * (1.0 - clamp(dot(Ns, uSunDir), 0.0, 1.0)) * 0.35;
        vec3 H = normalize(uSunDir + V);
        float fres = pow(1.0 - max(dot(Ns, V), 0.0), 4.0);
        snow += uSunCol * shadow * (pow(max(dot(Ns, H), 0.0), 22.0) * 0.20 + fres * back * 0.55);

        // Glitter: each cell of snow holds one tiny mirror.
        if (dist < 70.0) {
          float lod = exp2(floor(log2(max(dist * 0.11, 1.0))));
          vec2 g = p * 27.0 / lod, id = floor(g);
          vec3 r = hash23(id);
          vec3 m = normalize(vec3(r.x - 0.5, 0.75, r.y - 0.5));
          float gl = pow(max(dot(m, H), 0.0), 260.0) * step(0.80, r.z) * smoothstep(0.5, 0.12, length(fract(g) - 0.5));
          snow += (uSunCol * shadow * 3.4 + uPC[0] * 0.5 * exp(-dist * 0.2)) * gl * (1.0 - ice);
        }

        // River ice: dark water beneath, snow drifted across, white cracks.
        if (ice > 0.01) {
          float cover = smoothstep(0.42, 0.62, texture2D(uNoise, p * vec2(0.021, 0.012) + 0.2).r + (1.0 - ice) * 0.8 + smoothstep(0.985, 0.93, N.y) * 0.35);
          float crack = smoothstep(0.90, 0.985, texture2D(uNoise, p * 0.035).a) + 0.5 * smoothstep(0.92, 0.99, texture2D(uNoise, p * 0.11 + 0.3).a);
          vec3 deep = mix(vec3(0.035, 0.16, 0.25), vec3(0.16, 0.42, 0.52), texture2D(uNoise, p * 0.05).g);
          vec3 Ni = normalize(N + dn * 0.25);
          float f = 0.05 + 0.95 * pow(1.0 - max(dot(Ni, V), 0.0), 5.0);
          vec3 R = reflect(-V, Ni); R.y = abs(R.y);
          vec3 iceC = deep * lightAt(Ni, vW, shadow, 0.3, 1.0) * 1.5 + skyBase(R) * f * 0.9 + uSunCol * shadow * pow(max(dot(Ni, H), 0.0), 260.0) * 3.0;
          iceC = mix(iceC, snow * vec3(0.86, 0.95, 1.0), clamp(crack, 0.0, 1.0) * 0.6 + track * 0.4);
          snow = mix(iceC, snow, clamp(cover, 0.0, 1.0));
        }

        if (rock > 0.01) {
          float strata = texture2D(uNoise, vec2(vW.y * 0.09 + macro * 0.5, (p.x + p.y) * 0.006)).r;
          float fine = texture2D(uNoise, vec2(p.x + p.y, vW.y) * 0.16).g;
          vec3 rc = mix(vec3(0.105, 0.115, 0.15), vec3(0.30, 0.29, 0.31), strata) * (0.62 + fine * 0.75);
          rc = mix(rc, vec3(0.20, 0.42, 0.56), ice * 0.55);
          vec3 Nr = normalize(N + (vec3(fine, strata, rn) - 0.5) * 0.9);
          vec3 rl = rc * lightAt(Nr, vW, shadow, 0.05, 0.85);
          float led = smoothstep(0.55, 0.72, fine * 0.6 + strata * 0.5 + (N.y - 0.4) * 0.5);
          snow = mix(snow, mix(rl, snow, led * 0.75), rock);
        }
        gl_FragColor = vec4(fogged(snow, vW), 1.0);
      }`,
  });
}

export interface PropOpts { sway?: boolean; side?: THREE.Side; rim?: number; snow?: number; transparent?: boolean; ghost?: boolean; cover?: boolean }

/**
 * Everything that is not snow. Geometry carries colour, plus aX = (glow, snow cover).
 */
export function propMaterial(o: PropOpts = {}): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    lights: true, side: o.side ?? THREE.FrontSide,
    transparent: !!o.ghost, depthWrite: !o.ghost,
    uniforms: { ...shared(), uRim: { value: o.rim ?? 0.35 }, uSnow: { value: o.snow ?? 1 }, uGlowK: { value: 1 }, uFlash: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uAlpha: { value: 1 } },
    defines: { ...(o.sway ? { SWAY: 1 } : {}), ...(o.ghost ? { GHOST: 1 } : {}) },
    vertexShader: /* glsl */ `
      ${SHADOW_V}
      uniform float uTime;
      attribute vec3 color; attribute vec2 aX;
      varying vec3 vW, vN, vC, vO; varying vec2 vX; varying float vI;
      void main() {
        vI = 0.0;
        vec4 lp = vec4(position, 1.0); vec3 n = normal;
        vO = position;
        #ifdef USE_INSTANCING
          vI = 1.0;
          mat3 im = mat3(instanceMatrix);
          lp = instanceMatrix * lp;
          n = normalize(im * n);
        #endif
        vec4 worldPosition = modelMatrix * lp;
        #ifdef SWAY
          float k = position.y * position.y * 0.0032;
          float ph = uTime * 1.7 + worldPosition.x * 0.13 + worldPosition.z * 0.09;
          worldPosition.x += (sin(ph) + 0.5 * sin(ph * 2.3 + position.y)) * k;
          worldPosition.z += cos(ph * 0.8) * k * 0.7;
        #endif
        vW = worldPosition.xyz; vC = color; vX = aX;
        vec3 transformedNormal = normalMatrix * n;
        vN = normalize(mat3(modelMatrix) * n);
        #include <shadowmap_vertex>
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }`,
    fragmentShader: /* glsl */ `
      ${SHADOW_F}
      ${COMMON}
      uniform float uRim, uSnow, uGlowK, uFlash, uAlpha; uniform vec3 uTint;
      varying vec3 vW, vN, vC, vO; varying vec2 vX; varying float vI;
      void main() {
        // Scenery that brushes the lens dissolves, so the skier is never hidden.
        if (vI > 0.5) { float q = smoothstep(1.6, 5.2, length(cameraPosition - vW)); if (q < 0.995 && q <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard; }
        vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vW);
        #ifdef GHOST
          float fr = pow(1.0 - abs(dot(N, V)), 1.6);
          gl_FragColor = vec4(vec3(0.55, 0.85, 1.0) * (0.25 + fr * 1.1), (0.10 + fr * 0.55) * uAlpha);
          return;
        #endif
        float nz = texture2D(uNoise, vO.xz * 0.21 + vO.y * 0.13).r;
        float s = smoothstep(0.40, 0.66, N.y + (nz - 0.5) * 0.55) * vX.y * uSnow;
        vec3 alb = mix(vC * uTint, vec3(0.90, 0.93, 0.975), s);
        float shadow = getShadowMask();
        vec3 c = alb * lightAt(N, vW, shadow, mix(0.12, 0.25, s), 1.0);
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        float back = max(dot(-V, uSunDir), 0.0);
        c += (uSunCol * shadow * back * 0.9 + uAmb * 0.35) * rim * uRim * (0.35 + alb);
        c += vC * vX.x * uGlowK * 2.6;
        c += uFlash * vec3(1.0, 0.75, 0.4);
        gl_FragColor = vec4(fogged(c, vW), 1.0);
      }`,
  });
  return m;
}
