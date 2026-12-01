// Shop UI shared by every page: bag drawer, WhatsApp checkout, requests, the "did it send?" check,
// header colour, reveal-on-scroll. Pure logic lives in src/lib/shop.js (unit tested).
import {
  money, makeRef, waLink, addLine, setQty, removeLine, resolveLines, totals, lineKey,
  orderMessage, customMessage, preorderMessage, productLabel, CONDITION,
} from '../lib/shop.js';
import { productImage } from '../lib/media.js';

export const DATA = JSON.parse(document.getElementById('ms-data').textContent);
export const { site, products } = DATA;
export const byId = new Map(products.map((p) => [p.id, p]));
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
export const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ---------- storage (localStorage can throw in private modes) ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const BAG = 'msw-bench'; // key kept from v1 so returning customers keep their bag
const PENDING = 'msw-pending';
const DETAILS = 'msw-details';

// ---------- leads (Google Sheets Apps Script). Preview mode when no url. ----------
function lead(type, ref, data) {
  if (!site.leads?.url) { console.info('[leads preview]', type, ref, data); return; }
  const body = JSON.stringify({ token: site.leads.token, type, ref, data, page: location.pathname, at: new Date().toISOString() });
  fetch(site.leads.url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, keepalive: true }).catch(() => {});
}

// ---------- toast ----------
const toastEl = $('[data-toast]');
let toastT;
export function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

// ---------- dialogs ----------
export function openDlg(d) { if (!d.open) d.showModal(); }
export function closeDlg(d) { if (d?.open) d.close(); }
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-close]');
  if (c) closeDlg(c.closest('dialog'));
});
$$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) closeDlg(d); }));

// ---------- bag ----------
let bag = store.get(BAG, []).filter((l) => byId.has(l.id));
const countEl = $('[data-bag-count]');
function saveBag() {
  store.set(BAG, bag);
  countEl.textContent = String(bag.reduce((a, l) => a + l.qty, 0));
}
saveBag();

const bagDlg = $('#bag');
function renderBag() {
  const resolved = resolveLines(bag, products);
  const full = resolved.length > 0;
  $('[data-b-empty]', bagDlg).hidden = full;
  $('[data-b-full]', bagDlg).hidden = !full;
  if (!full) return;
  $('[data-b-lines]', bagDlg).innerHTML = resolved.map((l) => {
    const p = l.product, k = lineKey(l.id, l.size);
    const tags = [CONDITION[p.condition]];
    if (p.status === 'preorder') tags.push('Preorder');
    return `<li class="line">
      <span class="ph" style="--tone:${esc(p.tone.bg)}"><img src="${productImage(p, true)}" alt="" width="70" height="50"></span>
      <div><div class="t">${esc(productLabel(p))}</div><div class="m">Size ${esc(l.size)} · ${tags.join(' · ')} · ${money(p.price, site.currency)}</div></div>
      <div class="qty" role="group" aria-label="Quantity">
        <button type="button" data-q="-1" data-k="${esc(k)}" aria-label="One less">−</button>
        <output>${l.qty}</output>
        <button type="button" data-q="1" data-k="${esc(k)}" aria-label="One more">+</button>
      </div>
      <button class="rm" type="button" data-rm="${esc(k)}">Remove</button>
    </li>`;
  }).join('');
  const t = totals(resolved);
  $('[data-b-total]', bagDlg).textContent = money(t.total, site.currency);
  $('[data-b-pre]', bagDlg).textContent = t.preorder > 0
    ? `Includes preorder pairs (${money(t.preorder, site.currency)}): ${site.preorder.deposit}, usually ${site.preorder.leadTime}.`
    : '';
}
bagDlg.addEventListener('click', (e) => {
  const q = e.target.closest('[data-q]');
  if (q) {
    const k = q.dataset.k;
    const line = bag.find((l) => lineKey(l.id, l.size) === k);
    if (line) { bag = setQty(bag, k, line.qty + Number(q.dataset.q)); saveBag(); renderBag(); }
  }
  const rm = e.target.closest('[data-rm]');
  if (rm) { bag = removeLine(bag, rm.dataset.rm); saveBag(); renderBag(); }
});
export function openBag() { renderBag(); fillDetails($('[data-checkout]')); openDlg(bagDlg); }
$$('[data-open-bag]').forEach((b) => b.addEventListener('click', openBag));

export function addToBag(id, size) {
  const p = byId.get(id);
  if (!p) return;
  bag = addLine(bag, id, size);
  saveBag();
  toast(`Added: ${productLabel(p)}, size ${size}`);
  const b = $('[data-open-bag]');
  if (!reducedMQ.matches && b?.animate) {
    b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.23,1,.32,1)' });
  }
}

/** Reads the checked size in a fieldset; shows the error if none. */
export function pickedSize(fieldset, errEl) {
  const v = fieldset.querySelector('input:checked')?.value;
  if (!v) {
    errEl.textContent = 'Pick your size first.';
    fieldset.querySelector('input')?.focus();
    return null;
  }
  errEl.textContent = '';
  return v;
}

// remember name/address between visits so repeat customers type less
function fillDetails(form) {
  const d = store.get(DETAILS, {});
  for (const k of ['name', 'address']) if (d[k] && form.elements[k] && !form.elements[k].value) form.elements[k].value = d[k];
}
function keepDetails(f) { store.set(DETAILS, { name: f.name, address: f.address || store.get(DETAILS, {}).address || '' }); }

const checkout = $('[data-checkout]');
(function wireAddress(form) {
  const addr = $('[data-addr]', form);
  const sync = () => { addr.hidden = !/delivery/i.test(form.elements.method.value); };
  form.addEventListener('change', sync);
  sync();
})(checkout);

function sendTo(url, pending) {
  store.set(PENDING, { ...pending, url, at: Date.now() });
  window.open(url, '_blank', 'noopener');
}

checkout.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(checkout));
  const err = $('[data-c-err]', checkout);
  const needsAddr = /delivery/i.test(f.method);
  if (!String(f.name).trim()) { err.textContent = 'Add your name so Mike knows who is ordering.'; checkout.elements.name.focus(); return; }
  if (needsAddr && !String(f.address || '').trim()) { err.textContent = 'Add a delivery address, or choose pickup.'; checkout.elements.address.focus(); return; }
  err.textContent = '';
  const resolved = resolveLines(bag, products);
  if (!resolved.length) return;
  const ref = makeRef('ORD');
  const customer = { name: String(f.name).trim(), method: f.method, address: needsAddr ? String(f.address).trim() : '', note: String(f.note || '').trim() };
  const url = waLink(site.contact.whatsapp, orderMessage({ site, resolved, customer, ref }));
  keepDetails(customer);items: resolved.map((l) => ({ id: l.id, name: l.product.nickname ? `${l.product.name} "${l.product.nickname}"` : l.product.name, size: l.size, qty: l.qty, price: l.product.price }))
  lead('order', ref, { ...customer, total: totals(resolved).total,  });
  sendTo(url, { ref, kind: 'order' });
  closeDlg(bagDlg);
});

// ---------- requests: custom + preorder ----------
const reqDlg = { custom: $('#req-custom'), preorder: $('#req-preorder') };
export function openRequest(kind, prefill = {}) {
  const d = reqDlg[kind];
  const form = $('form', d);
  fillDetails(form);
  for (const [k, v] of Object.entries(prefill)) if (form.elements[k]) form.elements[k].value = v;
  $('[data-r-err]', d).textContent = '';
  openDlg(d);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-open-request]');
  if (b) openRequest(b.dataset.openRequest, b.dataset.shoe ? { shoe: b.dataset.shoe } : {});
});
$$('form[data-request]').forEach((form) => {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const kind = form.dataset.request;
    const f = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));
    const err = $('[data-r-err]', form);
    const missing = [...form.querySelectorAll('[required]')].find((el) => !String(el.value).trim());
    if (missing) {
      const label = missing.closest('.field')?.querySelector('span')?.textContent || 'this field';
      err.textContent = `Fill in: ${label}.`;
      missing.focus();
      return;
    }
    err.textContent = '';
    const ref = makeRef(kind === 'custom' ? 'CUS' : 'PRE');
    const text = kind === 'custom' ? customMessage({ site, f, ref }) : preorderMessage({ site, f, ref });
    keepDetails({ name: f.name });
    lead(kind, ref, f);
    sendTo(waLink(site.contact.whatsapp, text), { ref, kind });
    closeDlg(form.closest('dialog'));
  });
});

// ---------- "did it send?" when they come back from WhatsApp ----------
const pendingDlg = $('#pending');
const thanksDlg = $('#thanks');
export function checkPending() {
  const p = store.get(PENDING, null);
  if (!p) return;
  const age = Date.now() - p.at;
  if (age > 12 * 3600e3) { store.del(PENDING); return; }
  if (age < 4000 || document.querySelector('dialog[open]')) return;
  $('[data-p-text]', pendingDlg).textContent = `We opened WhatsApp with your ${p.kind === 'order' ? 'order' : 'request'} (ref ${p.ref}). Did the message send?`;
  $('[data-p-retry]', pendingDlg).href = p.url;
  openDlg(pendingDlg);
}
const snooze = () => { const p = store.get(PENDING, null); if (p) store.set(PENDING, { ...p, at: Date.now() }); closeDlg(pendingDlg); };
$('[data-p-yes]', pendingDlg).addEventListener('click', () => {
  const p = store.get(PENDING, null);
  store.del(PENDING);
  if (p?.kind === 'order') { bag = []; saveBag(); }
  closeDlg(pendingDlg);
  $('[data-t-text]', thanksDlg).textContent = `Ref ${p?.ref ?? ''}. Mike will reply on WhatsApp to confirm.`;
  openDlg(thanksDlg);
});
$('[data-p-retry]', pendingDlg).addEventListener('click', snooze);
$('[data-p-later]', pendingDlg).addEventListener('click', snooze);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(checkPending, 600); });
setTimeout(checkPending, 1500);

// ---------- header colour follows the section under it ----------
// Sections with data-theme set it directly. Where none is under the header, the page can supply
// one (the home page passes the room colour's ink through setHeaderFallback).
const hdr = $('[data-hdr]');
const under = new Set();
let fallbackTheme = null;
export function syncHeader() {
  const el = [...under].at(-1);
  const theme = el ? el.dataset.theme : fallbackTheme;
  if (theme) hdr.dataset.theme = theme;
}
export function setHeaderFallback(theme) { fallbackTheme = theme; syncHeader(); }
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) en.isIntersecting ? under.add(en.target) : under.delete(en.target);
    syncHeader();
  }, { rootMargin: '-32px 0px -96% 0px' });
  $$('[data-theme]:not([data-hdr])').forEach((s) => io.observe(s));
}

// ---------- reveal on scroll ----------
if ('IntersectionObserver' in window && !reducedMQ.matches) {
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
  }, { rootMargin: '0px 0px -10% 0px' });
  $$('.rv').forEach((el) => io.observe(el));
} else {
  $$('.rv').forEach((el) => el.classList.add('in'));
}

export async function share(p) {
  const url = new URL(`/p/${p.id}/`, location.origin).href;
  const data = { title: `${productLabel(p)} | ${site.name}`, text: `${productLabel(p)}, ${money(p.price, site.currency)}`, url };
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(url); toast('Link copied'); }
  } catch {}
}
