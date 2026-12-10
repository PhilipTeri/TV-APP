// Shared app state (filled in by main.js)
export const App = {
  src: null,      // saved source config {kind, ...}
  source: null,   // source adapter (Xtream / M3U / Demo)
  lib: null,      // built library (filtered)
  raw: null,      // unfiltered source data
  hidden: { tags: [], cats: [] }, // languages / categories the user switched off
  settings: { liveFormat: 'm3u8' },
  dirty: false,   // user data changed -> refresh rows when returning to home
  connect: null,
  saveSettings: null
};
