'use strict';
/* SplitEasy optional cloud sync (Supabase REST, no libraries).
   Every record (person/group/expense/activity) is one row. Last-writer-wins by `updated`.
   Local `sp` = the `updated` value that was last synced, so only changed records are pushed. */

const Sync = { state: 'off', err: '', busy: false, kickT: null, at: 0 };
let syf = null, pendingJoin = null;
const KINDS = { person: () => S.people, group: () => S.groups, expense: () => S.expenses, activity: () => S.activity };
const recTime = r => r.updated || r.ts || 0;
const syncCfg = () => (S.settings.sync && S.settings.sync.url && S.settings.sync.space) ? S.settings.sync : null;
const sHeaders = c => ({ apikey: c.key, Authorization: 'Bearer ' + c.key, 'x-space': c.space, 'Content-Type': 'application/json' });

async function api(c, path, opt) {
  const r = await fetch(c.url.replace(/\/+$/, '') + '/rest/v1/' + path, Object.assign({ headers: sHeaders(c) }, opt));
  if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error('HTTP ' + r.status + (t ? ' – ' + t.slice(0, 140) : '')); }
  return r;
}
function applyRecord(kind, data) {
  const arr = KINDS[kind] && KINDS[kind](); if (!arr) return false;
  data.sp = recTime(data);
  const i = arr.findIndex(x => x.id === data.id);
  if (i < 0) { arr.push(data); return true; }
  if (recTime(data) > recTime(arr[i])) { arr[i] = data; return true; }
  if (recTime(data) === recTime(arr[i])) arr[i].sp = recTime(data);
  return false;
}
async function syncPull(c) {
  let changed = false;
  for (let g = 0; g < 400; g++) {
    const r = await api(c, `records?select=kind,data,srv&space=eq.${encodeURIComponent(c.space)}&srv=gt.${c.lastSrv || 0}&order=srv.asc&limit=500`), rows = await r.json();
    for (const row of rows) { if (applyRecord(row.kind, row.data)) changed = true; c.lastSrv = Math.max(c.lastSrv || 0, row.srv); }
    if (rows.length < 500) break;
  }
  return changed;
}
async function syncPush(c) {
  let n = 0;
  for (const kind in KINDS) {
    const pend = KINDS[kind]().filter(r => (r.sp || 0) < recTime(r));
    for (let i = 0; i < pend.length; i += 20) {
      const chunk = pend.slice(i, i + 20), times = chunk.map(recTime);
      const body = chunk.map((r, k) => { const d = Object.assign({}, r); delete d.sp; return { space: c.space, kind, id: r.id, data: d, updated: times[k] }; });
      await api(c, 'records?on_conflict=space,kind,id', { method: 'POST', headers: Object.assign(sHeaders(c), { Prefer: 'resolution=merge-duplicates,return=minimal' }), body: JSON.stringify(body) });
      chunk.forEach((r, k) => r.sp = times[k]); n += chunk.length;
    }
  }
  return n;
}
function syncPill() {
  if (!syncCfg()) return '<span id="sy"></span>';
  const m = { ok: ['☁️', 'synced'], syncing: ['🔄', 'syncing…'], offline: ['📴', 'offline'], error: ['⚠️', 'sync error'], off: ['☁️', 'sync'] }[Sync.state] || ['☁️', 'sync'];
  return `<button id="sy" class="syp ${Sync.state}" data-act="syncNow">${m[0]} ${m[1]}</button>`;
}
function setSync(st) { Sync.state = st; const el = $('#sy'); if (el) el.outerHTML = syncPill(); }
async function syncNow() {
  const c = syncCfg(); if (!c || Sync.busy) return;
  if (!navigator.onLine) { setSync('offline'); return; }
  Sync.busy = true; if (Sync.state !== 'ok') setSync('syncing');
  try {
    const ch = await syncPull(c); await syncPush(c);
    if (ch) { S.activity.sort((a, b) => b.ts - a.ts); S.activity.length = Math.min(S.activity.length, 500); }
    Sync.at = now(); Sync.err = ''; save(true); setSync('ok');
    if (ch && me()) render();
  } catch (e) { Sync.err = e.message; setSync(navigator.onLine ? 'error' : 'offline'); }
  finally { Sync.busy = false; }
}
function syncKick() { if (!syncCfg()) return; clearTimeout(Sync.kickT); Sync.kickT = setTimeout(syncNow, 700); }
function syncStart() {
  setInterval(() => { if (!document.hidden && syncCfg()) syncNow(); }, 5000);
  window.addEventListener('online', syncNow);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  syncNow();
}

/* ---------- setup, invite, join ---------- */
const randCode = () => { const a = new Uint8Array(20); crypto.getRandomValues(a); return [...a].map(x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join(''); };
function openSyncSetup(o) {
  const c = S.settings.sync || {};
  syf = { url: c.url || '', key: c.key || '', space: c.space || '', join: !!(o && o.join) };
  showModal('Cloud sync', syncSetupHtml(), '<button class="btn wide" data-act="syConnect">Connect &amp; sync</button>');
}
function syncSetupHtml() {
  return `<p class="mut small">Free backend on <b>Supabase</b> that you own. Setup takes ~5 minutes — see <b>SYNC_SETUP.md</b>. Everyone sharing expenses uses the same three values (or the invite link).</p>
  <div class="fg"><label>Project URL</label><input data-f="syf" data-k="url" value="${esc(syf.url)}" placeholder="https://abcdxyz.supabase.co" autocomplete="off"></div>
  <div class="fg"><label>Anon / publishable key</label><input data-f="syf" data-k="key" value="${esc(syf.key)}" placeholder="eyJ… or sb_publishable_…" autocomplete="off"></div>
  <div class="fg"><label>Space code (acts like a shared password)</label><div class="r"><input data-f="syf" data-k="space" value="${esc(syf.space)}" placeholder="long secret code" autocomplete="off"><button type="button" class="btn sm alt" data-act="syGen">Generate</button></div></div>`;
}
async function connectSync(cfg, silent) {
  const c = { url: cfg.url.trim().replace(/\/+$/, ''), key: cfg.key.trim(), space: cfg.space.trim(), lastSrv: 0 };
  if (!/^https:\/\/.+/.test(c.url)) throw new Error('Project URL must start with https://');
  if (!c.key) throw new Error('Enter the anon key'); if (c.space.length < 12) throw new Error('Space code must be at least 12 characters (use Generate)');
  await api(c, 'records?select=id&limit=1');
  S.settings.sync = c;
  ['people', 'groups', 'expenses', 'activity'].forEach(k => S[k].forEach(r => r.sp = 0));
  save(true); await syncNow();
}
function inviteLink() {
  const c = syncCfg(), t = btoa(unescape(encodeURIComponent(JSON.stringify({ u: c.url, k: c.key, s: c.space }))));
  return location.href.split('#')[0] + '#join=' + t;
}
function parseJoin() {
  const m = location.hash.match(/^#join=(.+)$/); if (!m) return null;
  try { const j = JSON.parse(decodeURIComponent(escape(atob(m[1])))); return { url: j.u, key: j.k, space: j.s }; } catch (e) { return null; }
}
Object.assign(ACT, {
  syncNow() { if (!syncCfg()) return; syncNow(); },
  openSync() { openSyncSetup(); },
  syGen() { syf.space = randCode(); $('.sh-b').innerHTML = syncSetupHtml(); },
  async syConnect() {
    setErr(''); const btn = $('[data-act=syConnect]'); btn.disabled = true; btn.textContent = 'Connecting…';
    try {
      await connectSync(syf); const j = syf.join; closeModal();
      if (!me()) { if (people().length) pickMe(); else onboarding(); } else { render(); toast('Sync connected'); }
    } catch (e) { setErr('Could not connect: ' + e.message); btn.disabled = false; btn.textContent = 'Connect & sync'; }
  },
  syInvite() {
    const l = inviteLink();
    showModal('Invite friends', `<p class="mut small">Anyone with this link can join and edit this shared space. Send it only to people you split with.${location.protocol === 'file:' ? '<br><b>Note:</b> you are running from a local file, so the link will not open for others. Host the app first (see HOSTING.md) and create the invite from the hosted copy.' : ''}</p><div class="fg"><textarea rows="4" readonly id="invL">${esc(l)}</textarea></div>`,
      '<div class="btns"><button class="btn" data-act="syShare">Share</button><button class="btn alt" data-act="syCopy">Copy link</button></div>');
  },
  syShare() { shareText('Join our shared expenses on SplitEasy: ' + inviteLink()); },
  syCopy() { const l = inviteLink(); (navigator.clipboard ? navigator.clipboard.writeText(l) : Promise.reject()).then(() => toast('Link copied'), () => { $('#invL').select(); }); },
  syOff() { if (!confirm('Stop syncing on this device? Your local data stays; the cloud copy is untouched.')) return; delete S.settings.sync; save(true); render(); },
  obJoin() { closeModal(); openSyncSetup({ join: true }); },
  async joinAccept() {
    const cfg = pendingJoin; pendingJoin = null; const btn = $('[data-act=joinAccept]'); btn.disabled = true; btn.textContent = 'Joining…';
    try { await connectSync(cfg); history.replaceState(null, '', location.pathname + location.search); closeModal(); if (!me()) { if (people().length) pickMe(); else onboarding(); } else { render(); toast('Joined shared space'); } }
    catch (e) { pendingJoin = cfg; setErr('Could not join: ' + e.message); btn.disabled = false; btn.textContent = 'Join'; }
  }
});
function offerJoin(cfg) {
  pendingJoin = cfg;
  showModal('Join shared expenses?', `<p>You were invited to a shared SplitEasy space. Joining will download the shared groups and expenses to this device and keep them in sync.</p><p class="mut small">Server: ${esc(cfg.url)}</p>`, '<div class="btns"><button class="btn" data-act="joinAccept">Join</button><button class="btn alt" data-act="closeModal">Not now</button></div>');
}
document.addEventListener('input', ev => { const t = ev.target; if (t.dataset.f === 'syf' && syf) syf[t.dataset.k] = t.value; });
function syncCard() {
  const c = syncCfg();
  if (!c) return `<div class="card"><h3>☁️ Cloud sync</h3><div class="mut small">Keep everyone's phones in sync and your data safe in the cloud (free Supabase project that you own). Optional — the app works fully without it.</div><div class="btns"><button class="btn" data-act="openSync">Set up sync</button></div></div>`;
  return `<div class="card"><h3>☁️ Cloud sync ${syncPill()}</h3><div class="mut small">${esc(c.url.replace('https://', ''))}${Sync.at ? ' · last sync ' + fmtTime(Sync.at) : ''}${Sync.err ? '<br><span class="neg">' + esc(Sync.err) + '</span>' : ''}</div>
  <div class="btns"><button class="btn" data-act="syInvite">Invite friends</button><button class="btn alt" data-act="syncNow">Sync now</button><button class="btn danger" data-act="syOff">Disconnect</button></div></div>`;
}
