// Browser test of the whole shop flow. Needs a built site served on BASE and Chrome.
//   npm run build && (cd dist && python3 -m http.server 8765) &
//   CHROME=/usr/bin/google-chrome node scripts/e2e.mjs
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE || 'http://localhost:8765';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
function ok(cond, msg) { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) failed++; }

const browser = await puppeteer.launch({ executablePath: CHROME, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
async function page(vp = { width: 1280, height: 860 }) {
  const p = await browser.newPage();
  await p.setViewport(vp);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon|WebGL|GPU/i.test(m.text())) errors.push(m.text()); });
  await p.evaluateOnNewDocument(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
  p.errors = errors;
  return p;
}
const opened = (p) => p.evaluate(() => window.__opened.map((u) => decodeURIComponent(u.split('text=')[1] || '')));
const count = (p) => p.$eval('[data-bag-count]', (e) => e.textContent);

// ---------- home (live 3D) ----------
const p = await page();
await p.goto(`${BASE}/?3d=1`, { waitUntil: 'load', timeout: 60000 });
await p.waitForFunction(() => document.documentElement.classList.contains('has3d'), { timeout: 60000 }).catch(() => {});
ok(await p.evaluate(() => document.documentElement.classList.contains('has3d')), 'hero shoe loads and the 3D canvas takes over');
const topLayer = () => p.evaluate(() => document.querySelector('[data-world] i.top').style.background);

// piece: the room turns grey and the promises follow the shoe's turns
const pc = await p.evaluate(() => { const el = document.getElementById('piece'); return { top: el.offsetTop, h: el.offsetHeight }; });
await p.evaluate((y) => scrollTo(0, y), pc.top + (pc.h - 860) * 0.5);
await wait(700);
ok(/220, 221, 223/.test(await topLayer()), 'piece section sets the grey room');
ok((await p.$eval('[data-step].on', (e) => e.dataset.step)) === '1', 'second promise lights up halfway through');

// arc
await p.evaluate(() => { const e = document.getElementById('pieces'); scrollTo(0, e.offsetTop + e.offsetHeight / 2 - innerHeight / 2); });
await wait(800);
await p.click('[data-a-next]');
await wait(900);
ok((await p.$eval('[data-a-i]', (e) => e.textContent)) === '02', 'next arrow turns the arc to piece 02');
await p.click('[data-a-prev]');
await wait(900);
ok((await p.$eval('[data-a-name]', (e) => e.textContent)) === 'Knit runner', 'the arc starts on the hero shoe (Knit runner)');
for (let i = 0; i < 7 && (await p.$eval('[data-a-name]', (e) => e.textContent)) !== 'Knit runner'; i++) { await p.click('[data-a-next]'); await wait(500); }
await p.click('[data-a-swatches] [data-sw="1"]');
await wait(900);
ok((await p.$eval('[data-a-label]', (e) => e.textContent)) === 'Blush' && (await p.evaluate(() => document.documentElement.dataset.ink)) === 'dark', 'colourway swatch switches the piece and the room');
await p.click('[data-a-swatches] [data-sw="0"]');
await wait(900);
ok((await p.$eval('[data-a-label]', (e) => e.textContent)) === 'Night', 'back to the Night colourway');
ok((await p.evaluate(() => document.documentElement.dataset.ink)) === 'light' && /52, 54, 58/.test(await topLayer()), 'Night colourway turns the room dark');
ok((await p.$eval('[data-a-ask]', (e) => e.href)).includes('Night'), 'WhatsApp ask names the colourway');

// wall: pick a pair off it
await p.evaluate(() => { const e = document.getElementById('wall'); scrollTo(0, e.offsetTop + 120); });
await wait(2500);
await p.evaluate(() => document.querySelector('[data-w-label="aj4-bred"]').click());
await wait(800);
ok(await p.$eval('[data-sheet]', (e) => !e.hidden && e.classList.contains('open')), 'tapping a pair on the wall opens its sheet');
ok((await p.$eval('[data-s-name]', (e) => e.textContent)) === 'Air Jordan 4' && (await p.$eval('[data-s-nick]', (e) => e.textContent)) === 'Bred', 'sheet shows the pair');
ok((await p.$eval('[data-s-chips]', (e) => e.textContent)).includes('Preorder'), 'preorder chip shows');
ok((await p.evaluate(() => document.documentElement.dataset.ink)) === 'light', 'the room takes the pair\'s dark tone');
await p.click('[data-s-add]');
ok((await p.$eval('[data-s-err]', (e) => e.textContent)).length > 0, 'add without a size asks for one');
await p.evaluate(() => [...document.querySelectorAll('[data-s-sizes] input')].find((x) => x.value === '43').click());
await p.click('[data-s-add]');
await wait(200);
ok((await count(p)) === '1', 'pair added to the bag (count 1)');
await p.click('[data-sheet-close]');
await wait(500);
ok(await p.$eval('[data-sheet]', (e) => e.hidden), 'sheet closes and the pair goes back');
ok((await p.evaluate(() => document.documentElement.dataset.ink)) === 'dark', 'room returns to paper');

// sideways: wheel and arrows move the wall
const firstX = () => p.$eval('[data-w-label="aj1-chicago"]', (e) => e.getBoundingClientRect().left);
const x0 = await firstX();
await p.click('[data-w-next]');
await wait(1500);
ok((await firstX()) < x0 - 100, 'wall arrow scrolls the wall sideways');
const wb = await p.$eval('[data-wall-drag]', (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await p.mouse.move(wb.x, wb.y);
await p.mouse.wheel({ deltaX: -2000 });
await wait(1500);
ok(Math.abs((await firstX()) - x0) < 4, 'sideways trackpad scroll moves it back');
// list view
await p.click('[data-view="list"]');
await wait(200);
ok(await p.$eval('[data-grid]', (e) => e.offsetHeight > 0), 'list view shows the grid');
ok(await p.$eval('[data-wall-drag]', (e) => e.offsetHeight === 0), 'list view hides the 3D wall');

// filters
const visible = () => p.$$eval('[data-card]', (els) => els.filter((e) => !e.hidden).length);
await p.click('[data-filter="run"]');
ok((await visible()) === 5, 'Run filter shows 5 pairs');
await p.click('[data-filter="preloved"]');
ok((await visible()) === 3, 'Pre-loved filter shows 3 pairs');
await p.click('[data-filter="all"]');
ok((await visible()) === 12, 'All shows 12');

// bag + checkout
await p.click('[data-open-bag]');
await wait(500);
ok(await p.$eval('#bag', (d) => d.open), 'bag drawer opens');
await p.click('#bag [data-q="1"]');
ok((await p.$eval('[data-b-total]', (e) => e.textContent)) === '₦420,000', 'quantity 2 → total ₦420,000');
await p.evaluate(() => { const f = document.querySelector('[data-checkout]'); f.elements.name.value = ''; });
await p.click('[data-checkout] [type=submit]');
ok((await p.$eval('[data-c-err]', (e) => e.textContent)).includes('name'), 'checkout asks for a name');
await p.type('[data-checkout] [name=name]', 'Tunde');
await p.evaluate(() => [...document.querySelectorAll('[data-checkout] [name=method]')].find((r) => /in Lagos/.test(r.value)).click());
ok(!(await p.$eval('[data-addr]', (e) => e.hidden)), 'address field appears for delivery');
await p.click('[data-checkout] [type=submit]');
ok((await p.$eval('[data-c-err]', (e) => e.textContent)).includes('address'), 'checkout asks for an address');
await p.type('[data-checkout] [name=address]', '12 Admiralty Way, Lekki');
await p.click('[data-checkout] [type=submit]');
await wait(300);
const msg = (await opened(p)).at(-1) || '';
ok(/Ref: MSW-ORD-\d{6}-[A-Z0-9]{4}/.test(msg), 'WhatsApp order has a reference');
ok(msg.includes('Air Jordan 4 "Bred" — size 43 × 2') && msg.includes('Total: ₦420,000') && msg.includes('Address: 12 Admiralty Way'), 'order message lists pair, total and address');
ok(msg.includes('PREORDER') && msg.includes('50% deposit'), 'order message flags the preorder deposit');

// requests
await p.evaluate(() => document.querySelector('[data-open-request="preorder"]').click());
await wait(300);
await p.click('#req-preorder [type=submit]');
ok((await p.$eval('#req-preorder [data-r-err]', (e) => e.textContent)).startsWith('Fill in'), 'preorder form checks required fields');
await p.type('#req-preorder [name=shoe]', 'Air Jordan 11 Concord');
await p.select('#req-preorder [name=size]', '44');
await p.click('#req-preorder [type=submit]');
await wait(200);
const pre = (await opened(p)).at(-1) || '';
ok(pre.includes('PREORDER REQUEST') && pre.includes('Name: Tunde') && pre.includes('Size: 44'), 'preorder request remembers the name and sends size');

// pending check after coming back
await p.evaluate(() => localStorage.setItem('msw-pending', JSON.stringify({ ref: 'MSW-ORD-261128-TEST', url: 'https://wa.me/1', kind: 'order', at: Date.now() - 6000 })));
await p.reload({ waitUntil: 'load' });
await wait(2200);
ok(await p.$eval('#pending', (d) => d.open), '"Did it send?" shows when they come back');
await p.click('[data-p-yes]');
await wait(300);
ok(await p.$eval('#thanks', (d) => d.open), 'thank-you shows with the ref');
ok((await count(p)) === '0', 'bag is cleared after a sent order');
ok(p.errors.length === 0, `home page has no JS errors ${p.errors.join(' | ')}`);

// ---------- product page ----------
const q = await page({ width: 390, height: 844, isMobile: true, hasTouch: true });
await q.goto(`${BASE}/p/aj1-chicago/`, { waitUntil: 'load' });
await wait(500);
ok((await q.$eval('h1', (e) => e.textContent)) === 'Air Jordan 1 High', 'product page has the pair name');
ok((await q.$eval('meta[property="og:image"]', (e) => e.content)).endsWith('/og/aj1-chicago.jpg'), 'product page has its own link preview');
await q.click('[data-pp-add]');
ok((await q.$eval('[data-pp-err]', (e) => e.textContent)).length > 0, 'product page asks for a size');
await q.evaluate(() => document.querySelector('[data-pp-sizes] input[value="42"]').click());
await q.click('[data-pp-add]');
ok((await count(q)) === '1', 'product page adds to the bag');
ok(q.errors.length === 0, `product page has no JS errors ${q.errors.join(' | ')}`);

// ---------- no 3D: posters float, the wall is a list, the arc still works ----------
const f = await page({ width: 390, height: 844, isMobile: true, hasTouch: true });
await f.goto(`${BASE}/?3d=0`, { waitUntil: 'load' });
await wait(500);
ok(await f.evaluate(() => document.documentElement.classList.contains('no3d')), 'fallback: no3d mode');
ok(await f.$eval('[data-grid]', (e) => e.offsetHeight > 0), 'fallback: pairs show as a list');
await f.evaluate(() => document.getElementById('pieces').scrollIntoView());
await f.click('[data-a-next]');
await wait(300);
ok((await f.$eval('[data-a-poster]', (e) => e.getAttribute('src'))).includes('/posters/dior'), 'fallback: arc arrows swap the poster');
ok(f.errors.length === 0, `fallback has no JS errors ${f.errors.join(' | ')}`);

const r = await page();
await r.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await r.goto(`${BASE}/`, { waitUntil: 'load' });
await wait(500);
ok(await r.evaluate(() => document.documentElement.classList.contains('no3d') && getComputedStyle(document.querySelector('[data-scene]')).opacity === '0'), 'reduced motion: no live 3D, still posters');

// ---------- 404 ----------
const n = await page();
const res = await n.goto(`${BASE}/404.html`, { waitUntil: 'load' });
ok(res.status() === 200 && (await n.$eval('h1', (e) => e.textContent)).includes('empty'), '404 page renders');

await browser.close();
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
