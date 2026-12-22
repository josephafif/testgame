/** The few DOM helpers the interface needs. */
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
export const btn = (cls: string, html: string, fn: (e: MouseEvent) => void, label?: string) => { const b = el('button', cls, html); b.type = 'button'; if (label) { b.setAttribute('aria-label', label); b.title = label; } b.addEventListener('click', fn); return b; };
export const add = <T extends HTMLElement>(p: T, ...c: (HTMLElement | null)[]): T => { for (const q of c) if (q) p.append(q); return p; };
/** Restart a CSS animation. */
export const replay = (e: HTMLElement, cls: string) => { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); };
