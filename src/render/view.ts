import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapAngle, type V3 } from '../core/math';
import { HATS, SKIS } from '../core/wardrobe';
import type { GameEvent } from '../sim/events';
import { AHEAD, type Game } from '../sim/game';
import { Player } from '../sim/player';
import { GhostPlayer } from '../sim/ghost';
import { env, grade, makeNoiseTexture, setTimeOfDay } from './env';
import { Particles, Snowfall } from './particles';
import { Post } from './post';
import { Sky } from './sky';
import { Tomte } from './tomte';
import { Tracks } from './tracks';
import { TrollModel } from './troll';
import { World } from './world';

export type Quality = 'low' | 'medium' | 'high';
export type Shot = 'title' | 'intro' | 'chase' | 'caught';
const QUALITY = {
  low: { shadow: 1024, samples: 0, bloom: 4, aurora: 10, scale: 1, flakes: 350, parts: 500, dense: false, ahead: 640 },
  medium: { shadow: 2048, samples: 4, bloom: 5, aurora: 16, scale: 1.5, flakes: 700, parts: 900, dense: true, ahead: 760 },
  high: { shadow: 4096, samples: 4, bloom: 6, aurora: 26, scale: 2, flakes: 1100, parts: 1500, dense: true, ahead: AHEAD - 40 },
};

/** Draws the game. Owns the camera and everything that shimmers. */
export class View {
  readonly ren: THREE.WebGLRenderer; private scene = new THREE.Scene(); readonly cam = new THREE.PerspectiveCamera(60, 1, 0.15, 1600);
  private sun = new THREE.DirectionalLight(0xffffff, 1); private post: Post; private sky: Sky; readonly world: World; private parts: Particles; private snowfall: Snowfall; private tracks: Tracks;
  readonly tomte: Tomte; readonly troll: TrollModel; private ghost: Tomte | null = null; private ghostP: Player | null = null; private ghostD: GhostPlayer | null = null;
  shot: Shot = 'title'; private shotT = 0; time = 0; game!: Game; private q: (typeof QUALITY)['high'];
  private camPos = new THREE.Vector3(); private camLook = new THREE.Vector3(); private camYaw = 0; private camY = 0; private camRoll = 0; private fov = 60; private trauma = 0; private fromPos = new THREE.Vector3(); private fromLook = new THREE.Vector3(); private back = 0;
  lookBack = false; shakeOn = true; /** Where on the screen the picture should be centred, as a fraction of its size. */ focus = { x: 0, y: 0 }; private foc = { x: 0, y: 0 }; /** 0 for the summit view, 1 for a close look at what the tomte is wearing. */ cabin = 0; private cab = 0; private roar = 0; private flash = 0; fade = 0; private lastPos: V3 = { x: 0, y: 0, z: 0 }; private pos: V3 = { x: 0, y: 0, z: 0 }; private trackW = 0.08; private trackD = 0.5; private puffT = 0; private sprayT = 0; private hush = 0; private pixel = 1; aspect = 1;
  private L = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, readonly quality: Quality) {
    this.q = QUALITY[quality];
    this.ren = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.ren.toneMapping = THREE.NoToneMapping; this.ren.shadowMap.enabled = true; this.ren.shadowMap.type = THREE.PCFShadowMap; this.ren.info.autoReset = false;
    env.uNoise.value = makeNoiseTexture();
    this.sky = new Sky(this.q.aurora); this.world = new World(this.q.ahead, this.q.dense); this.parts = new Particles(this.q.parts); this.snowfall = new Snowfall(this.q.flakes); this.tracks = new Tracks(quality === 'high' ? 2048 : 1024);
    this.scene.add(this.sky.mesh, this.world.group, this.parts.mesh, this.snowfall.mesh, this.sun, this.sun.target);
    this.tomte = new Tomte(this.scene); this.troll = new TrollModel(this.scene); this.troll.root.scale.setScalar(1.6);
    this.troll.onSlam = (p) => this.slam(p);
    const s = this.sun.shadow; this.sun.castShadow = true; s.mapSize.set(this.q.shadow, this.q.shadow); const R = 92; s.camera.left = -R; s.camera.right = R; s.camera.top = R; s.camera.bottom = -R; s.camera.near = 5; s.camera.far = 420; s.bias = -0.0007; s.normalBias = 0.05; s.radius = 1.6;
    this.post = new Post(this.ren, this.q.samples, this.q.bloom);
  }

  resize(w: number, h: number, dpr: number) {
    this.pixel = Math.min(dpr, this.q.scale); this.ren.setPixelRatio(1); this.ren.setSize(Math.round(w * this.pixel), Math.round(h * this.pixel), false);
    this.post.resize(Math.round(w * this.pixel), Math.round(h * this.pixel)); this.cam.aspect = this.aspect = w / h;
  }
  /** Trade sharpness for smoothness when a device struggles. */
  setScale(k: number, w: number, h: number, dpr: number) { const s = this.q.scale; this.q = { ...this.q, scale: clamp(k, 0.5, 2) }; if (this.q.scale !== s) this.resize(w, h, dpr); }
  get scale() { return Math.min(this.pixel, this.q.scale); }

  start(g: Game, record: number, ghost?: number[]) {
    this.game = g; this.world.reset(g.course, record); this.tracks.reset(); this.parts.clear(); this.tomte.settle();
    const p = g.player.pos; this.pos = { ...p }; this.lastPos = { ...p }; this.camY = p.y; this.camYaw = 0; this.snapped = true; this.trauma = 0; this.back = 0; this.lookBack = false; this.hush = 0;
    this.ghost?.dispose(); this.ghost = null; this.ghostD = null;
    if (ghost && ghost.length > 80) { this.ghost = new Tomte(this.scene, true); this.ghostP = new Player(g.course); this.ghostD = new GhostPlayer(ghost); }
  }
  wear(hat: string, skis: string) { this.tomte.wear(HATS.find((h) => h.id === hat) ?? HATS[0], SKIS.find((s) => s.id === skis) ?? SKIS[0]); }
  /** Jump straight to a shot, without a camera move. */
  jumpTo(s: Shot) { this.cut(s); this.foc.x = this.focus.x; this.foc.y = this.focus.y; this.cab = this.cabin; this.snapped = true; }
  cut(s: Shot) { this.fromPos.copy(this.camPos); this.fromLook.copy(this.camLook); this.shot = s; this.shotT = 0; }
  roarNow(t = 1.3) { this.roar = t; this.shake(0.7); }
  shake(v: number) { if (this.shakeOn) this.trauma = Math.min(1, this.trauma + v); }

  // ----------------------------------------------------------------- effects

  private rnd(a: number, b: number) { return a + Math.random() * (b - a); }
  private burst(x: number, y: number, z: number, n: number, sp: number, size: number, up = 1) {
    const v = this.game.player.vel;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = this.rnd(0.2, 1) * sp; this.parts.emit(x + Math.cos(a) * 0.3, y + 0.1, z + Math.sin(a) * 0.3, Math.cos(a) * s + v.x * 0.45, this.rnd(0.3, 1.2) * sp * 0.6 * up, Math.sin(a) * s + v.z * 0.45, this.rnd(0.5, 1.2) * size, this.rnd(0.45, 1.1), { grow: 2.6, g: 7, a: 0.75 }); }
  }
  private slam(p: THREE.Vector3) {
    const g = this.game; if (!g) return; const y = g.course.terrain(p.x, -p.z), near = clamp(1 - (p.z - this.pos.z) / 60);
    for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28, s = this.rnd(3, 9); this.parts.emit(p.x, y + 0.5, p.z, Math.cos(a) * s, this.rnd(3, 9), Math.sin(a) * s - g.troll.speed * 0.6, this.rnd(1, 2.6), this.rnd(0.6, 1.3), { grow: 1.6, g: 8, a: 0.7 }); }
    this.shake(near * 0.34); this.onSlam(near);
  }
  onSlam: (near: number) => void = () => {};

  handle(e: GameEvent) {
    const g = this.game, p = g.player, { x, y, z } = p.pos;
    switch (e.t) {
      case 'jump': this.burst(x, y, z, 6, 2.5, 0.28); break;
      case 'land': this.tomte.thump(e.impact); this.shake(clamp(e.impact / 45, 0, 0.42)); this.burst(x, y, z, Math.round(clamp(e.impact * 1.4, 4, 26)), clamp(e.impact * 0.5, 2, 7), 0.42); this.tracks.dent(x, z, clamp(e.impact * 0.06, 0.3, 0.9), 0.5); if (e.q === 'perfect' && e.air > 0.9) this.flash = 0.55; break;
      case 'crash': this.shake(0.75); this.burst(x, y + 0.5, z, 34, 6, 0.6, 1.5); break;
      case 'burst': this.shake(0.3); this.burst(x, y + 0.8, z, 40, 7, 0.65, 1.4); this.tomte.settle(); break;
      case 'stumble': this.shake(0.4); this.burst(x, y + 0.3, z, 14, 4, 0.4); break;
      case 'spark': this.world.takeSpark(e.spark.id); for (let i = 0; i < (e.spark.big ? 12 : 5); i++) this.parts.emit(e.spark.x, e.spark.y, e.spark.z, this.rnd(-3, 3) + p.vel.x * 0.75, this.rnd(-1, 4), this.rnd(-3, 3) + p.vel.z * 0.75, this.rnd(0.05, 0.13), this.rnd(0.25, 0.6), { kind: 1, r: 2.6, gr: 1.3, b: 0.35, g: 4, grow: -0.6, a: 1 }); break;
      case 'near': this.world.rattle(e.obj); if (e.obj.type !== 'rock') for (let i = 0; i < 16; i++) this.parts.emit(e.obj.x + this.rnd(-1, 1), e.obj.y + this.rnd(1, 5) * Math.min(1, e.obj.s), e.obj.z + this.rnd(-1, 1), this.rnd(-1, 1), this.rnd(-1, 0.5), this.rnd(-1, 1), this.rnd(0.12, 0.4), this.rnd(0.7, 1.5), { g: 5, grow: 1.4 }); break;
      case 'smash': this.world.refresh(); this.shake(0.25); for (let i = 0; i < 26; i++) this.parts.emit(e.obj.x, e.obj.y + this.rnd(0.3, 2), e.obj.z, this.rnd(-5, 5) + p.vel.x * 0.6, this.rnd(1, 7), this.rnd(-5, 5) + p.vel.z * 0.6, this.rnd(0.12, 0.5), this.rnd(0.5, 1.1), { g: 12, grow: 1 }); break;
      case 'gate': if (e.clean) this.world.refresh(); break;
      case 'boost': if (e.on) { this.shake(0.22); this.flash = 0.4; } break;
      case 'throw': this.roar = 0.8; break;
      case 'boulderLand': { const o = e.obj; this.shake(clamp(1 - Math.hypot(o.x - x, o.z - z) / 55, 0, 1) * 0.65); this.tracks.dent(o.x, o.z, 2.2, 1); for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28, s = this.rnd(2, 10); this.parts.emit(o.x, o.y + 0.3, o.z, Math.cos(a) * s, this.rnd(3, 11), Math.sin(a) * s, this.rnd(0.5, 1.5), this.rnd(0.6, 1.4), { grow: 1.6, g: 12 }); } break; }
      case 'danger': if (e.on) this.roar = 1.1; break;
      case 'chasmFail': this.fade = 1; break;
      case 'biome': if (e.index) this.shake(0); break;
    }
  }

  private snowSpray(dt: number) {
    const p = this.game.player; if (p.mode !== 'ground' || p.speed < 5) return;
    const { x, y, z } = this.pos, amt = clamp(Math.abs(p.slip) * 3.2 + Math.abs(p.steer) * 0.55 + p.brake * 1.2) * clamp(p.speed / 24) * (1 - p.ice * 0.55) + 0.06;
    this.sprayT += dt * amt * 95; const side = -Math.sign(p.steer || p.slip || 1), rx = Math.cos(p.yaw), rz = Math.sin(p.yaw);
    while (this.sprayT > 1) {
      this.sprayT--; const f = Math.random(), s = side * this.rnd(1.5, 7.5) * (0.25 + amt), t = this.rnd(-0.7, 0.9);
      this.parts.emit(x + rx * side * 0.22 - Math.sin(p.yaw) * t, y + 0.06, z + rz * side * 0.22 + Math.cos(p.yaw) * t, p.vel.x * this.rnd(0.25, 0.65) + rx * s, p.vel.y * 0.5 + this.rnd(0.6, 4.4) * (0.3 + amt), p.vel.z * this.rnd(0.25, 0.65) + rz * s, 0.1 + f * f * 0.42, this.rnd(0.35, 0.95), { grow: 2.4, g: 9, drag: 1.7, a: 0.7 });
    }
  }
  private avalanche(dt: number, x: number, z: number, vis: number) {
    if (vis <= 0) return; this.puffT += dt * 62 * vis; const c = this.game.course, sp = this.game.troll.speed;
    while (this.puffT > 1) {
      this.puffT--; const u = (Math.random() + Math.random() - 1) * 26, zz = z - 7 + Math.abs(u) * 0.55 + this.rnd(-3, 7), xx = x + u, y = c.terrain(xx, -zz);
      this.parts.emit(xx, y + this.rnd(0, 2), zz, this.rnd(-2, 2) + u * 0.12, this.rnd(2, 8), -sp * this.rnd(0.75, 1.05), this.rnd(1.6, 3.6), this.rnd(0.9, 1.9), { grow: 1.5, g: 4, drag: 0.35, a: 0.85 });
    }
  }

  // ------------------------------------------------------------------ frame

  /** Catch up after the simulation has moved without us. */
  snap() { const p = this.game.player.pos; this.pos = { ...p }; this.lastPos = { ...p }; this.camY = p.y; this.camYaw = this.game.course.yawAt(-p.z); this.snapped = true; this.tomte.settle(); this.world.update(-p.z, 0, true); }
  private snapped = true;

  /** Draw one frame. `alpha` blends between the last two simulation steps. */
  frame(dt: number, prev: V3, alpha: number) {
    const g = this.game, p = g.player, t = g.troll; this.time += dt; this.shotT += dt; const time = this.time;
    env.uTime.value = time; const { pos } = this;
    pos.x = lerp(prev.x, p.pos.x, alpha); pos.y = lerp(prev.y, p.pos.y, alpha); pos.z = lerp(prev.z, p.pos.z, alpha);
    const d = -pos.z, c = g.course; setTimeOfDay(Math.max(0, d)); this.sky.update(d);
    this.world.update(d, dt); this.world.setBoulders(t.shots);

    const heat = this.shot === 'title' ? 0 : t.heat;
    this.tomte.pose(p, pos.x, pos.y, pos.z, dt, time, heat);
    if (this.ghost && this.ghostD && this.ghostP) { const on = this.shot !== 'title' && this.ghostD.at(g.time, this.ghostP), far = Math.abs(this.ghostP.pos.z - pos.z); this.ghost.setVisible(on && far < 160); if (on) { this.ghost.pose(this.ghostP, this.ghostP.pos.x, this.ghostP.pos.y, this.ghostP.pos.z, dt, time, 0); this.ghost.mat.uniforms.uAlpha.value = smoothstep(1.5, 6, far); } }

    // Lantern light: warm, alive, and stronger while it is being burnt.
    const fl = this.tomte.flame * (0.92 + 0.08 * Math.sin(time * 17) * Math.sin(time * 7.3)), lamp = Math.max(env.uLamp.value, p.boosting ? 0.75 : 0);
    env.uPL.value[0].set(this.tomte.lampWorld.x, this.tomte.lampWorld.y, this.tomte.lampWorld.z, 15 + (p.boosting ? 8 : 0)); env.uPC.value[0].setRGB(1.9 * fl * lamp, 0.92 * fl * lamp, 0.33 * fl * lamp);
    if (p.boosting && dt > 0) for (let i = 0; i < 3; i++) { const l = this.tomte.lampWorld; this.parts.emit(l.x, l.y, l.z, p.vel.x * 0.72 + this.rnd(-1.2, 1.2), p.vel.y * 0.7 + this.rnd(0, 2), p.vel.z * 0.72, this.rnd(0.06, 0.2), this.rnd(0.25, 0.6), { kind: 1, r: 3.2, gr: 1.2, b: 0.22, g: -1.5, grow: -0.7, a: 1 }); }

    // Troll
    const tr = this.troll, caught = this.shot === 'caught', gap = caught ? 13.5 : t.gap > 32 ? t.gap : lerp(10.5, 32, clamp((t.gap - 4) / 28)), // The body stays behind the lens; its hands reach past us.
      tz = this.shot === 'title' ? 30 : pos.z + gap, tx = this.shot === 'title' ? 1.5 : lerp(1.5, t.x, clamp(d / 40)), far = tz - pos.z;
    this.roar = Math.max(0, this.roar - dt); tr.awake += ((this.shot === 'title' ? 0 : 1) - tr.awake) * damp(3.2, dt);
    const seen = this.shot !== 'chase' || far < 75 || this.back > 0.05; tr.root.visible = seen;
    tr.faceVisible = this.shot !== 'chase' || this.back > 0.4 || tz - this.camPos.z > 9; tr.close = this.shot === 'chase' ? smoothstep(30, 14, t.gap) : 0;
    if (seen) { tr.root.position.set(tx, c.terrain(tx, -tz) - 1.6, tz); tr.root.rotation.x = -Math.atan(c.grade(-tz)) * 0.6; tr.root.rotation.y = caught ? 0 : -(pos.x - tx) * 0.02; tr.pose(dt, time, this.shot === 'title' || caught ? 0 : smoothstep(0, 1.6, this.shotT + (this.shot === 'chase' ? 9 : 0)), this.roar > 0 ? 1 : caught ? 0.55 : 0.12 + heat * 0.2, caught ? smoothstep(0.1, 0.6, this.shotT) : 0); }
    this.avalanche(dt, tx, tz, this.shot === 'title' || caught ? 0 : seen ? 1 : 0);
    if (this.shot === 'title' && Math.random() < dt * 5 && Math.sin(time * 1.1) > 0.3) this.parts.emit(tr.mouth.x + this.rnd(-1, 1), tr.mouth.y + 1.4, tr.mouth.z - 1, this.rnd(-0.4, 0.4), 0.4, -1.6, 0.6, 2.2, { grow: 2.6, g: -0.3, drag: 0.8, a: 0.28 });

    this.snowSpray(dt); this.parts.update(dt);
    // Press the skis into the snow.
    const lp = this.lastPos, moved = Math.hypot(pos.x - lp.x, pos.z - lp.z);
    if (moved > 0.04 && moved < 6) {
      const w0 = this.trackW, d0 = this.trackD;
      if (p.mode === 'ground') {
        const rx = Math.cos(p.yaw), rz = Math.sin(p.yaw), k = damp(16, dt); this.trackW += (0.075 + Math.abs(p.slip) * 0.34 + p.brake * 0.2 - w0) * k; this.trackD += (0.55 * (1 - p.ice * 0.6) - d0) * k;
        for (const s of [-0.15, 0.15]) this.tracks.groove(lp.x + rx * s, lp.z + rz * s, pos.x + rx * s, pos.z + rz * s, w0, this.trackW, d0, this.trackD);
      } else if (p.mode === 'tumble' && pos.y < c.terrain(pos.x, d) + 0.4) { this.trackW = 0.35 + p.ball * 0.5; this.tracks.groove(lp.x, lp.z, pos.x, pos.z, w0, this.trackW, 0.75, 0.75); }
    }
    if (moved > 0.04) { lp.x = pos.x; lp.y = pos.y; lp.z = pos.z; }
    this.tracks.update(this.ren, pos.x, pos.z);

    this.camera(dt, d, heat);
    this.light(d);
    this.hush += ((p.mode === 'air' ? 1 : 0) - this.hush) * damp(3, dt);
    const biome = c.biomeAt(d); this.snowfall.update(dt, this.shot === 'chase' ? p.vel : { x: 0, y: 0, z: 0 }, biome === 'trollwood' || biome === 'fell' ? 0.9 : biome === 'ravine' ? 0.6 : 0.4);
    this.flash = Math.max(0, this.flash - dt * 2.4); this.fade = Math.max(0, this.fade - dt * 1.3); this.tomte.mat.uniforms.uFlash.value = this.flash * 0.4;
    const u = this.post.comp.uniforms; u.uTime.value = time % 10; u.uBlur.value += ((p.boosting ? 1 : clamp((p.speed - 36) / 24) * 0.45) * (this.shakeOn ? 1 : 0.3) - u.uBlur.value) * damp(6, dt); u.uCold.value += (heat * 0.75 * (this.shot === 'chase' ? 1 : 0) - u.uCold.value) * damp(3, dt); u.uFade.value = Math.min(1, this.fade * 1.5);
    this.ren.info.reset(); this.post.render(this.scene, this.cam);
  }

  private light(d: number) {
    // Follow the player with the shadow box, in whole texels, so shadows do not crawl.
    const s = env.uSunDir.value, c = this.L.set(this.pos.x + this.game.course.slopeX(d) * 50, this.pos.y - 18, this.pos.z - (this.shot === 'chase' || this.shot === 'intro' ? 58 : -8)), R = 92, tx = (2 * R) / this.q.shadow;
    const r = this.a.crossVectors(new THREE.Vector3(0, 1, 0), s).normalize(), u = this.b.crossVectors(s, r), cr = Math.round(c.dot(r) / tx) * tx - c.dot(r), cu = Math.round(c.dot(u) / tx) * tx - c.dot(u);
    c.addScaledVector(r, cr).addScaledVector(u, cu); this.sun.target.position.copy(c); this.sun.position.copy(c).addScaledVector(s, 210); this.sun.updateMatrixWorld(); this.sun.target.updateMatrixWorld();
  }

  private camera(dt: number, d: number, heat: number) {
    const p = this.game.player, c = this.game.course, { pos } = this, a = this.a, l = this.b, tall = clamp(1.25 - this.aspect, 0, 0.8), k = (r: number) => damp(r, dt);
    const vy = p.speed > 3 ? Math.atan2(p.vel.x, -p.vel.z) : p.yaw, cyaw = c.yawAt(d + 14);
    this.camYaw += wrapAngle(lerp(vy, cyaw, 0.4) - this.camYaw) * k(4.2);
    this.camY += (pos.y - this.camY) * k(p.mode === 'air' ? 7 : 13); if (Math.abs(this.camY - pos.y) > 6) this.camY = pos.y - Math.sign(pos.y - this.camY) * 6;
    this.back += ((this.lookBack && this.shot === 'chase' ? 1 : 0) - this.back) * k(10);
    // Behind the shoulder, looking down the line.
    const sx = Math.sin(this.camYaw), cz = Math.cos(this.camYaw), grd = clamp(c.grade(d), 0.1, 0.7), dist = 4.9 + tall * 2.0 + clamp(p.speed / 45) * 1.3 + (p.boosting ? 0.9 : 0) + heat * 1.1, h = 2.0 + tall * 0.9 + this.hush * 1.1 + heat * 0.5;
    a.set(pos.x - sx * dist, this.camY + dist * grd * 0.72 + h, pos.z + cz * dist);
    const la = 8 + clamp(p.speed / 40) * 4; l.set(pos.x + sx * la, this.camY - la * grd * 0.95 + 0.15 - this.hush * 0.8, pos.z - cz * la);
    if (this.back > 0.01) { a.lerp(this.L.set(pos.x + sx * 5.5, this.camY + 1.5, pos.z - cz * 5.5), smoothstep(0, 1, this.back)); l.lerp(this.L.set(pos.x - sx * 20, this.camY + 4.6, pos.z + cz * 20), smoothstep(0, 1, this.back)); }
    let fov = 60 + tall * 14 + clamp((p.speed - 14) / 32) * 15 + this.post.comp.uniforms.uBlur.value * 7, roll = -p.steer * 0.045 * clamp(p.speed / 30);

    const wide = clamp((this.aspect - 0.9) / 0.9);
    const title = (P: THREE.Vector3, Q: THREE.Vector3) => { const s = Math.sin(this.time * 0.22), y = c.terrain(0, 0); P.set(lerp(-0.6, -2.7, wide) + s * 0.25, y + 0.72 + Math.sin(this.time * 0.31) * 0.06, lerp(-6.6, -4.5, wide)); Q.set(lerp(0.4, -1.35, wide), y + lerp(3.3, 2.1, wide), 6); };
    this.cab += (this.cabin - this.cab) * k(5); this.foc.x += (this.focus.x - this.foc.x) * k(6); this.foc.y += (this.focus.y - this.foc.y) * k(6);
    if (this.shot === 'title') {
      title(a, l); fov = lerp(62, 44, wide); roll = 0;
      if (this.cab > 0.002) { const e = smoothstep(0, 1, this.cab), y = c.terrain(0, 0), s = Math.sin(this.time * 0.5) * 0.5; a.lerp(this.L.set(lerp(-1.5, -0.9, wide) + s, y + 1.15, lerp(-6.1, -3.5, wide)), e); l.lerp(this.L.set(0, y + lerp(0.95, 0.82, wide), 0), e); fov = lerp(fov, 40, e); } this.camPos.copy(a); this.camLook.copy(l); this.fov = fov;
    } else if (this.shot === 'intro') { // Swing round the shoulder as the troll wakes.
      const t = clamp(this.shotT / 1.9), e = t * t * (3 - 2 * t); const ang = lerp(Math.atan2(this.fromPos.x - pos.x, this.fromPos.z - pos.z), 0, e), r0 = Math.hypot(this.fromPos.x - pos.x, this.fromPos.z - pos.z), r = lerp(r0, dist, e) + Math.sin(e * 3.14) * 0.8;
      this.L.set(pos.x + Math.sin(ang) * r, lerp(this.fromPos.y, a.y, e), pos.z + Math.cos(ang) * r); a.copy(this.L); l.lerpVectors(this.fromLook, l, smoothstep(0.35, 1, t)); fov = lerp(this.fov, fov, e); this.camPos.copy(a); this.camLook.copy(l); if (t >= 1) { this.shot = 'chase'; this.shotT = 0; }
    } else if (this.shot === 'caught') { // Round to the front, to see what everyone was running from.
      const e = smoothstep(0, 1, clamp(this.shotT / 1.25)), side = wide > 0.3 ? 1 : 0.35, f = this.fromPos, a0 = Math.atan2(f.x - pos.x, f.z - pos.z), a1 = -2.86 - (1 - side) * 0.12 - this.shotT * 0.012, ang = lerp(a0 > 1 ? a0 - 6.283 : a0, a1, e), r = lerp(Math.hypot(f.x - pos.x, f.z - pos.z), 8.6 + tall * 5.5, e);
      a.set(pos.x + Math.sin(ang) * r, lerp(f.y, pos.y + 1.0, e) + Math.sin(e * 3.14) * 0.6, pos.z + Math.cos(ang) * r); l.lerpVectors(this.fromLook, this.L.set(pos.x, pos.y + 5.0 + tall * 3, pos.z + 6), smoothstep(0, 0.75, e)); fov = 58 + tall * 10; this.camPos.copy(a); this.camLook.copy(l); }
    else if (this.snapped) { this.camPos.copy(a); this.camLook.copy(l); this.snapped = false; }
    else { this.camPos.x += (a.x - this.camPos.x) * k(20); this.camPos.y += (a.y - this.camPos.y) * k(16); this.camPos.z = a.z; this.camLook.lerp(l, k(14)); this.camLook.z = l.z; if (this.back > 0.01) { this.camPos.copy(a); this.camLook.copy(l); } }
    const ground = c.surface(this.camPos.x, this.camPos.z, this.camPos.y) + (this.shot === 'chase' ? 0.95 : 0.35); if (this.camPos.y < ground) this.camPos.y = ground;
    this.fov += (fov - this.fov) * k(5); this.camRoll += (roll - this.camRoll) * k(5); this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const sh = this.trauma * this.trauma + (this.shot === 'chase' && this.shakeOn ? heat * heat * 0.05 : 0), T = this.time * 31;
    this.cam.position.copy(this.camPos); this.cam.position.x += Math.sin(T * 1.1) * sh * 0.32; this.cam.position.y += Math.sin(T * 1.37 + 1) * sh * 0.3;
    this.cam.up.set(0, 1, 0); this.cam.lookAt(this.camLook); this.cam.rotateZ(this.camRoll + Math.sin(T * 0.9 + 2) * sh * 0.05); this.cam.rotateX(Math.sin(T * 1.7) * sh * 0.018);
    this.cam.fov = this.fov; if (Math.abs(this.foc.x) + Math.abs(this.foc.y) > 0.001) this.cam.setViewOffset(1000 * this.aspect, 1000, -this.foc.x * 1000 * this.aspect, -this.foc.y * 1000, 1000 * this.aspect, 1000); else this.cam.clearViewOffset(); this.cam.updateProjectionMatrix();
  }
  get exposure() { return grade.exposure; }
}
