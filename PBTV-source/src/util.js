export const SCALE = { v: 1 };
export function getScale() { return SCALE.v || 1; }

// Tiny DOM builder: h('div', {class:'x', _activate: fn}, child, 'text', [more])
export function h(tag, props) {
  const el = document.createElement(tag);
  if (props) {
    for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'style') {
        if (typeof v === 'string') el.style.cssText = v;
        else for (const s in v) el.style[s] = v[s];
      } else if (k.charAt(0) === '_') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (let i = 2; i < arguments.length; i++) add(el, arguments[i]);
  return el;
}
function add(el, c) {
  if (c == null || c === false) return;
  if (Array.isArray(c)) { for (let i = 0; i < c.length; i++) add(el, c[i]); return; }
  el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
}
export function clear(el) { while (el && el.firstChild) el.removeChild(el.firstChild); }

function p2(n) { return (n < 10 ? '0' : '') + n; }
export function fmtTime(s) {
  s = Math.max(0, Math.floor(s || 0));
  const hh = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return hh ? hh + ':' + p2(m) + ':' + p2(sec) : m + ':' + p2(sec);
}
export function clock(ms) { const d = new Date(ms); return p2(d.getHours()) + ':' + p2(d.getMinutes()); }

export function hue(str) {
  let x = 7;
  str = String(str || '');
  for (let i = 0; i < str.length; i++) x = (x * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(x) % 360;
}
export function gradFor(name) {
  const a = hue(name);
  return 'linear-gradient(135deg, hsl(' + a + ',55%,30%) 0%, hsl(' + ((a + 50) % 360) + ',60%,13%) 100%)';
}
export function glow(name) {
  const a = hue(name);
  return 'radial-gradient(ellipse at 70% 40%, hsla(' + a + ',70%,45%,.55) 0%, hsla(' + ((a + 60) % 360) + ',70%,30%,.25) 40%, rgba(7,7,11,0) 70%)';
}
export function initials(name) {
  const w = String(name || '').replace(/[^\w\sÀ-￿]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '•';
  if (w.length === 1) return w[0].slice(0, 3).toUpperCase();
  return (w[0][0] + w[1][0]).toUpperCase();
}
export function norm(s) {
  s = String(s || '').toLowerCase();
  try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* old engines */ }
  return s;
}
export function debounce(fn, ms) {
  let t = null;
  return function () {
    const args = arguments;
    clearTimeout(t);
    t = setTimeout(() => fn.apply(null, args), ms);
  };
}

// fetch with timeout that works on old webOS Chromium (no AbortController needed)
export function fetchT(url, ms, asText) {
  return new Promise((resolve, reject) => {
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; reject(new Error('The server took too long to respond.')); } }, ms || 30000);
    fetch(url).then(r => {
      if (!r.ok) throw new Error('The server answered with an error (' + r.status + ').');
      return asText ? r.text() : r.text().then(txt => {
        try { return JSON.parse(txt); } catch (e) { throw new Error('The server sent something that isn\'t valid data.'); }
      });
    }).then(v => { if (!done) { done = true; clearTimeout(t); resolve(v); } },
      e => { if (!done) { done = true; clearTimeout(t); reject(e); } });
  });
}

export function friendly(e) {
  const m = (e && e.message) || String(e || '');
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(m) || (e && e.name === 'TypeError' && !m))
    return 'Couldn’t reach the server. Check the address and your TV’s internet connection.';
  return m || 'Something went wrong.';
}

// "EN | Movie Name (2019)" -> {title:'Movie Name', year:'2019'}
export function cleanTitle(n) {
  let s = String(n || '').trim();
  const orig = s;
  s = s.replace(/^\s*(\|[A-Z0-9]{2,4}\|\s*|\[[A-Z0-9]{2,4}\]\s*|[A-Z]{2,3}\s*[|:]\s*|[A-Z]{2,3}\s+-\s+)/, '');
  let year = '';
  const m = /\s*[(\[](\d{4})[)\]]\s*$/.exec(s) || /\s+-\s+(\d{4})\s*$/.exec(s);
  if (m) { year = m[1]; s = s.slice(0, m.index); }
  s = s.trim();
  return { title: s || orig, year };
}

export function host(u) {
  const m = /^[a-z]+:\/\/([^/:?#]+)/i.exec(u || '');
  return m ? m[1] : (u || '');
}
