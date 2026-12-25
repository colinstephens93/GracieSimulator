// Builds the finished game:
//   dist/gracie-simulator.html   everything in one file: open it anywhere, even offline
//   dist/app/                    the same game as an installable web app; this is what GitHub Pages serves
// Every path is relative, so it works at a domain root or under a subpath like /GracieSimulator/.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const game = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dist = path.join(game, '..', 'dist');
const read = (f) => fs.readFileSync(path.join(game, f));

const { outputFiles } = await esbuild.build({
  entryPoints: [path.join(game, 'src/main.js')],
  bundle: true, minify: true, format: 'esm', target: ['es2020', 'safari15'], write: false,
  loader: { '.pack': 'binary' }, legalComments: 'eof', // keep the licence notices of the libraries inside
});
const js = outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const font = `@font-face{font-family:Grandstander;font-weight:700;font-display:swap;src:url(data:font/woff2;base64,${read('assets/grandstander-700.woff2').toString('base64')}) format('woff2')}`;
const page = (head = '') => read('index.html').toString()
  .replace(/@font-face\{[^}]*\}/, () => font)
  .replace('<!--head-->', () => head)
  .replace('<script type="module" src="build/main.js"></script>', () => `<!-- three.js (MIT), Grandstander typeface (SIL OFL 1.1) -->\n<script type="module">\n${js}\n</script>`);

fs.mkdirSync(path.join(dist, 'app'), { recursive: true });
const tab = `<link rel="icon" href="data:image/png;base64,${read('assets/icon-tab.png').toString('base64')}">`;
fs.writeFileSync(path.join(dist, 'gracie-simulator.html'), page(tab));

const icons = ['icon-192.png', 'icon-512.png', 'icon-180.png'].filter((f) => fs.existsSync(path.join(game, 'assets', f)));
for (const f of icons) fs.copyFileSync(path.join(game, 'assets', f), path.join(dist, 'app', f));
fs.writeFileSync(path.join(dist, 'app', 'index.html'), page(`<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="icon-180.png">\n<link rel="icon" href="icon-192.png">\n<script>if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');</script>`));
fs.writeFileSync(path.join(dist, 'app', 'manifest.webmanifest'), JSON.stringify({
  name: 'Gracie Simulator', short_name: 'Gracie', description: 'A cosy play pen with Gracie the doodle.',
  start_url: '.', display: 'fullscreen', orientation: 'any', background_color: '#8fb950', theme_color: '#8fb950',
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
}, null, 2));
fs.writeFileSync(path.join(dist, 'app', 'sw.js'), `// Keeps the whole game on the phone so it opens without a connection.
const NAME = 'gracie-', V = NAME + '${Date.now()}', FILES = ['./', 'manifest.webmanifest', ${icons.map((f) => `'${f}'`).join(', ')}];
const saved = (r) => caches.open(V).then((c) => c.match(r, { ignoreSearch: true }));

// 'no-cache' asks the server whether a file changed, so an update is never saved from a stale copy
addEventListener('install', (e) => e.waitUntil(
  caches.open(V).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => skipWaiting())));

// clear out our own old versions only: other projects on the same github.io address keep their caches here too
addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith(NAME) && n !== V).map((n) => caches.delete(n)))).then(() => clients.claim())));

addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (e.request.mode !== 'navigate') return e.respondWith(saved(e.request).then((r) => r || fetch(e.request)));
  // the game itself: the newest version if the network answers within a few seconds, else the saved one
  const fresh = fetch(e.request, { cache: 'no-cache' }), slow = new Promise((_, no) => setTimeout(no, 4000));
  e.respondWith(Promise.race([fresh, slow]).catch(() => saved('./').then((r) => r || fresh)));
});
`);
for (const f of ['gracie-simulator.html', 'app/index.html']) console.log(f, (fs.statSync(path.join(dist, f)).size / 1048576).toFixed(2), 'MB');
