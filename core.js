'use strict';
/* SplitEasy core: constants, utils, storage, split math, balances, merge/export.
   No dependencies. All data lives in this browser (IndexedDB). */

const CATS = {
  general: ['🧾', 'General'], food: ['🍽️', 'Food & dining'], groceries: ['🛒', 'Groceries'],
  invest: ['📈', 'Investment'], transport: ['🚕', 'Taxi & transport'], fuel: ['⛽', 'Fuel'],
  travel: ['✈️', 'Travel'], stay: ['🏨', 'Stay'], rent: ['🏠', 'Rent'], utilities: ['💡', 'Utilities'],
  internet: ['📶', 'Internet & phone'], fun: ['🎬', 'Entertainment'], shopping: ['🛍️', 'Shopping'],
  health: ['💊', 'Health'], home: ['🛋️', 'Home & furniture'], gifts: ['🎁', 'Gifts'], subs: ['🔁', 'Subscriptions'], other: ['⭐', 'Other'],
  payment: ['💸', 'Payment']
};
const CURS = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY', 'THB', 'MYR', 'IDR', 'LKR', 'NPR', 'BDT', 'CHF', 'NZD', 'ZAR'];

/* ---------- utils ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const now = () => Date.now();
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const x = parseFloat(v); return isFinite(x) ? x : 0; };
const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
const c2 = x => Math.round(+(x * 100).toFixed(4));            // money -> integer cents
const sum = a => a.reduce((s, x) => s + x, 0);
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const fmtDate = d => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = t => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function money(x, cur) {
  cur = cur || S.settings.base; x = r2(x) || 0;
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(x); }
  catch (e) { return cur + ' ' + x.toFixed(2); }
}

/* ---------- state ---------- */
function blank() {
  return {
    v: 1,
    settings: { base: 'INR', theme: 'auto', me: null, lastBackup: 0, rates: { USD: 85, EUR: 92, GBP: 108, AED: 23, SGD: 64 } },
    people: [], groups: [], expenses: [], activity: []
  };
}
let S = blank();
const touch = o => { o.updated = now(); return o; };
const people = () => S.people.filter(p => !p.deleted);
const P = id => S.people.find(p => p.id === id);
const pname = id => id === S.settings.me ? 'You' : ((P(id) || {}).name || 'Someone');
const pnameS = id => (P(id) || {}).name || 'Someone';
const exps = () => S.expenses.filter(e => !e.deleted);
const groups = () => S.groups.filter(g => !g.deleted);
const G = id => S.groups.find(g => g.id === id);
const gexps = gid => exps().filter(e => (e.groupId || null) === (gid || null));
const me = () => S.settings.me;

function log(verb, desc, amt, cur, gid) {
  S.activity.unshift({ id: uid(), ts: now(), by: me(), verb, desc, amt: amt || 0, cur: cur || '', gid: gid || null });
  if (S.activity.length > 500) S.activity.length = 500;
}

/* ---------- storage (IndexedDB, localStorage fallback) ---------- */
const DBN = 'spliteasy', KEY = 'state';
function idb() { return new Promise((res, rej) => { const r = indexedDB.open(DBN, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function idbGet(k) { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
async function idbSet(k, v) { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
async function load() {
  let d = null;
  try { d = await idbGet(KEY); } catch (e) { }
  if (!d) { try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { } }
  if (d) { const b = blank(); S = Object.assign(b, d); S.settings = Object.assign(b.settings, d.settings || {}); }
}
let saving = false, dirty = false, saveWarned = false;
async function flush() {
  try { await idbSet(KEY, JSON.parse(JSON.stringify(S))); }
  catch (e) {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e2) { if (!saveWarned) { saveWarned = true; alert('Could not save data in this browser (storage blocked or full). Please export a backup now.'); } }
  }
}
// Writes start immediately (no debounce) and are coalesced if one is already running.
async function save(quiet) { if (!quiet && typeof syncKick === 'function') syncKick(); dirty = true; if (saving) return; saving = true; while (dirty) { dirty = false; await flush(); } saving = false; }

/* ---------- split math ---------- */
// Largest-remainder allocation of integer cents by weights.
function allocate(totalC, weights) {
  const w = sum(weights);
  if (w <= 0) return weights.map(() => 0);
  const raw = weights.map(x => totalC * x / w), fl = raw.map(Math.floor);
  let rem = totalC - sum(fl);
  const order = raw.map((r, i) => [r - fl[i], i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; k < rem; k++) fl[order[k % order.length][1]]++;
  return fl;
}

// Net per person in base currency (positive = is owed money).
function netOf(list) {
  const n = {};
  for (const e of list) {
    const r = e.rate || 1;
    for (const p of e.payers) n[p.id] = (n[p.id] || 0) + p.amt * r;
    for (const o of e.owed) n[o.id] = (n[o.id] || 0) - o.amt * r;
  }
  for (const k in n) n[k] = r2(n[k]);
  return n;
}

// Raw pairwise debts: [{from,to,amt}] — "from owes to".
function pairwise(list) {
  const d = {};
  for (const e of list) {
    const r = e.rate || 1, tp = sum(e.payers.map(p => p.amt));
    if (!tp) continue;
    for (const o of e.owed) for (const p of e.payers) {
      if (o.id === p.id) continue;
      d[o.id] = d[o.id] || {}; d[o.id][p.id] = (d[o.id][p.id] || 0) + o.amt * r * p.amt / tp;
    }
  }
  const out = [], seen = new Set();
  for (const a in d) for (const b in d[a]) {
    const k = a < b ? a + '|' + b : b + '|' + a; if (seen.has(k)) continue; seen.add(k);
    const v = r2((d[a][b] || 0) - ((d[b] || {})[a] || 0));
    if (v > 0.004) out.push({ from: a, to: b, amt: v }); else if (v < -0.004) out.push({ from: b, to: a, amt: -v });
  }
  return out;
}

// Minimum-ish transfers from net balances (greedy).
function simplify(net) {
  const cr = [], db = [];
  for (const id in net) { const c = c2(net[id]); if (c > 0) cr.push([id, c]); else if (c < 0) db.push([id, -c]); }
  cr.sort((a, b) => b[1] - a[1]); db.sort((a, b) => b[1] - a[1]);
  const out = []; let i = 0, j = 0;
  while (i < cr.length && j < db.length) {
    const m = Math.min(cr[i][1], db[j][1]);
    out.push({ from: db[j][0], to: cr[i][0], amt: m / 100 });
    cr[i][1] -= m; db[j][1] -= m;
    if (!cr[i][1]) i++; if (!db[j][1]) j++;
  }
  return out;
}

function expTotal(e) { return e.pay ? sum(e.owed.map(o => o.amt)) : r2(sum(e.payers.map(p => p.amt))); }
function myNet(e) {
  const m = me(), r = e.rate || 1;
  return r2((sum(e.payers.filter(p => p.id === m).map(p => p.amt)) - sum(e.owed.filter(o => o.id === m).map(o => o.amt))) * r);
}
function involves(e, id) { return e.payers.some(p => p.id === id) || e.owed.some(o => o.id === id); }

/* ---------- recurring ---------- */
function addPeriod(ds, freq, anchor) {
  const [y, m, d] = ds.split('-').map(Number);
  let dt;
  if (freq === 'daily') dt = new Date(Date.UTC(y, m - 1, d + 1));
  else if (freq === 'weekly') dt = new Date(Date.UTC(y, m - 1, d + 7));
  else if (freq === 'yearly') { const dim = new Date(Date.UTC(y + 1, m, 0)).getUTCDate(); dt = new Date(Date.UTC(y + 1, m - 1, Math.min(anchor || d, dim))); }
  else { const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); dt = new Date(Date.UTC(y, m, Math.min(anchor || d, dim))); }
  return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
}
function processRecurring() {
  let changed = false; const t = today();
  for (const e of S.expenses.slice()) {
    if (e.deleted || !e.recurring) continue;
    let guard = 0;
    while (e.recurring.next <= t && guard++ < 400) {
      const copy = JSON.parse(JSON.stringify(e));
      copy.id = e.id + '@' + e.recurring.next; if (S.expenses.some(x => x.id === copy.id)) { e.recurring.next = addPeriod(e.recurring.next, e.recurring.freq, e.recurring.anchor); touch(e); changed = true; continue; }
      copy.date = e.recurring.next; copy.recurring = null; copy.recurFrom = e.id;
      copy.comments = []; copy.receipt = null; copy.created = now(); touch(copy);
      S.expenses.push(copy);
      log('added (recurring)', copy.desc, expTotal(copy), copy.cur, copy.groupId);
      e.recurring.next = addPeriod(e.recurring.next, e.recurring.freq, e.recurring.anchor);
      touch(e); changed = true;
    }
  }
  if (changed) save();
  return changed;
}

/* ---------- import / export / merge ---------- */
function mergeById(a, b) {
  const m = new Map(a.map(x => [x.id, x]));
  for (const y of b || []) { const x = m.get(y.id); if (!x || (y.updated || 0) > (x.updated || 0)) m.set(y.id, y); }
  return [...m.values()];
}
function bundle(gid) {
  let ps = S.people, gs = S.groups, es = S.expenses;
  if (gid) {
    const g = G(gid); gs = [g]; es = S.expenses.filter(e => e.groupId === gid);
    const ids = new Set(g.members); es.forEach(e => { e.payers.forEach(p => ids.add(p.id)); e.owed.forEach(o => ids.add(o.id)); });
    ps = S.people.filter(p => ids.has(p.id));
  }
  const clean = a => a.map(x => { const y = Object.assign({}, x); delete y.sp; return y; });
  return { app: 'spliteasy', v: 1, exported: now(), base: S.settings.base, rates: S.settings.rates, people: clean(ps), groups: clean(gs), expenses: clean(es), activity: clean(gid ? S.activity.filter(a => a.gid === gid) : S.activity) };
}
function applyImport(d, mode) {
  if (!d || d.app !== 'spliteasy') throw new Error('This is not a SplitEasy backup file.');
  ['people', 'groups', 'expenses', 'activity'].forEach(k => d[k] = (d[k] || []).map(x => Object.assign({}, x, { sp: 0 })));
  if (mode === 'replace') {
    const keep = S.settings.me;
    S.people = d.people || []; S.groups = d.groups || []; S.expenses = d.expenses || []; S.activity = d.activity || [];
    if (d.base) S.settings.base = d.base; if (d.rates) S.settings.rates = d.rates;
    if (!S.people.some(p => p.id === keep && !p.deleted)) S.settings.me = null;
  } else {
    const empty = exps().length === 0;
    if (!empty && d.base && d.base !== S.settings.base) throw new Error('Currency mismatch: file uses ' + d.base + ' but this app uses ' + S.settings.base + '.');
    if (empty && d.base) S.settings.base = d.base;
    S.people = mergeById(S.people, d.people); S.groups = mergeById(S.groups, d.groups); S.expenses = mergeById(S.expenses, d.expenses);
    S.activity = mergeById(S.activity, d.activity).sort((a, b) => b.ts - a.ts).slice(0, 500);
    S.settings.rates = Object.assign({}, d.rates || {}, S.settings.rates);
  }
  save();
}
function download(name, text, type) {
  const blob = new Blob([text], { type: type || 'application/octet-stream' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
async function shareFile(name, text) {
  try {
    const f = new File([text], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  download(name, text, 'application/json');
}
function csvEscape(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function exportCSV() {
  const rows = [['Date', 'Description', 'Group', 'Category', 'Currency', 'Amount', 'Rate to ' + S.settings.base, 'Paid by', 'Split among', 'Your net (' + S.settings.base + ')', 'Type', 'Notes']];
  exps().sort((a, b) => a.date < b.date ? -1 : 1).forEach(e => rows.push([
    e.date, e.desc, e.groupId && G(e.groupId) ? G(e.groupId).name : '', (CATS[e.cat] || CATS.general)[1], e.cur, expTotal(e), e.rate || 1,
    e.payers.map(p => pnameS(p.id) + ' ' + p.amt).join('; '), e.owed.map(o => pnameS(o.id) + ' ' + o.amt).join('; '), myNet(e), e.pay ? 'payment' : 'expense', e.notes || '']));
  download('spliteasy-expenses-' + today() + '.csv', rows.map(r => r.map(csvEscape).join(',')).join('\n'), 'text/csv');
}
