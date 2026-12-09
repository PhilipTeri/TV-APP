import { fetchT, cleanTitle } from './util.js';
import { App } from './state.js';

export function sigOf(src) { return JSON.stringify(src || {}); }

export function makeSource(src) {
  if (src.kind === 'xtream') return new XtreamSource(src);
  if (src.kind === 'demo') return new DemoSource();
  return new M3USource(src);
}

// Swap .m3u8 <-> .ts for live streams when the first format fails
function altLive(url) {
  if (/\.ts(\?|$)/i.test(url)) return url.replace(/\.ts(\?|$)/i, '.m3u8$1');
  if (/\.m3u8(\?|$)/i.test(url) && /\/live\//i.test(url)) return url.replace(/\.m3u8(\?|$)/i, '.ts$1');
  return null;
}

function b64(s) {
  if (!s) return '';
  try { return decodeURIComponent(escape(atob(s))); } catch (e) { try { return atob(s); } catch (e2) { return s; } }
}

function epTitleClean(t, series) {
  let s = String(t || '').trim();
  s = s.replace(/^.*?S\d+\s*[\s.-]?\s*E\d+\s*[-:–.]?\s*/i, '');
  if (series && s.toLowerCase().indexOf(String(series).toLowerCase()) === 0) s = s.slice(series.length).replace(/^\s*[-:–]\s*/, '');
  return s.trim();
}

/* ------------------------------------------------------------------ M3U */

export function parseM3U(text) {
  const out = { live: [], movies: [], series: [], cats: { live: [], movie: [], series: [] } };
  const seen = { live: {}, movie: {} };
  const lines = text.split(/\r?\n/);
  let cur = null, n = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.indexOf('#EXTINF') === 0) {
      // the display name is after the first comma that isn't inside quotes
      let q = false, idx = -1;
      for (let j = 0; j < line.length; j++) {
        const ch = line.charAt(j);
        if (ch === '"') q = !q;
        else if (ch === ',' && !q) { idx = j; break; }
      }
      const attrsPart = idx >= 0 ? line.slice(0, idx) : line;
      const name = idx >= 0 ? line.slice(idx + 1).trim() : '';
      const attrs = {};
      attrsPart.replace(/([\w-]+)="([^"]*)"/g, (m, k, v) => { attrs[k.toLowerCase()] = v; return m; });
      cur = {
        name: name || attrs['tvg-name'] || 'Untitled',
        logo: attrs['tvg-logo'] || '',
        group: attrs['group-title'] || '',
        epgId: attrs['tvg-id'] || '',
        num: attrs['tvg-chno'] || ''
      };
    } else if (line.indexOf('#EXTGRP:') === 0) {
      if (cur && !cur.group) cur.group = line.slice(8).trim();
    } else if (line.charAt(0) === '#') {
      continue;
    } else {
      if (!cur) cur = { name: line.split('/').pop(), logo: '', group: '', epgId: '' };
      const url = line;
      const isVod = /\/(movie|series)\//i.test(url) || /\.(mp4|mkv|avi|mov|m4v|webm)(\?|$)/i.test(url);
      const type = isVod ? 'movie' : 'live';
      const group = cur.group || (isVod ? 'Movies' : 'Channels');
      if (!seen[type][group]) { seen[type][group] = 1; out.cats[type].push({ id: group, name: group }); }
      n++;
      if (type === 'live') {
        out.live.push({ key: 'live:' + n, type: 'live', id: n, name: cur.name, img: cur.logo, cat: group, url: url, epgId: cur.epgId, num: cur.num || '' });
      } else {
        const ct = cleanTitle(cur.name);
        out.movies.push({ key: 'movie:' + n, type: 'movie', id: n, name: ct.title, year: ct.year, img: cur.logo, cat: group, url: url });
      }
      cur = null;
    }
  }
  return out;
}

export class M3USource {
  constructor(src) { this.url = src.url; }
  load(progress) {
    progress('Downloading your playlist…');
    return fetchT(this.url, 90000, true).then(text => {
      if (text.indexOf('#EXTINF') < 0 && text.indexOf('#EXTM3U') < 0) throw new Error('That address didn’t return an M3U playlist.');
      progress('Sorting channels and titles…');
      return parseM3U(text);
    });
  }
  urlFor(it) { return it.url; }
  altUrlFor(it, cur) { return it.type === 'live' ? altLive(cur || it.url) : null; }
}

/* --------------------------------------------------------------- Xtream */

function normServer(s) {
  s = String(s || '').trim();
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  return s.replace(/\/+(player_api\.php|get\.php|panel_api\.php|xmltv\.php).*$/i, '').replace(/\/+$/, '');
}

export function xtreamFromUrl(url) {
  const m = /^(https?:\/\/[^?#]+?)\/get\.php\?(.*)$/i.exec(String(url || '').trim());
  if (!m) return null;
  const q = {};
  m[2].split('&').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) { try { q[decodeURIComponent(p.slice(0, i))] = decodeURIComponent(p.slice(i + 1)); } catch (e) { } }
  });
  if (!q.username || !q.password) return null;
  return { server: m[1], user: q.username, pass: q.password };
}

export class XtreamSource {
  constructor(src) {
    this.base = normServer(src.server);
    this.user = src.user; this.pass = src.pass;
    this.u = encodeURIComponent(src.user); this.p = encodeURIComponent(src.pass);
    this.infoCache = {}; this.seriesCache = {}; this.epgCache = {};
  }
  api(action, extra) {
    return this.base + '/player_api.php?username=' + this.u + '&password=' + this.p +
      (action ? '&action=' + action : '') + (extra || '');
  }
  get(action, extra) { return fetchT(this.api(action, extra), 90000); }

  load(progress) {
    progress('Signing in…');
    return this.get('').then(auth => {
      const ui = auth && auth.user_info;
      if (!ui || String(ui.auth) !== '1') throw new Error('Sign-in failed. Check the server address, username and password.');
      if (ui.status && ui.status !== 'Active') throw new Error('Your subscription status is “' + ui.status + '”.');
      progress('Loading categories…');
      const safe = p => p.then(v => Array.isArray(v) ? v : [], () => []);
      return Promise.all([safe(this.get('get_live_categories')), safe(this.get('get_vod_categories')), safe(this.get('get_series_categories'))]);
    }).then(c => {
      this.raw = { cats: {
        live: c[0].map(x => ({ id: x.category_id, name: x.category_name, adult: String(x.is_adult) === '1' })),
        movie: c[1].map(x => ({ id: x.category_id, name: x.category_name, adult: String(x.is_adult) === '1' })),
        series: c[2].map(x => ({ id: x.category_id, name: x.category_name, adult: String(x.is_adult) === '1' }))
      } };
      progress('Loading live channels…');
      return this.get('get_live_streams').catch(() => []);
    }).then(ls => {
      this.raw.live = (Array.isArray(ls) ? ls : []).map(s => ({
        key: 'live:' + s.stream_id, type: 'live', id: s.stream_id, name: String(s.name || '').trim(), adultFlag: String(s.is_adult) === '1',
        img: s.stream_icon || '', cat: s.category_id, num: s.num || '', epgId: s.epg_channel_id || '', added: +s.added || 0
      }));
      progress('Loading movies…');
      return this.get('get_vod_streams').catch(() => []);
    }).then(vs => {
      this.raw.movies = (Array.isArray(vs) ? vs : []).map(s => {
        const ct = cleanTitle(s.name);
        return {
          key: 'movie:' + s.stream_id, type: 'movie', id: s.stream_id, name: ct.title, year: ct.year, adultFlag: String(s.is_adult) === '1',
          img: s.stream_icon || '', rating: +s.rating || 0, added: +s.added || 0, cat: s.category_id,
          ext: s.container_extension || 'mp4'
        };
      });
      progress('Loading series…');
      return this.get('get_series').catch(() => []);
    }).then(ss => {
      this.raw.series = (Array.isArray(ss) ? ss : []).map(s => {
        const ct = cleanTitle(s.name);
        const bd = Array.isArray(s.backdrop_path) ? s.backdrop_path[0] : (typeof s.backdrop_path === 'string' ? s.backdrop_path : '');
        return {
          key: 'series:' + s.series_id, type: 'series', id: s.series_id, name: ct.title,
          year: ct.year || String(s.releaseDate || s.release_date || '').slice(0, 4),
          img: s.cover || '', backdrop: bd || '', plot: s.plot || '', cast: s.cast || '', director: s.director || '',
          genre: s.genre || '', rating: +s.rating || 0, added: +s.last_modified || 0, cat: s.category_id
        };
      });
      return this.raw;
    });
  }

  urlFor(it) {
    const b = this.base + '/';
    if (it.type === 'live') return b + 'live/' + this.u + '/' + this.p + '/' + it.id + '.' + (App.settings.liveFormat === 'ts' ? 'ts' : 'm3u8');
    if (it.type === 'movie') return b + 'movie/' + this.u + '/' + this.p + '/' + it.id + '.' + (it.ext || 'mp4');
    if (it.type === 'episode') return b + 'series/' + this.u + '/' + this.p + '/' + it.id + '.' + (it.ext || 'mp4');
    return it.url;
  }
  // Other ways to ask the server for the same title: live .m3u8 <-> .ts; movies/episodes as
  // HLS (.m3u8) or .mp4, which many servers convert to on request and browsers can play.
  altUrlsFor(it) {
    const u = this.urlFor(it);
    if (it.type === 'live') return [altLive(u)].filter(Boolean);
    const base = u.replace(/\.[a-z0-9]+(\?.*)?$/i, '');
    return ['.m3u8', '.mp4'].map(e => base + e).filter(x => x !== u);
  }
  altUrlFor(it, cur) { return it.type === 'live' ? altLive(cur || this.urlFor(it)) : null; }

  getInfo(it) {
    it._infoTried = true;
    if (this.infoCache[it.id]) return this.infoCache[it.id];
    const p = this.get('get_vod_info', '&vod_id=' + it.id).then(d => {
      const i = (d && d.info) || {};
      const bd = Array.isArray(i.backdrop_path) ? i.backdrop_path[0] : i.backdrop_path;
      if (bd) it.backdrop = bd;
      if (i.plot || i.description) it.plot = i.plot || i.description;
      if (i.cast || i.actors) it.cast = i.cast || i.actors;
      if (i.director) it.director = i.director;
      if (i.genre) {
        it.genre = i.genre;
        try {
          const g = JSON.parse(localStorage.getItem('marquee.genres') || '{}');
          g[it.id] = i.genre;
          localStorage.setItem('marquee.genres', JSON.stringify(g));
        } catch (e) { }
      }
      if (i.duration) it.duration = i.duration;
      if (!it.year && (i.releasedate || i.release_date)) it.year = String(i.releasedate || i.release_date).slice(0, 4);
      if (!it.rating && i.rating) it.rating = +i.rating || 0;
      if (!it.img && (i.movie_image || i.cover_big)) it.img = i.movie_image || i.cover_big;
      return it;
    });
    this.infoCache[it.id] = p;
    return p;
  }

  getSeries(it) {
    if (this.seriesCache[it.id]) return this.seriesCache[it.id];
    const p = this.get('get_series_info', '&series_id=' + it.id).then(d => {
      const info = (d && d.info) || {};
      if (info.plot && !it.plot) it.plot = info.plot;
      const bd = Array.isArray(info.backdrop_path) ? info.backdrop_path[0] : info.backdrop_path;
      if (bd && !it.backdrop) it.backdrop = bd;
      if (info.cast && !it.cast) it.cast = info.cast;
      if (info.genre && !it.genre) it.genre = info.genre;
      if (info.director && !it.director) it.director = info.director;
      // episodes can come as {"1":[...]} or [[...],[...]]
      let eps = (d && d.episodes) || {};
      if (Array.isArray(eps)) {
        const m = {};
        eps.forEach(arr => (arr || []).forEach(e => { const s = e.season || 1; (m[s] = m[s] || []).push(e); }));
        eps = m;
      }
      const sInfo = {};
      ((d && d.seasons) || []).forEach(s => { sInfo[s.season_number] = s; });
      const nums = Object.keys(eps).sort((a, b) => (+a) - (+b));
      const seasons = nums.map(n => ({
        num: +n,
        name: (sInfo[n] && sInfo[n].name && !/^season\s*\d+$/i.test(sInfo[n].name)) ? sInfo[n].name : 'Season ' + n,
        episodes: (eps[n] || []).slice().sort((a, b) => (+a.episode_num) - (+b.episode_num)).map(e => {
          const ei = e.info || {};
          return {
            key: 'ep:' + e.id, type: 'episode', id: e.id, season: +n, episode: +e.episode_num || 0,
            title: epTitleClean(e.title, it.name) || ('Episode ' + e.episode_num), name: e.title,
            img: ei.movie_image || it.backdrop || it.img, plot: ei.plot || '', duration: ei.duration || '',
            ext: e.container_extension || 'mp4', seriesId: it.id, seriesName: it.name, poster: it.img
          };
        })
      })).filter(s => s.episodes.length);
      return { seasons: seasons };
    });
    p.catch(() => { delete this.seriesCache[it.id]; });
    this.seriesCache[it.id] = p;
    return p;
  }

  // how many of your allowed connections the provider currently counts as in use
  status() {
    return this.get('').then(d => {
      const u = (d && d.user_info) || {};
      return { active: +u.active_cons || 0, max: +u.max_connections || 0 };
    });
  }

  getEpg(it) {
    const c = this.epgCache[it.id];
    if (c && Date.now() - c.t < 5 * 60 * 1000) return Promise.resolve(c.list);
    return this.get('get_short_epg', '&stream_id=' + it.id + '&limit=4').then(d => {
      const list = ((d && d.epg_listings) || []).map(p => ({
        title: b64(p.title), desc: b64(p.description),
        start: (+p.start_timestamp || Date.parse(String(p.start).replace(' ', 'T')) / 1000) * 1000,
        end: (+p.stop_timestamp || Date.parse(String(p.end || p.stop).replace(' ', 'T')) / 1000) * 1000
      })).filter(p => p.title);
      this.epgCache[it.id] = { t: Date.now(), list: list };
      return list;
    });
  }
}

/* ----------------------------------------------------------------- Demo */

const G = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/';
const DEMO = [
  ['BigBuckBunny', 'Big Buck Bunny', '2008', 'Open Movies', 'A giant, good-natured rabbit finally snaps and gets even with three bullying forest rodents.'],
  ['ElephantsDream', 'Elephants Dream', '2006', 'Open Movies', 'Two strange characters explore a vast, shifting machine that may only exist in one of their heads.'],
  ['Sintel', 'Sintel', '2010', 'Open Movies', 'A lone young woman crosses a harsh world searching for the baby dragon she once rescued.'],
  ['TearsOfSteel', 'Tears of Steel', '2012', 'Open Movies', 'In a future Amsterdam, scientists and warriors attempt one last stand against an army of robots.'],
  ['ForBiggerBlazes', 'For Bigger Blazes', '2013', 'Short Clips', 'A quick, fiery short showing off big-screen streaming.'],
  ['ForBiggerEscapes', 'For Bigger Escapes', '2013', 'Short Clips', 'A short getaway designed for the biggest screen in the house.'],
  ['ForBiggerFun', 'For Bigger Fun', '2013', 'Short Clips', 'A fun-sized short made for the living room.'],
  ['ForBiggerJoyrides', 'For Bigger Joyrides', '2013', 'Short Clips', 'Hit the road in this short built for TV.'],
  ['ForBiggerMeltdowns', 'For Bigger Meltdowns', '2013', 'Short Clips', 'A short about things going spectacularly wrong.'],
  ['SubaruOutbackOnStreetAndDirt', 'Outback on Street and Dirt', '2014', 'Cars & Driving', 'A wagon is put through its paces on pavement and gravel.'],
  ['VolkswagenGTIReview', 'GTI Review', '2014', 'Cars & Driving', 'A hot hatch gets a thorough real-world review.'],
  ['WeAreGoingOnBullrun', 'We Are Going on Bullrun', '2014', 'Cars & Driving', 'A road-rally crew sets off on a cross-country run.'],
  ['WhatCarCanYouGetForAGrand', 'What Car Can You Get for a Grand?', '2014', 'Cars & Driving', 'How much car does a thousand dollars really buy?']
];
const DEMO_LIVE = [
  ['Demo Live', 'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8', 'Featured'],
  ['Bunny 24/7', 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', 'Featured'],
  ['Sintel Channel', 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8', 'Featured'],
  ['Steel Network', 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8', 'Movies'],
  ['Motion Arts', 'https://bitdash-a.akamaihd.net/content/MI201109210084_1/m3u8s/f08e80da-bf1d-4e3d-8899-f0f6155f6efa.m3u8', 'Movies'],
  ['BipBop News', 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8', 'News & Tests']
];
const DEMO_SHOWS = ['Morning Live', 'The Big Picture', 'Open Studio', 'Night Owls', 'World Tonight', 'Weekend Mix', 'Behind the Scenes', 'Late Session'];

export class DemoSource {
  load() {
    const cats = { live: [], movie: [], series: [{ id: 'blender', name: 'Animated Series' }] };
    const cm = {}, cl = {};
    const movies = DEMO.map((d, i) => {
      if (!cm[d[3]]) { cm[d[3]] = 1; cats.movie.push({ id: d[3], name: d[3] }); }
      return { key: 'movie:' + d[0], type: 'movie', id: d[0], name: d[1], year: d[2], cat: d[3], plot: d[4],
        img: G + 'images/' + d[0] + '.jpg', backdrop: G + 'images/' + d[0] + '.jpg', url: G + d[0] + '.mp4',
        rating: +(6.5 + (i % 5) * 0.6).toFixed(1), added: 1700000000 - i * 1000 };
    });
    const live = DEMO_LIVE.map((d, i) => {
      if (!cl[d[2]]) { cl[d[2]] = 1; cats.live.push({ id: d[2], name: d[2] }); }
      return { key: 'live:demo' + i, type: 'live', id: 'demo' + i, name: d[0], url: d[1], cat: d[2], num: String(101 + i), img: '' };
    });
    const series = [{
      key: 'series:open', type: 'series', id: 'open', name: 'Open Movie Collection', year: '2006', cat: 'blender',
      plot: 'The landmark open films from the Blender Institute, collected as a binge-able series.',
      img: G + 'images/Sintel.jpg', backdrop: G + 'images/TearsOfSteel.jpg', genre: 'Animation, Fantasy', rating: 8.1
    }];
    return Promise.resolve({ live: live, movies: movies, series: series, cats: cats });
  }
  urlFor(it) { return it.url; }
  altUrlFor() { return null; }
  getSeries(it) {
    const mk = (s, e, id, t) => ({ key: 'ep:' + id, type: 'episode', id: id, season: s, episode: e, title: t, name: t,
      img: G + 'images/' + id + '.jpg', url: G + id + '.mp4', plot: DEMO.filter(d => d[0] === id)[0][4],
      seriesId: it.id, seriesName: it.name, poster: it.img });
    return Promise.resolve({ seasons: [
      { num: 1, name: 'Season 1', episodes: [mk(1, 1, 'ElephantsDream', 'Elephants Dream'), mk(1, 2, 'BigBuckBunny', 'Big Buck Bunny')] },
      { num: 2, name: 'Season 2', episodes: [mk(2, 1, 'Sintel', 'Sintel'), mk(2, 2, 'TearsOfSteel', 'Tears of Steel')] }
    ] });
  }
  getEpg(it) {
    const hr = 3600 * 1000, now = Date.now(), start = Math.floor(now / hr) * hr;
    const base = it.name.length;
    return Promise.resolve([0, 1, 2].map(i => ({
      title: DEMO_SHOWS[(base + Math.floor(start / hr) + i) % DEMO_SHOWS.length],
      desc: '', start: start + i * hr, end: start + (i + 1) * hr
    })));
  }
}
