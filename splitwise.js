'use strict';
/* Import Splitwise "Export as spreadsheet" CSV files.
   Format: Date,Description,Category,Cost,Currency,<one column per person>, each cell = paid - owed. */

let swi = null;
const SW_SYM = { '₹': 'INR', '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY' };

function parseCSV(t) {
  t = t.replace(/^\uFEFF/, ''); const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); f = ''; rows.push(row); row = []; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const swNum = s => parseFloat(String(s == null ? '' : s).replace(/[^0-9.\-]/g, '')) || 0;
const swHash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
function swCat(c) {
  c = (c || '').toLowerCase();
  const m = [[/payment|settle/, 'payment'], [/grocer/, 'groceries'], [/liquor|alcohol|\bbar\b|drink/, 'drinks'], [/dining|restaurant|food|meal|coffee|snack|lunch|dinner|breakfast/, 'food'],
    [/gas|fuel|petrol|diesel/, 'fuel'], [/taxi|cab|bus|train|metro|parking|transport|car\b|bicycle|auto/, 'transport'], [/hotel|lodging|stay|hostel/, 'stay'], [/plane|flight|travel|trip|vacation/, 'travel'],
    [/rent|mortgage|household|home|furniture|maintenance|cleaning|repair/, 'rent'], [/electric|water|utilit|heat|trash|gas bill/, 'utilities'], [/internet|phone|mobile|tv|broadband/, 'internet'],
    [/movie|music|game|sport|entertain|party|concert|fun/, 'fun'], [/cloth|shop|electronic|supplies|pet/, 'shopping'], [/medic|health|doctor|pharm/, 'health'], [/gift/, 'gifts'], [/subscr|insurance/, 'subs']];
  for (const [re, k] of m) if (re.test(c)) return k;
  return c && c !== 'general' ? 'other' : 'general';
}
function parseSW(text, fname) {
  const rows = parseCSV(text).filter(r => r.some(c => c.trim() !== ''));
  const hi = rows.findIndex(r => r.length >= 6 && /^date$/i.test(r[0].trim()) && /^cost$/i.test((r[3] || '').trim()) && /^currency$/i.test((r[4] || '').trim()));
  if (hi < 0) throw new Error('“' + fname + '” doesn’t look like a Splitwise export (expected columns Date, Description, Category, Cost, Currency, then one column per person).');
  const head = rows[hi].map(c => c.trim()), idx = [], cols = [];
  head.forEach((h, i) => { if (i >= 5 && h) { idx.push(i); cols.push(h); } });
  const out = []; let skipped = 0; const curs = new Set();
  for (const r of rows.slice(hi + 1)) {
    const desc = (r[1] || '').trim();
    if (/^total balance$/i.test(desc)) continue;
    let cur = (r[4] || '').trim(); cur = (SW_SYM[cur] || cur).toUpperCase(); const cost = swNum(r[3]);
    if (!(Math.abs(cost) > 0) || !cur || !(r[0] || '').trim()) { skipped++; continue; }
    curs.add(cur); out.push({ date: r[0].trim(), desc, cat: (r[2] || '').trim(), cost, cur, nets: idx.map(i => swNum(r[i])) });
  }
  const gname = fname.replace(/\.csv$/i, '').replace(/[_\- ]*(export(ed)?)?[_\- ]*\d{4}[-_]\d{2}[-_]\d{2}.*$/i, '').replace(/[_ ]*export(ed)?$/i, '').replace(/[_]+/g, ' ').trim() || 'Splitwise import';
  return { name: fname, gname, dest: 'group', cols, rows: out, skipped, curs: [...curs] };
}
function swYmd(y, m, d) { if (m < 1 || m > 12 || d < 1 || d > 31) return null; return y + '-' + pad(m) + '-' + pad(d); }
function swDate(s, fmt) {
  let m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/); if (m) return swYmd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) { let a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000; return fmt === 'dmy' ? swYmd(y, b, a) : swYmd(y, a, b); }
  const d = new Date(s); return isNaN(d) ? null : swYmd(d.getFullYear(), d.getMonth() + 1, d.getDate());
}
function swDetectFmt(files) {
  let dmy = false, mdy = false;
  files.forEach(f => f.rows.forEach(r => { const m = r.date.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/); if (m) { if (+m[1] > 12) dmy = true; if (+m[2] > 12) mdy = true; } }));
  return dmy && !mdy ? 'dmy' : 'mdy';
}

/* convert one parsed file into SplitEasy expenses (nets are paid - owed per person) */
function swBuild(pf, ctx) {
  const out = [], seen = {}; let skipped = pf.skipped, dups = 0, pays = 0;
  for (const r of pf.rows) {
    const date = swDate(r.date, ctx.fmt); if (!date) { skipped++; continue; }
    const ids = pf.cols.map(c => ctx.map[c]), nets = r.nets.map(x => c2(x)), costC = Math.abs(c2(r.cost));
    const pos = [], neg = []; nets.forEach((v, i) => { if (v > 0) pos.push(i); else if (v < 0) neg.push(i); });
    if (!pos.length || !neg.length) { skipped++; continue; }                     // nobody owes anybody: no balance effect
    let payers, owed, pay = false;
    if ((/^payment$/i.test(r.cat) || /^payment$/i.test(r.desc)) && pos.length === 1 && neg.length === 1) {
      pay = true; const a = Math.min(nets[pos[0]], -nets[neg[0]]);
      payers = [{ id: ids[pos[0]], amt: a / 100 }]; owed = [{ id: ids[neg[0]], amt: a / 100 }];
    } else {
      const sp = sum(pos.map(i => nets[i])), tot = Math.max(costC, sp), al = allocate(tot, pos.map(i => nets[i])), o = {};
      pos.forEach((i, k) => o[i] = al[k] - nets[i]); neg.forEach(i => o[i] = -nets[i]);
      const so = sum(Object.values(o)); if (so !== tot) { const j = Object.keys(o).sort((a, b) => o[b] - o[a])[0]; o[j] += tot - so; }
      payers = pos.map((i, k) => ({ id: ids[i], amt: al[k] / 100 })).filter(p => p.amt > 0);
      owed = Object.keys(o).map(i => ({ id: ids[i], amt: o[i] / 100 })).filter(x => x.amt > 0);
    }
    const key = [pf.name, date, r.desc, r.cost, r.cur, r.nets.join(',')].join('|'); seen[key] = (seen[key] || 0) + 1;
    const id = 'sw_' + swHash(key + '#' + seen[key]);
    if (S.expenses.some(x => x.id === id)) { dups++; continue; }                  // already imported (or deleted by you)
    const tot = pay ? payers[0].amt : r2(sum(payers.map(p => p.amt)));
    const e = { id, groupId: ctx.gid, desc: pay ? 'Payment' : (r.desc || 'Expense'), amount: tot, cur: r.cur, rate: r.cur === ctx.base ? 1 : (ctx.rates[r.cur] || 1), date, cat: pay ? 'payment' : swCat(r.cat),
      payers, owed, pay, notes: pay ? 'Imported from Splitwise' : '', receipt: null, comments: [], created: now(), by: payers[0].id, recurring: null,
      split: pay ? null : { type: 'exact', sel: {}, vals: Object.assign(emptyVals(), { exact: Object.fromEntries(owed.map(x => [x.id, String(x.amt)])) }), items: [{ name: '', price: '', who: {} }], extra: '' } };
    if (pay) pays++; out.push(touch(e));
  }
  return { out, skipped, dups, pays };
}

/* ---------- dialog ---------- */
function openSW(files) {
  const names = [...new Set(files.flatMap(f => f.cols))], mine = pnameS(me()).toLowerCase();
  const map = {};
  names.forEach(n => { const l = n.toLowerCase(); map[n] = l === mine ? 'me' : ((people().find(p => p.name.toLowerCase() === l && p.id !== me()) || {}).id || 'new'); });
  const curs = [...new Set(files.flatMap(f => f.curs))], base = S.settings.base, foreign = curs.filter(c => c !== base);
  swi = { files, names, map, fmt: swDetectFmt(files), rates: Object.fromEntries(foreign.map(c => [c, S.settings.rates[c] || ''])), curs, foreign,
    canSwitch: exps().length === 0 && curs.length === 1 && curs[0] !== base, sw: true };
  showModal('Import from Splitwise', swHtml(), '<button class="btn wide" data-act="swRun">Import</button>');
}
function swHtml() {
  const d = swi, opt = (v, l, s) => `<option value="${esc(v)}" ${v === s ? 'selected' : ''}>${esc(l)}</option>`;
  let h = d.files.map((f, i) => `<div class="card"><b>${esc(f.name)}</b><div class="mut small">${f.rows.length} rows · ${f.cols.length} people · ${esc(f.curs.join(', ') || '—')}</div>
    <div class="fg r2"><div><label>Import as</label><select data-f="swf" data-i="${i}" data-k="dest">${opt('group', 'A group', f.dest)}${opt('none', 'No group (from a Friend page)', f.dest)}</select></div>
    <div><label>Group name</label><input data-f="swf" data-i="${i}" data-k="gname" value="${esc(f.gname)}" ${f.dest === 'none' ? 'disabled' : ''}></div></div></div>`).join('');
  h += `<div class="mut small">Tip: import <b>group</b> exports. A Friend export also contains group expenses, so importing both would double-count them.</div><h4>Who is who?</h4><div class="mut small">Match each Splitwise name to a person here. Choose <b>Me</b> for your own column.</div>`;
  h += d.names.map((n, i) => `<div class="prow"><span class="grow">${esc(n)}</span><select class="w140" data-f="swmap" data-i="${i}">${opt('me', '👤 Me (' + pnameS(me()) + ')', d.map[n])}${people().filter(p => p.id !== me()).map(p => opt(p.id, p.name, d.map[n])).join('')}${opt('new', '➕ New person “' + n + '”', d.map[n])}</select></div>`).join('');
  h += `<h4>Dates</h4><div class="fg"><select data-f="swopt" data-k="fmt">${opt('mdy', 'Month/Day/Year (e.g. 7/31/18)', d.fmt)}${opt('dmy', 'Day/Month/Year (e.g. 31/7/18)', d.fmt)}</select><div class="mut small">Dates like 2024-03-15 work either way.</div></div>`;
  if (d.canSwitch) h += `<label class="chk"><input type="checkbox" data-f="swopt" data-k="switch" ${d.sw ? 'checked' : ''}> Use ${esc(d.curs[0])} as my main currency</label>`;
  if (d.foreign.length && !(d.canSwitch && d.sw)) h += `<h4>Currency rates</h4><div class="mut small">These expenses use other currencies. How many ${esc(S.settings.base)} is 1 unit worth?</div>` + d.foreign.map(c => `<div class="line"><span>1 ${esc(c)} =</span><span class="grow"></span><input class="rate" type="number" step="any" data-f="swrate" data-c="${esc(c)}" value="${esc(d.rates[c])}" placeholder="rate"><span>${esc(S.settings.base)}</span></div>`).join('');
  return h;
}
async function swRead(fileList) {
  const files = [], errs = [];
  for (const f of fileList) { try { files.push(parseSW(await f.text(), f.name)); } catch (e) { errs.push(e.message); } }
  if (errs.length) alert(errs.join('\n\n'));
  if (files.length) openSW(files);
}
function swRun() {
  setErr(''); const d = swi, base = S.settings.base;
  const meCols = d.names.filter(n => d.map[n] === 'me'); if (meCols.length !== 1) return setErr('Choose exactly one name as “Me”.');
  const used = {}; for (const n of d.names) { const v = d.map[n]; if (v !== 'new' && v !== 'me') { if (used[v]) return setErr('Two names are matched to ' + pnameS(v) + '.'); used[v] = 1; } }
  const switching = d.canSwitch && d.sw;
  if (!switching) for (const c of d.foreign) if (!(num(d.rates[c]) > 0)) return setErr('Enter the rate for ' + c + '.');
  if (switching) { S.settings.base = d.curs[0]; S.settings.rates = {}; }
  const ids = {}; // splitwise name -> person id
  for (const n of d.names) {
    const v = d.map[n];
    if (v === 'me') ids[n] = me(); else if (v === 'new') { let p = people().find(x => x.name.toLowerCase() === n.toLowerCase()); if (!p) { p = touch({ id: uid(), name: n }); S.people.push(p); } ids[n] = p.id; } else ids[n] = v;
  }
  const rates = {}; if (!switching) d.foreign.forEach(c => { rates[c] = num(d.rates[c]); S.settings.rates[c] = rates[c]; });
  let added = 0, skipped = 0, dups = 0, pays = 0, lastG = null;
  for (const f of d.files) {
    let gid = null;
    if (f.dest === 'group') {
      const name = f.gname.trim() || 'Splitwise import', members = [...new Set(f.cols.map(c => ids[c]).concat([me()]))];
      let g = groups().find(x => x.name.toLowerCase() === name.toLowerCase());
      if (g) { g.members = [...new Set(g.members.concat(members))]; touch(g); } else { g = touch({ id: uid(), name, emoji: '📥', members, simplify: true, created: now() }); S.groups.push(g); }
      gid = g.id; lastG = g.id;
    }
    const r = swBuild(f, { fmt: d.fmt, map: ids, rates, base: S.settings.base, gid });
    r.out.forEach(e => S.expenses.push(e)); added += r.out.length; skipped += r.skipped; dups += r.dups; pays += r.pays;
    if (r.out.length) log('imported from Splitwise', f.gname || f.name, 0, '', gid);
  }
  save(); closeModal(); swi = null;
  if (lastG) location.hash = '#/group/' + lastG; render();
  toast(`Imported ${added} entries${pays ? ' (' + pays + ' payments)' : ''}${dups ? ', ' + dups + ' already there' : ''}${skipped ? ', ' + skipped + ' skipped' : ''}`);
}
Object.assign(ACT, { swPick() { $('#swFile').click(); }, swRun });
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'swFile') { if (t.files.length) swRead([...t.files]).then(() => { t.value = ''; }); return; }
  if (!swi) return; const f = t.dataset.f;
  if (f === 'swf') { swi.files[+t.dataset.i][t.dataset.k] = t.value; if (t.dataset.k === 'dest') $('.sh-b').innerHTML = swHtml(); }
  else if (f === 'swmap') swi.map[swi.names[+t.dataset.i]] = t.value;
  else if (f === 'swopt') { if (t.dataset.k === 'fmt') swi.fmt = t.value; else { swi.sw = t.checked; $('.sh-b').innerHTML = swHtml(); } }
});
document.addEventListener('input', ev => {
  const t = ev.target; if (!swi) return;
  if (t.dataset.f === 'swrate') swi.rates[t.dataset.c] = t.value;
  else if (t.dataset.f === 'swf' && t.dataset.k === 'gname') swi.files[+t.dataset.i].gname = t.value;
});
function swCard() {
  return `<div class="card"><h3>Import from Splitwise</h3><div class="mut small">On the Splitwise website open a group, use its menu and choose <b>Export as spreadsheet</b> (the mobile app may not offer this). Select one or more of the downloaded .csv files here. Balances, payments, dates and categories carry over; re-importing the same file won’t create duplicates.</div>
  <div class="btns"><button class="btn" data-act="swPick">Choose Splitwise CSV file(s)</button></div><input type="file" id="swFile" accept=".csv,text/csv" multiple hidden></div>`;
}
