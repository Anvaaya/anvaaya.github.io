/* Anvaaya CRM - Automation status: what runs by itself, when it last ran, and exactly what it changed.
   Data: sync_runs (one row per CRM sync), sync_changes (what each run changed) and automation_status (the other jobs).
   The last two are filled by the sync. Until they exist, the page says from when details are kept and shows no made-up figures. */
(function () {
  'use strict';
  const X = window.CRMX, h = () => X.H, esc = s => h().esc(s), N = n => h().fmtN(n), MIN = 60000;
  const RUN_MAX = 20;            // minutes: a run without a result that is older than this did not finish
  const live = () => h().API.mode === 'live';
  const RCOLS = 'run_id,started_at,finished_at,ok,message,counts';

  // ------------------------------------------------------------------ one meaning of "how did the run go", used here and on the Dashboard
  const age = t => (Date.now() - new Date(t)) / MIN;
  const runState = X.runState = r => (r.ok === true ? 'ok' : r.ok === false ? 'failed' : age(r.started_at) < RUN_MAX ? 'running' : 'stuck');
  const WORD = { ok: ['won', 'ok'], failed: ['lost', 'failed'], running: ['st', 'Running now'], stuck: ['Medium', 'Did not finish'], stopped: ['Medium', 'Stopped before the end'], was: ['Medium', 'Was running'], late: ['Medium', 'Late'], none: ['', 'No record'], off: ['', 'Not switched on yet'] };
  const badge = s => { const [c, w] = WORD[s] || WORD.none; return `<span class="badge ${c}" data-state="${s}">${w}</span>`; };
  /* The sync starts every 30 minutes from 8:00 to 23:00 India time. Late = the start that was due an hour ago has not happened. */
  const slots = now => { const d = new Date(now + 330 * MIN), day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 330 * MIN, L = []; for (const k of [-1, 0, 1]) for (let m = 480; m <= 1380; m += 30) L.push(day + k * 1440 * MIN + m * MIN); return L; };
  const syncInfo = X.syncInfo = runs => { const last = runs.find(r => r.ok != null), first = runs[0], S = slots(Date.now()), due = S.filter(t => t <= Date.now() - 60 * MIN).pop();
    return { last, running: first && runState(first) === 'running' ? first : null, stuck: first && runState(first) === 'stuck' ? first : null, late: !!last && new Date(last.finished_at || last.started_at) < due, next: S.find(t => t > Date.now()) }; };
  /* The cards are written by each sync. "Running" is only true for as long as that check is fresh. */
  const jobState = X.jobState = j => (j.state === 'running' && age(j.checked_at) > 35 ? 'was' : j.state);
  const must = r => { if (r.error) throw new Error(r.error.message); return r.data || []; };
  X.syncRuns = async (n = 20) => (live() ? must(await h().SB.from('sync_runs').select(RCOLS).order('run_id', { ascending: false }).limit(n)) : h().API.raw.sync_runs.slice(0, n));
  const oneRun = async id => (live() ? must(await h().SB.from('sync_runs').select(RCOLS).eq('run_id', id).limit(1)) : h().API.raw.sync_runs.filter(r => String(r.run_id) === String(id)))[0];

  // tables that are added to the database separately: missing = not there yet, not a fault
  const absent = e => /does not exist|could not find the table|schema cache/i.test(e.message || '');
  let gone = {};
  const soft = async (t, fn, none) => { if (gone[t] && Date.now() - gone[t] < 10 * MIN) return none; try { const r = await fn(); delete gone[t]; return r; } catch (e) { if (absent(e)) { gone[t] = Date.now(); return none; } throw e; } };
  const jobs = () => soft('automation_status', async () => (live() ? must(await h().SB.from('automation_status').select('*')) : h().API.raw.automation_status || []), null);
  const keptFrom = () => soft('sync_changes', async () => { const r = live() ? must(await h().SB.from('sync_changes').select('at').order('change_id').limit(1)) : (h().API.raw.sync_changes || []).slice(0, 1); return r[0] ? r[0].at : ''; }, null);
  const mails = async () => { if (!window.CRM_EXT_INIT || !live()) return null; const T = () => h().SB.from('lp_mail_log'), n = async s => { const r = await T().select('id', { count: 'exact', head: true }).eq('state', s); if (r.error) throw new Error(r.error.message); return r.count || 0; };
    return soft('lp_mail_log', async () => { const L = must(await T().select('state,error,skip_reason,sent_at,failed_at,created_at').order('created_at', { ascending: false }).limit(1)); return { last: L[0], sent: L[0] ? await n('sent') : 0, failed: L[0] ? await n('failed') : 0, skipped: L[0] ? await n('skipped') : 0 }; }, null); };
  const keptText = k => (k ? `Details are kept from ${h().fmtDT(k)} (90 days).` : 'Details start with the first run after the next update of the sync. Older runs have none.');

  // ------------------------------------------------------------------ words
  const TYPES = [['lead_new', 'New leads'], ['lead_stage', 'Stage changes'], ['lead_status', 'Lead status changes'], ['lead_details', 'Other lead details'], ['email_sent', 'Emails sent'], ['email_booked', 'Emails booked'], ['email_planned', 'Emails planned'], ['email_moved', 'Email dates moved'],
    ['email_stopped', 'Emails stopped or on hold'], ['email_failed', 'Emails not delivered'], ['bounce', 'Bounces'], ['reply', 'Replies'], ['auto_reply', 'Automatic replies'], ['email_details', 'Other email details'], ['activity_new', 'Activities added'], ['activity_changed', 'Activities changed'], ['meeting_new', 'Meetings and calls added'], ['meeting_changed', 'Meetings and calls changed']];
  const TYPE = Object.fromEntries(TYPES), AREA = { leads: 'Leads', emails: 'Emails', activities: 'Activities', meetings: 'Meetings' };
  const FIELD = { contact_person: 'Contact', designation: 'Job title', email_type: 'Address type', sub_segment: 'Sub-segment', approx_size: 'Company size', research_note: 'Research note', source_page: 'Source page', raw_status: 'Tracker status', system_stage: 'Automatic stage', e1_planned: 'Email 1 planned for', e1_state: 'Email 1 state', e1_sent_at: 'Email 1 sent',
    e2_planned: 'Email 2 planned for', e2_state: 'Email 2 state', e2_sent_at: 'Email 2 sent', e3_planned: 'Email 3 planned for', e3_state: 'Email 3 state', e3_sent_at: 'Email 3 sent', next_planned_email: 'Next email', emails_sent: 'Emails sent', reply_at: 'Replied on', reply_summary: 'Reply', auto_replies: 'Automatic replies', bounced_at: 'Bounced on', first100: 'Personal outreach',
    lead_source: 'Source', planned_date: 'Planned for', scheduled_for: 'Booked for', sent_at: 'Sent', event_date: 'Date', delivery: 'Delivery', zoho_message_id: 'Mail number', detail: 'Detail', kind: 'Type', via: 'Sent through', activity_date: 'Date', next_action: 'Next step', followup_date: 'Follow-up date', summary: 'What was done', tracker_no: 'Tracker number', lead_id: 'Lead' };
  const fname = c => FIELD[c] || (/^p1_/.test(c) ? 'Research: ' + c.slice(3).replace(/_/g, ' ') : c.charAt(0).toUpperCase() + c.slice(1).replace(/_/g, ' '));
  const text = (c, v) => (v == null || v === '' ? 'empty' : v === true ? 'yes' : v === false ? 'no' : Array.isArray(v) ? v.join(', ') : c === 'kind' ? X.KIND[v] || v : typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? h().fmtDT(v) : typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? h().fmtD(v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
  const lines = r => `<ul class="chg">${r.is_new ? '<li><span class="badge won">Added</span></li>' : ''}${r.changes.map(([c, a, b]) => `<li><span class="cf">${esc(fname(c))}</span> ${r.is_new ? `<b>${esc(text(c, b))}</b>` : `<s>${esc(text(c, a))}</s> <span class="ar" aria-label="changed to">→</span> <b>${esc(text(c, b))}</b>`}</li>`).join('')}</ul>`;
  const when = t => (t ? `${h().fmtDT(t)} <span class="muted">(${ago(t)})</span>` : 'No record');
  const ago = t => { const m = Math.round(age(t)); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + (m < 2160 ? ' day ago' : ' days ago'); };
  const lead = (id, co) => (id ? `<a class="rowlink" href="#/lead/${encodeURIComponent(id)}"><b>${esc(co || id)}</b></a><span class="sub">${esc(id)}</span>` : `<b>${esc(co || 'No lead linked')}</b>`);
  const reason = r => (/timed? ?out|Timeout/i.test(r.message || '') ? 'The database took too long to answer. ' : /network|Connection|gave up/i.test(r.message || '') ? 'The internet connection or the database was not reachable. ' : '') + (r.message && r.message !== 'running' ? r.message : 'No reason was recorded.');

  // ------------------------------------------------------------------ the automations, in plain words
  const PC = 'On the office computer, by itself', JOBS = [
    ['followups', 'Morning follow-ups', 'Books Email 2 and Email 3 for leads that did not reply, 7 days after the last email. Stops them for anyone who replied or bounced.', PC + ', every day at 9:40', 'On each lead, under Emails', '#/leads'],
    ['recheck', 'Follow-up check', 'Looks again for replies and bounces, and cancels follow-ups that are already booked for those people.', PC + ', at 13:00 and 17:00', 'On each lead, under Emails', '#/leads'],
    ['first_emails', 'First email booking', 'Books the first email to new leads in the mailbox, within the daily limit.', 'On the office computer, started by hand when leads are approved', 'On each lead, under Emails', '#/leads'],
    ['ca_emails', 'CA-firm emails', 'Personal emails to CA firms, booked in advance. The mailbox sends them at the booked time.', 'Online, from the mailbox', 'On each lead, under Emails', '#/leads'],
    ['mail_check', 'Mail check: replies and bounces', 'Reads new mail in both mailboxes and records replies, automatic replies and bounces against the lead.', PC + ', as part of every CRM sync', 'Dashboard and Analytics, and on each lead', '#/dashboard']];
  const NEXT = { first_emails: 'No fixed time', mail_check: null };
  const kv = L => `<dl class="kv">${L.filter(x => x[1] != null).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
  const nums = L => (L && L.length ? L.map(([a, n]) => `${esc(a)}: <b>${N(n)}</b>`).join('<br>') : 'Nothing recorded');
  const card = (key, name, st, what, facts, link) => `<section class="card job" data-job="${key}"><h2>${name} ${badge(st)}</h2><p class="muted small">${what}</p>${kv(facts)}${link ? `<p class="jl">${link}</p>` : ''}</section>`;
  const syncCounts = c => (c.changes_by_type ? TYPES.filter(([k]) => c.changes_by_type[k]).map(([k, l]) => [l, c.changes_by_type[k]]) : [['New leads', c.leads_new], ['Leads updated', c.leads_changed], ['Emails updated', c.events_sent], ['Activities added', c.activities_new], ['Meetings and calls updated', c.meetings_sent]].filter(x => x[1]));

  function cards(runs, J, demos, mail) {
    const S = syncInfo(runs), L = S.last, by = Object.fromEntries((J || []).map(j => [j.key, j])), out = [];
    out.push(card('crm_sync', 'CRM sync', L ? (S.late ? 'late' : runState(L)) : S.stuck ? 'stuck' : 'none', 'Copies new leads, sent emails, replies, bounces and meetings from the office computer into this CRM.', [['Where it runs', PC + ', every 30 minutes from 8:00 to 23:00'], ['Last run', L ? when(L.finished_at || L.started_at) : 'No record'], ['Next run', h().fmtDT(new Date(S.next).toISOString())],
      ['Result', L ? (L.ok ? 'Finished' : 'Failed. ' + esc(reason(L))) : 'No finished run in the list'], ['What it changed', L ? nums(syncCounts(L.counts || {})) : null], ['Where you see it', 'Every screen of this CRM']], L ? `<a href="#/status/run/${L.run_id}">See what the last run changed</a>` : ''));
    for (const [k, name, what, where, see, href] of JOBS) { const j = by[k], over = j && j.next_run && !['ca_emails'].includes(k) && age(j.next_run) > 90;
      out.push(card(k, name, !j ? 'none' : over ? 'late' : jobState(j), what, !j ? [['Where it runs', where], ['Last run', 'No record in the CRM yet. It appears after the next update of the sync.'], ['Where you see it', `<a href="${href}">${see}</a>`]] : [['Where it runs', where], ['Last run', when(j.last_run)],
        ['Next run', k in NEXT ? (NEXT[k] || h().fmtDT(new Date(S.next).toISOString())) : j.next_run ? h().fmtDT(j.next_run) : 'Not known'], ['Result', { ok: k === 'ca_emails' ? 'Working' : 'Finished', failed: 'Failed', running: 'Still running at the last check, ' + h().fmtDT(j.checked_at), stopped: 'Stopped before the end', none: 'No record' }[j.state] + (j.note ? '. ' + esc(j.note) : '')], ['What it changed', nums(j.counts)], ['Where you see it', `<a href="${href}">${see}</a>`]],
      j ? `<a href="#/status/job/${k}">See each record and earlier runs</a>` : '')); }
    const seen = demos && demos.map(d => d.last_seen).filter(Boolean).sort().pop();
    out.push(card('demos', 'Demo activity', !demos ? 'none' : 'ok', 'Records when a customer opens a demo, for how long, and what they click.', [['Where it runs', 'Online, all the time'], ['Last activity', demos ? (seen ? when(seen) : 'No demo has been opened yet') : 'Could not be read just now'], ['Next run', 'Whenever a demo is opened'],
      ['What it recorded', demos ? nums([['Demo logins', demos.length], ['Visits', demos.reduce((a, d) => a + (+d.visits || 0), 0)], ['Clicks', demos.reduce((a, d) => a + (+d.clicks || 0), 0)]]) : null], ['Where you see it', '<a href="#/demos">Demos</a>']], '<a href="#/demos">See each visit in Demos</a>'));
    const on = !!window.CRM_EXT_INIT, ml = on && mail && mail.last;      // the register of automatic emails comes with Launch + Partners
    out.push(card('lp', 'Automatic replies', !on ? 'off' : !ml ? 'none' : ml.state === 'failed' ? 'failed' : 'ok', 'Answers website and partner enquiries by email.', [['Where it runs', on ? 'Online, when an enquiry arrives' : 'Online, once Launch + Partners goes live'], ['Last email', !on ? 'Never, it has not started' : ml ? when(ml.sent_at || ml.failed_at || ml.created_at) : 'No automatic email is recorded yet'], ['Next run', on ? 'When the next enquiry arrives' : null],
      ['Result', ml ? ({ sent: 'Sent', failed: 'Failed. ' + esc(ml.error || 'No reason was recorded.'), skipped: 'Not sent. ' + esc(ml.skip_reason || ''), claimed: 'Being sent' }[ml.state]) : null], ['What it did', ml ? nums([['Sent', mail.sent], ['Failed', mail.failed], ['Not sent on purpose', mail.skipped]]) : null], ['Where you see it', on ? '<a href="#/lp/mail">Launch + Partners, automatic emails</a>' : 'Launch + Partners']], on ? '<a href="#/lp/mail">See each email</a>' : ''));
    return out.join('');
  }

  function runTable(runs) {
    if (!runs.length) return '<div class="empty">No run history to show.</div>';
    return `<div class="tablewrap"><table class="runs"><thead><tr><th>When</th><th>Result</th><th>What changed</th><th class="num">New leads</th><th class="num">Leads updated</th><th class="num">Emails updated</th><th class="num">Seconds</th></tr></thead><tbody>${runs.map(r => { const c = r.counts || {}, s = runState(r), d = x => (s === 'ok' ? N(x) : '');
      return `<tr class="click" data-run="${r.run_id}"><td class="nw">${h().fmtDT(r.started_at)}</td><td class="wrap">${badge(s)}${s === 'failed' ? ` <span class="small">${esc(reason(r))}</span>` : ''}</td><td class="nw"><a class="rowlink" href="#/status/run/${r.run_id}">${c.changes != null ? (c.changes ? N(c.changes) + (c.changes === 1 ? ' change' : ' changes') : 'Nothing changed') : 'Open'}</a></td><td class="num">${d(c.leads_new)}</td><td class="num">${d(c.leads_changed)}</td><td class="num">${d(c.events_sent)}</td><td class="num">${d(c.seconds)}</td></tr>`; }).join('')}</tbody></table></div>`;
  }

  // keeps the part of the page that did not change; keeps the keyboard position when it did
  const put = (box, html) => { if (!box || box._h === html) return; const a = document.activeElement, k = a && box.contains(a) && a.getAttribute('href'), sc = box.querySelector('.tablewrap'), x = sc ? sc.scrollLeft : 0; box.innerHTML = html; box._h = html; const s2 = box.querySelector('.tablewrap'); if (s2) s2.scrollLeft = x; if (k) { const n = Array.from(box.querySelectorAll('a')).find(e => e.getAttribute('href') === k); if (n) n.focus({ preventScroll: true }); } };
  let timer = null;
  X.STATUS_EVERY = MIN;
  const every = (tok, fn) => { clearInterval(timer); timer = setInterval(() => { if (h().stale(tok)) return clearInterval(timer); if (!document.hidden) fn().catch(e => { const n = document.getElementById('stNote'); if (n) n.textContent = 'Could not refresh just now; trying again in a minute.'; console.warn(e.message); }); }, X.STATUS_EVERY); };

  X.pages.status = async (tok, parts) => {
    clearInterval(timer);
    if (parts && parts[1] === 'run' && parts[2]) return runPage(tok, parts[2]);
    if (parts && parts[1] === 'job' && parts[2]) return jobPage(tok, parts[2]);
    const v = h().view(); let first = true, demos;
    const load = async () => {
      const [runs, J, kept, mail] = await Promise.all([X.syncRuns(20), jobs(), keptFrom(), mails().catch(() => null)]);
      if (demos === undefined || !first) demos = await X.local('demos').catch(() => null);
      if (h().stale(tok)) return;
      if (first) { v.innerHTML = `<div class="phead"><div><h1>Automation status</h1><p class="muted">What runs by itself, when it last ran, and what it changed.</p></div><span class="small muted" id="stNote" aria-live="off"></span></div>
        <div id="stTop"></div><div class="jobs" id="stCards"></div><section class="card mt"><h2>Recent sync runs</h2><p class="small muted" id="stKept"></p><div id="stRuns"></div></section><div id="statusExt"></div>`;
        v.querySelector('#stRuns').onclick = e => { const t = e.target.closest('tr[data-run]'); if (t && !e.target.closest('a')) location.hash = '#/status/run/' + t.dataset.run; }; }
      const S = syncInfo(runs), L = S.last, st = !L ? 'none' : S.late ? 'late' : runState(L);
      put(v.querySelector('#stTop'), `<div class="card sttop ${st}" data-top="${st}"><div><div class="tl">CRM sync</div><div class="tv">${{ ok: 'Working', failed: 'Last run failed', late: 'Late', none: 'No finished run' }[st]}</div></div><p>${L ? `Last finished run: ${when(L.finished_at || L.started_at)}.` : 'No finished run is in the list.'}${st === 'failed' ? ' ' + esc(reason(L)) : ''}${st === 'late' ? ' A run was due since then. Check that the office computer is on and online.' : ''}${S.running ? ` <b data-running>A run is in progress</b> (since ${h().fmtDT(S.running.started_at)}).` : ''}${S.stuck ? ` The run of ${h().fmtDT(S.stuck.started_at)} did not finish.` : ''}</p></div>`);
      put(v.querySelector('#stCards'), cards(runs, J, demos, mail)); put(v.querySelector('#stRuns'), runTable(runs)); v.querySelector('#stKept').textContent = keptText(kept);
      v.querySelector('#stNote').textContent = `Updated ${h().fmtDT(new Date().toISOString()).slice(-5)}. Refreshes every minute.`;
      if (first && window.CRM_STATUS_EXT) Promise.resolve(window.CRM_STATUS_EXT(document.getElementById('statusExt'), { sb: h().SB, me: h().ME, mock: !live(), esc, fmtDT: h().fmtDT, fmtN: N })).catch(e => console.warn(e));      // mount point for a further panel
      first = false;
    };
    await load(); if (!h().stale(tok)) every(tok, load);
  };

  // ------------------------------------------------------------------ a list on a page: search, type filter, export, 50 at a time
  function listBox(box, { get, row, head, types, csv, name, none, tok }) {
    const st = { q: '', type: '', page: 0 }; let seq = 0;
    box.innerHTML = `${types.length ? `<div class="chips" role="group" aria-label="Show one type">${[['', 'All', types.reduce((a, t) => a + t[2], 0)], ...types].map(([k, l, n]) => `<button type="button" class="chipb" data-type="${esc(k)}" aria-pressed="${k === ''}">${esc(l)} <b>${N(n)}</b></button>`).join('')}</div>` : ''}
      <div class="drawer-tools flat"><input type="search" id="stQ" placeholder="Search company or lead ID" aria-label="Search this list"><span class="small muted" id="stCount" aria-live="polite"></span><span class="grow"></span><button class="btn sm" type="button" id="stCsv">${X.icon('dl', 15)} Export</button></div>
      <div class="tablewrap"><table class="chgt"><thead><tr>${head.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody id="stBody"><tr><td colspan="${head.length}" class="loading">Loading...</td></tr></tbody></table></div>
      <footer class="pager"><button class="btn sm" id="stPrev" type="button">Previous</button><span id="stPage" class="small muted"></span><button class="btn sm" id="stNext" type="button">Next</button></footer>`;
    const $ = s => box.querySelector(s);
    const load = async () => { const my = ++seq; let r;
      try { r = await get(st, 50); } catch (e) { if (my === seq && !h().stale(tok)) { $('#stBody').innerHTML = `<tr><td colspan="${head.length}" class="empty">Could not load this list. <button type="button" class="btn sm" id="stAgain">Try again</button></td></tr>`; $('#stAgain').onclick = load; } return; }
      if (my !== seq || h().stale(tok)) return; const pages = Math.max(1, Math.ceil(r.count / 50));
      $('#stBody').innerHTML = r.rows.length ? r.rows.map(row).join('') : `<tr><td colspan="${head.length}" class="empty">${st.q || st.type ? 'Nothing in this list matches.' : none}</td></tr>`;
      $('#stCount').textContent = `${N(r.count)} ${r.count === 1 ? 'record' : 'records'}`; $('#stCount').dataset.n = r.count; $('#stPage').textContent = `Page ${st.page + 1} of ${N(pages)}`; $('#stPrev').disabled = !st.page; $('#stNext').disabled = st.page >= pages - 1; };
    $('#stQ').addEventListener('input', h().debounce(e => { st.q = e.target.value.trim(); st.page = 0; load(); }, 250));
    box.querySelectorAll('.chipb').forEach(b => { b.onclick = () => { st.type = b.dataset.type; st.page = 0; box.querySelectorAll('.chipb').forEach(x => x.setAttribute('aria-pressed', x === b)); load(); }; });
    $('#stPrev').onclick = () => { st.page--; load(); }; $('#stNext').onclick = () => { st.page++; load(); };
    $('#stCsv').onclick = e => X.busy(e.currentTarget, async () => { const r = await get(st, 0); X.csv(name + '.csv', csv[0], r.rows.flatMap(csv[1])); h().toast(`Exported ${N(r.rows.length)} records`); }).catch(h().fail);
    return load();
  }
  const back = '<a class="small" href="#/status">Back to Automation status</a>';

  // ------------------------------------------------------------------ one sync run
  async function runPage(tok, id) {
    const v = h().view(), r = /^\d+$/.test(id) ? await oneRun(id) : null; if (h().stale(tok)) return;
    if (!r) { v.innerHTML = `<div class="card empty"><p>This run is not in the history any more.</p><p>${back}</p></div>`; return; }
    const s = runState(r), c = r.counts || {}, title = 'Sync run of ' + h().fmtDT(r.started_at); X.crumbs('status', title);
    const was = c.changes_state; let cs = was; if (cs === 'saving' && age(r.finished_at || r.started_at) > 10) cs = 'failed';
    const wait = s === 'running' || cs === 'saving', kept = cs ? '' : await keptFrom(), listed = cs === 'saved' || cs === 'part';
    const have = listed && c.changes ? (await soft('sync_changes', () => X.count('sync_changes', [['run_id', 'eq', r.run_id]]), 0)) : 0; if (h().stale(tok)) return;
    const say = wait ? 'This run is in progress. The list appears here when it has finished.' : cs === 'saved' && !c.changes ? 'Nothing in the CRM changed in this run.' : listed && have < c.changes ? (have ? 'Part of this list has been removed.' : 'This list has been removed. Lists are kept for 90 days.') : cs === 'part' ? (s === 'failed' ? 'The list is not complete: the connection failed during this run.' : 'The list is not complete: the connection failed while it was being stored. The sync itself is not affected.') :
      cs === 'too_many' ? 'This run sent more than 20,000 records again, so no list was kept.' : cs === 'failed' ? 'The list of this run could not be stored.' + (s === 'failed' ? '' : ' The sync itself is not affected.') : !cs && s !== 'stuck' ? keptText(kept) + ' There is no list for this run.' : '';
    v.innerHTML = `<div class="phead"><div><h1>${esc(title)} ${badge(s)}</h1><p class="muted">${s === 'failed' ? esc(reason(r)) : s === 'stuck' ? 'This run started but never reported a result. The office computer was probably switched off or lost its connection.' : r.finished_at ? `Finished ${h().fmtDT(r.finished_at)}${c.seconds != null ? `, after ${N(c.seconds)} seconds` : ''}.` : ''}</p></div>${back}</div>
      ${say ? `<div class="card" id="runSay"><p>${esc(say)}</p></div>` : ''}<section class="card" id="runList" ${have ? '' : 'hidden'}><h2>What changed</h2><div id="chgBox"></div></section><section class="card mt" id="touched" ${listed || wait ? 'hidden' : ''}></section>`;
    if (have) { const by = have === c.changes ? c.changes_by_type : null, types = by ? TYPES.filter(([k]) => by[k]).map(([k, l]) => [k, l, by[k]]) : (await Promise.all(TYPES.map(async ([k, l]) => [k, l, await X.count('sync_changes', [['run_id', 'eq', r.run_id], ['kind', 'eq', k]])]))).filter(x => x[2]); if (h().stale(tok)) return;
      await listBox(v.querySelector('#chgBox'), { tok, types, name: 'sync_run_' + r.run_id, none: 'Nothing changed.', head: ['Record', 'Where', 'What changed', 'Time'],
        get: (st, size) => { const f = [['run_id', 'eq', r.run_id]].concat(st.type ? [['kind', 'eq', st.type]] : []), q = st.q.replace(/[%,()*\\"']/g, ' ').trim(), o = { or: q ? ['company', 'lead_id', 'record_id'].map(k => [[k, 'ilike', `%${q}%`]]) : undefined }; return size ? X.query('sync_changes', f, { ...o, page: st.page, size }) : X.fetchAll('sync_changes', f, { ...o, maxPages: 30 }); },
        row: x => `<tr><td data-l="Record">${lead(x.lead_id, x.company)}</td><td data-l="Where"><b>${AREA[x.area]}</b><span class="sub">${esc(TYPE[x.kind] || x.kind)}${x.label ? ' · ' + esc(X.KIND[x.label] || x.label) : ''}</span></td><td data-l="What changed">${lines(x)}</td><td class="nw" data-l="Time">${h().fmtDT(x.at)}</td></tr>`,
        csv: [['Time', 'Where', 'Type', 'New record', 'Lead ID', 'Company', 'Record', 'Field', 'Old value', 'New value'], x => x.changes.map(([k, a, b]) => [h().fmtDT(x.at), AREA[x.area], TYPE[x.kind] || x.kind, x.is_new ? 'yes' : 'no', x.lead_id, x.company, x.record_id, fname(k), x.is_new || a == null ? '' : text(k, a), b == null ? '' : text(k, b)])] }); }
    if (!listed && !wait) touched(tok, v.querySelector('#touched'), r, s);
    if (wait) every(tok, async () => { const n = await oneRun(id); if (h().stale(tok) || !n) return; if (runState(n) !== s || (n.counts || {}).changes_state !== was) h().route(); });
  }
  /* Older runs: the records whose last change falls inside the run. No old values exist for them, and a record that changed again later is not in the list. */
  async function touched(tok, box, r, s) {
    const end = r.finished_at || new Date(+new Date(r.started_at) + RUN_MAX * MIN).toISOString(), f = [['updated_at', 'gte', r.started_at], ['updated_at', 'lte', end], ['updated_by', 'eq', 'sync']];
    box.innerHTML = '<h2>Records touched</h2><div class="loading">Counting...</div>';
    const n = await Promise.all(['leads', 'email_events'].map(t => X.count(t, f).catch(() => null))); if (h().stale(tok)) return;
    box.innerHTML = `<h2>Records touched</h2><p class="small muted">Records whose latest change was made ${s === 'stuck' ? 'in the 20 minutes after this run started' : 'during this run'}. Old values were not kept. Records that changed again later are not counted here.</p>
      <div class="tiles t2">${[['leads', 'Leads', n[0]], ['email_events', 'Emails', n[1]]].map(([t, l, x]) => `<button type="button" class="tile" data-touch="${t}" ${x ? '' : 'disabled'}><span class="tl">${l}</span><span class="tv">${x == null ? 'n/a' : N(x)}</span></button>`).join('')}</div>`;
    box.querySelectorAll('[data-touch]').forEach((b, i) => { b.onclick = () => X.openRecords({ t: b.dataset.touch, f, title: (i ? 'Emails' : 'Leads') + ' touched by this run', def: 'Latest change made during this run. Old values were not kept.', expect: n[i] }); });
  }

  // ------------------------------------------------------------------ one of the other automations
  async function jobPage(tok, key) {
    const v = h().view(), D = JOBS.find(j => j[0] === key), J = await jobs(), j = J && J.find(x => x.key === key); if (h().stale(tok)) return;
    if (!D || !j) { v.innerHTML = `<div class="card empty"><p>There is no record of this automation yet.</p><p>${back}</p></div>`; return; }
    X.crumbs('status', D[1]);
    const H = j.history || [], ids = [...new Set(j.items.map(i => i.id).filter(Boolean))], E = new Map();
    v.innerHTML = `<div class="phead"><div><h1>${D[1]} ${badge(jobState(j))}</h1><p class="muted">${D[2]}</p></div>${back}</div>
      <section class="card"><h2>${key === 'mail_check' ? 'Received since yesterday' : key === 'ca_emails' ? 'Sent on the last day, and booked' : 'Records of the last run'}</h2><div id="jobBox"><div class="loading">Loading...</div></div></section>
      <section class="card mt"><h2>${key === 'ca_emails' ? 'Day by day' : 'Earlier runs'}</h2><div class="tablewrap"><table><thead><tr><th>When</th><th>Result</th><th>What it did</th></tr></thead><tbody>${H.map(x => `<tr><td class="nw">${h().fmtDT(x.at)}</td><td>${badge(x.state === 'running' ? jobState(j) : x.state)}</td><td class="wrap">${nums(x.counts)}${x.note ? `<br><span class="muted">${esc(x.note)}</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No record.</td></tr>'}</tbody></table></div></section>`;
    for (let i = 0; i < ids.length; i += 100) (await X.query('email_events', [['event_id', 'in', ids.slice(i, i + 100)]], { size: 100 }).catch(() => ({ rows: [] }))).rows.forEach(e => E.set(e.event_id, e));
    if (h().stale(tok)) return;
    const R = j.items.map(i => { const e = E.get(i.id) || {}; return { ...i, lead_id: e.lead_id, company: e.leads && e.leads.company, kind: e.kind || (/^(E[123])-/.exec(i.id) || [])[1] }; }), T = [...new Set(R.map(r => r.what))].map(w => [w, w, R.filter(r => r.what === w).length]);
    const more = j.items_total > j.items.length ? `<p class="small muted">The first ${N(j.items.length)} of ${N(j.items_total)} records are listed.</p>` : '', box = v.querySelector('#jobBox'); box.innerHTML = more + '<div></div>';
    await listBox(box.lastElementChild, { tok, types: T, name: key, none: 'This run changed no records.', head: ['Lead', 'Email', 'What happened', 'Date', 'Reason'],
      get: async (st, size) => { const q = st.q.toLowerCase(), L = R.filter(r => (!st.type || r.what === st.type) && (!q || [r.company, r.lead_id, r.id].some(x => x && x.toLowerCase().includes(q)))); return { count: L.length, rows: size ? L.slice(st.page * size, st.page * size + size) : L }; },
      row: r => `<tr><td data-l="Lead">${r.lead_id ? lead(r.lead_id, r.company) : `<span class="muted">${esc(r.id || '')}</span>`}</td><td data-l="Email">${esc(X.KIND[r.kind] || r.kind || '')}</td><td data-l="What happened">${esc(r.what)}</td><td class="nw" data-l="Date">${r.when ? (r.when.length > 10 ? h().fmtDT(r.when) : h().fmtD(r.when)) : ''}</td><td class="wrap" data-l="Reason">${esc(r.why || '')}</td></tr>`,
      csv: [['Lead ID', 'Company', 'Email', 'What happened', 'Date', 'Reason'], r => [[r.lead_id, r.company, X.KIND[r.kind] || r.kind, r.what, r.when && (r.when.length > 10 ? h().fmtDT(r.when) : r.when), r.why]]] });
  }
})();
