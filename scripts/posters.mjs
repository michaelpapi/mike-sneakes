// Renders a still "poster" for every 3D piece in products.json → pieces (and every colourway),
// using the site's own shoe loader and lighting (src/scripts/3d/shoe.js), so stills match the live 3D.
// Posters show while a shoe loads and stand in for 3D where it's off (no WebGL, reduced motion).
//   CHROME=/path/to/chrome node scripts/posters.mjs     → intake/posters/<name>.png
//   python3 scripts/images.py                          → public/posters/<name>.webp (+ -sm)
// Only some pieces:            node scripts/posters.mjs dior skate
// Check orientation (side-on): node scripts/posters.mjs --side   → intake/posters/side-<id>.png
//   Toe should point right, sole down. If not, change that piece's "rot" in products.json.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'intake/posters');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const { pieces } = JSON.parse(await readFile(join(ROOT, 'src/data/products.json'), 'utf8'));
const args = process.argv.slice(2);
const side = args.includes('--side');
const only = args.filter((a) => !a.startsWith('--'));

const PAGE = `<!doctype html><html><body style="margin:0;background:transparent">
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadShoe } from '/src/scripts/3d/shoe.js';
const q = new URLSearchParams(location.search);
const W = 1000, H = 800;
const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setSize(W, H); r.setPixelRatio(2); r.toneMapping = T.NeutralToneMapping; r.outputColorSpace = T.SRGBColorSpace;
document.body.appendChild(r.domElement);
const scene = new T.Scene();
scene.environment = new T.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
const piece = JSON.parse(q.get('piece'));
try {
  const shoe = await loadShoe(piece, false);
  if (q.get('variant')) await shoe.userData.variants?.select(q.get('variant'));
  scene.add(shoe);
  // soft floor shadow
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,.55)'); grd.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const sh = new T.Mesh(new T.PlaneGeometry(1.15, 0.5), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = -shoe.userData.height / 2 - 0.005; scene.add(sh);
  const [theta, phi] = [Number(q.get('theta')), Number(q.get('phi'))].map(T.MathUtils.degToRad);
  const cam = new T.PerspectiveCamera(24, W / H, 0.01, 50);
  const d = 0.62 / Math.sin(T.MathUtils.degToRad(12)) * Number(q.get('zoom'));
  cam.position.set(d * Math.sin(phi) * Math.sin(theta), d * Math.cos(phi), d * Math.sin(phi) * Math.cos(theta));
  cam.lookAt(0, 0, 0);
  r.render(scene, cam);
  document.title = 'ready';
} catch (e) { console.error(e); document.title = 'error'; }
</script></body></html>`;

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.glb': 'model/gltf-binary', '.html': 'text/html' };
const ALLOWED = [join(ROOT, 'public'), join(ROOT, 'node_modules/three'), join(ROOT, 'src/scripts/3d')];
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/render') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(PAGE); }
  const file = path.startsWith('/models/') ? normalize(join(ROOT, 'public', path)) : normalize(join(ROOT, path));
  if (!ALLOWED.some((a) => file.startsWith(a))) { res.writeHead(403); return res.end(); }
  try { const body = await readFile(file); res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// "-35deg 75deg 82%" → side angle, height angle, distance (smaller = closer)
const orbit = (o) => { const [t, p, z] = o.split(/\s+/); return { theta: parseFloat(t), phi: parseFloat(p), zoom: parseFloat(z) / 100 }; };

await mkdir(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: CHROME, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('console', (m) => m.type() === 'error' && console.error('  page:', m.text()));
await page.setViewport({ width: 1000, height: 800, deviceScaleFactor: 1 });
for (const s of pieces) {
  if (only.length && !only.includes(s.id)) continue;
  const views = side ? [{ name: `side-${s.id}`, variant: '', o: { theta: 0, phi: 90, zoom: 1 } }]
    : s.variants.map((v) => ({ name: v.name ? `${s.model}-${v.name}` : s.model, variant: v.name, o: orbit(s.orbit) }));
  for (const v of views) {
    const url = `${base}/render?piece=${encodeURIComponent(JSON.stringify(s))}&variant=${encodeURIComponent(v.variant)}&theta=${v.o.theta}&phi=${v.o.phi}&zoom=${v.o.zoom}`;
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => document.title === 'ready' || document.title === 'error', { timeout: 120000 });
    if ((await page.title()) === 'error') { console.error(`✗ ${v.name}: failed to render`); continue; }
    const canvas = await page.$('canvas');
    await canvas.screenshot({ path: join(OUT, `${v.name}.png`), omitBackground: true });
    console.log(`✓ intake/posters/${v.name}.png`);
  }
}
await browser.close();
server.close();
if (!side) console.log('Next: python3 scripts/images.py');
