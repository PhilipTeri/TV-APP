// Gives the app one extra ability on the laptop: hand a stream to VLC when the
// built-in player can't decode it (MKV files, HEVC video, Dolby audio...).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pbtvDesktop', {
  openInPlayer: (url, title) => ipcRenderer.invoke('open-player', url, title)
});
