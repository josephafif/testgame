import * as THREE from 'three';
import { env } from './env';

/**
 * Snow remembers. A 64 m tile of the world around the player is kept as a height texture
 * (wrapping round as you move) and skis, snowballs, hooves and boulders press into it.
 */
export class Tracks {
  static readonly SIZE = 64;
  private rt: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private pos: THREE.BufferAttribute; private dat: THREE.BufferAttribute; private geo = new THREE.BufferGeometry(); private n = 0;
  private wipeZ = 0; private wipeX = 0; private first = true;
  private static MAX = 160;

  constructor(res: number) {
    this.rt = new THREE.WebGLRenderTarget(res, res, { depthBuffer: false, type: THREE.HalfFloatType, format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.pos = new THREE.BufferAttribute(new Float32Array(Tracks.MAX * 4 * 3), 3); this.dat = new THREE.BufferAttribute(new Float32Array(Tracks.MAX * 4 * 3), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage); this.dat.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.pos); this.geo.setAttribute('aD', this.dat);
    const ix: number[] = []; for (let i = 0; i < Tracks.MAX; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); this.geo.setIndex(ix);
    const press = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true,
      vertexShader: `attribute vec3 aD; varying vec3 vD; void main(){ vD = aD; gl_Position = projectionMatrix * vec4(position, 1.0); }`,
      // vD.x runs -1..1 across the groove; vD.y is depth; vD.z = 1 for round dents.
      fragmentShader: `varying vec3 vD; void main(){ float a = 1.0 - smoothstep(0.3, 1.0, abs(vD.x)); gl_FragColor = vec4(vec3(a * vD.y), 1.0); }`,
    });
    const m = new THREE.Mesh(this.geo, press); m.frustumCulled = false; this.scene.add(m);
    env.uTrack.value = this.rt.texture;
  }

  private quad(ax: number, az: number, bx: number, bz: number, w: number, depth: number, w0 = w, depth0 = depth) {
    w += 0.05; w0 += 0.05; // room for a soft edge, or the texels show as a braid
    const S = Tracks.SIZE, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * w, nz = (dx / l) * w, mx = (-dz / l) * w0, mz = (dx / l) * w0;
    const ox = Math.floor(ax / S) * S, oz = Math.floor(az / S) * S;
    // Draw again on the other side when the groove crosses the edge of the tile.
    const xs = [0], zs = [0], lx = ax - ox, lz = az - oz, pad = w + l;
    if (lx < pad) xs.push(S); if (lx > S - pad) xs.push(-S); if (lz < pad) zs.push(S); if (lz > S - pad) zs.push(-S);
    for (const sx of xs) for (const sz of zs) {
      if (this.n >= Tracks.MAX) return;
      const o = this.n++ * 4, P = this.pos, D = this.dat, X = (v: number) => (v - ox + sx) / S, Z = (v: number) => (v - oz + sz) / S;
      P.setXYZ(o, X(ax - mx), Z(az - mz), 0); P.setXYZ(o + 1, X(ax + mx), Z(az + mz), 0); P.setXYZ(o + 2, X(bx + nx), Z(bz + nz), 0); P.setXYZ(o + 3, X(bx - nx), Z(bz - nz), 0);
      D.setXYZ(o, -1, depth0, 0); D.setXYZ(o + 1, 1, depth0, 0); D.setXYZ(o + 2, 1, depth, 0); D.setXYZ(o + 3, -1, depth, 0);
    }
  }
  /** Press a line into the snow; width and depth run from the start values to the end values. */
  groove(ax: number, az: number, bx: number, bz: number, w0: number, w: number, depth0: number, depth: number) { this.quad(ax, az, bx, bz, w, depth, w0, depth0); }
  dent(x: number, z: number, r: number, depth: number) { this.quad(x, z - r, x, z + r, r, depth); this.quad(x, z - r * 0.6, x, z + r * 0.6, r * 0.6, depth * 1.4); }
  reset() { this.first = true; }

  update(ren: THREE.WebGLRenderer, x: number, z: number) {
    env.uTrackC.value.set(x, 0, z);
    const old = ren.getRenderTarget(), ac = ren.autoClear, cc = ren.getClearColor(new THREE.Color()), ca = ren.getClearAlpha(), S = Tracks.SIZE, res = this.rt.width;
    ren.autoClear = false; ren.setClearColor(0, 1); ren.setRenderTarget(this.rt);
    const wipe = (from: number, to: number, horiz: boolean) => {
      const a = Math.floor((from / S) * res), b = Math.ceil((to / S) * res);
      if (b - a >= res) { ren.clear(true, false, false); return; }
      const s = ((a % res) + res) % res, n = b - a, parts = s + n > res ? [[s, res - s], [0, s + n - res]] : [[s, n]];
      ren.setScissorTest(true);
      for (const [p, q] of parts) { horiz ? this.rt.scissor.set(p, 0, q, res) : this.rt.scissor.set(0, p, res, q); this.rt.scissorTest = true; ren.setRenderTarget(this.rt); ren.clear(true, false, false); }
      this.rt.scissorTest = false; ren.setScissorTest(false); ren.setRenderTarget(this.rt);
    };
    const half = S / 2 - 1;
    if (this.first || Math.abs(z - this.wipeZ) > S / 2 || Math.abs(x - this.wipeX) > S / 2) { ren.clear(true, false, false); this.first = false; }
    else {
      if (z < this.wipeZ) wipe(z - half, this.wipeZ - half + 0.1, false); else if (z > this.wipeZ) wipe(this.wipeZ + half - 0.1, z + half, false);
      if (x > this.wipeX) wipe(this.wipeX + half - 0.1, x + half, true); else if (x < this.wipeX) wipe(x - half, this.wipeX - half + 0.1, true);
    }
    this.wipeZ = z; this.wipeX = x;
    if (this.n) { this.pos.needsUpdate = this.dat.needsUpdate = true; this.geo.setDrawRange(0, this.n * 6); ren.render(this.scene, this.cam); this.n = 0; }
    ren.setRenderTarget(old); ren.autoClear = ac; ren.setClearColor(cc, ca);
  }
}
