// Production build: bundles src/ into app/js/app.js for both the LG TV and the browser version.
// Target chrome53 = the web engine in 2018+ LG TVs (webOS 4 and newer).
import * as esbuild from 'esbuild';
import { copyVendor, buildOptions } from './common.mjs';
import { rmSync } from 'fs';

copyVendor();
rmSync('app/js/app.js.map', { force: true });
await esbuild.build({ ...buildOptions, minify: true });
console.log('Built app/');
