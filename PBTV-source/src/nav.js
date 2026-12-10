// Spatial navigation for the TV remote.
// Focusable elements carry [data-f]. Containers with [data-group] remember their last
// focused child (so moving between rows returns to where you were, like Netflix).
// [data-sx] / [data-sy] mark horizontal / vertical scrollers kept in view automatically.
import { getScale } from './util.js';

function appRoot() { return document.getElementById('app'); }
function usable(el, root) { return el && root && root.contains(el) && el.offsetParent !== null; }

function ensureX(el) {
  const sc = el.closest('[data-sx]');
  if (!sc) return;
  const s = getScale();
  const er = el.getBoundingClientRect(), sr = sc.getBoundingClientRect();
  const left = (er.left - sr.left) / s + sc.scrollLeft;
  const right = left + er.width / s;
  const pad = +(sc.getAttribute('data-pad') || 80);
  if (left - pad < sc.scrollLeft) sc.scrollLeft = Math.max(0, left - pad);
  else if (right + pad > sc.scrollLeft + sc.clientWidth) sc.scrollLeft = right + pad - sc.clientWidth;
}
function ensureY(el) {
  const sc = el.closest('[data-sy]');
  if (!sc) return;
  const s = getScale();
  const anchor = el.closest('[data-anchor]') || el;
  const ar = anchor.getBoundingClientRect(), sr = sc.getBoundingClientRect();
  const top = (ar.top - sr.top) / s + sc.scrollTop;
  const bottom = top + ar.height / s;
  const pad = +(sc.getAttribute('data-pad') || 60);
  if (sc.getAttribute('data-sy') === 'top') { sc.scrollTop = Math.max(0, top - pad); return; }
  if (top - pad < sc.scrollTop) sc.scrollTop = Math.max(0, top - pad);
  else if (bottom + pad > sc.scrollTop + sc.clientHeight) sc.scrollTop = bottom + pad - sc.clientHeight;
}

export const Nav = {
  cur: null,
  layers: [],
  onChange: null, // called whenever a screen opens or closes

  root() { return this.layers[this.layers.length - 1] || null; },

  setBase(el, focusEl) {
    this.layers.forEach(l => {
      if (l === el) return;
      if (l._onClose) l._onClose();
      if (l.parentNode) l.parentNode.removeChild(l);
    });
    this.layers = [el];
    el.style.visibility = '';
    if (!el.parentNode) appRoot().appendChild(el);
    if (focusEl) this.focus(focusEl); else if (focusEl !== false) this.focusFirst();
    if (this.onChange) this.onChange();
  },

  pushLayer(el, focusEl) {
    const prev = this.root();
    if (!el.parentNode) appRoot().appendChild(el);
    el.style.visibility = '';
    this.layers.push(el);
    // hide what's underneath once the new layer is painted (saves GPU on the TV)
    if (prev && !el.hasAttribute('data-overlay')) setTimeout(() => { if (this.layers.indexOf(prev) >= 0 && this.root() !== prev) prev.style.visibility = 'hidden'; }, 80);
    if (focusEl) this.focus(focusEl); else this.focusFirst();
    if (this.onChange) this.onChange();
  },

  popLayer() {
    if (this.layers.length < 2) return;
    const el = this.layers.pop();
    if (el._onClose) el._onClose();
    if (el.parentNode) el.parentNode.removeChild(el);
    const top = this.root();
    top.style.visibility = '';
    if (top._onShow) top._onShow();
    if (this.cur && top.contains(this.cur)) this.focus(this.cur, { scroll: false, silent: true });
    else if (usable(top._lastFocus, top)) this.focus(top._lastFocus, { scroll: false });
    else this.focusFirst();
    if (this.onChange) this.onChange();
  },

  focusFirst() {
    const r = this.root();
    if (!r) return;
    const el = r.querySelector('[data-autofocus]') || r.querySelector('[data-f]');
    if (el) this.focus(el);
  },

  focus(el, opts) {
    if (!el) return;
    opts = opts || {};
    const prev = this.cur;
    if (prev && prev !== el) {
      prev.classList.remove('focused');
      if (document.activeElement === prev) prev.blur();
    }
    this.cur = el;
    el.classList.add('focused');
    const ws = el.closest('[data-wheel]');
    if (ws) ws._manual = false;
    const g = el.closest('[data-group]');
    if (g) g._last = el;
    const r = this.root();
    if (r && r.contains(el)) r._lastFocus = el;
    if (opts.scroll !== false) { ensureX(el); ensureY(el); }
    if (el._focus && (prev !== el) && !opts.silent) el._focus(el);
  },

  activate() {
    const el = this.cur;
    const r = this.root();
    if (el && el._activate && r && r.contains(el)) el._activate(el);
  },

  move(dir) {
    const root = this.root();
    if (!root) return false;
    const cur = this.cur && root.contains(this.cur) ? this.cur : null;
    if (!cur) { this.focusFirst(); return true; }
    // If the list was scrolled away with the scroll bar, continue from what's on screen
    const sc = cur.closest('[data-wheel]');
    if (sc && sc._manual) {
      const sr = sc.getBoundingClientRect(), cr = cur.getBoundingClientRect();
      if (cr.bottom < sr.top || cr.top > sr.bottom) {
        const items = sc.querySelectorAll('[data-f]');
        for (let i = 0; i < items.length; i++) {
          const ir = items[i].getBoundingClientRect();
          if (ir.top >= sr.top - 1) { this.focus(items[i]); return true; }
        }
      }
    }
    const r = cur.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const all = root.querySelectorAll('[data-f]');
    let cands = [];
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el === cur || el.offsetParent === null) continue;
      cands.push({ el: el, r: el.getBoundingClientRect() });
    }
    let best = null;
    if (dir === 'left' || dir === 'right') {
      let bestD = Infinity;
      for (let i = 0; i < cands.length; i++) {
        const c = cands[i];
        const ccx = c.r.left + c.r.width / 2, ccy = c.r.top + c.r.height / 2;
        if (dir === 'right' ? ccx <= cx + 1 : ccx >= cx - 1) continue;
        const overlap = Math.min(r.bottom, c.r.bottom) - Math.max(r.top, c.r.top);
        if (overlap <= 4) continue;
        const d = Math.abs(ccx - cx) + Math.abs(ccy - cy) * 0.5;
        if (d < bestD) { bestD = d; best = c.el; }
      }
    } else {
      const down = dir === 'down';
      let minGap = Infinity;
      const pool = [];
      // stay inside the same scrolling list (e.g. search results) when it has something above/below,
      // instead of jumping to a nearby keyboard key or button outside it
      const box = cur.closest('[data-wheel]');
      if (box) {
        const inside = cands.filter(c => box.contains(c.el) && (down
          ? (c.r.top + c.r.height / 2) > cy + 2 && c.r.top >= r.top + 2
          : (c.r.top + c.r.height / 2) < cy - 2 && c.r.bottom <= r.bottom - 2));
        if (inside.length) cands = inside;
      }
      for (let i = 0; i < cands.length; i++) {
        const c = cands[i];
        const ccy = c.r.top + c.r.height / 2;
        if (down ? ccy <= cy + 2 || c.r.top < r.top + 2 : ccy >= cy - 2 || c.r.bottom > r.bottom - 2) continue;
        const gap = down ? c.r.top - r.bottom : r.top - c.r.bottom;
        c.gap = gap;
        pool.push(c);
        if (gap < minGap) minGap = gap;
      }
      let bestD = Infinity;
      for (let i = 0; i < pool.length; i++) {
        const c = pool[i];
        if (c.gap > minGap + 40) continue;
        const d = Math.abs(c.r.left + c.r.width / 2 - cx);
        if (d < bestD) { bestD = d; best = c.el; }
      }
      if (best) {
        const g = best.closest('[data-group]');
        const cg = cur.closest('[data-group]');
        if (g && g !== cg && g._last && g._last !== best && usable(g._last, root)) best = g._last;
      }
    }
    if (best) { this.focus(best); return true; }
    return false;
  }
};
