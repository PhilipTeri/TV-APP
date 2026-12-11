import { h, clear, fmtTime, debounce, initials, gradFor, glow, norm, friendly, host, getScale } from './util.js';
import { Nav } from './nav.js';
import { App } from './state.js';
import { User, Adult, Store } from './store.js';
import { Player } from './player.js';
import { LANG_NAMES, ENGLISH, QUALITY_LABEL, qualityOf, yearOf } from './library.js';
import { topRated, VOD_ORDER, genreOfCategory } from './genres.js';
import { hideItem, unhideItem , CAN_FULLSCREEN, toggleFullscreen, fsButton } from './ui.js';
import { ICON, toast, art, img, bar, metaBits, displayTitle, epLabel, renderEpg, toggleFavFor, Loading } from './ui.js';

/* =========================================================== cards */

export function card(it, ctx) {
  ctx = ctx || {};
  const live = it.type === 'live';
  const el = h('div', { class: 'card ' + (live ? 'c-live' : 'c-poster') + (User.isFav(it.key) ? ' is-fav' : ''), 'data-f': '' });
  el._item = it; el._ctx = ctx;
  if (live) {
    el.appendChild(art(it.img, 'contain', initials(it.name), gradFor(it.name)));
    el.appendChild(h('div', { class: 'c-name' }, it.num ? h('b', null, it.num) : null, it.name));
  } else {
    const t = displayTitle(it);
    el.appendChild(art(it.type === 'episode' ? (it.poster || it.img) : it.img, '', t, gradFor(t)));
    if (it.type === 'episode') el.appendChild(h('div', { class: 'c-tag' }, epLabel(it)));
    const p = ctx.resume ? User.getProgress(it.key) : null;
    if (p) el.appendChild(bar(p.pos / p.dur));
  }
  if (it.type !== 'episode') {
    // add to / remove from My List: tick when it's in the list, + when you hover over one that isn't
    const fb = h('div', { class: 'c-fav', title: 'My List', html: '<span class="i-add">' + ICON.plus + '</span><span class="i-on">' + ICON.check + '</span>' });
    fb.addEventListener('click', e => { e.stopPropagation(); toggleFavFor(it); });
    el.appendChild(fb);
    const hb = h('div', { class: 'c-hide', title: 'Hide this', html: ICON.hide });
    hb.addEventListener('click', e => { e.stopPropagation(); hideItem(it); });
    el.appendChild(hb);
  }
  el._activate = () => activate(it, ctx);
  el._focus = () => { if (ctx.focus) ctx.focus(it, el, ctx); };
  return el;
}

function activate(it, ctx) {
  if (it.type === 'live') {
    const list = (ctx.list || [it]).filter(x => x.type === 'live');
    Player.open(list.length ? list : [it], Math.max(0, list.indexOf(it)), {});
  } else if (it.type === 'episode') Player.open([it], 0, { resume: true });
  else if (it.type === 'movie' && ctx.resume) Player.open([it], 0, { resume: true });
  else openDetails(it);
}

/* =========================================================== main (tabs + spotlight + rows) */

let M = null;
let lastBack = 0;

export function goBack() {
  if (Nav.layers.length > 1) { Nav.popLayer(); return; }
  if (M && Nav.root() === M.el && M.tab !== 'home') { renderTab('home'); return; }
  if (M && Nav.root() === M.el && Nav.cur && !Nav.cur.closest('.topnav') && M.rows.scrollTop > 0) {
    const first = M.rows.querySelector('.row .card');
    if (first) { Nav.focus(first); return; }
  }
  const now = Date.now();
  if (now - lastBack < 2500) { exitApp(); return; }
  lastBack = now;
  toast('Press Back again to exit');
}
function exitApp() {
  try { if (window.PBTVNative) { window.PBTVNative.exit(); return; } } catch (e) { }
  try { if (window.webOS && window.webOS.platformBack) { window.webOS.platformBack(); return; } } catch (e) { }
  window.close();
}

function buildMain() {
  const el = h('div', { class: 'screen main' });
  const spot = buildSpot();
  const rows = h('div', { class: 'rows', 'data-sy': 'top', 'data-pad': '0', 'data-wheel': '' });
  // scrolling with the scroll bar / mouse wheel loads more rows as you near the bottom
  rows.addEventListener('scroll', () => {
    if (M && M.rendered < M.data.length && rows.scrollTop + rows.clientHeight > rows.scrollHeight - 1200) appendRows(6);
  });
  const nav = h('div', { class: 'topnav', 'data-group': 'nav' });
  el.appendChild(spot.el); el.appendChild(rows); el.appendChild(nav);
  M = { el: el, spot: spot, rows: rows, nav: nav, tab: 'home', data: [], rendered: 0 };
  // ---- rotating banner: cycles through featured titles every 8 seconds ----
  // pauses while the mouse is on the banner, and while you're browsing rows (the banner then shows what you point at)
  M.feat = []; M.featI = 0; M.lastBrowse = 0;
  const showFeat = i => {
    if (!M.feat.length) return;
    M.featI = (i + M.feat.length) % M.feat.length;
    M.spot.set(M.feat[M.featI]);
    M.spot.dots(M.feat, M.featI, k => { M.lastBrowse = Date.now() - 4000; showFeat(k); });
  };
  M.showFeat = showFeat;
  setInterval(() => {
    if (!M.feat.length || Nav.root() !== M.el || M.spot.hovering || document.hidden) return;
    if (Date.now() - M.lastBrowse < 10000) return;
    showFeat(M.featI + 1);
  }, 8000);
  // ---- suggestion rows (Top Rated, genres, themed rows) bring in a new set of titles every 10 seconds ----
  // a row you're pointing at, or moving through with the arrow keys, is left alone
  let lastKey = 0, swapN = 0;
  document.addEventListener('keydown', () => { lastKey = Date.now(); }, true);
  setInterval(() => {
    if (!M || Nav.root() !== M.el || document.hidden) return;
    const keyNav = Date.now() - lastKey < 15000;
    const kids = Array.prototype.filter.call(M.rows.children, c => c._row);
    const top = M.rows.scrollTop, vh = M.rows.clientHeight;
    swapN++;
    kids.forEach((row, i) => {
      const r = M.data[i];
      if (!r || !r.pool || r.pool.length < 8) return;
      const y = row.offsetTop - top;
      if (y > vh || y + row.offsetHeight < 0) return; // off screen
      if (row.matches(':hover') || (keyNav && Nav.cur && row.contains(Nav.cur))) return;
      // fade the old titles out, swap, fade the new ones in
      row.classList.add('swap-out');
      setTimeout(() => {
        if (!row.parentNode || row.matches(':hover')) { row.classList.remove('swap-out'); return; } // you pointed at it meanwhile
        r.items = shuffled(r.pool, r.title + '#' + swapN);
        const fresh = renderRow(r, i);
        fresh.classList.add('swap-in');
        const hadFocus = Nav.cur && row.contains(Nav.cur);
        M.rows.replaceChild(fresh, row);
        if (hadFocus) { const c = fresh.querySelector('.card'); if (c) { M.quiet = true; Nav.focus(c, { scroll: false }); M.quiet = false; } }
        void fresh.offsetWidth;
        fresh.classList.remove('swap-in');
      }, 500);
    });
  }, 10000);
  // coming back to this screen: redraw if something changed or it's time for a new mix
  el._onShow = () => { if (App.dirty || M.seed !== seedNow()) { App.dirty = false; renderTab(M.tab, true); } };
  // while you're sitting on a page without touching anything, bring in the new mix by itself
  let lastInput = Date.now();
  ['mousemove', 'mousedown', 'keydown', 'wheel'].forEach(ev => document.addEventListener(ev, () => { lastInput = Date.now(); }, true));
  setInterval(() => {
    if (!M || Nav.root() !== M.el || M.seed === seedNow()) return;
    if (['home', 'movies', 'series'].indexOf(M.tab) < 0 || Date.now() - lastInput < 30000) return;
    renderTab(M.tab, true);
  }, 15000);
}

export function showMain(tab) {
  if (!M) buildMain();
  App.dirty = false;
  M.spot.reset();
  Nav.setBase(M.el, false);
  renderTab(tab || 'home');
}

function tabs() {
  const L = App.lib, t = [['home', 'Home']];
  if (L.live.length) t.push(['live', 'Live TV']);
  if (L.movies.length) t.push(['movies', 'Movies']);
  if (L.series.length) t.push(['series', 'Series']);
  t.push(['mylist', 'My List']);
  if (Adult.cfg.on && L.adultRows && L.adultRows.length) t.push(['adult', '18+']);
  return t;
}

function renderNav() {
  const nav = M.nav;
  clear(nav); nav._last = null;
  nav.appendChild(h('div', { class: 'logo' }, 'PBTV'));
  tabs().forEach(t => {
    const b = h('div', { class: 'nav-item' + (t[0] === M.tab ? ' active' : ''), 'data-f': '' }, t[1]);
    b._activate = () => {
      if (t[0] === 'adult' && !Adult.unlocked) {
        openPin({ mode: 'verify', title: 'Enter your PIN', sub: 'The 18+ section is locked.', onOk: () => { Adult.unlocked = true; renderTab('adult'); } });
      } else renderTab(t[0]);
    };
    if (t[0] === 'adult') b.classList.add('nav-adult');
    nav.appendChild(b);
    if (t[0] === M.tab) nav._last = b;
  });
  nav.appendChild(h('div', { class: 'nav-spacer' }));
  const s = h('div', { class: 'nav-icon', 'data-f': '', html: ICON.search }); s._activate = () => openSearch(M.tab);
  const g = h('div', { class: 'nav-icon', 'data-f': '', html: ICON.gear }); g._activate = openSettings;
  // watching the demo: an obvious way back to the sign-in screen
  if (App.src && App.src.kind === 'demo') {
    const si = h('div', { class: 'nav-item nav-signin', 'data-f': '' }, 'Sign in');
    si._activate = () => openSetup(false);
    nav.appendChild(si);
  }
  nav.appendChild(s); nav.appendChild(g);
  if (CAN_FULLSCREEN) {
    const f = fsButton('nav-icon'); f.setAttribute('data-f', '');
    f._activate = toggleFullscreen;
    nav.appendChild(f);
  }
}

// "New": released this year or last year, most recently added first
// The big lists behind Home's rows (newest, top rated, themes) are worked out once per library
// and reused, so switching between Home, Movies and Series stays quick on a Fire Stick.
const ROWCACHE = { lib: null, ver: -1, m: {} };
function memoRows(key, fn) {
  const ver = App.libVer || 0;
  if (ROWCACHE.lib !== App.lib || ROWCACHE.ver !== ver) { ROWCACHE.lib = App.lib; ROWCACHE.ver = ver; ROWCACHE.m = {}; }
  if (!(key in ROWCACHE.m)) ROWCACHE.m[key] = fn();
  return ROWCACHE.m[key];
}
function newest(list, n) {
  const min = new Date().getFullYear() - 1;
  return list.filter(it => +yearOf(it) >= min)
    .sort((a, b) => (b.added || 0) - (a.added || 0) || (+yearOf(b)) - (+yearOf(a))).slice(0, n);
}

// Rows like Top Rated and the genres reshuffle each time PBTV opens and every 5 minutes,
// so you see different titles instead of the same first few.
const SESSION = Math.floor(Math.random() * 1e9);
const SHUFFLE_MS = 5 * 60 * 1000;
function seedNow() { return (SESSION ^ Math.floor(Date.now() / SHUFFLE_MS)) >>> 0; }
function shuffled(arr, salt) {
  let a = (seedNow() + hashStr(salt)) >>> 0;
  const rnd = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const tmp = out[i]; out[i] = out[j]; out[j] = tmp; }
  return out;
}
function hashStr(s) { let x = 0; s = String(s || ''); for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return x >>> 0; }
// PBTV genre rows (Action, Comedy, Kids & Family, Sports, News ...)
export function homeHiddenGenres() {
  if (!App.hidden.homeGenres) App.hidden.homeGenres = ['Horror'];
  return App.hidden.homeGenres;
}
// genres that are off: switched off in Settings -> Genres, or a hidden category that is just
// that genre ("EN | Horror", "Anime") -- hiding it takes the genre away too
function genresFromHiddenCats() {
  const out = {}, H = App.hidden, A = (App.lib && App.lib.allCats) || {};
  const hid = {};
  (H.cats || []).forEach(k => { hid[k] = 1; });
  ['movie', 'series'].forEach(t => (A[t] || []).forEach(c => {
    if (!hid[c.key]) return;
    const g = genreOfCategory(c.name);
    if (g) out[g] = 1;
  }));
  return out;
}
function genresOff() {
  const off = genresFromHiddenCats();
  homeHiddenGenres().forEach(g => { off[g] = 1; });
  return off;
}
function genreRows(type, suffix) {
  return (App.lib.genres[type] || []).map(g => ({
    title: suffix && g.name.indexOf('More ') !== 0 ? g.name + ' ' + suffix : g.name,
    items: type === 'live' ? g.items : shuffled(g.items, type + g.name), kind: type === 'live' ? 'live' : 'poster',
    pool: type === 'live' ? null : g.items
  }));
}
// ---- rotating themed rows on Home: a new set of themes every 4 hours ----
const THEME_MS = 4 * 60 * 60 * 1000;
function has(it, g) { return !!(it._genres && it._genres.indexOf(g) >= 0); }
function yr(it) { return +yearOf(it) || 0; }
function themeList(L) {
  const M_ = L.movies, S_ = L.series;
  const top40 = {};
  topRated(M_, 40).forEach(it => { top40[it.key] = 1; });
  const g = (list, name) => list.filter(it => has(it, name));
  const decade = (d, label) => ({ id: 'dec' + d, title: label, items: M_.filter(it => yr(it) >= d && yr(it) < d + 10) });
  const t = [
    decade(1980, '80s Movies'), decade(1990, '90s Classics'), decade(2000, '2000s Movies'), decade(2010, '2010s Hits'),
    { id: 'gems', title: 'Hidden Gems', items: M_.filter(it => +it.rating >= 7 && !top40[it.key]) },
    { id: 'acclaimed', title: 'Critically Acclaimed', items: M_.filter(it => +it.rating >= 8) },
    { id: 'binge', title: 'Binge-Worthy Series', items: S_.filter(it => +it.rating >= 7.5) },
    { id: 'feelgood', title: 'Feel-Good Comedies', items: g(M_, 'Comedy').filter(it => !has(it, 'Horror')) },
    { id: 'family', title: 'Family Movie Night', items: g(M_, 'Kids & Family') },
    { id: 'edge', title: 'Edge-of-Your-Seat Thrillers', items: g(M_, 'Thriller & Crime') },
    { id: 'blockbusters', title: 'Action Blockbusters', items: g(M_, 'Action & Adventure').filter(it => +it.rating >= 6.5) },
    { id: 'worlds', title: 'Other Worlds: Sci-Fi & Fantasy', items: g(M_.concat(S_), 'Sci-Fi & Fantasy') },
    { id: 'love', title: 'Love Stories', items: g(M_, 'Romance') },
    { id: 'true', title: 'True Stories & Docs', items: g(M_.concat(S_), 'Documentaries') },
    { id: 'comedyseries', title: 'Comedy Series to Unwind', items: g(S_, 'Comedy') },
    { id: 'crimeseries', title: 'Crime Series', items: g(S_, 'Thriller & Crime') }
  ];
  return t.filter(x => x.items.length >= 8);
}
// picks a handful of themes for the current 4-hour window; the same theme never fills two slots
function themedRows(L, n) {
  const all = memoRows('themes', () => themeList(L));
  let a = (SESSION ^ Math.floor(Date.now() / THEME_MS)) >>> 0;
  const order = all.map((x, i) => ({ x: x, r: ((a = (Math.imul(a ^ (a >>> 15), 2246822519) + i) >>> 0) % 100000) }))
    .sort((p, q) => p.r - q.r).map(o => o.x);
  const out = [], usedId = {};
  for (let i = 0; i < order.length && out.length < n; i++) {
    if (usedId[order[i].id]) continue;
    usedId[order[i].id] = 1;
    out.push(order[i]);
  }
  return out.map((x, i) => ({ id: 'pick' + (i + 1), title: x.title, items: shuffled(x.items, 'th' + x.title).slice(0, 60), pool: x.items }));
}
// whatever the provider uploaded most recently, whatever year it came out
function justAdded(L) {
  return L.movies.concat(L.series).filter(it => it.added).sort((a, b) => b.added - a.added).slice(0, 60);
}
// seasonal row (December: Christmas movies and specials)
function seasonalRow(L) {
  const m = new Date().getMonth();
  if (m === 11) return { id: 'season', title: 'Christmas Movies & Specials', items: L.movies.concat(L.series).filter(it => has(it, 'Holiday')) };
  if (m === 9) return { id: 'season', title: 'Halloween Picks', items: L.movies.filter(it => has(it, 'Horror')) };
  return null;
}

function topCached(list) { return memoRows(list === App.lib.series ? 'topS' : 'topM', () => topRated(list, 150)); }
function rotatedTop(list) { const t = topCached(list); return t.length ? shuffled(t, 'top' + list.length) : t; }

function buildRows(tab) {
  const L = App.lib, rows = [];
  let push = (title, items, kind, extra) => {
    if (items && items.length) rows.push(Object.assign({ title: title, items: items, kind: kind }, extra || {}));
  };
  const vis = a => a.filter(i => !i._hide);
  const favs = vis(User.favList(L));
  const favVod = favs.filter(i => i.type !== 'live'), favLive = favs.filter(i => i.type === 'live');
  // genres you've switched off (Settings -> Genres; Horror by default) stay off Home, Movies and Series
  const off = genresOff();
  const ok = it => !it._genres || !it._genres.some(g => off[g]);
  const genreOn = r => !off[r.title.replace(/ (Movies|Series)$/, '')];
  if (tab === 'home' || tab === 'movies' || tab === 'series') {
    const plainPush = push;
    push = (title, items, kind, extra) => {
      if (extra && extra.pool) extra.pool = extra.pool.filter(ok);
      plainPush(title, items && !(extra && extra.pinned) ? items.filter(ok) : items, kind, extra);
    };
  }
  if (tab === 'home') {
    push('My List', favVod, 'poster', { pinned: true });
    push('Favorite Channels', favLive, 'live');
    const sea = seasonalRow(L);
    if (sea && sea.items.length >= 6) push(sea.title, shuffled(sea.items, 'season'), 'poster', { id: sea.id, pool: sea.items });
    const picks = themedRows(L, 4);
    push('Just Added', memoRows('just', () => justAdded(L)), 'poster', { id: 'just-added' });
    if (picks[0]) push(picks[0].title, picks[0].items, 'poster', { id: picks[0].id, pool: picks[0].pool });
    push('New Movies', memoRows('newM', () => newest(L.movies, 200)), 'poster');
    if (picks[1]) push(picks[1].title, picks[1].items, 'poster', { id: picks[1].id, pool: picks[1].pool });
    push('New Series', memoRows('newS', () => newest(L.series, 200)), 'poster');
    if (picks[2]) push(picks[2].title, picks[2].items, 'poster', { id: picks[2].id, pool: picks[2].pool });
    push('Top Rated Movies', rotatedTop(L.movies), 'poster', { pool: topCached(L.movies) });
    if (picks[3]) push(picks[3].title, picks[3].items, 'poster', { id: picks[3].id, pool: picks[3].pool });
    // movie and series genres side by side, then live channel groups
    const a = genreRows('movie', 'Movies'), b = genreRows('series', 'Series'), c = genreRows('live', '');
    const keep = r => genreOn(r) && !(sea && /^Holiday /.test(r.title) && sea.items.length >= 6);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] && keep(a[i])) push(a[i].title, a[i].items, a[i].kind, { pool: a[i].pool });
      if (b[i] && keep(b[i])) push(b[i].title, b[i].items, b[i].kind, { pool: b[i].pool });
    }
    c.forEach(r => { r.title = r.title.indexOf('Channels') >= 0 ? r.title : 'Live ' + r.title; rows.push(r); });
  } else if (tab === 'live') {
    push('Favorite Channels', favLive, 'live');
    genreRows('live').forEach(r => rows.push(r));
  } else if (tab === 'movies') {
    push('My List', favVod.filter(i => i.type === 'movie'), 'poster', { pinned: true });
    push('New Movies', memoRows('newM', () => newest(L.movies, 200)), 'poster');
    push('Top Rated', rotatedTop(L.movies), 'poster', { pool: topCached(L.movies) });
    genreRows('movie').filter(genreOn).forEach(r => rows.push(r));
  } else if (tab === 'series') {
    push('My List', favVod.filter(i => i.type === 'series'), 'poster', { pinned: true });
    push('New Series', memoRows('newS', () => newest(L.series, 200)), 'poster');
    push('Top Rated', rotatedTop(L.series), 'poster', { pool: topCached(L.series) });
    genreRows('series').filter(genreOn).forEach(r => rows.push(r));
  } else if (tab === 'adult') {
    (L.adultRows || []).forEach(r => push(r.name, r.items, r.type === 'live' ? 'live' : 'poster'));
  } else if (tab === 'mylist') {
    push('Movies & Series', favVod, 'poster');
    push('Channels', favLive, 'live');
  }
  return applyRowOrder(tab, rows);
}

// ---- your own row order (move rows up/down with the buttons on each row) ----
const REORDER_TABS = { home: 1, movies: 1, series: 1, live: 1 };
function applyRowOrder(tab, rows) {
  const saved = (Store.get('rowOrder', {}) || {})[tab];
  if (!REORDER_TABS[tab] || !saved || !saved.length) return rows;
  const pinned = rows.filter(r => r.pinned), rest = rows.filter(r => !r.pinned);
  const pos = {};
  saved.forEach((t, i) => { pos[t] = i; });
  const id = r => r.id || r.title; // themed rows keep their slot even though their name changes
  const out = rest.filter(r => pos[id(r)] != null).sort((a, b) => pos[id(a)] - pos[id(b)]);
  // rows you haven't placed yet (new categories, the seasonal row appearing) keep their usual spot
  rest.forEach((r, i) => { if (pos[id(r)] == null) out.splice(Math.min(i, out.length), 0, r); });
  return pinned.concat(out);
}
function saveRowOrder() {
  const all = Store.get('rowOrder', {}) || {};
  all[M.tab] = M.data.filter(r => !r.pinned).map(r => r.id || r.title);
  Store.set('rowOrder', all);
}
function moveRow(rowEl, dir) {
  const kids = Array.prototype.filter.call(M.rows.children, c => c._row);
  const i = kids.indexOf(rowEl), j = i + dir;
  if (i < 0 || j < 0 || j >= M.data.length || M.data[j].pinned) return;
  if (j >= M.rendered) appendRows(j + 1 - M.rendered);
  const other = Array.prototype.filter.call(M.rows.children, c => c._row)[j];
  const before = rowEl.offsetTop;
  const t = M.data[i]; M.data[i] = M.data[j]; M.data[j] = t;
  if (dir < 0) M.rows.insertBefore(rowEl, other); else M.rows.insertBefore(other, rowEl);
  // keep the row you're moving under the mouse
  const sb = M.rows.style.scrollBehavior; M.rows.style.scrollBehavior = 'auto';
  M.rows.scrollTop += rowEl.offsetTop - before;
  M.rows.style.scrollBehavior = sb;
  saveRowOrder();
}

function renderTab(tab, keep) {
  if (tab === 'adult' && !Adult.unlocked) tab = 'home';
  if (tab !== 'adult') Adult.unlocked = false; // leaving 18+ locks it again
  let restore = null;
  if (keep && Nav.cur && M.el.contains(Nav.cur)) {
    const rowEl = Nav.cur.closest('.row');
    restore = {
      inNav: !!Nav.cur.closest('.topnav'),
      title: rowEl && rowEl._title,
      key: Nav.cur._item && Nav.cur._item.key,
      idx: Nav.cur._ctx ? Nav.cur._ctx.index : 0
    };
  }
  M.tab = tab;
  renderNav();
  M.seed = seedNow();
  M.data = buildRows(tab);
  M.rendered = 0;
  clear(M.rows);
  M.rows.scrollTop = 0;
  if (!M.data.length) {
    M.rows.appendChild(h('div', { class: 'empty' }, tab === 'mylist'
      ? 'Your list is empty. Hold OK on any movie, series or channel to add it here.'
      : 'Nothing to show. If you hid languages or categories, you can turn them back on in Settings.'));
  }
  // the TV app draws fewer rows up front (more appear as you scroll down) so switching tabs is quicker
  let need = document.body.classList.contains('tv-lite') ? 5 : 10, ri = -1;
  if (restore && restore.title) {
    for (let i = 0; i < M.data.length; i++) if (M.data[i].title === restore.title) { ri = i; break; }
    if (ri >= 0) need = Math.max(need, ri + 3);
  }
  appendRows(need);
  let target = null;
  if (restore && restore.inNav) target = M.nav._last;
  else if (ri >= 0) {
    const rowEl = M.rows.children[ri];
    const cards = rowEl ? rowEl.querySelectorAll('.card') : [];
    for (let i = 0; i < cards.length; i++) if (cards[i]._item && cards[i]._item.key === restore.key) { target = cards[i]; break; }
    if (!target && cards.length) target = cards[Math.min(restore.idx || 0, cards.length - 1)];
  }
  if (!target) target = M.rows.querySelector('.card') || M.nav._last;
  M.feat = featuredFor(tab); M.featI = 0;
  M.quiet = true; Nav.focus(target); M.quiet = false;
  M.lastBrowse = restore && target && target._item ? Date.now() : 0;
  if (restore && target && target._item) { M.spot.set(target._item); M.spot.dots(M.feat, -1, k => M.showFeat(k)); }
  else if (M.feat.length) M.showFeat(0);
  else if (target && target._item) M.spot.set(target._item);
  else if (M.data[0]) M.spot.set(M.data[0].items[0]);
  else M.spot.reset();
}

const ROTATE_BANNER = false;
// titles for the rotating banner: a few from each row on the page, ones with artwork first
function featuredFor(tab) {
  // rotation is switched off: the banner only shows what you point at
  if (!ROTATE_BANNER || tab === 'live' || tab === 'adult') return [];
  const seen = {}, withArt = [], noArt = [];
  M.data.forEach(r => {
    if (r.kind !== 'poster' || r.resume) return;
    r.items.slice(0, 8).forEach(it => {
      if (!it || seen[it.key] || it.type === 'episode') return;
      seen[it.key] = 1;
      (it.backdrop || it.img ? withArt : noArt).push(it);
    });
  });
  return shuffled(withArt.length >= 4 ? withArt : withArt.concat(noArt), 'feat' + tab).slice(0, 10);
}

function appendRows(n) {
  const end = Math.min(M.data.length, M.rendered + n);
  for (let i = M.rendered; i < end; i++) M.rows.appendChild(renderRow(M.data[i], i));
  M.rendered = end;
}

// the banner waits until you pause on a card (longer on TVs, so moving along a row stays smooth)
let spotT = null;
const spotSoon = it => {
  clearTimeout(spotT);
  spotT = setTimeout(() => { if (M) M.spot.set(it); }, document.body.classList.contains('tv-lite') ? 380 : 160);
};
function onMainFocus(it, el, ctx) {
  if (ctx.ri >= M.rendered - 3) appendRows(6);
  if (M.quiet) return; // focus set by PBTV itself, not you browsing
  M.lastBrowse = Date.now();
  M.spot.dots(M.feat, -1, k => M.showFeat(k));
  if (it) spotSoon(it);
}

function renderRow(r, ri) {
  const MAX = 40;
  const track = h('div', { class: 'track', 'data-sx': '', 'data-group': '' });
  const items = r.items.length > MAX ? r.items.slice(0, MAX) : r.items;
  for (let j = 0; j < items.length; j++) {
    track.appendChild(card(items[j], { list: r.items, index: j, resume: r.resume, focus: onMainFocus, ri: ri }));
  }
  const more = r.items.length > 6;
  if (more) {
    const sa = h('div', { class: 'card c-seeall ' + (r.kind === 'live' ? 'c-live' : 'c-poster'), 'data-f': '' },
      h('div', { class: 'sa-in' }, h('div', { class: 'sa-arrow' }, '\u2192'), h('div', null, 'See all'), h('div', { class: 'sa-n' }, r.items.length + (r.kind === 'live' ? ' channels' : ' titles'))));
    sa._activate = () => openGrid(r.title, r.items, r.kind);
    sa._focus = () => onMainFocus(null, sa, { ri: ri });
    track.appendChild(sa);
  }
  const title = h('div', { class: 'row-title' + (more ? ' link' : '') }, r.title,
    r.items.length > 1 ? h('span', { class: 'count' }, String(r.items.length)) : null,
    more ? h('span', { class: 'see' }, 'See all \u203a') : null);
  if (more) title.addEventListener('click', () => openGrid(r.title, r.items, r.kind));
  const row = h('div', { class: 'row ' + (r.kind === 'live' ? 'row-live' : 'row-poster'), 'data-anchor': '' }, title, track);
  if (REORDER_TABS[M.tab] && !r.pinned) {
    const mv = (lbl, tip, dir) => {
      const b = h('div', { class: 'rm-btn', title: tip }, lbl);
      b.addEventListener('click', e => { e.stopPropagation(); moveRow(row, dir); });
      return b;
    };
    title.appendChild(h('div', { class: 'row-move' }, mv('\u25b2', 'Move this row up', -1), mv('\u25bc', 'Move this row down', 1)));
  }
  row._row = true;
  row._track = track;
  addArrows(row, track);
  row._title = r.title;
  return row;
}

// Mouse / Magic Remote: arrows on the sides of a row that page it left and right
export function addArrows(host, track) {
  const mk = dir => {
    const a = h('div', { class: 'row-arrow ' + dir }, dir === 'left' ? '\u2039' : '\u203a');
    a.addEventListener('click', e => {
      e.stopPropagation();
      // page by whole cards so nothing is left half cut off at the edge
      const c = track.querySelector('.card, .c-ep');
      const step = c ? c.offsetWidth + (parseFloat(getComputedStyle(c).marginRight) || 0) : 300;
      const n = c ? Math.max(1, Math.floor((track.clientWidth - 160 + (step - c.offsetWidth)) / step)) : 1;
      track.scrollLeft += (dir === 'left' ? -1 : 1) * (c ? n * step : Math.max(300, track.clientWidth - 260));
    });
    host.appendChild(a);
    return a;
  };
  const l = mk('left'), r = mk('right');
  const upd = () => {
    l.classList.toggle('hide', track.scrollLeft < 5);
    r.classList.toggle('hide', track.scrollLeft + track.clientWidth >= track.scrollWidth - 5);
  };
  track.addEventListener('scroll', upd);
  setTimeout(upd, 0);
  host.addEventListener('mouseenter', upd);
}

/* ---- spotlight (the big preview at the top that follows your focus) ---- */
function buildSpot() {
  const el = h('div', { class: 'spot' });
  const shade = h('div', { class: 'spot-shade' });
  const title = h('div', { class: 'spot-title' });
  const meta = h('div', { class: 'spot-meta' });
  const desc = h('div', { class: 'spot-desc' });
  const now = h('div', { class: 'spot-now' });
  const hint = h('div', { class: 'spot-hint' });
  el.appendChild(shade);
  const info = h('div', { class: 'spot-info' }, title, meta, desc, now, hint);
  el.appendChild(info);
  const dots = h('div', { class: 'spot-dots' });
  el.appendChild(dots);
  let layer = null, curKey = null, token = 0, curItem = null, hovering = false;
  // pointing at the banner pauses the rotation; clicking it opens what's showing
  el.addEventListener('mouseenter', () => { hovering = true; el.classList.add('hover'); });
  el.addEventListener('mouseleave', () => { hovering = false; el.classList.remove('hover'); });
  info.addEventListener('click', e => { e.stopPropagation(); if (curItem) activate(curItem, {}); });

  function setLayer(item) {
    const L = h('div', { class: 'spot-layer' });
    if (item.type === 'live') {
      L.appendChild(h('div', { class: 'spot-glow', style: { background: glow(item.name) } }));
      const panel = h('div', { class: 'logo-panel', style: { background: gradFor(item.name) } }, h('div', { class: 'lp-fb' }, initials(item.name)));
      if (item.img) {
        const im = h('img', { alt: '' });
        im.onload = () => panel.classList.add('loaded');
        im.onerror = () => { if (im.parentNode) im.parentNode.removeChild(im); };
        im.src = item.img;
        panel.appendChild(im);
      }
      L.appendChild(panel);
    } else {
      const wide = item.backdrop || (item.type === 'episode' ? item.img : '');
      if (wide) { L.appendChild(img(wide, 'blur')); L.appendChild(img(wide, 'wide')); }
      else if (item.img) { L.appendChild(img(item.img, 'blur')); L.appendChild(img(item.img, 'poster')); }
      else L.appendChild(h('div', { class: 'spot-glow', style: { background: glow(displayTitle(item)) } }));
    }
    el.insertBefore(L, shade);
    const old = layer;
    layer = L;
    void L.offsetWidth;
    L.classList.add('show');
    if (old) setTimeout(() => { if (old.parentNode) old.parentNode.removeChild(old); }, 650);
  }
  function fill(item) {
    title.textContent = displayTitle(item);
    title.classList.toggle('long', displayTitle(item).length > 28);
    clear(meta);
    metaBits(item).forEach(b => meta.appendChild(b));
    desc.textContent = item.type === 'episode' ? (item.title || '') + (item.plot ? ' — ' + item.plot : '') : (item.plot || '');
    clear(now);
    hint.textContent = item.type === 'live' ? 'OK  Watch now      Hold OK  Add to My List'
      : item.type === 'episode' ? 'OK  Resume' : 'OK  Details      Hold OK  Add to My List';
  }
  return {
    el: el,
    get hovering() { return hovering; },
    get item() { return curItem; },
    reset() { curKey = null; },
    // the little dots that show where the rotation is up to (click one to jump to it)
    dots(list, idx, onPick) {
      clear(dots);
      if (!list || list.length < 2) return;
      list.forEach((it, i) => {
        const d = h('i', { class: i === idx ? 'on' : '' });
        d.addEventListener('click', e => { e.stopPropagation(); onPick(i); });
        dots.appendChild(d);
      });
    },
    set(item) {
      if (!item || item.key === curKey) return;
      curKey = item.key; curItem = item;
      const my = ++token;
      setLayer(item);
      fill(item);
      if (item.type === 'live' && App.source.getEpg) {
        App.source.getEpg(item).then(list => { if (my === token) renderEpg(now, list); }).catch(() => { });
      }
      if (item.type === 'movie' && App.source.getInfo && !item._infoTried && (!item.plot || !item.backdrop)) {
        setTimeout(() => {
          if (my !== token) return;
          App.source.getInfo(item).then(() => {
            if (my !== token) return;
            fill(item);
            if (item.backdrop) setLayer(item);
          }).catch(() => { });
        }, 450);
      }
    }
  };
}

/* =========================================================== details */

export function openDetails(item) {
  const el = h('div', { class: 'screen details' });
  const bg = h('div', { class: 'd-bg' });
  const title = h('div', { class: 'd-title' });
  const meta = h('div', { class: 'd-meta' });
  const plot = h('div', { class: 'd-plot' });
  const credits = h('div', { class: 'd-credits' });
  const btns = h('div', { class: 'd-btns', 'data-group': '', 'data-anchor': '' });
  const eps = h('div', { class: 'd-eps-wrap' });
  const scroll = h('div', { class: 'd-scroll', 'data-sy': 'nearest', 'data-pad': '40' },
    h('div', { class: 'd-content' }, title, meta, plot, credits), btns, eps);
  el.appendChild(bg);
  el.appendChild(h('div', { class: 'd-shade' }));
  el.appendChild(scroll);

  let series = null, season = null, epTrack = null;
  let active = item; // which version (HD / 4K) plays
  if (item.versions) item.versions.forEach(v => { if (v !== item) v.listKey = item.key; });
  const versions = item.versions && item.versions.length > 1 ? item.versions : null;
  const verRow = h('div', { class: 'd-versions', 'data-group': '' });

  function paintBg() {
    clear(bg);
    if (item.backdrop) bg.appendChild(img(item.backdrop, 'wide'));
    else if (item.img) { bg.appendChild(img(item.img, 'blur')); bg.appendChild(img(item.img, 'poster')); }
    else bg.appendChild(h('div', { class: 'spot-glow', style: { background: glow(item.name) } }));
  }
  function paintInfo() {
    title.textContent = item.name;
    title.classList.toggle('long', item.name.length > 26);
    clear(meta); metaBits(item, true).forEach(b => meta.appendChild(b));
    plot.textContent = item.plot || '';
    clear(credits);
    if (item.cast) credits.appendChild(h('div', null, h('span', null, 'Starring '), String(item.cast).split(',').slice(0, 4).join(', ')));
    if (item.director) credits.appendChild(h('div', null, h('span', null, 'Director '), item.director));
  }
  function allEps() {
    const a = [];
    if (series) series.seasons.forEach(s => s.episodes.forEach(e => a.push(e)));
    return a;
  }
  function renderBtns() {
    let fi = -1;
    if (Nav.cur && Nav.cur.parentNode === btns) fi = Array.prototype.indexOf.call(btns.children, Nav.cur);
    clear(btns);
    const add = (label, icon, fn) => {
      const b = h('div', { class: 'btn', 'data-f': '' }, icon ? h('span', { class: 'bi', html: icon }) : null, label);
      b._activate = fn;
      btns.appendChild(b);
    };
    if (item.type === 'movie') {
      const p = User.getProgress(active.key);
      if (p) {
        add('Resume  ' + fmtTime(p.pos), ICON.play, () => Player.open([active], 0, { resume: true }));
        add('Start Over', ICON.restart, () => Player.open([active], 0, {}));
      } else add('Play', ICON.play, () => Player.open([active], 0, {}));
    } else if (!series) {
      add('Loading episodes…', null, () => { });
    } else {
      const list = allEps();
      if (!list.length) add('No episodes available', null, () => { });
      else {
        const rp = User.resumePoint(active.id, list);
        if (rp) {
          const ep = list[rp.idx];
          const ep_p = rp.resume ? User.getProgress(ep.key) : null;
          add((rp.resume ? 'Resume ' : 'Play ') + epLabel(ep) + (ep_p ? '  ' + fmtTime(ep_p.pos) : ''), ICON.play, () => Player.open(list, rp.idx, { resume: rp.resume }));
          add('Start Over', ICON.restart, () => Player.open(list, 0, {}));
        } else add('Play ' + epLabel(list[0]), ICON.play, () => Player.open(list, 0, {}));
      }
    }
    const fav = User.isFav(item.key);
    add(fav ? 'In My List' : 'My List', fav ? ICON.check : ICON.plus, () => { toggleFavFor(item); renderBtns(); });
    add('Hide', ICON.hide, () => { Nav.popLayer(); hideItem(item); });
    if (fi >= 0) Nav.focus(btns.children[Math.min(fi, btns.children.length - 1)], { scroll: false });
  }
  function renderSeasons() {
    clear(eps);
    if (!series || !series.seasons.length) return;
    const pills = h('div', { class: 'd-seasons', 'data-group': '', 'data-sx': '', 'data-anchor': '' });
    series.seasons.forEach(s => {
      const p = h('div', { class: 'pill' + (s === season ? ' sel' : ''), 'data-f': '' }, s.name);
      p._focus = () => {
        if (season === s) return;
        season = s;
        Array.prototype.forEach.call(pills.children, c => c.classList.toggle('sel', c === p));
        renderEpisodes();
      };
      p._activate = () => { if (epTrack.firstChild) Nav.focus(epTrack.firstChild); };
      pills.appendChild(p);
    });
    // mouse wheel over the seasons scrolls them sideways
    pills.addEventListener('wheel', e => {
      if (pills.scrollWidth <= pills.clientWidth) return;
      e.preventDefault(); e.stopPropagation();
      pills.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY);
    }, { passive: false });
    const epCount = h('span', { class: 'd-sec-n' });
    pills.appendChild(epCount);
    pills._count = epCount;
    epTrack = h('div', { class: 'track d-eps', 'data-sx': '', 'data-group': '', 'data-anchor': '' });
    const sWrap = h('div', { class: 'row-wrap s-wrap' }, pills);
    eps.appendChild(sWrap);
    addArrows(sWrap, pills);
    // start with the selected season in view (e.g. when resuming season 12)
    setTimeout(() => { const sel = pills.querySelector('.pill.sel'); if (sel && sel.offsetLeft + sel.offsetWidth > pills.clientWidth - 80) pills.scrollLeft = sel.offsetLeft - 200; }, 0);
    const epWrap = h('div', { class: 'row-wrap' }, epTrack);
    eps.appendChild(epWrap);
    addArrows(epWrap, epTrack);
    renderEpisodes();
  }
  function renderEpisodes() {
    clear(epTrack);
    epTrack.scrollLeft = 0;
    epTrack._last = null;
    const list = allEps();
    const cnt = epTrack.parentNode && epTrack.parentNode.parentNode && epTrack.parentNode.parentNode.querySelector('.d-sec-n');
    if (cnt) cnt.textContent = season.episodes.length + ' episode' + (season.episodes.length === 1 ? '' : 's');
    season.episodes.forEach(ep => {
      const idx = list.indexOf(ep);
      const p = User.getProgress(ep.key);
      const c = h('div', { class: 'card c-ep', 'data-f': '' },
        h('div', { class: 'ep-art' }, art(ep.img, '', 'E' + ep.episode, gradFor(item.name + ep.episode)), p ? bar(p.pos / p.dur) : null, h('div', { class: 'ep-play', html: ICON.play })),
        h('div', { class: 'ep-t' }, ep.episode + '.  ' + ep.title),
        h('div', { class: 'ep-d' }, [ep.duration ? String(ep.duration).replace(/^00:/, '') : '', ep.plot].filter(Boolean).join('  ·  ')));
      c._ep = ep;
      c._activate = () => Player.open(list, idx, { resume: true });
      epTrack.appendChild(c);
    });
    setTimeout(() => { if (epTrack) epTrack.dispatchEvent(new Event('scroll')); }, 0);
  }

  function renderVersions() {
    clear(verRow);
    if (!versions) return;
    const used = {};
    verRow.appendChild(h('span', { class: 'dv-l' }, 'Version'));
    versions.forEach((v, i) => {
      let lbl = QUALITY_LABEL[qualityOf(v.name)];
      if (used[lbl]) lbl = lbl + ' ' + (i + 1);
      used[lbl] = 1;
      const p = h('div', { class: 'pill' + (v === active ? ' sel' : ''), 'data-f': '' }, lbl);
      p._activate = () => {
        if (active === v) return;
        active = v;
        Array.prototype.forEach.call(verRow.querySelectorAll('.pill'), c => c.classList.toggle('sel', c === p));
        if (item.type === 'series') { series = null; clear(eps); epTrack = null; renderBtns(); loadSeries(); }
        else renderBtns();
        toast(lbl + ' version selected');
      };
      verRow.appendChild(p);
    });
  }
  if (versions) btns.parentNode.insertBefore(verRow, btns);
  renderVersions();
  paintInfo(); paintBg(); renderBtns();
  el._onShow = () => {
    renderBtns();
    if (epTrack) Array.prototype.forEach.call(epTrack.children, c => {
      const art2 = c.querySelector('.ep-art');
      const old = art2.querySelector('.c-bar');
      if (old) art2.removeChild(old);
      const p = User.getProgress(c._ep.key);
      if (p) art2.insertBefore(bar(p.pos / p.dur), art2.querySelector('.ep-play'));
    });
  };
  Nav.pushLayer(el, btns.firstChild);

  if (item.type === 'movie' && App.source.getInfo) {
    App.source.getInfo(item).then(() => { if (el.parentNode) { paintInfo(); paintBg(); } }).catch(() => { });
  }
  function loadSeries() {
    const want = active;
    const done = d => {
      if (!el.parentNode || active !== want) return;
      d.seasons.forEach(se => se.episodes.forEach(e => { e.listKey = item.key; }));
      series = d;
      const list = allEps();
      const rp = User.resumePoint(active.id, list);
      season = d.seasons[0];
      if (rp) d.seasons.forEach(s => { if (s.episodes.indexOf(list[rp.idx]) >= 0) season = s; });
      paintInfo(); paintBg();
      const onBtns = Nav.cur && Nav.cur.parentNode === btns;
      renderBtns();
      if (onBtns || !Nav.cur || !el.contains(Nav.cur)) Nav.focus(btns.firstChild, { scroll: false });
      renderSeasons();
    };
    App.source.getSeries(active).then(done).catch(e => { done({ seasons: [] }); toast('Couldn’t load episodes: ' + friendly(e)); });
  }
  if (item.type === 'series') loadSeries();
}

/* =========================================================== see-all grid */

export function openGrid(title, items, kind) {
  const el = h('div', { class: 'screen grid-screen' });
  const grid = h('div', { class: 'grid ' + (kind === 'live' ? 'g-live' : 'g-poster') });
  el.appendChild(h('div', { class: 'grid-head' }, h('span', { class: 'gh-t' }, title), h('span', { class: 'gh-n' }, items.length + (kind === 'live' ? ' channels' : ' titles'))));
  el.appendChild(h('div', { class: 'grid-scroll', 'data-sy': 'nearest', 'data-pad': '40', 'data-wheel': '' }, grid));
  let n = 0;
  const more = () => {
    const end = Math.min(items.length, n + 70);
    for (let i = n; i < end; i++) grid.appendChild(card(items[i], { list: items, index: i, focus: (it, c, ctx) => { if (ctx.index > n - 25) more(); } }));
    n = end;
  };
  more();
  Nav.pushLayer(el);
}

/* =========================================================== search */

// scope follows the tab you searched from: Live TV searches channels only, etc.
const SCOPES = [['all', 'Everything'], ['live', 'Live TV'], ['movies', 'Movies'], ['series', 'Series']];
export function openSearch(fromTab) {
  const el = h('div', { class: 'screen search' });
  let q = '';
  let scope = fromTab === 'live' || fromTab === 'movies' || fromTab === 'series' ? fromTab : 'all';
  if (fromTab === 'adult' && Adult.unlocked) scope = 'adult';
  if (scope === 'live' && !App.lib.live.length) scope = 'all';
  const scopes = h('div', { class: 's-scopes', 'data-group': '' });
  SCOPES.forEach(sc => {
    if (scope === 'adult') return;
    if (sc[0] === 'live' && !App.lib.live.length) return;
    if (sc[0] === 'movies' && !App.lib.movies.length) return;
    if (sc[0] === 'series' && !App.lib.series.length) return;
    const p = h('div', { class: 'pill' + (sc[0] === scope ? ' sel' : ''), 'data-f': '' }, sc[1]);
    p._activate = () => {
      scope = sc[0];
      Array.prototype.forEach.call(scopes.children, c => c.classList.toggle('sel', c === p));
      paint(); run();
    };
    scopes.appendChild(p);
  });
  const qEl = h('div', { class: 's-query' });
  const kb = h('div', { class: 'kbd', 'data-group': '' });
  const type = ch => { if (q.length < 40) { q += ch; paint(); runSoon(); } };
  const del = () => { q = q.slice(0, -1); paint(); runSoon(); };
  'abcdefghijklmnopqrstuvwxyz1234567890'.split('').forEach(ch => {
    const k = h('div', { class: 'key', 'data-f': '' }, ch);
    k._activate = () => type(ch);
    kb.appendChild(k);
  });
  [['Space', () => type(' ')], ['⌫', del], ['Clear', () => { q = ''; paint(); run(); }]].forEach(d => {
    const k = h('div', { class: 'key wide', 'data-f': '' }, d[0]);
    k._activate = d[1];
    kb.appendChild(k);
  });
  const res = h('div', { class: 's-results' });
  const right = h('div', { class: 's-right', 'data-sy': 'nearest', 'data-pad': '50', 'data-wheel': '' }, res);
  el.appendChild(h('div', { class: 's-left' }, h('div', { class: 's-label' }, h('span', { html: ICON.search }), 'Search'), qEl, scopes, kb));
  el.appendChild(right);

  function paint() {
    clear(qEl);
    if (q) qEl.appendChild(document.createTextNode(q));
    else qEl.appendChild(h('span', { class: 'ph' }, { all: 'Titles, channels…', live: 'Channels…', movies: 'Movies…', series: 'Series…' }[scope]));
    qEl.appendChild(h('span', { class: 'caret' }));
  }
  const runSoon = debounce(run, 280);
  function find(list, s, max) {
    const a = [], b = [];
    for (let i = 0; i < list.length && a.length < max; i++) {
      const it = list[i];
      const n = it._n || (it._n = norm(it.name));
      const p = n.indexOf(s);
      if (p < 0) continue;
      if (p === 0 || n.charAt(p - 1) === ' ') a.push(it);
      else if (b.length < max) b.push(it);
    }
    return a.concat(b).slice(0, max);
  }
  function section(t, items, kind) {
    res.appendChild(h('div', { class: 's-sec' }, t));
    const g = h('div', { class: 's-grid ' + (kind === 'live' ? 'g-live' : 'g-poster') });
    items.forEach((it, i) => g.appendChild(card(it, { list: kind === 'live' ? items : [it], index: i })));
    res.appendChild(g);
  }
  function run() {
    clear(res);
    right.scrollTop = 0;
    const s = norm(q.trim());
    const what = { all: 'movies, series and channels', live: 'live channels', movies: 'movies', series: 'series', adult: 'the 18+ section' }[scope];
    if (!s) { res.appendChild(h('div', { class: 's-empty' }, 'Search ' + what + ' from your provider.')); return; }
    const pool = scope === 'adult' ? App.lib.adultItems.filter(i => i.type !== 'live') : scope === 'movies' ? App.lib.movies : scope === 'series' ? App.lib.series : scope === 'all' ? App.lib.vod : [];
    const vids = pool.length ? find(pool, s, 40) : [];
    const ch = scope === 'adult' ? find(App.lib.adultItems.filter(i => i.type === 'live'), s, 32) : scope === 'all' || scope === 'live' ? find(App.lib.live, s, scope === 'live' ? 60 : 32) : [];
    if (vids.length) section(scope === 'movies' ? 'Movies' : scope === 'series' ? 'Series' : 'Movies & Series', vids, 'poster');
    if (ch.length) section('Channels', ch, 'live');
    if (!vids.length && !ch.length) res.appendChild(h('div', { class: 's-empty' }, 'No matches for “' + q + '”'));
  }
  let typing = false; // true once you type on a real keyboard
  el._key = k => {
    if (k === 'del' && q) { del(); return true; }
    // Enter after typing on a keyboard: go to the results instead of pressing the on-screen key
    if (k === 'enter' && typing && Nav.cur && Nav.cur.closest('.s-left')) {
      run();
      const first = res.querySelector('.card');
      if (first) Nav.focus(first);
      return true;
    }
    if (k === 'up' || k === 'down' || k === 'left' || k === 'right') typing = false;
    return false;
  };
  el._type = ch => { typing = true; type(ch.toLowerCase()); };
  paint(); run();
  Nav.pushLayer(el, kb.firstChild);
}

/* =========================================================== settings */

export function openSettings() {
  const el = h('div', { class: 'screen settings' });
  const list = h('div', { class: 'set-scroll', 'data-sy': 'nearest', 'data-pad': '60', 'data-wheel': '' });
  const src = App.src || {};
  const L = App.lib;
  const row = (label, value, fn) => {
    const r = h('div', { class: 'set-row', 'data-f': '' }, h('span', null, label), h('span', { class: 'v' }, value || ''));
    r._activate = () => fn(r);
    list.appendChild(r);
    return r;
  };
  const what = src.kind === 'xtream' ? 'Xtream Codes · ' + host(src.server)
    : src.kind === 'm3u' ? 'M3U playlist · ' + host(src.url) : 'Demo library';
  el.appendChild(h('div', { class: 'set-head' }, 'Settings'));
  el.appendChild(h('div', { class: 'set-sub' }, what, h('span', null, L.live.length + ' channels · ' + L.movies.length + ' movies · ' + L.series.length + ' series')));
  if (App.source.status) {
    const cr = row('Connections', 'Checking\u2026', r => { r.querySelector('.v').textContent = 'Checking\u2026'; check(r); });
    const check = r => App.source.status().then(st => {
      r.querySelector('.v').textContent = st.max ? st.active + ' of ' + st.max + ' in use' + (st.active >= st.max ? ' \u2014 another screen may still be connected' : '') : 'Unknown';
    }).catch(() => { r.querySelector('.v').textContent = 'Couldn\u2019t check'; });
    check(cr);
  }
  row('Refresh library', 'Reload channels and titles', () => App.connect(App.src).catch(e => toast(friendly(e))));
  row('Change source', 'Sign in with a different provider', () => openSetup(false));
  const offN = App.hidden.tags.length;
  row('Languages', offN ? offN + ' hidden' : 'All shown', r => openLanguages(n => { r.querySelector('.v').textContent = n ? n + ' hidden' : 'All shown'; }));
  const qLbl = () => App.hidden.prefer4k ? '4K when available' : 'HD (smoother streaming)';
  row('Preferred version', qLbl(), r => {
    App.hidden.prefer4k = !App.hidden.prefer4k;
    App.applyFilters();
    r.querySelector('.v').textContent = qLbl();
  });
  const qsLbl = () => App.hidden.showQuality ? 'Shown' : 'Hidden';
  row('4K / 8K-only titles', qsLbl(), r => {
    App.hidden.showQuality = !App.hidden.showQuality;
    App.applyFilters();
    r.querySelector('.v').textContent = qsLbl();
  });
  const adultLbl = () => Adult.cfg.on ? 'On \u00b7 PIN protected' : 'Off';
  row('Adult (18+) section', adultLbl(), r => openAdultSettings(() => { r.querySelector('.v').textContent = adultLbl(); }));
  const catN = App.hidden.cats.length;
  const hgN = homeHiddenGenres().length;
  row('Genres', hgN ? hgN + ' switched off' : 'All shown', r => openHomeGenres(n => { r.querySelector('.v').textContent = n ? n + ' switched off' : 'All shown'; }));
  const hidN = (App.hidden.items || []).length;
  row('Hidden titles', hidN ? hidN + ' hidden' : 'None', r => openHiddenTitles(n => { r.querySelector('.v').textContent = n ? n + ' hidden' : 'None'; }));
  row('Hide categories', catN ? catN + ' hidden' : 'All shown', r => openCategories(n => { r.querySelector('.v').textContent = n ? n + ' hidden' : 'All shown'; }));
  if (src.kind === 'xtream') {
    const lbl = () => App.settings.liveFormat === 'ts' ? 'MPEG-TS (.ts)' : 'HLS (.m3u8)';
    row('Live stream format', lbl(), r => {
      App.settings.liveFormat = App.settings.liveFormat === 'ts' ? 'm3u8' : 'ts';
      App.saveSettings();
      r.querySelector('.v').textContent = lbl();
    });
  }
  row('Reset row order', 'Put Home, Movies, Series and Live TV rows back in their usual order', () => { Store.set('rowOrder', {}); App.dirty = true; toast('Row order reset'); });
  row('Clear watch progress', 'Where you stopped in movies and episodes', () => { User.clearHistory(); App.dirty = true; toast('Watch progress cleared'); });
  row('Clear My List', User.favs.length + ' saved', r => { User.clearFavs(); App.dirty = true; r.querySelector('.v').textContent = '0 saved'; toast('My List cleared'); });
  list.appendChild(h('div', { class: 'set-foot' }, appVersionText() + '  \u00b7  ' + (window.PBTVNative
    ? 'Press Menu (\u2630) on any title to add it to My List or hide it. Hold OK also adds to My List.'
    : 'Hold OK (or the red button) on any title to add it to My List. Hover and click the eye icon (or the yellow button) to hide it.')));
  el.appendChild(list);
  Nav.pushLayer(el);
}

/* =========================================================== setup / sign-in */

export function openSetup(isBase, err) {
  const prev = App.src && App.src.kind !== 'demo' ? App.src : null;
  let mode = (prev && prev.kind) || 'xtream';
  const el = h('div', { class: 'screen setup' });
  const modes = h('div', { class: 'modes', 'data-group': '' });
  const form = h('div', { class: 'form' });
  const status = h('div', { class: 'status' });
  const inputs = {};
  const setStatus = (msg, bad) => { status.textContent = msg || ''; status.classList.toggle('err', !!bad); };

  function field(name, label, ph, type, val) {
    const i = h('input', { class: 'field', 'data-f': '', type: type || 'text', placeholder: ph, autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
    i.value = val || '';
    i._activate = () => { i.focus(); };
    inputs[name] = i;
    form.appendChild(h('div', { class: 'f-label' }, label));
    form.appendChild(i);
  }
  function paintForm() {
    clear(form);
    if (mode === 'xtream') {
      field('server', 'Server address', 'http://provider.example.com:8080', 'url', prev && prev.server);
      field('user', 'Username', 'Your username', 'text', prev && prev.user);
      field('pass', 'Password', 'Your password', 'password', prev && prev.pass);
    } else {
      field('url', 'Playlist address (M3U)', 'http://provider.example.com/playlist.m3u', 'url', prev && prev.url);
    }
    const go = h('div', { class: 'btn go', 'data-f': '' }, 'Connect');
    go._activate = connect;
    form.appendChild(go);
    Array.prototype.forEach.call(modes.children, b => b.classList.toggle('sel', b._mode === mode));
  }
  [['xtream', 'Xtream Codes'], ['m3u', 'M3U Playlist'], ['demo', 'Try the Demo']].forEach(m => {
    const b = h('div', { class: 'pill big', 'data-f': '' }, m[1]);
    b._mode = m[0];
    b._activate = () => {
      if (m[0] === 'demo') { run({ kind: 'demo' }); return; }
      if (mode !== m[0]) { mode = m[0]; paintForm(); }
      Nav.focus(form.querySelector('.field'));
    };
    modes.appendChild(b);
  });
  function connect() {
    if (mode === 'xtream') {
      const s = { kind: 'xtream', server: inputs.server.value.trim(), user: inputs.user.value.trim(), pass: inputs.pass.value.trim() };
      if (!s.server || !s.user || !s.pass) return setStatus('Enter the server address, username and password from your provider.', true);
      run(s);
    } else {
      const url = inputs.url.value.trim();
      if (!url) return setStatus('Enter your playlist address.', true);
      run({ kind: 'm3u', url: /^https?:\/\//i.test(url) ? url : 'http://' + url });
    }
  }
  function run(s) {
    setStatus('');
    App.connect(s).catch(e => setStatus(friendly(e), true));
  }
  el.appendChild(h('div', { class: 'setup-glow' }));
  el.appendChild(h('div', { class: 'setup-card' },
    h('div', { class: 'logo big' }, 'PBTV'),
    h('div', { class: 'tagline' }, 'Your IPTV, beautifully.'),
    modes, form, status,
    h('div', { class: 'f-hint' }, 'Arrows to move · OK to type · Your sign-in stays on this TV')));
  paintForm();
  if (err) setStatus(err, true);
  const first = prev ? form.querySelector('.field') : modes.firstChild;
  if (isBase) Nav.setBase(el, first); else Nav.pushLayer(el, first);
}

/* =========================================================== languages & categories */

function countText(t) {
  const out = [];
  if (t.live) out.push(t.live + ' channel' + (t.live === 1 ? '' : 's'));
  if (t.movie) out.push(t.movie + ' movie' + (t.movie === 1 ? '' : 's'));
  if (t.series) out.push(t.series + ' series');
  return out.join(' · ');
}

function toggleRow(label, detail, on, onToggle) {
  const r = h('div', { class: 'set-row tg-row' + (on ? '' : ' off'), 'data-f': '' },
    h('span', { class: 'tg-l' }, h('span', { class: 'tg-name' }, label), h('span', { class: 'tg-d' }, detail)),
    h('span', { class: 'tg' }, h('i')));
  r._set = v => { on = v; r.classList.toggle('off', !on); };
  r._activate = () => { r._set(!on); onToggle(on); };
  return r;
}

function filterScreen(title, sub, done) {
  const el = h('div', { class: 'screen settings filter-screen' });
  const list = h('div', { class: 'set-scroll', 'data-sy': 'nearest', 'data-pad': '60', 'data-wheel': '' });
  el.appendChild(h('div', { class: 'set-head' }, title));
  el.appendChild(h('div', { class: 'set-sub' }, sub));
  el.appendChild(list);
  let changed = false;
  el._changed = () => { changed = true; };
  el._onClose = () => {
    if (!changed) { if (done) done(); return; }
    // re-sorting the library takes a moment on a Fire Stick: show it's working and let the screen draw first
    Loading.show('Updating\u2026');
    setTimeout(() => {
      try { App.applyFilters(); } catch (e) { toast('Couldn\u2019t update the library. It will be fixed next time PBTV starts.'); }
      Loading.hide();
      if (done) done();
    }, 60);
  };
  return { el: el, list: list };
}

export function openLanguages(onDone) {
  const L = App.lib, H = App.hidden;
  const label = t => LANG_NAMES[t] || t;
  const all = Object.keys(L.tags);
  const eng = ENGLISH.filter(t => all.indexOf(t) >= 0);
  const others = all.filter(t => t !== '_' && ENGLISH.indexOf(t) < 0).sort((a, b) => label(a).localeCompare(label(b)));
  const tags = eng.concat(others, all.indexOf('_') >= 0 ? ['_'] : []);
  const S = filterScreen('Languages', 'Turn off languages you don\u2019t watch. Drag the scroll bar to move fast, or press CH+ / CH\u2212 (Page Up / Down) to jump.',
    () => onDone && onDone(H.tags.length));
  const rows = [];
  const set = (tag, on) => {
    H.tags = H.tags.filter(t => t !== tag);
    if (!on) H.tags.push(tag);
    S.el._changed();
  };
  const btns = h('div', { class: 'set-btns', 'data-group': '' });
  const b1 = h('div', { class: 'btn', 'data-f': '' }, 'Show all');
  b1._activate = () => { H.tags = []; rows.forEach(r => r._set(true)); S.el._changed(); };
  const b2 = h('div', { class: 'btn', 'data-f': '' }, 'Hide all');
  b2._activate = () => { H.tags = tags.slice(); rows.forEach(r => r._set(false)); S.el._changed(); toast('Now turn on the languages you want'); };
  btns.appendChild(b1); btns.appendChild(b2);
  S.list.appendChild(btns);
  if (tags.length <= 1) S.list.appendChild(h('div', { class: 'empty' }, 'Your provider doesn’t tag its channels by language, so there’s nothing to filter here. Use Hide categories instead.'));
  tags.forEach(tag => {
    if (tag === eng[0]) S.list.appendChild(h('div', { class: 's-sec set-sec' }, 'English-speaking'));
    if (tag === others[0]) S.list.appendChild(h('div', { class: 's-sec set-sec' }, 'Other languages'));
    if (tag === '_') S.list.appendChild(h('div', { class: 's-sec set-sec' }, 'Not labelled by your provider'));
    const name = LANG_NAMES[tag] ? (tag === '_' || tag.length > 3 ? LANG_NAMES[tag] : LANG_NAMES[tag] + '  (' + tag + ')') : tag;
    const r = toggleRow(name, countText(L.tags[tag]), H.tags.indexOf(tag) < 0, on => set(tag, on));
    rows.push(r);
    S.list.appendChild(r);
  });
  Nav.pushLayer(S.el, rows[0] || b1);
}

export function openCategories(onDone) {
  const L = App.lib, H = App.hidden;
  const S = filterScreen('Hide categories', 'Switch off any category you never watch. Drag the scroll bar, or press CH+ / CH\u2212 (Page Up / Down) to jump.',
    () => onDone && onDone(H.cats.length));
  let first = null;
  [['live', 'Live TV'], ['movie', 'Movies'], ['series', 'Series']].forEach(t => {
    const cats = L.allCats[t[0]] || [];
    if (!cats.length) return;
    S.list.appendChild(h('div', { class: 's-sec set-sec' }, t[1]));
    cats.forEach(c => {
      const detail = c.items.length + (t[0] === 'live' ? ' channels' : ' titles') + (c.langOff ? '  ·  language hidden' : '');
      const r = toggleRow(c.name, detail, H.cats.indexOf(c.key) < 0 && !c.langOff && !c.adultOff, on => {
        H.cats = H.cats.filter(k => k !== c.key);
        if (!on) H.cats.push(c.key);
        S.el._changed();
      });
      if (c.langOff || c.adultOff) r.classList.add('locked');
      if (!first) first = r;
      S.list.appendChild(r);
    });
  });
  Nav.pushLayer(S.el, first);
}

export function openHiddenTitles(onDone) {
  const H = App.hidden;
  const S = filterScreen('Hidden titles', 'Things you hid. Switch one on to bring it back.', () => onDone && onDone((H.items || []).length));
  const list = (H.items || []).slice();
  if (!list.length) S.list.appendChild(h('div', { class: 'empty' }, 'Nothing hidden. Hover over any title and click the hide icon, or use Hide on its details page.'));
  let first = null;
  list.forEach(x => {
    const kind = { movie: 'Movie', series: 'Series', live: 'Channel' }[x.type] || '';
    const r = toggleRow(x.name, kind, false, on => {
      H.items = H.items.filter(y => y.key !== x.key);
      if (!on) H.items.push(x);
      S.el._changed();
    });
    if (!first) first = r;
    S.list.appendChild(r);
  });
  Nav.pushLayer(S.el, first);
}

/* =========================================================== PIN pad & 18+ settings */

// openPin({mode: 'verify' | 'create', title, sub, onOk})
// "PBTV 1.0.15 (Fire TV)" in the app, "PBTV browser version, updated 2026-12-10" on a computer
function appVersionText() {
  const built = typeof __PBTV_BUILT__ !== 'undefined' ? __PBTV_BUILT__ : '';
  try {
    if (window.PBTVNative && window.PBTVNative.appVersion) return 'PBTV ' + window.PBTVNative.appVersion() + ' (Fire TV / Android)';
  } catch (e) { }
  if (/Web0S|webOS/i.test(navigator.userAgent)) return 'PBTV for LG' + (built ? ', updated ' + built : '');
  return 'PBTV browser version' + (built ? ', updated ' + built : '');
}

// Menu (three lines) on a title: a small pop-up with My List and Hide
// small pop-up right beside the title you're on (Menu button, or hold OK): My List / Hide.
// The page stays where it is underneath.
export function openCardMenu(item, anchor) {
  anchor = anchor || Nav.cur;
  const el = h('div', { class: 'screen card-menu', 'data-overlay': '' });
  const box = h('div', { class: 'cm-box', 'data-group': '' });
  const inList = User.isFav(User.listKeyOf ? User.listKeyOf(item) : item.key) || User.isFav(item.key);
  const btn = (label, fn) => {
    const b = h('div', { class: 'cm-btn', 'data-f': '' }, label);
    b._activate = () => { Nav.popLayer(); if (fn) setTimeout(fn, 0); };
    box.appendChild(b);
    return b;
  };
  box.appendChild(h('div', { class: 'cm-title' }, item.name || ''));
  const first = item.type === 'episode' ? null : btn(inList ? 'Remove from My List' : 'Add to My List', () => toggleFavFor(item));
  if (item.type !== 'episode') btn('Hide this', () => hideItem(item));
  btn('Cancel', null);
  el.appendChild(box);
  Nav.pushLayer(el, first || box.querySelector('.cm-btn'));
  placeBeside(box, anchor, el);
}

function placeBeside(box, anchor, layer) {
  try {
    if (!anchor || !anchor.getBoundingClientRect) return;
    const stage = layer.parentNode.getBoundingClientRect();
    const sc = getScale();
    const a = anchor.getBoundingClientRect();
    const W = 1920, H = 1080, bw = box.offsetWidth, bh = box.offsetHeight, gap = 24;
    const left = (a.left - stage.left) / sc, right = (a.right - stage.left) / sc;
    const top = (a.top - stage.top) / sc;
    let x = right + gap;
    if (x + bw > W - 30) x = left - gap - bw;     // no room on the right: open on the left
    if (x < 30) x = Math.max(30, Math.min(W - bw - 30, left));
    const y = Math.max(30, Math.min(H - bh - 30, top));
    box.classList.add('beside');
    box.style.left = Math.round(x) + 'px';
    box.style.top = Math.round(y) + 'px';
  } catch (e) { }
}

export function openPin(opts) {
  const el = h('div', { class: 'screen settings pin-screen' });
  let pin = '', first = null;
  const title = h('div', { class: 'pin-title' }, opts.title);
  const sub = h('div', { class: 'pin-sub' }, opts.sub || '');
  const dots = h('div', { class: 'pin-dots' });
  const err = h('div', { class: 'pin-err' });
  const pad = h('div', { class: 'pin-pad', 'data-group': '' });
  const paint = () => { clear(dots); for (let i = 0; i < 4; i++) dots.appendChild(h('i', { class: i < pin.length ? 'on' : '' })); };
  const fail = msg => {
    err.textContent = msg; pin = ''; paint();
    dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake');
  };
  const done = () => {
    if (opts.mode === 'verify') {
      if (Adult.check(pin)) { Nav.popLayer(); opts.onOk(pin); } else fail('Wrong PIN. Try again.');
    } else if (first === null) {
      first = pin; pin = ''; paint(); err.textContent = '';
      title.textContent = 'Enter it again to confirm';
    } else if (pin === first) {
      Adult.setPin(pin); Nav.popLayer(); opts.onOk(pin);
    } else { first = null; title.textContent = opts.title; fail('The PINs didn\u2019t match. Start again.'); }
  };
  const press = d => { if (pin.length >= 4) return; pin += d; err.textContent = ''; paint(); if (pin.length === 4) setTimeout(done, 150); };
  const back = () => { pin = pin.slice(0, -1); paint(); };
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', '\u232b'].forEach(k => {
    const b = h('div', { class: 'key pin-key', 'data-f': '' }, k);
    b._activate = () => { if (k === 'Clear') { pin = ''; paint(); } else if (k === '\u232b') back(); else press(k); };
    pad.appendChild(b);
  });
  el._type = ch => { if (/[0-9]/.test(ch)) press(ch); };
  el._key = k => { if (k === 'del' && pin) { back(); return true; } return false; };
  el.appendChild(h('div', { class: 'pin-box' }, title, sub, dots, err, pad));
  paint();
  Nav.pushLayer(el, pad.children[4]);
}

export function openAdultSettings(onDone) {
  const el = h('div', { class: 'screen settings' });
  const list = h('div', { class: 'set-scroll', 'data-sy': 'nearest', 'data-pad': '60', 'data-wheel': '' });
  el.appendChild(h('div', { class: 'set-head' }, 'Adult (18+)'));
  el.appendChild(h('div', { class: 'set-sub' }, 'Adult content never appears on Home, in genres or in search. Turn this on to get a separate 18+ tab that asks for your PIN every time.'));
  el.appendChild(list);
  el._onClose = () => { App.dirty = true; if (onDone) onDone(); };
  function render() {
    clear(list);
    const row = (label, value, fn) => {
      const r = h('div', { class: 'set-row', 'data-f': '' }, h('span', null, label), h('span', { class: 'v' }, value || ''));
      r._activate = fn; list.appendChild(r); return r;
    };
    const n = (App.lib.adultItems || []).length;
    row('18+ section', Adult.cfg.on ? 'On' : 'Off', () => {
      if (Adult.cfg.on) openPin({ mode: 'verify', title: 'Enter your PIN', sub: 'to turn the 18+ section off', onOk: () => { Adult.setOn(false); toast('18+ section turned off'); render(); } });
      else if (!Adult.hasPin()) openPin({ mode: 'create', title: 'Create a 4-digit PIN', sub: 'You\u2019ll need it to open the 18+ section.', onOk: () => { Adult.setOn(true); toast('18+ section is on. Find it in the top menu.'); render(); } });
      else openPin({ mode: 'verify', title: 'Enter your PIN', sub: 'to turn the 18+ section on', onOk: () => { Adult.setOn(true); toast('18+ section is on. Find it in the top menu.'); render(); } });
    });
    if (Adult.hasPin()) {
      row('Review 18+ sections', 'Move anything that isn\u2019t porn back', () => openPin({ mode: 'verify', title: 'Enter your PIN', sub: 'to review the 18+ sections', onOk: () => setTimeout(openAdultReview, 50) }));
      row('Change PIN', '', () => openPin({ mode: 'verify', title: 'Enter your current PIN', onOk: () => setTimeout(() => openPin({ mode: 'create', title: 'Choose a new PIN', onOk: () => { toast('PIN changed'); render(); } }), 50) }));
      row('Remove PIN', 'Also turns the 18+ section off', () => openPin({ mode: 'verify', title: 'Enter your PIN', sub: 'to remove it', onOk: () => { Adult.setPin(null); Adult.setOn(false); toast('PIN removed'); render(); } }));
    }
    list.appendChild(h('div', { class: 'set-foot' }, n ? n + ' adult titles and channels found from your provider.' : 'No adult content was found from your provider.'));
    if (list.firstChild) Nav.focus(list.firstChild, { scroll: false });
  }
  Nav.pushLayer(el);
  render();
}

export function openHomeGenres(onDone) {
  const H = App.hidden;
  const S = filterScreen('Genres', 'Switch off genres you don\u2019t want to see. They disappear from Home, Movies and Series.',
    () => onDone && onDone(homeHiddenGenres().length));
  let first = null;
  const byCat = genresFromHiddenCats();
  VOD_ORDER.forEach(g => {
    const n = ((App.lib.genres.movie || []).concat(App.lib.genres.series || [])).filter(x => x.name === g).reduce((a, x) => a + x.items.length, 0);
    if (byCat[g]) {
      const r = toggleRow(g, 'Off because its category is hidden (Settings \u2192 Hide categories)', false, () => {});
      r.classList.add('locked');
      r._activate = () => toast('Show its category again in Settings \u2192 Hide categories');
      if (!first) first = r;
      S.list.appendChild(r);
      return;
    }
    const r = toggleRow(g, n ? n + ' titles' : 'none found', homeHiddenGenres().indexOf(g) < 0, on => {
      H.homeGenres = homeHiddenGenres().filter(x => x !== g);
      if (!on) H.homeGenres.push(g);
      S.el._changed();
    });
    if (!first) first = r;
    S.list.appendChild(r);
  });
  Nav.pushLayer(S.el, first);
}

// list every section PBTV treats as 18+, with a switch to send it back to the normal rows
export function openAdultReview() {
  const H = App.hidden;
  H.notAdult = H.notAdult || [];
  const S = filterScreen('Review 18+ sections', 'Switch off anything that isn\u2019t porn. It moves back to the normal rows (and genres).', null);
  let first = null;
  ['live', 'movie', 'series'].forEach(type => {
    const cats = (App.lib.allCats[type] || []).filter(c => c.adult || H.notAdult.indexOf(type + ':' + c.id) >= 0);
    if (!cats.length) return;
    S.list.appendChild(h('div', { class: 's-sec set-sec' }, { live: 'Live TV', movie: 'Movies', series: 'Series' }[type]));
    cats.forEach(c => {
      const k = type + ':' + c.id;
      const r = toggleRow(c.name, c.items.length + (type === 'live' ? ' channels' : ' titles'), H.notAdult.indexOf(k) < 0, on => {
        H.notAdult = H.notAdult.filter(x => x !== k);
        if (!on) H.notAdult.push(k);
        S.el._changed();
      });
      if (!first) first = r;
      S.list.appendChild(r);
    });
  });
  if (!first) S.list.appendChild(h('div', { class: 'empty' }, 'No sections are being treated as 18+.'));
  Nav.pushLayer(S.el, first);
}
