/** The wordmark: hand-cut letters in Falu red under fresh snow. The troll watches from the O. */
interface Glyph { w: number; out: string; hole?: string; tops: [number, number, number][] }
const G: Record<string, Glyph> = {
  T: { w: 76, out: 'M0 5 75 0 73 27 51 28 50 100 24 98 25 30 2 32Z', tops: [[0, 75, 3]] },
  R: { w: 74, out: 'M0 2 50 0 69 15 68 45 53 59 74 98 46 100 31 66 26 66 26 100 0 98Z', hole: 'M26 23 41 23 45 28 44 39 40 44 26 44Z', tops: [[0, 58, 2]] },
  O: { w: 78, out: 'M38 -2 76 32 75 68 38 102 1 68 0 32Z', hole: 'M38 28 56 44 55 58 38 74 21 58 20 44Z', tops: [[14, 62, 12]] },
  L: { w: 60, out: 'M0 0 27 3 26 74 59 70 57 100 0 99Z', tops: [[0, 27, 2]] },
  S: { w: 68, out: 'M62 4 59 31 35 27 27 33 66 57 67 80 47 101 3 96 6 70 35 76 40 70 2 46 1 21 21 0Z', tops: [[12, 62, 2]] },
  K: { w: 76, out: 'M0 0 26 2 26 38 46 0 75 3 49 48 77 99 47 101 26 62 26 100 0 98Z', tops: [[0, 26, 1], [45, 75, 2]] },
  E: { w: 62, out: 'M0 0 60 3 58 28 26 27 26 38 51 39 50 60 26 61 26 74 61 71 59 101 0 99Z', tops: [[0, 60, 2]] },
  D: { w: 72, out: 'M0 0 41 1 71 28 70 71 41 101 0 98Z', hole: 'M26 27 35 27 46 39 45 62 35 73 26 72Z', tops: [[0, 50, 2]] },
};
const TILT = [-1.5, 1, 0, 1.4, -1, 1, -1.2, 0.8, 1.3, -1.4], RISE = [2, -2, 0, 1, -2, -1, 2, -2, 1, 0];

function snow([x0, x1, y]: [number, number, number], k: number) {
  const n = Math.max(2, Math.round((x1 - x0) / 15)), w = (x1 - x0 + 6) / n; let d = `M${x0 - 3} ${y + 5}`, b = '';
  for (let i = 0; i < n; i++) { const a = x0 - 3 + i * w, h = 9 + ((i * 7 + k * 3) % 5); d += ` Q${a + w * 0.5} ${y - h} ${a + w} ${y - (i === n - 1 ? -5 : 4)}`; }
  for (let i = n; i > 0; i--) { const a = x0 - 3 + i * w, h = 5 + ((i * 5 + k * 2) % 9); b += ` Q${a - w * 0.5} ${y + h + 6} ${a - w} ${y + 5}`; }
  return `<path d="${d}${b}Z" fill="#fff"/><path d="${`M${x0 - 3} ${y + 5}`}${b.split(' Q').slice(1).reverse().map(() => '').join('')}" fill="none"/>`;
}
function word(w: string, x: number, y: number, k0: number) {
  let out = '', cx = x;
  [...w].forEach((c, i) => {
    const g = G[c], k = k0 + i, tr = `translate(${cx} ${y + RISE[k]}) rotate(${TILT[k]} ${g.w / 2} 50)`, d = g.out + (g.hole ?? '');
    const eye = c === 'O' ? `<g class="eye"><path d="${g.hole}" fill="#ffb01f"/><path d="M38 34 45 51 38 68 31 51Z" fill="#140a06"/><path d="M29 42l4 3-3 3z" fill="#fff" opacity=".8"/></g><path class="eyelid" d="${g.hole}" fill="#8f2118"/>` : '';
    out += `<g transform="${tr}"><path d="${g.out}" transform="translate(3.5 6)" fill="#3a0d10"/><path d="${d}" fill-rule="evenodd" fill="url(#falu)"/><path d="${d}" fill="none" stroke="#e9674a" stroke-width="1.6" opacity=".55"/>${eye}${g.tops.map((q) => snow(q, k)).join('')}</g>`;
    cx += g.w + 7;
  });
  return { out, w: cx - x - 7 };
}
export function logo(): string {
  const a = word('TROLL', 0, 0, 0), b = word('SKRED', 0, 0, 5), W = Math.max(a.w, b.w);
  const up = word('TROLL', (W - a.w) / 2, 14, 0).out, dn = word('SKRED', (W - b.w) / 2, 130, 5).out;
  return `<svg class="logo" viewBox="-8 -2 ${W + 20} 246" role="img" aria-label="Trollskred"><defs><linearGradient id="falu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d43a26"/><stop offset="1" stop-color="#97231a"/></linearGradient></defs>${dn}${up}</svg>`;
}
