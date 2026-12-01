// Runs docs/leads/Code.gs against small fakes of the Google services it uses.
// This checks the script's logic (rows, duplicates, token, PDFs, emails, summary); it can't prove
// the real Google services behave the same, so still run testOrder() once after deploying.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../docs/leads/Code.gs', import.meta.url), 'utf8');

function google() {
  const mail = [], files = [], triggers = [];
  const chain = (extra = {}) => new Proxy(extra, { get: (t, k) => (k in t ? t[k] : () => chain()) });
  function makeSheet(name) {
    const rows = [];
    return {
      name, rows,
      appendRow: (r) => rows.push([...r]),
      getLastRow: () => rows.length,
      getMaxRows: () => 1000,
      setFrozenRows() {},
      getRange: (r, c, nr = 1, nc = 1) => chain({
        getValues: () => rows.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)),
      }),
    };
  }
  const sheets = new Map();
  const ss = {
    getSheetByName: (n) => sheets.get(n) ?? null,
    insertSheet: (n) => { const s = makeSheet(n); sheets.set(n, s); return s; },
    getSheets: () => [...sheets.values()],
    deleteSheet: (s) => sheets.delete(s.name),
    getUrl: () => 'https://docs.google.com/spreadsheets/d/test',
  };
  const folder = { createFile: (blob) => { const f = { blob, getUrl: () => `https://drive.google.com/file/${files.length}`, getAs: () => blob }; files.push(f); return f; } };
  const pad = (n) => String(n).padStart(2, '0');
  const ctx = {
    console: { log() {}, error() {} },
    SpreadsheetApp: { getActive: () => ss, newDataValidation: () => chain({ build: () => ({}) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    HtmlService: { createHtmlOutput: (html) => ({ getBlob: () => ({ getAs: () => ({ html, setName(n) { this.name = n; return this; } }) }) }) },
    DriveApp: { getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => folder },
    MailApp: { sendEmail: (to, subject, body, opts) => mail.push({ to, subject, body, opts }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'mike@example.com' }) },
    ContentService: { createTextOutput: (s) => ({ getContent: () => s, setMimeType() { return this; } }), MimeType: { JSON: 'json', TEXT: 'text' } },
    Utilities: {
      formatDate: (d, tz, f) => f === 'yyyy-MM-dd' ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
        : f === 'yyMMdd' ? `${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}` : d.toISOString(),
    },
    ScriptApp: {
      getProjectTriggers: () => triggers, deleteTrigger() {},
      newTrigger: (fn) => { const b = new Proxy({}, { get: (t, k) => (k === 'create' ? () => triggers.push(fn) : () => b) }); return b; },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).getContent());
  return { ctx, sheets, mail, files, triggers, post };
}

const TOKEN = 'change-me-to-a-long-random-string';
const order = (ref = 'MSW-ORD-261128-K3F9') => ({
  token: TOKEN, type: 'order', ref, page: '/', at: new Date().toISOString(),
  data: { name: 'Ada', method: 'Delivery', address: '12 Admiralty Way, Lekki', note: '', total: 420000,
    items: [{ id: 'aj4-bred', name: 'Air Jordan 4 "Bred"', size: '43', qty: 2, price: 210000 }] },
});

test('setup makes the three tabs and the daily trigger', () => {
  const g = google();
  g.ctx.setup();
  assert.deepEqual([...g.sheets.keys()], ['Orders', 'Preorders', 'Custom requests']);
  assert.equal(g.sheets.get('Orders').rows[0][1], 'Ref');
  assert.deepEqual(g.triggers, ['dailySummary']);
});

test('an order becomes a row, an invoice PDF and an email', () => {
  const g = google();
  assert.deepEqual(g.post(order()), { ok: true });
  const [head, row] = g.sheets.get('Orders').rows;
  const col = (label) => row[head.indexOf(label)];
  assert.equal(col('Ref'), 'MSW-ORD-261128-K3F9');
  assert.equal(col('Status'), 'New');
  assert.equal(col('Name'), 'Ada');
  assert.equal(col('Items'), '2 × Air Jordan 4 "Bred" (EU 43) ₦420,000');
  assert.equal(col('Pairs'), 2);
  assert.equal(col('Total'), 420000);
  assert.match(col('Invoice PDF'), /^https:\/\/drive/);
  assert.equal(g.files.length, 1);
  assert.match(g.files[0].blob.html, /INVOICE/);
  assert.match(g.files[0].blob.html, /12 Admiralty Way/);
  assert.equal(g.mail.length, 1);
  assert.match(g.mail[0].subject, /order MSW-ORD-261128-K3F9 · ₦420,000/);
  assert.equal(g.mail[0].opts.attachments.length, 1);
});

test('the same ref twice is stored once', () => {
  const g = google();
  g.post(order());
  assert.deepEqual(g.post(order()), { ok: true, duplicate: true });
  assert.equal(g.sheets.get('Orders').rows.length, 2); // header + one
  assert.equal(g.mail.length, 1);
});

test('wrong token, unknown type, bad ref and bad JSON are refused', () => {
  const g = google();
  assert.equal(g.post({ ...order(), token: 'nope' }).error, 'bad token');
  assert.equal(g.post({ ...order(), type: 'refund' }).error, 'unknown type');
  assert.equal(g.post({ ...order(), ref: '=HYPERLINK("x")' }).error, 'bad ref');
  assert.equal(g.post('{not json').error, 'bad json');
  assert.equal(g.sheets.size, 0);
});

test('requests: fields land in their columns, extras in Other, formulas are defused', () => {
  const g = google();
  assert.deepEqual(g.post({ token: TOKEN, type: 'preorder', ref: 'MSW-PRE-261128-AB12', page: '/',
    data: { name: '=IMPORTXML("http://x")', shoe: 'AJ11 Concord', size: '44', condition: 'New', budget: '250000', note: 'by Dec', method: 'Pickup' } }), { ok: true });
  const [head, row] = g.sheets.get('Preorders').rows;
  assert.equal(row[head.indexOf('Name')], '\'=IMPORTXML("http://x")');
  assert.equal(row[head.indexOf('Shoe')], 'AJ11 Concord');
  assert.equal(row[head.indexOf('Other')], 'method: Pickup');
  assert.match(g.mail[0].subject, /preorder MSW-PRE-261128-AB12/);

  g.post({ token: TOKEN, type: 'custom', ref: 'MSW-CUS-261128-ZZ99', page: '/',
    data: { name: 'Tobi', source: 'My own pair', shoe: 'AF1', size: '42', idea: 'Lagos skyline', colours: 'black, gold', budget: '', date: '2026-12-20', method: 'Pickup' } });
  const [h2, r2] = g.sheets.get('Custom requests').rows;
  assert.equal(r2[h2.indexOf('Idea')], 'Lagos skyline');
  assert.equal(r2[h2.indexOf('Other')], '');
  assert.equal(g.files.length, 0, 'no invoice PDF for requests');
});

test('daily summary counts today and stays quiet on an empty day', () => {
  const g = google();
  g.ctx.dailySummary();
  assert.equal(g.mail.length, 0);
  g.post(order());
  g.post(order('MSW-ORD-261128-Q7Q7'));
  g.mail.length = 0;
  g.ctx.dailySummary();
  assert.equal(g.mail.length, 1);
  assert.match(g.mail[0].body, /2 new today\. Orders total: ₦840,000/);
});