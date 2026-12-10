import { h, clear, fmtTime, initials, gradFor } from './util.js';
import { Nav } from './nav.js';
import { App } from './state.js';
import { User } from './store.js';
import { ICON, toast, renderEpg, toggleFavFor, epLabel , CAN_FULLSCREEN, toggleFullscreen, fsButton } from './ui.js';
const HELPER = 'http://127.0.0.1:47800';
// called by the Android / Fire TV app when its video player closes
window.pbtvNativeDone = (pos, dur, ended, action) => { try { Player.nativeDone(pos, dur, ended, action); } catch (e) { } };
// never show the login that's inside stream addresses (also when it's wrapped in a helper address)
function maskUrl(u) {
  let s = String(u);
  if (s.indexOf(HELPER) === 0) { try { s = 'helper \u2192 ' + decodeURIComponent((s.match(/[?&]u=([^&]*)/) || [, ''])[1]); } catch (e) { s = 'helper'; } }
  return s.replace(/\/(live|movie|series)\/[^/]+\/[^/]+\//, '/$1/***/***/').replace(/(username|password)=[^&]*/gi, '$1=***');
}

const IS_WEBOS = /Web0S|webOS/i.test(navigator.userAgent);
function mpegtsOk() { return !IS_WEBOS && !!(window.mpegts && window.mpegts.isSupported && window.mpegts.isSupported()); }
function hlsOk() { return !!(window.Hls && window.Hls.isSupported && window.Hls.isSupported()); }
function playSafe(v) { try { const p = v.play(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }

export const Player = {
  el: null,

  build() {
    const v = this.video = h('video', { preload: 'auto', playsinline: '' });
    this.title = h('div', { class: 'osd-title' });
    this.sub = h('div', { class: 'osd-sub' });
    this.fill = h('i', { class: 'fill' });
    this.buf = h('i', { class: 'buf' });
    this.tCur = h('span'); this.tDur = h('span');
    // progress bar: click anywhere on it to jump there (hover shows the time you'd jump to)
    this.tip = h('div', { class: 'p-tip' });
    const bar = h('div', { class: 'p-bar' }, this.buf, this.fill);
    const seekArea = h('div', { class: 'p-seek' }, bar, this.tip);
    const frac = e => { const r = bar.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
    seekArea.addEventListener('mousemove', e => {
      const d = this.dur();
      if (!isFinite(d) || d <= 0) { this.tip.style.display = 'none'; return; }
      const f = frac(e);
      this.tip.textContent = fmtTime(f * d);
      this.tip.style.left = (f * 100) + '%';
      this.tip.style.display = 'block';
    });
    seekArea.addEventListener('mouseleave', () => { this.tip.style.display = 'none'; });
    seekArea.addEventListener('click', e => { e.stopPropagation(); const d = this.dur(); if (isFinite(d) && d > 0) this.jumpTo(frac(e) * d); });
    this.vodEl = h('div', { class: 'p-vod' }, seekArea, h('div', { class: 'p-times' }, this.tCur, this.tDur));
    this.liveEl = h('div', { class: 'p-live' });
    this.hints = h('div', { class: 'p-hints' });
    this.favBtn = h('div', { class: 'p-fav' });
    this.favBtn.addEventListener('click', e => { e.stopPropagation(); if (this.item) { toggleFavFor(this.item); this.paintFav(); } this.showOSD(); });
    const osdTop = h('div', { class: 'osd-top' }, this.title, this.sub, this.favBtn);
    if (CAN_FULLSCREEN) {
      // full-screen button, plus double-click on the picture or the F key
      const fb = fsButton('p-fs');
      fb.addEventListener('click', e => { e.stopPropagation(); toggleFullscreen(); this.showOSD(); });
      this.fsBtn = fb;
      document.addEventListener('keydown', e => { if ((e.key === 'f' || e.key === 'F') && this.item && !e.ctrlKey && !e.metaKey) toggleFullscreen(); });
    }
    this.osd = h('div', { class: 'osd' },
      osdTop,
      h('div', { class: 'osd-bottom' }, this.vodEl, this.liveEl, this.hints, this.fsBtn || ''));
    this.center = h('div', { class: 'p-center', html: ICON.pause });
    this.err = h('div', { class: 'p-error' });
    this.zap = h('div', { class: 'p-zap' });
    this.el = h('div', { class: 'screen player' }, v, h('div', { class: 'spinner' }), this.center, this.osd, this.zap, this.err);
    if (CAN_FULLSCREEN) this.el.addEventListener('dblclick', e => { if (!e.target.closest('.p-seek, .p-fav, .p-fs, .back-btn')) toggleFullscreen(); });
    this.el._key = (k, e) => this.key(k, e);
    this.el._onClose = () => this.teardown();
    this.el._click = () => { if (this.isLive) this.showOSD(); else this.toggle(); };
    this.el.addEventListener('mousemove', () => this.showOSD());

    v.addEventListener('waiting', () => this.setBuf(true));
    v.addEventListener('playing', () => { clearTimeout(this.dogT); this.setBuf(false); this.el.classList.remove('paused'); this.showOSD(); });
    v.addEventListener('canplay', () => this.setBuf(false));
    v.addEventListener('pause', () => {
      if (this.item && !this.isLive && !v.ended && !this.suspended) {
        this.el.classList.add('paused'); this.showOSD(true);
        clearTimeout(this.pauseT);
        this.pauseT = setTimeout(() => { if (v.paused && this.item) this.release(); }, 3 * 60 * 1000);
      }
    });
    v.addEventListener('play', () => clearTimeout(this.pauseT));
    v.addEventListener('timeupdate', () => this.tick());
    v.addEventListener('loadedmetadata', () => this.onMeta());
    v.addEventListener('ended', () => this.onEnded());
    v.addEventListener('error', () => this.onError());
  },

  // ---- PBTV Helper (laptop only): plays MKV/HEVC/Dolby movies the browser can't ----
  helperOk() {
    if (IS_WEBOS) return Promise.resolve(false);
    if (this._hPing && Date.now() - this._hPing.t < 30000) return this._hPing.p;
    // a "yes" is remembered for 30 seconds; a "no" is checked again next time (the helper may have just started)
    const p = fetch(HELPER + '/ping', { cache: 'no-store' }).then(r => r.ok).catch(() => false)
      .then(ok => { if (!ok) this._hPing = null; return ok; });
    this._hPing = { t: Date.now(), p };
    return p;
  },
  needsHelper(it) {
    // live: the provider blocks the browser's own stream players, so the helper fetches the channel instead
    if (this.isLive) return true;
    return /^(mkv|avi|wmv|flv|mov|mpg|mpeg|divx|xvid)$/i.test(it.ext || '');
  },
  useHelper(pos) {
    const it = this.item;
    let url = App.source.urlFor(it);
    // the raw .ts feed is the simplest thing for the helper to read (one connection, no playlist)
    if (this.isLive && App.src && App.src.kind === 'xtream') url = url.replace(/\.m3u8(\?|$)/i, '.ts$1');
    this.helper = this.helper || { off: 0, dur: 0, v: '', a: '' };
    this.killHls();
    this.setBuf(true);
    const go = () => {
      if (this.item !== it) return;
      const hv = this.helper, t = Math.max(0, Math.floor(pos || 0));
      if (hv.dur && t > hv.dur - 5) pos = 0;
      hv.off = Math.max(0, Math.floor(pos || 0));
      const hevc = this.video.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"') ? 1 : 0;
      this.curUrl = HELPER + '/stream?u=' + encodeURIComponent(url) + '&t=' + hv.off + '&v=' + hv.v + '&a=' + hv.a + '&hevc=' + hevc + (this.isLive ? '&live=1' : '');
      this.pendingSeek = null;
      this.video.src = this.curUrl;
      this.armWatchdog(this.isLive ? 25000 : 45000);
      playSafe(this.video);
    };
    if (this.helper.probed || this.isLive) return go();
    this.note('Converting with PBTV Helper');
    fetch(HELPER + '/probe?u=' + encodeURIComponent(url), { cache: 'no-store' }).then(r => r.json()).then(j => {
      if (!this.helper) return;
      this.helper.probed = true;
      if (j.ok) { this.helper.dur = j.duration || 0; this.helper.v = j.video || ''; this.helper.a = j.audio || ''; this.note('Helper: ' + (j.video || '?') + ' / ' + (j.audio || '?')); }
      else this.note('Helper probe failed');
      go();
    }).catch(() => { if (this.helper) { this.helper.probed = true; go(); } });
  },
  // time and length of the whole movie (the helper stream starts at an offset)
  pos() { const v = this.video; return (this.helper ? this.helper.off : 0) + (v.currentTime || 0); },
  dur() { const v = this.video; return this.helper ? (this.helper.dur || (isFinite(v.duration) ? this.helper.off + v.duration : NaN)) : v.duration; },
  // restart at a position, whatever the playback method
  restartAt(pos) {
    if (window.PBTVNative) { this.pendingSeek = pos || 0; return this.useNative(this.item); }
    if (this.helper) return this.useHelper(pos);
    if (pos) this.pendingSeek = pos;
    this.startUrl(App.source.urlFor(this.item));
  },

  // list: items to step through (channels of a category / all episodes); idx: which to start
  open(list, idx, opts) {
    if (!this.el) this.build();
    this.list = list; this.idx = idx;
    if (Nav.root() !== this.el) Nav.pushLayer(this.el);
    this.load(opts || {});
  },

  load(opts) {
    this.errLog = [];
    this.altQueue = null;
    clearInterval(this.retryT); clearTimeout(this.pauseT);
    this.suspended = false; this.resumeAt = 0;
    this.saveProgress();
    const it = this.item = this.list[this.idx];
    this.isLive = it.type === 'live';
    this.el.classList.toggle('is-live', this.isLive);
    this.el.classList.remove('has-error', 'paused');
    this.triedAlt = false; this.triedHls = false; this.triedMp = false; this.triedHelper = false; this.pendingSeek = null; this.lastSave = Date.now();
    this.fill.style.width = '0%'; this.buf.style.width = '0%'; this.tCur.textContent = ''; this.tDur.textContent = '';
    if (opts.resume) { const p = User.getProgress(it.key); if (p && p.pos > 5) this.pendingSeek = p.pos; }
    if (typeof opts.from === 'number' && opts.from > 0) this.pendingSeek = opts.from;
    this.paintInfo();
    if (this.isLive) this.loadEpg();
    if (it.type === 'episode' && it.seriesId != null) { User.markEpisode(it); App.dirty = true; }
    this.helper = null; clearTimeout(this.seekT); this.seekTo = null;
    this.native = false;
    // Android / Fire TV app: the device's own video player does the playing (handles MKV, HEVC, Dolby)
    if (window.PBTVNative) { this.useNative(it); return; }
    if (this.needsHelper(it)) {
      const from = this.pendingSeek;
      this.setBuf(true);
      this.helperOk().then(ok => {
        if (this.item !== it) return;
        if (ok) this.useHelper(from || 0); else this.startUrl(App.source.urlFor(it));
      });
    } else this.startUrl(App.source.urlFor(it));
    this.showOSD();
  },

  // ---- Android / Fire TV: hand the video to the device's own player ----
  useNative(it) {
    this.native = true;
    let url = App.source.urlFor(it);
    // live channels: the raw .ts feed works best with the device player
    if (this.isLive && App.src && App.src.kind === 'xtream') url = url.replace(/\.m3u8(\?|$)/i, '.ts$1');
    const title = it.type === 'episode' ? ((it.seriesName || '') + '  \u00b7  ' + epLabel(it)) : (it.name || '');
    const startMs = Math.max(0, Math.floor((this.pendingSeek || 0) * 1000));
    this.pendingSeek = null;
    this.setBuf(false);
    try { window.PBTVNative.play(url, title, startMs, !!this.isLive); } catch (e) { this.note('Device player: ' + e); this.fail(); }
  },
  // the device player finished: save where you got to, then go on (next episode / next channel) or back
  nativeDone(posMs, durMs, ended, action) {
    const it = this.item;
    if (!it || !this.native) return;
    const pos = posMs / 1000, dur = durMs / 1000;
    if (action && action.indexOf('error:') === 0) {
      this.note('Device player: ' + action.slice(6));
      this.showMainError();
      return;
    }
    if (this.isLive && (action === 'next' || action === 'prev')) {
      const n = this.list.length;
      if (n > 1) { this.idx = (this.idx + (action === 'next' ? 1 : -1) + n) % n; this.item = null; this.load({}); return; }
    }
    if (!this.isLive) {
      if (ended) { this.onEnded(); return; }
      if (dur >= 60 && pos >= 10) { User.setProgress(it, pos, dur); App.dirty = true; }
    }
    this.native = false;
    this.close();
  },

  paintFav() {
    const it = this.item, b = this.favBtn;
    if (!b || !it) return;
    b.style.display = it.type === 'episode' ? 'none' : '';
    const on = User.isFav(it.key);
    b.classList.toggle('on', on);
    b.innerHTML = (on ? ICON.check : ICON.plus) + (on ? 'In My List' : 'My List');
  },
  paintInfo() {
    const it = this.item;
    this.paintFav();
    clear(this.liveEl);
    if (it.type === 'episode') {
      this.title.textContent = it.seriesName || '';
      this.sub.textContent = epLabel(it) + '  ·  ' + (it.title || it.name || '');
    } else if (this.isLive) {
      this.title.textContent = it.name;
      this.sub.textContent = [it.num ? 'CH ' + it.num : '', it.catName].filter(Boolean).join('  ·  ');
      this.liveEl.appendChild(h('span', { class: 'live-badge' }, 'LIVE'));
    } else {
      this.title.textContent = it.name;
      this.sub.textContent = [it.year, it.catName].filter(Boolean).join('  ·  ');
    }
    this.hints.textContent = this.isLive
      ? '▲ ▼  Change channel      OK  Info      Red button  My List      Back  Exit'
      : '◀ ▶  Skip 10s (hold to go faster)      OK  Play / Pause      Back  Exit';
  },

  loadEpg() {
    const it = this.item;
    if (!App.source.getEpg) return;
    App.source.getEpg(it).then(list => {
      if (this.item !== it || !list.length) return;
      const wrap = h('div', { class: 'p-epg' });
      renderEpg(wrap, list);
      clear(this.liveEl);
      this.liveEl.appendChild(h('span', { class: 'live-badge' }, 'LIVE'));
      this.liveEl.appendChild(wrap);
    }).catch(() => { });
  },

  startUrl(url) {
    this.killHls();
    this.curUrl = url;
    this.setBuf(true);
    this.armWatchdog();
    const v = this.video;
    const isM3u8 = /\.m3u8(\?|$)/i.test(url);
    const native = IS_WEBOS || !!v.canPlayType('application/vnd.apple.mpegurl');
    if (isM3u8 && !native && hlsOk()) return this.useHls(url);
    // Raw MPEG-TS (most IPTV live channels): the TV plays it natively, desktop needs mpegts.js
    if (/\.ts(\?|$)/i.test(url) && mpegtsOk()) return this.useMpegts(url);
    v.src = url;
    playSafe(v);
  },

  useHls(url) {
    this.triedHls = true;
    const v = this.video, Hls = window.Hls;
    v.removeAttribute('src');
    try { v.load(); } catch (e) { }
    const hls = this.hls = new Hls({ backBufferLength: 30, maxBufferLength: 30, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 2, fragLoadingMaxRetry: 3 });
    let retries = 0;
    hls.on(Hls.Events.MANIFEST_PARSED, () => playSafe(v));
    hls.on(Hls.Events.ERROR, (ev, d) => {
      if (!d.fatal || this.hls !== hls) return;
      this.note('HLS: ' + (d.details || d.type) + (d.response && d.response.code ? ' (HTTP ' + d.response.code + ')' : ''));
      if (/manifest/i.test(d.details || '')) { this.killHls(); this.fallback(); return; }
      if (d.type === Hls.ErrorTypes.NETWORK_ERROR && retries++ < 2) { hls.startLoad(); return; }
      if (d.type === Hls.ErrorTypes.MEDIA_ERROR && retries++ < 3) { hls.recoverMediaError(); return; }
      this.killHls();
      this.fallback();
    });
    hls.loadSource(url);
    hls.attachMedia(v);
  },

  // Some dead streams never error out, they just spin. Give up after 20s and try the next option.
  armWatchdog(ms) {
    clearTimeout(this.dogT);
    const url = this.curUrl;
    this.dogT = setTimeout(() => {
      if (this.curUrl !== url || !this.item) return;
      const v = this.video;
      if (v.readyState < 3 && (v.currentTime || 0) < 0.5) { this.note('No picture after ' + Math.round((ms || 20000) / 1000) + ' seconds (stream silent or blocked)'); this.killHls(); this.fallback(); }
    }, ms || 20000);
  },

  useMpegts(url) {
    this.triedMp = true;
    const v = this.video, M = window.mpegts;
    try { M.LoggingControl.applyConfig({ enableAll: false, enableError: true }); } catch (e) { }
    v.removeAttribute('src');
    try { v.load(); } catch (e) { }
    const mp = this.mp = M.createPlayer({ type: 'mpegts', isLive: this.isLive, url: url }, { enableWorker: true, lazyLoad: false, liveBufferLatencyChasing: this.isLive });
    mp.on(M.Events.ERROR, (type, detail, info) => {
      if (this.mp !== mp) return;
      this.note('MPEG-TS: ' + [type, detail, info && (info.code || info.msg)].filter(Boolean).join(' / '));
      this.killHls();
      this.fallback();
    });
    mp.attachMediaElement(v);
    mp.load();
    playSafe(v);
  },

  killHls() {
    if (this.hls) { try { this.hls.destroy(); } catch (e) { } this.hls = null; }
    if (this.mp) { const mp = this.mp; this.mp = null; try { mp.pause(); mp.unload(); mp.detachMediaElement(); mp.destroy(); } catch (e) { } }
  },

  onError() {
    if (this.hls || this.mp || !this.curUrl || !this.video.error) return;
    if (this.helper) { this.note('Helper stream failed: ' + this.video.error.code); return this.fail(); }
    const codes = { 1: 'aborted', 2: 'network error', 3: 'decode error (unsupported video/audio format?)', 4: 'format not supported or blocked by the server' };
    this.note('Player: ' + (codes[this.video.error.code] || 'error ' + this.video.error.code) + (this.video.error.message ? ' \u2013 ' + this.video.error.message : ''));
    if (!this.triedHls && /\.m3u8(\?|$)/i.test(this.curUrl) && hlsOk()) return this.useHls(this.curUrl);
    // extension-less live URLs are usually MPEG-TS
    if (!this.triedMp && this.isLive && !/\.m3u8(\?|$)/i.test(this.curUrl) && mpegtsOk()) return this.useMpegts(this.curUrl);
    this.fallback();
  },
  fallback() {
    if (this.helper) return this.fail();
    // work through the other formats the server might offer, one at a time
    if (!this.altQueue) {
      this.altQueue = App.source.altUrlsFor ? App.source.altUrlsFor(this.item)
        : [App.source.altUrlFor && App.source.altUrlFor(this.item, this.curUrl)].filter(Boolean);
    }
    while (this.altQueue.length) {
      const alt = this.altQueue.shift();
      if (alt && alt !== this.curUrl) {
        this.triedHls = false; this.triedMp = false;
        this.note('Trying the server\u2019s ' + (alt.match(/\.([a-z0-9]+)(\?|$)/i) || [, '?'])[1] + ' version');
        return this.startUrl(alt);
      }
    }
    this.fail();
  },
  fail() {
    clearTimeout(this.dogT);
    this.setBuf(false);
    this.el.classList.add('has-error');
    const formatErr = (this.errLog || []).some(m => /format|decode|NO_SUPPORTED|could not parse/i.test(m));
    // the browser can't read this file type: hand it to the PBTV Helper if it's running
    if (formatErr && !this.isLive && !this.helper && !this.triedHelper) {
      this.triedHelper = true;
      const it = this.item;
      this.el.classList.remove('has-error'); this.setBuf(true);
      this.helperOk().then(ok => {
        if (this.item !== it) return;
        if (ok) { this.useHelper(this.resumeAt || 0); return; }
        this.triedHelper = 'none';
        this.fail();
      });
      return;
    }
    this.showMainError();
    this.inspect();
    // was it refused because the provider still counts another screen as watching?
    const it = this.item;
    if (App.source.status) App.source.status().then(st => {
      if (this.item !== it || !st.max || st.active < st.max) return;
      this.startBusyRetry(st);
    }).catch(() => { });
  },
  showMainError() {
    // the browser couldn't play it and the helper didn't answer: say so plainly
    if (this.triedHelper === 'none') return this.showError('The PBTV Helper isn\u2019t running',
      'This video needs the PBTV Helper on this computer. Run \u201cInstall PBTV Helper\u201d (Windows or Mac folder), then press OK to try again.');
    this.showError('This stream won\u2019t play right now', 'It may be offline. Press OK to try again.');
  },
  // Peek at the start of the file to see what it really is (MKV, MP4, an error page...)
  inspect() {
    const it = this.item, url = App.source.urlFor(it);
    if (!url || it.type === 'live') return;
    let status = 0, ctype = '';
    fetch(url, { headers: { Range: 'bytes=0-4095' } }).then(r => {
      status = r.status; ctype = r.headers.get('content-type') || '';
      return r.arrayBuffer();
    }).then(buf => {
      if (this.item !== it) return;
      const b = new Uint8Array(buf.slice(0, 64));
      const txt = String.fromCharCode.apply(null, Array.prototype.slice.call(b, 0, 64));
      let kind = 'unknown';
      if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) kind = 'MKV';
      else if (txt.substr(4, 4) === 'ftyp') kind = 'MP4';
      else if (b[0] === 0x47) kind = 'MPEG-TS';
      else if (txt.substr(0, 4) === 'RIFF') kind = 'AVI';
      else if (/^\s*</.test(txt)) kind = 'web page (the server sent an error/redirect page, not video)';
      else if (/^#EXTM3U/.test(txt)) kind = 'HLS playlist';
      this.note('File check: ' + kind + ' \u00b7 HTTP ' + status + (ctype ? ' \u00b7 ' + ctype : '') + ' \u00b7 .' + (it.ext || '?'));
      if (this.el.classList.contains('has-error')) this.showMainError();
    }).catch(e => {
      this.note('File check: server doesn\u2019t allow it (likely .' + (it.ext || '?') + ')');
      if (this.el.classList.contains('has-error')) this.showMainError();
    });
  },
  // remembers what went wrong, shown in small print on the error screen
  note(msg) {
    this.errLog = (this.errLog || []).concat([String(msg) + '  [' + (this.helper ? 'helper' : /\.m3u8/i.test(this.curUrl || '') ? 'm3u8' : /\.ts(\?|$)/i.test(this.curUrl || '') ? 'ts' : 'other') + ']']).slice(-4);
    try { console.warn('[PBTV player]', msg, this.curUrl ? maskUrl(this.curUrl) : ''); } catch (e) { }
  },
  showError(title, desc, hint) {
    clear(this.err);
    this.err.appendChild(h('div', { class: 'pe-t' }, title));
    this.err.appendChild(h('div', { class: 'pe-d' }, desc));
    this.err.appendChild(h('div', { class: 'pe-h' }, hint || (this.isLive && this.list.length > 1 ? 'OK  Try again      ▲ / ▼  Another channel      Back  Leave' : 'OK  Try again      Back  Leave')));
    if (this.errLog && this.errLog.length) this.err.appendChild(h('div', { class: 'pe-x' }, 'Details: ' + this.errLog.join('  \u2192  ') + '  \u00b7  ' + (/Edg\//.test(navigator.userAgent) ? 'Edge' : /Electron/.test(navigator.userAgent) ? 'Desktop app' : 'Brave/Chrome')));
  },
  // Providers often keep a stopped session "in use" for a minute or two. Keep retrying quietly.
  startBusyRetry(st) {
    clearInterval(this.retryT);
    let left = 15, tries = 0;
    const tick = () => {
      if (!this.item || !this.el.classList.contains('has-error')) { clearInterval(this.retryT); return; }
      this.showError('Your account still shows as in use (' + st.active + ' of ' + st.max + ')',
        'Your provider hasn’t noticed that the other screen stopped yet. This usually clears within a couple of minutes. Trying again in ' + left + 's…',
        'OK  Try now      Back  Leave');
      if (left-- <= 0) {
        if (++tries > 8) { clearInterval(this.retryT); this.showError('Still in use on another screen', 'Make sure the other device has stopped playing, or restart it, then press OK.'); return; }
        left = 15;
        this.retry();
      }
    };
    tick();
    this.retryT = setInterval(tick, 1000);
  },
  retry() {
    const pos = !this.isLive && this.video && this.pos() > 5 ? this.pos() : this.resumeAt;
    this.el.classList.remove('has-error');
    this.altQueue = null;
    this.triedAlt = false; this.triedHls = false; this.triedMp = false;
    this.restartAt(pos);
  },

  // ---- free the provider connection whenever nobody is watching ----
  release() {
    if (!this.item || this.suspended || this.native) return; // the device player is in charge
    const v = this.video;
    this.resumeAt = !this.isLive && this.pos() > 5 ? this.pos() : 0;
    this.saveProgress();
    clearTimeout(this.dogT);
    this.killHls();
    this.curUrl = null;
    try { v.pause(); } catch (e) { }
    v.removeAttribute('src');
    try { v.load(); } catch (e) { }
    this.suspended = true;
    this.el.classList.add('paused');
    this.showOSD(true);
  },
  resume() {
    if (!this.suspended || !this.item) return false;
    this.suspended = false;
    this.el.classList.remove('paused');
    this.restartAt(this.resumeAt);
    return true;
  },

  setBuf(on) { this.el.classList.toggle('buffering', !!on); },

  tick() {
    if (this.isLive || !this.item) return;
    const v = this.video, d = this.dur(), c = this.seekTo != null ? this.seekTo : this.pos();
    const off = this.helper ? this.helper.off : 0;
    if (isFinite(d) && d > 0) {
      this.fill.style.width = Math.min(100, c / d * 100) + '%';
      try { if (v.buffered.length) this.buf.style.width = Math.min(100, (off + v.buffered.end(v.buffered.length - 1)) / d * 100) + '%'; } catch (e) { }
      this.tCur.textContent = fmtTime(c);
      this.tDur.textContent = '-' + fmtTime(d - c);
    }
    if (Date.now() - this.lastSave > 10000) this.saveProgress();
  },

  onMeta() {
    const v = this.video;
    if (this.pendingSeek != null && !this.helper && isFinite(v.duration)) {
      try { v.currentTime = Math.min(this.pendingSeek, v.duration - 5); } catch (e) { }
      this.pendingSeek = null;
    }
  },

  saveProgress() {
    const it = this.item, v = this.video;
    if (!it || this.isLive || !v || this.native) return;
    this.lastSave = Date.now();
    const d = this.dur(), c = this.pos();
    if (!isFinite(d) || d < 60 || c < 10) return;
    User.setProgress(it, c, d);
    App.dirty = true;
  },

  onEnded() {
    if (this.isLive) return;
    const it = this.item;
    User.clearProgress(it.key);
    if (it.type === 'episode' && it.seriesId != null) User.markEpisode(it, true);
    App.dirty = true;
    const nxt = this.list[this.idx + 1];
    if (nxt && nxt.type === 'episode') { this.item = null; this.idx++; this.load({}); toast('Playing the next episode'); return; }
    if (it.type === 'episode' && it.seriesId != null && App.source.getSeries) {
      const series = App.lib.byKey.get('series:' + it.seriesId) || { key: 'series:' + it.seriesId, type: 'series', id: it.seriesId, name: it.seriesName, img: it.poster };
      App.source.getSeries(series).then(d => {
        const all = [];
        d.seasons.forEach(s => s.episodes.forEach(e => all.push(e)));
        let i = -1;
        for (let j = 0; j < all.length; j++) if (all[j].key === it.key) { i = j; break; }
        if (Nav.root() !== this.el) return;
        if (i >= 0 && i + 1 < all.length) { this.list = all; this.idx = i + 1; this.item = null; this.load({}); toast('Playing the next episode'); }
        else this.close();
      }).catch(() => this.close());
      return;
    }
    this.close();
  },

  close() { if (Nav.root() === this.el) Nav.popLayer(); },

  toggle() {
    if (this.resume()) { this.flash(ICON.play); this.showOSD(); return; }
    const v = this.video;
    if (v.paused) { playSafe(v); this.flash(ICON.play); }
    else { v.pause(); this.flash(ICON.pause); }
    this.showOSD();
  },
  flash(icon) {
    this.center.innerHTML = icon;
    this.center.classList.remove('pop'); void this.center.offsetWidth; this.center.classList.add('pop');
  },

  // jump straight to a time in the video (seconds from the start)
  jumpTo(t) {
    const d = this.dur();
    if (!isFinite(d) || !this.item || this.isLive) return;
    t = Math.max(0, Math.min(d - 5, t));
    if (this.suspended) { this.resumeAt = t; this.resume(); this.showOSD(); return; }
    if (this.helper) {
      clearTimeout(this.seekT);
      this.seekTo = t; this.tick();
      this.seekT = setTimeout(() => { this.seekTo = null; if (this.helper) this.useHelper(t); }, 150);
    } else {
      try { this.video.currentTime = t; } catch (e) { }
      this.tick();
    }
    this.showOSD();
  },

  seek(delta) {
    const v = this.video;
    if (this.helper) {
      // the converted stream can't jump, so restart it from the new spot once the skipping stops
      const d = this.dur();
      if (!isFinite(d)) return;
      const base = this.seekTo != null ? this.seekTo : this.pos();
      this.seekTo = Math.max(0, Math.min(d - 5, base + delta));
      clearTimeout(this.seekT);
      this.seekT = setTimeout(() => { const t = this.seekTo; this.seekTo = null; if (t != null && this.helper) this.useHelper(t); }, 700);
      this.tick(); this.showOSD();
      return;
    }
    if (!isFinite(v.duration)) return;
    try { v.currentTime = Math.max(0, Math.min(v.duration - 1, v.currentTime + delta)); } catch (e) { }
    this.tick();
    this.showOSD();
  },

  zapBy(d) {
    if (this.list.length < 2) { this.showOSD(); return; }
    const base = this.zapIdx != null ? this.zapIdx : this.idx;
    this.zapIdx = (base + d + this.list.length) % this.list.length;
    const it = this.list[this.zapIdx];
    clear(this.zap);
    const logo = h('div', { class: 'z-logo', style: { background: gradFor(it.name) } }, h('span', null, initials(it.name)));
    if (it.img) { const im = h('img', { alt: '' }); im.onload = () => logo.classList.add('loaded'); im.onerror = () => im.parentNode && im.parentNode.removeChild(im); im.src = it.img; logo.appendChild(im); }
    this.zap.appendChild(logo);
    this.zap.appendChild(h('div', { class: 'z-txt' }, h('div', { class: 'z-num' }, it.num ? 'CH ' + it.num : (this.zapIdx + 1) + ' / ' + this.list.length), h('div', { class: 'z-name' }, it.name)));
    this.zap.classList.add('show');
    clearTimeout(this.zapT); clearTimeout(this.zapHide);
    this.zapT = setTimeout(() => {
      this.idx = this.zapIdx; this.zapIdx = null;
      this.load({});
      this.zapHide = setTimeout(() => this.zap.classList.remove('show'), 2500);
    }, 550);
  },

  showOSD(stay) {
    this.osd.classList.add('show');
    document.body.classList.add('osd-on');
    clearTimeout(this.osdT);
    if (stay) return;
    this.osdT = setTimeout(() => {
      const v = this.video;
      if (v.paused && !this.isLive && this.item) return;
      this.osd.classList.remove('show');
      document.body.classList.remove('osd-on');
    }, 4500);
  },

  key(k, e) {
    const v = this.video;
    switch (k) {
      case 'stop': this.close(); return true;
      case 'enter': case 'playpause':
        if (this.el.classList.contains('has-error')) { clearInterval(this.retryT); this.retry(); return true; }
        if (this.suspended) { this.resume(); return true; }
        if (this.isLive) this.showOSD(); else this.toggle();
        return true;
      case 'play': playSafe(v); this.showOSD(); return true;
      case 'pause': if (!this.isLive) { v.pause(); } return true;
      case 'left': case 'right':
        if (this.isLive) this.showOSD();
        else this.seek((k === 'left' ? -1 : 1) * (e && e.repeat ? 30 : 10));
        return true;
      case 'rw': case 'ff': if (!this.isLive) this.seek(k === 'rw' ? -30 : 30); return true;
      case 'up': case 'chup': if (this.isLive) this.zapBy(1); else this.showOSD(); return true;
      case 'down': case 'chdown': if (this.isLive) this.zapBy(-1); else this.showOSD(); return true;
      case 'red': case 'hold': if (this.item && this.item.type !== 'episode') { toggleFavFor(this.item); this.paintFav(); } return true;
    }
    return false;
  },

  teardown() {
    clearInterval(this.retryT); clearTimeout(this.pauseT);
    this.suspended = false;
    this.saveProgress();
    clearTimeout(this.zapT); clearTimeout(this.osdT); clearTimeout(this.dogT); this.zapIdx = null;
    this.killHls();
    this.curUrl = null;
    this.item = null; this.helper = null; clearTimeout(this.seekT); this.seekTo = null;
    const v = this.video;
    try { v.pause(); } catch (e) { }
    v.removeAttribute('src');
    try { v.load(); } catch (e) { }
    this.osd.classList.remove('show');
    document.body.classList.remove('osd-on');
    this.zap.classList.remove('show');
  }
};

// App sent to the background, TV screen off, laptop asleep or window closing: let go of the stream
// so the provider doesn't think this device is still watching.
document.addEventListener('visibilitychange', () => {
  if (!Player.item) return;
  if (document.hidden) Player.release();
  else if (Player.suspended && Player.isLive) Player.resume();
});
window.addEventListener('pagehide', () => { if (Player.item) Player.teardown(); });
window.addEventListener('beforeunload', () => { if (Player.item) Player.teardown(); });
