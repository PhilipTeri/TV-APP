// PBTV Helper — runs quietly in the background on this laptop (no window).
// The browser version of PBTV sends it movies the browser can't play (MKV files,
// Dolby/AC3 audio, sometimes HEVC video). It repackages them with FFmpeg into a
// format Edge/Chrome can play and streams the result back. Only this computer can use it.
const http = require('http');
const { spawn, execFile } = require('child_process');
const ffmpegPath = process.env.PBTV_FFMPEG || require('ffmpeg-static');

const PORT = 47800;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0';
let current = null;
const VERSION = 1;

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Cache-Control', 'no-store');
}

// Read the movie's length and codecs (FFmpeg prints them when it opens the file)
function probe(url) {
  return new Promise(resolve => {
    execFile(ffmpegPath, ['-hide_banner', '-user_agent', UA, '-rw_timeout', '15000000', '-i', url],
      { timeout: 25000, windowsHide: true }, (err, out, errOut) => {
        const txt = String(errOut || '');
        const d = txt.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
        const v = txt.match(/Stream #\d+:\d+[^:]*: Video: (\w+)/);
        const a = txt.match(/Stream #\d+:\d+[^:]*: Audio: (\w+)/);
        if (!v && !a) return resolve({ ok: false, error: (txt.trim().split('\n').pop() || 'no streams').slice(0, 200) });
        resolve({ ok: true, duration: d ? (+d[1]) * 3600 + (+d[2]) * 60 + (+d[3]) : 0, video: v ? v[1] : '', audio: a ? a[1] : '' });
      });
  });
}

const server = http.createServer((req, res) => {
  cors(res);
  const u = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (u.pathname === '/ping') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: true, app: 'pbtv-helper', version: VERSION })); }

  const src = u.searchParams.get('u');
  if (!src || !/^https?:\/\//i.test(src)) { res.writeHead(400); return res.end('missing url'); }

  if (u.pathname === '/probe') {
    probe(src).then(r => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(r)); });
    return;
  }

  if (u.pathname === '/stream') {
    const t = Math.max(0, +u.searchParams.get('t') || 0);
    const vcodec = u.searchParams.get('v') || '';
    const hevcOk = u.searchParams.get('hevc') === '1';
    // keep the picture as-is when the browser can play it (fast, no quality loss), otherwise convert
    const copyVideo = vcodec === 'h264' || (vcodec === 'hevc' && hevcOk) || !vcodec;
    const args = ['-hide_banner', '-user_agent', UA, '-loglevel', 'error', '-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5'];
    const live = u.searchParams.get('live') === '1';
    if (live) args.push('-analyzeduration', '2000000', '-probesize', '2000000', '-fflags', '+genpts+discardcorrupt');
    if (t > 0) args.push('-ss', String(t));
    args.push('-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn');
    if (copyVideo) { args.push('-c:v', 'copy'); if (vcodec === 'hevc') args.push('-tag:v', 'hvc1'); }
    else args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p');
    if (u.searchParams.get('a') === 'aac') args.push('-c:a', 'copy');
    else args.push('-c:a', 'aac', '-b:a', '192k', '-ac', '2');
    args.push(
      '-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', 'pipe:1');
    // only one movie converts at a time: the provider allows a single connection
    if (current) { try { current.kill('SIGKILL'); } catch (e) { } }
    const ff = current = spawn(ffmpegPath, args, { windowsHide: true });
    res.writeHead(200, { 'Content-Type': 'video/mp4' });
    ff.stdout.pipe(res);
    let errText = '';
    ff.stderr.on('data', d => { errText = (errText + d).slice(-500); });
    ff.on('close', code => { if (current === ff) current = null; if (code && errText) console.error('ffmpeg:', errText.trim()); res.end(); });
    // viewer skipped ahead, left the player or closed the tab: stop converting (frees the provider connection)
    const stop = () => { try { ff.kill('SIGKILL'); } catch (e) { } };
    req.on('close', stop);
    res.on('close', stop);
    return;
  }
  res.writeHead(404); res.end();
});

server.on('error', e => {
  if (e.code === 'EADDRINUSE') { console.log('PBTV Helper is already running.'); process.exit(0); }
  console.error(e); process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => console.log('PBTV Helper running on http://127.0.0.1:' + PORT));
