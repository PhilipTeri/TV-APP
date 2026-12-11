import { App } from './state.js';
import { Store, IDB } from './store.js';
import { makeSource, XtreamSource, xtreamFromUrl, sigOf } from './sources.js';
import { buildLibrary, ENGLISH, titleKey } from './library.js';
import { Nav } from './nav.js';
import { keyName } from './keys.js';
import { SCALE, friendly, h } from './util.js';
import { Loading, toggleFavFor, toast, ICON, hideItem } from './ui.js';
import { showMain, openSetup, goBack, openCardMenu } from './views.js';

const CACHE_MS = 12 * 3600 * 1000; // re-download the library at most twice a day

App.settings = Object.assign({ liveFormat: 'm3u8' }, Store.get('settings', {}));
App.saveSettings = () => Store.set('settings', App.settings);
App.hidden = Object.assign({ tags: [], cats: [] }, Store.get('hidden', {}));
// Build the library; any language seen for the first time starts switched off
// unless it's English-speaking (or untagged). Never hides everything.
function buildWithDefaults(raw) {
  // genres learned from movie details earlier
  const known = Store.get('genres', {});
  (raw.movies || []).forEach(m => { if (!m.genre && known[m.id]) m.genre = known[m.id]; });
  const H = App.hidden;
  H.known = H.known || [];
  let lib = buildLibrary(raw, H);
  const fresh = Object.keys(lib.tags).filter(t => H.known.indexOf(t) < 0);
  if (!fresh.length) return lib;
  fresh.forEach(t => H.known.push(t));
  const off = fresh.filter(t => t !== '_' && ENGLISH.indexOf(t) < 0 && H.tags.indexOf(t) < 0);
  if (off.length) {
    H.tags = H.tags.concat(off);
    const next = buildLibrary(raw, H);
    if (next.live.length + next.movies.length + next.series.length) lib = next;
    else H.tags = H.tags.filter(t => off.indexOf(t) < 0); // provider has no English: keep everything
  }
  Store.set('hidden', H);
  return lib;
}

// Hiding one title: take it out of the library in place (instant), instead of rebuilding
// everything (which takes seconds on a Fire Stick). The full rebuild happens next time PBTV starts.
App.hideQuick = item => {
  Store.set('hidden', App.hidden);
  const key = item.key;
  const seen = new Set();
  const purge = v => {
    if (!v || typeof v !== 'object' || seen.has(v)) return v;
    seen.add(v);
    if (Array.isArray(v)) {
      for (let i = v.length - 1; i >= 0; i--) {
        const el = v[i];
        if (el && el.key === key) v.splice(i, 1);
        else if (el && typeof el === 'object' && !el.key) purge(el);
      }
      return v;
    }
    if (v instanceof Map) { v.delete(key); return v; }
    Object.keys(v).forEach(k => { const x = v[k]; if (x && typeof x === 'object' && !x.key) purge(x); });
    return v;
  };
  purge(App.lib);
  App.libVer = (App.libVer || 0) + 1;
  App.dirty = true;
};

App.applyFilters = () => {
  Store.set('hidden', App.hidden);
  const t = Date.now();
  const old = App.lib;
  App.lib = null; // let the old copy be freed while the new one is built (less memory on a Fire Stick)
  try { App.lib = buildLibrary(App.raw, App.hidden); }
  catch (e) { App.lib = old; console.log('[PBTV] library rebuild failed: ' + (e && e.message)); throw e; }
  console.log('[PBTV] library rebuilt in ' + (Date.now() - t) + ' ms');
  App.dirty = true;
};

App.connect = function (src) {
  Loading.show('Connecting…');
  const progress = m => Loading.show(m);
  let chain = Promise.resolve(null);
  // An M3U link of the form .../get.php?username=..&password=.. is really an Xtream account:
  // use the Xtream API instead for posters, plots, episodes and the TV guide.
  const x = src.kind === 'm3u' ? xtreamFromUrl(src.url) : null;
  if (x) {
    chain = new XtreamSource(x).load(progress).then(raw => {
      src = { kind: 'xtream', server: x.server, user: x.user, pass: x.pass };
      return raw;
    }, () => null);
  }
  return chain.then(raw => raw || makeSource(src).load(progress)).then(raw => {
    if (!raw.live.length && !raw.movies.length && !raw.series.length) throw new Error('Connected, but the playlist has no channels or videos in it.');
    App.src = src;
    App.source = makeSource(src);
    App.raw = raw;
    App.lib = buildWithDefaults(raw);
    Store.set('source', src);
    IDB.set('lib', { sig: sigOf(src), t: Date.now(), raw: raw });
    Loading.hide();
    showMain('home');
    if (App.hidden.tags.length && !Store.get('langTip', false)) {
      Store.set('langTip', true);
      setTimeout(() => toast('Showing English channels. Add more in Settings \u2192 Languages'), 1500);
    }
    return true;
  }, e => { Loading.hide(); throw e; });
};

function scaleApp() {
  const app = document.getElementById('app');
  const de = document.documentElement;
  let w = window.innerWidth || de.clientWidth, hh = window.innerHeight || de.clientHeight;
  // Fire TV / Android TV app: ask the app for the TV's real size (the web engine can report it wrong)
  try {
    if (window.PBTVNative && window.PBTVNative.screenWidth) {
      const nw = +window.PBTVNative.screenWidth(), nh = +window.PBTVNative.screenHeight();
      if (nw > 0 && nh > 0) { w = nw; hh = nh; }
    }
  } catch (e) { }
  // TV apps can report a zero-size screen for a moment while starting: wait and try again
  if (!w || !hh) { setTimeout(scaleApp, 100); return; }
  const s = Math.min(w / 1920, hh / 1080);
  SCALE.v = s;
  app.style.transform = 'scale(' + s + ')';
  app.style.left = Math.round((w - 1920 * s) / 2) + 'px';
  app.style.top = Math.round((hh - 1080 * s) / 2) + 'px';
}

function hideKeyboard() {
  try { if (window.PBTVNative && window.PBTVNative.hideKeyboard) window.PBTVNative.hideKeyboard(); } catch (e) { }
}

function bindInput() {
  // Fire TV / Android TV app: selecting a text box opens a native Android typing box
  // (reliable keyboard, works with phone typing); the text is put back into PBTV's box.
  let nid = 0;
  document.addEventListener('focusin', e => {
    const t = e.target;
    if (!t || t.tagName !== 'INPUT' || !window.PBTVNative || !window.PBTVNative.editText) return;
    if (!t.dataset.nid) t.dataset.nid = 'f' + (++nid);
    const lab = t.previousElementSibling && t.previousElementSibling.textContent ? t.previousElementSibling.textContent : (t.placeholder || '');
    t.blur();
    try { window.PBTVNative.editText(t.dataset.nid, lab, t.value || '', t.type === 'password'); } catch (err) { }
  });
  window.pbtvTextDone = (id, text) => {
    const t = document.querySelector('input[data-nid="' + id + '"]');
    if (!t) return;
    if (text != null) {
      t.value = text;
      t.dispatchEvent(new Event('input', { bubbles: true }));
      t.dispatchEvent(new Event('change', { bubbles: true }));
      Nav.move('down'); // on to the next box (or the Connect button)
    }
  };
  // (the keyboard is put away only when you move off the box or press Back: see below.
  //  Not on every focus change, because opening the TV keyboard itself briefly takes focus.)
  let enterTimer = null, enterHeld = false;

  document.addEventListener('keydown', e => {
    const ae = document.activeElement;
    const k = keyName(e);
    // While typing in a text field the TV keyboard is up: only intercept what leaves the field
    if (ae && ae.tagName === 'INPUT') {
      if (k === 'up' || k === 'down') { e.preventDefault(); ae.blur(); hideKeyboard(); Nav.move(k); }
      // Fire TV / Android TV app: typing happens in a pop-up, so left/right always move between buttons
      else if ((k === 'left' || k === 'right') && window.PBTVNative) { e.preventDefault(); ae.blur(); Nav.move(k); }
      else if (k === 'enter') { e.preventDefault(); ae.blur(); hideKeyboard(); Nav.move('down'); }
      else if (k === 'back') { e.preventDefault(); ae.blur(); hideKeyboard(); }
      return;
    }
    const top = Nav.root();
    if (!k) {
      if (top && top._type && e.key && e.key.length === 1 && /[\w ]/.test(e.key)) { e.preventDefault(); top._type(e.key); }
      return;
    }
    e.preventDefault();
    if (top && top._key && top._key(k, e)) return;
    switch (k) {
      case 'left': case 'right': case 'up': case 'down': Nav.move(k); break;
      case 'enter': {
        if (e.repeat || enterTimer || enterHeld) return;
        const cur = Nav.cur;
        // hold OK on a title/channel = add to My List
        if (cur && cur._item && top && top.contains(cur)) {
          enterTimer = setTimeout(() => { enterTimer = null; enterHeld = true; toggleFavFor(cur._item); }, 650);
        } else Nav.activate();
        break;
      }
      case 'back': case 'del': goBack(); break;
      // CH+/CH- (Page Up/Down on a keyboard): jump through long lists
      case 'chup': case 'chdown': for (let i = 0; i < 8; i++) if (!Nav.move(k === 'chup' ? 'up' : 'down')) break; break;
      case 'red': if (Nav.cur && Nav.cur._item) toggleFavFor(Nav.cur._item); break;
      case 'menu': if (Nav.cur && Nav.cur._item && !(Nav.root() && Nav.root().classList.contains('card-menu'))) openCardMenu(Nav.cur._item); break;
      case 'yellow': if (Nav.cur && Nav.cur._item) hideItem(Nav.cur._item); break;
    }
  });
  document.addEventListener('keyup', e => {
    if (keyName(e) !== 'enter') return;
    if (enterTimer) { clearTimeout(enterTimer); enterTimer = null; Nav.activate(); }
    enterHeld = false;
  });

  // LG Magic Remote pointer: hover focuses, click activates, wheel scrolls
  document.addEventListener('mouseover', e => {
    const t = e.target.closest ? e.target.closest('[data-f]') : null;
    const r = Nav.root();
    if (t && r && r.contains(t) && t !== Nav.cur) Nav.focus(t, { scroll: false });
  });
  document.addEventListener('click', e => {
    const t = e.target.closest ? e.target.closest('[data-f]') : null;
    const r = Nav.root();
    if (t && r && r.contains(t)) { Nav.focus(t, { scroll: false }); Nav.activate(); }
    else if (r && r._click) r._click(e);
  });
  // dragging a list's scroll bar: arrows then continue from what's on screen
  document.addEventListener('mousedown', e => {
    const ws = e.target.closest && e.target.closest('[data-wheel]');
    if (ws) ws._manual = true;
  });
  let wheelT = 0;
  document.addEventListener('wheel', e => {
    // lists with a real scroll bar scroll natively
    const ws = e.target.closest && e.target.closest('[data-wheel]');
    if (ws) { ws._manual = true; return; }
    // sideways swipe / shift+wheel over a row scrolls that row
    const tr = e.target.closest && e.target.closest('.track');
    if (tr && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) {
      if (e.shiftKey && !e.deltaX) tr.scrollLeft += e.deltaY;
      return;
    }
    const now = Date.now();
    if (now - wheelT < 180) return;
    wheelT = now;
    const r = Nav.root();
    if (r && r._key && r._key(e.deltaY > 0 ? 'down' : 'up', e)) return;
    Nav.move(e.deltaY > 0 ? 'down' : 'up');
  }, { passive: true });
}

// Clickable Back button, top-left, on every screen except Home
function setupBackButton() {
  const back = h('div', { class: 'back-btn', html: ICON.back + '<span>Back</span>' });
  back.addEventListener('click', e => { e.stopPropagation(); goBack(); });
  document.getElementById('app').appendChild(back);
  Nav.onChange = () => {
    const top = Nav.root();
    back.classList.toggle('show', Nav.layers.length > 1);
    document.body.classList.toggle('in-player', !!(top && top.classList.contains('player')));
  };
}

// Troubleshooting from the F12 console: IPTVdebug.find('rob a bank')
window.IPTVdebug = {
  find(q) {
    q = String(q || '').toLowerCase();
    const rows = (App.raw.movies || []).concat(App.raw.series || []).filter(it => String(it.name).toLowerCase().indexOf(q) >= 0)
      .map(it => ({ name: it.name, year: it.year || '', category: it.catName, key: titleKey(it.name), hidden: !!it._hide, mergedInto: it._dupOf ? it._dupOf.name : '' }));
    console.table(rows);
    return rows.length + ' match(es)';
  }
};

// safety net: if something breaks while PBTV is starting, show a way out instead of a black screen
window.addEventListener('error', e => {
  if (document.querySelector('.screen') || document.getElementById('pbtv-crash')) return;
  const d = document.createElement('div');
  d.id = 'pbtv-crash';
  d.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;background:#07070b;color:#fff;font:28px sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;z-index:99999';
  d.innerHTML = 'Something went wrong while starting PBTV.<br><br>Press OK to try again.';
  document.body.appendChild(d);
  document.addEventListener('keydown', ev => { if (ev.keyCode === 13) location.reload(); });
});

function boot() {
  // TV app (Fire TV / Android TV): lighter visual effects so scrolling stays smooth on a small TV chip
  if (window.PBTVNative || /PBTV-Android/.test(navigator.userAgent)) document.body.classList.add('tv-lite');
  scaleApp();
  setupBackButton();
  window.addEventListener('resize', scaleApp);
  // re-check shortly after start, in case the screen size settled late (Fire TV / Android TV)
  setTimeout(scaleApp, 300); setTimeout(scaleApp, 1200);
  bindInput();
  const src = Store.get('source', null);
  if (!src) { openSetup(true); return; }
  // show something straight away instead of a black screen while the library loads
  Loading.show('Loading your library\u2026');
  const t0 = Date.now();
  IDB.get('lib').then(cached => new Promise(res => setTimeout(() => res(cached), 30))).then(cached => {
    if (cached && cached.raw && cached.sig === sigOf(src) && Date.now() - cached.t < CACHE_MS) {
      const t1 = Date.now();
      console.log('[PBTV] library read from storage in ' + (t1 - t0) + ' ms');
      App.src = src;
      App.source = makeSource(src);
      App.raw = cached.raw;
      const first = (cached.raw.movies || [])[0] || (cached.raw.live || [])[0];
      const hadMemo = !first || !!first._c;
      App.lib = buildWithDefaults(cached.raw);
      const t2 = Date.now();
      console.log('[PBTV] library sorted in ' + (t2 - t1) + ' ms');
      Loading.hide();
      showMain('home');
      console.log('[PBTV] home shown in ' + (Date.now() - t2) + ' ms (total ' + (Date.now() - t0) + ' ms)');
      // first start after this update: save the worked-out title details once, so later starts are quicker
      if (!hadMemo) setTimeout(() => IDB.set('lib', { sig: cached.sig, t: cached.t, raw: cached.raw }), 20000);
      return;
    }
    Loading.hide();
    App.src = src;
    App.connect(src).catch(e => openSetup(true, friendly(e)));
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
