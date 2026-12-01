// Pure shop logic: no DOM, so it can be unit-tested with `node --test`.

/** @param {number} n @param {string} cur */
export function money(n, cur = '₦') {
  return cur + Math.round(n).toLocaleString('en-NG');
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Reference like MSW-ORD-261128-K3F9. kind: ORD | CUS | PRE */
export function makeRef(kind, date = new Date(), rand = Math.random) {
  const p = (x) => String(x).padStart(2, '0');
  const ymd = `${String(date.getFullYear()).slice(2)}${p(date.getMonth() + 1)}${p(date.getDate())}`;
  let code = '';
  for (let i = 0; i < 4; i++) code += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  return `MSW-${kind}-${ymd}-${code}`;
}

/** wa.me link. number: digits only, international format (234...). */
export function waLink(number, text) {
  return `https://wa.me/${String(number).replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

// ---------- bench (cart) ----------
export const lineKey = (id, size) => `${id}::${size}`;

/** @typedef {{id:string,size:string,qty:number}} Line */
/** @param {Line[]} lines */
export function addLine(lines, id, size, qty = 1) {
  const k = lineKey(id, size);
  const found = lines.find((l) => lineKey(l.id, l.size) === k);
  if (found) return lines.map((l) => (l === found ? { ...l, qty: Math.min(l.qty + qty, 9) } : l));
  return [...lines, { id, size, qty: Math.min(qty, 9) }];
}
export function setQty(lines, key, qty) {
  if (qty <= 0) return lines.filter((l) => lineKey(l.id, l.size) !== key);
  return lines.map((l) => (lineKey(l.id, l.size) === key ? { ...l, qty: Math.min(qty, 9) } : l));
}
export const removeLine = (lines, key) => lines.filter((l) => lineKey(l.id, l.size) !== key);

/** Joins lines with product data, dropping lines whose product no longer exists. */
export function resolveLines(lines, products) {
  const byId = new Map(products.map((p) => [p.id, p]));
  return lines.filter((l) => byId.has(l.id)).map((l) => ({ ...l, product: byId.get(l.id) }));
}

/** Totals. Preorder lines count toward the total but are flagged so the message can say "deposit". */
export function totals(resolved) {
  let total = 0, preorder = 0, count = 0;
  for (const l of resolved) {
    const t = l.product.price * l.qty;
    total += t; count += l.qty;
    if (l.product.status === 'preorder') preorder += t;
  }
  return { total, preorder, inStock: total - preorder, count };
}

export const CONDITION = { new: 'New', preloved: 'Pre-loved', custom: 'Custom' };

export function productLabel(p) {
  return p.nickname ? `${p.name} "${p.nickname}"` : p.name;
}

/** Does a product match a filter chip? filter: all | new | preloved | custom | preorder | a category id */
export function matches(p, filter) {
  if (!filter || filter === 'all') return true;
  if (filter === 'preorder') return p.status === 'preorder';
  if (filter in CONDITION) return p.condition === filter;
  return p.category === filter;
}

// ---------- WhatsApp messages ----------
/**
 * @param {{site:any, resolved:any[], customer:{name:string, method:string, address?:string, note?:string}, ref:string}} o
 */
export function orderMessage({ site, resolved, customer, ref }) {
  const cur = site.currency;
  const t = totals(resolved);
  const rows = resolved.map((l, i) => {
    const p = l.product;
    const tags = [CONDITION[p.condition] ?? p.condition];
    if (p.status === 'preorder') tags.push('PREORDER');
    return `${i + 1}. ${productLabel(p)} — size ${l.size} × ${l.qty} — ${money(p.price * l.qty, cur)} (${tags.join(', ')})`;
  });
  const lines = [
    `*${site.name.toUpperCase()} — ORDER*`,
    `Ref: ${ref}`,
    '',
    `Name: ${customer.name}`,
    `Collection: ${customer.method}`,
  ];
  if (customer.address) lines.push(`Address: ${customer.address}`);
  lines.push('', ...rows, '', `Total: ${money(t.total, cur)}`);
  if (t.preorder > 0) lines.push(`Includes preorder items (${money(t.preorder, cur)}): ${site.preorder.deposit}.`);
  if (customer.note) lines.push('', `Note: ${customer.note}`);
  lines.push('', site.delivery.note);
  return lines.join('\n');
}

export function customMessage({ site, f, ref }) {
  const lines = [
    `*${site.name.toUpperCase()} — CUSTOM DESIGN REQUEST*`,
    `Ref: ${ref}`,
    '',
    `Name: ${f.name}`,
    `The pair: ${f.source}`,
    f.shoe ? `Shoe: ${f.shoe}` : '',
    `Size: ${f.size}`,
    `Idea: ${f.idea}`,
    f.colours ? `Colours: ${f.colours}` : '',
    f.budget ? `Budget: ${f.budget}` : '',
    f.date ? `Needed by: ${f.date}` : '',
    `Collection: ${f.method}`,
  ];
  return lines.filter((x) => x !== '').join('\n');
}

export function preorderMessage({ site, f, ref }) {
  const lines = [
    `*${site.name.toUpperCase()} — PREORDER REQUEST*`,
    `Ref: ${ref}`,
    '',
    `Name: ${f.name}`,
    `Shoe: ${f.shoe}`,
    `Size: ${f.size}`,
    `Condition: ${f.condition}`,
    f.budget ? `Budget: ${f.budget}` : '',
    f.note ? `Note: ${f.note}` : '',
    '',
    `Terms: ${site.preorder.deposit}, usually ${site.preorder.leadTime}. ${site.preorder.note}`,
  ];
  return lines.filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
}

export function enquiryMessage({ site, p, size }) {
  return `Hello ${site.name}, I'm asking about ${productLabel(p)}${size ? ` in size ${size}` : ''}. Is it available?`;
}

/** Earliest allowed "needed by" date for custom work, as YYYY-MM-DD. */
export function minDate(days, from = new Date()) {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
