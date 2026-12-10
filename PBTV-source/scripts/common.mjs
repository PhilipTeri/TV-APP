import { copyFileSync } from 'fs';

export function copyVendor() {
  copyFileSync('node_modules/hls.js/dist/hls.min.js', 'app/js/hls.min.js');
  copyFileSync('node_modules/mpegts.js/dist/mpegts.js', 'app/js/mpegts.js');
}

export const buildOptions = {
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: 'chrome53',
  charset: 'ascii',
  outfile: 'app/js/app.js',
  logLevel: 'info'
};
