// Home page: the room colour, the arc and wall controls, the pair sheet, and starting the 3D.
// The DOM is the source of truth; the 3D scene (./3d/stage.js) follows it and reports drags/taps.
// Where 3D is off (no WebGL, Data Saver, 2G, reduced motion, very low memory) everything still
// works: posters float in place of the shoes and the wall shows as a list.
import { DATA, $, $$, byId, products, site, reducedMQ, addToBag, pickedSize, setHeaderFallback, esc } from './core.js';
import { matches, money, waLink, CONDITION } from '../lib/shop.js';
import { piecePoster, pad2 } from '../lib/media.js';

const { pieces } = DATA;
const root = document.documentElement;
const hdr = $('[data-hdr]');
const PAPER = { bg: '#EEEBE4', ink: 'dark' };
const PIECE_ROOM = { bg: '#DCDDDF', ink: 'dark' }; // the cool grey the shoe turns over in
const heroPiece = pieces.find((p) => p.id === site.hero.piece);
const mod = (i, n) => ((i % n) + n) % n;
let stage = null;

// ---------- the room colour (two layers cross-fade; nothing animates background-color) ----------
const worldEl = $('[data-world]');
const layers = $$('i', worldEl);
let top = 0, worldBg = PAPER.bg;
layers[0].style.background = PAPER.bg;
layers[0].classList.add('top');
function setWorld({ bg, ink }) {
  root.dataset.ink = ink;
  hdr.style.setProperty('--hdr-bg', bg);
  setHeaderFallback(ink === 'light' ? 'dark' : 'light');
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = bg;
  if (bg === worldBg) return;
  worldEl.style.backgroundColor = worldBg; // what shows if a fade is interrupted
  const next = layers[top ^ 1], cur = layers[top];
  next.classList.remove('fade', 'show');
  next.style.background = bg;
  cur.classList.remove('top');
  next.classList.add('top');
  void next.offsetWidth;
  next.classList.add('fade', 'show');
  top ^= 1;
  worldBg = bg;
}

const heroIndex = Math.max(0, pieces.indexOf(heroPiece));
const state = { sec: 'hero', arc: heroIndex, arcVar: pieces.map(() => 0), focus: null };
function worldNow() {
  if (state.sec === 'piece') return PIECE_ROOM;
  if (state.sec === 'arc') return pieces[state.arc].variants[state.arcVar[state.arc]];
  if (state.sec === 'wall' && state.focus) return byId.get(state.focus).tone;
  return PAPER;
}
const syncWorld = () => setWorld(worldNow());
const secIO = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) state.sec = e.target.dataset.worldSec;
  syncWorld();
}, { rootMargin: '-50% 0px -50% 0px' });
$$('[data-world-sec]').forEach((s) => secIO.observe(s));
syncWorld();

// ---------- header turns solid once you scroll ----------
const onScrollHdr = () => hdr.toggleAttribute('data-solid', scrollY > 24);
addEventListener('scroll', onScrollHdr, { passive: true });
onScrollHdr();

// ---------- piece section: highlight the promise that matches the shoe's turn ----------
const pieceSec = $('#piece');
const steps = $$('[data-step]');
let stepQ = false, lastStep = 0;
function syncSteps() {
  stepQ = false;
  const r = pieceSec.getBoundingClientRect();
  const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
  const s = p < 0.3 ? 0 : p < 0.7 ? 1 : 2;
  if (s !== lastStep) { lastStep = s; steps.forEach((el, i) => el.classList.toggle('on', i === s)); }
}
addEventListener('scroll', () => { if (!stepQ) { stepQ = true; requestAnimationFrame(syncSteps); } }, { passive: true });

// ---------- the arc ----------
const A = {
  i: $('[data-a-i]'), name: $('[data-a-name]'), label: $('[data-a-label]'), sw: $('[data-a-swatches]'),
  ask: $('[data-a-ask]'), poster: $('[data-a-poster]'),
};
function renderArc(i) {
  state.arc = i;
  const p = pieces[i], vi = state.arcVar[i], v = p.variants[vi];
  A.i.textContent = pad2(i + 1);
  A.name.textContent = p.name;
  A.label.textContent = v.label;
  A.ask.href = waLink(site.contact.whatsapp, `Hi Mike's Sneaks, I like the ${p.name}${p.variants.length > 1 ? ` (${v.label})` : ''} on your site. Can you find me a pair?`);
  A.sw.innerHTML = p.variants.length > 1
    ? p.variants.map((x, k) => `<button type="button" data-sw="${k}" aria-pressed="${k === vi}" aria-label="${esc(x.label)}" style="--c:${x.bg}"></button>`).join('')
    : '';
  A.sw.hidden = p.variants.length < 2;
  if (!stage) { A.poster.src = piecePoster(p, v); A.poster.alt = `${p.name}, display piece`; }
  if (state.sec === 'arc') syncWorld();
}
function arcStep(d) { stage ? stage.arcStep(d) : renderArc(mod(state.arc + d, pieces.length)); }
$('[data-a-prev]').addEventListener('click', () => arcStep(-1));
$('[data-a-next]').addEventListener('click', () => arcStep(1));
A.sw.addEventListener('click', (e) => {
  const b = e.target.closest('[data-sw]');
  if (!b) return;
  const i = state.arc, k = Number(b.dataset.sw);
  state.arcVar[i] = k;
  stage?.arcVariant(i, pieces[i].variants[k].name);
  renderArc(i);
});
document.addEventListener('keydown', (e) => {
  if (state.sec !== 'arc' || e.altKey || e.metaKey || e.ctrlKey || document.querySelector('dialog[open]')) return;
  if (e.target.closest('input, textarea, select')) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); arcStep(-1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); arcStep(1); }
});
// swipe on the poster where 3D is off
{
  let x0 = null;
  const el = $('[data-arc-drag]');
  el.addEventListener('pointerdown', (e) => { if (!stage) x0 = e.clientX; });
  el.addEventListener('pointerup', (e) => { if (x0 !== null && Math.abs(e.clientX - x0) > 40) arcStep(e.clientX < x0 ? 1 : -1); x0 = null; });
}
renderArc(heroIndex);

// ---------- the wall: filters, wall/list, the pair sheet ----------
const cards = $$('[data-card]');
const result = $('[data-result]');
const empty = $('[data-empty]');
let filter = 'all';
function applyFilter() {
  const ids = products.filter((p) => matches(p, filter)).map((p) => p.id);
  const set = new Set(ids);
  cards.forEach((c) => { c.hidden = !set.has(c.dataset.card); });
  result.textContent = `${ids.length} ${ids.length === 1 ? 'pair' : 'pairs'}`;
  empty.hidden = ids.length > 0;
  stage?.wallFilter(ids);
  if (state.focus && !set.has(state.focus)) closeSheet();
}
$$('[data-filter]').forEach((b) => b.addEventListener('click', () => {
  filter = b.dataset.filter;
  $$('[data-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  applyFilter();
}));
function setView(v) {
  root.classList.toggle('view-list', v === 'list');
  $$('[data-view]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.view === v)));
  if (v === 'list') closeSheet();
  stage?.wallShow(v === 'wall');
}
$$('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
$$('[data-w-label]').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.wLabel)));

const sheet = $('[data-sheet]');
const S = {
  brand: $('[data-s-brand]'), name: $('[data-s-name]'), nick: $('[data-s-nick]'), chips: $('[data-s-chips]'),
  blurb: $('[data-s-blurb]'), price: $('[data-s-price]'), sizes: $('[data-s-sizes]'), err: $('[data-s-err]'),
  add: $('[data-s-add]'), details: $('[data-s-details]'),
};
let sheetT, returnTo = null;
function openSheet(id) {
  const p = byId.get(id);
  if (!p) return;
  if (!state.focus) returnTo = document.activeElement;
  state.focus = id;
  stage?.wallFocus(id);
  S.brand.textContent = [p.brand, p.since].filter(Boolean).join(' · ');
  S.name.textContent = p.name;
  S.nick.textContent = p.nickname ?? '';
  const chips = [CONDITION[p.condition] + (p.grade ? ` · ${p.grade}` : '')];
  if (p.status === 'preorder') chips.push('Preorder');
  S.chips.innerHTML = chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('');
  S.blurb.textContent = p.blurb ?? '';
  S.price.textContent = money(p.price, site.currency) + (p.status === 'preorder' ? ` · ${site.preorder.deposit}` : '');
  S.sizes.innerHTML = '<legend class="caps">Size (EU)</legend>' + p.sizes.map((s) => `<label><input type="radio" name="s-size" value="${esc(s)}" /><span><b>${esc(s)}</b></span></label>`).join('');
  S.err.textContent = '';
  S.details.href = `/p/${p.id}/`;
  sheet.dataset.ink = p.tone.ink;
  clearTimeout(sheetT);
  sheet.hidden = false;
  requestAnimationFrame(() => sheet.classList.add('open'));
  sheet.focus({ preventScroll: true });
  syncWorld();
}
function closeSheet() {
  if (!state.focus) return;
  state.focus = null;
  stage?.wallFocus(null);
  sheet.classList.remove('open');
  sheetT = setTimeout(() => { sheet.hidden = true; }, 320);
  syncWorld();
  if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
}
$('[data-sheet-close]').addEventListener('click', closeSheet);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.focus && !document.querySelector('dialog[open]')) closeSheet(); });
S.add.addEventListener('click', () => {
  const size = pickedSize(S.sizes, S.err);
  if (size) addToBag(state.focus, size);
});
S.sizes.addEventListener('change', () => { S.err.textContent = ''; });
// leaving the wall puts the pair back
new IntersectionObserver(([e]) => { if (!e.isIntersecting) closeSheet(); }, { threshold: 0.25 }).observe($('#wall'));

// ---------- 3D or not ----------
const force = new URLSearchParams(location.search).get('3d');
function can3D() {
  if (force === '0') return false;
  if (force === '1') return true;
  if (reducedMQ.matches) return false;
  const c = navigator.connection;
  if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return false;
  if (navigator.deviceMemory && navigator.deviceMemory < 2) return false;
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}
function fallback() {
  stage = null;
  root.classList.remove('try3d', 'has3d');
  root.classList.add('no3d');
  setView('list');
  renderArc(state.arc);
}
if (can3D()) {
  root.classList.add('try3d');
  const phone = matchMedia('(max-width: 899px), (pointer: coarse)').matches;
  import('./3d/stage.js').then(({ start }) => {
    stage = start({
      canvas: $('[data-scene]'), phone, pieces, products,
      heroId: site.hero.piece, floaterIds: site.hero.floaters,
      onReady: () => root.classList.add('has3d'),
      onArc: (i) => renderArc(i),
      onWallPick: (id) => (id ? openSheet(id) : closeSheet()),
      onFail: fallback,
    });
    if (!stage) fallback();
  }).catch(fallback);
} else {
  fallback();
}
