import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, TAU } from '../core/math';
import { HATS, SKIS, type Hat, type Skis } from '../core/wardrobe';
import type { Player } from '../sim/player';
import { Builder } from './geo';
import { propMaterial } from './materials';
import { below, Clay, ellipsoid, limb, mirror, ring, sphere, warp } from './sdf';

const COAT = 0x46606a, COAT_D = 0x34474f, BEARD = 0xf1ece2, SKIN = 0xe0a183, MITT = 0xd9992b, LEATHER = 0x5a3826;

function bodyGeo() {
  const c = new Clay();
  c.add(limb([0, 0.42, 0.01], [0, 0.9, 0.0], 0.335, 0.215), COAT, 0.05);
  c.add(ellipsoid([0, 0.33, 0.01], [0.40, 0.17, 0.37]), COAT, 0.1);
  c.add(warp(ring([0, 0.255, 0.01], 0.335, 0.05), (x, _y, z) => Math.sin(Math.atan2(z, x) * 11) * 0.008), COAT_D, 0.05);
  c.cut((x, y, z) => -below(0.2)(x, y, z) * -1, 0x2a2426, 0.03);
  c.add(ring([0, 0.56, 0.01], 0.305, 0.036, 1.25), LEATHER, 0.012);
  c.add(ellipsoid([0, 0.56, -0.325], [0.06, 0.055, 0.025]), 0xe0b04a, 0.008);
  c.add(sphere([0, 1.08, 0], 0.205), SKIN, 0.05);
  c.add(mirror(limb([0.17, 1.08, 0.0], [0.29, 1.15, 0.04], 0.05, 0.018)), SKIN, 0.03);
  c.add(warp(ring([0, 0.955, 0.0], 0.185, 0.062), (x, y, z) => Math.sin(Math.atan2(z, x) * 16 + y * 40) * 0.007), MITT, 0.02);
  const wave = (x: number, y: number) => Math.sin(x * 62 + Math.sin(y * 13) * 1.6) * 0.009;
  c.add(warp(limb([0, 0.95, -0.11], [0, 0.6, -0.31], 0.195, 0.07), wave), BEARD, 0.035);
  c.add(warp(ellipsoid([0, 0.86, -0.2], [0.23, 0.25, 0.14]), wave), BEARD, 0.05);
  c.add(mirror(limb([0.045, 0.985, -0.315], [0.235, 0.935, -0.215], 0.062, 0.018)), 0xffffff, 0.012);
  c.add(ellipsoid([0, 1.06, -0.335], [0.092, 0.085, 0.088]), 0xe5795c, 0.012);
  c.add(mirror(sphere([0.12, 1.06, -0.185], 0.06)), 0xe8876c, 0.03);
  return c.mesh([-0.5, 0.12, -0.5], [0.5, 1.36, 0.5], 0.0235);
}

/** Arm hanging down from the shoulder at the origin, mitten at the end. */
function armGeo() {
  const c = new Clay();
  c.add(limb([0, 0, 0], [0.015, -0.2, -0.02], 0.095, 0.08), COAT, 0.03);
  c.add(limb([0.015, -0.2, -0.02], [0, -0.36, -0.08], 0.08, 0.088), COAT, 0.03);
  c.add(ring([0, -0.365, -0.082], 0.06, 0.032), COAT_D, 0.02);
  c.add(ellipsoid([0, -0.455, -0.11], [0.066, 0.09, 0.08]), MITT, 0.02);
  c.add(limb([0.03, -0.42, -0.13], [0.03, -0.46, -0.2], 0.03, 0.03), MITT, 0.025);
  return c.mesh([-0.2, -0.62, -0.32], [0.2, 0.18, 0.2], 0.026);
}

function packGeo() {
  // A näverkont: the birch-bark rucksack of the northern woods.
  const b = new Builder(), W = 0.36, H = 0.4, D = 0.2, nx = 6, ny = 7;
  const weave = (i: number, j: number) => ((i + j) % 2 ? 0xc98f52 : 0xe3b87c);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x0 = (i / nx - 0.5) * W, x1 = ((i + 1) / nx - 0.5) * W, y0 = (j / ny) * H, y1 = ((j + 1) / ny) * H, k = (i + j) % 2 ? 0.006 : 0;
    b.face([[x0, y0, D / 2 + k], [x1, y0, D / 2 + k], [x1, y1, D / 2 + k], [x0, y1, D / 2 + k]], { c: weave(i, j) });
  }
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < ny; j++) {
    const z0 = (i / 3 - 0.5) * D, z1 = ((i + 1) / 3 - 0.5) * D, y0 = (j / ny) * H, y1 = ((j + 1) / ny) * H, x = s * (W / 2 + ((i + j) % 2 ? 0.006 : 0));
    const q: [number, number, number][] = [[x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1]]; b.face(s > 0 ? q : q.reverse(), { c: weave(i, j) }, 0.92);
  }
  b.box(0, 0.005, 0, W, 0.01, D, { c: 0x8a5a34 });
  b.box(0, H + 0.012, -0.01, W + 0.04, 0.03, D + 0.05, { c: 0x7a4c2c }); b.box(0, H * 0.72, D / 2 + 0.02, 0.05, 0.22, 0.015, { c: LEATHER }); b.box(0, H * 0.5, D / 2 + 0.028, 0.07, 0.05, 0.015, { c: 0xe0b04a });
  // The troll's gold: the reason for all of this.
  for (const [x, z] of [[-0.12, 0.05], [0.02, 0.07], [0.13, 0.04]]) b.blob(x, H - 0.005, z + 0.03, 0.055, 0.03, 0.04, { c: 0xffc44a, glow: 0.9 }, 1);
  b.tube([{ x: -0.24, y: H + 0.085, z: 0 }, { x: 0.24, y: H + 0.085, z: 0 }], [0.068, 0.068], 9, (k) => ({ c: k === 0 || k === 1 ? 0xd8c8a8 : Math.abs(k - 0.5) > 0.3 ? 0xb5332a : 0x8c9a6a }));
  return b.build();
}

function skiGeo(s: Skis) {
  const b = new Builder(), n = 22, w = 0.055, t = 0.017;
  const rows: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n, z = lerp(0.82, -1.0, k), up = Math.pow(clamp((k - 0.78) / 0.22), 2) * 0.24 + Math.pow(clamp((0.07 - k) / 0.07), 2) * 0.03;
    const zz = z + Math.pow(clamp((k - 0.9) / 0.1), 2) * 0.05, ww = w * (k > 0.86 ? lerp(1, 0.25, (k - 0.86) / 0.14) : 0.9 + 0.1 * Math.cos(k * 6.28)), y = 0.02 + up;
    const edge = { c: s.trim, glow: s.glow ?? 0 }, mid = { c: s.wood, glow: (s.glow ?? 0) * 0.4 };
    rows.push([b.vert(-ww, y + t, zz, -0.3, 1, 0, edge), b.vert(-ww * 0.55, y + t + 0.004, zz, 0, 1, 0, k > 0.8 || k < 0.05 ? edge : mid), b.vert(ww * 0.55, y + t + 0.004, zz, 0, 1, 0, k > 0.8 || k < 0.05 ? edge : mid), b.vert(ww, y + t, zz, 0.3, 1, 0, edge), b.vert(ww, y - t, zz, 0.3, -1, 0, { c: s.trim }, 0.7), b.vert(-ww, y - t, zz, -0.3, -1, 0, { c: s.trim }, 0.7)]);
  }
  for (let i = 0; i < n; i++) for (let q = 0; q < 6; q++) { const a = rows[i][q], c = rows[i][(q + 1) % 6], d = rows[i + 1][q], e = rows[i + 1][(q + 1) % 6]; b.tri(a, c, e); b.tri(a, e, d); }
  b.blob(0, 0.115, -0.02, 0.085, 0.085, 0.155, { c: LEATHER }, 2); b.blob(0, 0.16, -0.15, 0.05, 0.05, 0.06, { c: 0x7a4c2c }, 1);
  b.tube([{ x: 0, y: 0.12, z: 0.05 }, { x: 0, y: 0.32, z: 0.05 }], [0.085, 0.095], 9, { c: 0x6a4a3a }); b.tube([{ x: 0, y: 0.22, z: 0.05 }, { x: 0, y: 0.26, z: 0.05 }], [0.1, 0.1], 9, { c: 0xb5332a }, false);
  return b.build();
}

function staffGeo() {
  const b = new Builder();
  b.tube([{ x: 0, y: -0.62, z: 0 }, { x: 0.012, y: 0.2, z: 0.01 }, { x: 0, y: 1.02, z: 0 }, { x: 0, y: 1.16, z: 0.05 }, { x: 0, y: 1.18, z: 0.15 }, { x: 0, y: 1.12, z: 0.2 }], [0.018, 0.024, 0.022, 0.02, 0.017, 0.012], 7, { c: 0x7a5434 }, true);
  b.tube([{ x: 0, y: -0.64, z: 0 }, { x: 0, y: -0.52, z: 0 }], [0.008, 0.026], 6, { c: 0x3a3a44 });
  return b.build();
}

function lanternGeo() {
  // Hangs from the origin.
  const b = new Builder(), iron = { c: 0x2c2a32 };
  b.tube([{ x: 0, y: 0, z: 0 }, { x: 0, y: -0.07, z: 0 }], [0.008, 0.008], 4, iron, false);
  b.tube([{ x: 0, y: -0.06, z: 0 }, { x: 0, y: -0.12, z: 0 }], [0.02, 0.085], 6, iron); b.tube([{ x: 0, y: -0.12, z: 0 }, { x: 0, y: -0.27, z: 0 }], [0.062, 0.062], 6, { c: 0xffb04a, glow: 1.6 }, false);
  b.tube([{ x: 0, y: -0.27, z: 0 }, { x: 0, y: -0.3, z: 0 }], [0.08, 0.075], 6, iron);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.tube([{ x: Math.cos(a) * 0.07, y: -0.11, z: Math.sin(a) * 0.07 }, { x: Math.cos(a) * 0.07, y: -0.28, z: Math.sin(a) * 0.07 }], [0.007, 0.007], 4, iron, false); }
  return b.build();
}

function ballGeo(h: Hat, s: Skis) {
  const b = new Builder(), sn = { c: 0xe9f0f8, snow: 0.6 };
  b.blob(0, 0, 0, 1, 1, 1, sn, 3, (n) => 1 + 0.045 * Math.sin(n.x * 7) * Math.cos(n.y * 6) + 0.03 * Math.sin(n.z * 11 + n.x * 5));
  b.tube([{ x: 0.2, y: 0.85, z: 0.1 }, { x: 0.35, y: 1.25, z: 0.2 }, { x: 0.62, y: 1.45, z: 0.35 }], [0.27, 0.15, 0.02], 9, { c: h.base });
  for (const q of [[-0.6, 0.5, -0.85], [0.75, -0.55, 0.55]]) b.tube([{ x: q[0] * 0.8, y: q[1] * 0.8, z: q[2] * 0.8 }, { x: q[0] * 1.5, y: q[1] * 1.5 + 0.1, z: q[2] * 1.4 }], [0.07, 0.05], 5, { c: s.wood });
  b.blob(-0.75, -0.35, 0.68, 0.16, 0.16, 0.16, { c: MITT }, 1); b.tube([{ x: -0.3, y: -0.95, z: 0.2 }, { x: -0.45, y: -1.25, z: 0.25 }], [0.13, 0.11], 7, { c: LEATHER });
  return b.build();
}

let cache: { body: THREE.BufferGeometry; arm: THREE.BufferGeometry; pack: THREE.BufferGeometry; staff: THREE.BufferGeometry; lamp: THREE.BufferGeometry } | null = null;

const HN = 9, HS = 14, HLEN = 0.98;
/** Rings of the hat: a rolled wool brim, then two rings per segment so that stripes stay crisp. */
const RINGS: { n: number; off: number; r: number; seg: number }[] = [{ n: 0, off: -0.085, r: 0.232, seg: -1 }, { n: 0, off: -0.078, r: 0.268, seg: -1 }, { n: 0, off: -0.035, r: 0.284, seg: -1 }, { n: 0, off: 0.006, r: 0.268, seg: -1 }, { n: 0, off: 0.02, r: 0.24, seg: -1 }];
for (let i = 0; i < HN - 1; i++) for (const e of [0, 1]) RINGS.push({ n: i + e, off: 0, r: 0, seg: i });

/** Our hero. Sculpted once, then posed every frame from the simulation state. */
export class Tomte {
  /** Placed and turned by the simulation. */
  readonly root = new THREE.Group();
  /** Rotates for flips and spins, around the belly. */
  private readonly tilt = new THREE.Group();
  private readonly body = new THREE.Group();
  private skiL: THREE.Mesh; private skiR: THREE.Mesh;
  private armL: THREE.Mesh; private armR: THREE.Mesh;
  private lamp: THREE.Mesh; private staff = new THREE.Group();
  readonly ball: THREE.Mesh;
  private hat: THREE.Mesh; private hatPos: THREE.BufferAttribute; private hatNor: THREE.BufferAttribute;
  private chain = Array.from({ length: HN }, () => new THREE.Vector3()); private prev = Array.from({ length: HN }, () => new THREE.Vector3());
  readonly lampWorld = new THREE.Vector3();
  readonly mat: THREE.ShaderMaterial;
  private swing = 0; private swingV = 0; private lastVx = 0;
  private lean = 0; private crouch = 0; private squash = 0; private squashV = 0; private armS = 0; private grabP = 0; private boost = 0; private fear = 0;
  private hatDef = HATS[0]; private skiDef = SKIS[0]; private fresh = true;

  constructor(readonly scene: THREE.Object3D, ghost = false) {
    cache ??= { body: bodyGeo(), arm: armGeo(), pack: packGeo(), staff: staffGeo(), lamp: lanternGeo() };
    const m = (this.mat = propMaterial({ rim: 0.75, snow: 0.25, ghost }));
    const mk = (g: THREE.BufferGeometry) => { const o = new THREE.Mesh(g, m); o.castShadow = !ghost; o.receiveShadow = !ghost; return o; };
    this.root.add(this.tilt); this.tilt.add(this.body);
    this.body.add(mk(cache.body));
    const pack = mk(cache.pack); pack.position.set(0, 0.5, 0.34); pack.rotation.x = -0.06; this.body.add(pack);
    this.armL = mk(cache.arm); this.armR = mk(cache.arm); this.armL.position.set(-0.235, 0.87, 0); this.armR.position.set(0.235, 0.87, 0); this.body.add(this.armL, this.armR);
    this.staff.position.set(0, -0.45, -0.12); this.staff.add(mk(cache.staff)); this.armR.add(this.staff);
    this.lamp = mk(cache.lamp); this.lamp.position.set(0, 1.12, 0.2); this.staff.add(this.lamp);
    this.skiL = mk(skiGeo(SKIS[0])); this.skiR = mk(skiGeo(SKIS[0])); this.skiL.position.x = -0.15; this.skiR.position.x = 0.15; this.tilt.add(this.skiL, this.skiR);
    this.ball = mk(ballGeo(HATS[0], SKIS[0])); this.ball.visible = false; scene.add(this.ball);
    const hg = new THREE.BufferGeometry(), nv = RINGS.length * (HS + 1);
    this.hatPos = new THREE.BufferAttribute(new Float32Array(nv * 3), 3); this.hatNor = new THREE.BufferAttribute(new Float32Array(nv * 3), 3);
    this.hatPos.setUsage(THREE.DynamicDrawUsage); this.hatNor.setUsage(THREE.DynamicDrawUsage);
    hg.setAttribute('position', this.hatPos); hg.setAttribute('normal', this.hatNor);
    hg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nv * 3), 3)); hg.setAttribute('aX', new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
    const ix: number[] = []; for (let i = 0; i < RINGS.length - 1; i++) for (let j = 0; j < HS; j++) { const a = i * (HS + 1) + j, b = a + 1, c = a + HS + 1, d = c + 1; ix.push(a, b, d, a, d, c); }
    hg.setIndex(ix);
    this.hat = mk(hg); this.hat.frustumCulled = false; (this.hat.material as THREE.Material).side = THREE.DoubleSide;
    scene.add(this.root, this.hat);
    this.wear(HATS[0], SKIS[0]);
  }

  setVisible(v: boolean) { this.root.visible = v; this.hat.visible = v; if (!v) this.ball.visible = false; }
  dispose() { this.scene.remove(this.root, this.hat, this.ball); }

  wear(h: Hat, s: Skis) {
    this.hatDef = h;
    const c = this.hat.geometry.getAttribute('color') as THREE.BufferAttribute, x = this.hat.geometry.getAttribute('aX') as THREE.BufferAttribute, a = new THREE.Color(), b = new THREE.Color();
    RINGS.forEach((q, i) => {
      for (let j = 0; j <= HS; j++) {
        const k = Math.max(0, q.n) / (HN - 1), v = i * (HS + 1) + j; a.set(h.base).lerp(b.set(h.tip), k);
        if (q.seg < 0) a.set(h.band); else if (h.stripe !== undefined && (h.dots ? (j + q.seg * 2) % 4 === 0 && q.seg % 2 === 0 : q.seg % h.every! === h.every! - 1)) a.set(h.stripe);
        c.setXYZ(v, a.r, a.g, a.b); x.setXY(v, q.seg < 0 ? 0 : (h.glow ?? 0) * (0.4 + 0.6 * k), 0.15);
      }
    });
    c.needsUpdate = x.needsUpdate = true;
    if (s !== this.skiDef) { this.skiDef = s; const g = skiGeo(s); this.skiL.geometry.dispose(); this.skiL.geometry = g; this.skiR.geometry = g; }
    this.ball.geometry.dispose(); this.ball.geometry = ballGeo(this.hatDef, s);
  }

  /** Reset the cloth after a teleport. */
  settle() { this.fresh = true; }

  private q = new THREE.Quaternion(); private basis = new THREE.Matrix4();
  private f = new THREE.Vector3(); private u = new THREE.Vector3(); private r = new THREE.Vector3(); private t1 = new THREE.Vector3(); private t2 = new THREE.Vector3();

  pose(p: Player, x: number, y: number, z: number, dt: number, time: number, heat: number) {
    const tumble = p.mode === 'tumble', air = p.mode === 'air', fwd = p.heading();
    this.root.visible = !tumble; this.hat.visible = !tumble; this.ball.visible = tumble;
    if (tumble) {
      const s = 0.45 + p.ball * 0.62; this.ball.scale.setScalar(s); this.ball.position.set(x, y + s * 0.9, z);
      this.ball.quaternion.setFromAxisAngle(this.t1.set(-fwd.z, 0, fwd.x).negate(), p.roll); this.lampWorld.set(x, y + 1.2, z); this.fresh = true; return;
    }
    // Stand on the slope: skis follow the snow, the body stays more upright than the skis.
    const pitch = p.pitch;
    this.f.set(fwd.x * Math.cos(pitch), Math.sin(pitch), fwd.z * Math.cos(pitch));
    this.u.set(p.normal.x, p.normal.y, p.normal.z); if (air || p.mode === 'grind') this.u.set(0, 1, 0);
    this.r.crossVectors(this.f, this.u).normalize(); this.u.crossVectors(this.r, this.f).normalize();
    this.basis.makeBasis(this.r, this.u, this.t1.copy(this.f).negate()); this.q.setFromRotationMatrix(this.basis);
    this.root.position.set(x, y, z);
    if (this.fresh) this.root.quaternion.copy(this.q); else this.root.quaternion.slerp(this.q, damp(air ? 9 : 22, dt));

    const sp = clamp(p.speed / 34), k = damp(11, dt);
    this.lean += (p.steer * (air ? 0.12 : 0.62) * (0.35 + 0.65 * sp) - this.lean) * k;
    const crouch = p.mode === 'caught' ? 0 : Math.max(p.charge * 0.9, p.boosting ? 0.75 : 0, sp * 0.22, air ? (Math.abs(p.flip) > 0.3 ? 0.85 : 0.3) : 0);
    this.crouch += (crouch - this.crouch) * damp(14, dt);
    this.squashV += (-this.squash * 210 - this.squashV * 17) * dt; this.squash += this.squashV * dt;
    this.grabP += ((p.grabbing ? 1 : 0) - this.grabP) * damp(13, dt); this.boost += ((p.boosting ? 1 : 0) - this.boost) * damp(8, dt); this.fear += (heat - this.fear) * damp(3, dt);

    // Flips turn about the belly, not the boots.
    const cy = 0.62;
    this.tilt.rotation.order = 'YXZ'; this.tilt.position.set(0, cy, 0);
    this.tilt.rotation.set(-p.flip, -(p.spin + p.unwind), 0); this.t1.set(0, -cy, 0).applyEuler(this.tilt.rotation); this.tilt.position.add(this.t1);

    const c = clamp(this.crouch + this.squash), idle = Math.sin(time * 2.1) * 0.012 * (1 - sp), b = this.body;
    b.position.set(this.lean * 0.1, -c * 0.13 + idle, c * 0.05 - this.brakeBack(p));
    b.scale.set(1 + c * 0.07, 1 - c * 0.2, 1 + c * 0.07);
    b.rotation.set(-c * 0.5 - sp * 0.1 + p.brake * 0.42 - this.grabP * 0.35 + (p.mode === 'caught' ? 0.2 : 0), -p.steer * 0.22 * sp, -this.lean);
    // Carving edges and a snowplough when braking.
    const edge = -this.lean * 0.95, plough = p.brake * 0.42;
    this.skiL.rotation.set(0, -plough, edge - p.brake * 0.3); this.skiR.rotation.set(0, plough, edge + p.brake * 0.3);
    this.skiL.position.set(-0.15 - p.brake * 0.08, this.grabP * 0.1, this.lean * 0.12 - this.grabP * 0.05); this.skiR.position.set(0.15 + p.brake * 0.08, this.grabP * 0.1, -this.lean * 0.12);
    if (this.grabP > 0.02) { this.skiL.rotation.y -= this.grabP * 0.5; this.skiR.rotation.y += this.grabP * 0.5; this.skiL.rotation.x = this.skiR.rotation.x = this.grabP * 0.3; }

    const flap = air ? Math.sin(time * 15) * 0.16 * (1 - this.grabP) : Math.sin(time * 19) * 0.05 * this.fear;
    this.armS += ((air ? 1 : p.mode === 'grind' ? 0.95 : 0.24 + sp * 0.12) - this.armS) * damp(10, dt);
    const s = lerp(this.armS, 0.12, Math.max(this.crouch * (air ? 0 : 0.7), this.grabP * 0.8));
    this.armL.rotation.set(0.5 * c + this.grabP * 1.3 - this.fear * 0.3, 0, -(0.32 + s * 1.45 + flap + Math.max(0, -p.steer) * 0.35));
    this.armR.rotation.set(0.55 * c + 0.5 + this.grabP * 0.4, 0, 0.3 + s * 0.85 - flap + Math.max(0, p.steer) * 0.35);
    // The staff trails behind like the single pole of the old hunters.
    this.staff.rotation.set(-0.95 * (1 - this.armS * 0.35) + c * -0.35, 0, -0.3 - s * 0.55);

    // Lantern on its hook.
    const ax = clamp((p.vel.x - this.lastVx) / Math.max(dt, 0.004), -40, 40); this.lastVx = p.vel.x;
    this.swingV += (-this.swing * 60 - this.swingV * 3.2 - ax * 0.55 + (Math.sin(time * 7.3) * sp * 5)) * dt; this.swing = clamp(this.swing + this.swingV * dt, -1.2, 1.2);
    this.root.updateMatrixWorld(true);
    this.staff.getWorldQuaternion(this.q); this.lamp.quaternion.copy(this.q.invert()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-sp * 0.55 * (fwd.z < 0 ? -1 : 1), 0, this.swing)));
    this.lamp.updateMatrixWorld(true); this.lamp.localToWorld(this.lampWorld.set(0, -0.2, 0));
    this.cloth(p, dt, time);
  }
  private brakeBack(p: Player) { return -p.brake * 0.1; }

  /** Landing compresses the body like a spring. */
  thump(v: number) { this.squashV += clamp(v * 0.55, 0, 9); }

  private cloth(p: Player, dt: number, time: number) {
    const base = this.t1.set(0, 1.19, 0.02), tip = this.t2.set(0, 1.19 + HLEN, 0.24);
    this.body.localToWorld(base); this.body.localToWorld(tip);
    const up = this.f.copy(tip).sub(base).normalize(), seg = HLEN / (HN - 1), n = Math.max(1, Math.ceil(dt / 0.012)), h = Math.min(dt, 0.05) / n, ch = this.chain, pv = this.prev;
    if (this.fresh) { for (let i = 0; i < HN; i++) { ch[i].copy(base).addScaledVector(up, seg * i); pv[i].copy(ch[i]); } this.fresh = false; }
    else { const mx = base.x - ch[0].x, my = base.y - ch[0].y, mz = base.z - ch[0].z; for (const q of ch) { q.x += mx; q.y += my; q.z += mz; } for (const q of pv) { q.x += mx; q.y += my; q.z += mz; } }
    // The chain moves with the head; what it feels is the rush of air.
    const v = p.vel, ws = p.mode === 'caught' ? 0 : 1;
    for (let it = 0; it < n; it++) {
      for (let i = 1; i < HN; i++) {
        const q = ch[i], o = pv[i], k = i / (HN - 1), gust = Math.sin(time * 13 + i * 0.9) * 0.22 + Math.sin(time * 21 - i * 1.7) * 0.12;
        const wx = -v.x * ws, wy = -v.y * ws * 0.7 + 1.5, wz = -v.z * ws, wl = Math.hypot(wx, wy, wz);
        const ax = wx * 3.0 + this.r.x * gust * wl * 3.4, ay = wy * 3.0 - 13 + gust * wl * 1.7, az = wz * 3.0;
        const nx = q.x + (q.x - o.x) * 0.93 + ax * h * h * k, ny = q.y + (q.y - o.y) * 0.93 + ay * h * h * k, nz = q.z + (q.z - o.z) * 0.93 + az * h * h * k;
        o.copy(q); q.set(nx, ny, nz);
      }
      for (let c = 0; c < 3; c++) {
        ch[1].x += (base.x + up.x * seg - ch[1].x) * 0.8; ch[1].y += (base.y + up.y * seg - ch[1].y) * 0.8; ch[1].z += (base.z + up.z * seg - ch[1].z) * 0.8;
        ch[2].x += (base.x + up.x * seg * 2 - ch[2].x) * 0.25; ch[2].y += (base.y + up.y * seg * 2 - ch[2].y) * 0.25; ch[2].z += (base.z + up.z * seg * 2 - ch[2].z) * 0.25;
        for (let i = 1; i < HN; i++) {
          const a = ch[i - 1], b = ch[i], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz) || 1e-5, w = i === 1 ? 1 : 0.62, e = (l - seg) / l;
          b.x -= dx * e * w; b.y -= dy * e * w; b.z -= dz * e * w; if (i > 1) { a.x += dx * e * (1 - w); a.y += dy * e * (1 - w); a.z += dz * e * (1 - w); }
        }
        ch[0].copy(base);
      }
    }
    // Skin the chain.
    this.hat.position.copy(base);
    const T = this.f, N = this.u, B = this.r; N.set(-Math.cos(p.yaw), 0, -Math.sin(p.yaw)).negate();
    const flat = 1 - this.crouch * 0.1; let node = -1;
    for (let r = 0; r < RINGS.length; r++) {
      const q = RINGS[r], i = q.n, k = i / (HN - 1);
      if (i !== node) {
        const a = ch[Math.max(0, i - 1)], b = ch[Math.min(HN - 1, i + 1)]; node = i;
        T.copy(b).sub(a).normalize(); if (i === 0) T.lerp(up.copy(tip).sub(base).normalize(), 0.8).normalize();
        N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N);
      }
      const rad = (q.r || lerp(0.246, 0.022, Math.pow(k, 0.86))) * flat * (i === HN - 1 ? 1.6 : 1), slope = q.seg < 0 ? (q.off + 0.035) * 14 : 0.25;
      for (let j = 0; j <= HS; j++) {
        const an = (j / HS) * TAU, cs = Math.cos(an), sn = Math.sin(an), nx = N.x * cs + B.x * sn, ny = N.y * cs + B.y * sn, nz = N.z * cs + B.z * sn, w = r * (HS + 1) + j, c = ch[i], o = q.off;
        this.hatPos.setXYZ(w, c.x - base.x + nx * rad + T.x * o, c.y - base.y + ny * rad + T.y * o, c.z - base.z + nz * rad + T.z * o);
        this.hatNor.setXYZ(w, nx + T.x * slope, ny + T.y * slope, nz + T.z * slope);
      }
    }
    this.hatPos.needsUpdate = this.hatNor.needsUpdate = true;
  }

  /** How brightly the lantern should burn, 0..1. */
  get flame() { return 0.72 + 0.28 * smoothstep(0, 1, this.boost); }
}
