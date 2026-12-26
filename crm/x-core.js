/* Anvaaya CRM - redesign 2026-12: shell (sidebar, top bar, global search), one query layer, the records drawer
   The screens themselves are in x-pages.js, x-lead.js, x-ops.js and x-status.js.
   Works on the context app.js hands over after sign-in (window.CRMX.init). No data rules live here: every number
   comes from a definition in x-metrics.js. */
(function () {
  'use strict';
  const X = window.CRMX = window.CRMX || {};
  X.pages = X.pages || {};
  const M = window.CRM_METRICS, MET = Object.fromEntries(M.metrics.map(m => [m.id, m]));
  let H = null;                       // context from app.js (helpers, API, ME ...)

  // ------------------------------------------------------------------ icons (one stroke set)
  const IC = {
    home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 19v-1a4 4 0 0 0-3-3.9M15.5 3.2a3.5 3.5 0 0 1 0 6.6',
    board: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z', link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
    play: 'M5 4h14a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM10 8l5 3-5 3zM8 21h8', school: 'M2 9l10-5 10 5-10 5zM6 11.5V16c2 2 10 2 12 0v-4.5M22 9v6',
    rupee: 'M7 4h11M7 8h11M7 4c6 0 6 8 0 8l8 8', doc: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7', pulse: 'M2 12h4l3-8 4 16 3-8h6',
    rocket: 'M5 15c-1 1-2 5-2 6 1 0 5-1 6-2M9 15l-2-2c1-5 5-10 13-11-1 8-6 12-11 13zM15 9h.01', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
    menu: 'M4 6h16M4 12h16M4 18h16', x: 'M6 6l12 12M18 6 6 18', phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z',
    down: 'M6 9l6 6 6-6', out: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10', dl: 'M12 4v11M7 11l5 5 5-5M5 20h14', rail: 'M4 4h16v16H4zM9 4v16M15 10l-2 2 2 2', filter: 'M3 5h18l-7 8v6l-4-2v-4z', cols: 'M4 4h16v16H4zM10 4v16M15 4v16', note: 'M5 4h14v11l-5 5H5zM14 20v-5h5M8 9h8M8 13h4', mail: 'M3 6h18v12H3zM3 7l9 6 9-6', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4'
  };
  const icon = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${IC[n] || ''}"/></svg>`;
  X.icon = icon;

  // ------------------------------------------------------------------ one query layer (live = Supabase, preview = the snapshot)
  const val = v => { const m = typeof v === 'string' && /^\$today([+-]\d+)?$/.exec(v); return m ? (m[1] ? H.addDays(H.todayIST(), +m[1]) : H.todayIST()) : v; };      // $today, $today+60, $today-7
  const SEARCH_COLS = { leads: ['company', 'email', 'contact_person', 'lead_id', 'phone', 'city', 'website'] };
  const clean = s => String(s || '').replace(/[%,()*\\"']/g, ' ').trim();
  const orStr = g => { const one = ([c, op, v]) => (op === 'null' ? `${c}.is.null` : op === 'notnull' ? `${c}.not.is.null` : op === 'in' ? `${c}.in.(${v.map(x => '"' + x + '"').join(',')})` : `${c}.${op}.${val(v)}`); return g.map(x => x.length === 1 ? one(x[0]) : 'and(' + x.map(one).join(',') + ')').join(','); };
  function applyF(q, f) {
    for (const [c, op, v0] of f) { const v = val(v0);
      if (op === 'in') q = q.in(c, v);
      else if (op === 'nin') q = q.not(c, 'in', '(' + v.map(x => '"' + x + '"').join(',') + ')');
      else if (op === 'null') q = q.is(c, null);
      else if (op === 'notnull') q = q.not(c, 'is', null);
      else q = q[op](c, v);                                   // eq neq gt gte lt lte ilike
    }
    return q;
  }
  const cmp = { eq: (a, b) => a === b, neq: (a, b) => a !== b, gt: (a, b) => a > b, gte: (a, b) => a >= b, lt: (a, b) => a < b, lte: (a, b) => a <= b };
  function pred(f) {                                          // same meaning as the SQL: a missing value never matches a comparison
    const F = f.map(([c, op, v]) => [c, op, val(v)]);
    return r => F.every(([c, op, v]) => { const a = c.startsWith('leads.') ? (r.leads || {})[c.slice(6)] : r[c];      // "leads.region" = a column of the lead the row belongs to
      if (op === 'null') return a == null; if (op === 'notnull') return a != null; if (a == null) return false;
      if (op === 'in') return v.includes(a); if (op === 'nin') return !v.includes(a);
      if (op === 'ilike') return new RegExp('^' + String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i').test(String(a));
      if (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v)) return cmp[op](Date.parse(a), Date.parse(v));      // a moment, not a text
      return typeof v === 'number' ? cmp[op](Number(a), v) : cmp[op](String(a), String(v)); });
  }
  const COLS = {
    leads: 'lead_id,company,contact_person,email,phone,city,region,industry,lead_source,stage,stage_manual,status,emails_sent,replies,bounces,next_followup,assigned_to,priority,qualification_score,mailbox,reply_at,created_at,updated_at',
    email_events: 'event_id,lead_id,kind,status,event_date,sent_at,mailbox,detail,leads(company,region,industry,lead_source)',
    activities: 'activity_id,lead_id,activity_date,channel,summary,response,next_action,created_by,leads(company)',
    revenue: 'revenue_id,lead_id,project,mrr,total_billed,amount_received,outstanding,payment_status,invoice_date,renewal_date,leads(company)',
    sync_changes: 'change_id,run_id,at,area,kind,is_new,record_id,lead_id,company,label,changes'
  };
  const ORDER = { leads: ['updated_at', false], email_events: ['event_date', false], activities: ['activity_date', false], revenue: ['invoice_date', false], sync_changes: ['change_id', true] };
  const PK = { leads: 'lead_id', email_events: 'event_id', activities: 'activity_id', revenue: 'revenue_id', sync_changes: 'change_id' };
  /* LOCAL: small tables read in one go (partners, projects, demo logins, invoices). They are filtered, sorted and counted here with the
     very same conditions; each loader (x-ops.js) returns plain rows, "leads" = the lead the row belongs to. */
  const LOCAL = X.LOCAL = {}, LMEM = new Map();
  X.local = t => { const c = LMEM.get(t); if (c && Date.now() - c.at < 60000) return c.p; const p = Promise.resolve().then(() => LOCAL[t].load()); LMEM.set(t, { at: Date.now(), p }); p.catch(() => { if (LMEM.get(t) && LMEM.get(t).p === p) LMEM.delete(t); }); return p; };
  const pick = (R, o, k, SC, ord, size, page) => {                // search, order and page a list held in memory
    if (SC) R = R.filter(SC);
    const count = R.length; if (o.head) return { rows: [], count };
    const [oc, asc] = ord, key = r => (typeof oc === 'function' ? oc(r) : oc.startsWith('leads.') ? (r.leads || {})[oc.slice(6)] : r[oc]);
    return { count, rows: R.slice().sort((a, b) => { const x = key(a), y = key(b); if (x == null || y == null) return (x == null ? 1 : 0) - (y == null ? 1 : 0) || (a[k] < b[k] ? -1 : 1); const c = x < y ? -1 : x > y ? 1 : 0; return (asc ? c : -c) || (a[k] < b[k] ? -1 : 1); }).slice(page * size, page * size + size) }; };
  const LEAD_SEARCH = ['company', 'email', 'lead_id'];           // searching a list of emails / activities / projects looks at the lead they belong to
  X.defLocal = (t, d) => { LOCAL[t] = d; ORDER[t] = d.order; PK[t] = d.pk; };
  let LEADMAP = null;
  const leadMap = D => LEADMAP || (LEADMAP = new Map(D.leads.map(l => [l.lead_id, l])));
  /* query(table, conditions, {cols, search, or, via, order:[col, asc], page, size, head}) -> {rows, count}
     or  = at least one of these groups of conditions; via = {t, f}: the lead has a row in t that meets f */
  async function query(t, f, o = {}) {
    const size = o.size || 50, page = o.page || 0, ord = o.order || ORDER[t], s = o.search ? clean(o.search) : '';
    if (LOCAL[t]) {
      let R = (await X.local(t)).filter(pred(f)); if (o.or) { const G = o.or.map(pred); R = R.filter(r => G.some(g => g(r))); }
      const n = s.toLowerCase(); return pick(R, o, LOCAL[t].pk, s ? r => LOCAL[t].search.some(c => { const x = c.startsWith('leads.') ? (r.leads || {})[c.slice(6)] : r[c]; return x != null && String(x).toLowerCase().includes(n); }) : null, ord, size, page);
    }
    if (H.API.mode !== 'live') {
      const D = H.API.raw, emb = t !== 'leads' && (s || f.some(c => c[0].startsWith('leads.')));
      let R = (emb ? D[t].map(r => ({ ...r, leads: leadMap(D).get(r.lead_id) || null })).filter(r => r.leads) : D[t]).filter(pred(f));
      if (o.or) { const G = o.or.map(pred); R = R.filter(r => G.some(g => g(r))); }
      if (o.via) { const ids = new Set(D[o.via.t].filter(pred(o.via.f)).map(r => r.lead_id)); R = R.filter(r => ids.has(r.lead_id)); }
      if (s) { const n = s.toLowerCase(), C = t === 'leads' ? SEARCH_COLS.leads : LEAD_SEARCH; R = R.filter(r => { const x = t === 'leads' ? r : r.leads; return C.some(c => x[c] != null && String(x[c]).toLowerCase().includes(n)); }); }
      const count = R.length; if (o.head) return { rows: [], count };
      const [oc, asc] = ord, k = PK[t];
      R = R.slice().sort((a, b) => { const x = a[oc], y = b[oc]; if (x == null || y == null) return (x == null ? 1 : 0) - (y == null ? 1 : 0) || (a[k] < b[k] ? -1 : 1); const c = x < y ? -1 : x > y ? 1 : 0; return (asc ? c : -c) || (a[k] < b[k] ? -1 : 1); });
      R = R.slice(page * size, page * size + size);
      if (t !== 'leads') R = R.map(r => ({ ...r, leads: leadMap(D).get(r.lead_id) || null }));
      return new Promise(ok => setTimeout(() => ok({ rows: R, count }), 30));
    }
    let cols = o.cols || (t === 'leads' && X.hasDeal ? COLS.leads + ',deal_value' : COLS[t]);
    if (t !== 'leads' && (s || f.some(c => c[0].startsWith('leads.')))) cols = cols.replace('leads(', 'leads!inner(');      // a condition on the lead: only rows that have a lead
    if (o.via) cols += `,${o.via.t}!inner(${PK[o.via.t]})`;
    let q = H.SB.from(t).select(cols, { count: 'exact', head: !!o.head });
    q = applyF(q, f);
    if (o.via) q = applyF(q, o.via.f.map(([c, op, v]) => [`${o.via.t}.${c}`, op, v]));
    if (o.or) q = q.or(orStr(o.or));
    if (s) q = t === 'leads' ? q.or(SEARCH_COLS.leads.map(c => `${c}.ilike.%${s}%`).join(',')) : q.or(LEAD_SEARCH.map(c => `${c}.ilike.%${s}%`).join(','), { referencedTable: 'leads' });
    if (o.head) { const r = await q; if (r.error) throw new Error(r.error.message || 'the database did not answer'); return { rows: [], count: r.count || 0 }; }
    q = q.order(ord[0], { ascending: !!ord[1], nullsFirst: false }).order(PK[t], { ascending: true });
    const r = await q.range(page * size, page * size + size - 1);
    if (r.error) throw new Error(r.error.message);
    return { rows: r.data || [], count: r.count || 0 };
  }
  async function count(t, f, o) { return (await query(t, f, { ...(o || {}), head: true })).count; }
  async function fetchAll(t, f, o = {}) {                     // every row of a (bounded) result, 1,000 at a time; pages after the first are asked for together
    const a = await query(t, f, { ...o, page: 0, size: 1000 }), n = Math.min(Math.ceil(a.count / 1000), o.maxPages || 25), rest = [];
    for (let p = 1; p < n; p += 4) rest.push(...(await Promise.all([0, 1, 2, 3].filter(i => p + i < n).map(i => query(t, f, { ...o, page: p + i, size: 1000 })))));
    return { rows: a.rows.concat(...rest.map(r => r.rows)), count: a.count };
  }
  /* parts(metric, extra, viaExtra): the one place where a metric plus extra conditions becomes a question to the database */
  const parts = (id, extra, viaExtra) => { const m = MET[id]; return { t: m.t, f: m.f.concat(extra || []), or: m.or, via: m.via && { t: m.via.t, f: m.via.f.concat(viaExtra || []) } }; };
  const CACHE = new Map();
  async function metric(id, extra, viaExtra) {                // the number of one metric (60-second memory so a screen does not ask twice)
    const m = MET[id], key = JSON.stringify([id, extra || [], viaExtra || [], H.todayIST()]);
    const c = CACHE.get(key); if (c && Date.now() - c.at < 60000) return c.p;
    const P = parts(id, extra, viaExtra), run = m.sum ? fetchAll(P.t, P.f, { or: P.or }).then(r => r.rows.reduce((a, x) => a + (Number(x[m.sum]) || 0), 0)) : count(P.t, P.f, { or: P.or, via: P.via });
    const p = run.catch(e => { CACHE.delete(key); if (m.t !== 'leads') return null; throw e; });   // null = this login may not read that table
    CACHE.set(key, { at: Date.now(), p }); return p;
  }
  Object.assign(X, { query, count, fetchAll, metric, parts, MET, pred, clearCache: () => { CACHE.clear(); LMEM.clear(); } });

  // ------------------------------------------------------------------ small UI helpers
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  /* busy(button, fn): the button is disabled while fn runs, so a double click cannot save twice */
  async function busy(btn, fn) { if (btn.disabled) return; btn.disabled = true; btn.classList.add('busy');
    try { return await fn(); } finally { btn.disabled = false; btn.classList.remove('busy'); } }
  document.addEventListener('input', e => { const f = e.target.closest && e.target.closest('.qform'), er = f && f.querySelector('.err'); if (er && er.textContent) er.textContent = ''; });      // a message goes away once the person types
  const fmtV = (v, id) => (v == null ? '<span class="na" title="Not available for this login">n/a</span>' : id && MET[id] && MET[id].money ? H.inr(v) : id && MET[id] && MET[id].mins ? X.mins(v) : H.fmtN(v));
  X.mins = sec => { sec = Number(sec) || 0; if (!sec) return '0 min'; const m = Math.round(sec / 60); return m < 1 ? '<1 min' : m < 60 ? m + ' min' : H.fmtN(Math.floor(m / 60)) + ' h ' + (m % 60) + ' min'; };
  function csv(name, head, rows) {
    const q = v => { v = v == null ? '' : String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const blob = new Blob(['\ufeff' + [head.map(q).join(','), ...rows.map(r => r.map(q).join(','))].join('\r\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  // the day of a moment, in India time
  const isoDay = ts => { if (!ts) return ''; const s = String(ts); if (s.length <= 10) return s; const d = new Date(s); return isNaN(d) ? s.slice(0, 10) : new Date(d.getTime() + 19800000).toISOString().slice(0, 10); };
  const day = ts => H.fmtD(isoDay(ts));
  Object.assign(X, { el, busy, fmtV, csv, day, isoDay });

  // ------------------------------------------------------------------ records drawer: the list behind any number
  const coCell = r => H.esc((r.leads && r.leads.company) || r.lead_id || 'No lead linked');
  const VIEW = X.VIEW = {      // head: [heading, column to sort by or null, number?]; filters: [column, label, values]
    leads: { head: [['Lead', 'company'], ['Stage', null], ['Status', 'status'], ['Region', 'region'], ['Industry', 'industry'], ['Emails', 'emails_sent', 1], ['Replies', 'replies', 1], ['Follow-up', 'next_followup']],
      filters: () => [['stage', 'Stage', H.STAGES], ['region', 'Region', M.regions], ['priority', 'Priority', ['High', 'Medium', 'Low']]],
      row: r => `<tr class="click" data-lead="${H.esc(r.lead_id)}"><td><a class="rowlink" href="#/lead/${encodeURIComponent(r.lead_id)}"><b>${H.esc(r.company || '(no name)')}</b></a><span class="sub">${H.esc(r.lead_id)}${r.contact_person ? ' · ' + H.esc(r.contact_person) : ''}</span></td><td>${H.stageBadge(r.stage)}</td><td>${H.esc(r.status || '')}</td><td>${H.esc(r.region || '')}</td><td>${H.esc(r.industry || '')}</td><td class="num">${H.fmtN(r.emails_sent)}</td><td class="num">${H.fmtN(r.replies)}</td><td>${H.fuCell(r.next_followup)}</td></tr>`,
      csv: [['Lead ID', 'Company', 'Contact', 'Email', 'Phone', 'City', 'Region', 'Industry', 'Source', 'Stage', 'Status', 'Priority', 'Emails sent', 'Replies', 'Next follow-up'],
        r => [r.lead_id, r.company, r.contact_person, r.email, r.phone, r.city, r.region, r.industry, r.lead_source, r.stage, r.status, r.priority, r.emails_sent, r.replies, r.next_followup]] },
    email_events: { head: [['Date', 'event_date'], ['Email', 'kind'], ['Result', 'status'], ['Mailbox', 'mailbox'], ['Lead', null], ['Detail', null]],
      filters: () => [['mailbox', 'Mailbox', X.MAILBOXES], ['kind', 'Type', ['E1', 'E2', 'E3', 'personal'].map(k => [k, KIND[k]])], ['status', 'Result', [['sent', 'Delivered or no bounce'], ['bounced', 'Bounced'], ['received', 'Received']]]],
      row: r => `<tr class="${r.lead_id ? 'click' : ''}" data-lead="${H.esc(r.lead_id || '')}"><td class="nw">${H.fmtD(r.event_date)}${r.sent_at ? `<span class="sub">${H.fmtDT(r.sent_at).slice(-5)}</span>` : ''}</td><td>${H.esc(KIND[r.kind] || r.kind)}</td><td>${r.status === 'bounced' ? '<span class="badge lost">bounced</span>' : H.esc(r.status || '')}</td><td>${H.esc((r.mailbox || '').split('@')[0])}</td><td>${r.lead_id ? `<a class="rowlink" href="#/lead/${encodeURIComponent(r.lead_id)}"><b>${coCell(r)}</b></a><span class="sub">${H.esc(r.lead_id)}</span>` : '<span class="muted">No lead linked</span>'}</td><td class="clip" title="${H.esc(r.detail || '')}">${H.esc(r.detail || '')}</td></tr>`,
      csv: [['Date', 'Type', 'Result', 'Mailbox', 'Lead ID', 'Company'], r => [r.event_date, KIND[r.kind] || r.kind, r.status, r.mailbox, r.lead_id, r.leads && r.leads.company]] },
    activities: { head: [['Date', 'activity_date'], ['Channel', 'channel'], ['Lead', null], ['What was done', null], ['Response', null]],
      filters: () => [['channel', 'Channel', ['Phone', 'Meeting']]],
      row: r => `<tr class="click" data-lead="${H.esc(r.lead_id)}"><td class="nw">${H.fmtD(r.activity_date)}</td><td>${H.esc(r.channel)}</td><td><a class="rowlink" href="#/lead/${encodeURIComponent(r.lead_id)}"><b>${coCell(r)}</b></a><span class="sub">${H.esc(r.lead_id)}</span></td><td class="wrap">${H.esc(r.summary || '')}</td><td class="wrap">${H.esc(r.response || '')}</td></tr>`,
      csv: [['Date', 'Channel', 'Lead ID', 'Company', 'Summary', 'Response'], r => [r.activity_date, r.channel, r.lead_id, r.leads && r.leads.company, r.summary, r.response]] },
    revenue: { head: [['Customer', null], ['Project', 'project'], ['MRR', 'mrr', 1], ['Billed', 'total_billed', 1], ['Outstanding', 'outstanding', 1], ['Payment', 'payment_status'], ['Renewal', 'renewal_date']],
      filters: () => [['payment_status', 'Payment', H.PAY_STATUS]],
      row: r => `<tr class="click" data-open="revenue" data-id="${H.esc(r.revenue_id)}"><td><b>${coCell(r)}</b><span class="sub">${H.esc(r.lead_id)}</span></td><td>${H.esc(r.project)}</td><td class="num">${H.inr(r.mrr)}</td><td class="num">${H.inr(r.total_billed)}</td><td class="num">${H.inr(r.outstanding)}</td><td>${H.esc(r.payment_status || '')}</td><td>${H.fmtD(r.renewal_date)}</td></tr>`,
      csv: [['Lead ID', 'Company', 'Project', 'MRR', 'Billed', 'Received', 'Outstanding', 'Payment', 'Invoice date', 'Renewal date'], r => [r.lead_id, r.leads && r.leads.company, r.project, r.mrr, r.total_billed, r.amount_received, r.outstanding, r.payment_status, r.invoice_date, r.renewal_date]] }
  };
  X.coCell = coCell;
  VIEW.deals = { ...VIEW.leads, head: [['Lead', 'company'], ['Stage', null], ['Deal value', 'deal_value', 1], ['Region', 'region'], ['Industry', 'industry'], ['Follow-up', 'next_followup']],
    row: r => `<tr class="click" data-lead="${H.esc(r.lead_id)}"><td><a class="rowlink" href="#/lead/${encodeURIComponent(r.lead_id)}"><b>${H.esc(r.company || '(no name)')}</b></a><span class="sub">${H.esc(r.lead_id)}${r.contact_person ? ' · ' + H.esc(r.contact_person) : ''}</span></td><td>${H.stageBadge(r.stage)}</td><td class="num"><b>${H.inr(r.deal_value)}</b></td><td>${H.esc(r.region || '')}</td><td>${H.esc(r.industry || '')}</td><td>${H.fuCell(r.next_followup)}</td></tr>`,
    csv: [VIEW.leads.csv[0].concat('Expected deal value'), r => VIEW.leads.csv[1](r).concat(r.deal_value)] };
  const KIND = { E1: 'Email 1', E2: 'Email 2', E3: 'Email 3', personal: 'Personal email', reply: 'Reply', auto_reply: 'Automatic reply', bounce: 'Bounce notice' };
  X.KIND = KIND; X.MAILBOXES = [];
  let drawerSeq = 0, drawerBack = null;
  /* openRecords({title, def, t, f, or, via, expect, money}): expect = the number that was clicked; the drawer shows its own count beside it */
  function openRecords(o) {
    if (o.deal) o = { ...o, t0: 'deals' };
    closeDrawer(); drawerBack = document.activeElement;
    const my = ++drawerSeq, V = VIEW[o.t0 || o.t], st = { page: 0, search: '', order: null, flt: {} }, F = V.filters().filter(([c, , vals]) => vals.length > 1 && !o.f.some(x => x[0] === c && x[1] === 'eq') && !(c === 'status' && o.t === 'email_events' && o.f.some(x => x[0] === 'kind' && x[1] === 'eq' && /reply/.test(x[2]))));
    const d = el(`<div class="drawer-wrap" id="drawer"><div class="drawer-bg" data-close></div><aside class="drawer" role="dialog" aria-modal="true" aria-label="${H.esc(o.title)}">
      <header><div><h2>${H.esc(o.title)} <span class="dcount" id="drTotal"></span></h2><p class="muted small">${H.esc(o.def || '')}</p></div><button class="btn ghost sm" type="button" data-close aria-label="Close">${icon('x')}</button></header>
      <div class="drawer-tools"><input type="search" id="drQ" placeholder="${o.t === 'leads' || LOCAL[o.t] ? 'Search this list' : 'Search by company, address or Lead ID'}" aria-label="Search in this list">
        ${F.map(([c, l, vals]) => `<select data-flt="${c}" aria-label="${l}">${H.opt(vals, '', l + ': all')}</select>`).join('')}
        <span id="drCount" class="small muted" aria-live="polite"></span><span class="grow"></span>${H.ME.admin ? `<button class="btn sm" type="button" id="drCsv">${icon('dl', 15)} Export</button>` : ''}</div>
      <div class="tablewrap drawer-body"><table><thead><tr id="drHead"></tr></thead><tbody id="drBody"><tr><td colspan="${V.head.length}" class="loading">Loading...</td></tr></tbody></table></div>
      <footer class="pager"><button class="btn sm" id="drPrev" type="button">Previous</button><span id="drPage" class="small muted"></span><button class="btn sm" id="drNext" type="button">Next</button></footer></aside></div>`);
    document.body.appendChild(d); document.body.classList.add('drawer-open');
    const $ = s => d.querySelector(s);
    const conds = () => o.f.concat(Object.entries(st.flt).filter(([, v]) => v).map(([c, v]) => [c, 'eq', v]));
    const filtered = () => !!st.search || Object.values(st.flt).some(Boolean);
    const heads = () => { const cur = st.order || ORDER[o.t]; $('#drHead').innerHTML = V.head.map(([h, c, n]) => c ? `<th class="sort ${n ? 'num' : ''} ${cur[0] === c ? 'on' : ''}" data-sort="${c}" tabindex="0" role="button" aria-label="Sort by ${h}">${h}${cur[0] === c ? (cur[1] ? ' ↑' : ' ↓') : ''}</th>` : `<th class="${n ? 'num' : ''}">${h}</th>`).join(''); };
    const load = async () => {
      const tk = st.tk = (st.tk || 0) + 1; heads();
      try {
        const r = await query(o.t, conds(), { or: o.or, via: o.via, search: st.search || o.search, page: st.page, size: 50, order: st.order || undefined });
        if (o.sum && st.sum == null) { const a = await fetchAll(o.t, o.f, { or: o.or, via: o.via, search: o.search }); st.sum = a.rows.reduce((n, x) => n + (+x[o.sum] || 0), 0); $('#drTotal').dataset.drsum = st.sum; }      // the list adds itself up; it does not repeat the figure that was clicked
        if (my !== drawerSeq || tk !== st.tk) return;
        $('#drBody').innerHTML = r.rows.length ? r.rows.map(V.row).join('') : `<tr><td colspan="${V.head.length}" class="empty">${filtered() ? 'Nothing in this list matches the search or filter.' : 'No records.'}</td></tr>`;
        const pages = Math.max(1, Math.ceil(r.count / 50));
        if (!filtered()) { $('#drTotal').textContent = H.fmtN(r.count); $('#drTotal').dataset.drcount = r.count; }
        $('#drCount').innerHTML = filtered() ? `<b>${H.fmtN(r.count)}</b> matching` : !o.money && o.expect != null && o.expect !== r.count ? `<span class="warn">The figure you clicked was ${H.fmtN(o.expect)}; the data has changed since.</span>` : o.money && st.sum != null ? `Total <b>${fmtV(st.sum, o.mid)}</b>${Math.abs(st.sum - o.expect) > .5 ? ` <span class="warn">The figure you clicked was ${fmtV(o.expect, o.mid)}; the data has changed since.</span>` : ''}` : '';
        $('#drPage').textContent = `Page ${st.page + 1} of ${H.fmtN(pages)}`; $('#drPrev').disabled = st.page === 0; $('#drNext').disabled = st.page >= pages - 1;
      } catch (e) { if (my === drawerSeq) $('#drBody').innerHTML = `<tr><td colspan="${V.head.length}" class="empty">Could not load this list: ${H.esc(e.message)}</td></tr>`; }
    };
    const sortBy = e => { const h = e.target.closest('th[data-sort]'); if (!h || (e.type === 'keydown' && e.key !== 'Enter')) return false; const cur = st.order || ORDER[o.t], c = h.dataset.sort; st.order = [c, cur[0] === c ? !cur[1] : !/(_date|sent|replies|mrr|billed|outstanding|value|amount|visits|seconds|days_left|received|_seen)$/.test(c)]; st.page = 0; load(); return true; };
    d.addEventListener('click', e => {
      if (e.target.closest('[data-close]')) return closeDrawer();
      if (sortBy(e) || e.target.closest('a')) return;
      const op = e.target.closest('tr[data-open]'); if (op) return X.openRow(op.dataset.open, op.dataset.id); const hr = e.target.closest('tr[data-href]'); if (hr) { location.hash = hr.dataset.href; return; }
      const tr = e.target.closest('tr[data-lead]'); if (tr && tr.dataset.lead) location.hash = '#/lead/' + encodeURIComponent(tr.dataset.lead);
    });
    $('#drQ').addEventListener('input', H.debounce(e => { st.search = e.target.value; st.page = 0; load(); }, 250));
    d.addEventListener('change', e => { const s = e.target.closest('select[data-flt]'); if (s) { st.flt[s.dataset.flt] = s.value; st.page = 0; load(); } });
    $('#drPrev').onclick = () => { st.page--; load(); }; $('#drNext').onclick = () => { st.page++; load(); };
    if ($('#drCsv')) $('#drCsv').onclick = e => busy(e.currentTarget, async () => {
      const r = await fetchAll(o.t, conds(), { or: o.or, via: o.via, search: st.search || o.search, order: st.order || undefined, maxPages: 60 });
      csv(o.title.replace(/[^\w]+/g, '_') + '.csv', V.csv[0], r.rows.map(V.csv[1]));
      H.toast(r.rows.length < r.count ? `Exported the first ${H.fmtN(r.rows.length)} of ${H.fmtN(r.count)}` : `Exported ${H.fmtN(r.rows.length)} rows`);
    }).catch(H.fail);
    d.addEventListener('keydown', e => { if (e.key === 'Escape') return closeDrawer(); sortBy(e);
      trap(d, e); });
    $('#drQ').focus({ preventScroll: true });
    return load();
  }
  function closeDrawer() { drawerSeq++; const d = document.getElementById('drawer'); if (!d) return; d.remove(); document.body.classList.remove('drawer-open'); if (drawerBack && drawerBack.isConnected) drawerBack.focus({ preventScroll: true }); drawerBack = null; }
  const openMetric = (id, extra, expect, titleExtra, viaExtra) => { const m = MET[id]; return openRecords({ title: m.label + (titleExtra ? ' - ' + titleExtra : ''), def: m.def, ...parts(id, extra, viaExtra), expect, money: !!m.sum, deal: !!m.deal, sum: m.sum, mid: id }); };
  /* openPanel: one record in full, in the same side panel the lists use */
  function openPanel({ title, sub, body, actions, tag }) {
    closeDrawer(); drawerBack = document.activeElement;
    const d = el(`<div class="drawer-wrap" id="drawer"><div class="drawer-bg" data-close></div><aside class="drawer panel" role="dialog" aria-modal="true" aria-label="${H.esc(title)}"><header><div><h2>${H.esc(title)} ${tag || ''}</h2><p class="muted small">${sub || ''}</p></div><div class="phx">${actions || ''}<button class="btn ghost sm" type="button" data-close aria-label="Close">${icon('x')}</button></div></header><div class="panel-body">${body}</div></aside></div>`);
    document.body.appendChild(d); document.body.classList.add('drawer-open');
    d.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeDrawer(); });
    d.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); trap(d, e); });
    d.querySelector('button[data-close]').focus({ preventScroll: true }); return d;
  }
  const trap = (d, e) => { if (e.key !== 'Tab') return; const L = Array.from(d.querySelectorAll('button,input,select,textarea,a[href],[tabindex="0"]')).filter(x => !x.disabled && x.offsetParent); if (!L.length) return; if (e.shiftKey && document.activeElement === L[0]) { e.preventDefault(); L[L.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === L[L.length - 1]) { e.preventDefault(); L[0].focus(); } };
  X.openRow = (t, id) => LOCAL[t].open(id);                       // each table says how one of its records opens (x-ops.js)
  Object.assign(X, { openRecords, openMetric, openPanel, closeDrawer });
  /* One listener for the whole page area (added once, never per screen): anything with data-m opens the list behind it.
     data-x = extra conditions, data-vx = extra conditions on the linked emails, data-n = the number shown, data-t = words for the title. */
  function metricClicks(root) {
    const go = e => { const t = e.target.closest && e.target.closest('[data-m]'); if (!t || !MET[t.dataset.m] || e.target.closest('.i')) return;
      if (e.type === 'keydown' && ((e.key !== 'Enter' && e.key !== ' ') || e.target !== t)) return; e.preventDefault();
      const v = t.querySelector('[data-v]'), n = t.dataset.n || (v && v.dataset.n);
      openMetric(t.dataset.m, t.dataset.x ? JSON.parse(t.dataset.x) : null, n == null || n === '' ? null : +n, t.dataset.t, t.dataset.vx ? JSON.parse(t.dataset.vx) : null); };
    root.addEventListener('click', go); root.addEventListener('keydown', go);
  }

  // ------------------------------------------------------------------ shell: sidebar, top bar, global search
  const TITLES = { dashboard: 'Dashboard', analytics: 'Analytics', leads: 'Leads', lead: 'Lead', pipeline: 'Pipeline', partners: 'Partnerships', demos: 'Demos', schools: 'Schools Software', revenue: 'Revenue', billing: 'Billing', status: 'Automation status', lp: 'Launch + Partners' };
  const GROUPS = { dashboard: 'Overview', analytics: 'Overview', leads: 'Sales', lead: 'Sales', pipeline: 'Sales', partners: 'Growth', demos: 'Growth', schools: 'Growth', lp: 'Growth', revenue: 'Finance', billing: 'Finance', status: 'System' };
  function crumbs(r, last) {                                  // Sales > Leads > the lead's name
    const c = document.getElementById('crumbs'); if (!c) return;
    c.innerHTML = `<span class="cg">${H.esc(GROUPS[r] || '')}</span>` + (r === 'lead' ? `<a href="${H.esc(X.lastLeads || '#/leads')}">Leads</a><b>${H.esc(last || '')}</b>` : last ? `<a href="#/${r}">${H.esc(TITLES[r])}</a><b>${H.esc(last)}</b>` : `<b>${H.esc(TITLES[r] || '')}</b>`);
  }
  X.crumbs = crumbs;
  X.gate = r => (((r === 'revenue' || r === 'billing') && !H.ME.admin) ? TITLES[r] + ' is not available for this login.' : r === 'status' && !H.ME.admin ? 'Automation status is not available for this login.' : null);
  let navArea = '';
  X.onRoute = r => {
    if (navArea !== r) { window.scrollTo(0, 0); navArea = r; }
    closeDrawer(); document.body.classList.remove('side-open');
    document.title = (TITLES[r] || 'CRM') + ' - Anvaaya CRM';
    const gs = document.getElementById('gsResults'); if (gs) gs.hidden = true;
    crumbs(r);
    document.querySelectorAll('#nav a[data-r]').forEach(a => { const on = a.dataset.r === (r === 'lead' ? 'leads' : r); a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  };
  function shell() {
    document.querySelectorAll('[data-ic]').forEach(i => { i.outerHTML = icon(i.dataset.ic, +i.dataset.s || 18); });
    // collapsible groups (remembered)
    const saved = (() => { try { return JSON.parse(H.LS.getItem('anv-crm-side') || '{}'); } catch (e) { return {}; } })();
    document.querySelectorAll('.sgroup').forEach(g => {
      const b = g.querySelector('.sgh'), set = open => { g.classList.toggle('shut', !open); b.setAttribute('aria-expanded', open); };
      set(saved[g.dataset.g] !== false);
      b.onclick = () => { const open = g.classList.contains('shut'); set(open); saved[g.dataset.g] = open; H.LS.setItem('anv-crm-side', JSON.stringify(saved)); };
    });
    document.getElementById('sideBtn').onclick = () => document.body.classList.toggle('side-open');
    document.getElementById('sideBg').onclick = () => document.body.classList.remove('side-open');
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('side-open')) { document.body.classList.remove('side-open'); document.getElementById('sideBtn').focus(); } });
    // icons-only sidebar (remembered); the name of each screen is then a tooltip
    const railBtn = document.getElementById('railBtn'), rail = on => { document.body.classList.toggle('rail', on); railBtn.setAttribute('aria-label', on ? 'Show the full menu' : 'Show icons only'); railBtn.setAttribute('aria-pressed', on);
      document.querySelectorAll('#nav a').forEach(a => { const w = a.textContent.trim(); if (on) { a.setAttribute('data-tip', w); a.setAttribute('aria-label', w); } else { a.removeAttribute('data-tip'); a.removeAttribute('aria-label'); } }); };
    rail(H.LS.getItem('anv-crm-rail') === '1');
    railBtn.onclick = () => { const on = !document.body.classList.contains('rail'); rail(on); H.LS.setItem('anv-crm-rail', on ? '1' : '0'); };
    // account menu
    const role = H.ME.admin ? 'Admin' : H.ME.member ? 'Team member' : 'Read-only', um = document.getElementById('userMenu'), ub = document.getElementById('userBtn'), nm = H.ME.display_name || H.ME.email || '';
    document.getElementById('whoRole').textContent = role; document.getElementById('whoMail').textContent = H.ME.email || '';
    document.getElementById('userIni').textContent = nm.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
    const menu = open => { um.hidden = !open; ub.setAttribute('aria-expanded', open); };
    menu(false); ub.onclick = () => menu(um.hidden);
    um.onclick = e => { if (e.target.closest('a,button')) menu(false); };
    // admin-only areas: hidden for everyone else (the database refuses them as well)
    document.querySelectorAll('[data-admin]').forEach(a => { a.hidden = !H.ME.admin; });
    if (X.wired) return; X.wired = true;                       // everything below is added once, also when somebody signs out and in again
    document.addEventListener('click', e => { if (!e.target.closest('.user')) menu(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !um.hidden) { menu(false); ub.focus(); } });
    metricClicks(H.view());
    // global search: leads by name, address, contact, phone, city, website, ID; screens; partners and demo logins
    let OTHER = null; const others = () => OTHER || (OTHER = Promise.all([H.API.partners().catch(() => []), X.local('demos').catch(() => [])]).then(([P, D]) => [
      ...P.map(p => ({ k: 'Partner', n: p.partner_name, s: [p.partner_id, p.organisation, p.status].filter(Boolean).join(' · '), h: '#/partners/' + encodeURIComponent(p.partner_id) })), ...D.map(d => ({ k: 'Demo', n: d.demo, s: [d.display_name, d.company, d.email].filter(Boolean).join(' · '), h: '#/demos' }))]));
    X.resetSearch = () => { OTHER = null; };
    const inp = document.getElementById('gsearch'), box = document.getElementById('gsResults'); let seq = 0, cur = -1;
    const items = () => Array.from(box.querySelectorAll('a'));
    const mark = () => items().forEach((a, i) => a.classList.toggle('cur', i === cur));
    const run = H.debounce(async () => {
      const s = inp.value.trim(), my = ++seq; cur = -1;
      if (s.length < 2) { box.hidden = true; return; }
      const pagesHit = Array.from(document.querySelectorAll('#nav a[data-r]')).filter(a => !a.hidden && a.textContent.toLowerCase().includes(s.toLowerCase()));
      let r = { rows: [], count: 0 }, err = '';
      try { r = await query('leads', [], { search: s, size: 8, order: ['emails_sent', false] }); } catch (e) { err = e.message; }
      const oth = (await others().catch(() => [])).filter(x => (x.n + ' ' + x.s).toLowerCase().includes(s.toLowerCase())).slice(0, 6);
      if (my !== seq) return;
      box.innerHTML = (pagesHit.length ? `<div class="gs-h">Screens</div>` + pagesHit.map(a => `<a href="${a.getAttribute('href')}">${H.esc(a.textContent.trim())}</a>`).join('') : '') +
        `<div class="gs-h">Leads${r.count ? ` <span class="muted">${H.fmtN(r.count)} found</span>` : ''}</div>` +
        (err ? `<div class="gs-e">Search failed: ${H.esc(err)}</div>` : r.rows.length ? r.rows.map(l => `<a href="#/lead/${encodeURIComponent(l.lead_id)}"><b>${H.esc(l.company || '(no name)')}</b><span class="sub">${H.esc(l.lead_id)}${l.contact_person ? ' · ' + H.esc(l.contact_person) : ''} · ${H.esc(l.stage)}${l.city ? ' · ' + H.esc(l.city) : ''}${l.email ? ' · ' + H.esc(l.email) : ''}</span></a>`).join('') +
          (r.count > r.rows.length ? `<a class="more" href="#/leads?q=${encodeURIComponent(s)}">See all ${H.fmtN(r.count)} in Leads</a>` : '') : `<div class="gs-e">No lead matches "${H.esc(s)}".</div>`) +
        (oth.length ? '<div class="gs-h">Partners and demos</div>' + oth.map(x => `<a href="${x.h}"><b>${H.esc(x.n || '')}</b><span class="sub">${x.k}${x.s ? ' · ' + H.esc(x.s) : ''}</span></a>`).join('') : '');
      box.hidden = false;
    }, 220);
    inp.addEventListener('input', run);
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const n = items().length; if (!n) return; e.preventDefault(); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; mark(); }
      else if (e.key === 'Enter') { e.preventDefault(); const a = items()[cur]; if (a) location.hash = a.getAttribute('href'); else if (inp.value.trim()) location.hash = '#/leads?q=' + encodeURIComponent(inp.value.trim()); box.hidden = true; inp.blur(); }
      else if (e.key === 'Escape') { box.hidden = true; inp.blur(); }
    });
    box.addEventListener('click', e => { if (e.target.closest('a')) { box.hidden = true; inp.value = ''; } });
    document.addEventListener('click', e => { if (!e.target.closest('.gs')) box.hidden = true; });
    document.addEventListener('keydown', e => { if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); inp.focus(); } });
  }

  // ------------------------------------------------------------------ shared by Leads, Lead and Pipeline
  /* lastTouch(ids): the newest email / reply / activity of each lead -> {id: {date, what}} */
  const TOUCH = [['kind', 'in', ['E1', 'E2', 'E3', 'personal', 'reply']], ['status', 'in', ['sent', 'bounced', 'received']]];
  async function lastTouch(ids, withActs) {
    const out = {}, put = (id, date, what) => { if (date && date <= H.todayIST() && (!out[id] || date > out[id].date)) out[id] = { date, what }; };
    const chunks = []; for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    await Promise.all(chunks.map(async c => {
      const [e, a] = await Promise.all([fetchAll('email_events', TOUCH.concat([['lead_id', 'in', c]]), { cols: 'event_id,lead_id,kind,event_date', maxPages: 3 }).catch(() => ({ rows: [] })),
        withActs ? fetchAll('activities', [['lead_id', 'in', c]], { cols: 'activity_id,lead_id,channel,activity_date', maxPages: 3 }).catch(() => ({ rows: [] })) : { rows: [] }]);
      e.rows.forEach(r => put(r.lead_id, String(r.event_date || '').slice(0, 10), KIND[r.kind])); a.rows.forEach(r => put(r.lead_id, String(r.activity_date || '').slice(0, 10), r.channel === 'Phone' ? 'Call' : r.channel));
    }));
    return out;
  }
  /* moveStage: saves the stage; an admin's move is also written to the activity log (a team member may only log calls, so theirs is not) */
  async function moveStage(id, from, to) {
    const saved = await H.API.updateLead(id, { stage: to });
    let logged = null;
    if (H.ME.admin && from !== to) logged = await H.API.saveActivity({ lead_id: id, channel: 'Other', activity_date: H.todayIST(), summary: `Stage moved: ${from} to ${to}`, assigned_to: H.ME.display_name || null }).catch(e => { console.warn(e); return null; });
    return { saved, logged };
  }
  Object.assign(X, { lastTouch, moveStage });

  // shown for a moment while the Launch + Partners console loads, or when it is not installed
  let extDone = false, extKeys = [], extRun = null;
  const noConsole = X.pages.lp = async () => { H.view().innerHTML = extDone ? '<div class="card empty">Launch + Partners is not available for this login.</div>' : '<div class="loading">Loading...</div>'; };

  // ------------------------------------------------------------------ is the deal-value column there yet?
  /* The column is added to the database separately. Until then every screen works without it and nothing about value is shown. */
  let dealAsk = null;
  X.dealReady = () => dealAsk || (dealAsk = (async () => {
    if (H.API.mode !== 'live') return (X.hasDeal = 'deal_value' in (H.API.raw.leads[0] || {}));
    const r = await H.SB.from('leads').select('deal_value').limit(1); if (r.error && r.error.code !== '42703') dealAsk = null;      // any other fault: ask again on the next screen
    return (X.hasDeal = !r.error); })().catch(() => { dealAsk = null; return false; }));

  // ------------------------------------------------------------------ start
  X.init = ctx => {
    H = X.H = ctx; X.clearCache(); LEADMAP = null; X.hasDeal = false; dealAsk = null;
    shell(); if (X.resetSearch) X.resetSearch();
    H.API.dims().then(D => { X.MAILBOXES = D.filter(d => d.dim === 'mailbox' && d.value !== '(blank)').map(d => d.value).sort(); }).catch(() => {});
    // any saved change makes the remembered numbers out of date, whichever screen saved it
    for (const k of ['updateLead', 'saveActivity', 'deleteActivity', 'saveRevenue', 'deleteRevenue', 'savePartner']) { const f = H.API[k]; H.API[k] = async (...a) => { if (k === 'updateLead' && !H.ME.admin && Object.keys(a[1] || {}).some(c => !['stage', 'stage_manual', 'notes', 'next_followup'].includes(c))) throw new Error('This login may change only the stage, the notes and the follow-up date.');      // the database refuses it as well
      const r = await f(...a); X.clearCache(); if (X.resetSearch) X.resetSearch(); if (X.dropAnalytics) X.dropAnalytics(); return r; }; }
    // Launch + Partners console (lp-admin.js) and any later extension: same contract as before, screens are added to X.pages
    extDone = !window.CRM_EXT_INIT; const mine = extRun = {};
    extKeys.forEach(k => delete X.pages[k]); extKeys = []; X.pages.lp = noConsole; { const n = document.getElementById('navLp'); if (n) n.hidden = true; }      // the next person on this page starts without the last person's console
    if (window.CRM_EXT_INIT) Promise.resolve(window.CRM_EXT_INIT({ sb: H.SB, mock: H.API.mode !== 'live', me: H.ME, route: H.route, $: H.$, $$: H.$$, esc: H.esc, toast: H.toast, fail: H.fail, modal: H.modal, askConfirm: H.askConfirm, view: H.view, stale: H.stale, fmtD: H.fmtD, fmtDT: H.fmtDT, fmtN: H.fmtN, opt: H.opt }))
      .then(x => { if (mine !== extRun) return; extDone = true; if (x && x.screens) { Object.assign(X.pages, x.screens); extKeys = Object.keys(x.screens); } if (/^#\/lp/.test(location.hash)) H.route(); }).catch(e => console.warn(e));
  };
})();
