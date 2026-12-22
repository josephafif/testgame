import * as THREE from 'three';
import { env } from './env';
import { COMMON, HASH } from './glsl';

/** Sky, sun, stars, northern lights and the mountains beyond the mountain. */
export class Sky {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  constructor(steps: number) {
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: { ...env, uDrift: { value: 0 } }, defines: { STEPS: steps },
      vertexShader: /* glsl */ `varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */ `
        ${COMMON}
        ${HASH}
        uniform float uDrift;
        varying vec3 vD;

        // A chain of overlapping peaks. Returns height above this pixel, offset from the summit
        // line, and an id for the peak that stands in front.
        vec3 peaks(float x, float y, float n, float seed) {
          float i0 = floor(x), front = -1.0; vec3 best = vec3(-1.0, 0.0, 0.0);
          for (int j = -2; j <= 2; j++) {
            float i = i0 + float(j), id = mod(i, n); vec3 r = hash23(vec2(id + 0.5, seed)); vec3 r2 = hash23(vec2(id + 7.5, seed + 3.0));
            float dx = x - (i + 0.5 + (r.x - 0.5) * 0.8), h = 0.38 + 0.62 * r.y * r.y;
            float rough = (texture2D(uNoise, vec2(x * 0.36, r.z)).a - 0.5) * 0.20 + (texture2D(uNoise, vec2(x * 1.4, r.z + 0.4)).r - 0.5) * 0.09;
            float up = h - abs(dx) * mix(0.62, 1.0, dx > 0.0 ? r2.x : r2.y) + rough * min(1.0, abs(dx) * 3.0) - y;
            if (up > 0.0 && r.z > front) { front = r.z; best = vec3(up, dx, id + seed * 0.37); }
          }
          return best;
        }
        vec3 aurora(vec3 d) {
          vec3 acc = vec3(0.0);
          float j = hash21(gl_FragCoord.xy) ;
          for (int i = 0; i < STEPS; i++) {
            float f = (float(i) + j) / float(STEPS);
            float h = 1.0 + f * 1.5;                      // height through the curtain
            vec2 p = d.xz / (d.y + 0.16) * h;
            float w = texture2D(uNoise, p * 0.022 + vec2(uTime * 0.0016, 0.0)).r;
            vec2 q = p * vec2(0.055, 0.016) + w * 0.42 + vec2(uTime * 0.0021, uTime * 0.0007);
            float n = texture2D(uNoise, q).r;
            float band = pow(clamp(1.0 - abs(n - 0.5) * 13.0, 0.0, 1.0), 2.0);
            band *= 0.55 + 0.75 * texture2D(uNoise, p * vec2(0.34, 0.03) + uTime * 0.004).g;
            vec3 col = mix(vec3(0.10, 0.95, 0.52), mix(vec3(0.10, 0.50, 0.75), vec3(0.62, 0.20, 0.72), smoothstep(0.45, 1.0, f)), smoothstep(0.08, 0.7, f));
            acc += col * band * exp(-f * 2.2) * smoothstep(0.0, 0.06, f);
          }
          return acc * (5.2 / float(STEPS));
        }
        void main() {
          vec3 d = normalize(vD);
          vec3 c = skyBase(d);
          float s = max(dot(d, uSunDir), 0.0);

          if (uStars > 0.01 && d.y > 0.0) {
            vec2 g = d.xz / (1.0 + d.y) * 150.0; vec2 id = floor(g); vec3 r = hash23(id);
            float tw = 0.65 + 0.35 * sin(uTime * (1.0 + r.x * 3.0) + r.y * 6.28);
            float st = smoothstep(0.32 * r.y + 0.05, 0.0, length(fract(g) - 0.5 - (r.xy - 0.5) * 0.5)) * step(0.90, r.z);
            c += st * tw * uStars * smoothstep(0.02, 0.3, d.y) * mix(vec3(1.0, 0.86, 0.7), vec3(0.75, 0.88, 1.0), r.x) * 1.5;
          }
          if (uAurora > 0.01 && d.y > -0.02) c += aurora(vec3(d.x, max(d.y, 0.0), d.z)) * uAurora * smoothstep(0.0, 0.2, d.y);

          // High thin cloud, lit from below at dawn and dusk.
          if (d.y > 0.0) {
            vec2 cp = d.xz / (d.y + 0.22);
            float cl = texture2D(uNoise, cp * vec2(0.055, 0.13) + uTime * 0.0006).r * 0.65 + texture2D(uNoise, cp * vec2(0.17, 0.36) - uTime * 0.0009).g * 0.35;
            cl = smoothstep(0.52, 0.80, cl) * smoothstep(0.02, 0.16, d.y) * smoothstep(0.9, 0.3, d.y);
            vec3 cc = mix(uHor, uSunCol, 0.35) * 0.9 + uGlow * pow(s, 5.0) * 0.8 + uAmb * 0.15;
            c = mix(c, cc, cl * 0.62 * (1.0 - uStars * 0.75));
          }
          // Sun or moon.
          float moon = step(0.5, uStars);
          float disc = smoothstep(mix(0.99955, 0.99965, moon), mix(0.99985, 0.99975, moon), dot(d, uSunDir));
          c += (uSunCol * mix(9.0, 5.0, moon)) * disc * smoothstep(-0.01, 0.02, d.y);

          // Range behind range, each sinking into the mist of the valley.
          float az = atan(d.x, -d.z) / 6.2831853 + 0.5;
          vec2 circ = normalize(d.xz + 1e-5);
          float toSun = pow(max(dot(circ, normalize(uSunDir.xz)), 0.0), 6.0);
          for (int i = 0; i < 3; i++) {
            float k = float(i), n = 13.0 + k * 6.0, amp = 0.165 - k * 0.022, base = -0.035 - k * 0.052;
            float a2 = fract(az + uDrift * (0.004 + k * 0.007));
            vec3 pk = peaks(a2 * n, (d.y - base) / amp, n, 3.0 + k * 7.0);
            if (pk.x <= 0.0) continue;
            float edge = smoothstep(0.0, 0.012, pk.x), down = pk.x;
            // Which flank the sun is on is a matter for the whole mountain, or light would split along a line.
            float sunSide = clamp(sin(atan(uSunDir.x, -uSunDir.z) - (az - pk.y / n - 0.5) * 6.2831853) * 6.0, -1.0, 1.0);
            // The ridge line wanders on its way down and splits light from shade.
            vec2 face = vec2(a2 * n, d.y / amp);
            float wander = (texture2D(uNoise, vec2(face.y * 0.31 + pk.z * 0.17, pk.z * 0.13)).r - 0.5) * 1.3 * min(down, 0.8);
            float rib = texture2D(uNoise, vec2(pk.y * 0.62 + pk.z * 0.3, face.y * 0.16)).a - 0.5;
            float lit = smoothstep(-0.06, 0.08, (pk.y + wander) * sunSide + rib * 0.55 * smoothstep(0.03, 0.4, down));
            float bare = smoothstep(0.56, 0.72, texture2D(uNoise, face * vec2(0.9, 0.42) + 0.3 * k).g + rib * 0.35 - down * 0.06);
            float woods = smoothstep(0.42, 0.62, down + (texture2D(uNoise, face * vec2(1.7, 0.7)).g - 0.5) * 0.55);
            vec3 light = uAmb * 0.85 + uSunCol * lit * 0.80 + uGnd * 0.3;
            vec3 col = mix(vec3(0.86, 0.91, 0.98), vec3(0.20, 0.22, 0.29), bare * 0.7) * light;
            col = mix(col, vec3(0.08, 0.12, 0.15) * light * 1.6, woods * 0.8);
            vec3 air = skyBase(normalize(vec3(d.x, 0.03, d.z)));
            col = mix(col, air, 0.62 - k * 0.17);
            col = mix(col, uMist + uGlow * toSun * 0.2, smoothstep(0.15, 1.05, down));
            c = mix(c, col, edge);
          }
          // Wooded hills closest to us, with a fringe of treetops.
          for (int i = 0; i < 3; i++) {
            float k = float(i); vec2 q = circ * (0.42 + k * 0.16) + vec2(uDrift * (0.05 + 0.06 * k), k * 0.31);
            float hill = texture2D(uNoise, q).r, swell = texture2D(uNoise, circ * 0.17 + k * 0.23).g;
            float ground = -0.135 - k * 0.055 + (hill - 0.5) * 0.17 + (swell - 0.5) * 0.10;
            float tree = texture2D(uNoise, vec2(az * 38.0, k * 0.4 + 0.1)).a * 0.6 + texture2D(uNoise, vec2(az * 97.0, k * 0.3)).g * 0.4;
            float hgt = ground + tree * 0.009, edge = smoothstep(hgt + 0.0012, hgt - 0.0012, d.y); if (edge <= 0.0) continue;
            float down = max(ground + 0.004 - d.y, 0.0) / 0.10;
            float open_ = smoothstep(0.54, 0.66, texture2D(uNoise, vec2(az * 7.0 + k * 0.3, d.y * 2.6)).r);
            vec3 col = mix(vec3(0.10, 0.155, 0.17) * (uAmb * 1.2 + uSunCol * 0.35), vec3(0.7, 0.78, 0.88) * (uAmb + uSunCol * 0.4), open_ * 0.45);
            col = mix(col, uMist, 0.52 - k * 0.10);
            col = mix(col, uMist + uGlow * toSun * 0.2, smoothstep(0.0, 1.0, down));
            c = mix(c, col, edge);
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 3), this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
  }
  update(d: number) { this.mat.uniforms.uDrift.value = d * 0.00012; }
}
