import * as THREE from 'three';
import { env } from './env';
import { COMMON } from './glsl';

/** Snow in the air: spray, powder, embers and smoke, all from one pool. */
export class Particles {
  private n: number; private head = 0;
  private p: Float32Array; private v: Float32Array; private a: Float32Array; // a = size, life, max, kind
  private iPos: THREE.InstancedBufferAttribute; private iDat: THREE.InstancedBufferAttribute; private iCol: THREE.InstancedBufferAttribute;
  private grow: Float32Array; private grav: Float32Array; private drag: Float32Array;
  readonly mesh: THREE.Mesh;
  constructor(max: number) {
    this.n = max; this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.a = new Float32Array(max * 4);
    this.grow = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iPos = new THREE.InstancedBufferAttribute(this.p, 3); this.iDat = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    for (const q of [this.iPos, this.iDat, this.iCol]) q.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos); g.setAttribute('iDat', this.iDat); g.setAttribute('iCol', this.iCol); g.instanceCount = max;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...env }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec3 iPos; attribute vec4 iDat, iCol; varying vec2 vU; varying vec4 vC; varying vec3 vW; varying float vS, vK;
        void main() {
          vU = position.xy; vC = iCol; vS = iDat.y; vK = iDat.z;
          float c = cos(iDat.w), s = sin(iDat.w); vec2 q = mat2(c, -s, s, c) * position.xy;
          vec4 mv = viewMatrix * vec4(iPos, 1.0); mv.xy += q * iDat.x; vW = iPos;
          // A puff that drifts into the lens thins out instead of whiting out the picture.
          vC.a *= smoothstep(0.6, 1.0, length(mv.xyz) / (iDat.x * 2.4 + 1.2)); gl_Position = iDat.x <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${COMMON}
        varying vec2 vU; varying vec4 vC; varying vec3 vW; varying float vS, vK;
        void main() {
          float r = length(vU); if (r > 1.0) discard;
          if (vK > 0.5) { float g = pow(1.0 - r, 2.2); gl_FragColor = vec4(vC.rgb * g * vC.a, 0.0); return; }
          // A lit puff: fake a sphere, and eat its edges with noise.
          float nz = texture2D(uNoise, vU * 0.13 + vec2(vS * 7.0, vS * 3.0)).r;
          float a = smoothstep(1.0, 0.25, r + (nz - 0.5) * 1.1) * vC.a;
          vec3 V = normalize(cameraPosition - vW), R = normalize(cross(vec3(0.0, 1.0, 0.0), V)), U = cross(V, R);
          vec3 N = normalize(R * vU.x + U * vU.y + V * sqrt(max(0.0, 1.0 - r * r)) + (nz - 0.5) * 0.6);
          // Powder glows with the light that has bounced around inside it, so it is never darker than the slope.
          N = normalize(N * 0.42 + vec3(0.0, 0.75, 0.0) + uSunDir * 0.5);
          float back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
          vec3 c = vC.rgb * (lightAt(N, vW, 0.95, 0.5, 1.05) + uSunCol * back * 0.35);
          gl_FragColor = vec4(fogged(c, vW) * a, a);
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, o: { grow?: number; g?: number; drag?: number; kind?: number; r?: number; gr?: number; b?: number; a?: number } = {}) {
    const i = this.head; this.head = (this.head + 1) % this.n;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.a[i * 4] = size; this.a[i * 4 + 1] = life; this.a[i * 4 + 2] = life; this.a[i * 4 + 3] = o.a ?? 0.8;
    this.grow[i] = o.grow ?? 1; this.grav[i] = o.g ?? 6; this.drag[i] = o.drag ?? 1.2;
    this.iCol.setXYZW(i, o.r ?? 0.93, o.gr ?? 0.96, o.b ?? 1, 0); this.iDat.setXYZW(i, size, Math.random(), o.kind ?? 0, Math.random() * 6.28);
  }
  update(dt: number) {
    const { p, v, a } = this;
    for (let i = 0; i < this.n; i++) {
      const L = a[i * 4 + 1]; if (L <= 0) continue;
      const l = L - dt; a[i * 4 + 1] = l;
      if (l <= 0) { this.iDat.setX(i, 0); continue; }
      const f = Math.exp(-this.drag[i] * dt); v[i * 3] *= f; v[i * 3 + 1] = v[i * 3 + 1] * f - this.grav[i] * dt; v[i * 3 + 2] *= f;
      p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
      const k = 1 - l / a[i * 4 + 2]; this.iDat.setX(i, a[i * 4] * (1 + this.grow[i] * k)); this.iCol.setW(i, a[i * 4 + 3] * Math.min(1, k * 14) * (1 - k * k));
    }
    this.iPos.needsUpdate = this.iDat.needsUpdate = this.iCol.needsUpdate = true;
  }
  clear() { this.a.fill(0); for (let i = 0; i < this.n; i++) this.iDat.setX(i, 0); this.iDat.needsUpdate = true; }
}

/** Falling snow that stretches into streaks with speed. Lives entirely on the GPU. */
export class Snowfall {
  readonly mesh: THREE.Mesh; private mat: THREE.ShaderMaterial; private off = new THREE.Vector3();
  constructor(count: number) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const s = new Float32Array(count * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('iS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = count;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...env, uVel: { value: new THREE.Vector3() }, uOff: { value: this.off }, uAmt: { value: 1 } }, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        uniform vec3 uVel, uOff; uniform float uAmt; attribute vec4 iS; varying float vA; varying vec2 vU;
        void main() {
          vec3 B = vec3(34.0, 20.0, 40.0);
          vec3 w = mod(iS.xyz * B - uOff + vec3(sin(uOff.y * 0.4 + iS.w * 40.0) * 0.6, 0.0, 0.0) - cameraPosition, B) - B * 0.5;
          vec3 p = cameraPosition + w;
          vec3 streak = uVel * 0.011;
          vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(p + streak, 1.0);
          vec2 d = b.xy - a.xy; float l = length(d); vec2 dir = l > 0.0001 ? d / l : vec2(0.0, 1.0), nrm = vec2(-dir.y, dir.x);
          float sz = mix(0.012, 0.034, iS.w * iS.w);
          vec4 q = mix(a, b, position.y); q.xy += nrm * position.x * sz + dir * (position.y - 0.5) * sz * 2.0;
          vU = vec2(position.x, position.y * 2.0 - 1.0);
          vA = smoothstep(1.2, 3.5, -a.z) * smoothstep(20.0, 10.0, length(w)) * step(iS.y, uAmt) / (1.0 + l * 1.6);
          gl_Position = projectionMatrix * q;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunCol, uAmb; varying float vA; varying vec2 vU;
        void main() { float a = (1.0 - smoothstep(0.3, 1.0, abs(vU.x))) * (1.0 - smoothstep(0.5, 1.0, abs(vU.y))) * vA; gl_FragColor = vec4((uSunCol * 0.6 + uAmb * 1.3), a * 0.85); }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  update(dt: number, vel: { x: number; y: number; z: number }, amount: number) {
    this.off.y += 2.1 * dt; this.off.x += 0.7 * dt;
    (this.mat.uniforms.uVel.value as THREE.Vector3).set(vel.x, vel.y + 2.1, vel.z); this.mat.uniforms.uAmt.value = amount;
  }
}
