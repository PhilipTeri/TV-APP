// Marquee desktop shell (Electron) — for running and iterating on the app on a laptop.
// Loads the exact same app/ folder that gets packaged for LG TVs.
const { app, BrowserWindow, Menu, session, ipcMain } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const APP_DIR = path.join(__dirname, '..', 'app');
const DEV = process.argv.indexOf('--dev') >= 0;
const FULL = process.argv.indexOf('--fullscreen') >= 0;

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

function create() {
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 960, minHeight: 540,
    backgroundColor: '#07070b', title: 'PBTV', fullscreen: FULL, autoHideMenuBar: true,
    // webSecurity off = no CORS blocking, same as an installed app on the TV
    webPreferences: { webSecurity: false, contextIsolation: true, preload: path.join(__dirname, 'preload.js') }
  });

  // Some IPTV panels reject requests that carry an Origin header from a local file
  session.defaultSession.webRequest.onBeforeSendHeaders((d, cb) => {
    const h = d.requestHeaders;
    delete h.Origin; delete h.origin;
    cb({ requestHeaders: h });
  });

  win.loadFile(path.join(APP_DIR, 'index.html'));

  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const mod = input.control || input.meta;
    const k = (input.key || '').toLowerCase();
    if (k === 'f11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (k === 'f12' || (mod && input.shift && k === 'i')) { win.webContents.toggleDevTools(); e.preventDefault(); }
    else if (mod && k === 'r') { win.webContents.reloadIgnoringCache(); e.preventDefault(); }
  });

  // In dev mode, reload the window whenever the built app changes
  if (DEV) {
    let t = null;
    try {
      fs.watch(APP_DIR, { recursive: true }, (ev, file) => {
        if (!file || /\.map$/.test(file)) return;
        clearTimeout(t);
        t = setTimeout(() => { if (!win.isDestroyed()) win.webContents.reloadIgnoringCache(); }, 200);
      });
    } catch (e) { console.log('Live reload unavailable:', e.message); }
  }
}

// Open a stream in VLC (installed separately from videolan.org)
function findVlc() {
  const c = [];
  if (process.platform === 'win32') {
    [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], 'C:\\Program Files', 'C:\\Program Files (x86)']
      .filter(Boolean).forEach(p => c.push(path.join(p, 'VideoLAN', 'VLC', 'vlc.exe')));
  } else if (process.platform === 'darwin') c.push('/Applications/VLC.app/Contents/MacOS/VLC');
  else c.push('/usr/bin/vlc', '/snap/bin/vlc');
  for (let i = 0; i < c.length; i++) if (fs.existsSync(c[i])) return c[i];
  return null;
}
ipcMain.handle('open-player', (e, url, title) => {
  const vlc = findVlc();
  if (!vlc) return 'not-installed';
  const args = [url, '--fullscreen', '--play-and-exit'];
  if (title) args.push('--meta-title=' + title);
  const child = spawn(vlc, args, { detached: true, stdio: 'ignore' });
  child.unref();
  return 'ok';
});

app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
