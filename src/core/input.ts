import type { Controls } from '../sim/player';
import { clamp } from './math';

export type Action = 'pause' | 'restart' | 'mute' | 'confirm';

/** Keyboard, touch and gamepad, boiled down to one set of controls. */
export class Input {
  private keys = new Set<string>(); private stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null; private jumpId: number | null = null; private boostId: number | null = null; private padPrev: boolean[] = [];
  touch = matchMedia('(pointer: coarse)').matches; lookBack = false; enabled = false;
  onAction: (a: Action) => void = () => {}; onTouchMode: () => void = () => {}; onStick: (s: { x: number; y: number; dx: number; dy: number } | null) => void = () => {};
  private pad: Controls = { x: 0, y: 0, jump: false, boost: false };

  constructor(zone: HTMLElement, boostBtn: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const inUi = (e.target as HTMLElement).closest?.('button, input, select, a');
      if (this.enabled && (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) || (e.code === 'Enter' && !inUi))) e.preventDefault();
      if (e.repeat) return; this.keys.add(e.code); if (this.touch) { this.touch = false; this.onTouchMode(); }
      if (e.code === 'Escape' || e.code === 'KeyP') this.onAction('pause'); else if (e.code === 'KeyR') this.onAction('restart'); else if (e.code === 'KeyM') this.onAction('mute'); else if ((e.code === 'Space' || e.code === 'Enter') && !inUi) this.onAction('confirm');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    const clear = () => { this.keys.clear(); this.stick = null; this.jumpId = this.boostId = null; this.onStick(null); }; addEventListener('blur', clear); document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
    zone.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') { if (e.button === 0) this.jumpId = e.pointerId; return; }
      if (!this.touch) { this.touch = true; this.onTouchMode(); }
      e.preventDefault(); zone.setPointerCapture(e.pointerId);
      if (e.clientX < innerWidth * 0.5 && !this.stick) { this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; this.onStick(this.stick); } else this.jumpId = e.pointerId;
    });
    zone.addEventListener('pointermove', (e) => {
      const s = this.stick; if (!s || e.pointerId !== s.id) return; const R = 52; s.dx = e.clientX - s.x; s.dy = e.clientY - s.y;
      // Let the stick follow the thumb, so a change of direction is always one small move away.
      const l = Math.hypot(s.dx, s.dy); if (l > R * 1.25) { const k = 1 - (R * 1.25) / l; s.x += s.dx * k; s.y += s.dy * k; s.dx *= 1 - k; s.dy *= 1 - k; } this.onStick(s);
    });
    const up = (e: PointerEvent) => { if (this.stick?.id === e.pointerId) { this.stick = null; this.onStick(null); } if (this.jumpId === e.pointerId) this.jumpId = null; if (this.boostId === e.pointerId) this.boostId = null; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    boostBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.boostId = e.pointerId; });
    for (const n of ['contextmenu', 'touchstart']) zone.addEventListener(n, (e) => e.preventDefault(), { passive: false });
  }

  private readPad() {
    const p = navigator.getGamepads?.().find((g) => g && g.connected), o = this.pad; o.x = o.y = 0; o.jump = o.boost = false; let back = false;
    if (p) {
      const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v), b = (i: number) => !!p.buttons[i]?.pressed;
      o.x = clamp(dz(p.axes[0]) + (b(15) ? 1 : 0) - (b(14) ? 1 : 0), -1, 1); o.y = clamp(-dz(p.axes[1]) + (b(12) ? 1 : 0) - (b(13) ? 1 : 0), -1, 1); o.jump = b(0); o.boost = b(2) || b(7) || b(5); back = b(4) || b(3);
      const now = p.buttons.map((q) => q.pressed), edge = (i: number) => now[i] && !this.padPrev[i]; if (edge(9)) this.onAction('pause'); if (edge(8)) this.onAction('restart'); if (edge(0)) this.onAction('confirm'); this.padPrev = now;
    }
    return back;
  }

  read(): Controls {
    const back = this.readPad(), k = (...c: string[]) => c.some((q) => this.keys.has(q)), s = this.stick;
    let x = (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0) + this.pad.x, y = (k('ArrowUp', 'KeyW') ? 1 : 0) - (k('ArrowDown', 'KeyS') ? 1 : 0) + this.pad.y;
    if (s) { const q = s.dx / 46, w = -s.dy / 46; x += Math.sign(q) * Math.pow(Math.min(1, Math.abs(q)), 1.25); y += Math.abs(w) > 0.55 ? Math.sign(w) * Math.min(1, Math.abs(w)) : 0; }
    this.lookBack = back || k('KeyC', 'KeyQ');
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1), jump: k('Space') || this.jumpId !== null || this.pad.jump, boost: k('ShiftLeft', 'ShiftRight', 'KeyE', 'KeyX') || this.boostId !== null || this.pad.boost };
  }
  reset() { this.keys.clear(); this.jumpId = this.boostId = null; }
}
