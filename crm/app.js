/* Anvaaya CRM - single-page front end.
   Live mode: supabase-js v2 (pinned, SRI-checked) + Row Level Security; MOCK mode: anonymised local sample.
   Every value from the data is HTML-escaped before it is put on the page. */
(() => {
  'use strict';
  const CFG = window.CRM_CONFIG || {};
  if (window.top !== window.self) { document.documentElement.innerHTML = ''; return; }   // never run inside a frame (clickjacking)
  const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
  const SUPABASE_SRI = 'sha384-0w2KAL2YHP6wKOkUDzkCDGgVvfmHnj02DHeQ6XcHOgTfFsGyonKOpShMH1x6nk9o';

  // ------------------------------------------------------------------ lists (same as the approved CRM design)
  const STAGES = ['New', 'Researched', 'Contacted', 'Responded', 'Qualified', 'Meeting scheduled', 'Demonstration',
    'Pilot', 'Proposal', 'Won', 'Lost', 'Nurture'];
  const FUNNEL = STAGES.slice(0, STAGES.indexOf('Won') + 1);
  const STATUSES = ['Not contacted', 'Email scheduled', 'Email sent', 'Follow-up sent', 'Replied', 'Bounced',
    'Unsubscribed', 'Do not contact'];
  const INDUSTRIES = ['Manufacturing', 'CA firm', 'Accounting/bookkeeping', 'Trading/Distribution', 'Logistics', 'Retail',
    'E-commerce', 'Healthcare', 'Education', 'Real estate', 'Professional services', 'IT services', 'Startup',
    'Consulting', 'Hospitality', 'Other SME'];
  const SOURCES = ['Google Maps', 'LinkedIn', 'Industry directory', 'Trade-fair exhibitor list', 'Udyam/public data',
    'Referral', 'Website enquiry', 'Email reply', 'Lead search', 'Instagram', 'Anvaaya Launch', 'Partner referral', 'Other'];
  const CHANNELS = ['Email', 'LinkedIn', 'Phone', 'WhatsApp', 'Visit', 'Meeting', 'Other'];
  const PARTNER_TYPES = ['CA', 'Tally consultant', 'ERP firm', 'IT services', 'Business consultant', 'Digital agency',
    'Independent consultant'];
  const PARTNER_STATUS = ['Prospect', 'Active', 'Paused', 'Ended'];
  const PAY_STATUS = ['Not invoiced', 'Unpaid', 'Part-paid', 'Paid'];
  const PRIORITIES = ['High', 'Medium', 'Low', 'Unscored'];
  const SCORES = [['score_repetitive', 'Repetitive manual work'], ['score_employees', 'Multiple employees'],
    ['score_systems', 'Runs on Excel / ERP / Tally'], ['score_decision', 'Decision-maker identified'],
    ['score_benefit', 'Clear time / money benefit']];
  const LIST_COLS = 'lead_id,company,contact_person,email,industry,region,city,stage,stage_manual,status,priority,' +
    'qualification_score,mailbox,next_followup,first100,p1_id,p1_score,p1_priority,emails_sent,replies,bounces,' +
    'assigned_to,updated_at';
  const PAGE = 50;

  // ------------------------------------------------------------------ helpers
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = v => v == null ? '' : String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => (v == null || v === '' ? 0 : Number(v));
  const fmtN = v => num(v).toLocaleString('en-IN');
  const inr = v => '₹' + Math.round(num(v)).toLocaleString('en-IN');
  const pct = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : '-');
  const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtD = v => { if (!v) return ''; const s = String(v).slice(0, 10); const [y, m, d] = s.split('-'); return `${d}-${MON[+m - 1]}-${y}`; };
  const fmtDT = v => {
    if (!v) return '';
    const d = new Date(v); if (isNaN(d)) return esc(v);
    const i = new Date(d.getTime() + 5.5 * 3600e3).toISOString();
    return `${fmtD(i.slice(0, 10))} ${i.slice(11, 16)}`;
  };
  const scoreOf = l => SCORES.reduce((a, [k]) => a + num(l[k]), 0);
  const priorityOf = l => SCORES.every(([k]) => l[k] == null || l[k] === '') ? null : (scoreOf(l) >= 8 ? 'High' : scoreOf(l) >= 5 ? 'Medium' : 'Low');
  const opt = (vals, sel, blank) => (blank != null ? `<option value="">${esc(blank)}</option>` : '') +
    vals.map(v => { const [val, lab] = Array.isArray(v) ? v : [v, v]; return `<option value="${esc(val)}"${String(val) === String(sel ?? '') ? ' selected' : ''}>${esc(lab)}</option>`; }).join('');
  const stageBadge = s => `<span class="badge ${s === 'Won' ? 'won' : s === 'Lost' ? 'lost' : 'st'}">${esc(s)}</span>`;
  const prBadge = p => p ? `<span class="badge ${esc(p)}">${esc(p)}</span>` : '<span class="muted small">unscored</span>';
  const fuCell = d => { if (!d) return ''; const t = todayIST(); return `<span class="${d < t ? 'overdue' : d === t ? 'today' : ''}">${fmtD(d)}</span>`; };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  // Storage and history can throw in a sandboxed iframe (no same-origin) or in private modes: never let that break the app.
  const MEM = {};
  const store = kind => ({
    getItem(k) { try { return window[kind].getItem(k); } catch (e) { return Object.prototype.hasOwnProperty.call(MEM, kind + k) ? MEM[kind + k] : null; } },
    setItem(k, v) { MEM[kind + k] = String(v); try { window[kind].setItem(k, String(v)); } catch (e) { /* memory only */ } },
    removeItem(k) { delete MEM[kind + k]; try { window[kind].removeItem(k); } catch (e) { /* memory only */ } },
  });
  const LS = store('localStorage'), SS = store('sessionStorage');
  const setUrl = h => { try { history.replaceState(null, '', h); } catch (e) { /* sandboxed: keep the state in memory */ } };
  // In-page confirmation (window.confirm is blocked or auto-false in sandboxed frames). Resolves true / false.
  function askConfirm(message, okLabel = 'Delete') {
    return new Promise(resolve => {
      const back = document.activeElement, m = document.createElement('div');
      m.className = 'modal confirm';
      m.innerHTML = `<div class="card" role="alertdialog" aria-modal="true" aria-labelledby="cfT" aria-describedby="cfD"><h2 id="cfT">${esc(message)}</h2>
        <p class="small muted" id="cfD">This cannot be undone.</p><div class="rowbtns"><button class="btn" type="button" data-no>Cancel</button>
        <button class="btn danger-fill" type="button" data-yes>${esc(okLabel)}</button></div></div>`;
      document.body.appendChild(m);
      const yes = m.querySelector('[data-yes]'), no = m.querySelector('[data-no]');
      const done = v => { m.remove(); if (back && back.focus) { try { back.focus(); } catch (e) { /* gone */ } } resolve(v); };
      yes.onclick = () => done(true); no.onclick = () => done(false);
      m.addEventListener('click', e => { if (e.target === m) done(false); });
      m.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
        if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === yes ? no : yes).focus(); }
      });
      no.focus();
    });
  }
  let toastT;
  function toast(msg, bad) {
    const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastT); toastT = setTimeout(() => (t.className = 'toast'), bad ? 5000 : 2200);
  }
  const fail = e => { console.warn(e); toast(e && e.message ? e.message : String(e), true); };
  const parseHash = () => {
    const h = location.hash.replace(/^#\/?/, '');
    const [path, qs] = h.split('?');
    return { parts: path.split('/').map(s => { try { return decodeURIComponent(s); } catch (e) { return s; } }), q: Object.fromEntries(new URLSearchParams(qs || '')) };
  };
  const qsOf = o => { const p = new URLSearchParams(); Object.entries(o).forEach(([k, v]) => { if (v !== '' && v != null) p.set(k, v); }); const s = p.toString(); return s ? '?' + s : ''; };

  // ------------------------------------------------------------------ shared filter semantics (mock mirrors the SQL)
  function matches(l, o) {
    const f = o.filters || {};
    if (o.q) {
      const q = o.q.toLowerCase();
      if (![l.company, l.email, l.contact_person, l.lead_id].some(v => v && String(v).toLowerCase().includes(q))) return false;
    }
    for (const k of ['region', 'industry', 'stage', 'status', 'mailbox', 'assigned_to']) if (f[k] && l[k] !== f[k]) return false;
    if (f.priority) { if (f.priority === 'Unscored' ? l.priority != null : l.priority !== f.priority) return false; }
    if (f.first100 && !l.first100) return false;
    if (f.followup === 'due' && !(l.next_followup && l.next_followup <= todayIST() && !['Won', 'Lost'].includes(l.stage))) return false;
    return true;
  }

  // ------------------------------------------------------------------ API: Supabase (live)
  function SupaApi(sb) {
    const must = r => { if (r.error) throw new Error(r.error.message); return r.data; };
    const clean = s => s.replace(/[%,()*\\"']/g, ' ').trim();
    const api = {
      mode: 'live',
      async session() { return must(await sb.auth.getSession()).session; },
      async signIn(email, password) { must(await sb.auth.signInWithPassword({ email, password })); },
      async signOut() { await sb.auth.signOut(); },
      // 24-Dec: only the two staff logins may edit (database function is_crm_admin()); everyone else is read-only
      async isAdmin() { const r = await sb.rpc('is_crm_admin'); return !r.error && r.data === true; },
      // 26-Dec: team member = may move a lead's stage, add to its notes and record calls (database function is_crm_member())
      async isMember() { const r = await sb.rpc('is_crm_member'); return !r.error && r.data === true; },
      async me() {
        const s = await api.session(); if (!s) return null;
        const rows = must(await sb.from('profiles').select('display_name,email,role').eq('id', s.user.id));
        return rows[0] ? rows[0] : { blocked: true, email: s.user.email };
      },
      async kpi() { return must(await sb.from('v_kpi').select('*').single()); },
      async stageCounts(o) {
        if (!o) return must(await sb.from('v_stage_counts').select('stage,n').order('ord'));
        return Promise.all(STAGES.map(async s => ({ stage: s, n: (await api.listLeads({ ...o, filters: { ...(o.filters || {}), stage: s }, size: 0 })).count })));
      },
      async dims() { return must(await sb.from('v_leads_by_dim').select('*')); },
      async emailsDaily(from) { return must(await sb.from('v_emails_daily').select('*').gte('day', from).order('day')); },
      async responsesDaily(from) { return must(await sb.from('v_responses_daily').select('*').gte('day', from).order('day')); },
      async lastSync() { return must(await sb.from('sync_runs').select('*').order('run_id', { ascending: false }).limit(1))[0] || null; },
      async demoActivity() { return must(await sb.rpc('crm_demo_activity')) || []; },
      async listLeads(o) {
        const f = o.filters || {};
        let q = sb.from('leads').select(o.cols || LIST_COLS, { count: 'exact', head: o.size === 0 });
        if (o.q && clean(o.q)) { const s = clean(o.q); q = q.or(`company.ilike.%${s}%,email.ilike.%${s}%,contact_person.ilike.%${s}%,lead_id.ilike.%${s}%`); }
        for (const k of ['region', 'industry', 'stage', 'status', 'mailbox', 'assigned_to']) if (f[k]) q = q.eq(k, f[k]);
        if (f.priority) q = f.priority === 'Unscored' ? q.is('priority', null) : q.eq('priority', f.priority);
        if (f.first100) q = q.eq('first100', true);
        if (f.followup === 'due') q = q.lte('next_followup', todayIST()).not('stage', 'in', '("Won","Lost")');
        if (o.size === 0) { const r = await q; if (r.error) throw new Error(r.error.message); return { rows: [], count: r.count || 0 }; }
        q = q.order(o.sort || 'lead_id', { ascending: o.dir !== 'desc', nullsFirst: false });
        if (o.sort !== 'lead_id') q = q.order('lead_id', { ascending: true });
        const from = (o.page || 0) * (o.size || PAGE);
        const r = await q.range(from, from + (o.size || PAGE) - 1);
        if (r.error) throw new Error(r.error.message);
        return { rows: r.data, count: r.count || 0 };
      },
      async followups(limit) {
        return must(await sb.from('leads').select(LIST_COLS).lte('next_followup', todayIST())
          .not('stage', 'in', '("Won","Lost")').order('next_followup').limit(limit));
      },
      async getLead(id) { return must(await sb.from('leads').select('*').eq('lead_id', id).maybeSingle()); },
      async updateLead(id, patch) { return must(await sb.from('leads').update(patch).eq('lead_id', id).select('*').single()); },
      async leadEvents(id) {
        return must(await sb.from('email_events').select('*').eq('lead_id', id)
          .order('event_date', { ascending: false, nullsFirst: false }).order('event_id'));
      },
      async activities(id) {
        return must(await sb.from('activities').select('*').eq('lead_id', id)
          .order('activity_date', { ascending: false }).order('created_at', { ascending: false }));
      },
      async saveActivity(a) {
        const { activity_id, ...rest } = a;
        if (activity_id) return must(await sb.from('activities').update(rest).eq('activity_id', activity_id).select().single());
        return must(await sb.from('activities').insert(rest).select().single());
      },
      async deleteActivity(id) { must(await sb.from('activities').delete().eq('activity_id', id)); },
      async profiles() { return must(await sb.from('profiles').select('display_name,email,role').eq('active', true).order('display_name')); },
      async partners() {
        const [p, s] = await Promise.all([sb.from('partners').select('*').order('partner_id'), sb.from('v_partner_stats').select('*')]);
        const st = Object.fromEntries(must(s).map(x => [x.partner_id, x]));
        return must(p).map(x => ({ ...x, ...(st[x.partner_id] || {}) }));
      },
      async savePartner(p, isNew) {
        const row = { ...p }; delete row.referred; delete row.won; delete row.revenue;
        if (isNew) return must(await sb.from('partners').insert(row).select().single());
        const { partner_id, ...rest } = row;
        return must(await sb.from('partners').update(rest).eq('partner_id', partner_id).select().single());
      },
      async revenue() { return must(await sb.from('revenue').select('*, leads(company)').order('invoice_date', { ascending: false, nullsFirst: false })); },
      async revenueSummary() { return must(await sb.from('v_revenue_summary').select('*').single()); },
      // 20-Dec: invoices / quotations issued in the billing portal (anvaaya.co.in/billing/) for this lead
      async billingDocs(id) { return must(await sb.from('billing_documents').select('id,doc_type,doc_no,status,doc_date,amount').eq('crm_lead_id', id).order('doc_date', { ascending: false })); },
      async saveRevenue(r) {
        const { revenue_id, leads, total_billed, outstanding, profit, ...rest } = r;
        if (revenue_id) return must(await sb.from('revenue').update(rest).eq('revenue_id', revenue_id).select().single());
        return must(await sb.from('revenue').insert(rest).select().single());
      },
      async deleteRevenue(id) { must(await sb.from('revenue').delete().eq('revenue_id', id)); },
      async searchLeads(q) {
        const s = clean(q); if (!s) return [];
        return must(await sb.from('leads').select('lead_id,company').or(`company.ilike.%${s}%,lead_id.ilike.%${s}%`).order('company').limit(12));
      },
    };
    return api;
  }

  // ------------------------------------------------------------------ API: Mock (in-memory, same shapes as the views)
  function MockApi(data) {
    const D = data.no_copy ? data : JSON.parse(JSON.stringify(data));
    const me = { display_name: 'Preview user', email: 'preview@example.com', role: 'admin' };
    let signedIn = SS.getItem('anv-crm-mock') === '1';
    const fix = l => { l.qualification_score = scoreOf(l); l.priority = priorityOf(l); return l; };
    D.leads.forEach(fix);
    const lead = id => D.leads.find(l => l.lead_id === id);
    const delay = v => new Promise(r => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 60));
    const revCalc = r => { r.total_billed = num(r.implementation_charges) + num(r.mrr) * num(r.months_billed);
      r.outstanding = r.payment_status === 'Not invoiced' ? 0 : r.total_billed - num(r.amount_received);
      r.profit = r.total_billed - num(r.third_party_costs) - num(r.delivery_costs); return r; };
    D.revenue.forEach(revCalc);
    let seq = 1;
    const stamp = o => Object.assign(o, { updated_at: new Date().toISOString(), updated_by: me.email });
    const api = {
      mode: 'mock',
      async session() { return signedIn ? { user: { email: me.email } } : null; },
      async signIn(email, pw) { if (!email || !pw) throw new Error('Enter email and password'); signedIn = true; SS.setItem('anv-crm-mock', '1'); SS.setItem('anv-crm-mock-as', /^member@/i.test(email) ? 'member' : /^readonly@/i.test(email) ? 'readonly' : 'admin'); },
      async signOut() { signedIn = false; SS.removeItem('anv-crm-mock'); },
      async me() { const as = SS.getItem('anv-crm-mock-as'); return !signedIn ? null : as === 'member' ? { display_name: 'Team member', email: 'member@example.com', role: 'rep' }
        : as === 'readonly' ? { display_name: 'Read-only login', email: 'readonly@example.com', role: 'rep' } : me; },
      async kpi() {
        const L = D.leads, t = todayIST(), open = l => !['Won', 'Lost'].includes(l.stage);
        const c = f => L.filter(f).length, s = k => L.reduce((a, l) => a + num(l[k]), 0);
        return delay({ total_leads: L.length, contacted: c(l => l.emails_sent > 0), responded: c(l => l.replies > 0 || l.stage === 'Responded'),
          qualified_score5: c(l => l.qualification_score >= 5), high_priority: c(l => l.priority === 'High'), won: c(l => l.stage === 'Won'),
          lost: c(l => l.stage === 'Lost'), open_pipeline: c(l => !['Won', 'Lost', 'Nurture', 'New', 'Researched'].includes(l.stage)),
          first100: c(l => l.first100), followups_today: c(l => l.next_followup === t && open(l)),
          followups_overdue: c(l => l.next_followup && l.next_followup < t && open(l)), emails_sent: s('emails_sent'),
          replies: s('replies'), auto_replies: s('auto_replies'), bounces: s('bounces') });
      },
      async stageCounts(o) { return delay(STAGES.map(s => ({ stage: s, n: D.leads.filter(l => l.stage === s && (!o || matches(l, o))).length }))); },
      async dims() {
        const out = [];
        for (const [dim, k] of [['industry', 'industry'], ['source', 'lead_source'], ['region', 'region'], ['mailbox', 'mailbox']]) {
          const m = {};
          D.leads.forEach(l => { const v = l[k] || '(blank)'; m[v] = m[v] || { dim, value: v, n: 0, won: 0 }; m[v].n++; if (l.stage === 'Won') m[v].won++; });
          out.push(...Object.values(m));
        }
        return delay(out);
      },
      async emailsDaily(from) {
        const m = {};
        D.email_events.filter(e => ['E1', 'E2', 'E3'].includes(e.kind) && e.status === 'sent' && e.sent_at).forEach(e => {
          const day = new Date(new Date(e.sent_at).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
          if (day < from) return; const k = day + '|' + (e.mailbox || '(unknown)'); m[k] = (m[k] || 0) + 1;
        });
        return delay(Object.entries(m).map(([k, n]) => { const [day, mailbox] = k.split('|'); return { day, mailbox, sent: n }; }));
      },
      async responsesDaily(from) {
        const m = {};
        D.email_events.filter(e => ['reply', 'auto_reply', 'bounce'].includes(e.kind) && e.event_date >= from)
          .forEach(e => { const k = e.event_date + '|' + e.kind; m[k] = (m[k] || 0) + 1; });
        return delay(Object.entries(m).map(([k, n]) => { const [day, kind] = k.split('|'); return { day, kind, n }; }));
      },
      async lastSync() { return delay(D.sync_runs[0] || null); },
      async listLeads(o) {
        let rows = D.leads.filter(l => matches(l, o));
        const k = o.sort || 'lead_id', dir = o.dir === 'desc' ? -1 : 1;
        rows.sort((a, b) => { const x = a[k], y = b[k]; if (x == null && y == null) return a.lead_id < b.lead_id ? -1 : 1;
          if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : (a.lead_id < b.lead_id ? -1 : 1)) * dir; });
        const size = o.size === 0 ? 0 : (o.size || PAGE), from = (o.page || 0) * size;
        return delay({ rows: rows.slice(from, from + size), count: rows.length });
      },
      async followups(limit) { return (await api.listLeads({ filters: { followup: 'due' }, sort: 'next_followup', size: limit })).rows; },
      async getLead(id) { return delay(lead(id) || null); },
      async updateLead(id, patch) {
        const l = lead(id); if (!l) throw new Error('Lead not found');
        if ('stage' in patch && patch.stage !== l.stage && !(l.stage_manual && patch.stage_manual === false)) patch.stage_manual = true;
        Object.assign(l, patch);
        if (!l.stage_manual && l.system_stage) l.stage = l.system_stage;
        fix(stamp(l)); return delay(l);
      },
      async leadEvents(id) { return delay(D.email_events.filter(e => e.lead_id === id).sort((a, b) => String(b.event_date || '').localeCompare(String(a.event_date || '')))); },
      async demoActivity() { return delay(D.demos || []); },
      async activities(id) { return delay(D.activities.filter(a => a.lead_id === id).sort((a, b) => String(b.activity_date).localeCompare(String(a.activity_date)))); },
      async saveActivity(a) {
        if (!a.summary) throw new Error('Summary is required');
        if (a.activity_id) { const x = D.activities.find(z => z.activity_id === a.activity_id); Object.assign(x, stamp(a)); return delay(x); }
        const x = stamp({ ...a, activity_id: 'A-NEW' + seq++, origin: 'web', created_by: me.email, created_at: new Date().toISOString() });
        D.activities.push(x); return delay(x);
      },
      async deleteActivity(id) { D.activities = D.activities.filter(a => a.activity_id !== id); return delay(null); },
      async profiles() { return delay(D.profiles); },
      async isAdmin() { return delay(!['member', 'readonly'].includes(SS.getItem('anv-crm-mock-as'))); },
      async isMember() { return delay(SS.getItem('anv-crm-mock-as') === 'member'); },
      raw: D,
      async partners() {
        return delay(D.partners.map(p => {
          const refs = D.leads.filter(l => l.referred_by === p.partner_name);
          const ids = new Set(refs.map(l => l.lead_id));
          return { ...p, referred: refs.length, won: refs.filter(l => l.stage === 'Won').length,
            revenue: D.revenue.filter(r => ids.has(r.lead_id)).reduce((a, r) => a + r.total_billed, 0) };
        }));
      },
      async savePartner(p, isNew) {
        if (!p.partner_id || !p.partner_name) throw new Error('Partner ID and name are required');
        if (isNew) { if (D.partners.some(x => x.partner_id === p.partner_id || x.partner_name === p.partner_name)) throw new Error('Partner ID or name already exists'); D.partners.push(stamp({ ...p })); }
        else { const x = D.partners.find(z => z.partner_id === p.partner_id); const old = x.partner_name; Object.assign(x, stamp(p));
          if (old !== p.partner_name) D.leads.forEach(l => { if (l.referred_by === old) l.referred_by = p.partner_name; }); }
        return delay(p);
      },
      async revenue() { return delay(D.revenue.map(r => ({ ...r, leads: { company: (lead(r.lead_id) || {}).company } }))); },
      async revenueSummary() {
        const R = D.revenue, t = todayIST(), s = k => R.reduce((a, r) => a + num(r[k]), 0);
        const billed = s('total_billed'), profit = s('profit');
        return delay({ mrr: R.filter(r => !r.renewal_date || r.renewal_date >= t).reduce((a, r) => a + num(r.mrr), 0), billed,
          received: s('amount_received'), outstanding: s('outstanding'), profit, margin: billed ? profit / billed : 0,
          customers: new Set(R.map(r => r.lead_id)).size });
      },
      async saveRevenue(r) {
        if (!r.lead_id || !lead(r.lead_id)) throw new Error('Pick a lead (Lead ID) that exists');
        if (!r.project) throw new Error('Project is required');
        const { leads: _l, ...row } = r;
        if (row.revenue_id) { const x = D.revenue.find(z => z.revenue_id === row.revenue_id); Object.assign(x, stamp(row)); revCalc(x); return delay(x); }
        const x = revCalc(stamp({ ...row, revenue_id: 'R-NEW' + seq++ })); D.revenue.push(x); return delay(x);
      },
      async deleteRevenue(id) { D.revenue = D.revenue.filter(r => r.revenue_id !== id); return delay(null); },
      async searchLeads(q) { q = q.toLowerCase(); return delay(D.leads.filter(l => l.company.toLowerCase().includes(q) || l.lead_id.toLowerCase().includes(q)).slice(0, 12).map(l => ({ lead_id: l.lead_id, company: l.company }))); },
    };
    return api;
  }

  // ------------------------------------------------------------------ app state
  let API = null, ME = null, REPS = [], DIMS = null, PARTNER_NAMES = null, routeToken = 0;
  const view = () => $('#view');

  // Mock data: mock/mock-data.js (a <script>, so it also loads in a sandboxed preview frame); mock-data.json as fallback.
  async function loadMock() {
    if (!window.CRM_MOCK_DATA) {
      await new Promise(ok => {
        const s = document.createElement('script');
        s.src = CFG.MOCK_DATA_JS || 'mock/mock-data.js'; s.onload = ok; s.onerror = ok;
        document.head.appendChild(s);
      });
    }
    if (window.CRM_MOCK_DATA) return window.CRM_MOCK_DATA;
    const r = await fetch(CFG.MOCK_DATA_URL || 'mock/mock-data.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('Mock data not found');
    return r.json();
  }

  async function boot() {
    try {
      if (CFG.MOCK) {
        $('#mockbar').hidden = false; $('#loginHint').hidden = false;
        API = MockApi(await loadMock());
      } else {
        if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(CFG.SUPABASE_URL || '') || !CFG.SUPABASE_ANON_KEY || /YOUR-/.test(CFG.SUPABASE_ANON_KEY))
          throw new Error('config.js is not filled in (Supabase URL / anon key).');
        await new Promise((ok, no) => {
          const s = document.createElement('script');
          s.src = SUPABASE_JS; s.integrity = SUPABASE_SRI; s.crossOrigin = 'anonymous'; s.referrerPolicy = 'no-referrer';
          s.onload = ok; s.onerror = () => no(new Error('Could not load supabase-js from the CDN'));
          document.head.appendChild(s);
        });
        // 10-Dec: invite / password-reset links arrive as #access_token=...&type=invite|recovery.
        // Read the type BEFORE supabase-js consumes the hash, then ask the person to choose their own password.
        const hp = new URLSearchParams((location.hash || '').replace(/^#/, ''));
        const linkType = hp.get('type');
        // 10-Dec: scanner-proof links. Mail scanners opened the old one-time links and used them up. New links carry
        // #setpw=<token_hash>; the token is only verified when the PERSON submits the form (never on page load).
        const setToken = hp.get('setpw');
        const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY,
          { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'anv-crm-auth', storage: LS, detectSessionInUrl: true } });
        API = SupaApi(sb); SB = sb;
        sb.auth.onAuthStateChange(ev => {
          if (ev === 'SIGNED_OUT') showLogin();
          if (ev === 'PASSWORD_RECOVERY') showSetPassword(sb);
        });
        if (setToken) return showSetPassword(sb, setToken);
        if (linkType === 'invite' || linkType === 'recovery') {
          await sb.auth.getSession();
          return showSetPassword(sb);
        }
      }
      await afterAuth();
    } catch (e) { showLogin(e.message); }
  }

  // 23-Dec (owner: "remove the authenticator from CRM completely"): sign-in is email + password only.
  // The database lets in any signed-in user with an active row in profiles (is_crm_user()); demo-client logins have none.
  let SB = null;

  const CTX = () => ({ get API() { return API; }, get REPS() { return REPS; }, ME, SB, CFG, STAGES, FUNNEL, STATUSES, CHANNELS, INDUSTRIES, SOURCES, SCORES, scoreOf, priorityOf, demoDetail, demoUntil, fmtMins, PAGE, LIST_COLS, $, $$, esc, num, fmtN, inr, pct,
    todayIST, addDays, fmtD, fmtDT, opt, stageBadge, prBadge, fuCell, debounce, LS, SS, askConfirm, toast, fail, parseHash, qsOf, view, stale, modal,
    // a screen that is still loading may only rewrite its own address: if the person has already clicked another screen, that click wins
    setUrl: h => { const k = x => String(x).replace(/^#\/?/, '').split(/[/?]/)[0]; if (k(location.hash) === k(h)) setUrl(h); },
    route: () => route(), token: () => routeToken });

  async function afterAuth() {
    const s = await API.session();
    if (!s) return showLogin();
    ME = await API.me();
    if (!ME || ME.blocked) { await API.signOut(); return showLogin('This account is not enabled for the CRM. Ask the admin to add it.'); }
    REPS = (await API.profiles().catch(() => [])).map(p => p.display_name);
    // 24-Dec: read-only logins. The database refuses their edits; here the controls are hidden and saves answer plainly.
    ME.admin = await API.isAdmin().catch(() => false);
    ME.member = CFG.TEAM_MEMBER_CAN_EDIT !== false && !ME.admin && !!API.isMember && await API.isMember().catch(() => false);
    document.body.classList.toggle('readonly', !ME.admin && !ME.member); document.body.classList.toggle('member', ME.member);
    if (window.AnvSchools) window.AnvSchools.init({ me: ME, mode: API.mode, rpc: (n, a) => SB.rpc(n, a), view, stale, toast, token: () => routeToken });   // Schools Software tab
    ME.canWork = ME.admin || ME.member; document.body.classList.toggle('noadmin', !ME.admin);
    for (const k of ['updateLead', 'saveActivity', 'deleteActivity', 'savePartner', 'saveRevenue', 'deleteRevenue']) {
      const real = API['_' + k] || (API['_' + k] = API[k]);
      API[k] = (ME.admin || (ME.member && (k === 'updateLead' || k === 'saveActivity'))) ? real : async () => { throw new Error('This login is read-only. Ask the admin to make the change.'); };
    }
    if (window.CRMX && window.CRMX.init) window.CRMX.init(CTX());
    $('#login').hidden = true; $('#app').hidden = false;
    $('#whoName').textContent = ME.display_name || ME.email;
    if (!location.hash || location.hash === '#' || location.hash === '#/') location.hash = '#/dashboard'; else route();
  }

  function showSetPassword(sb, tokenHash) {
    $('#app').hidden = true; $('#login').hidden = true; $('#setpw').hidden = false;
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* keep going */ }
    const f = $('#setpwForm');
    f.onsubmit = async e => {
      e.preventDefault();
      const a = $('#setpw1').value, b = $('#setpw2').value, err = $('#setpwErr');
      err.textContent = '';
      if (a.length < 12 || !/[a-z]/.test(a) || !/[A-Z]/.test(a) || !/[0-9]/.test(a) || !/[^A-Za-z0-9]/.test(a)) { err.textContent = 'Use at least 12 characters with a small letter, a capital letter, a number and a symbol.'; return; }
      if (a !== b) { err.textContent = 'The two passwords do not match.'; return; }
      const btn = $('#setpwBtn'); btn.disabled = true;
      try {
        if (tokenHash) {   // verify the one-time token only now, on a real person's submit
          const v = await sb.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
          if (v.error) throw new Error('This link has already been used or has expired. Ask the admin for a new one.');
          tokenHash = null;
        }
        const { error } = await sb.auth.updateUser({ password: a });
        if (error) throw error;
        $('#setpw1').value = ''; $('#setpw2').value = '';
        $('#setpw').hidden = true;
        toast('Password saved');
        await afterAuth();
      } catch (ex) { err.textContent = (ex && ex.message) || 'Could not save the password. The link may have expired; ask the admin for a new one.'; }
      finally { btn.disabled = false; }
    };
  }

  function showLogin(msg) {
    if ($('#setpw')) $('#setpw').hidden = true;
    $('#app').hidden = true; $('#login').hidden = false;
    $('#loginErr').textContent = msg || '';
  }

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#loginBtn'); btn.disabled = true; $('#loginErr').textContent = '';
    try {
      if (!API) throw new Error('Not configured');
      await API.signIn($('#loginEmail').value.trim(), $('#loginPass').value);
      $('#loginPass').value = '';
      await afterAuth();
    } catch (err) { $('#loginErr').textContent = err.message || 'Sign-in failed'; }
    finally { btn.disabled = false; }
  });
  $('#signOut').addEventListener('click', async () => { await API.signOut(); ME = null; showLogin(); });

  async function dims() { if (!DIMS) DIMS = await API.dims(); return DIMS; }
  const dimValues = (D, dim) => D.filter(d => d.dim === dim && d.value !== '(blank)').sort((a, b) => b.n - a.n).map(d => d.value);

  // ------------------------------------------------------------------ router
  window.addEventListener('hashchange', route);
  async function route() {
    if (!ME) return;
    const { parts, q } = parseHash();
    const X = window.CRMX || {};
    if (parts[0] === 'first100') { location.hash = '#/leads'; return; }
    const known = ['partners', 'demos', 'revenue', 'schools'].concat(Object.keys(X.pages || {}));
    const r = known.includes(parts[0]) ? parts[0] : 'dashboard', tok = ++routeToken;
    if (r !== parts[0]) setUrl('#/dashboard');
    if (X.onRoute) X.onRoute(r, parts, q);
    $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === (r === 'lead' ? 'leads' : r)));
    view().onclick = null;
    view().innerHTML = '<div class="loading">Loading...</div>';
    const screens = { partners: Partners, demos: Demos, revenue: Revenue, schools: t => (window.AnvSchools ? window.AnvSchools.screen(t) : X.pages.dashboard(t)) };
    const no = X.gate && X.gate(r); if (no) { view().innerHTML = `<div class="card empty">${esc(no)}</div>`; return; }
    try { await ((X.pages && X.pages[r]) || screens[r])(tok, parts, q); }
    catch (e) { if (tok === routeToken) view().innerHTML = `<div class="card empty">Could not load: ${esc(e.message)}</div>`; console.warn(e); }
  }
  const stale = tok => tok !== routeToken;

  // ------------------------------------------------------------------ tooltip (data-tip on any element) + chart crosshair
  const tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.setAttribute('role', 'tooltip'); tipEl.hidden = true; document.body.appendChild(tipEl);
  let tipAnchor = null;
  const showTip = (el, ev) => {
    tipAnchor = el;
    tipEl.textContent = el.getAttribute('data-tip'); tipEl.hidden = false;
    const hit = el.classList.contains('hit'), r = el.getBoundingClientRect(), tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    const cx = hit && ev && ev.clientX != null ? ev.clientX : r.left + r.width / 2;
    const cy = hit && ev && ev.clientY != null ? ev.clientY - 14 : r.top - 6;
    tipEl.style.left = Math.max(6, Math.min(window.innerWidth - tw - 6, cx - tw / 2)) + 'px';
    tipEl.style.top = (cy - th < 4 ? r.bottom + 6 : cy - th) + 'px';
    if (hit) { const xh = el.ownerSVGElement.querySelector('.xhair'); xh.setAttribute('x1', el.dataset.x); xh.setAttribute('x2', el.dataset.x); xh.setAttribute('visibility', 'visible'); }
  };
  const hideTip = el => { tipEl.hidden = true; tipAnchor = null; if (el && el.classList && el.classList.contains('hit')) el.ownerSVGElement.querySelector('.xhair').setAttribute('visibility', 'hidden'); };
  const tipOf = e => (e.target && e.target.closest ? e.target.closest('[data-tip]') : null);
  document.addEventListener('mouseover', e => { const el = tipOf(e); if (el) showTip(el, e); });
  document.addEventListener('mousemove', e => { const el = tipOf(e); if (el && el.classList.contains('hit')) showTip(el, e); });
  document.addEventListener('mouseout', e => { const el = tipOf(e); if (el && !el.contains(e.relatedTarget)) hideTip(el); });
  document.addEventListener('focusin', e => { const el = tipOf(e); if (el) showTip(el); });
  document.addEventListener('focusout', e => { const el = tipOf(e); if (el) hideTip(el); });
  // on scroll keep a tooltip on its (focused / hovered) element; chart hover tips just close
  window.addEventListener('scroll', () => { if (tipEl.hidden || !tipAnchor) return;
    if (tipAnchor.classList.contains('hit') || !tipAnchor.isConnected) hideTip(tipAnchor); else showTip(tipAnchor); }, { passive: true });

  // light only (owner, 26-Dec-2026): no dark theme, no switch
  document.documentElement.removeAttribute('data-theme'); try { LS.removeItem('anv-crm-theme'); } catch (e) { /* ignore */ }

  const plural = (n, w, ws) => `${fmtN(n)} ${n === 1 ? w : (ws || w + 's')}`;

  function modal(title, inner, onSave, onDelete) {
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = `<form class="card" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${inner}
      <div class="rowbtns" style="margin-top:1rem">${onDelete ? '<button class="btn danger" type="button" data-del>Delete</button>' : ''}<span style="flex:1"></span>
      <button class="btn" type="button" data-cancel>Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`;
    document.body.appendChild(m);
    const close = () => m.remove();
    m.querySelector('[data-cancel]').onclick = close;
    m.addEventListener('click', e => { if (e.target === m) close(); });
    m.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    if (onDelete) m.querySelector('[data-del]').onclick = async () => { if (await askConfirm('Delete this ' + (title.replace(/^(Edit|Add) /, '') || 'item') + '?')) { try { await onDelete(); close(); } catch (err) { fail(err); } } };
    const f = m.querySelector('form');
    f.addEventListener('submit', async e => { e.preventDefault(); const sb = f.querySelector('button[type=submit]'); if (sb.disabled) return; sb.disabled = true; try { await onSave(f); close(); } catch (err) { fail(err); } finally { sb.disabled = false; } });
    const first = f.querySelector('input:not([readonly]),select,textarea'); if (first) first.focus();
    return f;
  }
  const vals = (f, keys, numeric = []) => Object.fromEntries(keys.map(k => { const v = f.elements[k].value.trim(); return [k, v === '' ? (numeric.includes(k) ? 0 : null) : numeric.includes(k) ? Number(v) : v]; }));

  // ------------------------------------------------------------------ Partnerships
  async function Partners(tok) {
    const P = await API.partners(); if (stale(tok)) return;
    PARTNER_NAMES = P.map(p => p.partner_name);
    view().innerHTML = `
      <div class="head"><div><h1>Partnerships</h1><p class="muted small">Referral partners. "Referred" counts leads whose Referred-by is the partner.</p></div>
        <button class="btn primary" id="addP" type="button">Add partner</button></div>
      <div class="kpis"><div class="kpi"><div class="v">${P.length}</div><div class="l">Partners</div></div>
        <div class="kpi"><div class="v">${P.filter(p => p.status === 'Active').length}</div><div class="l">Active</div></div>
        <div class="kpi"><div class="v">${fmtN(P.reduce((a, p) => a + num(p.referred), 0))}</div><div class="l">Leads referred</div></div>
        <div class="kpi"><div class="v">${inr(P.reduce((a, p) => a + num(p.revenue), 0))}</div><div class="l">Revenue from referrals</div></div></div>
      <div class="tablewrap"><table><thead><tr><th>ID</th><th>Partner</th><th class="hide-sm">Type</th><th class="hide-sm">Owner</th><th class="hide-sm">Terms</th><th class="num">Referred</th><th class="num">Won</th><th class="num">Revenue</th><th>Status</th></tr></thead>
      <tbody id="pbody">${P.map(p => `<tr class="click" data-id="${esc(p.partner_id)}"><td>${esc(p.partner_id)}</td><td>${esc(p.partner_name)}<span class="sub">${esc(p.organisation || '')}</span></td>
        <td class="hide-sm">${esc(p.partner_type || '')}</td><td class="hide-sm">${esc(p.relationship_owner || '')}</td><td class="hide-sm">${esc(p.referral_terms || '')}</td>
        <td class="num">${fmtN(p.referred)}</td><td class="num">${fmtN(p.won)}</td><td class="num">${inr(p.revenue)}</td><td><span class="badge">${esc(p.status)}</span></td></tr>`).join('') ||
        '<tr><td class="empty" colspan="9">No partners yet.</td></tr>'}</tbody></table></div>`;
    const edit = p => {
      const isNew = !p;
      p = p || { partner_id: 'P-' + String(P.length + 1).padStart(3, '0'), status: 'Prospect' };
      modal(isNew ? 'Add partner' : 'Edit partner', `<div class="fields">
        <label>Partner ID<input name="partner_id" required value="${esc(p.partner_id)}" ${isNew ? '' : 'readonly'}></label>
        <label>Partner name<input name="partner_name" required value="${esc(p.partner_name || '')}"></label>
        <label>Organisation<input name="organisation" value="${esc(p.organisation || '')}"></label>
        <label>Type<select name="partner_type">${opt(PARTNER_TYPES, p.partner_type, '-')}</select></label>
        <label>Contact<input name="contact" value="${esc(p.contact || '')}"></label>
        <label>Relationship owner<select name="relationship_owner">${opt([...new Set([...REPS, p.relationship_owner].filter(Boolean))], p.relationship_owner, '-')}</select></label>
        <label class="full">Referral terms<input name="referral_terms" value="${esc(p.referral_terms || '')}"></label>
        <label>Status<select name="status">${opt(PARTNER_STATUS, p.status)}</select></label>
        <label class="full">Notes<textarea name="notes">${esc(p.notes || '')}</textarea></label></div>`,
      async f => { await API.savePartner(vals(f, ['partner_id', 'partner_name', 'organisation', 'partner_type', 'contact', 'relationship_owner', 'referral_terms', 'status', 'notes']), isNew); toast('Partner saved'); PARTNER_NAMES = null; route(); });
    };
    $('#addP').onclick = () => edit();
    $('#pbody').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) edit(P.find(p => p.partner_id === tr.dataset.id)); };
  }

  // ------------------------------------------------------------------ Revenue
  // ------------------------------------------------------------------ Demos (client demo logins and what they did)
  const fmtMins = sec => { sec = num(sec); if (!sec) return '-'; const m = Math.round(sec / 60); return m < 1 ? '<1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  const daysLeft = r => Math.ceil((new Date(r.expires_at) - Date.now()) / 86400000);
  const demoState = r => daysLeft(r) <= 0 ? 'expired' : !r.first_open ? 'unopened' : daysLeft(r) <= 3 ? 'soon' : 'active';
  const demoUntil = r => { const d = daysLeft(r);
    return d <= 0 ? `<span class="badge lost">Ended ${fmtD(new Date(r.expires_at).toISOString())}</span>`
      : `${fmtD(new Date(new Date(r.expires_at).getTime() + 5.5 * 3600e3).toISOString())}<span class="sub">${d <= 3 ? '<b style="color:var(--bad)">' + plural(d, 'day') + ' left</b>' : plural(d, 'day') + ' left'}</span>`; };
  const KIND = { open: 'Opened the demo', click: 'Clicked', guide: 'How-to-use guide', download: 'Downloaded' };
  function demoDetail(r) {
    const m = document.createElement('div'); m.className = 'modal';
    const ses = (r.sessions || []).map(s => `<tr><td>${fmtDT(s.started)}</td><td>${fmtDT(s.last)}</td><td class="num">${fmtMins(s.active_seconds)}</td><td class="hide-sm">${esc(s.device || '')}</td></tr>`).join('');
    const evs = (r.recent || []).map(e => `<tr><td>${fmtDT(e.at)}</td><td>${esc(KIND[e.kind] || e.kind)}</td><td>${esc(e.label || '')}</td></tr>`).join('');
    m.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-label="Demo activity" style="width:min(820px,100%)">
      <div class="rowbtns" style="align-items:flex-start"><div style="flex:1"><h2 style="margin:0">${esc(r.demo)}</h2>
        <p class="small muted" style="margin:.2rem 0 0">${esc(r.display_name || '')} · ${esc(r.email)}${r.company ? ' · ' + esc(r.company) : ''}${r.lead_id ? ` · <a href="#/lead/${encodeURIComponent(r.lead_id)}">${esc(r.lead_id)}</a>` : ''}</p></div>
        <button class="btn" type="button" data-close>Close</button></div>
      <div class="kpis" style="margin-top:.8rem">
        <div class="kpi"><div class="v">${fmtDT(r.created_at) || '-'}</div><div class="l">Login created</div></div>
        <div class="kpi"><div class="v">${r.sent_at ? fmtDT(r.sent_at) : '-'}</div><div class="l">Email sent</div></div>
        <div class="kpi ${daysLeft(r) <= 3 ? 'alert' : ''}"><div class="v">${daysLeft(r) <= 0 ? 'Ended' : plural(daysLeft(r), 'day')}</div><div class="l">Access left</div></div>
        <div class="kpi"><div class="v">${fmtN(r.visits)}</div><div class="l">Visits</div></div>
        <div class="kpi"><div class="v">${fmtMins(r.active_seconds)}</div><div class="l">Time in demo</div></div>
        <div class="kpi"><div class="v">${fmtN(r.clicks)}</div><div class="l">Clicks</div></div></div>
      <h3 class="sub3">Visits</h3>${ses ? `<div class="tablewrap"><table><thead><tr><th>Started</th><th>Last activity</th><th class="num">Active time</th><th class="hide-sm">Device</th></tr></thead><tbody>${ses}</tbody></table></div>` : '<div class="empty">Not opened yet.</div>'}
      <h3 class="sub3">What they clicked <span class="small muted">newest first${(r.recent || []).length >= 300 ? ', last 300' : ''}</span></h3>
      ${evs ? `<div class="tablewrap" style="max-height:340px;overflow:auto"><table><thead><tr><th>When</th><th>Action</th><th>Button / tab</th></tr></thead><tbody>${evs}</tbody></table></div>` : '<div class="empty">No clicks yet.</div>'}
      <p class="small muted note">Time counts only while the demo tab is on screen and in use. Typed text and files are never recorded.</p></div>`;
    document.body.appendChild(m);
    const close = () => m.remove();
    m.querySelector('[data-close]').onclick = close; m.addEventListener('click', e => { if (e.target === m || e.target.closest('a')) close(); });
    m.addEventListener('keydown', e => { if (e.key === 'Escape') close(); }); m.querySelector('[data-close]').focus();
  }
  async function Demos(tok, parts, q) {
    const all = await API.demoActivity(); if (stale(tok)) return;
    const st = { show: q.show || 'all', internal: q.internal === '1' };
    const draw = () => {
      const R = all.filter(r => st.internal || !r.internal);
      const rows = R.filter(r => st.show === 'all' || demoState(r) === st.show || (st.show === 'live' && daysLeft(r) > 0));
      const people = new Set(R.map(r => r.email)).size, opened = R.filter(r => r.first_open).length, live = R.filter(r => daysLeft(r) > 0);
      view().innerHTML = `
      <div class="head"><div><h1>Demos</h1><p class="muted small">Client demo logins on anvaaya.co.in/demo/: who has access, when it ends, and what they did. Live from the demo site.</p></div></div>
      <div class="kpis">
        <div class="kpi"><div class="v">${fmtN(people)}</div><div class="l">People with a login</div></div>
        <div class="kpi"><div class="v">${fmtN(R.length)}</div><div class="l">Demos shared</div></div>
        <div class="kpi"><div class="v">${fmtN(opened)}</div><div class="l">Opened</div></div>
        <div class="kpi ${R.length - opened ? 'alert' : ''}"><div class="v">${fmtN(R.length - opened)}</div><div class="l">Not opened yet</div></div>
        <div class="kpi ${live.filter(r => daysLeft(r) <= 3).length ? 'alert' : ''}"><div class="v">${fmtN(live.filter(r => daysLeft(r) <= 3).length)}</div><div class="l">Ending in 3 days</div></div>
        <div class="kpi"><div class="v">${fmtMins(R.reduce((a, r) => a + num(r.active_seconds), 0))}</div><div class="l">Total time in demos</div></div></div>
      <div class="filters"><label class="small">Show <select id="dShow">${opt([['all', 'All'], ['live', 'Access still open'], ['unopened', 'Not opened yet'], ['active', 'Opened'], ['soon', 'Ending in 3 days'], ['expired', 'Ended']], st.show)}</select></label>
        <label class="small" style="display:flex;gap:.4rem;align-items:center"><input type="checkbox" id="dInt" ${st.internal ? 'checked' : ''} style="width:auto"> Include Team Anvaaya logins</label></div>
      <div class="tablewrap"><table><thead><tr><th>Client</th><th>Demo</th><th class="hide-sm">Login created</th><th class="hide-sm">Email sent</th><th>Access until</th><th>Opened</th><th class="num">Visits</th><th class="num">Time</th><th class="num">Clicks</th></tr></thead>
      <tbody id="dbody">${rows.map(r => `<tr class="click" data-i="${all.indexOf(r)}"><td>${esc(r.display_name || r.email)}${r.internal ? ' <span class="badge">Team</span>' : ''}<span class="sub">${esc(r.email)}${r.company ? ' · ' + esc(r.company) : ''}</span></td>
        <td>${esc(r.demo)}</td><td class="hide-sm">${fmtDT(r.created_at)}</td><td class="hide-sm">${r.sent_at ? fmtDT(r.sent_at) : '<span class="badge">Not sent yet</span>'}</td><td>${demoUntil(r)}</td>
        <td>${r.first_open ? fmtDT(r.first_open) + `<span class="sub">last ${fmtDT(r.last_seen)}</span>` : '<span class="badge">Not opened yet</span>'}</td>
        <td class="num">${fmtN(r.visits)}</td><td class="num">${fmtMins(r.active_seconds)}</td><td class="num">${fmtN(r.clicks)}</td></tr>`).join('') ||
        '<tr><td class="empty" colspan="9">No demo logins match this filter.</td></tr>'}</tbody></table></div>
      <p class="small muted note">Click a row for every visit and click. Time counts only while the demo is on screen and in use; what clients type or load is never recorded.</p>`;
      $('#dShow').onchange = e => { st.show = e.target.value; setUrl('#/demos' + qsOf({ show: st.show === 'all' ? '' : st.show, internal: st.internal ? '1' : '' })); draw(); };
      $('#dInt').onchange = e => { st.internal = e.target.checked; setUrl('#/demos' + qsOf({ show: st.show === 'all' ? '' : st.show, internal: st.internal ? '1' : '' })); draw(); };
      $('#dbody').onclick = e => { const tr = e.target.closest('tr[data-i]'); if (tr) demoDetail(all[+tr.dataset.i]); };
    };
    draw();
  }

  async function Revenue(tok) {
    const [R, S] = await Promise.all([API.revenue(), API.revenueSummary()]); if (stale(tok)) return;
    view().innerHTML = `
      <div class="head"><div><h1>Revenue</h1><p class="muted small">MRR counts projects whose renewal date is today or later (or blank).</p></div>
        <button class="btn primary" id="addR" type="button">Add project</button></div>
      <div class="kpis">
        <div class="kpi"><div class="v">${inr(S.mrr)}</div><div class="l">MRR</div></div>
        <div class="kpi"><div class="v">${inr(S.billed)}</div><div class="l">Total billed</div></div>
        <div class="kpi"><div class="v">${inr(S.received)}</div><div class="l">Received</div></div>
        <div class="kpi ${num(S.outstanding) > 0 ? 'alert' : ''}"><div class="v">${inr(S.outstanding)}</div><div class="l">Outstanding</div></div>
        <div class="kpi"><div class="v">${inr(S.profit)}</div><div class="l">Profit</div></div>
        <div class="kpi"><div class="v">${(num(S.margin) * 100).toFixed(1)}%</div><div class="l">Margin</div></div>
        <div class="kpi"><div class="v">${fmtN(S.customers)}</div><div class="l">Customers</div></div></div>
      <div class="tablewrap"><table><thead><tr><th>Customer / project</th><th class="num hide-sm">Implementation</th><th class="num">MRR</th><th class="num hide-sm">Months</th><th class="num">Billed</th><th class="num">Outstanding</th><th class="num hide-sm">Profit</th><th class="num hide-sm">Margin</th><th>Payment</th><th class="hide-sm">Renewal</th></tr></thead>
      <tbody id="rbody">${R.map(r => `<tr class="click" data-id="${esc(r.revenue_id)}"><td>${esc((r.leads && r.leads.company) || r.lead_id)}<span class="sub">${esc(r.project)} · ${esc(r.lead_id)}</span></td>
        <td class="num hide-sm">${inr(r.implementation_charges)}</td><td class="num">${inr(r.mrr)}</td><td class="num hide-sm">${esc(r.months_billed)}</td><td class="num">${inr(r.total_billed)}</td>
        <td class="num ${num(r.outstanding) > 0 ? 'overdue' : ''}">${inr(r.outstanding)}</td><td class="num hide-sm">${inr(r.profit)}</td><td class="num hide-sm">${pct(num(r.profit), num(r.total_billed))}</td>
        <td><span class="badge">${esc(r.payment_status)}</span></td><td class="hide-sm">${fmtD(r.renewal_date)}</td></tr>`).join('') ||
        '<tr><td class="empty" colspan="10">No revenue yet.</td></tr>'}</tbody></table></div>`;
    const edit = r => {
      const isNew = !r; r = r || { payment_status: 'Not invoiced', implementation_charges: 0, mrr: 0, months_billed: 0, third_party_costs: 0, delivery_costs: 0, amount_received: 0 };
      const f = modal(isNew ? 'Add project' : 'Edit project', `<div class="fields">
        <label class="full">Lead (type a company or Lead ID)<input name="lead_id" required list="leadPick" value="${esc(r.lead_id || '')}" autocomplete="off"><datalist id="leadPick"></datalist></label>
        <label class="full">Project<input name="project" required value="${esc(r.project || '')}"></label>
        <label>Implementation charges<input name="implementation_charges" type="number" min="0" step="1" value="${esc(r.implementation_charges)}"></label>
        <label>Monthly recurring (MRR)<input name="mrr" type="number" min="0" step="1" value="${esc(r.mrr)}"></label>
        <label>Months billed<input name="months_billed" type="number" min="0" step="1" value="${esc(r.months_billed)}"></label>
        <label>Third-party costs<input name="third_party_costs" type="number" min="0" step="1" value="${esc(r.third_party_costs)}"></label>
        <label>Delivery costs<input name="delivery_costs" type="number" min="0" step="1" value="${esc(r.delivery_costs)}"></label>
        <label>Payment status<select name="payment_status">${opt(PAY_STATUS, r.payment_status)}</select></label>
        <label>Amount received<input name="amount_received" type="number" min="0" step="1" value="${esc(r.amount_received)}"></label>
        <label>Invoice date<input name="invoice_date" type="date" value="${esc(r.invoice_date || '')}"></label>
        <label>Renewal date<input name="renewal_date" type="date" value="${esc(r.renewal_date || '')}"></label>
        <label class="full">Notes<textarea name="notes">${esc(r.notes || '')}</textarea></label></div>`,
      async f2 => {
        const row = vals(f2, ['lead_id', 'project', 'implementation_charges', 'mrr', 'months_billed', 'third_party_costs', 'delivery_costs', 'payment_status', 'amount_received', 'invoice_date', 'renewal_date', 'notes'],
          ['implementation_charges', 'mrr', 'months_billed', 'third_party_costs', 'delivery_costs', 'amount_received']);
        if (!isNew) row.revenue_id = r.revenue_id;
        await API.saveRevenue(row); toast('Saved'); route();
      }, isNew ? null : async () => { await API.deleteRevenue(r.revenue_id); toast('Deleted'); route(); });
      f.elements.lead_id.addEventListener('input', debounce(async e => {
        const v = e.target.value.trim(); if (v.length < 2) return;
        const hits = await API.searchLeads(v).catch(() => []);
        f.querySelector('#leadPick').innerHTML = hits.map(h => `<option value="${esc(h.lead_id)}">${esc(h.company)}</option>`).join('');
      }, 250));
    };
    $('#addR').onclick = () => edit();
    $('#rbody').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) edit(R.find(r => r.revenue_id === tr.dataset.id)); };
  }

  boot();
})();
