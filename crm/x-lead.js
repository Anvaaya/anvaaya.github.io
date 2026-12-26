/* Anvaaya CRM - redesign 2026-12: the lead page. Overview, sales information, one timeline of what really happened,
   notes, record a call, same company / possible duplicate. Saving one part never redraws another: what is typed
   elsewhere on the page and the scroll position stay as they are. */
(function () {
  'use strict';
  const X = window.CRMX, h = () => X.H, esc = v => X.H.esc(v);
  const FREE = /@(gmail|yahoo|hotmail|outlook|rediffmail|live|icloud|ymail|aol|protonmail|zoho)\./i;
  const wild = s => String(s).replace(/[%,()*\\"':]/g, '_');          // characters the query syntax reserves become "any one character"
  const FIELDS = ['industry', 'sub_industry', 'state', 'lead_source', 'website', 'phone', 'linkedin_url', 'contact_url', 'referred_by', 'assigned_to', 'next_followup', 'tags', 'requirement', 'solution', 'notes'];
  const url = u => (/^https?:\/\//i.test(u || '') ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''))}</a>` : esc(u || ''));

  X.pages.lead = async (tok, parts) => {
    const H = h(), v = H.view(), id = parts[1] || '', ME = H.ME, API = H.API;
    if (!id) { location.hash = '#/leads'; return; }
    const [l, ev, acts0] = await Promise.all([API.getLead(id), API.leadEvents(id), API.activities(id)]);
    if (H.stale(tok)) return;
    if (!l) {       // an old bookmark: say what happened and offer the search, never a dead end
      v.innerHTML = `<div class="card empty"><h1>This lead is no longer here</h1><p>The record ${esc(id)} does not exist any more. It may have been joined with another record of the same company.</p><p><a class="btn primary" href="#/leads">Open the Leads list</a></p></div>`; return; }
    const PL = await API.partners().catch(() => []), partners = PL.map(p => p.partner_name), deal = await X.dealReady(); if (H.stale(tok)) return;
    X.crumbs('lead', l.company || l.lead_id); document.title = (l.company || l.lead_id) + ' - Anvaaya CRM';
    let ACTS = acts0, filter = 'all';
    const $ = s => v.querySelector(s), gone = () => H.stale(tok) || !$('#leadPage');
    const field = (k, label, type = 'text', cls = '') => `<label class="${cls}">${label}<input name="${k}" type="${type}" value="${esc(l[k] ?? '')}"></label>`;
    const sel = (k, label, vals) => `<label>${label}<select name="${k}">${H.opt([...new Set([...vals, l[k]].filter(Boolean))], l[k], '-')}</select></label>`;
    const kv = (k, val) => (val == null || val === '' ? '' : `<dt>${esc(k)}</dt><dd>${val}</dd>`);
    const step = n => [l[`e${n}_sent_at`] ? 'sent ' + H.fmtDT(l[`e${n}_sent_at`]) : '', !l[`e${n}_sent_at`] && l[`e${n}_planned`] ? 'planned ' + H.fmtD(l[`e${n}_planned`]) : '', l[`e${n}_state`] && !l[`e${n}_sent_at`] ? '(' + l[`e${n}_state`] + ')' : ''].filter(Boolean).join(' ');

    v.innerHTML = `<div id="leadPage">
      <div class="phead lhead"><div><h1>${esc(l.company || '(no name)')} <span id="dupMark"></span></h1><p class="muted">${esc([l.lead_id, l.contact_person, l.designation, l.city].filter(Boolean).join(' · '))}</p></div>
        <div class="pact" id="stageBar"></div></div>
      <section class="card ov" id="ov"></section>
      <div class="lgrid">
        <div>
          <section class="card" id="tlCard"><h2>Activity timeline ${ME.canWork ? `<span class="hbtns"><button class="btn sm primary" type="button" id="callBtn">${X.icon('phone', 15)} Record a call</button>${ME.admin ? '<button class="btn sm" type="button" id="addAct">Add activity</button>' : ''}</span>` : ''}</h2>
            <div id="actFormHost"></div><div class="seg sm" id="tlSeg" role="radiogroup" aria-label="Show">${[['all', 'Everything'], ['email', 'Emails'], ['reply', 'Replies'], ['act', 'Calls, meetings and other']].map(([k, t]) => `<button type="button" role="radio" data-tl="${k}" class="${k === 'all' ? 'on' : ''}" aria-checked="${k === 'all'}">${t}</button>`).join('')}</div>
            <div id="tl"></div></section>
          <section class="card" id="noteCard"><h2>Notes ${ME.canWork ? `<span class="hbtns"><button class="btn sm" type="button" id="noteBtn">${X.icon('note', 15)} Add a note</button></span>` : ''}</h2><div id="noteHost"></div><div id="noteText" class="notetext"></div></section>
          ${ME.admin ? `<form class="card" id="leadForm" novalidate><h2>Edit details</h2><div class="fields">
              ${sel('industry', 'Industry', H.INDUSTRIES)}${field('sub_industry', 'Sub-industry')}${field('state', 'State')}${sel('lead_source', 'Lead source', H.SOURCES)}
              ${field('website', 'Website', 'url')}${field('phone', 'Phone / WhatsApp', 'tel')}${field('linkedin_url', 'LinkedIn company URL', 'url')}${field('contact_url', 'Contact profile URL', 'url')}
              ${sel('referred_by', 'Referred by (partner)', partners)}${sel('assigned_to', 'Owner', H.REPS)}${field('next_followup', 'Next follow-up date', 'date')}${field('tags', 'Tags')}
              <label class="full">Possible requirement<textarea name="requirement">${esc(l.requirement || '')}</textarea></label>
              <label class="full">Proposed Anvaaya solution<textarea name="solution">${esc(l.solution || '')}</textarea></label>
              <label class="full">Notes<textarea name="notes" rows="4">${esc(l.notes || '')}</textarea></label></div>
            <h2 class="mt">Research scores <span class="scope">0 to 2 each</span></h2><div class="scores">${H.SCORES.map(([k, lab]) => `<span>${esc(lab)}</span><select name="${k}" aria-label="${esc(lab)}">${H.opt([['', '-'], [0, '0'], [1, '1'], [2, '2']], l[k] ?? '')}</select>`).join('')}</div>
            <div class="total"><span class="big" id="scTotal"></span><span>/ 10</span><span id="scPr"></span></div>
            <div class="rowbtns mt"><button class="btn primary" type="submit" id="saveLead">Save changes</button><span id="saveNote" class="small muted" role="status"></span></div></form>` : ''}
        </div>
        <div>
          <section class="card" id="salesCard"></section>
          <div id="sameHost"></div>
          <section class="card" id="demoCard" hidden><h2>Demo access <a class="btn sm" href="#/demos">All demos</a></h2><div id="demoList"></div></section>
          ${(l.p1_score != null || l.p1_requirement || l.p1_solution) ? `<section class="card"><h2>Research notes</h2><dl class="kv">${kv('Research score', l.p1_score != null ? esc(l.p1_score) + ' / 10 ' + H.prBadge(l.p1_priority) : '')}${kv('Scores (5)', esc((l.p1_scores || []).join(' · ')))}${kv('Likely need', esc(l.p1_requirement))}${kv('Proposed solution', esc(l.p1_solution))}${kv('Status note', esc(l.p1_contact_status))}</dl></section>` : ''}
          <section class="card"><h2>Outreach details <span class="scope">from the daily sync</span></h2><dl class="kv">
            ${kv('Sending mailbox', esc(l.mailbox))}${kv('Email 1', esc(step(1)))}${kv('Email 2', esc(step(2)))}${kv('Email 3', esc(step(3)))}${kv('Next planned email', H.fmtD(l.next_planned_email))}
            ${kv('Emails sent', H.fmtN(l.emails_sent))}${kv('Replies', +l.replies ? H.fmtN(l.replies) + (l.reply_at ? ' (last ' + X.day(l.reply_at) + ')' : '') : '')}${kv('Reply summary', esc(l.reply_summary))}${kv('Automatic replies', +l.auto_replies ? H.fmtN(l.auto_replies) : '')}${kv('Bounces', +l.bounces ? H.fmtN(l.bounces) + (l.bounced_at ? ' (' + X.day(l.bounced_at) + ')' : '') : '')}
            ${kv('Address type', esc(l.email_type))}${kv('Segment', esc([l.segment, l.sub_segment].filter(Boolean).join(' / ')))}${kv('Area', esc(l.area))}${kv('Size', esc(l.approx_size))}${kv('Research note', esc(l.research_note))}${kv('Tracker status', esc(l.raw_status))}${kv('Tracker log', esc(l.tracker_tag))}
          </dl></section>
          ${ME.admin && API.billingDocs ? '<section class="card" id="billCard"><h2>Invoices and quotations <a class="btn sm" href="../billing/">Open billing</a></h2><div id="billList"><div class="empty">Loading...</div></div></section>' : ''}
        </div></div></div>`;

    // ---- small parts that are redrawn on their own
    const drawStage = () => { const b = $('#stageBar'); if (!b) return;
      b.innerHTML = `<label class="small muted" for="stageSel">Stage</label>${ME.canWork ? `<select id="stageSel">${H.opt(H.STAGES, l.stage)}</select>` : H.stageBadge(l.stage)}
        ${l.stage_manual ? `<span class="badge">set by hand</span>${ME.admin && l.system_stage && l.system_stage !== l.stage ? `<button class="btn sm ghost" id="stageAuto" type="button" title="Let the outreach status drive the stage again">Back to automatic (${esc(l.system_stage)})</button>` : ''}` : '<span class="badge auto" title="Follows the outreach status until somebody changes it">automatic</span>'}`; };
    const drawOv = () => { const o = $('#ov'); if (!o) return; const it = (k, x) => `<div><span class="ok">${k}</span><span class="ov-v">${x || '<span class="muted">-</span>'}</span></div>`;
      const sent = ev.filter(e => ['E1', 'E2', 'E3', 'personal'].includes(e.kind) && ['sent', 'bounced'].includes(e.status)).map(e => String(e.event_date || '')).sort().pop();
      o.innerHTML = it('Email', l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : '') + it('Phone', l.phone ? `<a href="tel:${esc(String(l.phone).replace(/[^\d+]/g, ''))}">${esc(l.phone)}</a>` : '') + it('Website', url(l.website)) + it('Industry', esc(l.industry)) + it('Region', esc([l.region, l.state].filter(Boolean).join(' · ')))
        + it('Source', esc(l.lead_source)) + it('Status', esc(l.status)) + it('Last email', H.fmtD(sent)) + it('Last reply', X.day(l.reply_at)) + it('Added to the CRM', X.day(l.created_at)); };
    // next follow-up date: changed on the spot by an admin or the team member. A half-typed date survives a redraw of this card.
    const fuView = () => { const open = $('#fuDate'); return open ? `<input type="date" id="fuDate" aria-label="Next follow-up date" value="${esc(open.value)}"> <button class="btn sm primary" id="fuSave" type="button">Save</button> <button class="btn sm ghost" id="fuCancel" type="button">Cancel</button>`
      : (H.fuCell(l.next_followup) || '<span class="muted">No date set</span>') + (ME.canWork ? ` <button class="btn sm ghost" id="fuEdit" type="button">${l.next_followup ? 'Change' : 'Set a date'}</button>` : ''); };
    // expected deal value: rupees, optional. Admins change it here; everybody else reads it. A half-typed amount survives a redraw.
    const dvView = () => { const open = $('#dvIn'); return open ? `<span class="dvin"><span>₹</span><input type="text" inputmode="decimal" id="dvIn" aria-label="Expected deal value in rupees" maxlength="16" value="${esc(open.value)}"></span> <button class="btn sm primary" id="dvSave" type="button">Save</button> <button class="btn sm ghost" id="dvCancel" type="button">Cancel</button><span class="err small" id="dvErr" role="alert"></span>`
      : (l.deal_value != null ? `<b>${H.inr(l.deal_value)}</b>` : '<span class="muted">Not entered</span>') + (ME.admin ? ` <button class="btn sm ghost" id="dvEdit" type="button">${l.deal_value != null ? 'Change' : 'Enter a value'}</button>` : ''); };
    const drawSales = () => { const s = $('#salesCard'); if (!s) return; const nx = ACTS.filter(a => a.next_action || a.followup_date)[0];
      s.innerHTML = `<h2>Sales information</h2><dl class="kv">${kv('Stage', H.stageBadge(l.stage))}${kv('Next follow-up', '<span id="fuBox">' + fuView() + '</span>')}${kv('Next step', nx ? esc(nx.next_action || '') + (nx.followup_date ? ` <span class="muted small">(${H.fmtD(nx.followup_date)})</span>` : '') : '')}${kv('Owner', esc(l.assigned_to || 'Nobody yet'))}${kv('Priority', H.prBadge(l.priority) + (l.qualification_score != null && l.priority ? ` <span class="small muted">research score ${esc(l.qualification_score)} / 10</span>` : ''))}${kv('Referred by', l.referred_by ? `<a href="#/partners/${encodeURIComponent((PL.find(p => p.partner_name === l.referred_by) || {}).partner_id || '')}">${esc(l.referred_by)}</a>` : '')}${kv('Likely need', esc(l.requirement))}${kv('Proposed solution', esc(l.solution))}${kv('Tags', esc(l.tags))}${deal ? '<dt>Expected deal value</dt><dd><span id="dvBox">' + dvView() + '</span></dd>' : ''}</dl>`; };
    const drawNotes = () => { const n = $('#noteText'); if (n) n.innerHTML = l.notes ? esc(l.notes) : '<span class="muted">No notes yet.</span>'; };
    const drawTl = () => { const t = $('#tl'); if (!t) return;
      const done = ev.filter(e => ['sent', 'bounced', 'received'].includes(e.status)), plan = ev.filter(e => !['sent', 'bounced', 'received'].includes(e.status) && !['skip', 'hold'].includes(e.status)), held = ev.filter(e => ['skip', 'hold'].includes(e.status));
      const T = [];
      if (filter !== 'act') done.forEach(e => { const g = e.kind === 'reply' || e.kind === 'auto_reply' ? 'reply' : 'email'; if (filter !== 'all' && filter !== g) return;
        T.push({ at: e.sent_at || X.isoDay(e.event_date) + 'T18:29:00Z', d: String(e.event_date || '').slice(0, 10), ic: g === 'reply' ? 'in' : 'mail', cls: e.kind === 'reply' ? 'good' : e.kind === 'bounce' ? 'bad' : '', t: e.kind === 'reply' ? 'Reply received' : e.kind === 'auto_reply' ? 'Automatic reply received' : e.kind === 'bounce' ? 'Bounce notice received' : (X.KIND[e.kind] || e.kind) + ' sent', b: e.status === 'bounced' ? '<span class="badge lost">bounced</span>' : '', m: [e.sent_at ? H.fmtDT(e.sent_at) : H.fmtD(e.event_date), e.mailbox].filter(Boolean).join(' · '), x: esc(e.detail || '') }); });
      if (filter === 'all' || filter === 'act') ACTS.forEach(a => T.push({ at: a.activity_date + 'T18:29:30Z', d: a.activity_date, ic: a.channel === 'Phone' ? 'phone' : a.channel === 'Meeting' ? 'cal' : 'note', cls: 'acti', id: a.created_by === 'automatic email' ? null : a.activity_id,      /* the database refuses to change or delete a recorded automatic email */ t: a.channel === 'Phone' ? 'Call' : a.channel === 'Other' ? (/^Stage moved/.test(a.summary || '') ? 'Stage change' : a.created_by === 'automatic email' ? 'Automatic email' : 'Activity') : a.channel, m: [H.fmtD(a.activity_date), a.assigned_to].filter(Boolean).join(' · '),
        x: `${esc(a.summary)}${a.response ? `<br><b>Their response:</b> ${esc(a.response)}` : ''}${a.next_action || a.followup_date ? `<br><span class="muted">Next: ${esc(a.next_action || '')} ${a.followup_date ? '(' + H.fmtD(a.followup_date) + ')' : ''}</span>` : ''}` }));
      if (filter === 'all' && l.created_at) T.push({ at: l.created_at, d: X.isoDay(l.created_at), ic: 'users', t: 'Added to the CRM', m: H.fmtDT(l.created_at), x: '' });
      T.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : Date.parse(b.at) - Date.parse(a.at)));
      t.innerHTML = (plan.length && filter !== 'act' && filter !== 'reply' ? `<div class="tlplan"><b>Coming up:</b> ${plan.map(e => `${esc(X.KIND[e.kind] || e.kind)} ${esc(e.status)}${e.scheduled_for ? ' for ' + H.fmtDT(e.scheduled_for) : e.planned_date ? ' for ' + H.fmtD(e.planned_date) : ''}`).join('; ')}</div>` : '')
        + (T.length ? `<ol class="tl">${T.map(x => `<li class="${x.cls || ''}" ${x.id ? `data-id="${esc(x.id)}"` : ''}><span class="tli">${X.icon(x.ic === 'in' ? 'mail' : x.ic, 15)}</span><div><div class="tlt"><b>${esc(x.t)}</b> ${x.b || ''}<span class="small muted">${esc(x.m)}</span>${x.id && ME.admin ? '<span class="tools"><button class="btn sm ghost" data-act="edit" type="button">Edit</button><button class="btn sm ghost danger" data-act="del" type="button">Delete</button></span>' : ''}</div>${x.x ? `<div class="tlx">${x.x}</div>` : ''}</div></li>`).join('')}</ol>` : `<div class="empty">Nothing of this kind has happened yet.</div>`)
        + (held.length && filter === 'all' ? `<p class="small muted">${held.map(e => `${esc(X.KIND[e.kind] || e.kind)}: ${e.status === 'hold' ? 'waits for the email before it' : 'will not be sent'}`).join('; ')}.</p>` : ''); };
    drawStage(); drawOv(); drawSales(); drawNotes(); drawTl();

    // ---- stage
    $('#stageBar').addEventListener('change', async e => { const s = e.target.closest('#stageSel'); if (!s || s.disabled) return; const from = l.stage, to = s.value; s.disabled = true;
      try { const r = await X.moveStage(l.lead_id, from, to); if (gone()) return; Object.assign(l, r.saved); if (r.logged) ACTS = [r.logged].concat(ACTS); H.toast(`Stage: ${to}`); }
      catch (err) { H.fail(err); } if (gone()) return; drawStage(); drawSales(); drawTl(); });
    $('#stageBar').addEventListener('click', e => { const b = e.target.closest('#stageAuto'); if (!b) return; X.busy(b, async () => { Object.assign(l, await API.updateLead(l.lead_id, { stage_manual: false, stage: l.system_stage })); if (gone()) return; H.toast('Stage is automatic again'); drawStage(); drawSales(); }).catch(H.fail); });
    $('#tlSeg').onclick = e => { const b = e.target.closest('button[data-tl]'); if (!b) return; filter = b.dataset.tl; v.querySelectorAll('#tlSeg button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); drawTl(); };

    // ---- expected deal value (admin)
    if (ME.admin && deal) { const dvSave = b => { const box = $('#dvBox'), raw = $('#dvIn').value.replace(/[₹,\s]/g, ''), n = raw === '' ? null : Number(raw), er = $('#dvErr');
        if (n !== null && !(n > 0 && n < 1e12)) { er.textContent = n === 0 ? 'Leave it empty when the value is not known.' : 'Enter an amount in rupees, for example 150000.'; return; }
        X.busy(b, async () => { const saved = await API.updateLead(l.lead_id, { deal_value: n === null ? null : Math.round(n * 100) / 100 }); if (gone()) return; Object.assign(l, saved); box.innerHTML = ''; drawSales(); H.toast(n === null ? 'Deal value removed' : 'Deal value saved: ' + H.inr(n)); }).catch(H.fail); };
      $('#salesCard').addEventListener('click', e => { const b = e.target.closest('button'), box = $('#dvBox'); if (!b || !box) return;
        if (b.id === 'dvEdit') { box.innerHTML = '<input id="dvIn">'; $('#dvIn').value = l.deal_value == null ? '' : l.deal_value; box.innerHTML = dvView(); $('#dvIn').focus(); }
        if (b.id === 'dvCancel') { box.innerHTML = ''; box.innerHTML = dvView(); } if (b.id === 'dvSave') dvSave(b); });
      $('#salesCard').addEventListener('keydown', e => { if (e.target.id !== 'dvIn') return; if (e.key === 'Enter') { e.preventDefault(); dvSave($('#dvSave')); } if (e.key === 'Escape') { $('#dvBox').innerHTML = ''; $('#dvBox').innerHTML = dvView(); } }); }

    // ---- next follow-up date
    if (ME.canWork) $('#salesCard').addEventListener('click', e => { const b = e.target.closest('button'), box = $('#fuBox'); if (!b || !box) return;
      if (b.id === 'fuEdit') { box.innerHTML = '<input type="date" id="fuDate">'; $('#fuDate').value = l.next_followup || ''; box.innerHTML = fuView(); $('#fuDate').focus(); }
      if (b.id === 'fuCancel') { box.innerHTML = ''; box.innerHTML = fuView(); }
      if (b.id === 'fuSave') { const d = $('#fuDate').value || null; X.busy(b, async () => { const saved = await API.updateLead(l.lead_id, { next_followup: d }); if (gone()) return;
        const f = $('#leadForm') && $('#leadForm').elements.next_followup; if (f && f.value === (l.next_followup || '')) f.value = d || ''; Object.assign(l, saved); $('#fuBox').innerHTML = ''; drawSales(); H.toast(d ? 'Follow-up set for ' + H.fmtD(d) : 'Follow-up date removed'); }).catch(H.fail); } });

    // ---- notes: always added at the end, never replaced, so two people cannot wipe each other's text
    if ($('#noteBtn')) $('#noteBtn').onclick = () => { const host = $('#noteHost'); if (host.firstChild) { host.querySelector('textarea').focus(); return; }
      host.innerHTML = `<form class="qform"><label class="full">New note<textarea name="n" rows="3" maxlength="2000"></textarea></label><p class="err" role="alert"></p><div class="rowbtns"><button class="btn" type="button" data-x>Cancel</button><button class="btn primary" type="submit">Save note</button></div></form>`;
      const f = host.firstChild; f.elements.n.focus(); f.querySelector('[data-x]').onclick = () => { host.innerHTML = ''; };
      f.onsubmit = e => { e.preventDefault(); const t = f.elements.n.value.trim(), er = f.querySelector('.err'); er.textContent = ''; if (!t) { er.textContent = 'Write the note first.'; return; }
        X.busy(f.querySelector('[type=submit]'), async () => { const now = await API.getLead(l.lead_id), old = (now && now.notes) || '', nn = (old ? old + '\n' : '') + `[${H.fmtD(H.todayIST())}, ${ME.display_name || 'team'}] ${t}`;
          const saved = await API.updateLead(l.lead_id, { notes: nn }); if (gone()) return; const ta = $('#leadForm') && $('#leadForm').elements.notes; if (ta && ta.value.trim() === String(l.notes || '').trim()) ta.value = nn;      // a half-typed edit in the form is left alone
          Object.assign(l, saved); host.innerHTML = ''; drawNotes(); H.toast('Note added'); }).catch(ex => { er.textContent = ex.message || 'Could not save the note.'; }); }; };

    // ---- record a call: one row in the activity log with channel Phone
    const actHost = $('#actFormHost');
    const afterAct = async (row, saved, isNew) => { ACTS = await API.activities(l.lead_id).catch(() => (isNew ? [saved].concat(ACTS) : ACTS)); if (gone()) return;
      if (ME.canWork && row.followup_date && row.setfu) { Object.assign(l, await API.updateLead(l.lead_id, { next_followup: row.followup_date })); if (gone()) return; const ff = $('#leadForm'); if (ff) ff.elements.next_followup.value = row.followup_date; }
      actHost.innerHTML = ''; drawTl(); drawSales(); };
    if ($('#callBtn')) $('#callBtn').onclick = () => { if (actHost.querySelector('#callForm')) return actHost.querySelector('[name=summary]').focus();
      actHost.innerHTML = `<form class="qform" id="callForm" novalidate>
        <label>Date of the call<input name="activity_date" type="date" required max="${H.todayIST()}" value="${H.todayIST()}"></label><label>Spoke with<input name="who" maxlength="80" value="${esc(l.contact_person || '')}"></label>
        <label class="full">What was discussed<textarea name="summary" rows="2" maxlength="500" placeholder="For example: explained the invoice automation, he will check with his partner"></textarea></label>
        <label class="full">Their response<input name="response" maxlength="500"></label><label>Next step<input name="next_action" maxlength="200"></label><label>Follow-up date<input name="followup_date" type="date" min="${H.todayIST()}"></label>
        ${ME.canWork ? '<label class="ck full"><input type="checkbox" name="setfu" checked> Also use the follow-up date as the lead\'s next follow-up</label>' : ''}
        <p class="err full" id="callErr" role="alert"></p><div class="rowbtns full"><button class="btn" type="button" id="callCancel">Cancel</button><button class="btn primary" type="submit" id="callSave">Save call</button></div></form>`;
      const f = actHost.querySelector('#callForm'), g = k => f.elements[k].value.trim(), er = actHost.querySelector('#callErr'); f.elements.summary.focus();
      actHost.querySelector('#callCancel').onclick = () => { actHost.innerHTML = ''; };
      f.onsubmit = e => { e.preventDefault(); er.textContent = '';
        if (!g('summary')) { er.textContent = 'Write what was discussed.'; f.elements.summary.focus(); return; }
        if (!g('activity_date') || g('activity_date') > H.todayIST()) { er.textContent = 'The date of the call cannot be in the future.'; return; }
        X.busy(actHost.querySelector('#callSave'), async () => { const row = { lead_id: l.lead_id, channel: 'Phone', activity_date: g('activity_date'), summary: (g('who') ? 'Call with ' + g('who') + ': ' : 'Call: ') + g('summary'), response: g('response') || null, next_action: g('next_action') || null, followup_date: g('followup_date') || null, assigned_to: ME.display_name || null };
          const saved = await API.saveActivity(row); H.toast('Call recorded'); await afterAct({ ...row, setfu: f.elements.setfu && f.elements.setfu.checked }, saved, true); }).catch(ex => { er.textContent = ex.message || 'Could not save the call.'; }); }; };

    // ---- add / edit / delete any activity (admin)
    const actForm = a => { const isNew = !a; a = a || { activity_date: H.todayIST(), channel: 'Meeting', assigned_to: ME.display_name };
      actHost.innerHTML = `<form class="qform" id="actForm"><label>Date<input name="activity_date" type="date" required value="${esc(a.activity_date || '')}"></label><label>Channel<select name="channel">${H.opt(H.CHANNELS, a.channel)}</select></label>
        <label class="full">What was done<input name="summary" required value="${esc(a.summary || '')}"></label><label class="full">Their response<input name="response" value="${esc(a.response || '')}"></label>
        <label>Next step<input name="next_action" value="${esc(a.next_action || '')}"></label><label>Follow-up date<input name="followup_date" type="date" value="${esc(a.followup_date || '')}"></label>
        <label>Owner<select name="assigned_to">${H.opt([...new Set([...H.REPS, a.assigned_to].filter(Boolean))], a.assigned_to, '-')}</select></label>
        <label class="ck"><input type="checkbox" name="setfu" ${isNew ? 'checked' : ''}> Also use as the lead's next follow-up</label>
        <p class="err full" role="alert"></p><div class="rowbtns full"><button class="btn" type="button" id="actCancel">Cancel</button><button class="btn primary" type="submit">${isNew ? 'Add' : 'Update'} activity</button></div></form>`;
      const f = actHost.querySelector('#actForm'), er = f.querySelector('.err'); f.elements.summary.focus(); actHost.querySelector('#actCancel').onclick = () => { actHost.innerHTML = ''; };
      f.onsubmit = e => { e.preventDefault(); er.textContent = ''; X.busy(f.querySelector('[type=submit]'), async () => { const row = { lead_id: l.lead_id }; if (!isNew) row.activity_id = a.activity_id;
        ['activity_date', 'channel', 'summary', 'response', 'next_action', 'followup_date', 'assigned_to'].forEach(k => { row[k] = f.elements[k].value.trim() || null; });
        const saved = await API.saveActivity(row); H.toast(isNew ? 'Activity added' : 'Activity updated'); await afterAct({ ...row, setfu: f.elements.setfu.checked }, saved, isNew); }).catch(ex => { er.textContent = ex.message; }); }; };
    if ($('#addAct')) $('#addAct').onclick = () => actForm();
    $('#tl').onclick = async e => { const b = e.target.closest('button[data-act]'); if (!b) return; const aid = b.closest('li').dataset.id, a = ACTS.find(x => x.activity_id === aid);
      if (b.dataset.act === 'edit') { actForm(a); actHost.scrollIntoView({ block: 'nearest' }); }
      else if (await H.askConfirm('Delete this activity?')) X.busy(b, async () => { await API.deleteActivity(aid); ACTS = ACTS.filter(x => x.activity_id !== aid); if (!gone()) { drawTl(); drawSales(); } H.toast('Deleted'); }).catch(H.fail); };

    // ---- details: only the fields that were changed are sent
    const form = $('#leadForm');
    if (form) { const tot = () => { const t = {}; H.SCORES.forEach(([k]) => { const x = form.elements[k].value; t[k] = x === '' ? null : +x; }); $('#scTotal').textContent = H.scoreOf(t); $('#scPr').innerHTML = H.prBadge(H.priorityOf(t)); };
      tot(); form.addEventListener('change', tot);
      form.onsubmit = e => { e.preventDefault(); const p = {}; FIELDS.forEach(k => { const x = form.elements[k].value.trim() || null; if (x !== (String(l[k] ?? '').trim() || null)) p[k] = x; }); H.SCORES.forEach(([k]) => { const x = form.elements[k].value === '' ? null : +form.elements[k].value; if (x !== (l[k] ?? null)) p[k] = x; });
        const bad = ['website', 'linkedin_url', 'contact_url'].find(k => p[k] && !/^https?:\/\//i.test(p[k])); if (bad) { form.elements[bad].focus(); $('#saveNote').textContent = 'Web addresses start with http:// or https://'; return; }
        if (!Object.keys(p).length) { $('#saveNote').textContent = 'Nothing has changed.'; return; }
        X.busy($('#saveLead'), async () => { Object.assign(l, await API.updateLead(l.lead_id, p)); if (gone()) return; $('#saveNote').textContent = 'Saved ' + H.fmtDT(new Date().toISOString()).slice(-5); H.toast('Saved'); drawOv(); drawSales(); drawNotes(); }).catch(H.fail); }; }

    // ---- same company / possible duplicate
    const dom = l.email && !FREE.test(l.email) ? l.email.split('@')[1] : null, or = [];
    if (l.email) or.push([['email', 'ilike', wild(l.email)]]);
    if (l.company && l.company.trim().length > 2) or.push([['company', 'ilike', wild(l.company.trim())]]);
    if (dom) or.push([['email', 'ilike', '%@' + wild(dom)]]);
    const nk = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ''), words = String(l.company || '').split(/[^A-Za-z0-9]+/).filter(Boolean);      // "ABC Pvt. Ltd." and "ABC Pvt Ltd" are one name
    const loose = nk(l.company).length > 3 ? X.query('leads', [['lead_id', 'neq', l.lead_id], ['company', 'ilike', words.join('%') + '%']], { size: 200 }).then(r => r.rows.filter(x => nk(x.company) === nk(l.company))).catch(() => []) : Promise.resolve([]);
    if (or.length) Promise.all([X.query('leads', [['lead_id', 'neq', l.lead_id]], { or, size: 20, order: ['emails_sent', false] }), loose]).then(([r, more]) => {
      if (r.count <= r.rows.length) { const has = new Set(r.rows.map(x => x.lead_id)), add = more.filter(x => !has.has(x.lead_id)); r = { count: r.count + add.length, rows: r.rows.concat(add).slice(0, 20) }; }
      if (gone() || !r.count) return; const low = s => String(s || '').trim().toLowerCase();
      const same = r.rows.filter(x => (l.email && low(x.email) === low(l.email)) || (l.phone && x.phone && String(x.phone).replace(/\D/g, '').slice(-10) === String(l.phone).replace(/\D/g, '').slice(-10) && low(x.company) === low(l.company)));
      $('#dupMark').innerHTML = same.length ? '<span class="badge lost">possible duplicate</span>' : `<span class="badge st">${H.fmtN(r.count)} more at this company</span>`;
      $('#sameHost').innerHTML = `<section class="card samecard" id="sameCo"><h2>Same company <span class="scope">${H.fmtN(r.count)} other record${r.count === 1 ? '' : 's'}</span></h2>
        <p class="small muted">${same.length ? 'A record marked "possible duplicate" has the same email address, or the same name and phone. Check it before contacting again.' : 'Same company name or the same email domain. One firm with several addresses gets one email, addressed to all of them.'}</p>
        <div class="tablewrap"><table><tbody>${r.rows.map(x => `<tr class="click" data-lead="${esc(x.lead_id)}"><td><a class="rowlink" href="#/lead/${encodeURIComponent(x.lead_id)}"><b>${esc(x.company || '')}</b></a> ${same.includes(x) ? '<span class="badge lost">possible duplicate</span>' : ''}<span class="sub">${esc(x.lead_id)} · ${esc(x.email || 'no email')}</span></td><td>${H.stageBadge(x.stage)}</td><td class="num nw">${H.fmtN(x.emails_sent)} sent</td></tr>`).join('')}</tbody></table></div>${r.count > r.rows.length ? `<p class="small muted">Showing ${r.rows.length} of ${H.fmtN(r.count)}.</p>` : ''}</section>`;
      $('#sameHost').onclick = e => { const tr = e.target.closest('tr[data-lead]'); if (tr && !e.target.closest('a')) location.hash = '#/lead/' + encodeURIComponent(tr.dataset.lead); };
    }).catch(e => console.warn(e));
    // ---- demo logins and invoices of this lead
    X.local('demos').then(R => { R = (R || []).filter(r => r.lead_id === l.lead_id); if (gone() || !R.length) return; $('#demoCard').hidden = false;
      $('#demoList').innerHTML = `<div class="tablewrap"><table><thead><tr><th>Demo</th><th>Access until</th><th class="num">Visits</th><th class="num">Time</th></tr></thead><tbody>${R.map((r, i) => `<tr class="click" data-i="${i}"><td><b>${esc(r.demo)}</b><span class="sub">${esc(r.display_name || r.email)}${r.first_open ? ' · last opened ' + H.fmtDT(r.last_seen || r.first_open) : ' · not opened yet'}</span></td><td>${X.demoUntil(r)}</td><td class="num">${H.fmtN(r.visits)}</td><td class="num">${X.mins(r.active_seconds)}</td></tr>`).join('')}</tbody></table></div>`;
      $('#demoList').onclick = e => { const tr = e.target.closest('tr[data-i]'); if (tr) X.demoPanel(R[+tr.dataset.i]); }; }).catch(() => {});
    if ($('#billList')) API.billingDocs(id).then(B => { if (gone()) return; $('#billList').innerHTML = B.length ? `<div class="tablewrap"><table><thead><tr><th>No.</th><th>Type</th><th>Date</th><th class="num">Total incl. GST</th><th>Status</th></tr></thead><tbody>${B.map(d => `<tr><td>${esc(d.doc_no || '')}</td><td>${d.doc_type === 'inv' ? 'Invoice' : 'Quotation'}</td><td>${H.fmtD(d.doc_date)}</td><td class="num">${H.inr(d.amount)}</td><td><span class="badge">${esc(d.status || '')}</span></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No invoices or quotations for this lead yet.</div>'; }).catch(e => { if (!gone()) $('#billList').innerHTML = `<div class="empty">Could not load: ${esc(e.message)}</div>`; });
  };
})();
