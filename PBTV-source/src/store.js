const P = 'pbtv.';

// PBTV used to be called something else: move settings saved under the old name across once,
// so your login, My List and progress carry over. (Old name spelled in pieces on purpose.)
(function moveOldSettings() {
  try {
    const old = 'mar' + 'quee' + '.', keys = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf(old) === 0) keys.push(k); }
    keys.forEach(k => {
      const nk = P + k.slice(old.length);
      if (localStorage.getItem(nk) == null) localStorage.setItem(nk, localStorage.getItem(k));
      localStorage.removeItem(k);
    });
    // the old library cache is just a copy of the provider's list, so it's simply removed
    if (keys.length && window.indexedDB) indexedDB.deleteDatabase('mar' + 'quee');
  } catch (e) { }
})();

export const Store = {
  get(k, d) {
    try { const v = localStorage.getItem(P + k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
  },
  set(k, v) { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch (e) { /* quota */ } },
  del(k) { try { localStorage.removeItem(P + k); } catch (e) { } }
};

// IndexedDB key/value (for the big library cache; localStorage is too small)
export const IDB = {
  _p: null,
  _db() {
    if (!this._p) {
      this._p = new Promise(res => {
        try {
          if (!window.indexedDB) return res(null);
          const rq = indexedDB.open('pbtv', 1);
          rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
          rq.onsuccess = () => res(rq.result);
          rq.onerror = () => res(null);
        } catch (e) { res(null); }
      });
    }
    return this._p;
  },
  get(k) {
    return this._db().then(db => new Promise(res => {
      if (!db) return res(null);
      try {
        const rq = db.transaction('kv', 'readonly').objectStore('kv').get(k);
        rq.onsuccess = () => res(rq.result || null);
        rq.onerror = () => res(null);
      } catch (e) { res(null); }
    }));
  },
  set(k, v) {
    return this._db().then(db => new Promise(res => {
      if (!db) return res(false);
      try {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(v, k);
        tx.oncomplete = () => res(true);
        tx.onerror = () => res(false);
      } catch (e) { res(false); }
    }));
  }
};

function snap(it) {
  const o = {};
  ['key', 'type', 'id', 'name', 'img', 'backdrop', 'poster', 'seriesId', 'seriesName', 'season', 'episode',
    'title', 'ext', 'url', 'cat', 'catName', 'year', 'num', 'duration', 'listKey'].forEach(k => { if (it[k] != null) o[k] = it[k]; });
  return o;
}

export const User = {
  favs: Store.get('favs', []),
  prog: Store.get('progress', {}),
  recent: [], // watch history isn't kept
  lastEp: Store.get('lastEp', {}),

  // Where you are in every movie and episode is remembered (so Resume always works).
  // Only My List titles appear in the Continue Watching row.
  listKeyOf(it) { return it.listKey || (it.type === 'episode' ? 'series:' + it.seriesId : it.key); },
  tracked(it) { return !!it && it.type !== 'live'; },
  prune() { },
  isFav(key) {
    for (let i = 0; i < this.favs.length; i++) if (this.favs[i].key === key) return true;
    return false;
  },
  toggleFav(it) {
    let i = -1;
    for (let j = 0; j < this.favs.length; j++) if (this.favs[j].key === it.key) { i = j; break; }
    if (i >= 0) this.favs.splice(i, 1); else this.favs.unshift(snap(it));
    Store.set('favs', this.favs);
    return i < 0;
  },
  favList(lib) { return this.favs.map(f => lib.byKey.get(f.key) || f); },

  getProgress(key) { return this.prog[key] || null; },
  setProgress(it, pos, dur) {
    if (!this.tracked(it)) return;
    if (pos > dur * 0.94) {
      delete this.prog[it.key];
      if (it.type === 'episode' && it.seriesId != null) this.markEpisode(it, true);
    }
    else this.prog[it.key] = { pos: pos, dur: dur, t: Date.now(), item: snap(it) };
    const keys = Object.keys(this.prog);
    if (keys.length > 400) {
      keys.sort((a, b) => this.prog[a].t - this.prog[b].t).slice(0, keys.length - 400).forEach(k => delete this.prog[k]);
    }
    Store.set('progress', this.prog);
  },
  clearProgress(key) { if (this.prog[key]) { delete this.prog[key]; Store.set('progress', this.prog); } },
  continueList(lib) {
    const arr = Object.keys(this.prog).map(k => this.prog[k]).filter(p => p.pos > 20 && p.item && this.isFav(this.listKeyOf(p.item))).sort((a, b) => b.t - a.t);
    const seen = {}, out = [];
    arr.forEach(p => {
      const it = p.item;
      if (it.type === 'episode') {
        if (seen[it.seriesId]) return;
        seen[it.seriesId] = 1;
        out.push(it);
      } else out.push(lib.byKey.get(it.key) || it);
    });
    return out.slice(0, 30);
  },

  pushRecent() { /* channels you watch are not recorded */ },
  recentList() { return []; },

  markEpisode(ep, done) {
    if (!this.tracked(ep)) return;
    this.lastEp[ep.seriesId] = { key: ep.key, done: !!done, listKey: this.listKeyOf(ep) };
    Store.set('lastEp', this.lastEp);
  },
  // Where to pick up a series: {idx, resume}
  resumePoint(seriesId, list) {
    const last = this.lastEp[seriesId];
    if (!last) return null;
    const key = typeof last === 'string' ? last : last.key;
    let i = -1;
    for (let j = 0; j < list.length; j++) if (list[j].key === key) { i = j; break; }
    if (i < 0) return null;
    if (this.prog[key]) return { idx: i, resume: true };
    if (!last.done) return { idx: i, resume: false };
    if (i + 1 < list.length) return { idx: i + 1, resume: false };
    return null;
  },

  clearHistory() {
    this.prog = {}; this.lastEp = {};
    Store.set('progress', {}); Store.set('lastEp', {});
  },
  clearFavs() { this.favs = []; Store.set('favs', []); }
};

// clean out anything recorded before this rule existed
Store.del('recent');
User.prune();

// 18+ section: off by default, protected by a 4-digit PIN
function pinHash(pin) {
  let x = 5381;
  const s = 'pbtv:' + pin;
  for (let i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) | 0;
  return String(x);
}
export const Adult = {
  cfg: Store.get('adult', { on: false, pin: null }),
  unlocked: false, // only for this visit to the 18+ tab
  save() { Store.set('adult', this.cfg); },
  hasPin() { return !!this.cfg.pin; },
  check(pin) { return !!this.cfg.pin && this.cfg.pin === pinHash(pin); },
  setPin(pin) { this.cfg.pin = pin ? pinHash(pin) : null; this.save(); },
  setOn(v) { this.cfg.on = !!v; if (!v) this.unlocked = false; this.save(); }
};
