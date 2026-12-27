'use strict';
/* SplitEasy forms & modals: expense, settle up, group, person, onboarding, event handling. */

let form = null, sf = null, gf = null, pf = null, toastUndo = null, toastT = null;
const EMOJIS = ['👥', '✈️', '🏖️', '🏠', '🏔️', '🍕', '🎉', '💼', '🚗', '❤️', '🎓', '🛒'];

/* ---------- modal / toast ---------- */
function showModal(title, body, footer) {
  $('#modal').innerHTML = `<div class="ov" data-act="ovClose"><div class="sheet"><div class="sh-h"><b>${esc(title)}</b><button class="ib" data-act="closeModal" aria-label="Close">✕</button></div><div class="sh-b">${body}</div>${footer ? `<div class="sh-f"><div id="ferr" class="err"></div>${footer}</div>` : ''}</div></div>`;
  document.body.classList.add('noscroll');
}
function closeModal() { $('#modal').innerHTML = ''; document.body.classList.remove('noscroll'); form = sf = gf = pf = null; }
function toast(msg, undo) {
  const t = $('#toast'); toastUndo = undo || null;
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-act="undo">Undo</button>' : ''}`; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 6000);
}
const setErr = m => { const e = $('#ferr'); if (e) e.textContent = m || ''; return false; };
function applyTheme() { document.documentElement.dataset.theme = S.settings.theme || 'auto'; }

/* ---------- expense form ---------- */
function poolIds(f) {
  const ids = f.groupId ? ((G(f.groupId) || {}).members || []) : people().map(p => p.id);
  return ids.slice().sort((a, b) => (b === me()) - (a === me()));
}
function emptyVals() { return { exact: {}, percent: {}, shares: {}, adjust: {} }; }
function newForm(o) {
  o = o || {};
  const f = { id: null, groupId: o.groupId || null, desc: '', amount: '', cur: S.settings.base, rate: '', date: today(), cat: 'general', multi: false, payer: me(), multiAmt: {},
    split: { type: 'equal', sel: {}, vals: emptyVals(), items: [{ name: '', price: '', who: {} }], extra: '' }, notes: '', receipt: null, repeat: '' };
  if (f.groupId) poolIds(f).forEach(id => f.split.sel[id] = true);
  else { f.split.sel[me()] = true; if (o.withId) f.split.sel[o.withId] = true; }
  f.split.items[0].who = Object.assign({}, f.split.sel);
  return f;
}
function formFromExpense(e) {
  const sp = e.split ? JSON.parse(JSON.stringify(e.split)) : { type: 'equal', sel: Object.fromEntries(e.owed.map(o => [o.id, true])), vals: emptyVals(), items: [{ name: '', price: '', who: {} }], extra: '' };
  sp.vals = Object.assign(emptyVals(), sp.vals || {});
  return { id: e.id, groupId: e.groupId || null, desc: e.desc, amount: String(expTotal(e)), cur: e.cur, rate: e.cur !== S.settings.base ? String(e.rate) : '', date: e.date, cat: e.cat,
    multi: e.payers.length > 1, payer: e.payers[0].id, multiAmt: Object.fromEntries(e.payers.map(p => [p.id, String(p.amt)])), split: sp, notes: e.notes || '', receipt: e.receipt || null,
    repeat: e.recurring ? e.recurring.freq : '' };
}
function openExpense(f) {
  form = f;
  showModal(f.id ? 'Edit expense' : 'Add expense', expenseFormHtml(f), '<button class="btn wide" data-act="saveExp">Save expense</button>');
  refreshSplit();
}
function renderForm() { const sb = $('.sh-b'), st = sb.scrollTop; sb.innerHTML = expenseFormHtml(form); sb.scrollTop = st; refreshSplit(); }

function expenseFormHtml(f) {
  const pool = poolIds(f), base = S.settings.base, sp = f.split, T = sp.type;
  const opts = (arr, sel) => arr.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const tabs = [['equal', 'Equally'], ['exact', 'Exact'], ['percent', '%'], ['shares', 'Shares'], ['adjust', 'Adjust'], ['items', 'Itemized']];
  let split = `<div class="tabs sm">${tabs.map(([k, l]) => `<button type="button" class="${T === k ? 'on' : ''}" data-act="splitType" data-t="${k}">${l}</button>`).join('')}</div>`;
  const row = (id, inner) => `<div class="prow">${avatar(id, 's')}<span class="grow">${esc(pname(id))}</span>${inner}</div>`;
  if (T === 'equal') split += pool.map(id => row(id, `<input type="checkbox" data-f="sel" data-id="${id}" ${sp.sel[id] ? 'checked' : ''}>`)).join('');
  else if (T === 'exact') split += pool.map(id => row(id, `<input class="sm" type="number" step="any" inputmode="decimal" placeholder="0.00" data-f="val" data-t="exact" data-id="${id}" value="${esc(sp.vals.exact[id] || '')}">`)).join('');
  else if (T === 'percent') split += pool.map(id => row(id, `<input class="sm" type="number" step="any" inputmode="decimal" placeholder="0" data-f="val" data-t="percent" data-id="${id}" value="${esc(sp.vals.percent[id] || '')}"><span>%</span>`)).join('');
  else if (T === 'shares') split += pool.map(id => row(id, `<input class="sm" type="number" step="any" inputmode="decimal" placeholder="0" data-f="val" data-t="shares" data-id="${id}" value="${esc(sp.vals.shares[id] == null ? '' : sp.vals.shares[id])}"><span>share(s)</span>`)).join('') + '<div class="mut small">e.g. 2 for someone who had double, 0 or empty for someone not involved.</div>';
  else if (T === 'adjust') split += '<div class="mut small">Tick who shares equally, then add extras (e.g. +200 for someone who ordered more, −100 for less).</div>' + pool.map(id => row(id, `<input type="checkbox" data-f="sel" data-id="${id}" ${sp.sel[id] ? 'checked' : ''}><input class="sm" type="number" step="any" inputmode="decimal" placeholder="± 0" data-f="val" data-t="adjust" data-id="${id}" value="${esc(sp.vals.adjust[id] || '')}">`)).join('');
  else if (T === 'items') {
    split += sp.items.map((it, i) => `<div class="item"><div class="r"><input data-f="itemName" data-i="${i}" placeholder="Item (e.g. Biryani)" value="${esc(it.name)}"><input class="sm" type="number" step="any" inputmode="decimal" placeholder="Price" data-f="itemPrice" data-i="${i}" value="${esc(it.price)}"><button type="button" class="ib" data-act="delItem" data-i="${i}" aria-label="Remove item">✕</button></div>
      <div class="chips">${pool.map(id => `<label class="chip"><input type="checkbox" data-f="itemWho" data-i="${i}" data-id="${id}" ${it.who[id] ? 'checked' : ''}><span>${esc(pname(id))}</span></label>`).join('')}</div></div>`).join('') +
      `<button type="button" class="btn sm alt" data-act="addItem">＋ Add item</button><div class="fg"><label>Tax / tip / service charge (shared in proportion)</label><input class="sm w" type="number" step="any" inputmode="decimal" placeholder="0.00" data-f="extra" value="${esc(sp.extra)}"></div>`;
  }
  const payer = !f.multi ? `<select data-f="payer">${opts(pool.map(id => [id, pname(id)]), f.payer)}</select>` :
    pool.map(id => row(id, `<input class="sm" type="number" step="any" inputmode="decimal" placeholder="0.00" data-f="multiAmt" data-id="${id}" value="${esc(f.multiAmt[id] || '')}">`)).join('');
  return `
  <div class="fg"><label>Group</label><select data-f="groupId"><option value="">No group — split with friends</option>${groups().map(g => `<option value="${g.id}" ${f.groupId === g.id ? 'selected' : ''}>${esc(g.emoji)} ${esc(g.name)}</option>`).join('')}</select></div>
  <div class="fg"><label>Description</label><input data-f="desc" value="${esc(f.desc)}" placeholder="e.g. Dinner at Thalassa" autocomplete="off"></div>
  <div class="fg r2"><div><label>Amount</label><input data-f="amount" type="number" step="any" inputmode="decimal" min="0" placeholder="0.00" value="${esc(f.amount)}" ${T === 'items' ? 'readonly' : ''}></div>
    <div><label>Currency</label><select data-f="cur">${(CURS.includes(f.cur) ? CURS : CURS.concat([f.cur])).map(c => `<option ${c === f.cur ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>
  ${f.cur !== base ? `<div class="fg"><label>Exchange rate: 1 ${esc(f.cur)} = ? ${esc(base)}</label><input data-f="rate" type="number" step="any" inputmode="decimal" value="${esc(f.rate)}" placeholder="e.g. 85"></div>` : ''}
  <div class="fg r2"><div><label>Date</label><input type="date" data-f="date" value="${esc(f.date)}"></div><div><label>Category</label><select data-f="cat">${opts(Object.entries(CATS).filter(([k]) => k !== 'payment').map(([k, v]) => [k, v[0] + ' ' + v[1]]), f.cat)}</select></div></div>
  <div class="fg"><label>Paid by</label>${payer}<label class="chk"><input type="checkbox" data-f="multi" ${f.multi ? 'checked' : ''}> Multiple payers</label></div>
  ${f.groupId ? '' : `<div class="between"><label>Split with</label><button type="button" class="btn sm alt" data-act="addPersonInline">＋ New person</button></div>`}
  <div class="fg"><label>Split</label>${split}<div id="splitStatus" class="status"></div><div id="preview" class="pills"></div></div>
  <div class="fg"><label>Notes</label><textarea data-f="notes" rows="2" placeholder="Optional">${esc(f.notes)}</textarea></div>
  <div class="fg r2"><div><label>Repeat</label><select data-f="repeat">${opts([['', 'Never'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']], f.repeat)}</select></div>
    <div><label>Receipt</label><label class="btn alt sm filebtn">${f.receipt ? 'Replace' : '📎 Attach'}<input type="file" accept="image/*" data-f="receipt" hidden></label></div></div>
  ${f.receipt ? `<div class="rcpt"><img src="${f.receipt}" alt="Receipt"><button type="button" class="btn sm danger" data-act="rmReceipt">Remove</button></div>` : ''}`;
}

/* ---------- split computation ---------- */
function computeSplit(f) {
  const pool = poolIds(f), sp = f.split, T = sp.type; let total, owed = [];
  if (T === 'items') {
    const sub = {}; let itemsC = 0;
    for (const it of sp.items) {
      const pc = c2(num(it.price)); if (!pc) continue;
      const who = pool.filter(id => it.who[id]); if (!who.length) return { error: 'Choose who shared "' + (it.name || 'an item') + '"' };
      const al = allocate(pc, who.map(() => 1)); who.forEach((id, k) => sub[id] = (sub[id] || 0) + al[k]); itemsC += pc;
    }
    if (!itemsC) return { error: 'Add at least one item with a price' };
    const exC = c2(num(sp.extra)), ids = Object.keys(sub), ex = allocate(exC, ids.map(id => sub[id]));
    return { total: (itemsC + exC) / 100, owed: ids.map((id, k) => ({ id, amt: (sub[id] + ex[k]) / 100 })) };
  }
  total = num(f.amount); if (!(total > 0)) return { error: 'Enter an amount greater than 0' };
  const tc = c2(total), v = sp.vals;
  if (T === 'equal') {
    const ids = pool.filter(id => sp.sel[id]); if (!ids.length) return { error: 'Choose who to split with' };
    const al = allocate(tc, ids.map(() => 1)); owed = ids.map((id, k) => ({ id, amt: al[k] / 100 }));
  } else if (T === 'exact') {
    const ids = pool.filter(id => num(v.exact[id]) > 0); if (!ids.length) return { error: 'Enter an amount for each person' };
    const sc = sum(ids.map(id => c2(num(v.exact[id]))));
    if (sc !== tc) return { error: `Amounts add up to ${money(sc / 100, f.cur)}, but the total is ${money(total, f.cur)}` };
    owed = ids.map(id => ({ id, amt: c2(num(v.exact[id])) / 100 }));
  } else if (T === 'percent') {
    const ids = pool.filter(id => num(v.percent[id]) > 0); if (!ids.length) return { error: 'Enter a percentage for each person' };
    const s = sum(ids.map(id => num(v.percent[id])));
    if (Math.abs(s - 100) > 0.005) return { error: `Percentages add up to ${r2(s)}%, they must total 100%` };
    const al = allocate(tc, ids.map(id => num(v.percent[id]))); owed = ids.map((id, k) => ({ id, amt: al[k] / 100 }));
  } else if (T === 'shares') {
    const ids = pool.filter(id => num(v.shares[id]) > 0); if (!ids.length) return { error: 'Enter shares for at least one person' };
    const al = allocate(tc, ids.map(id => num(v.shares[id]))); owed = ids.map((id, k) => ({ id, amt: al[k] / 100 }));
  } else if (T === 'adjust') {
    const eq = pool.filter(id => sp.sel[id]), adj = {}; pool.forEach(id => adj[id] = c2(num(v.adjust[id])));
    const ids = pool.filter(id => sp.sel[id] || adj[id]), base = tc - sum(ids.map(id => adj[id]));
    if (!eq.length) return { error: 'Tick at least one person to share the rest equally' };
    if (base < 0) return { error: 'Adjustments are larger than the total' };
    const al = allocate(base, eq.map(() => 1)), m = {}; eq.forEach((id, k) => m[id] = al[k]);
    owed = ids.map(id => ({ id, amt: ((m[id] || 0) + adj[id]) / 100 }));
    if (owed.some(o => o.amt < 0)) return { error: 'An adjustment makes someone\'s share negative' };
  }
  return { total, owed: owed.filter(o => o.amt > 0) };
}
function computePayers(f, total) {
  if (!f.multi) return { payers: [{ id: f.payer, amt: total }] };
  const arr = poolIds(f).map(id => ({ id, amt: num(f.multiAmt[id]) })).filter(p => p.amt > 0);
  if (!arr.length) return { error: 'Enter how much each payer paid' };
  const sc = sum(arr.map(p => c2(p.amt)));
  if (sc !== c2(total)) return { error: `Payer amounts add up to ${money(sc / 100, f.cur)}, but the total is ${money(total, f.cur)}` };
  return { payers: arr.map(p => ({ id: p.id, amt: r2(p.amt) })) };
}
function refreshSplit() {
  if (!form) return; const f = form, T = f.split.type, st = $('#splitStatus'), pv = $('#preview'); if (!st) return;
  const pool = poolIds(f), v = f.split.vals, r = computeSplit(f);
  if (T === 'items' && r.total) { f.amount = String(r.total); const a = $('[data-f=amount]'); if (a) a.value = f.amount; }
  let msg = '', ok = false; const tot = num(f.amount);
  if (T === 'exact') { const s = sum(pool.map(id => num(v.exact[id]))), left = r2(tot - s); ok = Math.abs(left) < 0.005 && tot > 0; msg = `${money(s, f.cur)} of ${money(tot, f.cur)} · ` + (ok ? 'fully allocated ✓' : left > 0 ? money(left, f.cur) + ' left' : money(-left, f.cur) + ' over'); }
  else if (T === 'percent') { const s = r2(sum(pool.map(id => num(v.percent[id])))); ok = Math.abs(s - 100) < 0.005; msg = `${s}% of 100%` + (ok ? ' ✓' : ''); }
  else if (T === 'items' && r.total) msg = 'Bill total ' + money(r.total, f.cur);
  st.textContent = msg; st.className = 'status ' + (ok ? 'ok' : '');
  pv.innerHTML = r.owed ? r.owed.map(o => `<span class="pill">${esc(pname(o.id))} · ${money(o.amt, f.cur)}</span>`).join('') : '';
}
function saveExpense() {
  const f = form; setErr('');
  if (!f.desc.trim()) return setErr('Add a description');
  const r = computeSplit(f); if (r.error) return setErr(r.error);
  let rate = 1;
  if (f.cur !== S.settings.base) { rate = num(f.rate); if (!(rate > 0)) return setErr('Enter the exchange rate for ' + f.cur); }
  if (!f.multi && !poolIds(f).includes(f.payer)) return setErr('Choose who paid');
  const pr = computePayers(f, r.total); if (pr.error) return setErr(pr.error);
  const prev = f.id ? S.expenses.find(e => e.id === f.id) : null;
  const e = prev || { id: uid(), created: now(), comments: [] };
  Object.assign(e, { groupId: f.groupId || null, desc: f.desc.trim(), amount: r.total, cur: f.cur, rate, date: f.date || today(), cat: f.cat, payers: pr.payers, owed: r.owed,
    split: JSON.parse(JSON.stringify(f.split)), notes: f.notes.trim(), receipt: f.receipt || null, pay: false, by: prev ? prev.by : me() });
  const dd = Number((e.date.split('-')[2]) || 1);
  if (f.repeat) { e.recurring = (prev && prev.recurring && prev.recurring.freq === f.repeat) ? prev.recurring : { freq: f.repeat, next: addPeriod(e.date, f.repeat, dd), anchor: dd }; }
  else e.recurring = null;
  touch(e); if (!prev) S.expenses.push(e);
  if (f.cur !== S.settings.base) S.settings.rates[f.cur] = rate;
  log(prev ? 'edited' : 'added', e.desc, r.total, e.cur, e.groupId);
  save(); closeModal(); processRecurring(); render(); toast(prev ? 'Expense updated' : 'Expense added');
}

/* ---------- expense detail ---------- */
function viewExpense(id) {
  const e = S.expenses.find(x => x.id === id); if (!e || e.deleted) return;
  const g = e.groupId ? G(e.groupId) : null, base = S.settings.base, cat = CATS[e.cat] || CATS.general;
  const body = `<div class="det"><div class="big">${e.pay ? '' : cat[0] + ' '}${money(expTotal(e), e.cur)}</div>
    ${e.cur !== base ? `<div class="mut">≈ ${money(expTotal(e) * e.rate)} (1 ${esc(e.cur)} = ${e.rate} ${esc(base)})</div>` : ''}
    <div class="mut">${fmtDate(e.date)}${e.pay ? '' : ' · ' + esc(cat[1])}${g ? ' · ' + esc(g.name) : ''}${e.recurring ? ' · repeats ' + e.recurring.freq : ''}${e.recurFrom ? ' · recurring' : ''}</div></div>
    ${e.pay ? '' : `<h4>Paid by</h4>${e.payers.map(p => `<div class="line">${avatar(p.id, 's')}<span>${esc(pname(p.id))}</span><span class="grow"></span><b>${money(p.amt, e.cur)}</b></div>`).join('')}
    <h4>Split</h4>${e.owed.map(o => `<div class="line">${avatar(o.id, 's')}<span>${esc(pname(o.id))} ${owes(o.id)}</span><span class="grow"></span><b>${money(o.amt, e.cur)}</b></div>`).join('')}`}
    ${e.pay ? `<div class="line">${avatar(e.payers[0].id, 's')}<span><b>${esc(pname(e.payers[0].id))}</b> paid <b>${esc(pname(e.owed[0].id))}</b></span></div>` : ''}
    ${e.notes ? `<h4>Notes</h4><div class="note">${esc(e.notes)}</div>` : ''}
    ${e.receipt ? `<h4>Receipt</h4><a href="${e.receipt}" target="_blank" rel="noopener"><img class="rimg" src="${e.receipt}" alt="Receipt"></a>` : ''}
    <h4>Comments</h4><div id="cmts">${(e.comments || []).map(c => `<div class="cmt"><b>${esc(pname(c.by))}</b> <small>${fmtTime(c.ts)}</small><div>${esc(c.text)}</div></div>`).join('') || '<div class="mut small">No comments yet.</div>'}</div>
    <div class="r"><input data-f="cmt" data-id="${e.id}" placeholder="Add a comment…"><button class="btn sm" data-act="addComment" data-id="${e.id}">Post</button></div>`;
  showModal(e.pay ? 'Payment' : e.desc, body, `<div class="btns"><button class="btn alt" data-act="editExp" data-id="${e.id}">Edit</button>${e.pay ? '' : `<button class="btn alt" data-act="dupExp" data-id="${e.id}">Duplicate</button>`}<button class="btn danger" data-act="delExp" data-id="${e.id}">Delete</button></div>`);
}

/* ---------- settle up ---------- */
function pairBal(a, b, gid) { return pairwise(gexps(gid)).reduce((s, x) => s + (x.from === a && x.to === b ? x.amt : x.from === b && x.to === a ? -x.amt : 0), 0); }
function openSettle(o) {
  o = o || {};
  if (o.edit) {
    const e = o.edit; sf = { id: e.id, groupId: e.groupId || null, from: e.payers[0].id, to: e.owed[0].id, amount: String(expTotal(e)), date: e.date, notes: e.notes || '' };
  } else {
    sf = { id: null, groupId: o.groupId || null, from: o.from || me(), to: o.to || '', amount: o.amt ? String(r2(o.amt)) : '', date: today(), notes: '' };
    const pool = sf.groupId ? G(sf.groupId).members : people().map(p => p.id);
    if (!sf.to) sf.to = pool.find(id => id !== sf.from) || '';
    if (!sf.groupId && sf.from && sf.to && o.auto) {            // friend page: pick the group with the biggest pending amount
      let best = null, bv = 0;
      groups().forEach(g => { const v = pairBal(sf.from, sf.to, g.id); if (v > bv + 0.004) { bv = v; best = g.id; } });
      if (best) { sf.groupId = best; sf.amount = String(r2(bv)); }
    }
  }
  showModal(sf.id ? 'Edit payment' : 'Settle up', settleHtml(), '<button class="btn wide" data-act="saveSettle">Record payment</button>');
  refreshSettle();
}
function settleHtml() {
  const g = sf.groupId ? G(sf.groupId) : null, pool = g ? g.members : people().map(p => p.id);
  const opt = sel => pool.map(id => `<option value="${id}" ${id === sel ? 'selected' : ''}>${esc(pname(id))}</option>`).join('');
  const gs = groups().filter(x => x.members.includes(sf.from) && x.members.includes(sf.to));
  return `<div class="fg r2"><div><label>Who paid</label><select data-f="sf" data-k="from">${opt(sf.from)}</select></div><div><label>Paid to</label><select data-f="sf" data-k="to">${opt(sf.to)}</select></div></div>
  <div class="fg"><label>Amount (${esc(S.settings.base)})</label><input type="number" step="any" inputmode="decimal" data-f="sf" data-k="amount" value="${esc(sf.amount)}" placeholder="0.00"></div>
  <div class="fg"><label>Group</label><select data-f="sf" data-k="groupId"><option value="">No group</option>${gs.map(x => `<option value="${x.id}" ${x.id === sf.groupId ? 'selected' : ''}>${esc(x.emoji)} ${esc(x.name)}</option>`).join('')}</select></div>
  <div class="fg r2"><div><label>Date</label><input type="date" data-f="sf" data-k="date" value="${esc(sf.date)}"></div><div><label>Note</label><input data-f="sf" data-k="notes" value="${esc(sf.notes)}" placeholder="Optional"></div></div>
  <div id="upi"></div>`;
}
function refreshSettle() {
  const box = $('#upi'); if (!box || !sf) return; const to = P(sf.to), amt = num(sf.amount);
  if (to && to.upi && S.settings.base === 'INR' && amt > 0 && sf.from === me())
    box.innerHTML = `<a class="btn alt wide" href="upi://pay?pa=${encodeURIComponent(to.upi)}&pn=${encodeURIComponent(to.name)}&am=${amt.toFixed(2)}&cu=INR&tn=${encodeURIComponent('SplitEasy settle up')}">Pay ${money(amt)} to ${esc(to.name)} via UPI app</a><div class="mut small">Opens your UPI app. Come back and tap “Record payment” after paying.</div>`;
  else box.innerHTML = '';
}
function saveSettle() {
  setErr(''); const amt = num(sf.amount);
  if (!sf.from || !sf.to || sf.from === sf.to) return setErr('Choose two different people');
  if (!(amt > 0)) return setErr('Enter an amount greater than 0');
  const prev = sf.id ? S.expenses.find(e => e.id === sf.id) : null, e = prev || { id: uid(), created: now(), comments: [] };
  Object.assign(e, { groupId: sf.groupId || null, desc: 'Payment', amount: amt, cur: S.settings.base, rate: 1, date: sf.date || today(), cat: 'payment', payers: [{ id: sf.from, amt }], owed: [{ id: sf.to, amt }], notes: sf.notes.trim(), pay: true, receipt: null, split: null, by: prev ? prev.by : me(), recurring: null });
  touch(e); if (!prev) S.expenses.push(e);
  log(prev ? 'edited a payment' : 'recorded a payment', pnameS(sf.from) + ' → ' + pnameS(sf.to), amt, e.cur, e.groupId);
  save(); closeModal(); render(); toast('Payment recorded');
}

/* ---------- groups ---------- */
function openGroup(id) {
  const g = id ? G(id) : null;
  gf = { id: id || null, name: g ? g.name : '', emoji: g ? g.emoji : '👥', members: Object.fromEntries((g ? g.members : [me()]).map(m => [m, true])), simplify: g ? g.simplify : true };
  showModal(g ? 'Edit group' : 'New group', groupFormHtml(), `<div class="btns"><button class="btn" data-act="saveGroup">Save group</button>${g ? '<button class="btn danger" data-act="delGroup">Delete</button>' : ''}</div>`);
}
function groupFormHtml() {
  return `<div class="fg"><label>Group name</label><input data-f="gf" data-k="name" value="${esc(gf.name)}" placeholder="e.g. Goa trip, Flat 4B" autocomplete="off"></div>
  <div class="fg"><label>Icon</label><div class="emojis">${EMOJIS.map(x => `<button type="button" class="${gf.emoji === x ? 'on' : ''}" data-act="pickEmoji" data-e="${x}">${x}</button>`).join('')}</div></div>
  <div class="fg"><label>Members</label>${people().map(p => `<label class="prow">${avatar(p.id, 's')}<span class="grow">${esc(pname(p.id))}</span><input type="checkbox" data-f="gmem" data-id="${p.id}" ${gf.members[p.id] ? 'checked' : ''} ${p.id === me() ? 'disabled' : ''}></label>`).join('')}
  <button type="button" class="btn sm alt" data-act="addPersonInGroup">＋ New person</button></div>
  <label class="chk"><input type="checkbox" data-f="gsimp" ${gf.simplify ? 'checked' : ''}> Simplify debts (fewer payments to settle)</label>`;
}
function saveGroup() {
  setErr(''); const name = gf.name.trim(); if (!name) return setErr('Give the group a name');
  const members = people().map(p => p.id).filter(id => gf.members[id] || id === me());
  if (members.length < 2) return setErr('Add at least one other member');
  const prev = gf.id ? G(gf.id) : null;
  if (prev) {
    for (const m of prev.members) if (!members.includes(m) && gexps(prev.id).some(e => involves(e, m))) return setErr(pnameS(m) + ' has expenses in this group, so can’t be removed.');
  }
  const g = prev || { id: uid(), created: now() };
  Object.assign(g, { name, emoji: gf.emoji, members, simplify: gf.simplify }); touch(g);
  if (!prev) S.groups.push(g);
  log(prev ? 'edited group' : 'created group', g.name, 0, '', g.id);
  save(); closeModal(); if (!prev) location.hash = '#/group/' + g.id; render();
}
function deleteGroup() {
  const g = G(gf.id), n = gexps(g.id).length;
  if (!confirm(`Delete “${g.name}”${n ? ' and its ' + n + ' expenses' : ''}? This can’t be undone.`)) return;
  S.expenses.forEach(e => { if (e.groupId === g.id && !e.deleted) { e.deleted = true; touch(e); } });
  g.deleted = true; touch(g); log('deleted group', g.name); save(); closeModal(); location.hash = '#/home'; render();
}

/* ---------- people ---------- */
function openPerson(id, after) {
  const p = id ? P(id) : null;
  pf = { id: id || null, name: p ? p.name : '', phone: p ? p.phone || '' : '', upi: p ? p.upi || '' : '', after: after || null };
  showModal(p ? 'Edit person' : 'Add person', `<div class="fg"><label>Name</label><input data-f="pf" data-k="name" value="${esc(pf.name)}" autocomplete="off"></div>
  <div class="fg"><label>WhatsApp / phone (with country code, optional)</label><input data-f="pf" data-k="phone" inputmode="tel" value="${esc(pf.phone)}" placeholder="919876543210"></div>
  <div class="fg"><label>UPI ID (optional, for “Pay via UPI”)</label><input data-f="pf" data-k="upi" value="${esc(pf.upi)}" placeholder="name@bank"></div>`,
    `<div class="btns"><button class="btn" data-act="savePerson">Save</button>${p && p.id !== me() ? '<button class="btn danger" data-act="delPerson">Delete</button>' : ''}</div>`);
}
function savePerson() {
  setErr(''); const name = pf.name.trim(); if (!name) return setErr('Enter a name');
  if (people().some(p => p.id !== pf.id && p.name.toLowerCase() === name.toLowerCase())) return setErr('Someone with that name already exists');
  const prev = pf.id ? P(pf.id) : null, p = prev || { id: uid() };
  Object.assign(p, { name, phone: pf.phone.trim(), upi: pf.upi.trim() }); touch(p); if (!prev) S.people.push(p);
  const after = pf.after; save(); closeModal(); if (after) after(p.id); render();
}
function deletePerson() {
  const p = P(pf.id);
  if (exps().some(e => involves(e, p.id))) return setErr(p.name + ' is part of expenses, so can’t be deleted.');
  if (groups().some(g => g.members.includes(p.id))) return setErr(p.name + ' is in a group. Remove them from the group first.');
  p.deleted = true; touch(p); save(); closeModal(); location.hash = '#/friends'; render();
}
function quickPerson() { const n = (prompt('Name of the new person?') || '').trim(); if (!n) return null; if (people().some(p => p.name.toLowerCase() === n.toLowerCase())) { alert('Someone with that name already exists.'); return null; } const p = touch({ id: uid(), name: n }); S.people.push(p); save(); return p.id; }

/* ---------- onboarding & demo ---------- */
function onboarding() {
  showModal('Welcome to SplitEasy 👋', `<p class="mut">Split bills with friends — trips, flatmates, dinners. Everything stays on your device. No sign-up.</p>
  <div class="fg"><label>What should we call you?</label><input id="obName" placeholder="Your name" autocomplete="off"></div>
  <div class="fg"><label>Main currency</label><select id="obCur">${CURS.map(c => `<option ${c === S.settings.base ? 'selected' : ''}>${c}</option>`).join('')}</select></div>`,
    '<div class="btns"><button class="btn" data-act="obStart">Get started</button><button class="btn alt" data-act="obDemo">Try with demo data</button></div><div class="btns"><button class="btn alt" data-act="obJoin">I already use SplitEasy — connect sync</button></div>');
  const x = $('.sh-h .ib'); if (x) x.remove();
}
function obCreate() {
  const name = ($('#obName').value || '').trim(); if (!name) { setErr('Please enter your name'); return false; }
  S.settings.base = $('#obCur').value; if (S.settings.base !== 'INR') S.settings.rates = {};
  const p = touch({ id: uid(), name }); S.people.push(p); S.settings.me = p.id; return true;
}
function loadDemo() {
  const M = me(), mk = n => { const p = touch({ id: uid(), name: n }); S.people.push(p); return p.id; };
  const a = mk('Aarav'), b = mk('Meera'), c = mk('Kabir');
  const g = touch({ id: uid(), name: 'Goa Trip', emoji: '🏖️', members: [M, a, b, c], simplify: true, created: now() }); S.groups.push(g);
  const dOff = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const add = (desc, amt, cat, payer, off, ids) => {
    const al = allocate(c2(amt), ids.map(() => 1));
    S.expenses.push(touch({ id: uid(), groupId: g.id, desc, amount: amt, cur: S.settings.base, rate: 1, date: dOff(off), cat, payers: [{ id: payer, amt }], owed: ids.map((id, k) => ({ id, amt: al[k] / 100 })),
      split: { type: 'equal', sel: Object.fromEntries(ids.map(i => [i, true])), vals: emptyVals(), items: [{ name: '', price: '', who: {} }], extra: '' }, notes: '', receipt: null, pay: false, comments: [], created: now() + off, by: payer }));
  };
  add('Beach villa (2 nights)', 24000, 'stay', M, -6, [M, a, b, c]); add('Dinner at Thalassa', 5240, 'food', a, -5, [M, a, b, c]);
  add('Scooter rentals', 1800, 'transport', b, -4, [M, a, b]); add('Groceries & beer', 2360, 'groceries', c, -3, [M, a, b, c]);
  log('created group', g.name, 0, '', g.id); save();
}

/* ---------- sharing ---------- */
function groupSummary(g) {
  const list = gexps(g.id), net = netOf(list), debts = g.simplify ? simplify(net) : pairwise(list);
  const total = sum(list.filter(e => !e.pay).map(e => expTotal(e) * (e.rate || 1)));
  return `${g.emoji} ${g.name} — balances\nTotal spent: ${money(total)}\n\n` + (debts.length ? debts.map(d => `• ${pnameS(d.from)} pays ${pnameS(d.to)} ${money(d.amt)}`).join('\n') : 'All settled up ✅') + '\n\n(via SplitEasy)';
}
function shareText(t) {
  if (navigator.share) navigator.share({ text: t }).catch(() => { });
  else window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank');
}

/* ---------- actions ---------- */
const ACT = {
  ovClose(el, ev) { if (ev.target === el) closeModal(); },
  closeModal,
  undo() { if (toastUndo) toastUndo(); toastUndo = null; $('#toast').classList.remove('show'); },
  addExpense() { const [r, a] = route(); openExpense(newForm({ groupId: r === 'group' ? a : null, withId: r === 'friend' ? a : null })); },
  saveExp: saveExpense,
  splitType(el) { form.split.type = el.dataset.t; renderForm(); },
  addItem() { form.split.items.push({ name: '', price: '', who: Object.assign({}, form.split.sel) }); renderForm(); },
  delItem(el) { form.split.items.splice(+el.dataset.i, 1); if (!form.split.items.length) form.split.items.push({ name: '', price: '', who: {} }); renderForm(); },
  rmReceipt() { form.receipt = null; renderForm(); },
  addPersonInline() { const id = quickPerson(); if (id) { form.split.sel[id] = true; form.split.items.forEach(i => i.who[id] = true); renderForm(); } },
  viewExp(el) { viewExpense(el.dataset.id); },
  editExp(el) { const e = S.expenses.find(x => x.id === el.dataset.id); closeModal(); if (e.pay) openSettle({ edit: e }); else openExpense(formFromExpense(e)); },
  dupExp(el) { const e = S.expenses.find(x => x.id === el.dataset.id); closeModal(); const f = formFromExpense(e); f.id = null; f.date = today(); f.receipt = null; f.repeat = ''; openExpense(f); },
  delExp(el) {
    const e = S.expenses.find(x => x.id === el.dataset.id); if (!confirm('Delete “' + (e.pay ? 'payment' : e.desc) + '”?')) return;
    e.deleted = true; touch(e); log('deleted', e.pay ? 'a payment' : e.desc, expTotal(e), e.cur, e.groupId); save(); closeModal(); render();
    toast('Expense deleted', () => { e.deleted = false; touch(e); log('restored', e.desc, expTotal(e), e.cur, e.groupId); save(); render(); });
  },
  addComment(el) {
    const e = S.expenses.find(x => x.id === el.dataset.id), inp = $('[data-f=cmt]'), t = inp.value.trim(); if (!t) return;
    (e.comments = e.comments || []).push({ id: uid(), by: me(), ts: now(), text: t }); touch(e); log('commented on', e.desc, 0, '', e.groupId); save(); viewExpense(e.id);
  },
  settle(el) { const d = el.dataset; openSettle({ groupId: d.g || null, from: d.f, to: d.t, amt: num(d.amt), auto: !d.g && !!d.f }); },
  saveSettle,
  newGroup() { openGroup(null); }, editGroup(el) { openGroup(el.dataset.id); }, saveGroup, delGroup: deleteGroup,
  pickEmoji(el) { gf.emoji = el.dataset.e; $('.sh-b').innerHTML = groupFormHtml(); },
  addPersonInGroup() { const id = quickPerson(); if (id) { gf.members[id] = true; $('.sh-b').innerHTML = groupFormHtml(); } },
  gtab(el) { ui.gtab = el.dataset.t; render(); },
  insCat(el) { const k = el.dataset.c; ui.ins.open = ui.ins.open === k ? '' : k; ui.ins.all = false; render(); },
  insSort(el) { ui.ins.sort = el.dataset.s; render(); },
  insAll() { ui.ins.all = true; render(); },
  newPerson() { openPerson(null); }, editPerson(el) { openPerson(el.dataset.id); }, savePerson, delPerson: deletePerson,
  shareGroup(el) {
    const g = G(el.dataset.id);
    showModal('Share “' + g.name + '”', `<p class="mut">Everyone keeps their own copy of the data on their device. To keep copies in sync, send the group file — your friend opens SplitEasy → Settings → <b>Import file</b> → Merge. Newer edits win.</p>
    <div class="btns col"><button class="btn" data-act="shareSummary" data-id="${g.id}">📤 Send balances as text (WhatsApp etc.)</button><button class="btn alt" data-act="copySummary" data-id="${g.id}">Copy balances text</button><button class="btn alt" data-act="shareFile" data-id="${g.id}">📁 Send group file (for syncing)</button></div>`);
  },
  shareSummary(el) { closeModal(); shareText(groupSummary(G(el.dataset.id))); },
  copySummary(el) { const t = groupSummary(G(el.dataset.id)); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copied'), () => prompt('Copy this text:', t)); },
  shareFile(el) { const g = G(el.dataset.id); closeModal(); shareFile('spliteasy-' + g.name.replace(/[^\w\-]+/g, '_') + '.json', JSON.stringify(bundle(g.id))); },
  remind(el) {
    const p = P(el.dataset.id), bal = friendBalances()[p.id] || 0, t = `Hi ${p.name}, a friendly reminder that you owe me ${money(bal)} (SplitEasy). Thanks! 🙂`;
    if (p.phone) window.open('https://wa.me/' + p.phone.replace(/\D/g, '') + '?text=' + encodeURIComponent(t), '_blank'); else shareText(t);
  },
  exportJSON() { download('spliteasy-backup-' + today() + '.json', JSON.stringify(bundle(null)), 'application/json'); S.settings.lastBackup = now(); save(); toast('Backup downloaded'); render(); },
  exportCSV,
  importPick() { $('#importFile').click(); },
  resetAll() {
    if (!confirm('Erase ALL data on this device? Export a backup first if unsure.')) return;
    if (!confirm('Really erase everything? This cannot be undone.')) return;
    S = blank(); flush().then(() => { location.hash = '#/home'; location.reload(); });
  },
  loadDemo() { if (!confirm('Add a sample “Goa Trip” group with demo people and expenses?')) return; loadDemo(); render(); toast('Demo data added'); },
  obStart() { if (obCreate()) { save(); closeModal(); render(); } },
  obDemo() { if (obCreate()) { loadDemo(); closeModal(); render(); } }
};

document.addEventListener('click', ev => { const el = ev.target.closest('[data-act]'); if (!el) return; const fn = ACT[el.dataset.act]; if (fn) fn(el, ev); });

document.addEventListener('input', ev => {
  const t = ev.target, f = t.dataset.f; if (!f) return;
  if (f === 'q') { ui.q = t.value; applyFilter(); return; }
  if (f === 'setRate') { const v = num(t.value); if (v > 0) S.settings.rates[t.dataset.c] = v; else delete S.settings.rates[t.dataset.c]; save(); return; }
  if (f === 'sf' && sf) { sf[t.dataset.k] = t.value; if (['amount'].includes(t.dataset.k)) refreshSettle(); return; }
  if (f === 'gf' && gf) { gf[t.dataset.k] = t.value; return; }
  if (f === 'pf' && pf) { pf[t.dataset.k] = t.value; return; }
  if (!form) return;
  const sp = form.split;
  switch (f) {
    case 'desc': form.desc = t.value; break;
    case 'amount': form.amount = t.value; refreshSplit(); break;
    case 'rate': form.rate = t.value; break;
    case 'date': form.date = t.value; break;
    case 'notes': form.notes = t.value; break;
    case 'val': sp.vals[t.dataset.t][t.dataset.id] = t.value; refreshSplit(); break;
    case 'multiAmt': form.multiAmt[t.dataset.id] = t.value; break;
    case 'itemName': sp.items[+t.dataset.i].name = t.value; break;
    case 'itemPrice': sp.items[+t.dataset.i].price = t.value; refreshSplit(); break;
    case 'extra': sp.extra = t.value; refreshSplit(); break;
  }
});

document.addEventListener('change', ev => {
  const t = ev.target, f = t.dataset.f; if (!f) return;
  const ck = t.type === 'checkbox' ? t.checked : t.value;
  if (f === 'ins') { ui.ins[t.dataset.k] = t.value; render(); return; }
  if (f === 'gsimplify') { const g = G(t.dataset.id); g.simplify = ck; touch(g); save(); render(); return; }
  if (f === 'setMe') { S.settings.me = t.value; save(); render(); return; }
  if (f === 'setTheme') { S.settings.theme = t.value; applyTheme(); save(); return; }
  if (f === 'setBase') { S.settings.base = t.value; S.settings.rates = {}; save(); render(); return; }
  if (f === 'gmem' && gf) { gf.members[t.dataset.id] = ck; return; }
  if (f === 'gsimp' && gf) { gf.simplify = ck; return; }
  if (f === 'sf' && sf) {
    const k = t.dataset.k; sf[k] = t.value;
    if (k === 'groupId') { const g = sf.groupId ? G(sf.groupId) : null; if (g) { if (!g.members.includes(sf.from)) sf.from = me(); if (!g.members.includes(sf.to) || sf.to === sf.from) sf.to = g.members.find(m => m !== sf.from); const v = pairBal(sf.from, sf.to, g.id); if (v > 0.004) sf.amount = String(r2(v)); } }
    if (k === 'from' || k === 'to') { if (sf.groupId) { const v = pairBal(sf.from, sf.to, sf.groupId); if (v > 0.004) sf.amount = String(r2(v)); } }
    if (['from', 'to', 'groupId'].includes(k)) { $('.sh-b').innerHTML = settleHtml(); } refreshSettle(); return;
  }
  if (f === 'gf' && gf) { gf[t.dataset.k] = t.value; return; }
  if (!form) return;
  const sp = form.split;
  switch (f) {
    case 'groupId': {
      form.groupId = t.value || null; const pool = poolIds(form); sp.sel = {};
      if (form.groupId) pool.forEach(id => sp.sel[id] = true); else sp.sel[me()] = true;
      sp.items.forEach(i => i.who = Object.assign({}, sp.sel)); form.payer = pool.includes(form.payer) ? form.payer : me(); form.multiAmt = {}; sp.vals = emptyVals(); renderForm(); break;
    }
    case 'cur': form.cur = t.value; form.rate = t.value !== S.settings.base ? String(S.settings.rates[t.value] || '') : ''; renderForm(); break;
    case 'cat': form.cat = t.value; break;
    case 'payer': form.payer = t.value; break;
    case 'multi': form.multi = ck; renderForm(); break;
    case 'repeat': form.repeat = t.value; break;
    case 'sel': sp.sel[t.dataset.id] = ck; refreshSplit(); break;
    case 'itemWho': sp.items[+t.dataset.i].who[t.dataset.id] = ck; refreshSplit(); break;
    case 'receipt': if (t.files && t.files[0]) readReceipt(t.files[0]).then(d => { form.receipt = d; renderForm(); }, () => setErr('Could not read that image')); break;
  }
});
function readReceipt(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => { const img = new Image(); img.onload = () => { const k = Math.min(1, 1000 / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h); res(c.toDataURL('image/jpeg', 0.65)); }; img.onerror = rej; img.src = fr.result; };
    fr.onerror = rej; fr.readAsDataURL(file);
  });
}
