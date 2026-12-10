import { h, clear, gradFor, clock } from './util.js';
import { User } from './store.js';
import { App } from './state.js';
import { Nav } from './nav.js';

const S = (d, extra) => '<svg viewBox="0 0 24 24" ' + (extra || 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"') + '>' + d + '</svg>';
export const ICON = {
  play: S('<path d="M7 4.5v15l13-7.5z"/>', 'fill="currentColor"'),
  plus: S('<path d="M12 5v14M5 12h14"/>'),
  check: S('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  restart: S('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/>'),
  search: S('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/>'),
  gear: S('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  back: S('<path d="M15 5l-7 7 7 7"/>'),
  hide: S('<path d="M3 3l18 18"/><path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7a13.5 13.5 0 0 1-3.2 4.4M6.6 6.6C4.4 8 2.8 10.1 2 12c1 2.5 5 7 10 7 1.6 0 3.1-.4 4.4-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  full: S('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  unfull: S('<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>'),
  pause: S('<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>', 'fill="currentColor"')
};

/* ---- full screen (computers only: the TV is always full screen) ---- */
export const CAN_FULLSCREEN = !/Web0S|webOS|PBTV-Android/i.test(navigator.userAgent) &&
  !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
export function isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
export function toggleFullscreen() {
  const d = document, el = d.documentElement;
  try {
    if (isFullscreen()) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else { const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el); if (p && p.catch) p.catch(() => { }); }
  } catch (e) { }
}
// keep every full-screen button showing the right icon
function paintFs() { document.querySelectorAll('.fs-btn').forEach(b => { b.innerHTML = isFullscreen() ? ICON.unfull : ICON.full; b.title = isFullscreen() ? 'Exit full screen' : 'Full screen'; }); }
document.addEventListener('fullscreenchange', paintFs);
document.addEventListener('webkitfullscreenchange', paintFs);
export function fsButton(cls) {
  const b = h('div', { class: 'fs-btn ' + (cls || ''), html: isFullscreen() ? ICON.unfull : ICON.full, title: 'Full screen' });
  return b;
}

/* ---- toast & loading overlay ---- */
let toastT = null;
// toast('Hidden', {label: 'Undo', fn}) shows a clickable action for a few seconds
export function toast(msg, action) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.toggle('has-action', !!action);
  if (action) {
    const b = h('span', { class: 't-act' }, action.label);
    b.addEventListener('click', e => { e.stopPropagation(); t.classList.remove('show'); action.fn(); });
    t.appendChild(b);
  }
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), action ? 5000 : 2400);
}
export const Loading = {
  show(msg) {
    const l = document.getElementById('loading');
    l.querySelector('.l-msg').textContent = msg || '';
    l.classList.add('show');
  },
  hide() { document.getElementById('loading').classList.remove('show'); }
};

/* ---- artwork with graceful fallback (IPTV logos are often missing or broken) ---- */
export function art(src, cls, fallbackText, bg) {
  const wrap = h('div', { class: 'art' + (cls ? ' ' + cls : ''), style: bg ? { background: bg } : null });
  wrap.appendChild(h('div', { class: 'fb' }, fallbackText || ''));
  if (src) {
    const im = h('img', { alt: '', loading: 'lazy', decoding: 'async' });
    im.onload = () => wrap.classList.add('loaded');
    im.onerror = () => { if (im.parentNode) im.parentNode.removeChild(im); };
    im.src = src;
    wrap.appendChild(im);
  }
  return wrap;
}
export function img(src, cls) {
  const im = h('img', { class: cls, alt: '' });
  im.onerror = () => { im.style.display = 'none'; };
  im.src = src;
  return im;
}
export function bar(frac) {
  return h('div', { class: 'c-bar' }, h('i', { style: { width: Math.max(3, Math.min(100, frac * 100)) + '%' } }));
}

export function displayTitle(it) { return it.type === 'episode' ? (it.seriesName || it.name) : it.name; }
export function epLabel(ep) { return 'S' + ep.season + ':E' + ep.episode; }

export function metaBits(it, full) {
  const out = [];
  const label = { live: 'LIVE', movie: 'MOVIE', series: 'SERIES', episode: 'EPISODE' }[it.type];
  if (label) out.push(h('span', { class: 'badge' + (it.type === 'live' ? ' live' : '') }, label));
  if (it.type === 'live' && it.num) out.push(h('span', null, 'CH ' + it.num));
  if (it.type === 'episode') out.push(h('span', null, epLabel(it)));
  if (it.year) out.push(h('span', null, it.year));
  if (it.rating) out.push(h('span', { class: 'rating' }, '★ ' + (Math.round(it.rating * 10) / 10)));
  if (it.duration) out.push(h('span', null, String(it.duration).replace(/^00:/, '')));
  const g = full && it.genre ? it.genre : it.catName;
  if (g) out.push(h('span', { class: 'dim' }, g));
  return out;
}

export function epgNow(list) {
  const t = Date.now();
  let cur = null, next = null;
  (list || []).forEach(p => {
    if (p.start <= t && p.end > t) cur = p;
    else if (p.start > t && (!next || p.start < next.start)) next = p;
  });
  return { cur: cur, next: next };
}
export function renderEpg(el, list) {
  clear(el);
  const n = epgNow(list);
  if (n.cur) {
    const frac = (Date.now() - n.cur.start) / (n.cur.end - n.cur.start);
    el.appendChild(h('div', { class: 'epg-line' },
      h('span', { class: 'epg-tag' }, 'NOW'), h('span', { class: 'epg-t' }, n.cur.title),
      h('span', { class: 'epg-time' }, clock(n.cur.start) + ' – ' + clock(n.cur.end))));
    el.appendChild(h('div', { class: 'epg-prog' }, h('i', { style: { width: Math.max(2, frac * 100) + '%' } })));
  }
  if (n.next) {
    el.appendChild(h('div', { class: 'epg-line next' },
      h('span', { class: 'epg-tag' }, 'NEXT'), h('span', { class: 'epg-t' }, n.next.title),
      h('span', { class: 'epg-time' }, clock(n.next.start))));
  }
}

// Hide a title (and its other versions) everywhere. Undo from the toast, or Settings -> Hidden titles.
export function hideItem(item) {
  if (!item || !item.key || item.type === 'episode') return;
  const H = App.hidden;
  H.items = H.items || [];
  if (H.items.some(x => x.key === item.key)) return;
  const entry = { key: item.key, name: item.name, type: item.type };
  H.items.unshift(entry);
  // take the cards off the screen right away
  const r = Nav.root();
  if (r) {
    const cards = r.querySelectorAll('.card');
    let next = null;
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      if (!c._item || c._item.key !== item.key) continue;
      if (c === Nav.cur) next = c.nextElementSibling || c.previousElementSibling;
      c.parentNode.removeChild(c);
    }
    if (next && next.hasAttribute('data-f')) Nav.focus(next);
  }
  App.hideQuick(item);
  toast('Hidden: ' + item.name, { label: 'Undo', fn: () => unhideItem(entry.key) });
}
export function unhideItem(key, after) {
  App.hidden.items = (App.hidden.items || []).filter(x => x.key !== key);
  // putting a title back means re-sorting the whole library, which takes a moment on a Fire Stick:
  // show that it's working, and let the screen draw before starting
  Loading.show('Updating\u2026');
  setTimeout(() => {
    try {
      App.applyFilters();
      App.dirty = true;
      const r = Nav.root();
      if (r && r._onShow) r._onShow();
      toast('Shown again');
    } catch (e) {
      toast('Couldn\u2019t update the library. It will be fixed next time PBTV starts.');
    }
    Loading.hide();
    if (after) after();
  }, 60);
}

export function toggleFavFor(item) {
  if (!item || !item.key || item.type === 'episode') return;
  const on = User.toggleFav(item);
  toast(on ? 'Added to My List' : 'Removed from My List');
  App.dirty = true;
  const r = Nav.root();
  if (r) {
    const cards = r.querySelectorAll('.card');
    for (let i = 0; i < cards.length; i++) if (cards[i]._item && cards[i]._item.key === item.key) cards[i].classList.toggle('is-fav', on);
  }
}
export { gradFor };
