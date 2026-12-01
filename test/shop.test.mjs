import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  money, makeRef, waLink, addLine, setQty, removeLine, resolveLines, totals,
  matches, orderMessage, customMessage, preorderMessage, lineKey, minDate,
} from '../src/lib/shop.js';

const site = JSON.parse(readFileSync(new URL('../src/data/site.json', import.meta.url)));
const { products } = JSON.parse(readFileSync(new URL('../src/data/products.json', import.meta.url)));

test('money formats naira with thousands separators', () => {
  assert.equal(money(185000), '₦185,000');
  assert.equal(money(999.6), '₦1,000');
});

test('makeRef is stable for a given date and random source', () => {
  const ref = makeRef('ORD', new Date(2026, 10, 28), () => 0);
  assert.equal(ref, 'MSW-ORD-261128-AAAA');
  assert.match(makeRef('CUS'), /^MSW-CUS-\d{6}-[A-Z2-9]{4}$/);
});

test('waLink strips non-digits and encodes text', () => {
  assert.equal(waLink('+234 800 000 0000', 'a b&c'), 'https://wa.me/2348000000000?text=a%20b%26c');
});

test('bench: same pair and size merges, different size is a new line', () => {
  let b = addLine([], 'aj1-chicago', '42');
  b = addLine(b, 'aj1-chicago', '42');
  b = addLine(b, 'aj1-chicago', '43');
  assert.deepEqual(b, [{ id: 'aj1-chicago', size: '42', qty: 2 }, { id: 'aj1-chicago', size: '43', qty: 1 }]);
  b = setQty(b, lineKey('aj1-chicago', '42'), 0);
  assert.equal(b.length, 1);
  b = removeLine(b, lineKey('aj1-chicago', '43'));
  assert.equal(b.length, 0);
});

test('quantity is capped at 9', () => {
  const b = addLine([], 'x', '40', 20);
  assert.equal(b[0].qty, 9);
});

test('resolveLines drops products that no longer exist', () => {
  const r = resolveLines([{ id: 'gone', size: '40', qty: 1 }, { id: 'aj1-chicago', size: '42', qty: 1 }], products);
  assert.equal(r.length, 1);
});

test('totals separate preorder money', () => {
  const r = resolveLines([{ id: 'aj1-chicago', size: '42', qty: 1 }, { id: 'aj4-bred', size: '43', qty: 1 }], products);
  const t = totals(r);
  assert.equal(t.total, 185000 + 210000);
  assert.equal(t.preorder, 210000);
  assert.equal(t.count, 2);
});

test('filters', () => {
  const pre = products.find((p) => p.status === 'preorder');
  const used = products.find((p) => p.condition === 'preloved');
  assert.ok(matches(pre, 'preorder'));
  assert.ok(matches(used, 'preloved'));
  assert.ok(!matches(used, 'new'));
  assert.ok(matches(used, 'all'));
  const run = products.find((p) => p.category === 'run');
  assert.ok(matches(run, 'run'));
  assert.ok(!matches(run, 'court'));
});

test('order message lists items, total, preorder terms and address', () => {
  const r = resolveLines([{ id: 'aj1-chicago', size: '42', qty: 2 }, { id: 'aj4-bred', size: '43', qty: 1 }], products);
  const msg = orderMessage({ site, resolved: r, customer: { name: 'Tolu', method: 'Delivery in Lagos', address: '12 Allen Ave, Ikeja' }, ref: 'MSW-ORD-261128-AAAA' });
  assert.match(msg, /Ref: MSW-ORD-261128-AAAA/);
  assert.match(msg, /1\. Air Jordan 1 High "Chicago" — size 42 × 2 — ₦370,000 \(New\)/);
  assert.match(msg, /PREORDER/);
  assert.match(msg, /Total: ₦580,000/);
  assert.match(msg, /Address: 12 Allen Ave, Ikeja/);
  assert.match(msg, /deposit/);
});

test('custom and preorder messages skip empty optional fields', () => {
  const c = customMessage({ site, ref: 'R', f: { name: 'A', source: 'My own pair', shoe: '', size: '42', idea: 'Lagos skyline', colours: '', budget: '', date: '', method: 'Pickup' } });
  assert.ok(!c.includes('Colours:'));
  assert.match(c, /Idea: Lagos skyline/);
  const p = preorderMessage({ site, ref: 'R', f: { name: 'A', shoe: 'AJ11 Concord', size: '44', condition: 'New', budget: '', note: '' } });
  assert.match(p, /Terms: 50% deposit/);
  assert.ok(!p.includes('Budget:'));
});

test('minDate adds days', () => {
  assert.equal(minDate(7, new Date('2026-11-28T12:00:00Z')), '2026-12-05');
});
