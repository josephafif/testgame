import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/math';
import { Course, ROW, type Obj, type ObjType, type Platform, type Rail } from '../world/course';
import { env, LIGHTS } from './env';
import * as G from './geo';
import { Builder } from './geo';
import { propMaterial, snowMaterial } from './materials';

const CHUNK = 40, ROWS = CHUNK / ROW, BEHIND = 70;
const COLS: number[] = (() => {
  const h = [0]; let u = 0, s = 1.2;
  while (u < 260) { if (u > 26) s *= 1.13; u += s; h.push(u); }
  return [...h.slice(1).reverse().map((q) => -q), ...h];
})();
const NC = COLS.length;

class Chunk {
  readonly mesh: THREE.Mesh; ix = -999; private pos: THREE.BufferAttribute; private nor: THREE.BufferAttribute; private mix: THREE.BufferAttribute;
  private static tmp = new Float64Array((ROWS + 3) * (NC + 2) * 3);
  constructor(mat: THREE.Material, index: THREE.BufferAttribute) {
    const n = (ROWS + 1) * NC, g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.mix = new THREE.BufferAttribute(new Float32Array(n * 2), 2);
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('aMix', this.mix); g.setIndex(index);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.receiveShadow = true; this.mesh.visible = false;
  }
  build(c: Course, ix: number) {
    this.ix = ix;
    const d0 = ix * CHUNK, T = Chunk.tmp, W = NC + 2, ox = c.center(d0), oy = c.terrain(ox, d0);
    for (let r = -1; r <= ROWS + 1; r++) {
      const d = d0 + r * ROW, cx = c.center(d), ch = c.chasmNear(d, 24);
      for (let k = -1; k <= NC; k++) {
        const u = k < 0 ? COLS[0] - 8 : k >= NC ? COLS[NC - 1] + 8 : COLS[k], x = cx + u;
        // Bend the rows along the ragged edge of a chasm, so the edge stays crisp.
        let dd = d;
        if (ch) { const m = d < ch.d0 ? ch.d0 - d : d > ch.d0 + ch.w ? d - ch.d0 - ch.w : 0; dd = d + c.chasmWobble(x) * smoothstep(24, 8, m); }
        const o = ((r + 1) * W + k + 1) * 3; T[o] = x - ox; T[o + 1] = c.terrain(x, dd) - oy; T[o + 2] = -(dd - d0);
      }
    }
    const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array, M = this.mix.array as Float32Array;
    let lo = 1e9, hi = -1e9;
    for (let r = 0; r <= ROWS; r++) {
      const d = d0 + r * ROW, ice = c.ice(d), hw = c.halfWidth(d);
      for (let k = 0; k < NC; k++) {
        const v = r * NC + k, o = ((r + 1) * W + k + 1) * 3, l = o - 3, q = o + 3, a = o - W * 3, b = o + W * 3;
        P[v * 3] = T[o]; P[v * 3 + 1] = T[o + 1]; P[v * 3 + 2] = T[o + 2]; lo = Math.min(lo, T[o + 1]); hi = Math.max(hi, T[o + 1]);
        const ux = T[q] - T[l], uy = T[q + 1] - T[l + 1], uz = T[q + 2] - T[l + 2], vx = T[b] - T[a], vy = T[b + 1] - T[a + 1], vz = T[b + 2] - T[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz) || 1;
        N[v * 3] = nx / L; N[v * 3 + 1] = ny / L; N[v * 3 + 2] = nz / L;
        M[v * 2] = ice * smoothstep(hw + 7, hw - 1, Math.abs(COLS[k])); M[v * 2 + 1] = 0;
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = this.mix.needsUpdate = true;
    this.mesh.position.set(ox, oy, -d0); this.mesh.visible = true;
    const s = (this.mesh.geometry.boundingSphere ??= new THREE.Sphere()); s.center.set(0, (lo + hi) / 2, -CHUNK / 2); s.radius = Math.hypot(290, (hi - lo) / 2, CHUNK / 2);
  }
}

/** Models by distance: `near` in full, `mid` simplified, `far` a hint without a shadow. */
interface Kind { near: THREE.InstancedMesh[]; mid?: THREE.InstancedMesh[]; far?: THREE.InstancedMesh[]; dynamic?: boolean }
const every = (k: Kind) => [...k.near, ...(k.mid ?? []), ...(k.far ?? [])];

/** Billboards that glow: sparks, flames and lantern halos. */
class Glows {
  readonly mesh: THREE.Mesh; readonly pos: THREE.InstancedBufferAttribute; readonly dat: THREE.InstancedBufferAttribute; private g = new THREE.InstancedBufferGeometry();
  constructor(readonly max: number) {
    const g = this.g; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.dat = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    g.setAttribute('iPos', this.pos); g.setAttribute('iDat', this.dat); // iDat: r g b kind
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...env }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        uniform float uTime; attribute vec4 iPos, iDat; varying vec2 vU; varying vec4 vD; varying float vF;
        void main() {
          vU = position.xy; vD = iDat; float ph = iPos.x * 1.3 + iPos.z * 0.7; vec3 p = iPos.xyz; float s = iPos.w;
          if (iDat.w < 0.5) { p.y += sin(uTime * 2.6 + ph) * 0.12; s *= 1.0 + 0.12 * sin(uTime * 7.0 + ph * 2.0); }
          vec4 mv = viewMatrix * vec4(p, 1.0); float dist = length(mv.xyz);
          s *= 1.0 + dist * 0.006; mv.xy += position.xy * s; vF = smoothstep(420.0, 90.0, dist);
          mv.z += 0.35;
          gl_Position = iPos.w <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform sampler2D uNoise; varying vec2 vU; varying vec4 vD; varying float vF;
        void main() {
          float r = length(vU); vec3 c = vec3(0.0); float a = 0.0;
          if (vD.w < 0.5) { // spark: a hot core with four soft rays
            float core = smoothstep(0.24, 0.10, r), halo = pow(max(0.0, 1.0 - r), 3.0);
            float ray = max(0.0, 1.0 - abs(vU.x) * 14.0) * max(0.0, 1.0 - abs(vU.y) * 1.2) + max(0.0, 1.0 - abs(vU.y) * 14.0) * max(0.0, 1.0 - abs(vU.x) * 1.2);
            c = vD.rgb * (halo * 0.55 + ray * 0.45) + mix(vD.rgb, vec3(1.0, 0.95, 0.8), 0.6) * core * 1.7; a = max(core, halo * 0.35);
          } else if (vD.w < 1.5) { // flame
            vec2 q = vU; q.y = q.y * 0.5 + 0.5; float n = texture2D(uNoise, vec2(q.x * 0.10 + vD.r, q.y * 0.12 - uTime * 0.42)).r - 0.5;
            float w = mix(0.46, 0.02, pow(q.y, 0.85)); float f = smoothstep(w, w * 0.25, abs(q.x + n * q.y * 1.1)) * smoothstep(0.0, 0.08, q.y) * smoothstep(1.0, 0.7, q.y);
            c = mix(vec3(1.0, 0.34, 0.06), vec3(1.0, 0.86, 0.46), f * (1.0 - q.y)) * f * 3.0 + vec3(1.0, 0.5, 0.16) * pow(max(0.0, 1.0 - r), 3.0) * 0.5; a = 0.0;
          } else { c = vD.rgb * pow(max(0.0, 1.0 - r), 2.6); a = 0.0; }
          gl_FragColor = vec4(c * vF, a * vF);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  n = 0;
  begin() { this.n = 0; }
  add(x: number, y: number, z: number, s: number, r: number, g: number, b: number, kind: number) { if (this.n >= this.max) return -1; this.pos.setXYZW(this.n, x, y, z, s); this.dat.setXYZW(this.n, r, g, b, kind); return this.n++; }
  end() { this.g.instanceCount = this.n; this.pos.needsUpdate = this.dat.needsUpdate = true; }
}

/** Turns the course into things you can see, a window at a time. */
export class World {
  readonly group = new THREE.Group();
  private snow = snowMaterial(); private prop = propMaterial(); private propSway = propMaterial({ sway: true, side: THREE.DoubleSide, rim: 0.5 });
  private free: Chunk[] = []; private live = new Map<number, Chunk>(); private index: THREE.BufferAttribute;
  private kinds = new Map<ObjType, Kind>(); private lastFill = 1e9; private built = new Map<number, THREE.Object3D[]>();
  private glow = new Glows(900); private sparkIx = new Map<number, number>(); private flags: THREE.Mesh;
  private boulders: THREE.Mesh[] = []; private shadowsB: THREE.Mesh[] = [];
  private shake = new Map<number, { o: Obj; t: number; mesh: THREE.InstancedMesh; i: number }>(); private where = new Map<number, { mesh: THREE.InstancedMesh; i: number }>();
  course!: Course;
  private lamps: { x: number; y: number; z: number; r: number; g: number; b: number; R: number; lamp: boolean }[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new THREE.Vector3(); private s = new THREE.Vector3();

  constructor(readonly ahead: number, dense: boolean) {
    const ix: number[] = [];
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < NC - 1; k++) { const a = r * NC + k, b = a + 1, c = a + NC, d = c + 1; if ((r + k) % 2) ix.push(a, b, c, b, d, c); else ix.push(a, b, d, a, d, c); }
    this.index = new THREE.BufferAttribute(new Uint16Array(ix), 1);
    const inst = (g: THREE.BufferGeometry, n: number, mat: THREE.Material = this.prop, cast = true) => { const o = new THREE.InstancedMesh(g, mat, n); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; o.count = 0; this.group.add(o); return o; };
    const k = dense ? 1 : 0.6, S = this.propSway;
    this.kinds.set('spruce', { near: [11, 22, 33].map((q) => inst(G.spruce(q, 0), 140, S)), mid: [11, 22].map((q) => inst(G.spruce(q, 1), 620, S)), far: [inst(G.spruce(1, 2), Math.round(2600 * k), S, false)] });
    this.kinds.set('pine', { near: [4, 9].map((q) => inst(G.pine(q, 0), 90, S)), mid: [inst(G.pine(4, 1), 420, S)], far: [inst(G.pine(1, 2), Math.round(1300 * k), S, false)] });
    this.kinds.set('birch', { near: [3, 7].map((q) => inst(G.birch(q, 0), 70, S)), mid: [inst(G.birch(3, 1), 260, S)], far: [inst(G.birch(3, 2), 700, S, false)] });
    this.kinds.set('snag', { near: [inst(G.snag(6), 120)] });
    this.kinds.set('rock', { near: [1, 2, 3].map((q) => inst(G.rock(q, 2), 110)), mid: [inst(G.rock(1, 1), 260)], far: [inst(G.rock(1, 0), 500, this.prop, false)] });
    this.kinds.set('icicle', { near: [inst(G.icicle(), 80)] });
    this.kinds.set('cabin', { near: [G.cabin(), G.cabin(0xb98a35), G.cabin(0x4a3a34)].map((g) => inst(g, 40)) });
    for (const [t, g, n] of [['snowman', G.snowman(), 80], ['torch', G.torch(), 160], ['cairn', G.cairn(), 30], ['rune', G.rune(), 30], ['lantern', G.lanternPost(), 80], ['woodpile', G.woodpile(), 40], ['arch', G.arch(), 12]] as const) this.kinds.set(t, { near: [inst(g, n)] });
    this.kinds.set('mushroom', { near: [inst(G.mushroom(), 60)], mid: [inst(G.mushroom(1), 160, this.prop, false)] });
    this.kinds.set('deer', { near: [inst(G.deer(), 60)], dynamic: true });
    this.flags = new THREE.Mesh(G.flag(), this.prop); this.flags.visible = false; this.group.add(this.flags, this.glow.mesh);
    const bg = G.boulder();
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(bg, this.prop); b.castShadow = true; b.visible = false; this.group.add(b); this.boulders.push(b);
      const sh = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0a1024, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); sh.visible = false; sh.renderOrder = 2; this.group.add(sh); this.shadowsB.push(sh);
    }
  }

  reset(c: Course, record: number) {
    this.course = c;
    for (const q of this.live.values()) { q.mesh.visible = false; this.free.push(q); } this.live.clear();
    for (const l of this.built.values()) this.drop(l); this.built.clear();
    this.lastFill = 1e9; this.shake.clear(); this.record = record; this.flags.visible = false;
    this.update(0, 0, true);
  }
  private record = 0;
  private drop(l: THREE.Object3D[]) { for (const o of l) { this.group.remove(o); (o as THREE.Mesh).geometry?.dispose(); } }

  update(d: number, dt: number, all = false) {
    const a = Math.floor((d - BEHIND) / CHUNK), b = Math.floor((d + this.ahead) / CHUNK);
    for (const [k, q] of this.live) if (k < a || k > b) { q.mesh.visible = false; this.free.push(q); this.live.delete(k); }
    for (let k = a; k <= b; k++) {
      if (this.live.has(k) || (k + 1) * CHUNK + 4 > this.course.end) continue;
      let q = this.free.pop(); if (!q) { q = new Chunk(this.snow, this.index); this.group.add(q.mesh); }
      q.build(this.course, k); this.live.set(k, q);
      if (!all) break; // One per frame is plenty.
    }
    const bk = Course.bucket(d);
    if (bk !== this.lastFill) {
      this.lastFill = bk; this.fill(bk); this.structures(bk); this.course.trim(d - 220);
      if (this.record > 300 && !this.flags.visible && this.record < this.course.end - 10 && this.record > d - 20) { const x = this.course.laneX(this.record) + 4.5; this.flags.position.set(x, this.course.terrain(x, this.record), -this.record); this.flags.visible = true; }
    }
    this.animate(d, dt);
  }

  private place(o: Obj, mesh: THREE.InstancedMesh, i: number, wob = 0) {
    const f = o.type === 'rock' ? 0.8 + ((o.v * 7) % 1) * 0.5 : 1;
    this.e.set(wob, o.rot, wob * 0.7); this.q.setFromEuler(this.e); this.p.set(o.x, o.y, o.z); this.s.set(o.s, o.s * f, o.s);
    mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
  }

  private fill(bk: number) {
    for (const k of this.kinds.values()) for (const q of every(k)) q.count = 0;
    this.glow.begin(); this.sparkIx.clear(); this.lamps.length = 0; this.where.clear();
    const c = this.course, last = bk + Math.ceil(this.ahead / Course.BUCKET);
    for (let b = bk - 3; b <= last; b++) {
      const ahead = b - bk, cx = c.center((b + 0.5) * Course.BUCKET), reach = 55 + Math.max(0, ahead) * Course.BUCKET * 2.4;
      for (const o of c.objectsIn(b)) {
        if (o.gone) continue;
        const k = this.kinds.get(o.type); if (!k) continue;
        const off = Math.abs(o.x - cx); if (off > reach) continue;
        const near = ahead < 4 && off < 42, set = near || !k.mid ? k.near : ahead < 8 || !k.far ? k.mid : k.far, m = set[o.type === 'cabin' ? (o.v >= 2 || o.v < 0.62 ? 0 : o.v < 0.85 ? 1 : 2) : Math.floor(o.v * 997) % set.length];
        if (m.count >= m.instanceMatrix.count) continue;
        this.place(o, m, m.count); if (near || !k.mid) this.where.set(o.id, { mesh: m, i: m.count }); m.count++;
        if (o.type === 'lantern') { const x = o.x - Math.cos(o.rot) * 0.82, z = o.z + Math.sin(o.rot) * 0.82, y = o.y + 2.62; this.glow.add(x, y, z, 1.5, 0.5, 0.25, 0.07, 2); this.lamps.push({ x, y, z, r: 1.7, g: 0.85, b: 0.3, R: 15, lamp: true }); }
        else if (o.type === 'cabin') { const s = Math.sin(o.rot), q = Math.cos(o.rot); this.lamps.push({ x: o.x - s * 5.2, y: o.y + 1.6, z: o.z - q * 5.2, r: 1.5, g: 0.75, b: 0.28, R: 14, lamp: true }); }
        else if (o.type === 'mushroom') { this.glow.add(o.x, o.y + 0.45 * o.s, o.z, 1.3 * o.s, 0.06, 0.3, 0.24, 2); this.lamps.push({ x: o.x, y: o.y + 0.7, z: o.z, r: 0.2, g: 1.0, b: 0.8, R: 9, lamp: true }); }
        else if (o.type === 'torch' && o.lit) { this.glow.add(o.x, o.y + 2.15, o.z, 0.55, o.v, 0, 0, 1); this.lamps.push({ x: o.x, y: o.y + 2, z: o.z, r: 2.4, g: 1.0, b: 0.3, R: 15, lamp: false }); }
      }
      if (b - bk < 22) for (const s of c.sparksIn(b)) if (!s.taken) this.sparkIx.set(s.id, this.glow.add(s.x, s.y, s.z, s.big ? 0.95 : 0.56, s.big ? 1.0 : 1.0, s.big ? 0.74 : 0.55, s.big ? 0.3 : 0.13, 0));
    }
    this.glow.end();
    for (const k of this.kinds.values()) for (const q of every(k)) if (q.count) q.instanceMatrix.needsUpdate = true;
  }
  /** Something changed that instances depend on: redo the window now. */
  refresh() { this.fill(this.lastFill); }

  takeSpark(id: number) { const i = this.sparkIx.get(id); if (i === undefined || i < 0) return; this.glow.pos.setW(i, 0); this.glow.pos.needsUpdate = true; }
  rattle(o: Obj) { const w = this.where.get(o.id); if (w) this.shake.set(o.id, { o, t: 0, ...w }); }

  /** Ramps, drifts, logs and fences are built where the course needs them. */
  private structures(bk: number) {
    const last = bk + 24;
    for (const [k, l] of this.built) if (k < bk - 4) { this.drop(l); this.built.delete(k); }
    for (let b = Math.max(0, bk - 3); b <= last; b++) {
      if (this.built.has(b)) continue;
      const l: THREE.Object3D[] = [];
      for (const p of this.course.platformsStartingIn(b)) l.push(...this.ramp(p));
      for (const r of this.course.railsStartingIn(b)) l.push(this.railMesh(r));
      for (const o of l) { o.castShadow = true; o.receiveShadow = true; this.group.add(o); }
      this.built.set(b, l);
    }
  }

  private ramp(p: Platform): THREE.Object3D[] {
    const c = this.course, s = Math.sin(p.yaw), q = Math.cos(p.yaw), out: THREE.Object3D[] = [], roof = p.kind === 'roof', F = roof ? 7.3 : p.L, nf = roof ? 10 : 14, nr = 8;
    const at = (r: number, f: number) => ({ x: p.x + q * r + s * f, z: p.z + s * r - q * f });
    const oy = c.terrain(p.x, -p.z), P: number[] = [], M: number[] = [], I: number[] = [], W = nr + 3;
    for (let i = 0; i <= nf; i++) for (let j = -1; j <= nr + 1; j++) {
      const f = 0.002 + (i / nf) * (F - 0.004), skirt = j < 0 || j > nr, r = clamp(j / nr) * 2 * p.w - p.w, o = at(skirt ? r + Math.sign(j) * lerp(0.4, 1.3, i / nf) + (j < 0 ? -0.0 : 0) : r, f), g = c.terrain(o.x, -o.z);
      let y = skirt ? g - 0.35 : c.platformTop(p, o.x, o.z, g);
      if (!Number.isFinite(y)) { const a = at(r * 0.999, f); y = c.platformTop(p, a.x, a.z, c.terrain(a.x, -a.z)); }
      if (!skirt && (j === 0 || j === nr)) y -= 0.10 * Math.min(1, y - g);
      P.push(o.x - p.x, y - oy + 0.015, o.z - p.z); M.push(0, 0);
    }
    for (let i = 0; i < nf; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j, b = a + 1, e = a + W, h = e + 1; I.push(a, b, h, a, h, e); }
    if (!roof) { // the drop behind the lip
      const base = P.length / 3; for (let j = 0; j < W; j++) { const t = (nf * W + j) * 3; P.push(P[t], P[t + 1], P[t + 2]); M.push(0, 0); }
      for (let j = 0; j < W; j++) { const t = (nf * W + j) * 3, x = P[t] + s * 0.25, z = P[t + 2] - q * 0.25; P.push(x, c.terrain(x + p.x, -(z + p.z)) - oy - 0.4, z); M.push(0, 0); }
      for (let j = 0; j < W - 1; j++) I.push(base + j, base + j + 1, base + W + j + 1, base + j, base + W + j + 1, base + W + j);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aMix', new THREE.Float32BufferAttribute(M, 2)); g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.snow); m.position.set(p.x, oy, p.z); out.push(m);
    if (!roof) { // spruce twigs and a painted edge, so you can read the lip at speed
      const b = new Builder();
      for (const k of [-1, 1]) for (const f of [p.L - 0.35, p.L * 0.45]) { const o = at(k * (p.w + 0.15), f), g0 = c.terrain(o.x, -o.z), a = at(k * p.w * 0.99, f); G.twig(b, o.x - p.x, Math.max(g0, c.platformTop(p, a.x, a.z, c.terrain(a.x, -a.z))) - oy - 0.15, o.z - p.z, f > p.L / 2 ? 1.3 : 0.9); }
      const n = 10; for (let i = 0; i < n; i++) { const pts = [[i, 0.42], [i + 1, 0.42], [i + 1, 0.2], [i, 0.2]].map(([j, back]) => { const o = at((j / n - 0.5) * 2 * p.w * 0.94, p.L - back), g0 = c.terrain(o.x, -o.z); return [o.x - p.x, c.platformTop(p, o.x, o.z, g0) - oy + 0.045, o.z - p.z] as [number, number, number]; }); b.face(pts, { c: 0x1f6fd0, glow: 0.1 }); }
      const t = new THREE.Mesh(b.build(), this.prop); t.position.copy(m.position); out.push(t);
    }
    return out;
  }

  private railMesh(r: Rail): THREE.Mesh {
    const b = new Builder(), o = r.pts[0], c = this.course, L = r.pts.map((p) => ({ x: p.x - o.x, y: p.y - o.y, z: p.z - o.z }));
    if (r.kind === 'log') {
      const a = L[0], e = L[1], n = 9, pts = [], rad = []; for (let i = 0; i <= n; i++) { const k = i / n; pts.push({ x: lerp(a.x, e.x, k), y: lerp(a.y, e.y, k) - 0.3, z: lerp(a.z, e.z, k) }); rad.push(lerp(0.34, 0.27, k) + Math.sin(i * 2.7) * 0.015); }
      b.tube(pts, rad, 10, (k, an) => ({ c: k <= 0 || k >= 1 ? 0xd9ab74 : Math.sin(an * 5) > 0.3 ? 0x5d4334 : 0x4b352a, snow: 0.85 }));
      const l = Math.hypot(e.x - a.x, e.z - a.z), fx = (e.x - a.x) / l, fz = (e.z - a.z) / l;
      for (const k of [0.28, 0.62, 0.95]) { const x = lerp(a.x, e.x, k), z = lerp(a.z, e.z, k), y = lerp(a.y, e.y, k), g = c.terrain(x + o.x, -(z + o.z)) - o.y; if (y - g > 0.5) for (const s of [-1, 1]) b.tube([{ x: x - fz * s * 0.55, y: g - 0.3, z: z + fx * s * 0.55 }, { x: x + fz * s * 0.22, y: y - 0.05, z: z - fx * s * 0.22 }], [0.09, 0.07], 5, { c: 0x4b352a, snow: 0.6 }); }
      for (let i = 0; i < 3; i++) { const k = 0.2 + i * 0.27, x = lerp(a.x, e.x, k), z = lerp(a.z, e.z, k), y = lerp(a.y, e.y, k) - 0.35, s = i % 2 ? 1 : -1; b.tube([{ x, y, z }, { x: x - fz * s * 0.6, y: y + 0.1, z: z + fx * s * 0.6 }], [0.06, 0.02], 4, { c: 0x4b352a, snow: 0.6 }); }
    } else {
      for (let i = 0; i < L.length - 1; i++) {
        const a = L[i], e = L[i + 1], l = Math.hypot(e.x - a.x, e.z - a.z), fx = (e.x - a.x) / l, fz = (e.z - a.z) / l;
        for (let k = 0; k < 3; k++) { const t = k / 3, x = lerp(a.x, e.x, t), z = lerp(a.z, e.z, t), y = lerp(a.y, e.y, t); for (const s of [-1, 1]) b.tube([{ x: x - fz * s * 0.1, y: y - 1.5, z: z + fx * s * 0.1 }, { x: x - fz * s * 0.1, y: y + (k ? 0.08 : 0.02), z: z + fx * s * 0.1 }], [0.045, 0.035], 5, { c: 0x6e5a4c, snow: 0.9 }); }
        // Slanting splits, the way a gärdsgård is built, with a smooth top pole to ride.
        for (let k = 0; k < 4; k++) { const t = k / 4, u = t + 0.42; b.tube([{ x: lerp(a.x, e.x, t), y: lerp(a.y, e.y, t) - 1.05, z: lerp(a.z, e.z, t) }, { x: lerp(a.x, e.x, u), y: lerp(a.y, e.y, Math.min(1, u)) - 0.2, z: lerp(a.z, e.z, u) }], [0.05, 0.035], 5, { c: k % 2 ? 0x84705f : 0x735f50, snow: 0.8 }); }
        b.tube([{ x: a.x, y: a.y - 0.05, z: a.z }, { x: e.x, y: e.y - 0.05, z: e.z }], [0.062, 0.062], 7, { c: 0x927a62, snow: 1 });
      }
    }
    const m = new THREE.Mesh(b.build(), this.prop); m.position.set(o.x, o.y, o.z); return m;
  }

  private animate(d: number, dt: number) {
    const k = this.kinds.get('deer')!.near[0];
    if (k.count) { k.count = 0; const b0 = this.lastFill - 2; for (let b = b0; b < b0 + 22; b++) for (const o of this.course.objectsIn(b)) if (o.type === 'deer' && k.count < 60) { this.place(o, k, k.count++, o.t! > 0 ? Math.sin(o.t! * 9 + o.v * 6) * 0.16 : 0); } k.instanceMatrix.needsUpdate = true; }
    for (const [id, s] of this.shake) { s.t += dt; const w = Math.exp(-s.t * 3.2) * Math.sin(s.t * 27) * 0.11; if (this.where.get(id)?.i === s.i) { this.place(s.o, s.mesh, s.i, w); s.mesh.instanceMatrix.needsUpdate = true; } if (s.t > 1.6) this.shake.delete(id); }
    // Hand the nearest lamps to the shaders. Slot 0 belongs to the tomte.
    const L = this.lamps, c = this.course, px = c.center(d + 16), pz = -(d + 16);
    L.sort((a, b) => (a.x - px) ** 2 + (a.z - pz) ** 2 - (b.x - px) ** 2 - (b.z - pz) ** 2);
    for (let i = 1; i < LIGHTS; i++) {
      const q = L[i - 1], v = env.uPL.value[i], col = env.uPC.value[i];
      if (!q) { v.set(0, -9999, 0, 1); col.setRGB(0, 0, 0); continue; }
      const f = smoothstep(80, 45, Math.hypot(q.x - px, q.z - pz)) * (q.lamp ? env.uLamp.value : 0.45 + 0.55 * env.uLamp.value); v.set(q.x, q.y, q.z, q.R); col.setRGB(q.r * f, q.g * f, q.b * f);
    }
  }

  setBoulders(list: { obj: Obj; t: number; T: number; landed: boolean; to: { x: number; y: number; z: number } }[]) {
    for (let i = 0; i < this.boulders.length; i++) {
      const s = list[i], b = this.boulders[i], sh = this.shadowsB[i]; b.visible = !!s; sh.visible = !!s && !s.landed; if (!s) continue;
      b.position.set(s.obj.x, s.obj.y + s.obj.s * 0.8, s.obj.z); b.scale.setScalar(s.obj.s); b.rotation.set(-s.obj.rot, s.obj.v * 6, 0);
      if (sh.visible) { const k = s.t / s.T, g = this.course.grade(-s.to.z); sh.position.set(s.to.x, s.to.y + 0.25, s.to.z); sh.rotation.x = -Math.atan(g); sh.scale.setScalar(lerp(4.4, 2.0, k)); (sh.material as THREE.MeshBasicMaterial).opacity = lerp(0.12, 0.62, k) * (0.8 + 0.2 * Math.sin(s.t * 26)); }
    }
  }
}
