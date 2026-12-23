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
    'Referral', 'Website enquiry', 'Email reply', 'Other'];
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
    return { parts: path.split('/').map(decodeURIComponent), q: Object.fromEntries(new URLSearchParams(qs || '')) };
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

  // ------------------------------------------------------------------ analytics rules (MUST mirror supabase/schema.sql crm_analytics)
  const PREGIONS = ['Mumbai', 'Hyderabad', 'Maharashtra', 'Gujarat', 'Andhra Pradesh', 'Bengaluru', 'Kolkata', 'Rest of India'];
  const TARGETS = Object.assign({ mumbai: 12000, hyderabad: 8000, india: 100000 }, CFG.TARGETS || {});
  const DAILY_SEND_CAP = num(CFG.DAILY_SEND_CAP) || 200;            // both mailboxes together, emails per day
  const LEADS_PER_DAY_PLAN = num(CFG.LEADS_PER_DAY_PLAN) || 2000;
  const MIN_SENT = 20;                                               // below this a rate is "small sample"
  const istDay = ts => ts ? new Date(new Date(ts).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) : null;
  const crmRegion = (region, state, city) => {
    const r = (region || '').toLowerCase(), c = (city || '').toLowerCase();
    if (r === 'mumbai' || (region == null && ['mumbai', 'navi mumbai', 'thane'].includes(c))) return 'Mumbai';
    if (r === 'hyderabad' || ['hyderabad', 'secunderabad'].includes(c)) return 'Hyderabad';
    if (r === 'maharashtra' || state === 'Maharashtra') return 'Maharashtra';
    if (state === 'Gujarat') return 'Gujarat';
    if (state === 'Andhra Pradesh') return 'Andhra Pradesh';
    if (['bengaluru', 'bangalore'].includes(c)) return 'Bengaluru';
    if (['kolkata', 'howrah'].includes(c)) return 'Kolkata';
    return 'Rest of India';
  };
  const contactType = (et, contact) => /^generic/i.test(et || '') ? 'Generic inbox'
    : (/^named/i.test(et || '') || contact != null) ? 'Named contact' : 'Unknown';
  const stageOrd = s => FUNNEL.indexOf(s) + 1;                       // Lost / Nurture / unknown = 0
  const cmpC = (a, b) => (a < b ? -1 : a > b ? 1 : 0);              // same order as COLLATE "C"
  const maxD = (...v) => v.filter(Boolean).sort().pop() || null;

  function mockAnalytics(D, o) {
    const days = num(o.days) > 0 ? num(o.days) : null, rg = o.region || null, t = todayIST();
    const f = days ? addDays(t, -(days - 1)) : null, pf = days ? addDays(t, -(2 * days - 1)) : null, f1 = f && addDays(f, -1);
    const raw = new Map(D.leads.map(x => [x.lead_id, x]));
    const L = D.leads.map(x => ({
      lead_id: x.lead_id, company: x.company, preg: crmRegion(x.region, x.state, x.city),
      industry: x.industry == null ? '(blank)' : x.industry, source: x.lead_source == null ? '(blank)' : x.lead_source,
      ctype: contactType(x.email_type, x.contact_person), stage: x.stage, sord: stageOrd(x.stage), status: x.status, email: x.email,
      emails_sent: num(x.emails_sent), replies: num(x.replies), priority: x.priority, first100: !!x.first100, p1_id: x.p1_id,
      assigned_to: x.assigned_to, next_followup: x.next_followup, e1_state: x.e1_state, added: istDay(x.created_at),
      last_sent: maxD(istDay(x.e1_sent_at), istDay(x.e2_sent_at), istDay(x.e3_sent_at)) }));
    const byId = new Map(L.map(l => [l.lead_id, l]));
    const LF = L.filter(l => !rg || l.preg === rg);
    const inLF = new Set(LF.map(l => l.lead_id));
    const LC = LF.filter(l => !f || (l.added && l.added >= f && l.added <= t));
    const S = D.email_events.filter(e => ['E1', 'E2', 'E3'].includes(e.kind) && ['sent', 'bounced'].includes(e.status) && e.sent_at)
      .map(e => ({ lead_id: e.lead_id, step: e.kind, mailbox: e.mailbox == null ? '(unknown)' : e.mailbox, status: e.status, day: istDay(e.sent_at), ts: Date.parse(e.sent_at) }));
    const sendsOf = new Map();
    S.forEach(s => { if (s.lead_id != null) { if (!sendsOf.has(s.lead_id)) sendsOf.set(s.lead_id, []); sendsOf.get(s.lead_id).push(s); } });
    const lastSend = (id, day) => (sendsOf.get(id) || []).filter(s => s.day <= day)
      .sort((a, b) => b.ts - a.ts || cmpC(b.step, a.step))[0] || null;
    const credit = e => { const a = lastSend(e.lead_id, e.event_date), lm = raw.get(e.lead_id);
      return { lead_id: e.lead_id, day: e.event_date, step: a ? a.step : null,
        mailbox: a ? a.mailbox : (lm && lm.mailbox != null ? lm.mailbox : e.mailbox != null ? e.mailbox : '(unknown)') }; };
    const R = D.email_events.filter(e => e.kind === 'reply' && e.event_date).map(credit);
    const bouncedLead = new Set(S.filter(s => s.status === 'bounced' && s.lead_id != null).map(s => s.lead_id));
    const B = [...S.filter(s => s.status === 'bounced'),
      ...D.email_events.filter(e => e.kind === 'bounce' && e.event_date && !bouncedLead.has(e.lead_id)).map(credit)];
    const EV = [...S.map(s => ({ m: 'sent', ...s })), ...R.map(r => ({ m: 'reply', ...r, step: r.step || 'No sequence email' })),
      ...B.map(b => ({ m: 'bounce', ...b, step: b.step || 'No sequence email' }))];
    const EVD = EV.filter(e => e.day && (!rg || (byId.get(e.lead_id) || {}).preg === rg)).map(e => {
      const l = byId.get(e.lead_id);
      return { m: e.m, day: e.day, step: e.step, mailbox: e.mailbox, preg: l ? l.preg : 'Unknown', industry: l ? l.industry : 'Unknown',
        source: l ? l.source : 'Unknown', ctype: l ? l.ctype : 'Unknown' };
    });
    const CUR = EVD.filter(e => !f || (e.day >= f && e.day <= t));
    const PREV = f ? EVD.filter(e => e.day >= pf && e.day <= f1) : [];
    const MEET = D.activities.filter(a => a.channel === 'Meeting' && inLF.has(a.lead_id)).map(a => a.activity_date);
    const cnt = (A, m) => A.filter(e => e.m === m).length;
    const top = (rows, keys) => {
      const g = new Map();
      rows.forEach(r => { const k = keys.map(x => r[x]).join('\u0001'); g.set(k, (g.get(k) || 0) + 1); });
      const best = [...g.entries()].map(([k, n]) => ({ k: k.split('\u0001'), n }))
        .sort((a, b) => b.n - a.n || keys.reduce((c, _, i) => c || cmpC(a.k[i], b.k[i]), 0))[0];
      return best ? Object.fromEntries([...keys.map((x, i) => [x === 'preg' ? 'region' : x, best.k[i]]), ['n', best.n]]) : null;
    };
    const groupCount = (rows, keyFn, init, add) => {
      const g = new Map(); rows.forEach(r => { const k = keyFn(r); if (!g.has(k)) g.set(k, init(k)); add(g.get(k), r); });
      return [...g.values()];
    };
    const byDay = m => groupCount(CUR.filter(e => e.m === m), e => e.day, day => ({ day, n: 0 }), (a) => a.n++).sort((a, b) => cmpC(a.day, b.day));
    const by = [];
    for (const [dim, k] of [['region', 'preg'], ['industry', 'industry'], ['mailbox', 'mailbox'], ['step', 'step'], ['source', 'source'], ['contact', 'ctype']])
      by.push(...groupCount(CUR, e => e[k], value => ({ dim, value, sent: 0, replies: 0, bounces: 0 }),
        (a, e) => { a[{ sent: 'sent', reply: 'replies', bounce: 'bounces' }[e.m]]++; }));
    by.sort((a, b) => cmpC(a.dim, b.dim) || cmpC(a.value, b.value));
    const c = (A, fn) => A.filter(fn).length;
    const in14 = l => l.added && l.added >= addDays(t, -13) && l.added <= t;
    const actsOf = (id, ch) => D.activities.filter(a => a.lead_id === id && a.channel === ch);
    const R$ = D.revenue, leadOf = id => raw.get(id) || {};
    const propRev = R$.filter(r => leadOf(r.lead_id).stage === 'Proposal');
    return {
      today: t, from: f, prev_from: pf, region: rg, days,
      glance: {
        cur: { sent: cnt(CUR, 'sent'), replies: cnt(CUR, 'reply'), bounces: cnt(CUR, 'bounce'), new_leads: LC.length,
          meetings: MEET.filter(d => !f || (d >= f && d <= t)).length },
        prev: f ? { sent: cnt(PREV, 'sent'), replies: cnt(PREV, 'reply'), bounces: cnt(PREV, 'bounce'),
          new_leads: c(LF, l => l.added && l.added >= pf && l.added <= f1), meetings: MEET.filter(d => d >= pf && d <= f1).length } : null,
        top_reply: top(CUR.filter(e => e.m === 'reply'), ['preg', 'industry']),
        top_sent_mailbox: top(CUR.filter(e => e.m === 'sent'), ['mailbox']),
        top_bounce_mailbox: top(CUR.filter(e => e.m === 'bounce'), ['mailbox']),
        top_new_region: top(LC, ['preg']),
      },
      trend: {
        from: f || (CUR.length ? CUR.map(e => e.day).sort()[0] : null),
        sent: groupCount(CUR.filter(e => e.m === 'sent'), e => e.day + '|' + e.mailbox, k => ({ day: k.split('|')[0], mailbox: k.slice(11), n: 0 }), a => a.n++)
          .sort((a, b) => cmpC(a.day, b.day) || cmpC(a.mailbox, b.mailbox)),
        replies: byDay('reply'), bounces: byDay('bounce'),
      },
      by,
      funnel: { leads: LC.length, contacted: c(LC, l => l.emails_sent > 0 || l.sord >= 3), replied: c(LC, l => l.replies > 0 || l.sord >= 4),
        meeting: c(LC, l => l.sord >= 6), demo: c(LC, l => l.sord >= 7), pilot: c(LC, l => l.sord >= 8), won: c(LC, l => l.stage === 'Won'),
        lost: c(LC, l => l.stage === 'Lost'), nurture: c(LC, l => l.stage === 'Nurture') },
      targets: { mumbai: c(L, l => l.preg === 'Mumbai'), hyderabad: c(L, l => l.preg === 'Hyderabad'), india: L.length,
        add14_mumbai: c(L, l => l.preg === 'Mumbai' && in14(l)), add14_hyderabad: c(L, l => l.preg === 'Hyderabad' && in14(l)), add14_india: c(L, in14) },
      queue: groupCount(LF.filter(l => l.emails_sent === 0 && ['Not contacted', 'Email scheduled'].includes(l.status) && l.email != null && !l.first100 && l.e1_state !== 'skip'),
        l => l.preg, region => ({ region, booked: 0, unbooked: 0 }), (a, l) => { if (l.status === 'Email scheduled') a.booked++; else a.unbooked++; })
        .sort((a, b) => cmpC(a.region, b.region)),
      quality: { named: c(LC, l => l.ctype === 'Named contact'), generic: c(LC, l => l.ctype === 'Generic inbox'), unknown: c(LC, l => l.ctype === 'Unknown'),
        high: c(LC, l => l.priority === 'High'), medium: c(LC, l => l.priority === 'Medium'), low: c(LC, l => l.priority === 'Low'), unscored: c(LC, l => l.priority == null) },
      first100: LF.filter(l => l.first100).sort((a, b) => (a.p1_id == null) - (b.p1_id == null) || cmpC(a.p1_id || '', b.p1_id || '') || cmpC(a.lead_id, b.lead_id)).map(l => {
        const em = actsOf(l.lead_id, 'Email');
        return { lead_id: l.lead_id, company: l.company, p1_id: l.p1_id, stage: l.stage, assigned_to: l.assigned_to, next_followup: l.next_followup,
          emails_sent: l.emails_sent, emailed: l.emails_sent > 0 || em.length > 0, replied: l.replies > 0 || l.sord >= 4,
          meeting: l.sord >= 6 || actsOf(l.lead_id, 'Meeting').length > 0, last_sent: maxD(l.last_sent, ...em.map(a => a.activity_date)) };
      }),
      followups: groupCount(LF.filter(l => l.next_followup && l.next_followup <= addDays(t, 7) && !['Won', 'Lost'].includes(l.stage)),
        l => l.assigned_to == null ? 'Unassigned' : l.assigned_to, owner => ({ owner, overdue: 0, today: 0, week: 0 }),
        (a, l) => { a[l.next_followup < t ? 'overdue' : l.next_followup === t ? 'today' : 'week']++; }).sort((a, b) => cmpC(a.owner, b.owner)),
      revenue: { mrr: R$.filter(r => !r.renewal_date || r.renewal_date >= t).reduce((a, r) => a + num(r.mrr), 0),
        billed: R$.reduce((a, r) => a + num(r.total_billed), 0), outstanding: R$.reduce((a, r) => a + num(r.outstanding), 0),
        customers: new Set(R$.map(r => r.lead_id)).size, projects: R$.length },
      deals: { proposal: c(D.leads, l => l.stage === 'Proposal'), won: c(D.leads, l => l.stage === 'Won'),
        pipeline_value: propRev.reduce((a, r) => a + num(r.implementation_charges) + 12 * num(r.mrr), 0), valued: new Set(propRev.map(r => r.lead_id)).size },
      partners: { total: D.partners.length, active: c(D.partners, p => p.status === 'Active'), referred: c(D.leads, l => l.referred_by != null),
        referred_won: c(D.leads, l => l.referred_by != null && l.stage === 'Won'),
        referral_revenue: R$.filter(r => leadOf(r.lead_id).referred_by != null).reduce((a, r) => a + num(r.total_billed), 0) },
    };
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
      async analytics(o) { return must(await sb.rpc('crm_analytics', { p_days: num(o.days) > 0 ? num(o.days) : null, p_region: o.region || null })); },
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
    const D = JSON.parse(JSON.stringify(data));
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
      async signIn(email, pw) { if (!email || !pw) throw new Error('Enter email and password'); signedIn = true; SS.setItem('anv-crm-mock', '1'); },
      async signOut() { signedIn = false; SS.removeItem('anv-crm-mock'); },
      async me() { return signedIn ? me : null; },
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
      async analytics(o) { return delay(mockAnalytics(D, o)); },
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
    window.__crmMockAnalytics = o => mockAnalytics(D, o);   // MOCK only: lets _qa/qa_sql.py compare with the SQL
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

  // 10-Dec (Sughosh: "yes do the Authenticator"): two-step login. After the password, the person must give a 6-digit
  // code from an authenticator app; first time, they scan a QR code. The DATABASE also refuses data to any session
  // that has not passed this step (is_crm_user() requires aal2), so this is not just a screen.
  let SB = null;
  async function mfaGate() {
    const lvl = (await SB.auth.mfa.getAuthenticatorAssuranceLevel()).data;
    if (lvl && lvl.currentLevel === 'aal2') return true;
    const fac = (await SB.auth.mfa.listFactors()).data || {};
    const verified = (fac.totp || []).filter(f => f.status === 'verified');
    $('#login').hidden = true; $('#app').hidden = true; $('#setpw').hidden = true; $('#mfa').hidden = false;
    $('#mfaErr').textContent = ''; $('#mfaCode').value = '';
    let factorId;
    if (verified.length) {
      factorId = verified[0].id;
      $('#mfaTitle').textContent = 'Enter the 6-digit code from your authenticator app.';
      $('#mfaEnroll').hidden = true;
    } else {
      for (const f of (fac.all || [])) if (f.status !== 'verified') { try { await SB.auth.mfa.unenroll({ factorId: f.id }); } catch (e) { /* ignore */ } }
      const en = await SB.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Anvaaya CRM ' + new Date().toISOString().slice(0, 16) });
      if (en.error) { $('#mfaErr').textContent = en.error.message; return false; }
      factorId = en.data.id;
      $('#mfaTitle').textContent = 'Set up two-step login: scan this QR code with Google Authenticator or Microsoft Authenticator, then enter the 6-digit code it shows.';
      $('#mfaQr').src = en.data.totp.qr_code;
      $('#mfaSecret').textContent = en.data.totp.secret;
      $('#mfaEnroll').hidden = false;
    }
    $('#mfaForm').onsubmit = async e => {
      e.preventDefault();
      const code = $('#mfaCode').value.replace(/\D/g, '');
      if (code.length !== 6) { $('#mfaErr').textContent = 'Enter the 6 digits.'; return; }
      const btn = $('#mfaBtn'); btn.disabled = true;
      try {
        const r = await SB.auth.mfa.challengeAndVerify({ factorId, code });
        if (r.error) throw r.error;
        $('#mfa').hidden = true; $('#mfaSecret').textContent = ''; $('#mfaQr').removeAttribute('src');
        await afterAuth();
      } catch (ex) { $('#mfaErr').textContent = 'That code did not work. Check the time on your phone and try the newest code.'; }
      finally { btn.disabled = false; }
    };
    $('#mfaCancel').onclick = async () => { $('#mfa').hidden = true; await API.signOut(); showLogin(); };
    setTimeout(() => $('#mfaCode').focus(), 50);
    return false;
  }

  async function afterAuth() {
    const s = await API.session();
    if (!s) return showLogin();
    if (SB && !(await mfaGate())) return;
    ME = await API.me();
    if (!ME || ME.blocked) { await API.signOut(); return showLogin('This account is not enabled for the CRM. Ask the admin to add it.'); }
    REPS = (await API.profiles()).map(p => p.display_name);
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
      if (a.length < 10) { err.textContent = 'Use at least 10 characters.'; return; }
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
    const r = parts[0] || 'dashboard', tok = ++routeToken;
    $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === (r === 'lead' ? 'leads' : r)));
    view().onclick = null;
    view().innerHTML = '<div class="loading">Loading...</div>';
    const screens = { dashboard: Dashboard, analytics: Analytics, leads: Leads, lead: LeadDetail, pipeline: Pipeline, first100: First100, partners: Partners, demos: Demos, revenue: Revenue };
    try { await (screens[r] || Dashboard)(tok, parts, q); }
    catch (e) { if (tok === routeToken) view().innerHTML = `<div class="card empty">Could not load: ${esc(e.message)}</div>`; console.warn(e); }
  }
  const stale = tok => tok !== routeToken;

  // ------------------------------------------------------------------ Dashboard
  async function Dashboard(tok) {
    const t = todayIST(), from = addDays(t, -13);
    const [k, sc, D, ed, rd, fu, rs, ls, wk] = await Promise.all([API.kpi(), API.stageCounts(), dims(), API.emailsDaily(from),
      API.responsesDaily(from), API.followups(30), API.revenueSummary(), API.lastSync(), API.analytics({ days: 7 }).catch(e => { console.warn(e); return null; })]);
    if (stale(tok)) return;
    const n = Object.fromEntries(sc.map(x => [x.stage, num(x.n)]));
    // funnel: leads that reached each stage or later (up to Won)
    const reached = FUNNEL.map((s, i) => ({ s, v: FUNNEL.slice(i).reduce((a, x) => a + (n[x] || 0), 0) }));
    const fmax = Math.max(1, ...reached.map(x => x.v));
    const funnel = reached.map((x, i) => `<a class="bar" href="#/leads?stage=${encodeURIComponent(x.s)}" title="${esc(x.s)}: ${fmtN(x.v)} reached, ${fmtN(n[x.s] || 0)} now in stage">
      <span class="name">${esc(x.s)}</span><span class="track"><span class="fill" style="width:${(100 * x.v / fmax).toFixed(2)}%"></span></span>
      <span class="num">${fmtN(x.v)}<small>${i ? pct(x.v, reached[i - 1].v) : ''}</small></span></a>`).join('');
    const barList = (dim, param, top = 10) => {
      const rows = D.filter(d => d.dim === dim).sort((a, b) => b.n - a.n);
      const shown = rows.slice(0, top), rest = rows.slice(top).reduce((a, r) => a + num(r.n), 0);
      const max = Math.max(1, ...shown.map(r => num(r.n)));
      return `<div class="bars">${shown.map(r => `<a class="bar" href="#/leads?${param}=${encodeURIComponent(r.value === '(blank)' ? '' : r.value)}" title="${esc(r.value)}: ${fmtN(r.n)} leads, ${fmtN(r.won)} won">
        <span class="name">${esc(r.value)}</span><span class="track"><span class="fill" style="width:${(100 * num(r.n) / max).toFixed(2)}%"></span></span>
        <span class="num">${fmtN(r.n)}</span></a>`).join('')}${rest ? `<div class="bar"><span class="name muted">Other (${rows.length - top})</span><span></span><span class="num">${fmtN(rest)}</span></div>` : ''}</div>`;
    };
    // emails per mailbox per day (2-series column chart + table view)
    const days = Array.from({ length: 14 }, (_, i) => addDays(from, i));
    const boxes = [...new Set(ed.map(r => r.mailbox))].sort();
    const val = (d, b) => num((ed.find(r => r.day === d && r.mailbox === b) || {}).sent);
    const emax = Math.max(1, ...days.flatMap(d => boxes.map(b => val(d, b))));
    const cols = days.map(d => `<div class="col"><div class="stack">${boxes.map((b, i) => {
      const v = val(d, b); return `<span class="b ${i < 2 ? 's' + i : ''}" style="height:${(100 * v / emax).toFixed(1)}%;${i >= 2 ? 'background:#98A2B3' : ''}" title="${fmtD(d)} - ${esc(b)}: ${v} sent"></span>`; }).join('')}</div>
      <span class="d">${fmtD(d).slice(0, 6)}</span></div>`).join('');
    const legend = boxes.map((b, i) => `<span><i class="${i < 2 ? 's' + i : ''}"${i >= 2 ? ' style="background:#98A2B3"' : ''}></i>${esc(b)}: <b>${fmtN(days.reduce((a, d) => a + val(d, b), 0))}</b></span>`).join('');
    const etable = `<table><thead><tr><th>Day</th>${boxes.map(b => `<th class="num">${esc(b)}</th>`).join('')}</tr></thead><tbody>${days.slice().reverse().map(d =>
      `<tr><td>${fmtD(d)}</td>${boxes.map(b => `<td class="num">${val(d, b) || ''}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    const rv = (d, k2) => num((rd.find(r => r.day === d && r.kind === k2) || {}).n);
    const rrows = days.slice().reverse().filter(d => rv(d, 'reply') + rv(d, 'auto_reply') + rv(d, 'bounce') > 0);
    const fuRows = fu.map(l => `<tr class="click" data-lead="${esc(l.lead_id)}"><td>${fuCell(l.next_followup)}</td><td>${esc(l.company)}<span class="sub">${esc(l.lead_id)}</span></td>
      <td>${stageBadge(l.stage)}</td><td class="hide-sm">${esc(l.assigned_to || '')}</td></tr>`).join('');
    const tile = (l, v, cls = '', href = '') => `<${href ? `a href="${href}" style="text-decoration:none"` : 'div'} class="kpi ${cls}"><div class="v">${v}</div><div class="l">${esc(l)}</div></${href ? 'a' : 'div'}>`;
    view().innerHTML = `
      <div class="head"><div><h1>Sales dashboard</h1><p class="muted small">As of ${fmtD(t)}${ls ? ` · last sync ${fmtDT(ls.finished_at || ls.started_at)}${ls.ok === false ? ' (FAILED)' : ''}` : ' · no sync yet'}</p></div></div>
      ${wk ? `<section class="card glancecard" aria-labelledby="wkT"><h2 id="wkT">This week at a glance <a class="small" href="#/analytics?range=7">More analytics</a></h2>
        <p class="what">Last 7 days compared with the 7 days before. Green arrows are good news, red arrows need a look.</p>${glanceTiles(wk)}</section>` : ''}
      <div class="kpis">
        ${tile('Total leads', fmtN(k.total_leads), '', '#/leads')}
        ${tile('Contacted (emailed)', fmtN(k.contacted))}
        ${tile('Emails sent', fmtN(k.emails_sent))}
        ${tile('Replies', fmtN(k.replies), 'good')}
        ${tile('Bounces', fmtN(k.bounces))}
        ${tile('Qualified (score 5+)', fmtN(k.qualified_score5))}
        ${tile('High priority', fmtN(k.high_priority), '', '#/leads?priority=High')}
        ${tile('Open pipeline', fmtN(k.open_pipeline), '', '#/pipeline')}
        ${tile('Won', fmtN(k.won), 'good', '#/leads?stage=Won')}
        ${tile('Follow-ups due today', fmtN(k.followups_today), k.followups_today ? 'alert' : '', '#/leads?followup=due')}
        ${tile('Follow-ups overdue', fmtN(k.followups_overdue), k.followups_overdue ? 'alert' : '', '#/leads?followup=due')}
        ${tile('MRR', inr(rs.mrr), '', '#/revenue')}
      </div>
      <div class="grid g3">
        <section class="card"><h2>Funnel <span class="muted small">reached stage · conversion from previous</span></h2><div class="bars funnel">${funnel}</div>
          <p class="small muted" style="margin:.6rem 0 0">Lost ${fmtN(n.Lost || 0)} · Nurture ${fmtN(n.Nurture || 0)} · New to Won ${pct(reached[reached.length - 1].v, reached[0].v)}</p></section>
        <section class="card"><h2>Leads by industry</h2>${barList('industry', 'industry')}</section>
        <section class="card"><h2>Leads by region</h2>${barList('region', 'region')}</section>
        <section class="card"><h2>Leads by source</h2>${barList('source', 'source_x')}</section>
        <section class="card span2"><h2>Emails sent per mailbox per day <span class="muted small">last 14 days</span>
            <button class="btn sm ghost" type="button" id="tblToggle">Show table</button></h2>
          <div class="legend">${legend || '<span class="muted">No emails sent in this period</span>'}</div>
          <div class="cols" id="ecols">${cols}</div><div class="tablewrap" id="etable" hidden>${etable}</div></section>
        <section class="card span2"><h2>Follow-ups due today and overdue <a class="small" href="#/leads?followup=due">View all</a></h2>
          ${fu.length ? `<div class="tablewrap"><table><thead><tr><th>Due</th><th>Company</th><th>Stage</th><th class="hide-sm">Owner</th></tr></thead><tbody>${fuRows}</tbody></table></div>` : '<div class="empty">Nothing due. Well done.</div>'}</section>
        <section class="card"><h2>Replies and bounces <span class="muted small">last 14 days</span></h2>
          <div class="legend"><span>Replies <b>${fmtN(k.replies)}</b></span><span>Auto-replies <b>${fmtN(k.auto_replies)}</b></span><span>Bounces <b>${fmtN(k.bounces)}</b></span><span class="muted">(all time)</span></div>
          ${rrows.length ? `<div class="tablewrap"><table><thead><tr><th>Day</th><th class="num">Replies</th><th class="num">Auto</th><th class="num">Bounces</th></tr></thead><tbody>${rrows.map(d =>
            `<tr><td>${fmtD(d)}</td><td class="num">${rv(d, 'reply') || ''}</td><td class="num">${rv(d, 'auto_reply') || ''}</td><td class="num">${rv(d, 'bounce') || ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">None in the last 14 days</div>'}</section>
      </div>`;
    // the source filter is not a list filter; link sources to a search instead
    $$('a.bar[href*="source_x="]').forEach(a => a.removeAttribute('href'));
    $('#tblToggle').onclick = () => { const tb = $('#etable'), on = tb.hidden; tb.hidden = !on; $('#ecols').hidden = on; $('#tblToggle').textContent = on ? 'Show chart' : 'Show table'; };
    view().onclick = e => { const tr = e.target.closest('tr[data-lead]'); if (tr) location.hash = '#/lead/' + encodeURIComponent(tr.dataset.lead); };
  }

  // ------------------------------------------------------------------ Analytics (plain-English cards)
  const RANGES = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['all', 'All time']];
  const pctN = (a, b) => (b ? 100 * a / b : null);
  const pctTxt = (a, b, d = 1) => (b ? (100 * a / b).toFixed(d) + '%' : '-');
  const plural = (n, w, ws) => `${fmtN(n)} ${n === 1 ? w : (ws || w + 's')}`;
  const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
  const lowerInd = s => (['(blank)', 'Unknown'].includes(s) ? 'leads with no industry set' : /^[A-Z]{2}/.test(s) ? s : s.toLowerCase());
  const periodWords = days => (days === 7 ? ['this week', 'last week'] : days ? [`the last ${days} days`, `the ${days} days before`] : ['all time', null]);
  const info = text => `<button type="button" class="info" data-tip="${esc(text)}" aria-label="How this is worked out: ${esc(text)}">i</button>`;
  const scope = text => `<span class="scope">${esc(text)}</span>`;
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const STEP_LABEL = { E1: 'Email 1 (first email)', E2: 'Email 2 (+7 days)', E3: 'Email 3 (+14 days)', 'No sequence email': 'No sequence email before the reply' };
  const DIMS_A = [['step', 'Which email'], ['region', 'Region'], ['industry', 'Industry'], ['mailbox', 'Mailbox'], ['source', 'Lead source']];

  function delta(cur, prev, { goodUp = true, pp = false } = {}) {
    if (prev == null || cur == null) return '';
    const d = cur - prev;
    if (Math.abs(d) < (pp ? 0.05 : 0.5)) return '<span class="delta flat"><span aria-hidden="true">=</span> no change</span>';
    const up = d > 0, good = up === goodUp;
    return `<span class="delta ${good ? 'good' : 'bad'}"><span aria-hidden="true">${up ? '▲' : '▼'}</span> ${up ? 'up' : 'down'} ${pp ? Math.abs(d).toFixed(1) + ' pts' : fmtN(Math.abs(Math.round(d)))}</span>`;
  }

  function glanceTiles(A) {
    const g = A.glance, c = g.cur, p = g.prev, [now, before] = periodWords(A.days);
    const rr = pctN(c.replies, c.sent), rrp = p ? pctN(p.replies, p.sent) : null, br = pctN(c.bounces, c.sent);
    const vs = (cur, prev) => { if (!p) return ''; const d = cur - prev; return d === 0 ? `, the same as ${before}` : `, ${fmtN(Math.abs(d))} ${d > 0 ? 'more' : 'fewer'} than ${before}`; };
    const tiles = [
      { l: 'Emails sent', v: fmtN(c.sent), d: delta(c.sent, p && p.sent),
        s: c.sent ? `${plural(c.sent, 'email')} went out in ${now}${vs(c.sent, p && p.sent)}.${g.top_sent_mailbox ? ` Most went from ${g.top_sent_mailbox.mailbox} (${fmtN(g.top_sent_mailbox.n)}).` : ''}` : `No emails went out in ${now}.` },
      { l: 'Replies', v: fmtN(c.replies), d: delta(c.replies, p && p.replies), cls: c.replies ? 'good' : '',
        s: c.replies ? `${p ? (c.replies > p.replies ? `Replies are up ${fmtN(c.replies - p.replies)} on ${before}` : c.replies < p.replies ? `Replies are down ${fmtN(p.replies - c.replies)} on ${before}` : `Replies are level with ${before}`) : `${plural(c.replies, 'reply', 'replies')} so far`}${g.top_reply ? `; most came from ${g.top_reply.region} ${lowerInd(g.top_reply.industry)} (${fmtN(g.top_reply.n)})` : ''}.`
          : `No replies in ${now} yet.` },
      { l: 'Reply rate', v: rr == null ? '-' : rr.toFixed(1) + '%', d: delta(rr, rrp, { pp: true }),
        s: rr == null ? 'Nothing was sent, so there is no reply rate yet.' : rr === 0 ? 'None of the emails sent got a reply yet.'
          : `About 1 in ${fmtN(Math.round(100 / rr))} emails got a reply${rrp != null && Math.abs(rr - rrp) >= 0.05 ? `, ${rr > rrp ? 'up' : 'down'} from ${rrp.toFixed(1)}%` : ''}.` },
      { l: 'Bounces', v: fmtN(c.bounces) + (br != null ? ` <small>${br.toFixed(1)}%</small>` : ''), d: delta(c.bounces, p && p.bounces, { goodUp: false }),
        cls: br != null && br > 5 ? 'alert' : '',
        s: br == null ? 'Nothing was sent, so nothing could bounce.' : `${br.toFixed(1)}% of emails bounced: ${br < 2 ? 'healthy (under 2%)' : br <= 5 ? 'worth watching (2-5%)' : 'too high (over 5%). Check the addresses before sending more'}${g.top_bounce_mailbox ? `; most were from ${g.top_bounce_mailbox.mailbox}` : ''}.` },
      { l: 'New leads added', v: fmtN(c.new_leads), d: delta(c.new_leads, p && p.new_leads),
        s: c.new_leads ? `${plural(c.new_leads, 'lead')} added${g.top_new_region ? `, most in ${g.top_new_region.region} (${fmtN(g.top_new_region.n)})` : ''}.${A.days ? ` That is about ${fmtN(Math.round(c.new_leads / A.days))} a day; the plan is ${fmtN(LEADS_PER_DAY_PLAN)} a day.` : ''}`
          : `No new leads were added in ${now}.` },
      { l: 'Meetings', v: fmtN(c.meetings), d: delta(c.meetings, p && p.meetings),
        s: c.meetings ? `${plural(c.meetings, 'meeting')} logged${vs(c.meetings, p && p.meetings)}.` : `No meetings logged in ${now}. Log each one as an activity with channel "Meeting" so it counts here.` },
    ];
    return `<div class="glance">${tiles.map(x => `<div class="gt ${x.cls || ''}"><div class="gl">${esc(x.l)}</div><div class="gv">${x.v}</div>${x.d}<p class="say">${esc(x.s)}</p></div>`).join('')}</div>`;
  }

  function trendChart(A, W) {
    const T = A.trend;
    if (!T.from || (!T.sent.length && !T.replies.length && !T.bounces.length)) return '<div class="empty">No emails sent in this period yet.</div>';
    const days = []; for (let d = T.from; d <= A.today; d = addDays(d, 1)) days.push(d);
    const boxes = [...new Set(T.sent.map(r => r.mailbox))].sort(cmpC);
    const sv = new Map(T.sent.map(r => [r.day + '|' + r.mailbox, num(r.n)]));
    const rv = new Map(T.replies.map(r => [r.day, num(r.n)])), bv = new Map(T.bounces.map(r => [r.day, num(r.n)]));
    const max = Math.max(4, ...T.sent.map(r => num(r.n)));
    const step = Math.pow(10, Math.floor(Math.log10(max))), ymax = Math.ceil(max / step) * step;
    W = Math.max(280, W);
    const L = 34, Rm = 10, top = 8, ph = 170, lane = 22, Wp = W - L - Rm;
    const yR = top + ph + 18, yB = yR + lane, H = yB + lane / 2 + 22;
    const x = i => L + (days.length === 1 ? Wp / 2 : (i * Wp) / (days.length - 1));
    const y = v => top + ph - (v / ymax) * ph;
    const grid = [0, ymax / 2, ymax].map(v => `<line class="gridl" x1="${L}" x2="${W - Rm}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmtN(v)}</text>`).join('');
    const lines = boxes.map((b, k) => `<path class="ln s${Math.min(k, 4) + 1}" d="${days.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(sv.get(d + '|' + b) || 0).toFixed(1)}`).join('')}"/>`).join('');
    const every = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(Wp / 64))));
    const xl = days.map((d, i) => (i % every === 0 || i === days.length - 1) && !(i !== days.length - 1 && x(days.length - 1) - x(i) < 58)
      ? `<text class="axis" x="${x(i)}" y="${H - 4}" text-anchor="${i === 0 && days.length > 1 ? 'start' : i === days.length - 1 && days.length > 1 ? 'end' : 'middle'}">${fmtD(d).slice(0, 6)}</text>` : '').join('');
    const rs = Math.min(9, Math.max(4, Wp / days.length / 2.4));
    const marks = days.map((d, i) => {
      const r = rv.get(d) || 0, bo = bv.get(d) || 0, X = x(i);
      return (r ? `<circle class="mk-r" cx="${X}" cy="${yR}" r="${rs}"/>${r > 1 && rs >= 6 ? `<text class="mkt" x="${X}" y="${yR + 3.5}" text-anchor="middle">${r}</text>` : ''}` : '') +
        (bo ? `<path class="mk-b" d="M${X},${yB - rs}L${X + rs},${yB + rs * 0.8}L${X - rs},${yB + rs * 0.8}Z"/>` : '');
    }).join('');
    const hw = Wp / Math.max(1, days.length - 1);
    const hits = days.map((d, i) => {
      const tip = [fmtD(d), ...boxes.map(b => `${b}: ${sv.get(d + '|' + b) || 0} sent`), `Replies: ${rv.get(d) || 0}`, `Bounces: ${bv.get(d) || 0}`].join('\n');
      return `<rect class="hit" x="${Math.max(0, x(i) - hw / 2)}" y="0" width="${days.length === 1 ? Wp : hw}" height="${H}" data-x="${x(i)}" data-tip="${esc(tip)}"/>`;
    }).join('');
    const total = b => days.reduce((a, d) => a + (sv.get(d + '|' + b) || 0), 0);
    const legend = boxes.map((b, k) => `<span><i class="sw s${Math.min(k, 4) + 1}"></i>${esc(b)} <b>${fmtN(total(b))}</b></span>`).join('') +
      `<span><i class="sw mk-r round"></i>Replies <b>${fmtN(T.replies.reduce((a, r) => a + num(r.n), 0))}</b></span>` +
      `<span><i class="sw mk-b tri"></i>Bounces <b>${fmtN(T.bounces.reduce((a, r) => a + num(r.n), 0))}</b></span>`;
    const table = `<table><thead><tr><th>Day</th>${boxes.map(b => `<th class="num">${esc(b)}</th>`).join('')}<th class="num">Replies</th><th class="num">Bounces</th></tr></thead><tbody>${
      days.slice().reverse().map(d => `<tr><td>${fmtD(d)}</td>${boxes.map(b => `<td class="num">${sv.get(d + '|' + b) || ''}</td>`).join('')}<td class="num">${rv.get(d) || ''}</td><td class="num">${bv.get(d) || ''}</td></tr>`).join('')}</tbody></table>`;
    return `<div class="legend">${legend}</div>
      <div class="chartbox"><svg class="trend" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Emails sent per day by mailbox, with replies and bounces">
        ${grid}${lines}<text class="axis" x="${L - 6}" y="${yR + 4}" text-anchor="end">Re</text><text class="axis" x="${L - 6}" y="${yB + 4}" text-anchor="end">Bo</text>
        <line class="gridl" x1="${L}" x2="${W - Rm}" y1="${yR}" y2="${yR}"/><line class="gridl" x1="${L}" x2="${W - Rm}" y1="${yB}" y2="${yB}"/>
        ${marks}${xl}<line class="xhair" x1="0" x2="0" y1="${top}" y2="${yB + lane / 2}" visibility="hidden"/>${hits}</svg></div>
      <div class="tablewrap ttable" hidden>${table}</div>`;
  }

  function rankRows(rows) {
    rows = rows.map(r => ({ ...r, sent: num(r.sent), replies: num(r.replies), bounces: num(r.bounces), rr: pctN(num(r.replies), num(r.sent)), br: pctN(num(r.bounces), num(r.sent)) }));
    const big = rows.filter(r => r.sent >= MIN_SENT).sort((a, b) => b.rr - a.rr || b.sent - a.sent || cmpC(a.value, b.value));
    const small = rows.filter(r => r.sent < MIN_SENT).sort((a, b) => b.sent - a.sent || b.replies - a.replies || cmpC(a.value, b.value));
    let best = big.length >= 2 && big[0].rr > 0 ? big[0] : null, worst = null;
    const hb = big.filter(r => r.br >= 5).sort((a, b) => b.br - a.br)[0];
    if (hb) { worst = hb; worst.why = `bounce rate ${hb.br.toFixed(1)}%`; }
    else if (big.length >= 2 && big[big.length - 1] !== best) { worst = big[big.length - 1]; worst.why = 'fewest replies per email'; }
    if (best === worst) best = null;
    return { rows: [...big, ...small], best, worst };
  }
  const dimValue = (dim, v) => (dim === 'step' ? STEP_LABEL[v] || v : v);

  function breakdownBody(A, dim) {
    const { rows, best, worst } = rankRows(A.by.filter(r => r.dim === dim));
    if (!rows.length) return '<div class="empty">No emails sent in this period yet.</div>';
    const maxr = Math.max(0.1, ...rows.map(r => r.rr || 0));
    return `<div class="tablewrap"><table class="brk"><thead><tr><th>${esc((DIMS_A.find(d => d[0] === dim) || [, ''])[1])}</th><th class="num">Sent</th><th class="num">Replies</th><th>Reply rate</th><th class="num">Bounces</th><th class="num hide-sm">Bounce rate</th></tr></thead><tbody>${rows.map(r => `<tr>
      <td>${esc(dimValue(dim, r.value))} ${r === best ? '<span class="tag best"><span aria-hidden="true">★</span> Best</span>' : ''}${r === worst ? `<span class="tag warn" data-tip="${esc('Needs attention: ' + r.why)}"><span aria-hidden="true">!</span> Needs attention</span>` : ''}${r.sent < MIN_SENT ? `<span class="tag small" data-tip="${esc(`Fewer than ${MIN_SENT} emails sent, so the rate can swing a lot`)}">small sample</span>` : ''}</td>
      <td class="num">${fmtN(r.sent)}</td><td class="num">${fmtN(r.replies)}</td>
      <td><span class="rbar"><span class="rtrack"><span class="rfill" style="width:${((r.rr || 0) / maxr * 100).toFixed(1)}%"></span></span><span class="rnum">${r.rr == null ? '-' : r.rr.toFixed(1) + '%'}</span></span></td>
      <td class="num">${fmtN(r.bounces)}</td><td class="num hide-sm ${r.br >= 5 ? 'overdue' : ''}">${r.br == null ? '-' : r.br.toFixed(1) + '%'}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function breakdownTitle(A, dim) {
    const { best } = rankRows(A.by.filter(r => r.dim === dim));
    if (!best) return 'Not enough emails yet to say which does best';
    const v = dimValue(dim, best.value);
    return dim === 'step' ? `${v} gets the most replies per email (${best.rr.toFixed(1)}%)` : `${v} has the best reply rate (${best.rr.toFixed(1)}%)`;
  }

  function analyticsCards(A, st) {
    const t = A.today, [now] = periodWords(A.days), F = A.funnel;
    const sc = A.days ? `Last ${A.days} days` : 'All time';
    const scR = A.region ? ' · ' + A.region : ' · all regions';
    const card = (id, cls, title, what, tip, scopeTxt, body) => `<section class="card acard ${cls}" id="${id}" aria-labelledby="${id}-t">
      <h2 id="${id}-t">${esc(title)} ${info(tip)}</h2><p class="what"><b>What this means:</b> ${esc(what)}</p>${scope(scopeTxt)}${body}</section>`;
    const g = A.glance.cur, rr = pctTxt(g.replies, g.sent);
    // 1 glance
    let html = card('c-glance', 'w12', `${cap1(now)}: ${fmtN(g.sent)} emails sent, ${fmtN(g.replies)} replies (${rr})`,
      A.days ? `The six numbers that matter, compared with ${periodWords(A.days)[1]}. Green arrows are good news, red arrows need a look.` : 'The six numbers that matter, since the start.',
      'Emails sent = Email 1/2/3 that actually went out (bounced ones included). Replies exclude auto-replies (out-of-office). Rates = replies or bounces divided by emails sent in the same period. New leads = leads that first appeared in the CRM in the period. Meetings = activities logged with channel Meeting.',
      sc + scR, glanceTiles(A));
    // 2 trend
    const totalSent = A.trend.sent.reduce((a, r) => a + num(r.n), 0);
    const nDays = A.trend.from ? daysBetween(A.trend.from, t) + 1 : 0;
    const perDay = {}; A.trend.sent.forEach(r => { perDay[r.day] = (perDay[r.day] || 0) + num(r.n); });
    const busiest = Object.entries(perDay).sort((a, b) => b[1] - a[1] || cmpC(a[0], b[0]))[0];
    html += card('c-trend', 'w8', totalSent ? `About ${fmtN(Math.round(totalSent / nDays))} emails a day; busiest day ${fmtD(busiest[0])} (${fmtN(busiest[1])})` : 'No emails sent in this period',
      `Each line is one mailbox. Circles under the chart are days replies came in, triangles are days with bounces. The daily cap is ${fmtN(DAILY_SEND_CAP)} emails across both mailboxes.`,
      'Counted on the day the email went out (India time). Replies and bounces are counted on the day they arrived. Hover or tap a day to see its numbers.',
      sc + scR, `${A.trend.from ? '<div class="rowbtns"><button class="btn sm ghost" type="button" data-ttoggle>Show table</button></div>' : ''}<div data-trend>${trendChart(A, st.w)}</div>`);
    // 3 funnel
    const steps = [['leads', 'All leads'], ['contacted', 'Contacted'], ['replied', 'Replied'], ['meeting', 'Meeting booked'], ['demo', 'Demo given'], ['pilot', 'Pilot running'], ['won', 'Won (paying)']];
    const fv = steps.map(([k]) => num(F[k]));
    html += card('c-funnel', 'w4', F.leads ? `${pctTxt(F.replied, F.contacted)} of contacted leads replied; ${fmtN(F.won)} won` : 'No leads in this period',
      `${A.days ? `Follows the ${fmtN(F.leads)} leads added in ${now}` : `Follows all ${fmtN(F.leads)} leads`} and shows how far they have got. The small % is how many made it from the step above.`,
      'A lead counts at a step if it reached that stage or a later one. "Contacted" = emailed or moved to Contacted by hand. There is no "Opened" step: emails are not open-tracked, so we cannot know who read them.',
      sc + scR, F.leads ? `<div class="bars funnel">${steps.map(([k, lab], i) => `<a class="bar" href="#/leads${i >= 3 ? '?stage=' + encodeURIComponent({ meeting: 'Meeting scheduled', demo: 'Demonstration', pilot: 'Pilot', won: 'Won' }[k]) : ''}" data-tip="${esc(`${lab}: ${fmtN(fv[i])} leads (${pctTxt(fv[i], fv[0])} of all)`)}">
        <span class="name">${esc(lab)}</span><span class="track"><span class="fill" style="width:${(100 * fv[i] / Math.max(1, fv[0])).toFixed(2)}%"></span></span>
        <span class="num">${fmtN(fv[i])}<small>${i ? pctTxt(fv[i], fv[i - 1], 0) : ''}</small></span></a>`).join('')}</div>
        <p class="small muted note">No "Opened" step: opens are not tracked. Outside the funnel: Lost ${fmtN(F.lost)} · Nurture ${fmtN(F.nurture)}.</p>` : '<div class="empty">No leads were added in this period.</div>');
    // 4 breakdown
    html += card('c-break', 'w7', breakdownTitle(A, st.dim),
      'Which groups get the most replies per email sent, and which bounce most. "Best" is the highest reply rate; "Needs attention" is a bounce rate of 5% or more, or else the lowest reply rate.',
      `Replies are credited to the last email (Email 1, 2 or 3) sent to that lead before the reply arrived, and to that email's mailbox. Groups with fewer than ${MIN_SENT} emails are marked "small sample" and are not ranked.`,
      sc + scR, `<div class="seg sm" role="tablist" aria-label="Break down by">${DIMS_A.map(([k, lab]) => `<button type="button" role="tab" data-dim="${k}" aria-selected="${k === st.dim}" class="${k === st.dim ? 'on' : ''}">${esc(lab)}</button>`).join('')}</div>
      <div data-break>${breakdownBody(A, st.dim)}</div>`);
    // 5 targets
    const T = A.targets;
    const tg = [['Mumbai', T.mumbai, TARGETS.mumbai, T.add14_mumbai], ['Hyderabad', T.hyderabad, TARGETS.hyderabad, T.add14_hyderabad], ['All India', T.india, TARGETS.india, T.add14_india]];
    const eta = (have, goal, add14) => {
      if (have >= goal) return 'Target reached.';
      const pace = add14 / 14;
      if (!pace) return 'Not enough data to estimate: no leads added in the last 14 days.';
      return `At ${fmtN(Math.round(pace * 10) / 10)} a day (last 14 days), reached by ${fmtD(addDays(t, Math.ceil((goal - have) / pace)))}.`;
    };
    html += card('c-targets', 'w5', `Mumbai is ${pctTxt(num(T.mumbai), TARGETS.mumbai)} of the way to ${fmtN(TARGETS.mumbai)} leads`,
      'How many leads are in the CRM against each target, and when you get there if the next weeks look like the last 14 days.',
      'Totals count every lead ever added (the date and region filters do not apply). The pace uses leads that first appeared in the CRM in the last 14 days.',
      'All time · not filtered', `<div class="targets">${tg.map(([lab, have, goal, add]) => `<div class="tg"><div class="tgh"><b>${esc(lab)}</b><span>${fmtN(have)} / ${fmtN(goal)}</span></div>
        <div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${num(have)}" aria-label="${esc(lab)} progress" data-tip="${esc(`${lab}: ${fmtN(have)} of ${fmtN(goal)} (${pctTxt(have, goal)}). Added in the last 14 days: ${fmtN(add)}`)}"><span style="width:${Math.min(100, 100 * num(have) / goal).toFixed(2)}%"></span></div>
        <p class="say">${esc(`${pctTxt(have, goal)} done · +${fmtN(add)} in 14 days. ${eta(num(have), goal, num(add))}`)}</p></div>`).join('')}</div>`);
    // 6 queue
    const newPerDay = Math.max(1, Math.floor(DAILY_SEND_CAP / 3));
    const Q = PREGIONS.map(r => A.queue.find(q => q.region === r)).filter(Boolean).map(q => ({ ...q, booked: num(q.booked), unbooked: num(q.unbooked) }));
    let cum = 0;
    Q.forEach(q => { q.total = q.booked + q.unbooked; cum += q.total; q.done = addDays(t, Math.ceil(cum / newPerDay)); });
    const qmax = Math.max(1, ...Q.map(q => q.total)), qTot = Q.reduce((a, q) => a + q.total, 0), qB = Q.reduce((a, q) => a + q.booked, 0);
    html += card('c-queue', 'w6', qTot ? `${fmtN(qTot)} leads waiting for Email 1; all emailed by about ${fmtD(Q[Q.length - 1].done)}` : 'Nobody is waiting for a first email',
      `Leads with an email address that have not had Email 1 yet, in your region order. "Booked" = already scheduled in Zoho (up to 14 days ahead). Dates assume about ${fmtN(newPerDay)} new leads can start a day (${fmtN(DAILY_SEND_CAP)} emails a day ÷ 3 emails per lead).`,
      'First-100 leads are left out (they get personal emails), as are leads marked skip, bounced, unsubscribed or do-not-contact. Each region\'s date assumes the regions above it are emailed first.',
      (A.region ? A.region : 'All regions') + ' · today', qTot ? `<div class="legend"><span><i class="sw s1"></i>Booked <b>${fmtN(qB)}</b></span><span><i class="sw qn"></i>Not booked yet <b>${fmtN(qTot - qB)}</b></span></div>
      <div class="tablewrap"><table><thead><tr><th>Region (in priority order)</th><th class="num">Waiting</th><th class="hide-sm">Booked / not</th><th class="num">All emailed by</th></tr></thead><tbody>${Q.map(q => `<tr>
        <td>${esc(q.region)}</td><td class="num">${fmtN(q.total)}</td>
        <td class="hide-sm"><span class="stack2" data-tip="${esc(`${q.region}: ${fmtN(q.booked)} booked, ${fmtN(q.unbooked)} not booked`)}"><span class="s1" style="width:${(100 * q.booked / qmax).toFixed(1)}%"></span><span class="qn" style="width:${(100 * q.unbooked / qmax).toFixed(1)}%"></span></span></td>
        <td class="num">${fmtD(q.done)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">The queue is empty. Add more leads to keep both mailboxes busy.</div>');
    // 7 quality
    const Qa = A.quality, qn = num(Qa.named) + num(Qa.generic) + num(Qa.unknown);
    const ct = k => A.by.find(r => r.dim === 'contact' && r.value === k) || { sent: 0, replies: 0 };
    const nm = ct('Named contact'), gn = ct('Generic inbox'), nr = pctN(num(nm.replies), num(nm.sent)), gr = pctN(num(gn.replies), num(gn.sent));
    const enough = num(nm.sent) >= MIN_SENT && num(gn.sent) >= MIN_SENT;
    const qTitle = enough && gr > 0 && nr > 0 ? (nr >= gr ? `Named contacts reply ${(nr / gr).toFixed(1)}x as often as generic inboxes` : 'Generic inboxes reply more often than named contacts')
      : qn ? `${pctTxt(Qa.named, qn, 0)} of leads have a named contact` : 'No leads in this period';
    const shareBar = [['Named contact', Qa.named, 's1'], ['Generic inbox', Qa.generic, 's2'], ['Unknown', Qa.unknown, 'qn']].filter(x => num(x[1]));
    const scs = [['High', Qa.high], ['Medium', Qa.medium], ['Low', Qa.low], ['Not scored yet', Qa.unscored]], smax = Math.max(1, ...scs.map(x => num(x[1])));
    html += card('c-quality', 'w6', qTitle,
      'A named person (e.g. the owner) usually replies more than info@ or sales@. Scores come from the 5 qualification questions (High = 8-10, Medium = 5-7, Low = 0-4).',
      '"Named contact" = the tracker type is Named or a contact person is known; "Generic inbox" = info@, sales@, free-mail inboxes. Shares use leads added in the period; reply rates use emails sent in the period.',
      sc + scR, qn ? `<div class="share" role="img" aria-label="Contact type share">${shareBar.map(([lab, n, cls]) => `<span class="${cls}" style="width:${(100 * num(n) / qn).toFixed(2)}%" data-tip="${esc(`${lab}: ${fmtN(n)} (${pctTxt(n, qn)})`)}"></span>`).join('')}</div>
      <div class="legend">${shareBar.map(([lab, n, cls]) => `<span><i class="sw ${cls}"></i>${esc(lab)} <b>${pctTxt(n, qn, 0)}</b> (${fmtN(n)})</span>`).join('')}</div>
      <div class="pair"><div class="mini"><div class="gl">Named contacts reply rate</div><div class="gv">${nr == null ? '-' : nr.toFixed(1) + '%'}</div><div class="small muted">${fmtN(nm.replies)} of ${fmtN(nm.sent)} emails${num(nm.sent) < MIN_SENT ? ' · small sample' : ''}</div></div>
        <div class="mini"><div class="gl">Generic inboxes reply rate</div><div class="gv">${gr == null ? '-' : gr.toFixed(1) + '%'}</div><div class="small muted">${fmtN(gn.replies)} of ${fmtN(gn.sent)} emails${num(gn.sent) < MIN_SENT ? ' · small sample' : ''}</div></div></div>
      <h3 class="sub3">Lead score</h3><div class="bars">${scs.map(([lab, n]) => `<a class="bar" href="#/leads?priority=${encodeURIComponent(lab === 'Not scored yet' ? 'Unscored' : lab)}" data-tip="${esc(`${lab}: ${fmtN(n)} leads (${pctTxt(n, qn)})`)}"><span class="name">${esc(lab)}</span><span class="track"><span class="fill" style="width:${(100 * num(n) / smax).toFixed(2)}%"></span></span><span class="num">${fmtN(n)}</span></a>`).join('')}</div>`
        : '<div class="empty">No leads were added in this period.</div>');
    // 8 first 100
    const P = A.first100, pE = P.filter(r => r.emailed), pR = P.filter(r => r.replied), pM = P.filter(r => r.meeting);
    const need = P.filter(r => r.emailed && !r.replied && !['Won', 'Lost'].includes(r.stage) && ((r.last_sent && daysBetween(r.last_sent, t) >= 7) || (r.next_followup && r.next_followup <= t)))
      .map(r => ({ ...r, ago: r.last_sent ? daysBetween(r.last_sent, t) : null })).sort((a, b) => (b.ago ?? -1) - (a.ago ?? -1) || cmpC(a.lead_id, b.lead_id));
    html += card('c-f100', 'w6', P.length ? `${fmtN(pE.length)} of ${fmtN(P.length)} emailed personally; ${fmtN(pR.length)} replied; ${fmtN(need.length)} need a follow-up` : 'No First-100 leads yet',
      'Your hand-picked prospects. A follow-up is due when one was emailed 7 or more days ago with no reply, or its follow-up date has come.',
      '"Emailed" = an Email 1/2/3 went out or an Email activity was logged. "Days since" counts from the latest of those. "Meeting" = stage Meeting or later, or a Meeting activity.',
      (A.region ? A.region : 'All regions') + ' · all time', P.length ? `<div class="pair four">${[['Emailed', pE.length], ['Replied', pR.length], ['Meetings', pM.length], ['Not emailed yet', P.length - pE.length]].map(([l, v]) => `<div class="mini"><div class="gl">${l}</div><div class="gv">${fmtN(v)}</div></div>`).join('')}</div>
      ${need.length ? `<div class="tablewrap"><table><thead><tr><th>Needs a follow-up</th><th class="num">Days since</th><th class="hide-sm">Stage</th><th class="hide-sm">Owner</th></tr></thead><tbody>${need.slice(0, 8).map(r => `<tr class="click" data-lead="${esc(r.lead_id)}">
        <td>${esc(r.company)}<span class="sub">${esc(r.p1_id || r.lead_id)}${r.next_followup && r.next_followup <= t ? ' · follow-up date ' + fmtD(r.next_followup) : ''}</span></td><td class="num ${r.ago >= 14 ? 'overdue' : ''}">${r.ago == null ? '-' : fmtN(r.ago)}</td>
        <td class="hide-sm">${stageBadge(r.stage)}</td><td class="hide-sm">${esc(r.assigned_to || 'Unassigned')}</td></tr>`).join('')}</tbody></table></div>${need.length > 8 ? `<p class="small muted note">+ ${need.length - 8} more in <a href="#/first100">First 100</a></p>` : ''}`
        : '<div class="empty">Nobody needs a follow-up right now.</div>'}` : '<div class="empty">No First-100 leads yet. They appear once the First-100 list is synced.</div>');
    // 9 follow-ups
    const FU = A.followups.map(r => ({ ...r, overdue: num(r.overdue), today: num(r.today), week: num(r.week) }));
    const fo = FU.reduce((a, r) => a + r.overdue, 0), ft = FU.reduce((a, r) => a + r.today, 0), fw = FU.reduce((a, r) => a + r.week, 0);
    const worstO = FU.slice().sort((a, b) => b.overdue - a.overdue || cmpC(a.owner, b.owner))[0];
    html += card('c-fu', 'w6', fo ? `${plural(fo, 'follow-up')} overdue${worstO && worstO.overdue ? `; ${worstO.owner} has ${fmtN(worstO.overdue)}` : ''}` : ft ? `${plural(ft, 'follow-up')} due today, none overdue` : 'No follow-ups overdue',
      'Leads whose next follow-up date has passed (overdue), is today, or falls in the next 7 days, by the person they are assigned to.',
      'Uses each lead\'s "Next follow-up date". Won and Lost leads are left out.',
      (A.region ? A.region : 'All regions') + ' · today', FU.length ? `<div class="tablewrap"><table><thead><tr><th>Owner</th><th class="num">Overdue</th><th class="num">Today</th><th class="num">Next 7 days</th></tr></thead><tbody>${FU.map(r => `<tr>
        <td>${esc(r.owner)}</td><td class="num ${r.overdue ? 'overdue' : ''}">${fmtN(r.overdue)}</td><td class="num ${r.today ? 'today' : ''}">${fmtN(r.today)}</td><td class="num">${fmtN(r.week)}</td></tr>`).join('')}
        <tr class="tot"><td>Total</td><td class="num">${fmtN(fo)}</td><td class="num">${fmtN(ft)}</td><td class="num">${fmtN(fw)}</td></tr></tbody></table></div>
        <p class="small note"><a href="#/leads?followup=due">Open the overdue and due-today list</a></p>` : '<div class="empty">Nothing due in the next 7 days.</div>');
    // 10 revenue / partners
    const Rv = A.revenue, Dl = A.deals, Pt = A.partners;
    html += card('c-rev', 'w12', num(Rv.mrr) ? `Monthly recurring revenue is ${inr(Rv.mrr)} from ${plural(num(Rv.customers), 'customer')}` : num(Rv.projects) ? 'Projects recorded, but no recurring revenue yet' : 'No revenue recorded yet',
      'Money in and money coming: recurring revenue, deals at the proposal stage and what partners have brought in.',
      'MRR counts projects whose renewal date is today or later (or blank). Pipeline value = implementation + 12 months of MRR for projects of leads at the Proposal stage. Not affected by the date or region filters.',
      'All time · not filtered', `<div class="pair four">
        <div class="mini"><div class="gl">MRR</div><div class="gv">${inr(Rv.mrr)}</div>${num(Rv.projects) ? `<div class="small muted">${plural(num(Rv.projects), 'project')} · ${inr(Rv.outstanding)} outstanding</div>` : '<div class="small muted">No revenue recorded yet. <a href="#/revenue">Add your first deal in Revenue</a>.</div>'}</div>
        <div class="mini"><div class="gl">Open proposals</div><div class="gv">${fmtN(Dl.proposal)}</div><div class="small muted">${num(Dl.proposal) ? (num(Dl.valued) ? `${inr(Dl.pipeline_value)} first-year value (${fmtN(Dl.valued)} priced)` : 'Not priced yet: add a project in Revenue to value them') : 'No leads at the Proposal stage yet'}</div></div>
        <div class="mini"><div class="gl">Won</div><div class="gv">${fmtN(Dl.won)}</div><div class="small muted">${num(Dl.won) ? '<a href="#/leads?stage=Won">See the customers</a>' : 'No deals won yet'}</div></div>
        <div class="mini"><div class="gl">Partners</div><div class="gv">${fmtN(Pt.total)}</div><div class="small muted">${num(Pt.total) ? `${fmtN(Pt.active)} active · ${plural(num(Pt.referred), 'lead')} referred, ${fmtN(Pt.referred_won)} won, ${inr(Pt.referral_revenue)} billed` : 'No partners yet. <a href="#/partners">Add one in Partnerships</a>.'}</div></div></div>`);
    return html;
  }

  async function Analytics(tok, parts, q) {
    const st = { range: RANGES.some(r => r[0] === q.range) ? q.range : '30', region: PREGIONS.includes(q.region) ? q.region : '', dim: 'step', w: 600 };
    view().innerHTML = `
      <div class="head"><div><h1>Analytics</h1><p class="muted small">Plain-English view of outreach and sales. Each card title says what it found; tap <span class="info static">i</span> for how a number is worked out.</p></div></div>
      <div class="afilters">
        <div class="seg" role="radiogroup" aria-label="Date range">${RANGES.map(([k, lab]) => `<button type="button" role="radio" data-range="${k}" aria-checked="${k === st.range}" class="${k === st.range ? 'on' : ''}">${lab}</button>`).join('')}</div>
        <label class="rsel"><span class="small muted">Region</span><select id="aRegion" aria-label="Region">${opt(PREGIONS, st.region, 'All regions')}</select></label>
      </div>
      <div id="acards" class="agrid" aria-live="polite"><div class="loading">Loading...</div></div>`;
    let A = null, lt = 0;
    const host = $('#acards');
    const chartW = () => { const c = $('#c-trend'); return c ? c.clientWidth - 34 : 600; };
    const paint = () => { host.innerHTML = analyticsCards(A, st); st.w = chartW(); $('#c-trend [data-trend]').innerHTML = trendChart(A, st.w); };
    const load = async () => {
      const my = ++lt;
      setUrl('#/analytics' + qsOf({ range: st.range === '30' ? '' : st.range, region: st.region }));
      host.classList.add('busy');
      const res = await API.analytics({ days: st.range === 'all' ? null : +st.range, region: st.region || null });
      if (my !== lt || stale(tok)) return;
      A = res; host.classList.remove('busy'); paint();
    };
    $('.afilters .seg').onclick = e => { const b = e.target.closest('button[data-range]'); if (!b || b.dataset.range === st.range) return;
      st.range = b.dataset.range; $$('.afilters .seg button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); load().catch(fail); };
    $('#aRegion').onchange = e => { st.region = e.target.value; load().catch(fail); };
    host.onclick = e => {
      const d = e.target.closest('button[data-dim]');
      if (d && A) { st.dim = d.dataset.dim; $$('#c-break [data-dim]').forEach(x => { const on = x === d; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); });
        $('#c-break [data-break]').innerHTML = breakdownBody(A, st.dim); $('#c-break-t').firstChild.textContent = breakdownTitle(A, st.dim) + ' '; return; }
      const tg = e.target.closest('button[data-ttoggle]');
      if (tg) { const tb = $('#c-trend .ttable'), sv = $('#c-trend .chartbox'); if (!tb) return; const on = tb.hidden; tb.hidden = !on; sv.hidden = on; tg.textContent = on ? 'Show chart' : 'Show table'; return; }
      const tr = e.target.closest('tr[data-lead]'); if (tr) location.hash = '#/lead/' + encodeURIComponent(tr.dataset.lead);
    };
    const onResize = debounce(() => {
      if (stale(tok) || !A || !$('#c-trend')) return;
      const w = chartW(); if (Math.abs(w - st.w) <= 4) return;
      st.w = w; const tbl = $('#c-trend .ttable') && !$('#c-trend .ttable').hidden;
      $('#c-trend [data-trend]').innerHTML = trendChart(A, w);
      if (tbl) { $('#c-trend .ttable').hidden = false; $('#c-trend .chartbox').hidden = true; }
    }, 150);
    window.addEventListener('resize', onResize);
    const unhook = () => { window.removeEventListener('resize', onResize); window.removeEventListener('hashchange', unhook); };
    window.addEventListener('hashchange', unhook);
    await load();
  }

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

  // ------------------------------------------------------------------ light / dark theme (follows the OS; the header button overrides)
  const applyTheme = th => { if (th) document.documentElement.setAttribute('data-theme', th); else document.documentElement.removeAttribute('data-theme'); };
  applyTheme(LS.getItem('anv-crm-theme'));
  const themeBtn = $('#themeBtn');
  if (themeBtn) themeBtn.onclick = () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const dark = cur === 'dark' || (!cur && !!window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    const next = dark ? 'light' : 'dark'; LS.setItem('anv-crm-theme', next); applyTheme(next);
  };

  // ------------------------------------------------------------------ Leads list (server-side paging / search / filters)
  async function Leads(tok, parts, q) {
    const D = await dims(); if (stale(tok)) return;
    const st = { q: q.q || '', region: q.region || '', industry: q.industry || '', stage: q.stage || '', priority: q.priority || '',
      status: q.status || '', mailbox: q.mailbox || '', followup: q.followup || '', sort: q.sort || 'lead_id', dir: q.dir || 'asc', page: +q.page || 0 };
    view().innerHTML = `
      <div class="head"><div><h1>Leads</h1><p class="muted small" id="lcount">&nbsp;</p></div>
        ${st.followup ? '<span class="badge today">Showing follow-ups due / overdue <a href="#/leads">clear</a></span>' : ''}</div>
      <div class="filters" id="lf">
        <input class="q" id="fq" type="search" placeholder="Search company, email, contact or Lead ID" value="${esc(st.q)}" aria-label="Search">
        <select id="f_region" aria-label="Region">${opt(dimValues(D, 'region'), st.region, 'All regions')}</select>
        <select id="f_industry" aria-label="Industry">${opt(dimValues(D, 'industry'), st.industry, 'All industries')}</select>
        <select id="f_stage" aria-label="Stage">${opt(STAGES, st.stage, 'All stages')}</select>
        <select id="f_priority" aria-label="Priority">${opt(PRIORITIES, st.priority, 'All priorities')}</select>
        <select id="f_status" aria-label="Status">${opt(STATUSES, st.status, 'All statuses')}</select>
        <select id="f_mailbox" aria-label="Mailbox">${opt(dimValues(D, 'mailbox'), st.mailbox, 'All mailboxes')}</select>
        <button class="btn" type="button" id="fclear">Clear</button>
      </div>
      <div class="tablewrap"><table><thead><tr id="lhead"></tr></thead><tbody id="lbody"><tr><td class="empty" colspan="9">Loading...</td></tr></tbody></table></div>
      <div class="pager"><span class="small muted" id="lpos"></span><span><button class="btn sm" id="pprev" type="button">Previous</button> <button class="btn sm" id="pnext" type="button">Next</button></span></div>`;
    const COLS = [['lead_id', 'Lead'], ['company', 'Company'], ['industry', 'Industry', 'hide-sm'], ['region', 'Region', 'hide-sm'],
      ['stage', 'Stage'], ['status', 'Status', 'hide-sm'], ['qualification_score', 'Score'], ['next_followup', 'Follow-up', 'hide-sm'], ['emails_sent', 'Sent', 'hide-sm']];
    const head = () => { $('#lhead').innerHTML = COLS.map(([k, l, c]) => `<th class="sort ${c || ''} ${['qualification_score', 'emails_sent'].includes(k) ? 'num' : ''}" data-k="${k}">${l}${st.sort === k ? (st.dir === 'desc' ? ' ▼' : ' ▲') : ''}</th>`).join(''); };
    const sync = () => { const h = '#/leads' + qsOf({ ...st, sort: st.sort === 'lead_id' ? '' : st.sort, dir: st.dir === 'asc' ? '' : st.dir, page: st.page || '' });
      setUrl(h); };
    let lt = 0;
    const load = async () => {
      const my = ++lt; head(); sync();
      const res = await API.listLeads({ q: st.q, filters: { region: st.region, industry: st.industry, stage: st.stage, priority: st.priority,
        status: st.status, mailbox: st.mailbox, followup: st.followup }, sort: st.sort, dir: st.dir, page: st.page, size: PAGE });
      if (my !== lt || stale(tok)) return;
      $('#lcount').textContent = `${fmtN(res.count)} leads match`;
      const from = st.page * PAGE;
      $('#lpos').textContent = res.count ? `${fmtN(from + 1)}-${fmtN(Math.min(from + PAGE, res.count))} of ${fmtN(res.count)}` : '';
      $('#pprev').disabled = st.page === 0; $('#pnext').disabled = from + PAGE >= res.count;
      $('#lbody').innerHTML = res.rows.length ? res.rows.map(l => `<tr class="click" data-lead="${esc(l.lead_id)}">
        <td>${esc(l.lead_id)}${l.first100 ? ' <span class="badge f100" title="First 100: personal outreach">F100</span>' : ''}</td>
        <td>${esc(l.company)}<span class="sub">${esc(l.contact_person || l.email || '')}</span></td>
        <td class="hide-sm">${esc(l.industry || '')}</td><td class="hide-sm">${esc(l.region || '')}<span class="sub">${esc(l.city || '')}</span></td>
        <td>${stageBadge(l.stage)}</td><td class="hide-sm">${esc(l.status || '')}</td>
        <td class="num">${l.priority ? `${l.qualification_score} ${prBadge(l.priority)}` : '<span class="muted small">-</span>'}</td>
        <td class="hide-sm">${fuCell(l.next_followup)}</td><td class="num hide-sm">${l.emails_sent || ''}${l.bounces ? ' <span class="badge lost">bounced</span>' : ''}${l.replies ? ' <span class="badge won">replied</span>' : ''}</td></tr>`).join('')
        : '<tr><td class="empty" colspan="9">No leads match these filters.</td></tr>';
    };
    const reload = () => load().catch(fail);
    $('#fq').addEventListener('input', debounce(e => { st.q = e.target.value.trim(); st.page = 0; reload(); }, 300));
    ['region', 'industry', 'stage', 'priority', 'status', 'mailbox'].forEach(k => $('#f_' + k).addEventListener('change', e => { st[k] = e.target.value; st.page = 0; reload(); }));
    $('#fclear').onclick = () => { location.hash = '#/leads'; };
    $('#pprev').onclick = () => { st.page = Math.max(0, st.page - 1); reload(); };
    $('#pnext').onclick = () => { st.page++; reload(); };
    $('#lhead').onclick = e => { const th = e.target.closest('th[data-k]'); if (!th) return; const k = th.dataset.k;
      if (st.sort === k) st.dir = st.dir === 'asc' ? 'desc' : 'asc'; else { st.sort = k; st.dir = ['qualification_score', 'emails_sent', 'updated_at'].includes(k) ? 'desc' : 'asc'; }
      st.page = 0; reload(); };
    $('#lbody').onclick = e => { const tr = e.target.closest('tr[data-lead]'); if (tr) location.hash = '#/lead/' + encodeURIComponent(tr.dataset.lead); };
    await load();
  }

  // ------------------------------------------------------------------ Lead detail
  async function LeadDetail(tok, parts) {
    const id = parts[1];
    const [l, ev, acts] = await Promise.all([API.getLead(id), API.leadEvents(id), API.activities(id)]);
    if (stale(tok)) return;
    if (!l) { view().innerHTML = `<div class="card empty">Lead ${esc(id)} not found. <a href="#/leads">Back to leads</a></div>`; return; }
    if (!PARTNER_NAMES) PARTNER_NAMES = (await API.partners()).map(p => p.partner_name);
    if (stale(tok)) return;
    const ro = (k, v) => v == null || v === '' ? '' : `<dt>${esc(k)}</dt><dd>${v}</dd>`;
    const repOpts = [...new Set([...REPS, l.assigned_to].filter(Boolean))];
    const field = (k, label, type = 'text', cls = '') => `<label class="${cls}">${label}<input name="${k}" type="${type}" value="${esc(l[k] ?? '')}"></label>`;
    const sel = (k, label, vals, cls = '') => `<label class="${cls}">${label}<select name="${k}">${opt([...new Set([...vals, l[k]].filter(Boolean))], l[k], '-')}</select></label>`;
    const evRows = ev.map(e => `<tr><td>${fmtD(e.event_date)}</td><td>${esc(e.kind)}</td><td>${esc(e.status || '')}${e.delivery && /bounce/i.test(e.delivery) ? ' <span class="badge lost">bounced</span>' : ''}</td>
      <td class="hide-sm">${e.sent_at ? fmtDT(e.sent_at) : e.scheduled_for ? 'for ' + fmtDT(e.scheduled_for) : ''}</td><td class="hide-sm">${esc(e.mailbox || '')}</td><td>${esc(e.detail || '')}</td></tr>`).join('');
    view().innerHTML = `
      <div class="head"><div><a class="small" href="#/leads">&larr; Leads</a><h1>${esc(l.company)}</h1>
        <p class="muted small">${esc(l.lead_id)} · ${esc(l.status || '')} ${l.first100 ? '· <span class="badge f100">First 100 - personal outreach</span>' : ''} · updated ${fmtDT(l.updated_at)} by ${esc(l.updated_by || '')}</p></div>
        <div class="stagebar"><label class="small muted" for="stageSel">Stage</label><select id="stageSel">${opt(STAGES, l.stage)}</select>
          ${l.stage_manual ? `<span class="badge">set by hand</span>${l.system_stage ? `<button class="btn sm ghost" id="stageAuto" type="button" title="Let the outreach status drive the stage again">Back to automatic (${esc(l.system_stage)})</button>` : ''}` : '<span class="badge auto" title="Follows the outreach status until you change it">automatic</span>'}</div></div>
      <div class="detail">
        <div class="grid">
          <form class="card" id="leadForm"><h2>Details <span class="small muted">editable</span></h2>
            <div class="fields">
              ${sel('industry', 'Industry', INDUSTRIES)}${field('sub_industry', 'Sub-industry')}
              ${field('state', 'State')}${sel('lead_source', 'Lead source', SOURCES)}
              ${field('website', 'Website', 'url')}${field('phone', 'Phone / WhatsApp', 'tel')}
              ${field('linkedin_url', 'LinkedIn company URL', 'url')}${field('contact_url', 'Contact profile URL', 'url')}
              ${sel('referred_by', 'Referred by (partner)', PARTNER_NAMES)}${sel('assigned_to', 'Assigned to', repOpts)}
              ${field('next_followup', 'Next follow-up date', 'date')}${field('tags', 'Tags')}
              <label class="full">Possible requirement (hypothesis)<textarea name="requirement">${esc(l.requirement || '')}</textarea></label>
              <label class="full">Proposed Anvaaya solution<textarea name="solution">${esc(l.solution || '')}</textarea></label>
              <label class="full">Notes<textarea name="notes">${esc(l.notes || '')}</textarea></label>
            </div>
            <h2 style="margin-top:1rem">Qualification scores</h2>
            <div class="scores">${SCORES.map(([k, lab]) => `<span>${esc(lab)}</span><select name="${k}" aria-label="${esc(lab)}">${opt([['', '-'], [0, '0'], [1, '1'], [2, '2']], l[k] ?? '')}</select>`).join('')}</div>
            <div class="total"><span class="big" id="scTotal">${scoreOf(l)}</span><span>/ 10</span><span id="scPr">${prBadge(priorityOf(l))}</span>
              ${l.p1_scores ? `<button class="btn sm ghost" type="button" id="useP1" title="Copy the First-100 research scores">Use research scores (${esc(l.p1_score)})</button>` : ''}</div>
            <div class="rowbtns" style="margin-top:1rem"><button class="btn primary" type="submit" id="saveLead">Save changes</button></div>
          </form>
          <section class="card"><h2>Activity log <button class="btn sm" type="button" id="addAct">Add activity</button></h2>
            <div id="actFormHost"></div><div class="acts" id="actList"></div></section>
        </div>
        <div class="grid">
          <section class="card"><h2>Contact and outreach <span class="small muted">from the PC sync</span></h2><dl class="kv">
            ${ro('Contact', esc(l.contact_person))}${ro('Designation', esc(l.designation))}${ro('Email', l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : '')}
            ${ro('Email type', esc(l.email_type))}${ro('Segment', esc(l.segment))}${ro('Sub-segment', esc(l.sub_segment))}${ro('Area', esc(l.area))}
            ${ro('City / region', esc([l.city, l.region].filter(Boolean).join(' / ')))}${ro('Size', esc(l.approx_size))}${ro('Mailbox', esc(l.mailbox))}
            ${ro('Contact status', esc(l.status))}${ro('Tracker status', esc(l.raw_status))}${ro('Emails sent', esc(l.emails_sent))}
            ${ro('Email 1', esc([l.e1_sent_at ? 'sent ' + fmtDT(l.e1_sent_at) : '', !l.e1_sent_at && l.e1_planned ? 'planned ' + fmtD(l.e1_planned) : '', l.e1_state && !l.e1_sent_at ? '(' + l.e1_state + ')' : ''].filter(Boolean).join(' ')))}
            ${ro('Email 2', esc([l.e2_sent_at ? 'sent ' + fmtDT(l.e2_sent_at) : '', !l.e2_sent_at && l.e2_planned ? 'planned ' + fmtD(l.e2_planned) : '', l.e2_state && !l.e2_sent_at ? '(' + l.e2_state + ')' : ''].filter(Boolean).join(' ')))}
            ${ro('Email 3', esc([l.e3_sent_at ? 'sent ' + fmtDT(l.e3_sent_at) : '', !l.e3_sent_at && l.e3_planned ? 'planned ' + fmtD(l.e3_planned) : '', l.e3_state && !l.e3_sent_at ? '(' + l.e3_state + ')' : ''].filter(Boolean).join(' ')))}
            ${ro('Next planned email', fmtD(l.next_planned_email))}${ro('Replies', l.replies ? esc(l.replies) + (l.reply_at ? ' (last ' + fmtD(l.reply_at) + ')' : '') : '')}
            ${ro('Reply summary', esc(l.reply_summary))}${ro('Auto-replies', l.auto_replies ? esc(l.auto_replies) : '')}${ro('Bounces', l.bounces ? esc(l.bounces) + (l.bounced_at ? ' (' + fmtD(l.bounced_at) + ')' : '') : '')}
            ${ro('Research note', esc(l.research_note))}${ro('Tracker log', esc(l.tracker_tag))}
          </dl></section>
          ${l.first100 ? `<section class="card"><h2>First 100 research <span class="badge f100">${esc(l.p1_id || '')}</span></h2><dl class="kv">
            ${ro('Research score', l.p1_score != null ? esc(l.p1_score) + ' / 10 ' + prBadge(l.p1_priority) : '')}${ro('Scores (5)', esc((l.p1_scores || []).join(' · ')))}
            ${ro('Hypothesis', esc(l.p1_requirement))}${ro('Proposed solution', esc(l.p1_solution))}${ro('Status note', esc(l.p1_contact_status))}</dl></section>` : ''}
          <section class="card"><h2>Email history <span class="small muted">${ev.length} events</span></h2>
            ${ev.length ? `<div class="tablewrap"><table><thead><tr><th>Date</th><th>Email</th><th>Status</th><th class="hide-sm">Sent / scheduled</th><th class="hide-sm">Mailbox</th><th>Detail</th></tr></thead><tbody>${evRows}</tbody></table></div>` : '<div class="empty">No email events yet.</div>'}</section>
          <section class="card" id="demoCard" hidden><h2>Demo access <a class="btn sm" href="#/demos">All demos</a></h2><div id="demoList"></div></section>
          <section class="card" id="billCard"><h2>Invoices and quotations <a class="btn sm" href="../billing/">Open billing</a></h2><div id="billList"><div class="empty">Loading...</div></div></section>
        </div>
      </div>`;

    if (API.demoActivity) API.demoActivity().then(R => {
      R = (R || []).filter(r => r.lead_id === l.lead_id); if (stale(tok) || !$('#demoCard') || !R.length) return;
      $('#demoCard').hidden = false;
      $('#demoList').innerHTML = `<div class="tablewrap"><table><thead><tr><th>Demo</th><th>Person</th><th>Access until</th><th>Opened</th><th class="num">Visits</th><th class="num">Time</th><th class="num">Clicks</th></tr></thead><tbody>${R.map((r, i) =>
        `<tr class="click" data-i="${i}"><td>${esc(r.demo)}</td><td>${esc(r.display_name || '')}<span class="sub">${esc(r.email)}</span></td><td>${demoUntil(r)}</td>
         <td>${r.first_open ? fmtDT(r.first_open) + (r.last_seen ? `<span class="sub">last ${fmtDT(r.last_seen)}</span>` : '') : '<span class="badge">Not opened yet</span>'}</td>
         <td class="num">${fmtN(r.visits)}</td><td class="num">${fmtMins(r.active_seconds)}</td><td class="num">${fmtN(r.clicks)}</td></tr>`).join('')}</tbody></table></div>`;
      $('#demoList').onclick = e => { const tr = e.target.closest('tr[data-i]'); if (tr) demoDetail(R[+tr.dataset.i]); };
    }).catch(() => {});
    if (API.billingDocs) API.billingDocs(id).then(B => {
      if (stale(tok) || !$('#billList')) return;
      $('#billList').innerHTML = B.length ? `<div class="tablewrap"><table><thead><tr><th>No.</th><th>Type</th><th>Date</th><th class="num">Total incl. GST</th><th>Status</th></tr></thead><tbody>${B.map(d => `<tr><td>${esc(d.doc_no || '')}</td><td>${d.doc_type === 'inv' ? 'Invoice' : 'Quotation'}</td><td>${fmtD(d.doc_date)}</td><td class="num">${inr(d.amount)}</td><td><span class="badge">${esc(d.status || '')}</span></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No invoices or quotations for this lead yet.</div>';
    }).catch(e => { if ($('#billList')) $('#billList').innerHTML = `<div class="empty">Could not load: ${esc(e.message)}</div>`; });
    else $('#billCard').hidden = true;
    const form = $('#leadForm');
    const liveTotal = () => {
      const tmp = {}; SCORES.forEach(([k]) => { const v = form.elements[k].value; tmp[k] = v === '' ? null : +v; });
      $('#scTotal').textContent = scoreOf(tmp); $('#scPr').innerHTML = prBadge(priorityOf(tmp));
    };
    SCORES.forEach(([k]) => form.elements[k].addEventListener('change', liveTotal));
    if ($('#useP1')) $('#useP1').onclick = () => { SCORES.forEach(([k], i) => { form.elements[k].value = l.p1_scores[i]; }); liveTotal(); toast('Research scores copied - press Save'); };
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const patch = {};
      for (const k of ['industry', 'sub_industry', 'state', 'lead_source', 'website', 'phone', 'linkedin_url', 'contact_url', 'referred_by',
        'assigned_to', 'next_followup', 'tags', 'requirement', 'solution', 'notes']) { const v = form.elements[k].value.trim(); patch[k] = v === '' ? null : v; }
      SCORES.forEach(([k]) => { const v = form.elements[k].value; patch[k] = v === '' ? null : +v; });
      const btn = $('#saveLead'); btn.disabled = true;
      try { await API.updateLead(l.lead_id, patch); toast('Saved'); DIMS = null; route(); }
      catch (err) { fail(err); } finally { btn.disabled = false; }
    });
    $('#stageSel').addEventListener('change', async e => {
      try { await API.updateLead(l.lead_id, { stage: e.target.value }); toast(`Stage: ${e.target.value}`); route(); } catch (err) { fail(err); }
    });
    if ($('#stageAuto')) $('#stageAuto').onclick = async () => {
      try { await API.updateLead(l.lead_id, { stage_manual: false, stage: l.system_stage }); toast('Stage is automatic again'); route(); } catch (err) { fail(err); }
    };
    // activities
    const renderActs = list => {
      $('#actList').innerHTML = list.length ? list.map(a => `<div class="act" data-id="${esc(a.activity_id)}">
        <div class="meta"><span>${fmtD(a.activity_date)} · ${esc(a.channel)}${a.assigned_to ? ' · ' + esc(a.assigned_to) : ''}${a.origin === 'sync' ? ' · from PC' : ''}</span>
          <span class="tools"><button class="btn sm ghost" data-act="edit" type="button">Edit</button><button class="btn sm ghost danger" data-act="del" type="button">Delete</button></span></div>
        <div>${esc(a.summary)}</div>${a.response ? `<div class="small"><b>Response:</b> ${esc(a.response)}</div>` : ''}
        ${a.next_action || a.followup_date ? `<div class="small muted">Next: ${esc(a.next_action || '')} ${a.followup_date ? '(' + fmtD(a.followup_date) + ')' : ''}</div>` : ''}</div>`).join('')
        : '<div class="empty">No activities yet.</div>';
    };
    let ACTS = acts; renderActs(ACTS);
    const actForm = a => {
      a = a || { activity_date: todayIST(), channel: 'Email', assigned_to: ME.display_name };
      $('#actFormHost').innerHTML = `<form class="actform card" id="actForm">
        <label>Date<input name="activity_date" type="date" required value="${esc(a.activity_date || '')}"></label>
        <label>Channel<select name="channel">${opt(CHANNELS, a.channel)}</select></label>
        <label class="full">What was done<input name="summary" required value="${esc(a.summary || '')}"></label>
        <label class="full">Their response<input name="response" value="${esc(a.response || '')}"></label>
        <label>Next action<input name="next_action" value="${esc(a.next_action || '')}"></label>
        <label>Follow-up date<input name="followup_date" type="date" value="${esc(a.followup_date || '')}"></label>
        <label>Assigned to<select name="assigned_to">${opt([...new Set([...REPS, a.assigned_to].filter(Boolean))], a.assigned_to, '-')}</select></label>
        <label class="small" style="align-self:end;display:flex;gap:.4rem;align-items:center"><input type="checkbox" name="setfu" checked style="width:auto"> Also set lead's next follow-up</label>
        <div class="rowbtns full"><button class="btn" type="button" id="actCancel">Cancel</button><button class="btn primary" type="submit">${a.activity_id ? 'Update' : 'Add'} activity</button></div></form>`;
      const f = $('#actForm');
      $('#actCancel').onclick = () => { $('#actFormHost').innerHTML = ''; };
      f.elements.summary.focus();
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const row = { lead_id: l.lead_id };
        if (a.activity_id) row.activity_id = a.activity_id;
        for (const k of ['activity_date', 'channel', 'summary', 'response', 'next_action', 'followup_date', 'assigned_to']) { const v = f.elements[k].value.trim(); row[k] = v === '' ? null : v; }
        try {
          await API.saveActivity(row);
          if (f.elements.setfu.checked && row.followup_date) await API.updateLead(l.lead_id, { next_followup: row.followup_date });
          toast(a.activity_id ? 'Activity updated' : 'Activity added');
          $('#actFormHost').innerHTML = ''; ACTS = await API.activities(l.lead_id); renderActs(ACTS);
          if (f.elements.setfu.checked && row.followup_date) form.elements.next_followup.value = row.followup_date;
        } catch (err) { fail(err); }
      });
    };
    $('#addAct').onclick = () => actForm();
    $('#actList').onclick = async e => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      const id2 = b.closest('.act').dataset.id, a = ACTS.find(x => x.activity_id === id2);
      if (b.dataset.act === 'edit') actForm(a);
      else if (await askConfirm('Delete this activity?')) { try { await API.deleteActivity(id2); ACTS = ACTS.filter(x => x.activity_id !== id2); renderActs(ACTS); toast('Deleted'); } catch (err) { fail(err); } }
    };
  }

  // ------------------------------------------------------------------ Pipeline board (kanban, drag to move)
  async function Pipeline(tok, parts, q) {
    const LIM = 25;
    const st = { q: q.q || '', first100: q.first100 || '', assigned_to: q.assigned_to || '', hide: q.hide == null ? '1' : q.hide };
    view().innerHTML = `
      <div class="head"><div><h1>Pipeline</h1><p class="muted small">Drag a card to another stage (or use the stage menu on the card). Top ${LIM} per stage by score.</p></div></div>
      <div class="filters" style="grid-template-columns:2fr 1fr 1fr 1fr">
        <input class="q" id="pq" type="search" placeholder="Search company, email or Lead ID" value="${esc(st.q)}" aria-label="Search">
        <select id="pa" aria-label="Owner">${opt(REPS, st.assigned_to, 'All owners')}</select>
        <select id="pf" aria-label="First 100">${opt([['1', 'First 100 only']], st.first100, 'All leads')}</select>
        <select id="ph" aria-label="Lanes">${opt([['1', 'Hide New / Researched lanes'], ['0', 'Show all 12 lanes']], st.hide)}</select>
      </div>
      <div class="board" id="board"></div>`;
    let bt = 0;
    const lanes = () => st.hide === '1' ? STAGES.filter(s => !['New', 'Researched'].includes(s)) : STAGES;
    const card = l => `<div class="cardl" draggable="true" data-id="${esc(l.lead_id)}" data-stage="${esc(l.stage)}">
      <div class="c" title="${esc(l.company)}">${esc(l.company)}</div>
      <div class="m"><span class="small muted">${esc(l.lead_id)}</span>${l.priority ? prBadge(l.priority) : ''}${l.first100 ? '<span class="badge f100">F100</span>' : ''}${l.next_followup ? fuCell(l.next_followup) : ''}</div>
      <select aria-label="Move to stage" data-move>${opt(STAGES, l.stage)}</select></div>`;
    const load = async () => {
      const my = ++bt;
      setUrl('#/pipeline' + qsOf({ ...st, hide: st.hide === '1' ? '' : st.hide }));
      const base = { q: st.q, filters: { first100: st.first100 === '1', assigned_to: st.assigned_to } };
      const cols = await Promise.all(lanes().map(s => API.listLeads({ ...base, filters: { ...base.filters, stage: s }, sort: 'qualification_score', dir: 'desc', size: LIM })));
      if (my !== bt || stale(tok)) return;
      $('#board').innerHTML = lanes().map((s, i) => `<section class="lane" data-stage="${esc(s)}" aria-label="${esc(s)}"><h3>${esc(s)} <span>${fmtN(cols[i].count)}</span></h3>
        ${cols[i].rows.map(card).join('')}${cols[i].count > LIM ? `<a class="more" href="#/leads${qsOf({ stage: s, q: st.q })}">+ ${fmtN(cols[i].count - LIM)} more in Leads</a>` : ''}</section>`).join('');
    };
    const move = async (id, stage) => {
      try { await API.updateLead(id, { stage }); toast(`${id} moved to ${stage}`); DIMS = null; await load(); } catch (e) { fail(e); load(); }
    };
    const b = $('#board');
    b.addEventListener('dragstart', e => { const c = e.target.closest('.cardl'); if (!c) return; e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); });
    b.addEventListener('dragend', e => { const c = e.target.closest('.cardl'); if (c) c.classList.remove('dragging'); $$('.lane.over').forEach(x => x.classList.remove('over')); });
    b.addEventListener('dragover', e => { const ln = e.target.closest('.lane'); if (!ln) return; e.preventDefault(); $$('.lane.over').forEach(x => x !== ln && x.classList.remove('over')); ln.classList.add('over'); });
    b.addEventListener('drop', e => {
      const ln = e.target.closest('.lane'); if (!ln) return; e.preventDefault(); ln.classList.remove('over');
      const id = e.dataTransfer.getData('text/plain'), c = b.querySelector(`.cardl[data-id="${CSS.escape(id)}"]`);
      if (id && c && c.dataset.stage !== ln.dataset.stage) { ln.appendChild(c); move(id, ln.dataset.stage); }
    });
    b.addEventListener('change', e => { if (e.target.matches('select[data-move]')) move(e.target.closest('.cardl').dataset.id, e.target.value); });
    b.addEventListener('click', e => { if (e.target.closest('select,a')) return; const c = e.target.closest('.cardl'); if (c) location.hash = '#/lead/' + encodeURIComponent(c.dataset.id); });
    $('#pq').addEventListener('input', debounce(e => { st.q = e.target.value.trim(); load().catch(fail); }, 300));
    $('#pa').onchange = e => { st.assigned_to = e.target.value; load().catch(fail); };
    $('#pf').onchange = e => { st.first100 = e.target.value; load().catch(fail); };
    $('#ph').onchange = e => { st.hide = e.target.value; load().catch(fail); };
    await load();
  }

  // ------------------------------------------------------------------ First 100
  async function First100(tok) {
    const res = await API.listLeads({ filters: { first100: true }, sort: 'p1_id', size: 500 });
    const sc = await API.stageCounts({ filters: { first100: true } });
    if (stale(tok)) return;
    const R = res.rows;
    view().innerHTML = `
      <div class="head"><div><h1>First 100 prospects</h1><p class="muted small">${fmtN(res.count)} leads on personal outreach. Keep them out of bulk sends; work them one by one.</p></div></div>
      <div class="kpis">${sc.filter(x => x.n).map(x => `<div class="kpi"><div class="v">${fmtN(x.n)}</div><div class="l">${esc(x.stage)}</div></div>`).join('')}
        <div class="kpi"><div class="v">${R.filter(l => l.p1_priority === 'High').length}</div><div class="l">High (research)</div></div>
        <div class="kpi"><div class="v">${R.filter(l => l.replies).length}</div><div class="l">Replied</div></div></div>
      <div class="tablewrap"><table><thead><tr><th>#</th><th>Company</th><th class="hide-sm">Industry / city</th><th class="num">Research</th><th class="num">Current</th><th>Stage</th><th class="hide-sm">Status</th><th class="hide-sm">Follow-up</th><th class="hide-sm">Owner</th></tr></thead>
      <tbody id="fbody">${R.map(l => `<tr class="click" data-lead="${esc(l.lead_id)}"><td>${esc(l.p1_id || '')}<span class="sub">${esc(l.lead_id)}</span></td>
        <td>${esc(l.company)}<span class="sub">${esc(l.contact_person || l.email || '')}</span></td><td class="hide-sm">${esc(l.industry || '')}<span class="sub">${esc(l.city || '')}</span></td>
        <td class="num">${l.p1_score ?? ''} ${l.p1_priority ? prBadge(l.p1_priority) : ''}</td><td class="num">${l.priority ? l.qualification_score + ' ' + prBadge(l.priority) : '-'}</td>
        <td>${stageBadge(l.stage)}</td><td class="hide-sm">${esc(l.status || '')}</td><td class="hide-sm">${fuCell(l.next_followup)}</td><td class="hide-sm">${esc(l.assigned_to || '')}</td></tr>`).join('') ||
        '<tr><td class="empty" colspan="9">No First-100 leads yet.</td></tr>'}</tbody></table></div>`;
    $('#fbody').onclick = e => { const tr = e.target.closest('tr[data-lead]'); if (tr) location.hash = '#/lead/' + encodeURIComponent(tr.dataset.lead); };
  }

  // ------------------------------------------------------------------ modal helper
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
    f.addEventListener('submit', async e => { e.preventDefault(); try { await onSave(f); close(); } catch (err) { fail(err); } });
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
