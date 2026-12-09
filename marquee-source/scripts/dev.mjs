// npm run dev — rebuilds on every save and opens the desktop app, which reloads itself.
import * as esbuild from 'esbuild';
import { spawn } from 'child_process';
import electron from 'electron';
import { copyVendor, buildOptions } from './common.mjs';

copyVendor();
const ctx = await esbuild.context({ ...buildOptions, sourcemap: 'linked' });
await ctx.watch();
console.log('Watching src/ for changes. Edit, save, and the app reloads.');

const child = spawn(electron, ['desktop/main.js', '--dev'], { stdio: 'inherit' });
child.on('exit', () => { ctx.dispose(); process.exit(0); });
