'use strict';
/* SplitEasy boot, import flow, routing hooks, service worker. */

let pendingImport = null;
const liveCount = a => (a || []).filter(x => !x.deleted).length;

function openImport() {
  const d = pendingImport, pristine = !groups().length && !exps().length;
  let body = `<p>This file has <b>${liveCount(d.groups)}</b> group(s), <b>${liveCount(d.expenses)}</b> expense(s) and <b>${liveCount(d.people)}</b> people.</p>`, footer;
  if (pristine) {
    const cur = me() ? pnameS(me()).toLowerCase() : '';
    body += `<div class="fg"><label>Which person are you?</label><select id="impMe">${(d.people || []).filter(p => !p.deleted).map(p => `<option value="${p.id}" ${p.name.toLowerCase() === cur ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>`;
    footer = '<button class="btn wide" data-act="importSetup">Import</button>';
  } else {
    body += '<p class="mut"><b>Merge</b> adds new items and keeps whichever copy was edited most recently (best for syncing with friends). <b>Replace</b> erases this device’s data first.</p>';
    footer = '<div class="btns"><button class="btn" data-act="importMerge">Merge</button><button class="btn danger" data-act="importReplace">Replace</button></div>';
  }
  showModal('Import data', body, footer);
}
function finishImport(mode, meId) {
  try { applyImport(pendingImport, mode); } catch (e) { setErr(e.message); alert(e.message); return; }
  if (meId) S.settings.me = meId;
  pendingImport = null; save(); closeModal();
  if (!me() || !P(me()) || P(me()).deleted) { pickMe(); return; }
  render(); toast('Import complete');
}
function pickMe() {
  showModal('Who are you?', `<p class="mut">Choose your name so “You” shows correctly.</p><div class="fg"><select id="pickMe">${people().map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}<option value="">I’m not listed — add me…</option></select></div><div class="fg" id="pickNew" style="display:none"><input id="pickName" placeholder="Your name" autocomplete="off"></div>`, '<div id="ferr" class="err"></div><button class="btn wide" data-act="pickMeSave">Continue</button>');
  $('#pickMe').addEventListener('change', e => { $('#pickNew').style.display = e.target.value ? 'none' : ''; });
  const x = $('.sh-h .ib'); if (x) x.remove();
}
Object.assign(ACT, {
  importSetup() { finishImport('replace', $('#impMe') && $('#impMe').value); },
  importMerge() { finishImport('merge'); },
  importReplace() { if (confirm('Replace all data on this device with the file?')) finishImport('replace'); },
  pickMeSave() {
    let id = $('#pickMe').value;
    if (!id) { const n = $('#pickName').value.trim(); if (!n) return setErr('Enter your name'); const p = touch({ id: uid(), name: n }); S.people.push(p); id = p.id; }
    S.settings.me = id; save(); closeModal(); render();
  }
});
document.addEventListener('change', ev => {
  const t = ev.target; if (t.id !== 'importFile' || !t.files[0]) return;
  const rd = new FileReader();
  rd.onload = () => {
    try { const d = JSON.parse(rd.result); if (d.app !== 'spliteasy') throw new Error('This is not a SplitEasy backup file.'); pendingImport = d; openImport(); }
    catch (e) { alert('Could not read that file: ' + e.message); }
    t.value = '';
  };
  rd.readAsText(t.files[0]);
});

window.addEventListener('hashchange', () => { if (/^#join=/.test(location.hash)) return; ui.q = ''; ui.gtab = 'exp'; if (me()) render(); });
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else if (me() && processRecurring()) render(); });

(async function boot() {
  await load(); applyTheme();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { }
  const join = parseJoin();
  if (!me() || !P(me())) { S.settings.me = null; if (join) offerJoin(join); else onboarding(); }
  else { processRecurring(); render(); if (join) offerJoin(join); }
  syncStart();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => { });
})();
