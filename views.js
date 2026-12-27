'use strict';
/* SplitEasy views: every screen returns an HTML string. */

const ui = { gtab: 'exp', ins: { g: 'all', p: 'all', m: 'total', open: '', sort: 'amt', all: false }, q: '' };
const COLORS = ['#e8590c', '#1c7ed6', '#7048e8', '#d6336c', '#0ca678', '#f08c00', '#1098ad', '#5c940d'];

function avatar(id, sz) {
  const p = P(id), n = p ? p.name : '?'; let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="av ${sz || ''}" style="background:${COLORS[h % COLORS.length]}">${esc(n.trim().charAt(0).toUpperCase())}</span>`;
}
const route = () => { const h = location.hash.replace(/^#\/?/, '').split('/'); return [h[0] || 'home', h[1]]; };
const owes = id => id === me() ? 'owe' : 'owes';

function balLine(amt) {
  if (Math.abs(amt) < 0.005) return '<span class="mut">settled up</span>';
  return amt > 0 ? `<span class="pos">you are owed <b>${money(amt)}</b></span>` : `<span class="neg">you owe <b>${money(-amt)}</b></span>`;
}
function balSmall(amt) {
  if (Math.abs(amt) < 0.005) return '<span class="mut">settled up</span>';
  return amt > 0 ? `<span class="pos">owes you<br><b>${money(amt)}</b></span>` : `<span class="neg">you owe<br><b>${money(-amt)}</b></span>`;
}
function grpBalSmall(amt) {
  if (Math.abs(amt) < 0.005) return '<span class="mut">settled up</span>';
  return amt > 0 ? `<span class="pos">you are owed<br><b>${money(amt)}</b></span>` : `<span class="neg">you owe<br><b>${money(-amt)}</b></span>`;
}

/* ---------- shell ---------- */
function nav(r) {
  const items = [['home', '🏠', 'Home'], ['friends', '👥', 'Friends'], ['insights', '📊', 'Insights'], ['activity', '🕘', 'Activity'], ['settings', '⚙️', 'Settings']];
  const cur = (r === 'group') ? 'home' : (r === 'friend' ? 'friends' : r);
  return `<nav class="nav">${items.map(([k, i, l]) => `<a href="#/${k}" class="${cur === k ? 'on' : ''}"><span>${i}</span>${l}</a>`).join('')}</nav>`;
}
function render() {
  if (!me()) return;
  const [r, a] = route(), y = window.scrollY;
  let body = '';
  try {
    body = r === 'group' ? vGroup(a) : r === 'friend' ? vFriend(a) : r === 'friends' ? vFriends() : r === 'insights' ? vInsights() :
      r === 'activity' ? vActivity() : r === 'settings' ? vSettings() : vHome();
  } catch (e) { console.error(e); body = '<div class="card">Something went wrong: ' + esc(e.message) + ' <a href="#/home">Home</a></div>'; }
  $('#app').innerHTML = body + nav(r) + '<button class="fab" data-act="addExpense">＋ Expense</button>';
  window.scrollTo(0, y); applyFilter();
}
function applyFilter() {
  const q = $('#q'); if (!q) return; const t = ui.q.trim().toLowerCase();
  let hdr = null, any = false;
  $$('#explist > *').forEach(el => {
    if (el.classList.contains('mh')) { if (hdr) hdr.style.display = any ? '' : 'none'; hdr = el; any = false; return; }
    const ok = !t || (el.dataset.s || '').includes(t); el.style.display = ok ? '' : 'none'; if (ok) any = true;
  });
  if (hdr) hdr.style.display = any ? '' : 'none';
}

/* ---------- home ---------- */
function vHome() {
  const pw = pairwise(exps()); let owe = 0, owed = 0;
  pw.forEach(x => { if (x.from === me()) owe += x.amt; if (x.to === me()) owed += x.amt; });
  const net = r2(owed - owe), gs = groups();
  const old = S.settings.lastBackup, need = exps().length >= 5 && (!old || now() - old > 30 * 864e5);
  let h = `<header class="hd"><h1>Split<span>Easy</span></h1>${syncPill()}<a class="ib" href="#/settings">⚙️</a></header>`;
  if (need) h += `<div class="banner">💾 Your data lives only in this browser. <button class="btn sm" data-act="exportJSON">Back up now</button></div>`;
  h += `<section class="card sum"><div class="mut">Total balance</div><div class="big ${net > 0 ? 'pos' : net < 0 ? 'neg' : ''}">${net > 0 ? '+' : ''}${money(net)}</div>
    <div class="two"><div><small>You owe</small><b class="neg">${money(owe)}</b></div><div><small>You are owed</small><b class="pos">${money(owed)}</b></div></div></section>`;
  h += `<div class="sec"><h2>Groups</h2><button class="btn sm" data-act="newGroup">＋ New group</button></div>`;
  if (!gs.length) h += `<div class="card empty">No groups yet.<br>Create one for a trip, flat or couple — or just add an expense with a friend.<br><button class="btn alt sm" data-act="loadDemo">Try demo data</button> <a class="btn alt sm" href="#/settings">Import from Splitwise</a></div>`;
  h += gs.map(g => {
    const n = netOf(gexps(g.id))[me()] || 0;
    return `<a class="row" href="#/group/${g.id}"><span class="gic">${esc(g.emoji)}</span><div class="mid"><b>${esc(g.name)}</b><small>${g.members.length} members · ${gexps(g.id).length} expenses</small></div><div class="amt">${grpBalSmall(n)}</div></a>`;
  }).join('');
  const ng = gexps(null);
  if (ng.length) {
    const n = pairwise(ng).reduce((s, x) => s + (x.to === me() ? x.amt : x.from === me() ? -x.amt : 0), 0);
    h += `<a class="row" href="#/friends"><span class="gic">🤝</span><div class="mid"><b>Non-group expenses</b><small>${ng.length} expenses with friends</small></div><div class="amt">${grpBalSmall(n)}</div></a>`;
  }
  return h;
}

/* ---------- friends ---------- */
function friendBalances() {
  const pw = pairwise(exps()), m = {};
  pw.forEach(x => { if (x.to === me()) m[x.from] = (m[x.from] || 0) + x.amt; else if (x.from === me()) m[x.to] = (m[x.to] || 0) - x.amt; });
  return m;
}
function vFriends() {
  const m = friendBalances(), list = people().filter(p => p.id !== me());
  list.sort((a, b) => Math.abs(m[b.id] || 0) - Math.abs(m[a.id] || 0) || a.name.localeCompare(b.name));
  let h = `<header class="hd"><h1>Friends</h1><button class="btn sm" data-act="newPerson">＋ Add friend</button></header>`;
  if (!list.length) h += `<div class="card empty">No friends yet. Add someone to start splitting.</div>`;
  h += list.map(p => `<a class="row" href="#/friend/${p.id}">${avatar(p.id)}<div class="mid"><b>${esc(p.name)}</b></div><div class="amt">${balSmall(m[p.id] || 0)}</div></a>`).join('');
  return h;
}
function vFriend(id) {
  const p = P(id); if (!p || p.deleted) return '<div class="card">Not found. <a href="#/friends">Back</a></div>';
  const all = exps().filter(e => involves(e, id) && involves(e, me()));
  const bal = friendBalances()[id] || 0;
  // breakdown per group
  const keys = [...new Set(all.map(e => e.groupId || ''))];
  const lines = keys.map(k => {
    const pw = pairwise(all.filter(e => (e.groupId || '') === k));
    const v = pw.reduce((s, x) => s + (x.to === me() && x.from === id ? x.amt : x.from === me() && x.to === id ? -x.amt : 0), 0);
    return [k ? ((G(k) || {}).name || 'Deleted group') : 'Non-group expenses', v];
  }).filter(x => Math.abs(x[1]) > 0.004);
  return `<header class="hd"><a class="ib" href="#/friends">←</a><h1>${esc(p.name)}</h1><button class="ib" data-act="editPerson" data-id="${id}">✏️</button></header>
  <section class="card sum"><div class="avs">${avatar(id, 'l')}</div><div class="big">${bal > 0.004 ? `<span class="pos">${esc(p.name)} owes you <b>${money(bal)}</b></span>` : bal < -0.004 ? `<span class="neg">you owe ${esc(p.name)} <b>${money(-bal)}</b></span>` : '<span class="mut">all settled up</span>'}</div>
  ${lines.length ? `<div class="mut small">${lines.map(l => `${esc(l[0])}: ${l[1] > 0 ? 'owes you ' : 'you owe '}${money(Math.abs(l[1]))}`).join(' · ')}</div>` : ''}</section>
  <div class="acts"><button class="btn" data-act="addExpense">Add expense</button><button class="btn alt" data-act="settle" data-f="${bal > 0 ? id : me()}" data-t="${bal > 0 ? me() : id}" data-amt="${Math.abs(bal)}">Settle up</button>${bal > 0.004 ? `<button class="btn alt" data-act="remind" data-id="${id}">Remind</button>` : ''}</div>
  ${expList(all)}`;
}

/* ---------- expense list ---------- */
function expRow(e) {
  const r = e.rate || 1, ic = (CATS[e.cat] || CATS.general)[0], d = new Date(e.date + 'T00:00:00');
  const g = e.groupId ? G(e.groupId) : null;
  let mid, right;
  if (e.pay) {
    const f = e.payers[0].id, t = e.owed[0].id;
    mid = `<b>${esc(pname(f))} paid ${esc(pname(t))}</b><small>Payment${e.notes ? ' · ' + esc(e.notes) : ''}</small>`;
    right = `<span class="mut">${f === me() ? 'you paid' : t === me() ? 'you received' : ''}<br><b>${money(expTotal(e) * r)}</b></span>`;
  } else {
    const tot = expTotal(e), ps = e.payers.length === 1 ? `${pname(e.payers[0].id)} paid ${money(tot, e.cur)}` : `${e.payers.length} people paid ${money(tot, e.cur)}`;
    mid = `<b>${esc(e.desc)}${e.recurring || e.recurFrom ? ' 🔁' : ''}${e.receipt ? ' 📎' : ''}</b><small>${esc(ps)}</small>`;
    const n = myNet(e);
    right = !involves(e, me()) ? '<span class="mut">not involved</span>' : n > 0.004 ? `<span class="pos">you lent<br><b>${money(n)}</b></span>` : n < -0.004 ? `<span class="neg">you borrowed<br><b>${money(-n)}</b></span>` : '<span class="mut">no balance</span>';
  }
  const hay = (e.desc + ' ' + (e.notes || '') + ' ' + (CATS[e.cat] || [])[1] + ' ' + e.payers.concat(e.owed).map(x => pnameS(x.id)).join(' ') + (g ? ' ' + g.name : '')).toLowerCase();
  return `<div class="exp ${e.pay ? 'pay' : ''}" data-act="viewExp" data-id="${e.id}" data-s="${esc(hay)}"><div class="dt">${d.getDate()}<small>${d.toLocaleDateString(undefined, { month: 'short' })}</small></div><div class="ic">${ic}</div><div class="mid">${mid}</div><div class="amt">${right}</div></div>`;
}
function expList(list) {
  if (!list.length) return '<div class="card empty">No expenses yet. Tap <b>＋ Expense</b> to add the first one.</div>';
  const s = list.slice().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created);
  let h = `<input id="q" class="search" data-f="q" placeholder="Search expenses…" value="${esc(ui.q)}"><div id="explist">`, last = '';
  for (const e of s) {
    const k = e.date.slice(0, 7);
    if (k !== last) { last = k; h += `<div class="mh">${new Date(k + '-01T00:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>`; }
    h += expRow(e);
  }
  return h + '</div>';
}

/* ---------- group ---------- */
function vGroup(id) {
  const g = G(id); if (!g || g.deleted) return '<div class="card">Group not found. <a href="#/home">Back</a></div>';
  const list = gexps(id), net = netOf(list), mine = net[me()] || 0;
  const tabs = [['exp', 'Expenses'], ['bal', 'Balances'], ['tot', 'Totals']];
  const body = ui.gtab === 'exp' ? expList(list) : ui.gtab === 'bal' ? groupBalances(g, list, net) : groupTotals(g, list);
  return `<header class="hd"><a class="ib" href="#/home">←</a><h1>${esc(g.emoji)} ${esc(g.name)}</h1><button class="ib" data-act="editGroup" data-id="${id}">⚙️</button></header>
  <section class="card sum"><div class="big">${balLine(mine)}</div><div class="avs">${g.members.map(m => avatar(m, 's')).join('')}</div></section>
  <div class="acts"><button class="btn" data-act="addExpense">Add expense</button><button class="btn alt" data-act="settle" data-g="${id}">Settle up</button><button class="btn alt" data-act="shareGroup" data-id="${id}">Share</button></div>
  <div class="tabs">${tabs.map(([k, l]) => `<button class="${ui.gtab === k ? 'on' : ''}" data-act="gtab" data-t="${k}">${l}</button>`).join('')}</div>${body}`;
}
function groupBalances(g, list, net) {
  const debts = g.simplify ? simplify(net) : pairwise(list.filter(e => true));
  let h = `<div class="card"><h3>Balances</h3>` + g.members.map(m => {
    const v = net[m] || 0;
    return `<div class="line">${avatar(m, 's')}<span>${esc(pname(m))}</span><span class="grow"></span>${Math.abs(v) < 0.005 ? '<span class="mut">settled up</span>' : v > 0 ? `<span class="pos">gets back <b>${money(v)}</b></span>` : `<span class="neg">owes <b>${money(-v)}</b></span>`}</div>`;
  }).join('') + '</div>';
  h += `<div class="card"><div class="between"><h3>${g.simplify ? 'Simplified payments' : 'Who owes whom'}</h3><label class="sw"><input type="checkbox" data-f="gsimplify" data-id="${g.id}" ${g.simplify ? 'checked' : ''}><span>Simplify debts</span></label></div>`;
  h += debts.length ? debts.map(d => `<div class="line">${avatar(d.from, 's')}<span><b>${esc(pname(d.from))}</b> ${owes(d.from)} <b>${esc(pname(d.to))}</b></span><span class="grow"></span><b>${money(d.amt)}</b><button class="btn sm alt" data-act="settle" data-g="${g.id}" data-f="${d.from}" data-t="${d.to}" data-amt="${d.amt}">Settle</button></div>`).join('') : '<div class="mut">Everyone is settled up 🎉</div>';
  return h + '</div>';
}
function groupTotals(g, list) {
  const real = list.filter(e => !e.pay), tot = sum(real.map(e => expTotal(e) * (e.rate || 1)));
  const paid = {}, share = {}, cat = {};
  real.forEach(e => {
    const r = e.rate || 1; e.payers.forEach(p => paid[p.id] = (paid[p.id] || 0) + p.amt * r); e.owed.forEach(o => share[o.id] = (share[o.id] || 0) + o.amt * r);
    cat[e.cat] = (cat[e.cat] || 0) + expTotal(e) * r;
  });
  return `<div class="card"><div class="two"><div><small>Total spent</small><b>${money(tot)}</b></div><div><small>Your share</small><b>${money(share[me()] || 0)}</b></div><div><small>You paid</small><b>${money(paid[me()] || 0)}</b></div></div></div>
  <div class="card"><h3>By person</h3>${g.members.map(m => `<div class="line">${avatar(m, 's')}<span>${esc(pname(m))}</span><span class="grow"></span><small class="mut">paid ${money(paid[m] || 0)} · share ${money(share[m] || 0)}</small></div>`).join('')}</div>
  <div class="card"><h3>By category</h3>${bars(Object.entries(cat).map(([k, v]) => [(CATS[k] || CATS.general)[0] + ' ' + (CATS[k] || CATS.general)[1], v]).sort((a, b) => b[1] - a[1]))}</div>`;
}
function bars(entries) {
  if (!entries.length) return '<div class="mut">Nothing to show yet.</div>';
  const mx = Math.max(...entries.map(e => e[1])) || 1;
  return entries.map(([l, v]) => `<div class="bar"><div class="bl"><span>${esc(l)}</span><b>${money(v)}</b></div><div class="bt"><i style="width:${Math.max(2, v / mx * 100)}%"></i></div></div>`).join('');
}

/* ---------- insights ---------- */
const insAmt = (e, mine) => (mine ? sum(e.owed.filter(o => o.id === me()).map(o => o.amt)) : expTotal(e)) * (e.rate || 1);
function insRow(e, mine) {
  const who = e.payers.length === 1 ? pname(e.payers[0].id) + ' paid' : e.payers.length + ' people paid';
  return `<div class="exp" data-act="viewExp" data-id="${e.id}"><div class="mid"><b>${esc(e.desc)}</b><small>${esc(fmtDate(e.date))} · ${esc(who)}</small></div><div class="amt"><b>${money(insAmt(e, mine))}</b></div></div>`;
}
function insCats(list, cat, mine) {
  const entries = Object.entries(cat).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return '<div class="mut">Nothing to show yet.</div>';
  const f = ui.ins, mx = entries[0][1] || 1;
  return entries.map(([k, v]) => {
    const c = CATS[k] || CATS.general, open = f.open === k;
    let h = `<div class="bar" data-act="insCat" data-c="${esc(k)}" style="cursor:pointer"><div class="bl"><span>${open ? '▾' : '▸'} ${c[0]} ${esc(c[1])}</span><b>${money(v)}</b></div><div class="bt"><i style="width:${Math.max(2, v / mx * 100)}%"></i></div></div>`;
    if (!open) return h;
    const items = list.filter(e => String(e.cat) === k && insAmt(e, mine) > 0).sort((a, b) => f.sort === 'date' ? b.date.localeCompare(a.date) : insAmt(b, mine) - insAmt(a, mine));
    const shown = f.all ? items : items.slice(0, 15);
    h += `<div class="tabs sm">${[['amt', 'High to low'], ['date', 'Newest first']].map(([s, l]) => `<button class="${f.sort === s ? 'on' : ''}" data-act="insSort" data-s="${s}">${l}</button>`).join('')}</div>`;
    h += shown.map(e => insRow(e, mine)).join('');
    if (items.length > shown.length) h += `<button class="btn sm alt" data-act="insAll">Show all ${items.length}</button>`;
    return h;
  }).join('');
}
function vInsights() {
  const f = ui.ins; let list = exps().filter(e => !e.pay);
  if (f.g !== 'all') list = list.filter(e => (e.groupId || 'none') === f.g);
  const t = new Date(); let from = '';
  if (f.p === 'month') from = t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-01';
  else if (f.p === '3m') { const d = new Date(t.getFullYear(), t.getMonth() - 2, 1); from = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-01'; }
  else if (f.p === 'year') from = t.getFullYear() + '-01-01';
  if (from) list = list.filter(e => e.date >= from);
  if (/^\d{4}-\d{2}$/.test(f.p)) list = list.filter(e => e.date.startsWith(f.p));
  const picked = /^\d{4}-\d{2}$/.test(f.p);
  const mine = f.m === 'mine', cat = {}, mon = {}, paid = {};
  let total = 0, share = 0;
  list.forEach(e => {
    const r = e.rate || 1, tt = expTotal(e) * r, ms = sum(e.owed.filter(o => o.id === me()).map(o => o.amt)) * r, v = mine ? ms : tt;
    total += tt; share += ms;
    cat[e.cat] = (cat[e.cat] || 0) + v; const k = e.date.slice(0, 7); mon[k] = (mon[k] || 0) + v;
    e.payers.forEach(p => paid[p.id] = (paid[p.id] || 0) + p.amt * r);
  });
  const months = Object.keys(mon).sort().slice(-12), mx = Math.max(1, ...months.map(k => mon[k]));
  const sel = (k, opts) => `<select data-f="ins" data-k="${k}">${opts.map(([v, l]) => `<option value="${v}" ${f[k] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<header class="hd"><h1>Insights</h1></header>
  <div class="filters">${sel('g', [['all', 'All groups'], ['none', 'Non-group']].concat(groups().map(g => [g.id, g.emoji + ' ' + g.name])))}${sel('p', [['all', 'All time'], ['month', 'This month'], ['3m', 'Last 3 months'], ['year', 'This year'], [picked ? f.p : today().slice(0, 7), 'Choose month…']])}${sel('m', [['total', 'Total spend'], ['mine', 'My share']])}${picked ? `<input type="month" data-f="ins" data-k="p" value="${f.p}" max="${today().slice(0, 7)}" aria-label="Month">` : ''}</div>
  <div class="card"><div class="two"><div><small>Total spent</small><b>${money(total)}</b></div><div><small>Your share</small><b>${money(share)}</b></div><div><small>Expenses</small><b>${list.length}</b></div></div></div>
  <div class="card"><h3>Top 5 spends</h3>${list.length ? list.slice().sort((a, b) => insAmt(b, mine) - insAmt(a, mine)).filter(e => insAmt(e, mine) > 0).slice(0, 5).map(e => insRow(e, mine)).join('') : '<div class="mut">Nothing to show yet.</div>'}</div>
  <div class="card"><h3>By category</h3><div class="mut small">Tap a category to see its expenses.</div>${insCats(list, cat, mine)}</div>
  <div class="card"><h3>By month</h3>${months.length ? `<div class="vb">${months.map(k => `<div class="col" title="${money(mon[k])}"><small>${money(mon[k]).replace(/\.00$/, '')}</small><i style="height:${Math.max(3, mon[k] / mx * 100)}%"></i><small>${new Date(k + '-01T00:00:00').toLocaleDateString(undefined, { month: 'short' })}</small></div>`).join('')}</div>` : '<div class="mut">Nothing to show yet.</div>'}</div>
  <div class="card"><h3>Who paid</h3>${bars(Object.entries(paid).map(([k, v]) => [pname(k), v]).sort((a, b) => b[1] - a[1]))}</div>`;
}

/* ---------- activity ---------- */
function vActivity() {
  const g = S.activity.slice(0, 200);
  return `<header class="hd"><h1>Activity</h1></header>` + (g.length ? g.map(a => {
    const gr = a.gid ? G(a.gid) : null;
    return `<div class="act"><div class="mid"><b>${esc(pname(a.by))}</b> ${esc(a.verb)} <b>${esc(a.desc)}</b>${a.amt ? ' · ' + money(a.amt, a.cur || S.settings.base) : ''}${gr ? ` <span class="mut">in ${esc(gr.name)}</span>` : ''}<small>${fmtTime(a.ts)}</small></div></div>`;
  }).join('') : '<div class="card empty">Nothing yet.</div>');
}

/* ---------- settings ---------- */
function vSettings() {
  const s = S.settings, locked = exps().length > 0;
  return `<header class="hd"><h1>Settings</h1></header>
  <div class="card"><h3>You</h3><div class="fg"><label>I am</label><select data-f="setMe">${people().map(p => `<option value="${p.id}" ${p.id === s.me ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
  <div class="fg"><label>Theme</label><select data-f="setTheme">${[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<option value="${v}" ${s.theme === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  <div class="fg"><label>Main currency ${locked ? '(locked once you have expenses)' : ''}</label><select data-f="setBase" ${locked ? 'disabled' : ''}>${CURS.map(c => `<option ${c === s.base ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>
  <div class="card"><h3>Exchange rates</h3><div class="mut small">Used when you add an expense in another currency. 1 unit of the currency = how many ${esc(s.base)}? Edit anytime — each expense keeps the rate it was saved with.</div>
  ${CURS.filter(c => c !== s.base).map(c => `<div class="line"><span>1 ${c} =</span><span class="grow"></span><input class="rate" type="number" step="any" data-f="setRate" data-c="${c}" value="${esc(s.rates[c] || '')}" placeholder="—"><span>${esc(s.base)}</span></div>`).join('')}</div>
  ${swCard()}
  ${syncCard()}
  <div class="card"><h3>People</h3>${people().map(p => `<div class="line">${avatar(p.id, 's')}<span>${esc(p.name)}${p.id === s.me ? ' (you)' : ''}<small class="mut">${esc([p.phone, p.upi].filter(Boolean).join(' · '))}</small></span><span class="grow"></span><button class="btn sm alt" data-act="editPerson" data-id="${p.id}">Edit</button></div>`).join('')}<button class="btn sm" data-act="newPerson">＋ Add person</button></div>
  <div class="card"><h3>Backup &amp; data</h3><div class="mut small">Everything is stored only in this browser. Back up regularly${s.lastBackup ? ' — last backup ' + fmtTime(s.lastBackup) : ' — you have not backed up yet'}.</div>
  <div class="btns"><button class="btn" data-act="exportJSON">Export backup (JSON)</button><button class="btn alt" data-act="exportCSV">Export CSV</button><button class="btn alt" data-act="importPick">Import file…</button></div>
  <input type="file" id="importFile" accept=".json,application/json" hidden>
  <div class="btns"><button class="btn alt" data-act="loadDemo">Load demo data</button><button class="btn danger" data-act="resetAll">Erase everything</button></div></div>
  <div class="card"><h3>About</h3><div class="mut small">SplitEasy — private, offline-first expense splitting. No account, no server, no tracking. Data never leaves your device unless you export or share it.</div></div>`;
}
