const API_URL = 'https://script.google.com/macros/s/AKfycbxaKPXFLJ137FtaLoSW9mltOOOfYYCTPtjWfD6NUCp8sQWBwUqWO8mLSrK-1DuspLsy/exec';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const U = () => JSON.parse(sessionStorage.u || 'null');

async function api(action, d = {}) {
  const u = U() || {};
  const r = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ action, fid: u.id, ...d }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.err);
  return j.data;
}
function countUp(e) { const n = +e.dataset.n; let i = 0; const st = Math.max(1, Math.ceil(n / 25)); const t = setInterval(() => { i = Math.min(n, i + st); e.textContent = i; if (i >= n) clearInterval(t); }, 30); }
function toast(m, ok) { const t = $('#ts') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'ts' })); t.textContent = m; t.style.background = ok ? '#16a34a' : '#dc2626'; t.style.display = 'block'; setTimeout(() => t.style.display = 'none', 3500); }
function modal(html, btn = 'OK') {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div>${html}<p><button class="btn">${btn}</button></p></div>`;
  m.onclick = e => { if (e.target === m || e.target.tagName === 'BUTTON') m.remove(); };
  document.body.appendChild(m);
}
function theme(t) {
  if (!t) t = localStorage.th || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
  localStorage.th = t; document.documentElement.dataset.theme = t;
}
theme();
const toggleTheme = () => theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

/* ---------- fuzzy name matcher (same code lives in Code.gs) ---------- */
const TITLE_RE = /\b(dr|prof|professor|mr|mrs|ms|miss|er|shri|smt|sri|thiru|mx)\b/g;
const taglist = r => String(r.Tagged || '').split(',').map(x => x.trim()).filter(Boolean);
function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let p = []; for (let j = 0; j <= n; j++) p[j] = j;
  for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
  return p[n];
}
function wordHit(a, b) {
  if (a === b) return 1;
  if (a.length <= 3 || b.length <= 3) return 0;
  const r = 1 - lev(a, b) / Math.max(a.length, b.length);
  return r >= (a.length >= 7 ? .78 : a.length >= 5 ? .8 : .75) ? r : 0;
}
function toks(text) {            // titles, commas, "and" start a new segment (so initials never leak to the next person)
  const s = String(text || '').toLowerCase().replace(TITLE_RE, ' | ').replace(/[,;&\n\r\/()]|\band\b/g, ' | ').replace(/[^a-z0-9|]+/g, ' ').replace(/\|/g, ' | ');
  let seg = 0; const o = [];
  s.split(/\s+/).forEach(t => { if (!t) return; if (t === '|') seg++; else o.push({ t, seg }); });
  return o;
}
function parseName(s) {
  const t = toks(s).map(x => x.t);
  return { words: t.filter(x => x.length > 1).sort((a, b) => b.length - a.length), inits: t.filter(x => x.length === 1 && /[a-z]/.test(x)) };
}
function scoreVariant(v, T) {
  let best = null;
  T.forEach((k, i) => {
    if (k.t.length < 2) return;
    const s0 = wordHit(v.words[0], k.t); if (!s0) return;
    const idx = [i], sims = [s0]; let ok = true;
    for (let w = 1; w < v.words.length && ok; w++) {
      let bj = -1, bs = 0;
      T.forEach((k2, j) => {
        if (k2.seg !== k.seg || idx.indexOf(j) >= 0 || k2.t.length < 2 || Math.abs(j - i) > 4) return;
        const s = wordHit(v.words[w], k2.t);
        if (s > bs || (s && s === bs && Math.abs(j - i) < Math.abs(bj - i))) { bs = s; bj = j; }
      });
      if (bj < 0) ok = false; else { idx.push(bj); sims.push(bs); }
    }
    if (!ok) return;
    const lo = Math.min.apply(null, idx), hi = Math.max.apply(null, idx), S = [];
    for (let q = lo - 1; q >= 0 && T[q].seg === k.seg && T[q].t.length === 1; q--) S.push(T[q].t);
    for (let q = hi + 1; q < T.length && T[q].seg === k.seg && T[q].t.length === 1; q++) S.push(T[q].t);
    const n = v.inits.length, got = v.inits.filter(x => S.indexOf(x) >= 0).length;
    let f = 1, strong = true;
    if (n) { if (!S.length) { f = .88; strong = false; } else if (got === n) f = 1; else if (got) { f = .92; strong = false; } else { f = .55; strong = false; } }
    else { if (S.length) f = .95; strong = v.words.length > 1; }
    const sc = sims.reduce((a, b) => a + b, 0) / sims.length * f;
    if (!best || sc > best.score) best = { score: sc, anchor: i, strong };
  });
  return best;
}
/* people = [{FacultyID, Name, Aliases}] -> [{id,name,score,status:'match'|'maybe'}] */
function matchNames(text, people) {
  const T = toks(text), out = [];
  people.forEach(p => {
    const vs = [p.Name].concat(String(p.Aliases || '').split(/[;|]/)).map(parseName).filter(v => v.words.length);
    let best = null; vs.forEach(v => { const r = scoreVariant(v, T); if (r && (!best || r.score > best.score)) best = r; });
    if (best && best.score >= .6) out.push({ id: p.FacultyID, name: p.Name, score: best.score, anchor: best.anchor, strong: best.strong });
  });
  const by = {}; out.forEach(o => (by[o.anchor] = by[o.anchor] || []).push(o));
  Object.keys(by).forEach(a => { if (by[a].length > 1) by[a].forEach(o => { if (!o.strong) o.score = Math.min(o.score, .79); }); });  // ambiguous "Ashok" -> ask
  out.forEach(o => { o.score = Math.round(o.score * 100) / 100; o.status = o.score >= .8 ? 'match' : 'maybe'; });
  return out.sort((a, b) => b.score - a.score);
}

/* ---------- page shell ---------- */
function boot(role, tabs) {
  const u = U();
  if (!u || u.role !== role) { location.href = 'index.html'; return; }
  const hr = new Date().getHours(), gr = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  document.body.innerHTML = `<header><div class="logo-s">📋</div><b>Daily Report<small>Department Portal</small></b><span class="sp"></span>
  <span class="who">${esc(u.name)}<br>${esc(u.id)} · ${esc(u.role)}</span><div class="av">${esc(((u.name || '?').replace(/^((dr|prof|mr|mrs|ms|er)\.?\s+)+/i, '')[0] || '?').toUpperCase())}</div>
  <button class="ic" id="th" title="Theme">🌓</button><button class="ic" id="lo" title="Logout">⏻</button></header>
  <div class="hello"><div><h2>${gr}, ${esc(u.name)} 👋</h2><p>📅 ${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div><span class="role">${esc(u.role)}</span></div>
  <nav id="nv"></nav><main id="app"></main>`;
  $('#th').onclick = toggleTheme;
  $('#lo').onclick = () => { sessionStorage.clear(); location.href = 'index.html'; };
  tabs.forEach((t, i) => {
    const b = document.createElement('button'); const lb = t[0].split(' '); b.innerHTML = `<i>${lb[0]}</i><span>${esc(lb.slice(1).join(' '))}</span>`;
    b.onclick = () => {
      document.querySelectorAll('nav button').forEach(x => x.classList.remove('on')); b.classList.add('on');
      const a = $('#app'); a.innerHTML = '<div class="spin"></div>';
      t[1](a).catch(e => toast(e.message));
    };
    $('#nv').appendChild(b); if (!i) b.click();
  });
  if (!sessionStorage.seen) {
    sessionStorage.seen = 1;
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div style="max-height:90vh;overflow:auto"><h3>Welcome, ${esc(u.name)} 🙏</h3><p style="text-align:left">Kindly read the instructions:</p>
    <ul style="text-align:left;line-height:1.6;font-size:.9rem">
    <li>Please enter <b>each event as a separate entry</b>. Kindly do not combine multiple events in one entry.</li>
    <li>Enter the details <b>clearly</b>, including the <b>name of the event and the date</b>.</li>
    <li>For an <b>event</b>, mention the <b>number of participants</b>.</li>
    <li>If a <b>resource person</b> is involved, enter the <b>complete resource person details</b> (name, designation, organisation, topic).</li>
    <li>For <b>student participation</b>, enter the <b>student names, event name, date</b> and other necessary details (e.g., venue, organiser, prize/result).</li>
    <li>You may add as many entries as needed on the same day.</li>
    <li>Uploading a proof (PDF / image) is optional but recommended.</li>
    <li>You can edit your entries later from "My Entries".</li></ul>
    <label style="display:flex;gap:8px;align-items:center;text-align:left;color:var(--tx);cursor:pointer"><input type="checkbox" id="ag" style="width:auto;margin:0"> I have read and understood the above instructions.</label>
    <p><button class="btn" id="en" disabled style="opacity:.5">Enter</button></p></div>`;
    document.body.appendChild(m);
    $('#ag', m).onchange = e => { const b = $('#en', m); b.disabled = !e.target.checked; b.style.opacity = e.target.checked ? 1 : .5; };
    $('#en', m).onclick = () => m.remove();
  }
}

/* ---------- entry module (all roles) ---------- */
function confirmDup(dups) {
  return new Promise(res => {
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div style="max-width:640px;max-height:90vh;overflow:auto;text-align:left;border-top-color:var(--or)"><h3>⚠️ Similar entry already exists</h3>
    <p class="mu" style="font-size:.85rem;margin-top:0">Your details are at least 70% similar to ${dups.length} record(s) already in the database. Please check this is not a duplicate. If it is a different event, you can still save.</p>
    ${dups.map(d => `<div class="item fa"><span class="badge warn">${d.score}% match</span> <small>${fmt(d.Date)} · <b>${esc(d.Name)}</b> · ${esc(d.Category)}</small><br>${nl(d.Details.length > 350 ? d.Details.slice(0, 350) + '…' : d.Details)}</div>`).join('')}
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="ghost" data-x="0">✏️ Go back &amp; edit</button><button data-x="1">✅ Save anyway</button></div></div>`;
    m.onclick = e => { const b = e.target.closest('[data-x]'); if (b || e.target === m) { m.remove(); res(!!b && b.dataset.x === '1'); } };
    document.body.appendChild(m);
  });
}

async function entryTab(el) {
  const me = U();
  const [catsAll, dir] = await Promise.all([api('cats'), api('directory')]);
  const cats = catsAll.filter(c => c.Active === 'Yes');
  const nm = id => (dir.find(x => x.FacultyID === id) || {}).Name || id;
  const others = dir.filter(x => x.FacultyID !== me.id).sort((a, b) => String(a.Name).localeCompare(String(b.Name)));
  let edit = null, mine = [], ov = {}, man = new Set(), chips = [], q = '', scope = 'all';
  el.innerHTML = `<div class="card"><h3 id="hd"></h3>
  <div class="g2"><label>Activity Type<select id="ty"><option>Student</option><option>Faculty</option></select></label>
  <label>Category<select id="ca"></select></label></div>
  <label>Details<textarea id="de" rows="5" placeholder="Event name, date, no. of participants, resource person details / student names, venue, result..."></textarea></label>
  <div class="mu" style="font-size:.78rem;font-weight:600">👥 Faculty found in your details <span style="font-weight:400">(this entry is also shown in their accounts – untick if wrong)</span></div>
  <div id="tg" class="tags"></div>
  <label>Tag another faculty manually<select id="tm"><option value="">➕ Select faculty…</option>${others.map(u => `<option value="${esc(u.FacultyID)}">${esc(u.Name)} (${esc(u.FacultyID)})</option>`).join('')}</select></label>
  <label>Proof – PDF / Image (optional, max 5 MB)<input type="file" id="fi" accept=".pdf,image/*"></label>
  <div id="cf" class="mu"></div>
  <div class="row"><button id="sv">💾 Save</button><button id="cn" class="ghost" hidden>Cancel edit</button></div></div>
  <div id="sx"></div>
  <div class="card"><h3>📚 My Entries</h3><div class="g3"><label>Search<input id="qs" placeholder="Search in my entries…"></label>
  <label>Show<select id="sc"><option value="all">All (own + tagged)</option><option value="own">Entered by me</option><option value="tag">Tagged by others</option></select></label></div>
  <div class="row"><button id="cv" class="ghost">⬇ Download CSV</button></div><div id="ls"></div></div>`;

  const isOn = c => c.id in ov ? ov[c.id] : c.status !== 'maybe';
  const getTags = () => chips.filter(isOn).map(c => c.id);
  const renderTags = () => {
    const m = {}; matchNames($('#de').value, others).forEach(x => m[x.id] = x);
    man.forEach(id => { if (!m[id]) m[id] = { id, name: nm(id), score: 1, status: 'manual' }; });
    chips = Object.keys(m).map(k => m[k]);
    $('#tg').innerHTML = chips.length ? chips.map(c => `<label class="tg ${c.status}"><input type="checkbox" data-t="${esc(c.id)}" ${isOn(c) ? 'checked' : ''}> ${esc(c.name)} <small>${c.status === 'manual' ? 'manual' : Math.round(c.score * 100) + '%'}${c.status === 'maybe' ? ' · please confirm' : ''}</small></label>`).join('')
      : '<span class="mu" style="font-size:.78rem">No other faculty name found – the entry will appear only in your account.</span>';
    $('#tg').querySelectorAll('[data-t]').forEach(i => i.onchange = () => { ov[i.dataset.t] = i.checked; });
  };
  let tmr; $('#de').oninput = () => { clearTimeout(tmr); tmr = setTimeout(renderTags, 300); };
  $('#tm').onchange = e => { const v = e.target.value; if (v) { man.add(v); ov[v] = true; e.target.value = ''; renderTags(); } };

  const fill = () => { $('#ca').innerHTML = cats.filter(c => c.Type === $('#ty').value).map(c => `<option>${esc(c.Name)}</option>`).join(''); };
  const head = () => { $('#hd').innerHTML = (edit ? '✏️ Edit Entry' : '➕ New Entry') + ` <small>${edit ? edit.Date : today()}</small>`; $('#cn').hidden = !edit; };
  const reset = () => { edit = null; ov = {}; man = new Set(); ['de', 'fi'].forEach(i => $('#' + i).value = ''); $('#cf').textContent = ''; head(); renderTags(); };
  $('#ty').onchange = fill; $('#cn').onclick = reset; fill(); head(); renderTags();

  const item = r => {
    const own = r.FacultyID === me.id, tg = taglist(r).filter(x => x !== me.id);
    return `<div class="item ${r.Type === 'Student' ? 'st' : 'fa'}${own ? '' : ' tagged'}"><small>${fmt(r.Date)}${own ? '' : ` · 🔗 Added by <b>${esc(r.Name)}</b>`}</small><br>${nl(r.Details)}
    ${tg.length ? `<br><small>👥 With: ${tg.map(i => esc(nm(i))).join(', ')}</small>` : ''}${r.FileURL ? `<br><a href="${r.FileURL}" target="_blank">📎 View proof</a>` : ''}<br>
    ${own ? `<button class="btn sm" data-ed="${r.ID}">Edit</button> <button class="btn sm red" data-del="${r.ID}">Delete</button>` : `<button class="btn sm ghost" data-un="${r.ID}">Not me – remove</button>`}</div>`;
  };
  const view = () => {
    const ql = q.toLowerCase();
    return mine.filter(r => (scope === 'all' || (scope === 'own') === (r.FacultyID === me.id)) && (!ql || (r.Details + ' ' + r.Category + ' ' + r.Name + ' ' + r.Date).toLowerCase().indexOf(ql) >= 0));
  };
  const draw = () => {
    const rows = view(), g = {};
    rows.forEach(r => { g[r.Type] = g[r.Type] || {}; (g[r.Type][r.Category] = g[r.Type][r.Category] || []).push(r); });
    $('#ls').innerHTML = rows.length ? Object.keys(g).map(t => `<h4>${t} Activities</h4>` + Object.keys(g[t]).map(c => `<b>${esc(c)}</b> <span class="badge">${g[t][c].length}</span>` + g[t][c].map(item).join('')).join('')).join('') : '<p class="mu">No entries found.</p>';
    const act = (sel, fn) => $('#ls').querySelectorAll(sel).forEach(b => b.onclick = () => fn(b));
    act('[data-ed]', b => {
      edit = mine.find(r => r.ID === b.dataset.ed); $('#ty').value = edit.Type; fill(); $('#ca').value = edit.Category; $('#de').value = edit.Details;
      const saved = taglist(edit); man = new Set(saved); ov = {};
      matchNames(edit.Details, others).forEach(x => { if (saved.indexOf(x.id) < 0) ov[x.id] = false; });
      $('#cf').textContent = edit.FileURL ? 'Existing proof kept unless you choose a new file.' : ''; head(); renderTags(); scrollTo(0, 0);
    });
    act('[data-del]', async b => { if (!confirm('Delete this entry permanently?')) return; try { await api('delete', { id: b.dataset.del }); toast('Deleted ✔', 1); if (edit && edit.ID === b.dataset.del) reset(); await load(); } catch (e) { toast(e.message); } });
    act('[data-un]', async b => { if (!confirm('Remove this entry from your account? (It stays in the original faculty\'s account.)')) return; try { await api('untag', { id: b.dataset.un }); toast('Removed ✔', 1); await load(); } catch (e) { toast(e.message); } });
  };
  async function load() {
    mine = await api('mine');
    const n = f => mine.filter(f).length;
    $('#sx').innerHTML = `<div class="stats"><div class="stat s1"><i>🧾</i><b data-n="${mine.length}">0</b><span>Total Entries</span></div><div class="stat s2"><i>🎓</i><b data-n="${n(r => r.Type === 'Student')}">0</b><span>Student Activities</span></div><div class="stat s3"><i>👩‍🏫</i><b data-n="${n(r => r.Type === 'Faculty')}">0</b><span>Faculty Activities</span></div><div class="stat s4"><i>📎</i><b data-n="${n(r => r.FileURL)}">0</b><span>With Proof</span></div><div class="stat s5"><i>🔗</i><b data-n="${n(r => r.FacultyID !== me.id)}">0</b><span>Tagged by Others</span></div></div>`;
    $('#sx').querySelectorAll('[data-n]').forEach(countUp);
    draw();
  }
  $('#qs').oninput = e => { q = e.target.value.trim(); draw(); };
  $('#sc').onchange = e => { scope = e.target.value; draw(); };
  $('#cv').onclick = () => {
    const rows = view(); if (!rows.length) return toast('Nothing to export');
    const c = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = [['Date', 'Type', 'Category', 'Details', 'Proof', 'Entered by', 'With']].concat(rows.map(r => [r.Date, r.Type, r.Category, r.Details, r.FileURL, r.Name, taglist(r).map(nm).join(', ')])).map(a => a.map(c).join(',')).join('\r\n');
    dl(new Blob(['\ufeff' + csv], { type: 'text/csv' }), 'My entries ' + today() + '.csv');
  };
  $('#sv').onclick = async () => {
    const de = $('#de').value.trim(), f = $('#fi').files[0];
    if (!de || !$('#ca').value) return toast('Please select type, category and enter the details');
    if (f && f.size > 5e6) return toast('File larger than 5 MB');
    $('#sv').disabled = true;
    try {
      const dups = await api('check', { details: de, id: edit && edit.ID });          // >= 70 % similar records
      if (dups.length && !(await confirmDup(dups))) { $('#sv').disabled = false; return; }
      let file = null;
      if (f) file = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r({ name: f.name, mime: f.type, data: fr.result.split(',')[1] }); fr.readAsDataURL(f); });
      const res = await api(edit ? 'update' : 'save', { id: edit && edit.ID, type: $('#ty').value, category: $('#ca').value, details: de, file, tagged: getTags(), dupOf: dups.length ? dups[0].ID : '' });
      const names = (res && res.tagged) || [];
      modal('<h3>🎉 Thank You!</h3><p>Your data is very helpful for our Department data consolidation and your PBAS preparation as well. Thank you.</p>' +
        (names.length ? `<p>🔗 This entry was also added to: <b>${names.map(esc).join(', ')}</b></p>` : ''));
      reset(); await load();
    } catch (e) { toast(e.message); }
    $('#sv').disabled = false;
  };
  await load();
}

/* ---------- report module (Admin & HOD) ---------- */
const dl = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); };
const wordDoc = (name, html) => dl(new Blob([`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>@page{size:A4;margin:2cm}body{font-family:'Times New Roman',Times,serif;font-size:12pt;line-height:1.4}h1{text-align:center;font-size:17pt;margin:0}h2{text-align:center;font-size:13pt;margin:4pt 0 12pt}h3{font-size:13pt;border-bottom:1px solid #000;margin-top:16pt}table{border-collapse:collapse;width:100%}th,td{border:1px solid #000;padding:4pt;font-size:11pt;vertical-align:top;font-family:'Times New Roman',serif}th{background:#e6e0f5}p{text-align:justify;margin:4pt 0}</style></head><body>${html}</body></html>`], { type: 'application/msword' }), name + '.doc');
const nl = s => esc(s).replace(/\n/g, '<br>');

const fmt = d => String(d).split('-').reverse().join('-');
async function copyTxt(t) {
  try { await navigator.clipboard.writeText(t); } catch (e) { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); }
  toast('Copied ✔', 1);
}
const clean = t => t.replace(/\*\*/g, '').replace(/^#+\s*/gm, '').replace(/^\s*[*-]\s+/gm, '• ');
const mdHtml = t => t.split('\n').map(l => { l = l.trim(); if (!l) return ''; const h = /^#+\s*(.*)/.exec(l); if (h) return `<h3>${esc(h[1].replace(/\*\*/g, ''))}</h3>`;
  return `<p>${esc(l.replace(/^[*-]\s+/, '• ')).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`; }).join('');

async function reportTab(el) {
  const cats = (await api('cats')).filter(c => c.Active === 'Yes');
  const users = await api('directory');   // names of all faculty (works for HOD too)
  const nameOf = id => (users.find(x => x.FacultyID === id) || {}).Name || id;
  const ppl = r => [r.FacultyID].concat(taglist(r));
  const sortU = a => a.slice().sort((x, y) => String(x.Name).localeCompare(String(y.Name)));
  const fqOpts = () => '<option value="">All Faculty</option>' + sortU(users).map(u => `<option value="${esc(u.FacultyID)}">${esc(u.Name)} (${esc(u.FacultyID)})</option>`).join('');
  let cur = [], from, to, G = {};
  el.innerHTML = `<div class="card"><h3>📊 Reports <small>(same date in both fields = single day)</small></h3><div class="g3">
  <label>From<input type="date" id="f" value="${today()}"></label><label>To<input type="date" id="t" value="${today()}"></label>
  <label>Type<select id="ty"><option value="">All</option><option>Student</option><option>Faculty</option></select></label>
  <label>Category<select id="ca"><option value="">All</option>${cats.map(c => `<option>${esc(c.Name)}</option>`).join('')}</select></label>
  <label>Faculty<select id="fq">${fqOpts()}</select></label></div>
  <label>Institution / Department name (report heading)<input id="in" value="${esc(localStorage.inst || '')}" placeholder="e.g. Department of Computer Science, ABC College"></label>
  <div class="row"><button id="ld">🔍 Load</button><button id="ca2" class="ghost">📋 Copy All</button><button id="wd" class="ghost">📄 Word</button><button id="pf" class="ghost">📕 PDF</button></div></div>
  <div id="ou"></div>
  <div class="card"><h3>✨ AI Monthly Report</h3><div class="g3"><label>Provider<select id="pv"><option value="gemini">Google Gemini</option><option value="groq">Groq</option></select></label>
  <label>API Key<input type="password" id="ky" autocomplete="off" value="${esc(localStorage.aik || '')}" placeholder="Paste API key"></label></div>
  <label style="display:flex;gap:8px;align-items:center;color:var(--tx)"><input type="checkbox" id="rm" style="width:auto;margin:0" ${localStorage.aik ? 'checked' : ''}> Remember key on this device</label>
  <div class="row"><button id="ai">✨ Generate AI Report</button></div><div id="ao"></div></div>`;
  $('#pv').value = localStorage.aip || 'gemini';
  const filt = rows => rows.filter(r => (!$('#ty').value || r.Type === $('#ty').value) && (!$('#ca').value || r.Category === $('#ca').value) &&
    (!$('#fq').value || ppl(r).indexOf($('#fq').value) >= 0));
  const group = () => { G = {}; cur.forEach(r => (G[r.Type + ' Activities – ' + r.Category] = G[r.Type + ' Activities – ' + r.Category] || []).push(r)); return G; };
  const sumRows = () => { const m = {}; cur.forEach(r => { const k = r.Type + '|' + r.Category; m[k] = (m[k] || 0) + 1; }); return cats.filter(c => !$('#ty').value || c.Type === $('#ty').value).map(c => [c.Type, c.Name, m[c.Type + '|' + c.Name] || 0]); };
  const sumHtml = () => { const r = sumRows();
    const blk = (t, l) => { const a = r.filter(x => x[0] === t);
      return `<table style="font-size:10pt"><tr><th colspan=3 align=center>${l}</th></tr><tr><th width=14%>S.No</th><th>Category</th><th width=18%>Count</th></tr>` +
        a.map((x, i) => `<tr><td align=center>${i + 1}</td><td>${esc(x[1])}</td><td align=center>${x[2]}</td></tr>`).join('') +
        `<tr><td></td><td><b>Total</b></td><td align=center><b>${a.reduce((n, x) => n + x[2], 0)}</b></td></tr></table>`; };
    return `<table style="border:none;width:100%"><tr><td valign=top style="border:none;width:50%;padding:0 5pt 0 0">${blk('Faculty', 'Faculty Activities')}</td><td valign=top style="border:none;width:50%;padding:0 0 0 5pt">${blk('Student', 'Student Activities')}</td></tr></table>`; };
  const facW = r => esc(r.Name) + (taglist(r).length ? '<br><i>with: ' + taglist(r).map(i => esc(nameOf(i))).join(', ') + '</i>' : '');
  const partHtml = () => { const m = {}; cur.forEach(r => ppl(r).forEach(id => { (m[id] = m[id] || { o: 0, t: 0 })[id === r.FacultyID ? 'o' : 't']++; }));
    const a = Object.keys(m).map(id => ({ n: nameOf(id), o: m[id].o, t: m[id].t })).sort((x, y) => (y.o + y.t) - (x.o + x.t));
    return '<table><tr><th width=8%>S.No</th><th>Faculty</th><th width=16%>Entered</th><th width=16%>Tagged in</th><th width=14%>Total</th></tr>' + a.map((x, i) => `<tr><td align=center>${i + 1}</td><td>${esc(x.n)}</td><td align=center>${x.o}</td><td align=center>${x.t}</td><td align=center><b>${x.o + x.t}</b></td></tr>`).join('') + '</table>'; };
  const inst = () => { localStorage.inst = $('#in').value.trim(); return localStorage.inst || 'Department'; };
  const period = () => from === to ? fmt(from) : fmt(from) + ' to ' + fmt(to);
  async function load() {
    from = $('#f').value; to = $('#t').value;
    const raw = await api('range', { from, to });
    cur = filt(raw); group();
    $('#ou').innerHTML = `<div class="stats"><div class="stat s1"><i>🧾</i><b data-n="${cur.length}">0</b><span>Total Entries</span></div><div class="stat s2"><i>🎓</i><b data-n="${cur.filter(r => r.Type === 'Student').length}">0</b><span>Student Activities</span></div><div class="stat s3"><i>👩‍🏫</i><b data-n="${cur.filter(r => r.Type === 'Faculty').length}">0</b><span>Faculty Activities</span></div><div class="stat s4"><i>👥</i><b data-n="${new Set([].concat.apply([], cur.map(ppl))).size}">0</b><span>Faculty Participated</span></div></div><div class="card"><h3>📊 Consolidated Summary</h3><div class="tw">${sumHtml()}</div></div>
    <div class="card"><h3>👥 Faculty-wise Participation <small>(own + tagged)</small></h3><div class="tw">${partHtml()}</div></div>
    <div class="card"><h3>📝 Event-wise Details</h3>${Object.keys(G).map((k, gi) => `<h4>${esc(k)} <span class="badge">${G[k].length}</span> <button class="btn sm ghost" data-cg="${gi}">📋 Copy all</button></h4>` + G[k].map(r =>
      `<div class="item ${r.Type === 'Student' ? 'st' : 'fa'}"><small>${fmt(r.Date)} · <b>${esc(r.Name)}</b> (${esc(r.FacultyID)})${r.DupOf ? ' <span class="badge warn">⚠ similar to #' + esc(r.DupOf) + '</span>' : ''}</small><br>${nl(r.Details)}${taglist(r).length ? '<br><small>👥 With: ' + taglist(r).map(i => esc(nameOf(i))).join(', ') + '</small>' : ''}${r.FileURL ? `<br><a href="${r.FileURL}" target="_blank">📎 Proof</a>` : ''}
      <br><button class="btn sm" data-cp="${cur.indexOf(r)}">📋 Copy</button></div>`).join('')).join('') || '<p class="mu">No entries.</p>'}</div>`;
    el.querySelectorAll('[data-n]').forEach(countUp);
    el.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => copyTxt(cur[b.dataset.cp].Details));
    el.querySelectorAll('[data-cg]').forEach(b => b.onclick = () => copyTxt(G[Object.keys(G)[b.dataset.cg]].map(r => r.Details).join('\n\n')));
  }
  $('#ld').onclick = () => load().catch(e => toast(e.message));
  $('#ca2').onclick = () => cur.length ? copyTxt(cur.map(r => r.Details).join('\n\n')) : toast('Load data first');
  $('#wd').onclick = () => {
    if (!cur.length) return toast('Load data first'); group(); let n = 0;
    wordDoc('Report ' + period(), `<h1>${esc(inst())}</h1><h2>Daily Activity Report<br>${period()}</h2><h3>1. Category-wise Summary</h3>
    ${sumHtml()}<h3>2. Event-wise Details</h3>` +
      Object.keys(G).map(k => `<p><b>${esc(k)}</b> (${G[k].length})</p><table><tr><th width=6%>S.No</th><th width=14%>Date</th><th width=22%>Faculty</th><th>Details</th></tr>${G[k].map((r, i) => `<tr><td>${i + 1}</td><td>${fmt(r.Date)}</td><td>${facW(r)}</td><td>${nl(r.Details)}</td></tr>`).join('')}</table><br>`).join('') + '<h3>3. Faculty-wise Participation</h3>' + partHtml());
  };
  $('#pf').onclick = () => {
    if (!cur.length) return toast('Load data first'); group();
    const d = new jspdf.jsPDF(); d.setFont('times', 'bold'); d.setFontSize(15); d.text(inst(), 105, 16, { align: 'center' });
    d.setFontSize(12); d.text('Daily Activity Report', 105, 23, { align: 'center' }); d.setFont('times', 'normal'); d.text(period(), 105, 29, { align: 'center' });
    const st = { font: 'times', fontSize: 10.5, textColor: 0, lineColor: [0, 0, 0], lineWidth: .2 }, hs = { font: 'times', fontStyle: 'bold', fillColor: [109, 40, 217], textColor: 255 };
    const sr = sumRows(), y0 = 35;
    const mk = (t, l, left, right) => { const a = sr.filter(x => x[0] === t);
      d.autoTable({ startY: y0, theme: 'grid', margin: { left, right }, styles: { ...st, fontSize: 10, cellPadding: 1.8 }, headStyles: { ...hs, halign: 'center' },
        head: [[{ content: l, colSpan: 3 }], ['S.No', 'Category', 'Count']], body: a.map((x, i) => [i + 1, x[1], x[2]]).concat([['', 'Total', a.reduce((n, x) => n + x[2], 0)]]),
        columnStyles: { 0: { cellWidth: 11, halign: 'center' }, 2: { cellWidth: 14, halign: 'center' } },
        didParseCell: h => { if (h.section === 'body' && h.row.index === a.length) h.cell.styles.fontStyle = 'bold'; } });
      return d.lastAutoTable.finalY; };
    const y1 = mk('Faculty', 'Faculty Activities', 14, 108), y2 = mk('Student', 'Student Activities', 108, 14); d.lastAutoTable.finalY = Math.max(y1, y2);
    Object.keys(G).forEach(k => d.autoTable({ startY: d.lastAutoTable.finalY + 8, theme: 'grid', styles: st, headStyles: hs,
      head: [[{ content: k + ' (' + G[k].length + ')', colSpan: 4, styles: { halign: 'left' } }], ['S.No', 'Date', 'Faculty', 'Details']],
      columnStyles: { 0: { cellWidth: 14 }, 1: { cellWidth: 24 }, 2: { cellWidth: 36 } }, body: G[k].map((r, i) => [i + 1, fmt(r.Date), r.Name + (taglist(r).length ? '\nwith: ' + taglist(r).map(nameOf).join(', ') : ''), r.Details]) }));
    const pg = d.getNumberOfPages(); for (let i = 1; i <= pg; i++) { d.setPage(i); d.setFont('times', 'normal'); d.setFontSize(9); d.text('Page ' + i + ' of ' + pg, 105, 290, { align: 'center' }); }
    d.save('Report ' + period() + '.pdf');
  };
  $('#ai').onclick = async () => {
    from = $('#f').value; to = $('#t').value; const key = $('#ky').value.trim(), provider = $('#pv').value;
    if (!key) return toast('Please paste your API key');
    if ($('#rm').checked) { localStorage.aik = key; localStorage.aip = provider; } else { localStorage.removeItem('aik'); localStorage.removeItem('aip'); }
    $('#ai').disabled = true; toast('Generating… please wait', 1);
    try {
      const txt = await api('ai', { from, to, key, provider });
      $('#ao').innerHTML = `<h4>Preview (editable)</h4><textarea id="at" rows="18" style="font-family:'Times New Roman',serif;font-size:1rem">${esc(txt)}</textarea>
      <div class="row"><button id="aw">📄 Word</button><button id="ap">📕 PDF</button><button id="ac" class="ghost">📋 Copy</button></div>`;
      $('#ac').onclick = () => copyTxt(clean($('#at').value));
      $('#aw').onclick = () => wordDoc('AI Report ' + period(), `<h1>${esc(inst())}</h1><h2>Activity Report<br>${period()}</h2>${mdHtml($('#at').value)}`);
      $('#ap').onclick = () => {
        const d = new jspdf.jsPDF(); d.setFont('times', 'bold'); d.setFontSize(15); d.text(inst(), 105, 16, { align: 'center' });
        d.setFontSize(12); d.text('Activity Report', 105, 23, { align: 'center' }); d.setFont('times', 'normal'); d.text(period(), 105, 29, { align: 'center' });
        d.setFontSize(12); let y = 40; clean($('#at').value).split('\n').forEach(p => d.splitTextToSize(p, 175).forEach(l => { if (y > 280) { d.addPage(); y = 20; } d.text(l, 17, y); y += 6.5; }));
        const pg = d.getNumberOfPages(); for (let i = 1; i <= pg; i++) { d.setPage(i); d.setFontSize(9); d.text('Page ' + i + ' of ' + pg, 105, 290, { align: 'center' }); }
        d.save('AI Report ' + period() + '.pdf');
      };
    } catch (e) { toast(e.message); }
    $('#ai').disabled = false;
  };
  load().catch(e => toast(e.message));
}

/* ---------- admin modules ---------- */
async function catTab(el) {
  const draw = async () => {
    const c = await api('cats');
    el.innerHTML = `<div class="card"><h3>🗂 Add Category</h3><div class="g2"><label>Type<select id="ty"><option>Student</option><option>Faculty</option></select></label>
    <label>Name<input id="nm"></label></div><div class="row"><button id="ad">Add</button></div></div>
    <div class="card"><div class="tw"><table><tr><th>Type</th><th>Category</th><th>Status</th><th></th></tr>${c.map(x => `<tr><td>${x.Type}</td><td>${esc(x.Name)}</td><td>${x.Active}</td>
    <td><button class="btn sm ${x.Active === 'Yes' ? 'red' : ''}" data-r="${x._row}" data-a="${x.Active === 'Yes' ? 'No' : 'Yes'}">${x.Active === 'Yes' ? 'Disable' : 'Enable'}</button></td></tr>`).join('')}</table></div></div>`;
    $('#ad').onclick = async () => { if (!$('#nm').value.trim()) return; await api('addCat', { type: $('#ty').value, name: $('#nm').value.trim() }); draw(); };
    el.querySelectorAll('[data-r]').forEach(b => b.onclick = async () => { await api('setCat', { row: +b.dataset.r, active: b.dataset.a }); draw(); });
  };
  await draw();
}
async function userTab(el) {
  const draw = async () => {
    const u = await api('users');
    el.innerHTML = `<div class="card"><h3>👥 Add / Edit User</h3><div class="g3"><label>Faculty ID<input id="ui"></label><label>Name<input id="un"></label>
    <label>Role<select id="ur"><option>Faculty</option><option>HOD</option><option>Admin</option></select></label></div>
    <label>Aliases <small>(optional – other ways the name is written, separated by ;)</small><input id="ua" placeholder="e.g. Ashok R; R. Ashok Kumar; Hari Krishnan"></label><input type="hidden" id="uo">
    <div class="row"><button id="us">Save</button></div></div><div class="card"><div class="tw"><table><tr><th>ID</th><th>Name</th><th>Role</th><th>Aliases</th><th></th></tr>
    ${u.map(x => `<tr><td>${esc(x.FacultyID)}</td><td>${esc(x.Name)}</td><td>${x.Role}</td><td>${esc(x.Aliases || '')}</td><td><button class="btn sm" data-e="${x._row}">Edit</button> <button class="btn sm red" data-d="${x._row}">Del</button></td></tr>`).join('')}</table></div></div>`;
    $('#us').onclick = async () => { if (!$('#ui').value.trim() || !$('#un').value.trim()) return toast('ID and name required');
      await api('saveUser', { id: $('#ui').value.trim(), name: $('#un').value.trim(), role: $('#ur').value, aliases: $('#ua').value.trim(), old: $('#uo').value }); draw(); };
    el.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { const x = u.find(y => y._row == b.dataset.e); $('#ui').value = $('#uo').value = x.FacultyID; $('#un').value = x.Name; $('#ur').value = x.Role; $('#ua').value = x.Aliases || ''; scrollTo(0, 0); });
    el.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { if (confirm('Delete user?')) { await api('delUser', { row: +b.dataset.d }); draw(); } });
  };
  await draw();
}
async function toolsTab(el) {
  el.innerHTML = `<div class="card"><h3>🔁 Duplicate Finder</h3><div class="g3"><label>From<input type="date" id="f" value="${today().slice(0, 8)}01"></label><label>To<input type="date" id="t" value="${today()}"></label></div>
  <div class="row"><button id="sc">🔍 Scan (70% or more similar)</button></div><div id="dr"></div></div>
  <div class="card"><h3>🔗 Re-scan faculty names in old entries</h3><p class="mu" style="font-size:.85rem">Reads all existing entries, fuzzy-matches faculty names written in the details and adds those entries to the matched faculty accounts. Existing tags are kept.</p>
  <div class="row"><button id="rt">Run re-scan</button></div></div>`;
  const scan = async () => {
    $('#sc').disabled = true;
    try {
      const c = await api('dupscan', { from: $('#f').value, to: $('#t').value });
      $('#dr').innerHTML = c.length ? c.map(g => `<h4>Group <span class="badge warn">${g.score}% similar</span> · ${g.items.length} entries</h4>` + g.items.map(r => `<div class="item fa"><small>#${esc(r.ID)} · ${fmt(r.Date)} · <b>${esc(r.Name)}</b> · ${esc(r.Category)}</small><br>${nl(r.Details)}<br><button class="btn sm red" data-x="${esc(r.ID)}">Delete this</button></div>`).join('')).join('') : '<p class="mu">🎉 No duplicates found in this period.</p>';
      el.querySelectorAll('[data-x]').forEach(b => b.onclick = async () => { if (!confirm('Delete this entry permanently?')) return; try { await api('delete', { id: b.dataset.x }); toast('Deleted ✔', 1); await scan(); } catch (e) { toast(e.message); } });
    } catch (e) { toast(e.message); }
    $('#sc').disabled = false;
  };
  $('#sc').onclick = scan;
  $('#rt').onclick = async () => { $('#rt').disabled = true; try { const r = await api('retag'); toast(r.updated + ' of ' + r.entries + ' entries updated', 1); } catch (e) { toast(e.message); } $('#rt').disabled = false; };
}
async function logTab(el) {
  const l = await api('logs');
  el.innerHTML = `<div class="card"><h3>🕵️ Login & Activity Log <small>(last 300)</small></h3><div class="tw"><table><tr><th>Time</th><th>ID</th><th>Name</th><th>Action</th></tr>
  ${l.map(x => `<tr><td>${x.Time}</td><td>${esc(x.FacultyID)}</td><td>${esc(x.Name)}</td><td>${esc(x.Action)}</td></tr>`).join('')}</table></div></div>`;
}
