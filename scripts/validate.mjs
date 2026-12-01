// Checks the owner-editable data before every build. Errors stop the build; warnings don't.
import { readFileSync, existsSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root)));
const site = read('src/data/site.json');
const { categories, products, pieces } = read('src/data/products.json');
const credits = read('src/data/credits.json');

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const pub = (p) => new URL(`public/${p}`, root);
const exists = (p) => existsSync(pub(p));
const HEX = /^#[0-9a-fA-F]{6}$/;
const INK = ['dark', 'light'];

// site
if (!/^234\d{10}$/.test(site.contact?.whatsapp ?? '')) err(`site.json contact.whatsapp must be 234 + 10 digits, got "${site.contact?.whatsapp}"`);
if (site.contact?.whatsapp === '2348000000000') warn('WhatsApp number is still the placeholder 2348000000000');
if (!/^https:\/\//.test(site.url)) err('site.json url must start with https://');
if (!site.delivery?.options?.length) err('site.json delivery.options is empty');
if (site.leads?.url && !site.leads?.token) err('site.json leads.url is set but leads.token is empty');
if (!site.leads?.url) warn('leads.url is empty: orders and requests are not logged (preview mode)');

// categories
const catIds = new Set();
for (const c of categories) {
  if (catIds.has(c.id)) err(`duplicate category id ${c.id}`);
  if (['all', 'new', 'preloved', 'custom', 'preorder'].includes(c.id)) err(`category id "${c.id}" clashes with a filter name`);
  catIds.add(c.id);
}

// products
const ids = new Set();
const COND = ['new', 'preloved', 'custom'];
const STATUS = ['in-stock', 'preorder'];
for (const p of products) {
  const at = `product ${p.id ?? '(no id)'}`;
  if (!/^[a-z0-9-]+$/.test(p.id ?? '')) err(`${at}: id must be lowercase letters, numbers and dashes`);
  if (ids.has(p.id)) err(`${at}: duplicate id`);
  ids.add(p.id);
  if (!catIds.has(p.category)) err(`${at}: unknown category "${p.category}"`);
  if (!COND.includes(p.condition)) err(`${at}: condition must be one of ${COND.join(', ')}`);
  if (!STATUS.includes(p.status)) err(`${at}: status must be one of ${STATUS.join(', ')}`);
  if (!(Number.isFinite(p.price) && p.price > 0)) err(`${at}: price must be a positive number`);
  if (!Array.isArray(p.sizes) || !p.sizes.length) err(`${at}: sizes is empty`);
  if (!HEX.test(p.tone?.bg ?? '')) err(`${at}: tone.bg must be a colour like "#E9D8D2"`);
  if (!INK.includes(p.tone?.ink)) err(`${at}: tone.ink must be "dark" (dark text on a pale colour) or "light"`);
  if (p.condition === 'preloved' && !p.grade) warn(`${at}: pre-loved pair has no grade (e.g. "9/10, original box")`);
  for (const sm of ['', '-sm']) {
    const img = p.image?.startsWith('poster:') ? `posters/${p.image.slice(7)}${sm}.webp` : `products/${p.image}${sm}.webp`;
    if (!exists(img)) err(`${at}: missing image public/${img} (run: python3 scripts/thumbs.py)`);
  }
}

// 3D pieces: desktop and phone GLBs, a credit, a poster per colourway, room colours
const MAX = 1.8 * 1024 * 1024;
const credited = new Set(credits.map((c) => c.model));
for (const s of pieces) {
  const at = `piece ${s.id}`;
  for (const glb of [`models/${s.model}.glb`, `models/${s.model}.m.glb`]) {
    if (!exists(glb)) err(`${at}: missing public/${glb}`);
    else if (statSync(pub(glb)).size > MAX) err(`${at}: ${glb} is over 1.8 MB; compress it (see docs/BUILD.md)`);
  }
  if (!credited.has(s.model)) err(`${at}: add a credits.json entry for "${s.model}"`);
  if (!Array.isArray(s.rot) || s.rot.length !== 3) err(`${at}: rot must be [x, y, z] in degrees`);
  if (!s.variants?.length) err(`${at}: needs at least one entry in variants`);
  for (const v of s.variants ?? []) {
    const poster = v.name ? `${s.model}-${v.name}` : s.model;
    if (!exists(`posters/${poster}.webp`)) err(`${at}: missing posters/${poster}.webp (npm run posters, then npm run images)`);
    if (!HEX.test(v.bg ?? '') || !INK.includes(v.ink)) err(`${at}: variant "${v.label}" needs bg "#RRGGBB" and ink dark|light`);
  }
}
const pieceIds = new Set(pieces.map((s) => s.id));
if (!pieceIds.has(site.hero?.piece)) err(`site.json hero.piece "${site.hero?.piece}" must be one of the pieces`);
for (const f of site.hero?.floaters ?? []) if (!pieceIds.has(f)) err(`site.json hero.floaters: "${f}" is not a piece`);
for (const c of credits) if (c.placeholder) warn(`3D model "${c.model}" is a placeholder (${c.license}); replace before launch`);

for (const w of warnings) console.warn(`⚠ ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`✗ ${e}`);
  console.error(`\n${errors.length} problem(s) in the data. Fix them and build again.`);
  process.exit(1);
}
console.log(`✓ data ok: ${products.length} pairs, ${categories.length} categories, ${pieces.length} 3D pieces`);
