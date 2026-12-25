// Dev server: bundles src/ on every request and serves the game folder.
//   node game/tools/dev-server.mjs      ->  http://localhost:5178
import * as esbuild from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = await esbuild.context({
  entryPoints: [path.join(root, 'src/main.js'), path.join(root, 'src/lab.js')],
  bundle: true,
  format: 'esm',
  outdir: path.join(root, 'build'),
  loader: { '.pack': 'binary', '.png': 'dataurl', '.woff2': 'dataurl' },
  sourcemap: 'inline',
  logLevel: 'warning',
});
await ctx.serve({ servedir: root, port: 5178 });
console.log('Gracie dev server: http://localhost:5178');
