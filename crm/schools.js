/* Anvaaya CRM - "Schools Software" tab (24-Dec-2026). Self-contained: app.js only calls AnvSchools.init() after sign-in
   and AnvSchools.screen() from its router. Admin logins only; the database refuses everyone else as well.
   Data: public.crm_schools() and public.crm_school_activity(id). Every value is HTML-escaped before it reaches the page. */
(() => {
  'use strict';
  let B = null, ROWS = null, ST = null;
  const PAGE = 50, NAME = 'Schools Software';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = v => v == null ? '' : String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => (v == null || v === '' ? 0 : Number(v));
  const fmtN = v => num(v).toLocaleString('en-IN');
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ist = v => { const d = new Date(v); return isNaN(d) ? null : new Date(d.getTime() + 5.5 * 3600e3).toISOString(); };
  const fmtD = v => { if (!v) return ''; const i = /^\d{4}-\d\d-\d\d$/.test(v) ? v : ist(v); if (!i) return esc(v); return `${i.slice(8, 10)}-${MON[+i.slice(5, 7) - 1]}-${i.slice(0, 4)}`; };
  const fmtDT = v => { if (!v) return ''; const i = ist(v); return i ? `${fmtD(v)} ${i.slice(11, 16)}` : esc(v); };
  const fmtT = v => { const i = ist(v); return i ? i.slice(11, 19) : ''; };
  const fmtMins = sec => { sec = num(sec); if (!sec) return '-'; const m = Math.round(sec / 60); return m < 1 ? '<1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  const opt = (vals, sel, blank) => `<option value="">${esc(blank)}</option>` + vals.map(v => { const [val, lab] = Array.isArray(v) ? v : [v, v];
    return `<option value="${esc(val)}"${String(val) === String(sel || '') ? ' selected' : ''}>${esc(lab)}</option>`; }).join('');
  // The two owner logins. If the CRM has already asked the database (ME.admin, from the rep-access change) that answer is used.
  const OWNERS = ['subhash@anvaaya.co.in', 'connect@anvaaya.co.in'];
  const isAdmin = () => !!(B && B.me && (typeof B.me.admin === 'boolean' ? B.me.admin : (B.mode !== 'live' || OWNERS.includes(String(B.me.email || '').toLowerCase()))));
  const daysLeft = r => r.access_until ? Math.ceil((new Date(r.access_until) - Date.now()) / 864e5) : null;

  // How far each institution has got. The furthest step reached is its status.
  const STEPS = [['none', 'Not sent yet'], ['booked', 'Email booked'], ['sent', 'Email sent'], ['link', 'Link opened'], ['password', 'Password created'],
    ['demo', 'Demo opened'], ['own', 'Own file loaded'], ['replied', 'Replied'], ['bounced', 'Bounced'], ['optout', 'Opted out']];
  const STEP_LABEL = Object.fromEntries(STEPS);
  const STEP_CLASS = { none: '', booked: '', sent: 'st', link: 'st', password: 'auto', demo: 'auto', own: 'won', replied: 'won', bounced: 'lost', optout: 'lost' };
  const stepOf = r => r.opted_out_at ? 'optout' : r.bounced_at ? 'bounced' : r.reply_at ? 'replied' : num(r.own_files) ? 'own' : r.demo_opened_at ? 'demo'
    : r.password_created_at ? 'password' : r.link_opened_at ? 'link' : r.sent_at ? 'sent' : r.e1_planned ? 'booked' : 'none';
  const reached = { sent: r => !!r.sent_at, link: r => !!r.link_opened_at, password: r => !!r.password_created_at, demo: r => !!r.demo_opened_at,
    own: r => num(r.own_files) > 0, replied: r => !!r.reply_at };

  // ------------------------------------------------------------------ data
  async function rpc(name, args) {
    if (window.AnvSchoolsMock) return window.AnvSchoolsMock(name, args);                 // preview and tests
    if (B.mode !== 'live') return name === 'crm_schools' ? sample() : sampleActivity(args.p_id);
    const r = await B.rpc(name, args || {});
    if (r.error) throw new Error(/not allowed/i.test(r.error.message) ? 'This tab is open to the admin logins only.' : r.error.message);
    return r.data;
  }
  function sample() {                                                                     // preview mode only: made-up institutions
    const states = ['Karnataka', 'Uttar Pradesh', 'Maharashtra', 'Kerala', 'Haryana', 'Tamil Nadu', 'Punjab', 'Delhi'], out = [];
    const kinds = [['School', 'School', 'CBSE, Senior Secondary'], ['School', 'School', 'CBSE, Secondary'], ['College', 'Engineering / architecture college', 'VTU, Belagavi'],
      ['University', 'State private university', 'UGC list (State private university)']];
    const iso = h => new Date(Date.now() - h * 3600e3).toISOString();
    for (let i = 1; i <= 606; i++) {
      const k = kinds[i % 4], s = i % 9, free = i % 3 === 0;
      const r = { id: i, institution: (i % 37 === 0 ? 'Sample Vidya Mandir Senior Secondary Residential School and Junior College of Science, Commerce and Arts ' : 'Sample ' + k[0] + ' ') + i,
        inst_type: k[0], category: k[1], board_university: k[2], city: 'District ' + (i % 40), state: states[i % 8], website: 'https://example.org/' + i,
        contact_name: i % 3 ? 'Principal ' + i : null, contact_title: i % 3 ? 'Principal' : null,
        email: (i % 41 === 0 ? 'office.of.the.principal.and.admissions.department.senior.wing' : 'office') + i + (free ? '@gmail.com' : '@school' + i + '.example.org'), free_mail: free,
        source_url: 'https://example.org/' + i, batch: free ? 'batch-EDU-A-freemail' : 'batch-EDU-A', mailbox: s > 1 ? ['connect', 'info', 'subhash'][i % 3] + '@anvaaya.co.in' : null,
        e1_planned: s > 0 ? '2027-01-0' + (4 + i % 5) : null, sent_at: s > 1 ? iso(200 + i % 50) : null, link_opened_at: s > 2 ? iso(150 + i % 40) : null, link_opens: s > 2 ? 1 + i % 3 : 0,
        password_created_at: s > 3 ? iso(140 + i % 30) : null, access_until: s > 3 ? new Date(Date.now() + (i % 14 + 1) * 864e5).toISOString() : null,
        demo_opened_at: s > 4 ? iso(130 + i % 20) : null, last_seen: s > 4 ? iso(i % 90) : null, visits: s > 4 ? 1 + i % 5 : 0, active_seconds: s > 4 ? 120 + (i * 37) % 3000 : 0,
        actions: s > 4 ? 5 + i % 60 : 0, files: s > 5 ? 1 + i % 3 : 0, own_files: s > 6 ? 1 : 0, own_file_at: s > 6 ? iso(100) : null, errors: s > 4 && i % 11 === 0 ? 1 : 0,
        signins: s > 3 ? 1 + i % 4 : 0, last_signin: s > 3 ? iso(i % 90) : null, reply_at: s === 8 ? iso(40) : null, reply_summary: s === 8 ? 'Asked for a call next week' : null,
        bounced_at: i % 97 === 0 ? iso(190) : null, opted_out_at: i % 151 === 0 ? iso(100) : null };
      out.push(r);
    }
    return out;
  }
  function sampleActivity(id) {
    const iso = m => new Date(Date.now() - m * 60e3).toISOString(), r = (ROWS || []).find(x => x.id === id) || {};
    if (!r.demo_opened_at) return { signins: r.password_created_at ? [{ at: iso(300), device: 'desktop Chrome/131' }] : [], visits: [], events: [] };
    return { signins: [{ at: iso(60), device: 'phone Chrome/131' }, { at: iso(300), device: 'desktop Chrome/131' }],
      visits: [{ id: 'b', started: iso(58), last: iso(40), active_seconds: 840, events: 6, device: 'phone Chrome/131' }, { id: 'a', started: iso(298), last: iso(270), active_seconds: 1260, events: 5, device: 'desktop Chrome/131' }],
      events: [{ at: iso(41), kind: 'error', label: 'Could not read the sheet "Sheet3"', visit: 'b' }, { at: iso(44), kind: 'upload', label: '{"gen":1,"via":"pick","f":"Fee register 2026-27 (all classes, final copy from accounts office).xlsx","kb":412,"own":1}', visit: 'b' },
        { at: iso(50), kind: 'click', label: 'Chose "Class 10" in Class', visit: 'b' }, { at: iso(52), kind: 'tab', label: 'Attendance', visit: 'b' }, { at: iso(55), kind: 'guide', label: 'How to use', visit: 'b' },
        { at: iso(58), kind: 'open', label: 'School demo', visit: 'b' }, { at: iso(275), kind: 'download', label: 'Sample fee register.xlsx', visit: 'a' },
        { at: iso(280), kind: 'upload', label: '{"gen":1,"via":"pick","f":"Sample fee register.xlsx","kb":38,"own":0}', visit: 'a' }, { at: iso(290), kind: 'click', label: 'Fee dues', visit: 'a' },
        { at: iso(295), kind: 'click', label: 'Admissions', visit: 'a' }, { at: iso(298), kind: 'open', label: 'School demo', visit: 'a' }] };
  }

  // ------------------------------------------------------------------ list
  const COLS = [['institution', 'Institution'], ['state', 'Place'], ['contact_name', 'Principal / contact'], ['step', 'Status'], ['sent_at', 'Email sent'],
    ['link_opened_at', 'Link opened'], ['password_created_at', 'Password created'], ['demo_opened_at', 'Demo opened'], ['visits', 'Visits', 1], ['active_seconds', 'Time', 1],
    ['actions', 'Actions', 1], ['files', 'Files', 1], ['days', 'Days left', 1]];
  const HIDE = { state: 'hide-md', sent_at: 'hide-md', link_opened_at: 'hide-md', password_created_at: 'hide-md', actions: 'hide-sm', files: 'hide-sm', active_seconds: 'hide-sm', contact_name: 'hide-sm', days: 'hide-sm' };
  const STEP_ORD = Object.fromEntries(STEPS.map((s, i) => [s[0], i]));
  const sortVal = (r, k) => k === 'step' ? STEP_ORD[r._step] : k === 'days' ? (daysLeft(r) == null ? -1e9 : daysLeft(r)) : k === 'state' ? (r.state || '') + ' ' + (r.city || '')
    : k === 'contact_name' ? (r.contact_name || '') : r[k];
  function filtered() {
    const f = ST, q = f.q.trim().toLowerCase();
    const R = ROWS.filter(r => (!f.type || r.inst_type === f.type) && (!f.state || r.state === f.state) && (!f.board || r.board_university === f.board) &&
      (!f.step || (reached[f.step] ? reached[f.step](r) : r._step === f.step)) && (!f.batch || r.batch === f.batch) && (!f.mailbox || (r.mailbox || '-') === f.mailbox) &&
      (!f.mail || (f.mail === 'free') === !!r.free_mail) && (!q || r._hay.includes(q)));
    const k = f.sort, d = f.dir === 'desc' ? -1 : 1;
    return R.sort((a, b) => { const x = sortVal(a, k), y = sortVal(b, k);
      if (x == null || x === '') return (y == null || y === '') ? a.id - b.id : 1; if (y == null || y === '') return -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { sensitivity: 'base' })) * d || a.id - b.id; });
  }
  const dash = '<span class="muted">-</span>';
  function rowHtml(r) {
    const d = daysLeft(r);
    return `<tr class="click" data-id="${r.id}" tabindex="0"><td class="sch-inst"><b>${esc(r.institution)}</b><span class="sub">${esc(r.inst_type)}${r.board_university ? ' · ' + esc(r.board_university) : ''}</span></td>
      <td class="hide-md">${esc(r.state || '')}<span class="sub">${esc(r.city || '')}</span></td>
      <td class="hide-sm sch-mail">${esc(r.contact_name || 'Principal')}<span class="sub">${esc(r.email)}</span></td>
      <td><span class="badge ${STEP_CLASS[r._step]}">${esc(STEP_LABEL[r._step])}</span>${r._step === 'booked' ? `<span class="sub">for ${fmtD(r.e1_planned)}</span>` : ''}${r.reply_at && r._step !== 'replied' ? '<span class="sub">replied</span>' : ''}</td>
      <td class="hide-md">${r.sent_at ? fmtDT(r.sent_at) + (r.mailbox ? `<span class="sub">${esc(String(r.mailbox).split('@')[0])}@</span>` : '') : dash}</td>
      <td class="hide-md">${r.link_opened_at ? fmtDT(r.link_opened_at) : dash}</td><td class="hide-md">${r.password_created_at ? fmtDT(r.password_created_at) : dash}</td>
      <td>${r.demo_opened_at ? fmtDT(r.demo_opened_at) + `<span class="sub">last ${fmtDT(r.last_seen)}</span>` : dash}</td>
      <td class="num">${fmtN(r.visits)}</td><td class="num hide-sm">${fmtMins(r.active_seconds)}</td><td class="num hide-sm">${fmtN(r.actions)}</td>
      <td class="num hide-sm">${num(r.files) ? fmtN(r.files) + (num(r.own_files) ? `<span class="sub">${fmtN(r.own_files)} own</span>` : '') : '0'}</td>
      <td class="num hide-sm">${d == null ? dash : d <= 0 ? '<span class="badge lost">Ended</span>' : d <= 3 ? `<b class="sch-bad">${d}</b>` : d}</td></tr>`;
  }
  function drawRows() {
    const v = B.view(); if (!$('#schBody', v)) return;
    const R = filtered(), pages = Math.max(1, Math.ceil(R.length / PAGE)); ST.page = Math.min(Math.max(1, ST.page), pages);
    const part = R.slice((ST.page - 1) * PAGE, ST.page * PAGE), c = k => R.filter(reached[k]).length;
    const K = [['', 'Institutions', R.length], ['sent', 'Emails sent', c('sent')], ['link', 'Link opened', c('link')], ['password', 'Password created', c('password')],
      ['demo', 'Demo opened', c('demo')], ['own', 'Own file loaded', c('own')], ['replied', 'Replied', c('replied')]];
    const T0 = R.length, pctOf = (a, b) => (100 * a / b).toFixed(a && a / b < 0.0995 ? 1 : 0) + '%';
    $('#schKpis', v).innerHTML = K.map(([k, l, n]) => `<button type="button" class="tile sch-kpi${ST.step === k && k ? ' on' : ''}" data-step="${k}" aria-pressed="${ST.step === k && !!k}"><span class="tl">${l}</span><span class="tv">${fmtN(n)}</span><span class="ts">${k ? (T0 ? pctOf(n, T0) + ' of the list' : '') : 'in the list below'}</span></button>`).join('');
    $('#schHead', v).innerHTML = COLS.map(([k, l, n]) => `<th class="sort ${n ? 'num ' : ''}${HIDE[k] || ''}" data-k="${k}" tabindex="0" role="columnheader" aria-sort="${ST.sort === k ? (ST.dir === 'desc' ? 'descending' : 'ascending') : 'none'}">${l}${ST.sort === k ? (ST.dir === 'desc' ? ' ▼' : ' ▲') : ''}</th>`).join('');
    $('#schBody', v).innerHTML = part.map(rowHtml).join('') || `<tr><td class="empty" colspan="${COLS.length}">${ROWS.length ? 'No institution matches these filters.' : 'No institutions have been loaded yet.'}</td></tr>`;
    $('#schCount', v).textContent = R.length === ROWS.length ? `${fmtN(R.length)} institutions` : `${fmtN(R.length)} of ${fmtN(ROWS.length)} institutions`;
    $('#schPage', v).textContent = `Page ${ST.page} of ${pages}`; $('#schPrev', v).disabled = ST.page <= 1; $('#schNext', v).disabled = ST.page >= pages;
    $('#schCsv', v).disabled = !R.length;
  }
  function exportCsv() {
    const R = filtered(), H = ['Institution', 'Type', 'Category', 'Board / university', 'City / district', 'State', 'Principal / contact', 'Title', 'Email', 'Email kind', 'Website', 'Source', 'List',
      'Status', 'Planned for', 'Email sent (IST)', 'Mailbox', 'Link opened (IST)', 'Password created (IST)', 'Demo opened (IST)', 'Last seen (IST)', 'Sign-ins', 'Visits', 'Active minutes', 'Actions',
      'Files chosen', 'Own files', 'Errors', 'Days left', 'Replied (IST)', 'Reply'];
    const cell = x => { let s = x == null ? '' : String(x); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [H.join(',')].concat(R.map(r => [r.institution, r.inst_type, r.category, r.board_university, r.city, r.state, r.contact_name, r.contact_title, r.email, r.free_mail ? 'Free mail' : 'Own domain',
      r.website, r.source_url, r.batch, STEP_LABEL[r._step], r.e1_planned ? fmtD(r.e1_planned) : '', fmtDT(r.sent_at), r.mailbox, fmtDT(r.link_opened_at), fmtDT(r.password_created_at), fmtDT(r.demo_opened_at),
      fmtDT(r.last_seen), num(r.signins), num(r.visits), Math.round(num(r.active_seconds) / 60), num(r.actions), num(r.files), num(r.own_files), num(r.errors),
      daysLeft(r) == null ? '' : Math.max(0, daysLeft(r)), fmtDT(r.reply_at), r.reply_summary].map(cell).join(',')));
    const a = document.createElement('a'), u = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.href = u; a.download = `Schools_Software_${ist(new Date()).slice(0, 10)}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
    B.toast(`${fmtN(R.length)} rows exported`);
  }
  function shell() {
    const u = k => Array.from(new Set(ROWS.map(r => r[k]).filter(Boolean))).sort((a, b) => String(a).localeCompare(String(b)));
    B.view().innerHTML = `
      <div class="phead"><div><h1>${NAME}</h1><p class="muted">Schools and colleges in the School demo campaign: who was written to, who opened the link and created a password, and what each one did in the demo. Kept apart from Leads; nothing here is counted on the other tabs.</p></div>
        <div class="pact"><button class="btn" id="schReload" type="button">Refresh</button><button class="btn" id="schCsv" type="button">Export</button></div></div>
      <div class="tiles t7" id="schKpis" aria-label="Counts for the rows shown; choose one to filter"></div>
      <div class="sch-filters" role="search">
        <label class="sch-q"><span class="sch-lab">Search</span><input id="schQ" type="search" placeholder="Name, city, principal or email" value="${esc(ST.q)}" autocomplete="off"></label>
        <label><span class="sch-lab">Type</span><select id="schType">${opt(u('inst_type'), ST.type, 'All types')}</select></label>
        <label><span class="sch-lab">Board / university</span><select id="schBoard">${opt(u('board_university'), ST.board, 'All boards')}</select></label>
        <label><span class="sch-lab">State</span><select id="schState">${opt(u('state'), ST.state, 'All states')}</select></label>
        <label><span class="sch-lab">Status</span><select id="schStep">${opt(STEPS.map(s => [s[0], reached[s[0]] ? s[1] + ' (or further)' : s[1]]), ST.step, 'Any status')}</select></label>
        <label><span class="sch-lab">Email kind</span><select id="schMail">${opt([['own', 'Own domain'], ['free', 'Gmail / Yahoo etc.']], ST.mail, 'Any email')}</select></label>
        <label><span class="sch-lab">List</span><select id="schBatch">${opt(u('batch'), ST.batch, 'All lists')}</select></label>
        <label><span class="sch-lab">Mailbox</span><select id="schBox">${opt(u('mailbox'), ST.mailbox, 'Any mailbox')}</select></label>
        <button class="btn" id="schClear" type="button">Clear</button></div>
      <div class="sch-bar"><span id="schCount" class="small muted" role="status" aria-live="polite"></span></div>
      <div class="tablewrap sch-table"><table><thead><tr id="schHead"></tr></thead><tbody id="schBody"></tbody></table></div>
      <div class="pager"><button class="btn sm" id="schPrev" type="button">Previous</button><span id="schPage" class="small muted"></span><button class="btn sm" id="schNext" type="button">Next</button></div>
      <p class="small muted note">Click a row for everything that institution did. Time counts only while the demo is on screen and in use. File names and sizes are recorded; what is typed and what a file contains are never recorded.</p>`;
    const v = B.view(), set = (k, val) => { ST[k] = val; ST.page = 1; drawRows(); };
    let t; $('#schQ', v).oninput = e => { clearTimeout(t); const val = e.target.value; t = setTimeout(() => set('q', val), 120); };
    [['schType', 'type'], ['schBoard', 'board'], ['schState', 'state'], ['schStep', 'step'], ['schMail', 'mail'], ['schBatch', 'batch'], ['schBox', 'mailbox']]
      .forEach(([id, k]) => { $('#' + id, v).onchange = e => set(k, e.target.value); });
    $('#schClear', v).onclick = () => { Object.assign(ST, { q: '', type: '', board: '', state: '', step: '', mail: '', batch: '', mailbox: '', page: 1 }); shell(); drawRows(); $('#schQ', B.view()).focus(); };
    $('#schKpis', v).onclick = e => { const b = e.target.closest('[data-step]'); if (!b) return; ST.step = ST.step === b.dataset.step ? '' : b.dataset.step; ST.page = 1; $('#schStep', v).value = ST.step; drawRows(); };
    const sortBy = th => { const k = th.dataset.k; if (ST.sort === k) ST.dir = ST.dir === 'asc' ? 'desc' : 'asc'; else { ST.sort = k; ST.dir = COLS.find(c => c[0] === k)[2] || /_at$/.test(k) ? 'desc' : 'asc'; } ST.page = 1; drawRows(); };
    $('#schHead', v).onclick = e => { const th = e.target.closest('th[data-k]'); if (th) sortBy(th); };
    $('#schHead', v).onkeydown = e => { const th = e.target.closest('th[data-k]'); if (th && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const k = th.dataset.k; sortBy(th); const n = $(`#schHead th[data-k="${k}"]`, v); if (n) n.focus(); } };
    const open = tr => { const r = ROWS.find(x => String(x.id) === tr.dataset.id); if (r) detail(r, tr); };
    $('#schBody', v).onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) open(tr); };
    $('#schBody', v).onkeydown = e => { const tr = e.target.closest('tr[data-id]'); if (tr && e.key === 'Enter') { e.preventDefault(); open(tr); } };   // preventDefault: or the same key press would press Close
    $('#schPrev', v).onclick = () => { ST.page--; drawRows(); }; $('#schNext', v).onclick = () => { ST.page++; drawRows(); };
    $('#schCsv', v).onclick = exportCsv; $('#schReload', v).onclick = () => { ROWS = null; screen(B.token()); };
  }

  // ------------------------------------------------------------------ one institution
  const KIND = { open: 'Opened the demo', click: 'Clicked', tab: 'Opened screen', guide: 'How-to-use guide', download: 'Downloaded', upload: 'Chose a file', error: 'Error shown' };
  function describe(e) {
    if (e.kind !== 'upload') return esc(e.label || '');
    let j = null; try { j = JSON.parse(e.label); } catch (x) { /* older note: plain text */ }
    if (!j) return esc(e.label || '');
    if (j.gen) return `${esc(j.f)} <span class="muted">(${fmtN(j.kb)} KB)</span> <span class="badge ${j.own ? 'won' : ''}">${j.own ? 'Their own file' : 'Our sample file'}</span>`;
    return esc(j.f || '') + (j.kb != null ? ` <span class="muted">(${fmtN(j.kb)} KB)</span>` : '') + (j.rej ? ` <span class="badge lost">Not read: ${esc(j.rej)}</span>` : '');
  }
  async function detail(r, from) {
    const m = document.createElement('div'); m.className = 'modal sch-modal sidep'; const d = daysLeft(r);
    const step = (l, v) => `<div><span class="ok">${l}</span><span class="ov-v">${v || '-'}</span></div>`;
    m.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-labelledby="schT">
      <div class="sch-mhead"><div><h2 id="schT">${esc(r.institution)}</h2>
        <p class="small muted">${esc([r.category || r.inst_type, r.board_university, [r.city, r.state].filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</p>
        <p class="small muted sch-mail">${esc((r.contact_name || 'Principal') + (r.contact_title && r.contact_name ? ', ' + r.contact_title : ''))} · ${esc(r.email)}${r.website && /^https?:\/\//i.test(r.website) ? ` · <a href="${esc(r.website)}" target="_blank" rel="noopener noreferrer">website</a>` : ''}</p></div>
        <button class="btn ghost sm" type="button" data-close aria-label="Close">Close</button></div>
      <div class="ov ov3 sch-steps">${step('Status', `<span class="badge ${STEP_CLASS[r._step]}">${esc(STEP_LABEL[r._step])}</span>`)}${step('Email sent', fmtDT(r.sent_at) || (r.e1_planned ? 'Booked ' + fmtD(r.e1_planned) : ''))}
        ${step('Link opened', r.link_opened_at ? fmtDT(r.link_opened_at) + (num(r.link_opens) > 1 ? ` (${fmtN(r.link_opens)}x)` : '') : '')}${step('Password created', fmtDT(r.password_created_at))}
        ${step('Demo first opened', fmtDT(r.demo_opened_at))}${step('Last seen', fmtDT(r.last_seen))}${step('Access left', d == null ? '' : d <= 0 ? 'Ended' : d + (d === 1 ? ' day' : ' days'))}
        ${step('Sign-ins', fmtN(r.signins))}${step('Visits', fmtN(r.visits))}${step('Time in demo', fmtMins(r.active_seconds))}${step('Actions', fmtN(r.actions))}
        ${step('Files chosen', fmtN(r.files) + (num(r.own_files) ? ` (${fmtN(r.own_files)} own)` : ''))}</div>
      ${r.reply_at ? `<p class="small"><b>Replied ${fmtDT(r.reply_at)}:</b> ${esc(r.reply_summary || '')}</p>` : ''}
      <div id="schAct" aria-live="polite"><div class="loading">Loading activity...</div></div>
      <p class="small muted note">Newest first, India time. File names and sizes only; never what a file contains or what is typed.</p></div>`;
    document.body.appendChild(m);
    const close = () => { m.remove(); if (from && document.contains(from)) from.focus(); };
    m.querySelector('[data-close]').onclick = close; m.addEventListener('click', e => { if (e.target === m) close(); });
    m.addEventListener('keydown', e => { if (e.key === 'Escape') close();
      if (e.key === 'Tab') { const f = Array.from(m.querySelectorAll('a[href],button,[tabindex="0"]')); if (!f.length) return; const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } });
    m.querySelector('[data-close]').focus();
    const box = m.querySelector('#schAct');
    try {
      const A = (await rpc('crm_school_activity', { p_id: r.id })) || { signins: [], visits: [], events: [] }; if (!document.contains(m)) return;
      const vn = Object.fromEntries((A.visits || []).slice().reverse().map((s, i) => [s.id, i + 1]));
      const sig = (A.signins || []).map(s => `<tr><td>${fmtDT(s.at)}</td><td>${esc(s.device || '')}</td></tr>`).join('');
      const ses = (A.visits || []).map(s => `<tr><td class="num">${vn[s.id]}</td><td>${fmtDT(s.started)}</td><td>${fmtDT(s.last)}</td><td class="num">${fmtMins(s.active_seconds)}</td><td class="num">${fmtN(s.events)}</td><td class="hide-sm">${esc(s.device || '')}</td></tr>`).join('');
      const evs = (A.events || []).map(e => `<tr${e.kind === 'error' ? ' class="sch-err"' : ''}><td class="sch-when">${fmtD(e.at)} ${fmtT(e.at)}</td><td class="num hide-sm">${vn[e.visit] || ''}</td><td>${esc(KIND[e.kind] || e.kind)}</td><td class="sch-what">${describe(e)}</td></tr>`).join('');
      box.innerHTML = `<h3 class="ph3">Sign-ins <span class="small muted">${fmtN((A.signins || []).length)}</span></h3>${sig ? `<div class="tablewrap sch-scroll sch-short"><table><thead><tr><th>When</th><th>Device</th></tr></thead><tbody>${sig}</tbody></table></div>` : `<div class="empty">${r.password_created_at ? 'No sign-in recorded after the password was created.' : 'No password created yet.'}</div>`}
        <h3 class="ph3">Visits to the demo <span class="small muted">${fmtN((A.visits || []).length)}</span></h3>${ses ? `<div class="tablewrap sch-scroll sch-short"><table><thead><tr><th class="num">Visit</th><th>Started</th><th>Last activity</th><th class="num">Active time</th><th class="num">Steps</th><th class="hide-sm">Device</th></tr></thead><tbody>${ses}</tbody></table></div>` : '<div class="empty">The demo has not been opened yet.</div>'}
        <h3 class="ph3">Everything they did <span class="small muted">${fmtN((A.events || []).length)} steps${(A.events || []).length >= 2000 ? ' (latest 2,000)' : ''}</span></h3>
        ${evs ? `<div class="tablewrap sch-scroll" tabindex="0" role="region" aria-label="Activity timeline"><table><thead><tr><th>When</th><th class="num hide-sm">Visit</th><th>Step</th><th>Screen, button or file</th></tr></thead><tbody>${evs}</tbody></table></div>` : '<div class="empty">Nothing recorded yet.</div>'}`;
    } catch (ex) { box.innerHTML = `<div class="empty sch-fail" role="alert">Could not load the activity: ${esc(ex.message || ex)}</div>`; }
  }

  // ------------------------------------------------------------------ entry points
  async function screen(tok) {
    const v = B.view();
    if (!isAdmin()) { v.innerHTML = `<div class="card empty">${NAME} is open to the admin logins only.</div>`; return; }
    v.innerHTML = `<div class="loading" role="status">Loading ${NAME}...</div>`;
    try {
      if (!ROWS) { const got = (await rpc('crm_schools')) || []; got.forEach(r => { r._step = stepOf(r);
        r._hay = [r.institution, r.city, r.state, r.contact_name, r.email, r.board_university, r.category].filter(Boolean).join(' ').toLowerCase(); }); ROWS = got; }
    } catch (ex) {
      if (B.stale(tok)) return;
      v.innerHTML = `<div class="card empty sch-fail" role="alert">Could not load ${NAME}: ${esc(ex.message || ex)}<div class="sch-retry"><button class="btn" id="schRetry" type="button">Try again</button></div></div>`;
      $('#schRetry', v).onclick = () => screen(B.token()); return;
    }
    if (B.stale(tok)) return;
    if (!ST) ST = { q: '', type: '', board: '', state: '', step: '', mail: '', batch: '', mailbox: '', sort: 'institution', dir: 'asc', page: 1 };
    shell(); drawRows();
  }
  function init(bridge) {
    B = bridge; ROWS = null; ST = null;                         // a new sign-in never sees the previous login's list
    const a = document.querySelector('#nav a[data-r="schools"]'); if (a) a.hidden = !isAdmin();
  }
  window.AnvSchools = { init, screen };
})();
