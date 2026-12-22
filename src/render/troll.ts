import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import { Rng } from '../core/rng';
import { Builder, spruce } from './geo';
import { propMaterial } from './materials';
import { Clay, ellipsoid, limb, mirror, sphere, warp, type Field } from './sdf';

const STONE = 0x6b6468, STONE_D = 0x4a464f, MOSS = 0x5c6b38, NOSE = 0x86706a, MOUTH = 0x3a1a1c, TUSK = 0xe6d8b8;

const craggy = (a: number): Field => (x, y, z) => (Math.sin(x * 1.7 + Math.sin(y * 1.3) * 1.2) * Math.sin(y * 1.9 + z * 0.8) * Math.sin(z * 1.6 + 1) * 0.6 + Math.sin(x * 4.3 + y * 1.1) * Math.sin(y * 4.1 - z) * Math.sin(z * 3.7) * 0.25) * a;

function headGeo() {
  const c = new Clay(), sn = { snow: 1 };
  c.add(warp(ellipsoid([0, 1.2, 2.4], [4.5, 4.4, 3.7]), craggy(0.42)), STONE_D, 0.5, sn);
  c.add(warp(mirror(sphere([3.9, 2.0, 1.3], 2.1)), craggy(0.35)), STONE_D, 1.2, sn);
  c.add(warp(ellipsoid([0, 4.5, -1.3], [2.7, 2.5, 2.4]), craggy(0.22)), STONE, 0.9, sn);
  c.add(warp(limb([-1.7, 5.35, -3.0], [1.7, 5.35, -3.0], 0.66, 0.66), craggy(0.2)), STONE, 0.55, sn);
  c.add(mirror(ellipsoid([1.55, 3.6, -2.75], [1.15, 0.85, 0.95])), STONE, 0.5, { snow: 0.6 });
  c.cut(mirror(sphere([1.12, 4.6, -3.72], 0.62)), 0x2c262c, 0.25);
  c.add(limb([0, 5.0, -3.2], [0, 3.95, -4.7], 0.5, 0.85), NOSE, 0.45, { snow: 0.7 });
  c.add(ellipsoid([0, 3.55, -5.0], [1.12, 0.98, 1.05]), 0x9a7468, 0.5, { snow: 0.5 });
  c.cut(mirror(sphere([0.42, 2.95, -5.35], 0.28)), 0x2c1c1e, 0.16);
  c.add(ellipsoid([0.55, 4.1, -5.5], [0.25, 0.22, 0.22]), 0x8a5f55, 0.14);
  c.cut(ellipsoid([0, 2.35, -3.3], [1.75, 0.8, 1.7]), MOUTH, 0.3);
  c.add(mirror((x, y, z) => { const q = limb([2.4, 4.6, -1.2], [5.4, 5.7, -0.2], 0.72, 0.26)(x, y, z); return Math.max(q, Math.abs(z + 0.75 - (x - 2.6) * 0.28) - 0.24); }), STONE, 0.3, { snow: 0.9 });
  c.paint(mirror(ellipsoid([4.0, 5.05, -0.95], [1.15, 0.4, 0.5])), 0x8a5f58, 0.25);
  // Moss gathers on the crown and shoulders.
  c.paint((x, y, z) => 6.15 - y + 0.6 * Math.sin(x * 2.1) * Math.cos(z * 1.8) + (z < -2.6 ? 1 : 0), MOSS, 0.5, { snow: 0.8 });
  c.paint((x, y, z) => 3.6 - y + 0.5 * Math.sin(x * 1.7 + z) + (z < 0.2 ? 6 : 0), MOSS, 0.6, { snow: 1 });
  const g = c.mesh([-6.6, -3.2, -6.6], [6.6, 7.7, 6.4], 0.2);
  return g;
}
function hairGeo() {
  // Shaggy moss hanging from crown and brow, and a small forest on its back.
  const b = new Builder(), r = new Rng(77);
  for (let i = 0; i < 90; i++) {
    const a = r.range(-1.45, 1.45), back = i % 3 === 0, x = Math.sin(a) * (back ? 2.6 : 2.35), z = back ? r.range(-0.8, 0.8) : -1.4 - Math.cos(a) * 1.75, y = back ? 5.6 : 6.15 - Math.abs(a) * 0.45, L = r.range(0.7, 1.7) * (Math.abs(a) < 0.55 && !back ? 0.55 : 1.15);
    const ox = x * 0.16, c = r.pick([0x5c6b38, 0x4b5a32, 0x74803f]);
    b.tube([{ x: x * 0.85, y: y + 0.3, z: z * 0.85 }, { x: x + ox, y: y - L * 0.35, z: z - 0.25 }, { x: x + ox * 1.4 + r.range(-0.2, 0.2), y: y - L, z: z - 0.15 }], [0.2, 0.15, 0.015], 5, { c, snow: 0.35 }, false);
  }
  for (let i = 0; i < 16; i++) { const a = r.range(-1, 1), x = a * 2.0, L = r.range(0.7, 1.9) * (1.2 - Math.abs(a) * 0.5); b.tube([{ x, y: 2.2, z: -3.0 + Math.abs(a) }, { x: x * 1.05, y: 1.8 - L * 0.4, z: -3.5 + Math.abs(a) }, { x: x + r.range(-0.2, 0.2), y: 1.6 - L, z: -3.2 + Math.abs(a) }], [0.36, 0.26, 0.02], 5, { c: r.pick([0x5c6b38, 0x4b5a32, 0x6b7340]), snow: 0.2 }, false); }
  const tr = spruce(5, 0), p = tr.getAttribute('position'), n = tr.getAttribute('normal'), co = tr.getAttribute('color'), ax = tr.getAttribute('aX'), ix = tr.getIndex()!;
  for (const [x, y, z, s, lean] of [[-2.2, 5.2, 2.2, 0.42, 0.25], [0.6, 5.6, 2.9, 0.55, -0.1], [2.6, 4.7, 2.3, 0.36, -0.3], [-0.6, 6.8, -0.9, 0.3, 0.1], [3.8, 3.8, 1.2, 0.3, -0.35], [-4.0, 3.9, 1.5, 0.33, 0.4]]) {
    const base = b.p.length / 3, cs = Math.cos(lean), sn = Math.sin(lean);
    for (let i = 0; i < p.count; i++) { const px = p.getX(i) * s, py = p.getY(i) * s; b.p.push(x + px * cs - py * sn, y + px * sn + py * cs, z + p.getZ(i) * s); b.n.push(n.getX(i) * cs - n.getY(i) * sn, n.getX(i) * sn + n.getY(i) * cs, n.getZ(i)); b.c.push(co.getX(i), co.getY(i), co.getZ(i)); b.x.push(ax.getX(i), ax.getY(i)); }
    for (let i = 0; i < ix.count; i++) b.i.push(base + ix.getX(i));
  }
  return b.build();
}
function eyeGeo() {
  const b = new Builder();
  b.blob(0, 0, 0, 0.5, 0.46, 0.42, (x, y, z) => { const r = Math.hypot(x, y); return z < 0 && r < 0.2 ? { c: 0x140a06 } : z < 0 && r < 0.62 ? { c: 0xffb01f, glow: 1.1 } : { c: 0xe8902a, glow: 0.45 }; }, 4);
  return b.build();
}
function lidGeo() { const b = new Builder(); b.blob(0, 0, 0, 0.6, 0.56, 0.5, (_x, y) => ({ c: y < -0.25 ? 0x4a4044 : 0x6e6266, snow: 0.8 }), 3); return b.build(); }
function jawGeo() {
  const c = new Clay();
  c.add(warp(ellipsoid([0, -0.35, -1.35], [2.05, 0.85, 1.75]), craggy(0.16)), STONE, 0.3, { snow: 0.3 });
  c.cut(ellipsoid([0, 0.35, -1.4], [1.55, 0.6, 1.35]), MOUTH, 0.18);
  c.add(mirror(limb([1.3, -0.2, -2.55], [1.42, 1.15, -2.95], 0.3, 0.05)), TUSK, 0.1);
  for (const x of [-0.6, 0, 0.65]) c.add(limb([x, -0.1, -2.75], [x, 0.38, -2.85], 0.19, 0.1), TUSK, 0.05);
  return c.mesh([-2.6, -1.6, -3.7], [2.6, 1.5, 0.8], 0.15);
}
function upperGeo() {
  const c = new Clay();
  c.add(warp(limb([0, 0, 0], [0, -4.6, 0], 1.45, 1.0), craggy(0.3)), STONE_D, 0.3, { snow: 1 });
  c.paint((x, y, z) => -1.4 - y + 0.4 * Math.sin(x * 2 + z * 2), MOSS, 0.5, { snow: 1 });
  return c.mesh([-2, -6, -2], [2, 1.9, 2], 0.24);
}
function foreGeo() {
  // Forearm and hand; elbow at the origin, fingers towards -y.
  const c = new Clay();
  c.add(warp(limb([0, 0, 0], [0, -4.2, 0], 1.02, 1.22), craggy(0.26)), STONE, 0.3, { snow: 1 });
  c.add(warp(ellipsoid([0, -5.2, -0.1], [1.5, 1.25, 0.85]), craggy(0.15)), STONE, 0.5, { snow: 0.7 });
  for (const [x, l] of [[-1.05, 1.5], [-0.35, 1.8], [0.4, 1.75], [1.08, 1.4]]) {
    c.add(limb([x, -5.9, -0.1], [x * 1.25, -5.9 - l * 0.55, -0.45], 0.42, 0.38), STONE, 0.18); c.add(limb([x * 1.25, -5.9 - l * 0.55, -0.45], [x * 1.3, -5.9 - l, -1.05], 0.38, 0.3), STONE, 0.14);
    c.add(limb([x * 1.3, -5.9 - l, -1.05], [x * 1.3, -6.2 - l, -1.5], 0.24, 0.06), 0x2f2a30, 0.05);
  }
  c.add(limb([1.2, -4.7, -0.3], [2.2, -5.5, -0.8], 0.45, 0.33), STONE, 0.2);
  return c.mesh([-2.4, -8.6, -2.1], [2.8, 1.4, 1.6], 0.19);
}

let geo: { head: THREE.BufferGeometry; hair: THREE.BufferGeometry; jaw: THREE.BufferGeometry; eye: THREE.BufferGeometry; lid: THREE.BufferGeometry; upper: THREE.BufferGeometry; fore: THREE.BufferGeometry } | null = null;
export const sculptTroll = () => (geo ??= { head: headGeo(), hair: hairGeo(), jaw: jawGeo(), eye: eyeGeo(), lid: lidGeo(), upper: upperGeo(), fore: foreGeo() });

/** The mountain that woke up. */
export class TrollModel {
  readonly root = new THREE.Group();
  private torso = new THREE.Group(); private jaw: THREE.Mesh; private lids: THREE.Mesh[] = [];
  private arms: { sh: THREE.Group; el: THREE.Group; side: number; slam: number; down: boolean }[] = [];
  readonly mat: THREE.ShaderMaterial; private headMat: THREE.ShaderMaterial;
  private face: THREE.Object3D[] = [];
  /** With the camera between its arms, only the arms are drawn. */
  set faceVisible(v: boolean) { for (const o of this.face) o.visible = v; }
  /** 0..1: how tightly the arms close in on the prey. */
  close = 0;
  awake = 0; open = 0; private phase = 0;
  readonly mouth = new THREE.Vector3(); readonly hands = [new THREE.Vector3(), new THREE.Vector3()];
  onSlam: (p: THREE.Vector3) => void = () => {};

  constructor(scene: THREE.Object3D) {
    const g = sculptTroll();
    this.mat = propMaterial({ rim: 0.6, snow: 1 }); this.headMat = propMaterial({ rim: 0.6, snow: 1 });
    const mk = (q: THREE.BufferGeometry, m = this.mat) => { const o = new THREE.Mesh(q, m); o.castShadow = o.receiveShadow = true; return o; };
    const head = mk(g.head), hair = mk(g.hair); this.jaw = mk(g.jaw); this.jaw.position.set(0, 2.25, -1.5);
    this.torso.add(head, hair, this.jaw); this.face.push(head, hair, this.jaw); this.root.add(this.torso);
    for (const side of [1, -1]) {
      const eye = mk(g.eye, this.headMat), lid = mk(g.lid); eye.position.set(side * 1.08, 4.6, -3.42); eye.rotation.y = side * -0.12; eye.rotation.x = -0.12; lid.position.copy(eye.position); this.torso.add(eye, lid); this.lids.push(lid); this.face.push(eye, lid);
      const sh = new THREE.Group(), el = new THREE.Group(); sh.position.set(side * 4.6, 2.3, 0.6); sh.rotation.order = 'YXZ'; el.position.y = -4.6;
      sh.add(mk(g.upper)); const f = mk(g.fore); if (side < 0) f.scale.x = -1; el.add(f); sh.add(el); this.torso.add(sh);
      this.arms.push({ sh, el, side, slam: 0, down: false });
    }
    scene.add(this.root);
  }

  /** `gait` 0 = asleep, 1 = charging. `grab` = both hands closing. */
  pose(dt: number, time: number, gait: number, roar: number, grab = 0) {
    this.phase += dt * 5.0 * gait;
    this.open += (roar - this.open) * damp(9, dt);
    const br = Math.sin(time * 1.1) * 0.5 + 0.5, bob = Math.sin(this.phase * 2) * gait, a = this.awake;
    this.torso.position.y = lerp(-0.2 + br * 0.14, 0.4 + bob * 0.45, a); this.torso.rotation.x = lerp(-0.3, -0.12 + this.open * 0.16 + Math.sin(this.phase * 2 + 0.6) * 0.06 * gait, a);
    this.torso.rotation.z = Math.sin(this.phase) * 0.07 * gait + (this.open > 0.3 ? Math.sin(time * 38) * 0.012 : 0); this.torso.rotation.y = Math.sin(this.phase) * 0.08 * gait;
    this.jaw.rotation.x = -0.04 - this.open * 0.62 - br * 0.05 * (1 - a); this.jaw.position.y = 2.25 - this.open * 0.35;
    this.headMat.uniforms.uGlowK.value = lerp(0.0, 1.0, smoothstep(0.1, 0.6, a)) * (0.9 + this.open * 0.8);
    const wide = smoothstep(0.15, 0.7, a); for (const l of this.lids) { l.position.y = 4.6 + wide * (0.46 + this.open * 0.1); l.position.z = -3.5 + wide * 0.1; l.scale.set(1, lerp(1, 0.62, wide), 1); }
    for (const [i, q] of this.arms.entries()) {
      const p = this.phase + (q.side > 0 ? 0 : Math.PI), up = Math.sin(p), fw = Math.cos(p), rest = 1 - gait;
      // Swimming down the slope: reach up and over, slam, drag.
      const shX = lerp(0.9, 1.5 + up * 0.95 + (up > 0 ? up * 0.5 : 0), gait), elX = lerp(0.5, 0.35 + clamp(-fw * 0.6 + 0.3) * 0.9, gait);
      q.sh.rotation.set(lerp(shX, 1.75, grab), q.side * lerp(-0.1 - rest * 0.45, 0.32, grab), q.side * lerp(lerp(0.3, 0.03, this.close) + rest * 0.15, 0.1, grab)); q.el.rotation.x = lerp(elX, 0.6, grab); q.el.rotation.z = 0;
      const down = up < -0.55; this.hands[i].set(0, -6.5, -0.8);
      q.el.updateWorldMatrix(true, false); q.el.localToWorld(this.hands[i]);
      if (down && !q.down && gait > 0.5) this.onSlam(this.hands[i]);
      q.down = down;
    }
    this.mouth.set(0, 2.4, -5); this.torso.localToWorld(this.mouth);
  }
}
