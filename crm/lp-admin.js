/* Anvaaya CRM extension: Launch + Partners console.
   Lives INSIDE the existing CRM app: same page, same sign-in, no separate admin site and no separate credentials.
   Shown only to the Super Admin (the database decides: lp_me().is_super). Hiding the tab is a convenience only;
   every read is filtered by row-level security and every change goes through an lp_admin_* database function
   that checks the caller again and writes the audit log.
   The CRM calls window.CRM_EXT_INIT(ctx) once after sign-in (small hooks in the CRM page).
   Every value from the data is HTML-escaped before it is put on the page. */
(() => {
  'use strict';
  const TABS = [['enquiries', 'Enquiries'], ['discovery', 'Discovery sessions'], ['applications', 'Partner applications'], ['leads', 'Partner leads'],
    ['orders', 'Orders and payments'], ['commissions', 'Commissions'], ['mail', 'Automatic emails'], ['audit', 'Audit log']];
  // automatic emails (migration 008): how a template name reads on the screen
  const MAIL_TPL = { autoreply_launch: 'Enquiry received (Launch)', autoreply_partners: 'Enquiry received (Partners)', autoreply_discovery: 'Discovery request received',
    notice_enquiry: 'Notice to us: new enquiry', password_reset: 'Password reset link', invitation_launch: 'Invitation (Launch)', invitation_partner: 'Invitation (Partners)' };
  // exactly the statuses the database function lp_admin_set_partner_lead_status accepts (approval has its own button)
  const LEAD_STATUS = ['under_review', 'duplicate', 'contacted', 'qualified', 'demo_scheduled', 'proposal_sent', 'negotiation', 'won', 'lost', 'disqualified'];
  const GST_RATE = 18;
  const REC_KIND = { clawback: 'Commission to recover', clawback_reduced: 'Recovery reduced', set_off: 'Set off against a payout', repaid: 'Repaid by the partner', written_off: 'Written off', returned: 'Paid back to the partner', write_off_cancelled: 'Write-off cancelled' };
  const r2 = v => Math.round(Number(v) * 100) / 100;
  // preview only: the address typed on the CRM sign-in form is kept for this tab, so the audit log names who acted (the live CRM takes it from the sign-in itself)
  document.addEventListener('submit', e => { try { if (window.CRM_CONFIG && window.CRM_CONFIG.MOCK && e.target && e.target.id === 'loginForm') { const v = String((document.getElementById('loginEmail') || {}).value || '').trim().toLowerCase();
    if (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(v)) sessionStorage.setItem('lpPreviewActor', v); } } catch (x) { /* no storage */ } }, true);
  const METHODS = [['bank_transfer', 'Bank transfer'], ['upi', 'UPI'], ['other', 'Other']];
  const CATS = ['referral', 'sales', 'implementation', 'strategic'];
  // discovery sessions (migration 007): the outcomes the database accepts, and how a list of preferred slots reads (India time)
  const DS_OUTCOME = [['wants_to_proceed', 'Wants to proceed'], ['thinking_it_over', 'Thinking it over'], ['not_now', 'Not now'], ['not_a_fit', 'Not a fit']];
  const DS_WIN = { morning: '10:00 to 13:00', afternoon: '14:00 to 17:00', evening: '18:00 to 21:00' };
  const dsSlot = x => { const d = new Date(x.date + 'T00:00:00Z'); return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] + ' ' + String(d.getUTCDate()).padStart(2, '0') + '-' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + '-' + d.getUTCFullYear() + ', ' + x.window + ' (' + (DS_WIN[x.window] || '') + ')'; };
  // a date and a time typed as India time -> the instant; and an instant -> India date / time for the form
  const istToIso = (date, time) => new Date(Date.parse(date + 'T' + time + ':00Z') - 5.5 * 3600e3).toISOString();
  const isoToIst = iso => new Date(new Date(iso).getTime() + 5.5 * 3600e3).toISOString();
  const istDT = iso => { const s = isoToIst(iso), m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+s.slice(5, 7) - 1]; return s.slice(8, 10) + '-' + m + '-' + s.slice(0, 4) + ' ' + s.slice(11, 16); };
  const words = s => String(s == null ? '' : s).replace(/_/g, ' ');
  const must = r => { if (r.error) throw new Error(r.error.message || 'Request failed'); return r.data; };
  const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  // the refund rule, for Launch orders only: cancelling within one month of the payment gives back 80% of the amount paid. The date is information only.
  // A sale made through a partner follows its own agreement: it can be closed as cancelled only when all the money received was returned.
  const CANCEL_SHARE = 0.8;
  const isLaunch = o => o.kind === 'launch_package';
  const minRefund = (got, o) => isLaunch(o) ? Math.round(got * CANCEL_SHARE * 100 + 1e-6) / 100 : got;
  const monthAfter = d => { const [y, m, day] = String(d).slice(0, 10).split('-').map(Number), last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m, Math.min(day, last))).toISOString().slice(0, 10); };

  // ------------------------------------------------------------------ data: live (Supabase, row-level security)
  function Live(sb) {
    const rpc = async (fn, args) => must(await sb.rpc(fn, args));
    const people = async ids => {
      ids = [...new Set(ids.filter(Boolean))];
      if (!ids.length) return {};
      const rows = must(await sb.from('lp_user_profiles').select('user_id,full_name,email').in('user_id', ids));
      return Object.fromEntries(rows.map(r => [r.user_id, r]));
    };
    return {
      me: () => rpc('lp_me'),
      enquiries: async () => { const [e, d] = await Promise.all([sb.from('lp_enquiries').select('*').order('created_at', { ascending: false }).limit(300), sb.from('lp_discovery_sessions').select('enquiry_id,ref').not('enquiry_id', 'is', null)]);
        const D = Object.fromEntries(must(d).map(x => [x.enquiry_id, x.ref])); return must(e).map(x => ({ ...x, session: D[x.id] || null })); },
      todo: () => rpc('lp_admin_todo'),
      enquiryHandled: (id, yes) => rpc('lp_admin_enquiry_handled', { p_id: id, p_handled: yes }),
      discovery: async () => must(await sb.from('lp_discovery_sessions').select('id,ref,enquiry_id,crm_lead_id,full_name,email,phone,business,city,call_type,slots,visitor_tz,topic,status,confirmed_at,notes,outcome,reply_sent_at,reply_skipped,created_at').order('created_at', { ascending: false }).limit(300)),
      discoveryUpdate: (id, status, when, outcome, notes, reason) => rpc('lp_admin_discovery_update', { p_id: id, p_status: status || null, p_when: when || null, p_outcome: outcome || null, p_notes: notes || null, p_reason: reason || null }),
      applications: async () => {
        const a = must(await sb.from('lp_partner_applications').select('*').order('created_at', { ascending: false }).limit(300));
        const P = await people(a.map(x => x.user_id));
        return a.map(x => ({ ...x, person: P[x.user_id] || {} }));
      },
      leads: async () => {
        const [l, i, acc] = await Promise.all([
          sb.from('lp_partner_leads').select('*').order('created_at', { ascending: false }).limit(300),
          sb.from('lp_partner_lead_internal').select('*'),
          sb.from('lp_partner_accounts').select('user_id,partner_code,category,status')]);
        const L = must(l), I = Object.fromEntries(must(i).map(x => [x.lead_id, x])), A = Object.fromEntries(must(acc).map(x => [x.user_id, x]));
        const P = await people(L.map(x => x.partner_user_id));
        return L.map(x => ({ ...x, internal: I[x.id] || {}, partner: { ...(P[x.partner_user_id] || {}), ...(A[x.partner_user_id] || {}) } }));
      },
      orders: async () => {
        const [o, p] = await Promise.all([sb.from('lp_orders').select('*').order('created_at', { ascending: false }).limit(300),
          sb.from('lp_payments').select('*').order('received_on', { ascending: false })]);
        const O = must(o), Pm = must(p), P = await people(O.map(x => x.customer_user_id));
        return O.map(x => ({ ...x, customer: P[x.customer_user_id] || {}, payments: Pm.filter(y => y.order_id === x.id) }));
      },
      commissions: async () => {
        const [c, o, acc, po, ru, rc] = await Promise.all([sb.from('lp_commissions').select('*').order('created_at', { ascending: false }).limit(300),
          sb.from('lp_orders').select('id,order_no,status,amount_total'), sb.from('lp_partner_accounts').select('user_id,partner_code,category'),
          sb.from('lp_commission_payouts').select('*').order('paid_on', { ascending: false }), sb.from('lp_commission_rules').select('id,rate_min,rate_max'),
          sb.from('lp_commission_recoveries').select('*').order('created_at', { ascending: false }).limit(500)]);
        const C = must(c), O = Object.fromEntries(must(o).map(x => [x.id, x])), A = Object.fromEntries(must(acc).map(x => [x.user_id, x])), R = Object.fromEntries(must(ru).map(x => [x.id, x]));
        const Y = must(po), X = must(rc), P = await people([...C.map(x => x.partner_user_id), ...Y.map(y => y.partner_user_id), ...X.map(x => x.partner_user_id)]);
        const who = uid => ({ ...(P[uid] || {}), ...(A[uid] || {}) }), YR = Object.fromEntries(Y.map(y => [y.id, y.payment_reference]));
        return { rows: C.map(x => ({ ...x, order: O[x.order_id] || {}, partner: who(x.partner_user_id), rule: R[x.rule_id] || null })), payouts: Y.map(y => ({ ...y, partner: who(y.partner_user_id) })),
          recoveries: X.map(x => ({ ...x, at: x.created_at, order_no: (O[x.order_id] || {}).order_no || '', reference: x.reference || YR[x.payout_id] || '', partner: who(x.partner_user_id) })) };
      },
      audit: async () => must(await sb.from('lp_audit_log').select('*').order('id', { ascending: false }).limit(300)),
      mail: async () => must(await sb.from('lp_mail_log').select('id,ref,template,template_version,to_email,from_email,reply_to,subject,vertical,about_ref,crm_lead_id,state,skip_reason,error,attempts,sent_by,claimed_at,sent_at,failed_at,created_at').order('created_at', { ascending: false }).limit(300)),
      createInvite: (email, name, enquiry, days, kind) => rpc('lp_admin_create_invite', { p_email: email, p_full_name: name, p_kind: kind === 'partner' ? 'partner' : 'launch', p_enquiry: enquiry || null, p_days: days }),
      reviewApplication: (id, decision, category, reason) => rpc('lp_admin_review_application', { p_id: id, p_decision: decision, p_category: category || null, p_reason: reason || null }),
      approveLead: (id, days, override, reason) => rpc('lp_admin_approve_partner_lead', { p_id: id, p_days: days, p_override: !!override, p_reason: reason || null }),
      setLeadStatus: (id, status, note) => rpc('lp_admin_set_partner_lead_status', { p_id: id, p_status: status, p_note: note || null }),
      createPartnerOrder: (lead, taxable, tax, pass, rate, doc, ref, additional) => rpc('lp_admin_create_partner_order', { p_partner_lead: lead, p_taxable: taxable, p_tax: tax, p_passthrough: pass, p_rate_pct: rate, p_billing_document: doc || null, p_reference: ref, p_additional: !!additional }),
      recordPayment: (order, amount, on, method, ref, note) => rpc('lp_admin_record_payment', { p_order: order, p_amount: amount, p_received_on: on, p_method: method, p_reference: ref, p_note: note || null }),
      reversePayment: (id, reason) => rpc('lp_admin_reverse_payment', { p_payment: id, p_reason: reason }),
      flagOrder: (order, status, refunded, disputed, reason) => rpc('lp_admin_flag_order', { p_order: order, p_status: status || null, p_refunded: refunded, p_disputed: disputed, p_reason: reason }),
      approveCommission: id => rpc('lp_admin_approve_commission', { p_id: id }),
      adjustCommission: (id, rate, reason) => rpc('lp_admin_adjust_commission', { p_id: id, p_rate_pct: rate, p_reason: reason }),
      recordPayout: (partner, ids, on, ref, tds) => rpc('lp_admin_record_payout', { p_partner: partner, p_commissions: ids, p_paid_on: on, p_reference: ref, p_tds: tds || 0 }),
      recordRecovery: (partner, kind, amount, ref, reason) => rpc('lp_admin_record_recovery', { p_partner: partner, p_kind: kind, p_amount: amount, p_reference: ref || null, p_reason: reason })
    };
  }

  // ------------------------------------------------------------------ data: preview (invented sample kept in this browser; shared with the customer and partner preview pages)
  // Launch + Partners screens are light only: while one is open the page is held in the light theme and the theme button is hidden;
  // leaving the section gives the CRM its own setting back. (The CRM's other screens are not changed by this file.)
  const lightOnly = () => { const on = /^#\/lp(\/|$)/.test(location.hash), h = document.documentElement, b = document.getElementById('themeBtn');
    if (on) { if (h.getAttribute('data-theme') !== 'light') { if (!('lpPrev' in h.dataset)) h.dataset.lpPrev = h.getAttribute('data-theme') || ''; h.setAttribute('data-theme', 'light'); } if (b) b.hidden = true; }
    else { if ('lpPrev' in h.dataset) { const was = h.dataset.lpPrev; delete h.dataset.lpPrev; if (was) h.setAttribute('data-theme', was); else h.removeAttribute('data-theme'); } if (b) b.hidden = false; } };
  window.addEventListener('hashchange', lightOnly);
  const loadStore = async () => { for (const src of ['mock/lp-preview-store.js', '/lp-assets/lp-preview-store.js']) { if (window.LP_STORE) break;
    await new Promise(ok => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ok; document.head.appendChild(s); }); }
    if (!window.LP_STORE) throw new Error('preview data file not found'); };
  function Mock(actor) {
    const S = window.LP_STORE; let D = S.load();
    const save = () => S.save(D);
    const log = (action, entity, id, reason, before, after) => S.audit(D, actor, action, entity, id, reason, before, after);
    const wait = v => new Promise(ok => setTimeout(() => ok(v === undefined ? v : JSON.parse(JSON.stringify(v))), 30));
    const need = (ok, msg) => { if (!ok) throw new Error(msg); };
    const partner = uid => Object.assign({}, S.person(D, uid), D.partners[uid] ? { partner_code: D.partners[uid].code, category: D.partners[uid].category, status: D.partners[uid].status } : {});
    const api = {
      me: () => { let rep = false; try { rep = localStorage.getItem('lpMockRole') === 'rep'; } catch (e) { /* no storage */ } return wait({ is_super: !rep, is_staff: !rep }); },   // preview: lpMockRole=rep shows what a rep sees
      enquiries: () => wait(D.enquiries.map(e => Object.assign({}, e, { session: ((D.discovery || []).find(d => d.enquiry_id === e.id) || {}).ref || null }))),
      todo: () => wait({ enquiries: D.enquiries.filter(e => !e.handled_at && !(D.discovery || []).some(d => d.enquiry_id === e.id)).length, discovery: (D.discovery || []).filter(d => d.status === 'requested').length,
        applications: D.applications.filter(a => ['submitted', 'under_review'].includes(a.status)).length, leads: D.leads.filter(l => ['submitted', 'under_review'].includes(l.status)).length }),
      enquiryHandled: async (id, yes) => { const e = D.enquiries.find(x => x.id === id); need(e, 'enquiry not found'); if (!!e.handled_at === yes) return; e.handled_at = yes ? new Date().toISOString() : null; e.handled_by = yes ? actor : null;
        log('enquiry.' + (yes ? 'answered' : 'reopened'), 'lp_enquiries', id, null, { answered: !yes }, { answered: yes, ref: e.ref }); save(); },
      discovery: () => wait(D.discovery || []),
      // the same rules as the database function lp_admin_discovery_update
      discoveryUpdate: async (id, status, when, outcome, notes, reason) => { const d = (D.discovery || []).find(x => x.id === id); need(d, 'discovery session not found'); notes = (notes || '').trim();
        need(status || notes, 'nothing to change'); need(notes.length <= 4000, 'notes are too long (4,000 characters at most)');
        const b = { status: d.status, confirmed_at: d.confirmed_at, outcome: d.outcome }, now = Date.now();
        if (status) { need(!['held', 'cancelled'].includes(d.status), `this session is closed (${words(d.status)}) and cannot be changed`);
          if (status === 'confirmed') { need(when, 'a confirmed session needs its date and time'); const t = Date.parse(when); need(t > now, 'the confirmed time must be in the future'); need(t <= now + 90 * 864e5, 'the confirmed time is more than 90 days ahead'); d.confirmed_at = new Date(t).toISOString(); }
          else if (status === 'held' || status === 'no_show') { need(d.status === 'confirmed', 'only a confirmed session can be marked held or no-show'); need(Date.parse(d.confirmed_at) <= now, 'the confirmed time has not come yet');
            if (status === 'held') { need(DS_OUTCOME.some(o => o[0] === outcome), 'a held session needs an outcome'); d.outcome = outcome; } }
          else if (status === 'cancelled') need((reason || '').trim().length >= 5, 'a reason is required to cancel');
          else need(false, 'unknown status');
          d.status = status; }
        if (notes) d.notes = notes;
        log('discovery.' + (status || 'notes'), 'lp_discovery_sessions', id, reason, b, { status: d.status, confirmed_at: d.confirmed_at, outcome: status === 'held' ? outcome : undefined, notes_changed: !!notes }); save(); },
      applications: () => wait(D.applications.map(a => Object.assign({}, a, { person: S.person(D, a.user_id) }))),
      leads: () => wait(D.leads.map(l => Object.assign({}, l, { partner: partner(l.partner_user_id) }))),
      orders: () => wait(D.orders.map(o => Object.assign({}, o, { customer: o.customer_user_id ? S.person(D, o.customer_user_id) : {}, lead: D.leads.find(l => l.id === o.partner_lead_id) || null }))),
      commissions: () => wait({ rows: D.commissions.map(c => { const R = S.RATES[(D.partners[c.partner_user_id] || {}).category]; return Object.assign({}, c, { order: D.orders.find(o => o.id === c.order_id) || {}, partner: partner(c.partner_user_id), rule: R ? { rate_min: R[0], rate_max: R[1] } : null }); }),
        payouts: D.payouts.map(y => Object.assign({}, y, { partner: partner(y.partner_user_id) })), recoveries: (D.recoveries || []).slice().reverse().map(x => Object.assign({}, x, { partner: partner(x.partner_user_id) })) }),
      audit: () => wait(D.audit),
      mail: () => wait(D.mail || []),
      createInvite: async (email, name, enquiry, days, kind) => { email = String(email).trim().toLowerCase(); need(days >= 1 && days <= 60, 'link life out of range (1 to 60 days)'); const existing = !!D.users[email];        // a person who already has a login (a demo login, say) can be invited: the link asks for their own password
        Object.keys(D.invites).forEach(t => { if (D.invites[t].email === email && !D.invites[t].used) delete D.invites[t]; });          // an earlier unused link stops working
        const token = Array.from({ length: 64 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
        D.invites[token] = { email, name, kind: kind === 'partner' ? 'partner' : 'launch', used: false, expires: new Date(Date.now() + days * 864e5).toISOString().slice(0, 10) };
        log('invite.create', 'lp_invites', enquiry, null, null, { email, kind: kind === 'partner' ? 'partner' : 'launch', days, existing_login: existing }); save(); return wait({ invite_id: 'i' + Date.now(), token, expires_days: days, existing_login: existing }); },
      reviewApplication: async (id, decision, category, reason) => { const a = D.applications.find(x => x.id === id);
        need(a && ['submitted', 'under_review'].includes(a.status), 'already decided'); need(decision === 'approve' || (reason || '').trim().length >= 5, 'a reason is required to reject');
        const b = { status: a.status }; a.status = decision === 'approve' ? 'approved' : 'rejected'; a.rejection_reason = decision === 'approve' ? null : reason; if (category) a.category_requested = category; a.reviewed_at = new Date().toISOString();
        if (decision === 'approve') D.partners[a.user_id] = { code: 'AP-' + String(++D.partnerSeq).padStart(4, '0'), category: a.category_requested, status: 'pending_agreement' };
        log('partner.application.' + decision, 'lp_partner_applications', id, reason, b, { status: a.status, partner_code: decision === 'approve' ? D.partners[a.user_id].code : null }); save(); },
      approveLead: async (id, days, override, reason) => { const l = D.leads.find(x => x.id === id);
        need(l && ['submitted', 'under_review'].includes(l.status), 'this lead cannot be approved from its current status');
        if (l.internal && l.internal.protected_by_other) { need(override, 'another partner is protected on this business: approval is refused unless you choose Override'); need((reason || '').trim().length >= 5, 'a reason is required for the override'); }
        const b = { status: l.status }; l.status = 'approved'; l.crm_lead_id = 'PR-' + String(++D.prSeq).padStart(6, '0');
        l.protected_until = new Date(Date.now() + (days == null ? 90 : days) * 864e5).toISOString().slice(0, 10); log('partner.lead.approve', 'lp_partner_leads', id, reason, b, { status: 'approved', crm_lead_id: l.crm_lead_id, protected_until: l.protected_until }); save(); },
      setLeadStatus: async (id, status, note) => { const l = D.leads.find(x => x.id === id); need(S.LEAD_STATUS.includes(status), 'unknown status'); need(l.crm_lead_id || ['under_review', 'duplicate', 'disqualified'].includes(status), 'approve the lead first');
        const b = { status: l.status }; l.status = status; l.status_note = (note || '').trim() || null; log('partner.lead.status', 'lp_partner_leads', id, note, b, { status }); save(); },
      createPartnerOrder: async (lead, taxable, tax, pass, rate, doc, ref, additional) => { const l = D.leads.find(x => x.id === lead); need(l && l.crm_lead_id, 'approve the lead first'); need(taxable > 0, 'a deal must have a value above zero'); need(pass >= 0 && pass <= taxable, 'pass-through cannot exceed the taxable value');
        ref = String(ref || '').replace(/\s+/g, ' ').trim(); need(ref.length >= 3 && ref.length <= 60, 'an invoice or agreement reference (3 to 60 characters) is required for a deal');
        need(!D.orders.some(x => x.kind === 'partner_deal' && String(x.deal_reference || '').toLowerCase() === ref.toLowerCase()), `a deal with the reference ${ref} is already recorded`);
        const open = D.orders.find(x => x.kind === 'partner_deal' && x.partner_lead_id === lead && !['cancelled', 'refunded'].includes(x.status));
        need(!open || additional, `this lead already has a deal (${open ? open.order_no : ''}). Confirm that this is an additional sale to the same customer to record another`);
        need([0, S.GST].some(g => Math.abs(tax - S.r2(taxable * g / 100)) <= 1), `the GST amount must be ${S.GST}% of the taxable value, or zero for a sale with no GST`);
        const cat = (D.partners[l.partner_user_id] || {}).category, R = S.RATES[cat]; need(R, 'no commission rule is in force for this partner'); const r = rate == null ? R[2] : rate; need(r >= R[0] && r <= R[1], `the rate must be between ${R[0]} and ${R[1]} for this partner category`);
        const o = { id: 'o' + (++D.orderSeq), order_no: 'LO-' + String(D.orderSeq).padStart(6, '0'), kind: 'partner_deal', customer_user_id: null, package_code: null, partner_lead_id: lead, deal_reference: ref, amount_taxable: taxable, amount_tax: tax, amount_total: S.r2(taxable + tax), passthrough_amount: pass, refunded_amount: 0, refunded_gross: 0, disputed_amount: 0, status: 'invoiced', items: [{ description: l.interested_service || 'Partner deal' }], payments: [], created_at: new Date().toISOString() };
        D.orders.unshift(o); if (!['won'].includes(l.status)) l.status = 'won';
        D.commissions.unshift({ id: 'c' + (++D.seq), partner_user_id: l.partner_user_id, order_id: o.id, lead_id: l.id, eligible_amount: S.eligible(o), rate_pct: r, amount: S.r2(S.eligible(o) * r / 100), status: 'awaiting_customer_payment', transaction_date: S.today(), approved_at: null, paid_on: null, payment_reference: null });
        log('order.partner_deal', 'lp_orders', o.id, null, null, { order_no: o.order_no, reference: ref, taxable, tax, passthrough: pass, rate_pct: r, additional: !!additional }); save(); },
      recordPayment: async (order, amount, on, method, ref) => { const o = D.orders.find(x => x.id === order); need(!['cancelled', 'refunded'].includes(o.status), 'this order is closed');
        need(amount > 0, 'the amount must be more than zero'); need(S.received(o) + amount <= o.amount_total + 0.001, 'receipts would exceed the order total'); need(on <= S.today(), 'the date cannot be in the future');
        need(on >= new Date(new Date(o.created_at).getTime() + 5.5 * 3600e3 - 30 * 864e5).toISOString().slice(0, 10), 'the date is more than 30 days before the order was recorded');
        need(!D.orders.some(x => x.payments.some(p => p.reference.toLowerCase() === ref.toLowerCase() && p.status === 'recorded')), 'this bank reference is already recorded');
        const b = { status: o.status }, p = { id: 'p' + (++D.seq), order_id: order, amount, received_on: on, method, reference: ref, status: 'recorded' }; o.payments.unshift(p); S.refresh(D, o); log('payment.record', 'lp_payments', p.id, null, b, { amount, reference: ref, order_status: o.status }); save(); },
      reversePayment: async (id, reason) => { need((reason || '').trim().length >= 5, 'a reason is required'); const o = D.orders.find(x => x.payments.some(p => p.id === id)), p = o.payments.find(x => x.id === id); need(p.status === 'recorded', 'already reversed');
        need(S.received(o) - p.amount >= (o.refunded_gross || 0) - 0.001, `a refund of ${o.refunded_gross} is recorded on this order: reduce the refund first, then reverse the receipt`);
        p.status = 'reversed'; if (o.status === 'paid' || o.status === 'part_paid') o.status = 'invoiced'; S.refresh(D, o); log('payment.reverse', 'lp_payments', id, reason, { status: 'recorded', amount: p.amount }, { status: 'reversed', order_status: o.status }); save(); },
      // refund = money returned to the customer, GST included; never more than the money received. "Cancelled" needs at least 80% of the money received to be refunded on a Launch order, and all of it on any other order.
      flagOrder: async (order, status, refunded, disputed, reason) => { need((reason || '').trim().length >= 5, 'a reason is required'); const o = D.orders.find(x => x.id === order), recv = S.received(o);
        const gross = refunded == null ? (o.refunded_gross || 0) : refunded, dp = disputed == null ? o.disputed_amount : disputed; need(gross >= 0 && dp >= 0, 'amounts cannot be negative');
        need(gross <= recv + 0.001, `a refund cannot be more than the money received on this order (received ${recv}, GST included)`);
        const base = Math.abs(gross - o.amount_total) < 0.005 ? o.amount_taxable : o.amount_total > 0 ? S.r2(gross * o.amount_taxable / o.amount_total) : 0;
        need(base + dp <= o.amount_taxable + 0.001, 'the refund and the disputed amount together cannot be more than the order value');
        const st = status || o.status;
        need(st !== 'cancelled' || gross >= minRefund(recv, o) - 0.001, isLaunch(o) ? `this order still holds ${S.r2(recv - gross)} of the customer's money: to close it as cancelled enter a refund of at least ${minRefund(recv, o)} (80% of the ${recv} received), or leave the order open`
          : `this order still holds ${S.r2(recv - gross)} of the customer's money: enter the refund of the full amount received (${recv}) to close it as cancelled, or leave the order open`);
        const last = o.payments.filter(p => p.status === 'recorded').map(p => p.received_on).sort().pop();
        need(st !== 'refunded' || (gross > 0 && Math.abs(gross - recv) < 0.005), `to close an order as refunded the refund must equal the money received (${recv}). For a part refund leave the status unchanged`);
        const b = { status: o.status, refunded_gross: o.refunded_gross || 0, refunded: o.refunded_amount, disputed: o.disputed_amount }; o.status = st; o.refunded_gross = gross; o.refunded_amount = base; o.refunded_tax = S.r2(gross - base); o.disputed_amount = dp; S.refresh(D, o);
        log('order.flag', 'lp_orders', order, reason, b, { status: o.status, refunded_gross: gross, refunded: base, refunded_gst: S.r2(gross - base), disputed: dp, received: recv, ...(gross > 0 && isLaunch(o) ? { kept: S.r2(recv - gross), last_payment_on: last, one_month_ends_on: monthAfter(last), inside_one_month: S.today() <= monthAfter(last) } : {}) }); save(); },
      approveCommission: async id => { const c = D.commissions.find(x => x.id === id); need(c.status === 'under_review', 'this commission cannot be approved yet: the customer has not paid in full');
        c.approved_at = new Date().toISOString(); c.status = 'payable'; log('commission.approve', 'lp_commissions', id, null, { status: 'under_review' }, { status: 'payable', amount: c.amount }); save(); },
      adjustCommission: async (id, rate, reason) => { need((reason || '').trim().length >= 5, 'a reason is required'); const c = D.commissions.find(x => x.id === id); need(c.status !== 'paid', 'a paid commission cannot be changed');
        const R = S.RATES[(D.partners[c.partner_user_id] || {}).category]; need(R && rate >= R[0] && rate <= R[1], `the rate must be between ${R ? R[0] : 0} and ${R ? R[1] : 0} under this partner's commission rule. To pay a different rate, set a rule for this partner first`);
        const b = { rate_pct: c.rate_pct, amount: c.amount }; c.rate_pct = rate; c.amount = S.r2(c.eligible_amount * rate / 100); if (c.status === 'payable') { c.status = 'under_review'; c.approved_at = null; } log('commission.adjust', 'lp_commissions', id, reason, b, { rate_pct: rate, amount: c.amount }); save(); },
      // what the partner owes back is taken out of the payout first; the commission itself is then frozen at the amount paid
      recordPayout: async (partner, ids, on, ref, tds) => { const cs = D.commissions.filter(c => ids.includes(c.id)); need(cs.length && cs.every(c => c.status === 'payable' && c.partner_user_id === partner), 'every commission in a payout must be payable and belong to this partner');
        const amt = S.r2(cs.reduce((a, c) => a + c.amount, 0)); need(on <= S.today(), 'the payout date is in the future');
        const first = cs.map(c => new Date(new Date(c.approved_at).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10)).sort().pop(); need(on >= first, `the payout date is before the commission was approved (${first})`);
        const owe = S.recoverable(D, partner), rec = Math.min(owe, amt);      // below zero = Anvaaya owes the partner: it goes out with this payout
        need((tds || 0) >= 0 && (tds || 0) <= amt - rec + 0.001, `tax deducted is out of range (at most ${S.r2(amt - rec)} after the amount set off)`);
        const y = { id: 'y' + (++D.seq), partner_user_id: partner, amount: amt, tds_amount: tds || 0, recovered_amount: rec, paid_on: on, payment_reference: ref }; D.payouts.unshift(y);
        cs.forEach(c => { c.status = 'paid'; c.paid_on = on; c.payment_reference = ref; c.paid_amount = c.amount; c.paid_eligible = c.eligible_amount; });
        if (rec > 0) { D.recoveries = D.recoveries || []; D.recoveries.push({ id: 'r' + (++D.seq), partner_user_id: partner, commission_id: null, order_id: null, order_no: '', kind: 'set_off', amount: -rec, reference: ref, at: new Date().toISOString() }); }
        else if (rec < 0) D.recoveries.push({ id: 'r' + (++D.seq), partner_user_id: partner, commission_id: null, order_id: null, order_no: '', kind: 'returned', amount: -rec, reference: ref, at: new Date().toISOString() });
        log('commission.payout', 'lp_commission_payouts', ref, null, { status: 'payable' }, { status: 'paid', amount: amt, set_off: rec, tax_deducted: tds || 0, sent: S.r2(amt - rec - (tds || 0)) }); save(); },
      recordRecovery: async (partner, kind, amount, ref, reason) => { need(['repaid', 'written_off', 'returned'].includes(kind), 'unknown kind'); need((reason || '').trim().length >= 5, 'a reason is required');
        need(kind === 'written_off' || (ref || '').trim().length >= 3, 'the bank reference of the payment is required'); const bal = S.recoverable(D, partner), back = kind === 'returned';
        need(amount > 0 && amount <= (back ? -bal : bal) + 0.001, back ? `the amount must be above zero and at most what is owed to the partner (${Math.max(-bal, 0)})` : `the amount must be above zero and at most what is still to be recovered (${Math.max(bal, 0)})`);
        D.recoveries.push({ id: 'r' + (++D.seq), partner_user_id: partner, commission_id: null, order_id: null, order_no: '', kind, amount: back ? amount : -amount, reference: (ref || '').trim(), at: new Date().toISOString() });
        log('commission.recovery', 'lp_commission_recoveries', partner, reason, { to_recover: bal }, { kind, amount, to_recover: S.r2(back ? bal + amount : bal - amount), reference: (ref || '').trim() || null }); save(); }
    };
    Object.keys(api).forEach(k => { const f = api[k]; api[k] = (...a) => { D = S.load(); return f(...a); }; });      // always the latest store: a partner or customer page may have changed it
    return api;
  }

  // ------------------------------------------------------------------ screen
  window.CRM_EXT_INIT = async ctx => {
    const { $, $$, esc, toast, fail, modal, askConfirm, view, stale, fmtD, fmtDT, fmtN, opt } = ctx;
    const money = v => '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const link = $('#navLp');
    if (link) link.hidden = true;
    if (ctx.mock) { try { await loadStore(); } catch (e) { console.warn(e); return { screens: {}, isSuper: false }; } }
    let typed = ''; try { typed = sessionStorage.getItem('lpPreviewActor') || ''; } catch (e) { typed = ''; }      // preview only: the address typed at sign-in
    const API = ctx.mock ? Mock(typed || (ctx.me && ctx.me.email) || 'admin@example.com') : Live(ctx.sb);
    if (ctx.mock && typed) { const w = $('#whoName'); if (w) w.textContent = typed; }                       // preview: the header shows who signed in
    // in preview the CRM's own sample has no LN-/PR- rows, so the number is shown as text there instead of a link that cannot open
    const inSample = id => { try { return ((window.CRM_MOCK_DATA || {}).leads || []).some(l => l.lead_id === id); } catch (e) { return false; } };      // preview: only a lead of the CRM sample can be opened
    const leadLink = id => !id ? '' : ctx.mock && !inSample(id) ? `<span class="nowrap" title="On the live CRM this opens the lead">${esc(id)}</span>` : `<a class="nowrap" href="#/lead/${encodeURIComponent(id)}">${esc(id)}</a>`;
    let me = null;
    try { me = await API.me(); } catch (e) { me = null; }          // database part not installed, or not allowed: stay hidden
    const isSuper = !!(me && me.is_super);
    if (link) link.hidden = !isSuper;
    // what is waiting for an answer: a number on the menu entry and on the tabs. Until the automatic notice is switched on, this is how a new enquiry is seen.
    let todo = null;
    const chip = (n, what) => n > 0 ? `<b class="lpcount" title="${n} ${esc(what)}" aria-label="${n} ${esc(what)}" style="display:inline-block;min-width:1.35em;margin-left:.45em;padding:.1em .4em;border-radius:1em;background:#b42318;color:#fff;font-size:.75em;font-weight:700;line-height:1.35;text-align:center">${n > 99 ? '99+' : n}</b>` : '';
    const TODO = { enquiries: 'new enquiries to answer', discovery: 'discovery sessions waiting for a time', applications: 'partner applications to review', leads: 'partner leads to review' };
    const paintTodo = () => { if (!link || !todo) return; const n = Object.keys(TODO).reduce((a, k) => a + Number(todo[k] || 0), 0);
      let b = link.querySelector('#lpNavCount'); if (!b) { b = document.createElement('span'); b.id = 'lpNavCount'; link.appendChild(b); } b.innerHTML = chip(n, 'waiting in Launch + Partners');
      $$('#lpTabs [data-tab]').forEach(t => { const o = t.querySelector('.lpcount'); if (o) o.remove(); if (TODO[t.dataset.tab]) t.insertAdjacentHTML('beforeend', chip(Number(todo[t.dataset.tab] || 0), TODO[t.dataset.tab])); }); };
    const askTodo = async () => { try { todo = await API.todo(); paintTodo(); } catch (e) { /* the number is a help only: the next try comes in two minutes */ } };
    if (window.__lpTodoTimer) clearInterval(window.__lpTodoTimer);
    { const old = link && link.querySelector('#lpNavCount'); if (old) old.remove(); }
    if (isSuper) { askTodo(); window.__lpTodoTimer = setInterval(() => { if (link && link.hidden) { clearInterval(window.__lpTodoTimer); return; } if (!document.hidden) askTodo(); }, 120000); }
    const badge = (s, kind) => `<span class="badge ${kind || ''}">${esc(words(s))}</span>`;
    const stBadge = s => badge(s, ['paid', 'payable', 'approved', 'won', 'active'].includes(s) ? 'won' : ['rejected', 'reversed', 'disputed', 'refunded', 'cancelled', 'lost', 'duplicate'].includes(s) ? 'lost' : 'st');
    const table = (heads, rows, empty) => `<div class="tablewrap"><table><thead><tr>${heads.map(h => `<th${/^#/.test(h) ? ' class="num"' : ''}>${esc(h.replace(/^#/, ''))}</th>`).join('')}</tr></thead>
      <tbody>${rows.join('') || `<tr><td class="empty" colspan="${heads.length}">${esc(empty)}</td></tr>`}</tbody></table></div>`;
    const btn = (act, id, label, cls) => `<button class="btn sm ${cls || ''}" type="button" data-act="${act}" data-id="${esc(id)}">${esc(label)}</button>`;
    const numOf = (f, k) => { const v = f.elements[k].value.trim(); if (v === '' || isNaN(Number(v))) throw new Error('Please enter a number for "' + k.replace(/_/g, ' ') + '"'); return Number(v); };
    const txt = (f, k) => f.elements[k].value.trim();

    // The tables must fit whatever CRM stylesheet is around them: second lines wrap (never cut with "..."), and a table that is still wider
    // than its box is shown as one card per row, so that the action buttons are always in view.
    const FIT = `.lp td .sub{max-width:none;overflow:visible;text-overflow:clip;white-space:normal;overflow-wrap:break-word}
      .lp .tablewrap.lpcards{overflow:visible;border:0;background:none;box-shadow:none}
      .lp .lpcards table,.lp .lpcards tbody,.lp .lpcards td{display:block;width:auto;min-width:0}
      .lp .lpcards thead{display:none}
      .lp .lpcards tbody tr{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:2px 18px;background:var(--surface,#fff);border:1px solid var(--rule,#DFE4F0);border-radius:12px;padding:10px 12px;margin:0 0 10px}
      .lp .lpcards tbody td:last-child,.lp .lpcards tbody td.empty{grid-column:1/-1}
      .lp .lpcards tbody td{border:0;padding:3px 0;text-align:left!important;white-space:normal!important;overflow-wrap:anywhere}
      .lp .lpcards tbody td[data-l]::before{content:attr(data-l) ": ";font-weight:600;color:#4B5670}
      .lp .lpcards tbody td:empty{display:none}
      .lp .lpcards .rowbtns{flex-wrap:wrap;margin-top:6px}`;
    const fit = () => $$('.lp .tablewrap').forEach(w => { w.classList.remove('lpcards'); if (w.scrollWidth > w.clientWidth + 1) w.classList.add('lpcards'); });
    let fitWatch = null;
    const keepFit = () => {
      if (!document.getElementById('lpFit')) { const st = document.createElement('style'); st.id = 'lpFit'; st.textContent = FIT; document.head.appendChild(st); }
      fit();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
      if (fitWatch) fitWatch.disconnect();
      const box = $('.lp'); if (!box || !window.ResizeObserver) return;
      let was = box.clientWidth; fitWatch = new ResizeObserver(() => { if (box.clientWidth !== was) { was = box.clientWidth; fit(); } }); fitWatch.observe(box);   // window resized, or the menu folded
    };

    async function Screen(tok, parts) {
      lightOnly();
      if (!isSuper) { view().innerHTML = '<div class="card empty">This section is available to the Super Admin only.</div>'; return; }
      const tab = TABS.some(t => t[0] === parts[1]) ? parts[1] : 'enquiries';
      const reload = () => ctx.route();
      const run = async (fn, okMsg) => { try { await fn(); toast(okMsg); reload(); } catch (e) { fail(e); } };
      let saving = false;                                                          // a second click while the first is still being saved is ignored
      const save = async (fn, okMsg) => { if (saving) return; saving = true; try { await fn(); } finally { saving = false; } toast(okMsg); reload(); };   // inside a dialog: an error keeps the dialog open

      const shell = (intro, body) => {
        view().innerHTML = `<div class="lp"><div class="head"><div><h1>Launch + Partners</h1><p class="muted small">${esc(intro)}</p></div></div>
          <div class="seg" id="lpTabs" role="tablist" aria-label="Launch + Partners sections" style="margin-bottom:1rem">${TABS.map(t => `<button type="button" role="tab" aria-selected="${t[0] === tab}" class="${t[0] === tab ? 'on' : ''}" data-tab="${t[0]}">${esc(t[1])}</button>`).join('')}</div>${body}</div>`;
        // each cell carries its column heading, so that on a phone a row can be shown as a labelled card instead of a wide table
        $$('.lp table').forEach(t => { const h = $$('thead th', t).map(x => x.textContent.trim()); $$('tbody tr', t).forEach(tr => Array.from(tr.children).forEach((td, i) => { if (h[i] && td.colSpan === 1) td.dataset.l = h[i]; })); });
        keepFit(); paintTodo(); askTodo();
        $('#lpTabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) location.hash = '#/lp/' + b.dataset.tab; };
      };
      const onAct = map => { view().onclick = e => { const b = e.target.closest('[data-act]'); if (b && map[b.dataset.act]) map[b.dataset.act](b.dataset.id); }; };

      if (tab === 'enquiries') {
        const E = await API.enquiries(); if (stale(tok)) return;
        shell('Enquiries from the public Launch and Partners pages. A Launch enquiry creates a CRM lead (LN-...), shown in the Leads tab. If the address is already a CRM lead, no second lead is made: the enquiry is attached to that lead. A Partners enquiry gets a PN- number and no CRM lead. The red number counts the enquiries not yet marked as answered: answer from your mailbox, then press "Mark as answered".',
          '<div id="lpInvite"></div>' + table(['Received', 'Form', 'Name', 'Profession', 'Source', 'Reference', 'Message', ''], E.map(e => `<tr data-enq="${esc(e.ref || '')}"><td>${fmtDT(e.created_at)}<span class="sub">${e.session ? 'See Discovery sessions, ' + esc(e.session) : e.handled_at ? 'Answered ' + fmtD(e.handled_at) : '<b>New: not answered yet</b>'}</span></td><td>${badge(e.vertical, 'st')}</td>
            <td>${esc(e.full_name)}<span class="sub">${esc(e.email)}${e.phone ? ' · ' + esc(e.phone) : ''}</span></td><td>${esc(e.profession || '')}<span class="sub">${esc(Object.entries(e.details || {}).map(([k, v]) => words(k) + ': ' + v).join(' · '))}</span></td>
            <td>${esc(e.source || '')}<span class="sub">${esc(e.campaign || '')}</span></td><td>${leadLink(e.crm_lead_id) || esc(e.ref || '')}${e.matched_existing ? '<span class="sub">Already in the CRM: attached to this lead, no new lead made</span>' : ''}</td><td>${esc(e.message || '')}</td><td><div class="rowbtns">${e.session ? '' : e.handled_at ? btn('unanswered', e.id, 'Mark as new') : btn('answered', e.id, 'Mark as answered', 'primary')}${e.vertical === 'launch' || e.vertical === 'partners' || e.vertical === 'partner' ? btn('invite', e.id, 'Invitation link') : ''}</div></td></tr>`), 'No enquiries yet.'));
        onAct({
          answered: id => run(() => API.enquiryHandled(id, true), 'Marked as answered'),
          unanswered: id => run(() => API.enquiryHandled(id, false), 'Marked as new'),
          invite: id => { const q = E.find(x => x.id === id); const pk = q.vertical === 'launch' ? 'launch' : 'partner';
            modal('Create invitation link', `<p class="muted small">Creates a one-time link for ${esc(q.full_name)} (${esc(q.email)}) to set their own password and ${pk === 'partner' ? 'send their partner application. The link gives no partner access: the application still needs your approval' : 'open their Launch account'}. An earlier unused link for this email stops working. No email is sent from here.</p>
              <div class="fields"><label class="full">Link is valid for (days, 1 to 60)<input name="days" inputmode="numeric" value="14" required></label></div>`,
              async f => { const days = numOf(f, 'days'); const r = await API.createInvite(q.email, q.full_name, q.id, days, pk);
                const box = $('#lpInvite'); box.className = 'card'; box.style.marginBottom = '1rem';
                box.innerHTML = `<h2>${pk === 'partner' ? 'Partner invitation' : 'Invitation'} link for ${esc(q.full_name)}</h2>${r.existing_login ? '<p class="small" id="lpInviteExisting"><b>This person already has a login</b> (for example a demo login). The link will ask for the password they already use, not a new one, and nothing about their existing login changes.</p>' : ''}<p class="muted small">Valid for ${fmtN(r.expires_days)} days, for ${esc(q.email)} only. It is shown once: copy it now and send it from the mailbox. It cannot be shown again; create a new link if it is lost.</p>
                  <div class="rowbtns"><input id="lpInviteLink" readonly aria-label="Invitation link" style="flex:1;min-width:0" value="${esc(location.origin + '/account/#invite=' + r.token)}"><button class="btn primary" type="button" data-act="copyinvite" data-id="x">Copy</button></div>`;
                toast('Invitation link created'); }); },
          copyinvite: async () => { const i = $('#lpInviteLink'); i.select(); try { await navigator.clipboard.writeText(i.value); toast('Copied'); } catch (e) { toast('Press Ctrl+C to copy'); } }
        });
      }


      if (tab === 'discovery') {
        const X = await API.discovery(); if (stale(tok)) return;
        const count = s => X.filter(d => d.status === s).length;
        const prefer = d => (d.slots || []).map(s => `<span class="dsslot">${esc(dsSlot(s))}</span>`).join('');
        const dsBadge = s => badge(s === 'no_show' ? 'no-show' : s, s === 'held' ? 'won' : ['no_show', 'cancelled'].includes(s) ? 'lost' : 'st');
        const acts = d => d.status === 'requested' ? btn('dsconfirm', d.id, 'Confirm a time', 'primary') + btn('dsnotes', d.id, 'Notes') + btn('dscancel', d.id, 'Cancel')
          : d.status === 'confirmed' ? btn('dsheld', d.id, 'Mark held', 'primary') + btn('dsnoshow', d.id, 'No-show') + btn('dsconfirm', d.id, 'Move the time') + btn('dsnotes', d.id, 'Notes') + btn('dscancel', d.id, 'Cancel')
          : d.status === 'no_show' ? btn('dsconfirm', d.id, 'Confirm a new time', 'primary') + btn('dsnotes', d.id, 'Notes') + btn('dscancel', d.id, 'Cancel') : btn('dsnotes', d.id, 'Notes');
        shell('Requests for a free discovery session, sent from the public page /launch/discovery/. A request is not a booking: confirm one of the preferred times (or another) and email it to the person from your mailbox; nothing is emailed from here. Each step is written to the audit log and to the history of the CRM lead.',
          `<div class="kpis" id="lpDsKpis" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,190px),1fr))"><div class="kpi"><div class="v">${count('requested')}</div><div class="l">Waiting for a time</div></div><div class="kpi"><div class="v">${count('confirmed')}</div><div class="l">Confirmed, not yet held</div></div><div class="kpi"><div class="v">${count('held')}</div><div class="l">Held</div></div><div class="kpi"><div class="v">${count('no_show')}</div><div class="l">No-show</div></div></div>`
          + table(['Requested', 'Reference', 'Person', 'Preferred times (India time)', 'Wants to discuss', 'Status', 'Confirmed for', 'Outcome and notes', ''], X.map(d => `<tr data-ds="${esc(d.ref)}"><td>${fmtDT(d.created_at)}</td><td><span class="nowrap">${esc(d.ref)}</span><span class="sub">${leadLink(d.crm_lead_id)}</span></td>
            <td>${esc(d.full_name)}<span class="sub">${esc(d.email)} · ${esc(d.phone || '')}</span><span class="sub">${esc([d.business, d.city].filter(Boolean).join(' · '))}</span></td>
            <td>${prefer(d)}<span class="sub">${d.call_type === 'video' ? 'Video call' : 'Phone call'}${d.visitor_tz && !/^Asia\/(Kolkata|Calcutta)$/.test(d.visitor_tz) ? ' · their time zone: ' + esc(d.visitor_tz.replace(/_/g, ' ')) : ''}</span></td>
            <td>${esc(d.topic || '')}</td><td>${dsBadge(d.status)}</td>
            <td>${d.confirmed_at ? `<span class="nowrap">${esc(istDT(d.confirmed_at))}</span><span class="sub">India time</span>` : ''}</td>
            <td>${d.outcome ? esc((DS_OUTCOME.find(o => o[0] === d.outcome) || [0, words(d.outcome)])[1]) : ''}${d.notes ? `<span class="sub">${esc(d.notes)}</span>` : ''}</td><td><div class="rowbtns">${acts(d)}</div></td></tr>`), 'No discovery session has been requested yet.'));
        const get = id => X.find(x => x.id === id), who = d => `${esc(d.full_name)} (${esc(d.ref)})`;
        onAct({
          dsconfirm: id => { const d = get(id), first = (d.slots || [])[0], cur = d.status === 'confirmed' && d.confirmed_at ? isoToIst(d.confirmed_at) : null;
            const hour = { morning: '10:00', afternoon: '14:00', evening: '18:00' };
            modal(d.status === 'requested' ? 'Confirm a time' : 'Confirm a new time', `<p class="muted small">${who(d)} asked for: ${esc((d.slots || []).map(dsSlot).join('; '))}. Enter the date and time you have agreed, in India time. Nothing is emailed from here: send the confirmation from your mailbox.</p>
              <div class="fields"><label>Date (India)<input name="date" type="date" required value="${esc(cur ? cur.slice(0, 10) : first ? first.date : '')}"></label><label>Time (India, 24-hour)<input name="time" type="time" required value="${esc(cur ? cur.slice(11, 16) : first ? hour[first.window] : '')}"></label>
              <label class="full">Notes (internal, optional)<input name="notes" maxlength="4000" value="${esc(d.notes || '')}"></label></div>`,
              f => { if (!txt(f, 'date') || !txt(f, 'time')) throw new Error('Please enter the date and the time'); return save(() => API.discoveryUpdate(id, 'confirmed', istToIso(txt(f, 'date'), txt(f, 'time')), null, txt(f, 'notes'), null), 'Time confirmed'); }); },
          dsheld: id => { const d = get(id);
            modal('Mark the session as held', `<p class="muted small">${who(d)}. The outcome and your notes are added to the history of the CRM lead as a meeting.</p>
              <div class="fields"><label class="full">Outcome<select name="outcome" required><option value="">Choose an outcome</option>${DS_OUTCOME.map(o => `<option value="${o[0]}">${esc(o[1])}</option>`).join('')}</select></label>
              <label class="full">Notes (what was discussed, direction, package suggested)<textarea name="notes" rows="4" maxlength="4000">${esc(d.notes || '')}</textarea></label></div>`,
              f => { if (!txt(f, 'outcome')) throw new Error('Please choose an outcome'); return save(() => API.discoveryUpdate(id, 'held', null, txt(f, 'outcome'), txt(f, 'notes'), null), 'Session marked as held'); }); },
          dsnoshow: async id => { if (await askConfirm(`Record that ${get(id).full_name} did not join at the confirmed time? You can confirm a new time afterwards.`, 'Record no-show')) run(() => API.discoveryUpdate(id, 'no_show', null, null, null, null), 'No-show recorded'); },
          dscancel: id => { const d = get(id);
            modal('Cancel this request', `<p class="muted small">${who(d)}. A cancelled request is closed; the person can send a new one from the website.</p>
              <div class="fields"><label class="full">Reason (kept in the audit log)<input name="reason" required minlength="5" maxlength="300"></label></div>`,
              f => { if (txt(f, 'reason').length < 5) throw new Error('Please give a reason'); return save(() => API.discoveryUpdate(id, 'cancelled', null, null, null, txt(f, 'reason')), 'Request cancelled'); }); },
          dsnotes: id => { const d = get(id);
            modal('Notes', `<p class="muted small">${who(d)}. Internal notes; the person never sees them.</p><div class="fields"><label class="full">Notes<textarea name="notes" rows="5" maxlength="4000" required>${esc(d.notes || '')}</textarea></label></div>`,
              f => { if (!txt(f, 'notes')) throw new Error('Please write a note'); return save(() => API.discoveryUpdate(id, null, null, null, txt(f, 'notes'), null), 'Notes saved'); }); }
        });
        return;
      }
      if (tab === 'applications') {
        const A = await API.applications(); if (stale(tok)) return;
        shell('Partner applications. Approving creates the partner in Partnerships (AP-...) and lets the person accept the partner agreement. Nobody reaches the partner dashboard before approval and acceptance.',
          table(['Received', 'Applicant', 'Profession', 'Experience', 'Category', 'Status', ''], A.map(a => `<tr><td>${fmtDT(a.created_at)}</td>
            <td>${esc(a.person.full_name || '')}<span class="sub">${esc(a.person.email || '')} · ${esc(a.location || '')}</span></td>
            <td>${esc(a.profession || '')}<span class="sub">${esc(a.industry_expertise || '')}</span></td>
            <td>${fmtN(a.years_experience)} yrs<span class="sub">Sales: ${esc(a.sales_experience || '-')} · Technical: ${esc(a.technical_knowledge || '-')} · ${esc(a.availability || '')}</span></td>
            <td>${esc(words(a.category_requested))}</td><td>${stBadge(a.status)}${a.rejection_reason ? `<span class="sub">${esc(a.rejection_reason)}</span>` : ''}</td>
            <td><div class="rowbtns">${['submitted', 'under_review'].includes(a.status) ? btn('approve', a.id, 'Approve', 'primary') + btn('reject', a.id, 'Reject') : ''}</div></td></tr>`), 'No applications yet.'));
        onAct({
          approve: id => { const a = A.find(x => x.id === id);
            modal('Approve partner application', `<p class="muted small">${esc(a.person.full_name || '')} will be created as a partner and asked to accept the partner agreement.</p>
              <div class="fields"><label class="full">Partner category<select name="category">${opt(CATS, CATS.includes(a.category_requested) ? a.category_requested : 'referral')}</select></label></div>`,
            f => save(() => API.reviewApplication(id, 'approve', txt(f, 'category')), 'Application approved')); },
          reject: id => modal('Reject partner application', `<div class="fields"><label class="full">Reason (the applicant sees this)<textarea name="reason" required minlength="5"></textarea></label></div>`,
            f => save(() => API.reviewApplication(id, 'reject', null, txt(f, 'reason')), 'Application rejected'))
        });
      }

      if (tab === 'leads') {
        const L = await API.leads(); if (stale(tok)) return;
        shell('Leads registered by partners. Approving creates the CRM lead (PR-...) and starts the protection period. A possible duplicate shows what it matched; the partner never sees that detail.',
          table(['Lead', 'Partner', 'Prospect', 'Interest', '#Est. value', 'Status', 'Protected until', ''], L.map(l => `<tr><td>${esc(l.lead_no)}<span class="sub">${fmtD(l.created_at)}</span></td>
            <td>${esc(l.partner.full_name || '')}<span class="sub">${esc(l.partner.partner_code || '')} · ${esc(l.partner.category || '')}</span></td>
            <td>${esc(l.company)}<span class="sub">${esc(l.contact_person || '')} · ${esc(l.email || '')}</span></td><td>${esc(l.interested_service || '')}</td><td class="num">${l.estimated_value ? money(l.estimated_value) : ''}</td>
            <td>${stBadge(l.status)}${l.duplicate_flag && ['submitted', 'under_review'].includes(l.status) ? `<span class="sub"><b>Possible duplicate:</b> ${esc((l.internal || {}).duplicate_reason || '')} ${esc((l.internal || {}).duplicate_crm_lead_id || '')}</span>` : ''}${l.status_note ? `<span class="sub">Note: ${esc(l.status_note)}</span>` : ''}</td>
            <td>${l.protected_until ? fmtD(l.protected_until) : ''}<span class="sub">${leadLink(l.crm_lead_id)}</span></td>
            <td><div class="rowbtns">${['submitted', 'under_review'].includes(l.status) ? btn('approve', l.id, 'Approve', 'primary') : ''}${btn('status', l.id, 'Status')}${l.crm_lead_id ? btn('order', l.id, 'Record deal') : ''}</div></td></tr>`), 'No partner leads yet.'));
        onAct({
          approve: id => { const l = L.find(x => x.id === id);
            modal('Approve partner lead', `<div class="fields"><label>Protection period (days)<input name="days" type="number" min="0" max="730" placeholder="Default from settings"></label>
              ${l.duplicate_flag ? `<label class="full">This lead was flagged: ${esc((l.internal || {}).duplicate_reason || 'possible duplicate')}. If another partner is protected on this prospect, approval is refused unless you override.<select name="override"><option value="">Do not override</option><option value="1">Override (Super Admin)</option></select></label>
              <label class="full">Reason for the override<input name="reason"></label>` : '<input type="hidden" name="override" value=""><input type="hidden" name="reason" value="">'}</div>`,
            f => save(() => API.approveLead(id, txt(f, 'days') === '' ? null : numOf(f, 'days'), txt(f, 'override') === '1', txt(f, 'reason')), 'Lead approved')); },
          status: id => { const l = L.find(x => x.id === id);
            const cur = LEAD_STATUS.includes(l.status), can = LEAD_STATUS.filter(s => l.crm_lead_id || ['under_review', 'duplicate', 'disqualified'].includes(s));
            modal('Change lead status', `<p class="muted small">Now: ${esc(words(l.status))}.${l.crm_lead_id ? '' : ' Until the lead is approved it can only be set to under review, duplicate or disqualified. Use Approve to accept it.'}</p><div class="fields"><label class="full">New status<select name="status" required><option value="">${cur ? 'Choose' : 'Choose a status'}</option>${can.map(s => `<option value="${s}" ${s === l.status ? 'selected' : ''}>${esc(words(s))}</option>`).join('')}</select></label>
              <label class="full">Note for the partner (shown on their lead)<input name="note" maxlength="300"></label></div>`, f => { if (!txt(f, 'status')) throw new Error('Please choose a status'); return save(() => API.setLeadStatus(id, txt(f, 'status'), txt(f, 'note')), 'Status updated'); }); },
          order: id => { const df = modal('Record a deal for this lead', `<p class="muted small">Enter the invoice figures. Commission is worked out on the taxable value less pass-through costs. Tax is never part of it.</p>
            <div class="fields"><label class="full">Invoice or agreement number (each deal needs its own)<input name="ref" required minlength="3" maxlength="60"></label>
            <label>Taxable value (before GST)<input name="taxable" type="number" min="1" step="0.01" required></label><label>GST amount (${GST_RATE}% of the taxable value, or 0 for a sale with no GST)<input name="tax" type="number" min="0" step="0.01" required></label>
            <label>Pass-through costs included<input name="passthrough" type="number" min="0" step="0.01" value="0"></label><label>Commission rate % (blank = default for the category; must be inside the category's range)<input name="rate" type="number" min="0" max="100" step="0.01"></label>
            <label class="full">Billing document number (optional)<input name="doc"></label>
            <label class="full">A lead normally has one deal<select name="additional"><option value="">This is the first deal for this lead</option><option value="1">This is an additional sale to the same customer</option></select></label></div>`,
          async f => { const tv = numOf(f, 'taxable'), tx = numOf(f, 'tax'), exp = Math.round(tv * GST_RATE) / 100;
            if (txt(f, 'ref').length < 3) throw new Error('Please enter the invoice or agreement number (at least 3 characters)');
            if (tv <= 0) throw new Error('The taxable value must be more than zero');
            if (Math.abs(tx - exp) > 1 && Math.abs(tx) > 1) throw new Error(`GST must be ${GST_RATE}% of the taxable value (${money(exp)}), or 0 for a sale with no GST. ${money(tx)} is neither.`);
            return save(() => API.createPartnerOrder(id, tv, tx, numOf(f, 'passthrough'), txt(f, 'rate') === '' ? null : numOf(f, 'rate'), txt(f, 'doc'), txt(f, 'ref'), txt(f, 'additional') === '1'), 'Deal recorded'); });
            let typed = false; df.elements.tax.addEventListener('input', () => { typed = true; });      // GST follows the taxable value until it is typed by hand
            df.elements.taxable.addEventListener('input', () => { if (!typed) df.elements.tax.value = df.elements.taxable.value === '' ? '' : (Math.round(Number(df.elements.taxable.value) * GST_RATE) / 100).toFixed(2); }); }
        });
      }

      if (tab === 'orders') {
        const O = await API.orders(); if (stale(tok)) return;
        const rec = o => r2(o.payments.filter(p => p.status === 'recorded').reduce((a, p) => a + Number(p.amount), 0));
        const refunded = o => Number(o.refunded_gross || 0);                             // money returned to the customer, GST included
        shell('Orders and the payments recorded against them. An order becomes "paid" only from recorded receipts; nobody can set the status by hand. A refund is entered as the money returned to the customer, GST included, and can never be more than the money received.',
          table(['Order', 'Customer', '#Taxable', '#GST', '#Total', '#Received', 'Status', 'Receipts', ''], O.map(o => `<tr><td>${esc(o.order_no)}<span class="sub">${esc(words(o.kind))} · ${fmtD(o.created_at)}${o.deal_reference ? ' · ' + esc(o.deal_reference) : ''}</span></td>
            <td>${esc(o.customer.full_name || (o.lead ? o.lead.company : ''))}<span class="sub">${esc(o.customer.email || (o.partner_lead_id ? 'Partner deal' + (o.lead ? ' · ' + o.lead.lead_no : '') : ''))}</span></td>
            <td class="num">${money(o.amount_taxable)}</td><td class="num">${money(o.amount_tax)}</td><td class="num">${money(o.amount_total)}</td><td class="num">${money(rec(o))}</td><td>${stBadge(o.status)}${o.status === 'cancelled' && rec(o) > 0 ? `<span class="sub">Paid ${money(rec(o))}</span><span class="sub">Refunded ${money(refunded(o))} incl. GST</span><span class="sub">Kept ${money(r2(rec(o) - refunded(o)))}</span>` : refunded(o) ? `<span class="sub">Refunded ${money(refunded(o))} incl. GST</span>` : ''}${Number(o.disputed_amount) ? `<span class="sub">Disputed ${money(o.disputed_amount)}</span>` : ''}</td>
            <td>${o.payments.map(p => `<div class="small">${fmtD(p.received_on)} · ${money(p.amount)} · ${esc(p.reference)} ${p.status === 'reversed' ? badge('reversed', 'lost') : btn('reverse', p.id, 'Reverse')}</div>`).join('') || '<span class="muted small">None</span>'}</td>
            <td><div class="rowbtns">${['cancelled', 'refunded'].includes(o.status) || o.amount_total - rec(o) < 0.005 ? '' : btn('pay', o.id, 'Record payment', 'primary')}${o.status === 'cancelled' && rec(o) < 0.005 ? '' : btn('flag', o.id, 'Refund / dispute')}</div></td></tr>`), 'No orders yet.'));
        onAct({
          pay: id => { const o = O.find(x => x.id === id);
            modal('Record a payment received', `<p class="muted small">${esc(o.order_no)}: total ${money(o.amount_total)}, received so far ${money(rec(o))}, balance ${money(o.amount_total - rec(o))}.</p>
              <div class="fields"><label>Amount received<input name="amount" type="number" min="0.01" step="0.01" required value="${(o.amount_total - rec(o)).toFixed(2)}"></label><label>Date received<input name="on" type="date" required max="${today()}" value="${today()}"></label>
              <label>Method<select name="method">${METHODS.map(m => `<option value="${m[0]}">${esc(m[1])}</option>`).join('')}</select></label><label>Bank / UPI reference<input name="ref" required minlength="4"></label>
              <label class="full">Note<input name="note"></label></div>`,
            f => save(() => API.recordPayment(id, numOf(f, 'amount'), txt(f, 'on'), txt(f, 'method'), txt(f, 'ref'), txt(f, 'note')), 'Payment recorded')); },
          reverse: id => modal('Reverse a recorded payment', `<div class="fields"><label class="full">Reason<input name="reason" required minlength="5"></label></div>`,
            f => save(() => API.reversePayment(id, txt(f, 'reason')), 'Payment reversed')),
          flag: id => { const o = O.find(x => x.id === id), got = rec(o), least = minRefund(got, o), launch = isLaunch(o);
            const dates = !launch ? '' : o.payments.filter(p => p.status === 'recorded').sort((a, b) => a.received_on < b.received_on ? -1 : 1).map(p => { const end = monthAfter(p.received_on), inside = today() <= end;
              return `<li>${money(p.amount)} received on <b>${fmtD(p.received_on)}</b>. One month ends on ${fmtD(end)}: today is <b>${inside ? 'inside' : 'outside'}</b> the one month.</li>`; }).join('');
            modal('Refund or dispute', `<p class="muted small">${esc(o.order_no)}: total ${money(o.amount_total)} incl. GST, received ${money(got)}, refunded so far ${money(refunded(o))}. Enter the refund as the total money returned to the customer, GST included. It cannot be more than the money received. ${launch ? `To close the order as cancelled, at least 80% must be returned${got > 0 ? ' (' + money(least) + ')' : ''}. For a smaller refund leave the status as it is.` : 'To cancel an order that has received money, refund all of it first. For a part refund leave the status as it is.'}</p>
              ${dates ? `<div class="small" id="lpRefundDates"><p style="margin:0 0 .3rem"><b>Payment dates</b> (for information; you decide)</p><ul style="margin:0 0 .8rem;padding-left:1.1rem">${dates}</ul><p class="muted" style="margin:0 0 .8rem">The refund rule is 80% back when the customer cancels within one month of the payment. If the customer asked on an earlier day, go by that day.</p></div>` : ''}
              <div class="fields"><label class="full">Order status<select name="status"><option value="">No change</option>${got > 0 ? '<option value="refunded">Refunded (all money received was returned)</option>' : ''}<option value="disputed">Disputed (whole order)</option><option value="cancelled">Cancelled${got > 0 ? (launch ? ' (at least 80% was returned)' : ' (all money received was returned)') : ''}</option></select></label>
              <label>Money refunded to the customer, GST included (at most ${money(got)})<input name="refunded" type="number" min="0" max="${got}" step="0.01" value="${refunded(o)}"></label><label>Disputed amount (before GST)<input name="disputed" type="number" min="0" max="${Number(o.amount_taxable)}" step="0.01" value="${Number(o.disputed_amount || 0)}"></label>
              <label class="full">Reason<input name="reason" required minlength="5"></label></div>`,
            f => { const rf = numOf(f, 'refunded'), dp = numOf(f, 'disputed'), st = txt(f, 'status'); if (rf < 0 || dp < 0) throw new Error('Amounts cannot be negative');
              if (rf > got + 0.001) throw new Error('A refund cannot be more than the money received on this order (' + money(got) + ', GST included)');
              if ((st === 'cancelled' || (!st && o.status === 'cancelled')) && rf < least - 0.001) throw new Error('This order still holds ' + money(got - rf) + ' of the customer\'s money. To close it as cancelled, enter ' + (launch ? 'a refund of at least ' + money(least) + ' (80% of the ' + money(got) + ' received)' : 'the refund of the full amount received (' + money(got) + ')') + ', or leave the order open.');
              if (st === 'refunded' && Math.abs(rf - got) > 0.005) throw new Error('To close the order as refunded, the refund must equal the money received (' + money(got) + '). For a part refund leave the status as "No change".');
              return save(() => API.flagOrder(id, st, rf, dp, txt(f, 'reason')), 'Order updated'); }); }
        });
      }

      if (tab === 'commissions') {
        const { rows: C, payouts: Y, recoveries: X } = await API.commissions(); if (stale(tok)) return;
        const sum = st => C.filter(c => st.includes(c.status)).reduce((a, c) => a + Number(c.amount), 0);
        const paidOf = c => Number(c.paid_amount == null ? c.amount : c.paid_amount);
        const owes = {}; (X || []).forEach(x => { const k = x.partner_user_id; owes[k] = owes[k] || { partner: x.partner || {}, bal: 0 }; owes[k].bal = r2(owes[k].bal + Number(x.amount)); });
        const bal = uid => Math.max(0, (owes[uid] || {}).bal || 0), owed = Object.keys(owes).filter(k => owes[k].bal > 0.004), toRecover = r2(owed.reduce((a, k) => a + owes[k].bal, 0));
        const due = uid => Math.max(0, -((owes[uid] || {}).bal || 0)), dueTo = Object.keys(owes).filter(k => owes[k].bal < -0.004), toReturn = r2(dueTo.reduce((a, k) => a - owes[k].bal, 0));      // taken from a partner and due again
        const clawed = {}; (X || []).forEach(x => { if (x.commission_id && /^clawback/.test(x.kind)) clawed[x.commission_id] = r2((clawed[x.commission_id] || 0) + Number(x.amount)); });
        const range = c => c.rule ? [Number(c.rule.rate_min), Number(c.rule.rate_max)] : null;
        shell('Commission on partner deals: eligible value (before GST, less pass-through, refunds and disputed amounts) x rate, inside the range set for the partner\'s category. It can be approved only after the customer has paid in full, and paid out only after approval. A paid commission is never changed: if the customer is later refunded, the order cancelled or a receipt reversed, the amount to take back is listed under "To recover" and is set off against the partner\'s next payout.',
          `<div class="kpis" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,190px),1fr))"><div class="kpi"><div class="v">${money(sum(['pending', 'awaiting_customer_payment']))}</div><div class="l">Waiting for customer payment</div></div>
            <div class="kpi"><div class="v">${money(sum(['under_review']))}</div><div class="l">To review</div></div><div class="kpi"><div class="v">${money(sum(['approved', 'payable']))}</div><div class="l">Approved, to pay</div></div>
            <div class="kpi"><div class="v">${money(C.filter(c => c.status === 'paid').reduce((a, c) => a + paidOf(c), 0))}</div><div class="l">Paid out</div></div>
            <div class="kpi" id="lpToRecover"><div class="v">${money(toRecover)}</div><div class="l">To recover from partners</div></div>
            <div class="kpi" id="lpToReturn"><div class="v">${money(toReturn)}</div><div class="l">Owed back to partners</div></div></div>` +
          table(['Partner', 'Order', '#Eligible value', '#Rate', '#Commission', 'Status', ''], C.map(c => `<tr><td>${esc(c.partner.full_name || '')}<span class="sub">${esc(c.partner.partner_code || '')} · ${esc(c.partner.category || '')}</span></td>
            <td>${esc(c.order.order_no || '')}<span class="sub">${fmtD(c.transaction_date)}</span></td><td class="num">${money(c.status === 'paid' && c.paid_eligible != null ? c.paid_eligible : c.eligible_amount)}</td><td class="num">${Number(c.rate_pct)}%</td><td class="num">${money(c.status === 'paid' ? paidOf(c) : c.amount)}</td>
            <td>${stBadge(c.status)}${clawed[c.id] > 0.004 ? (bal(c.partner_user_id) > 0.004 ? `<span class="sub"><b>To recover ${money(clawed[c.id])}</b>: the order was refunded, cancelled or a receipt was reversed after this was paid</span>` : `<span class="sub">${money(clawed[c.id])} of this was no longer due after it was paid; it has been recovered or settled (see the entries below)</span>`) : ''}</td><td><div class="rowbtns">${c.status === 'under_review' ? btn('approve', c.id, 'Approve', 'primary') : ''}${c.status === 'payable' ? btn('payout', c.id, 'Record payout', 'primary') : ''}${c.status !== 'paid' ? btn('adjust', c.id, 'Adjust rate') : ''}</div></td></tr>`), 'No commissions yet.') +
          `<h2 style="margin:1.4rem 0 .6rem">Payouts</h2><p class="muted small" style="margin:0 0 .6rem">Commission covered, less any amount set off for an earlier over-payment, plus any amount owed back to the partner, less tax deducted at source = the money sent to the partner.</p>` + table(['Paid on', 'Partner', '#Commission', '#Set off', '#Tax deducted', '#Sent to partner', 'Reference'], Y.map(y => `<tr><td>${fmtD(y.paid_on)}</td><td>${esc((y.partner || {}).full_name || '')}<span class="sub">${esc((y.partner || {}).partner_code || '')}</span></td><td class="num">${money(y.amount)}</td><td class="num">${Number(y.recovered_amount || 0) < 0 ? '+ ' + money(-y.recovered_amount) + '<span class="sub">paid back to the partner</span>' : money(y.recovered_amount || 0)}</td><td class="num">${money(y.tds_amount)}</td><td class="num">${money(Number(y.amount) - Number(y.recovered_amount || 0) - Number(y.tds_amount || 0))}</td><td>${esc(y.payment_reference)}</td></tr>`), 'No payouts yet.') +
          `<h2 style="margin:1.4rem 0 .6rem">To recover</h2><p class="muted small" style="margin:0 0 .6rem">Commission already paid that is no longer due. It is taken out of the partner's next payout automatically. If the partner pays it back directly, or you decide not to collect it, record that here; both are kept in the audit log.</p>` +
          `<div id="lpOwed">` + table(['Partner', '#Still to recover', ''], owed.map(k => `<tr><td>${esc(owes[k].partner.full_name || '')}<span class="sub">${esc(owes[k].partner.partner_code || '')}</span></td><td class="num">${money(owes[k].bal)}</td><td><div class="rowbtns">${btn('repaid', k, 'Record repayment', 'primary')}${btn('writeoff', k, 'Write off')}</div></td></tr>`), 'Nothing to recover from any partner.') + `</div>` +
          (dueTo.length ? `<h2 style="margin:1.4rem 0 .6rem">Owed back to partners</h2><p class="muted small" style="margin:0 0 .6rem">Money taken from the partner for a commission that is due again, for example when a bounced customer payment was paid after all. It is added to the partner's next payout automatically. If you pay it on its own, record that payment here.</p><div id="lpDueTo">` + table(['Partner', '#Owed to the partner', ''], dueTo.map(k => `<tr><td>${esc(owes[k].partner.full_name || '')}<span class="sub">${esc(owes[k].partner.partner_code || '')}</span></td><td class="num">${money(-owes[k].bal)}</td><td><div class="rowbtns">${btn('giveback', k, 'Record payment to partner', 'primary')}</div></td></tr>`), '') + `</div>` : '') +
          ((X || []).length ? `<h2 style="margin:1.4rem 0 .6rem">Recovery entries</h2><div id="lpRecLines">` + table(['When', 'Partner', 'Entry', 'Order', '#Amount', 'Reference'], X.map(x => `<tr><td>${fmtDT(x.at)}</td><td>${esc((x.partner || {}).full_name || '')}<span class="sub">${esc((x.partner || {}).partner_code || '')}</span></td><td>${esc(REC_KIND[x.kind] || words(x.kind))}${x.reason && !/^Set off/.test(x.reason) ? `<span class="sub">${esc(x.reason)}</span>` : ''}</td><td>${esc(x.order_no || '')}</td><td class="num">${Number(x.amount) > 0 ? '+' : '-'} ${money(Math.abs(Number(x.amount)))}</td><td>${esc(x.reference || '')}</td></tr>`), '') + `</div>` : ''));
        const recDialog = (uid, kind) => { const o = owes[uid]; if (!o) return; const paid = kind === 'repaid';
          modal(paid ? 'Record a repayment from the partner' : 'Write off an amount', `<p class="muted small">${esc(o.partner.full_name || '')}: ${money(o.bal)} is still to be recovered. ${paid ? 'Enter what the partner has paid back and the bank reference.' : 'Writing off means this amount will not be collected. It is recorded with your reason and cannot be undone.'}</p>
            <div class="fields"><label>Amount (at most ${money(o.bal)})<input name="amount" type="number" min="0.01" max="${o.bal}" step="0.01" required value="${o.bal.toFixed(2)}"></label>${paid ? '<label>Bank reference<input name="ref" required minlength="3"></label>' : '<input type="hidden" name="ref" value="">'}
            <label class="full">Reason (kept in the audit log)<input name="reason" required minlength="5"></label></div>`,
          f => { const a = numOf(f, 'amount'); if (a <= 0 || a > o.bal + 0.001) throw new Error('The amount must be above zero and at most ' + money(o.bal)); return save(() => API.recordRecovery(uid, kind, a, txt(f, 'ref'), txt(f, 'reason')), paid ? 'Repayment recorded' : 'Amount written off'); }); };
        const backDialog = uid => { const o = owes[uid], d = due(uid); if (!o || !d) return;
          modal('Record a payment to the partner', `<p class="muted small">${money(d)} is owed to ${esc(o.partner.full_name || 'this partner')}. Pay it from the bank first, then record it here.</p>
            <div class="fields"><label>Amount paid (at most ${money(d)})<input name="amount" type="number" min="0.01" max="${d}" step="0.01" required value="${d.toFixed(2)}"></label><label>Bank reference<input name="ref" required minlength="3"></label>
            <label class="full">Reason (kept in the audit log)<input name="reason" required minlength="5"></label></div>`,
          f => { const a = numOf(f, 'amount'); if (a <= 0 || a > d + 0.001) throw new Error('The amount must be above zero and at most ' + money(d)); return save(() => API.recordRecovery(uid, 'returned', a, txt(f, 'ref'), txt(f, 'reason')), 'Payment to the partner recorded'); }); };
        onAct({
          giveback: uid => backDialog(uid),
          approve: async id => { const c = C.find(x => x.id === id); if (await askConfirm(`Approve commission of ${money(c.amount)} for ${c.partner.full_name || 'this partner'}?`, 'Approve')) run(() => API.approveCommission(id), 'Commission approved'); },
          adjust: id => { const c = C.find(x => x.id === id), R = range(c);
            if (!R) { fail(new Error('No commission rule is recorded for this commission, so its rate cannot be changed here.')); return; }
            modal('Adjust commission rate', `<p class="muted small">${R[0] === R[1] ? `The rate for this partner's category is fixed at ${R[0]}%, so it cannot be changed here.` : `The rate must stay between ${R[0]}% and ${R[1]}%, the range set for this partner's category.`} To pay a rate outside it, a commission rule for this partner has to be set first; that change is recorded in the audit log.</p>
              <div class="fields"><label>Rate % (${R[0]} to ${R[1]})<input name="rate" type="number" min="${R[0]}" max="${R[1]}" step="0.01" required value="${Number(c.rate_pct)}"></label><label class="full">Reason (kept in the audit log)<input name="reason" required minlength="5"></label></div>`,
            f => { const v = numOf(f, 'rate'); if (v < R[0] || v > R[1]) throw new Error(`The rate must be between ${R[0]}% and ${R[1]}% for this partner's category`); return save(() => API.adjustCommission(id, v, txt(f, 'reason')), 'Commission adjusted'); }); },
          payout: id => { const c = C.find(x => x.id === id), off = Math.min(bal(c.partner_user_id), Number(c.amount)), add = due(c.partner_user_id), most = r2(Number(c.amount) - off + add);
            modal('Record a commission payout', `<p class="muted small">${esc(c.partner.full_name || '')}: commission ${money(c.amount)}.${off > 0 ? ` <b>${money(off)} is to be recovered from this partner and is set off against this payout first.</b>` : ''}${add > 0 ? ` <b>${money(add)} is owed back to this partner and is added to this payout.</b>` : ''} Money to send = ${money(most)} less the tax deducted.</p><div class="fields"><label>Paid on<input name="on" type="date" required max="${today()}" value="${today()}"></label>
              <label>Tax deducted at source (at most ${money(most)})<input name="tds" type="number" min="0" max="${most}" step="0.01" value="0"></label><label class="full">Bank reference<input name="ref" required minlength="4"></label></div>`,
            f => { const td = numOf(f, 'tds'); if (td < 0 || td > most + 0.001) throw new Error('Tax deducted cannot be more than ' + money(most)); return save(() => API.recordPayout(c.partner_user_id, [id], txt(f, 'on'), txt(f, 'ref'), td), 'Payout recorded'); }); },
          repaid: uid => recDialog(uid, 'repaid'),
          writeoff: uid => recDialog(uid, 'written_off')
        });
      }

      if (tab === 'mail') {
        const X = await API.mail(); if (stale(tok)) return;
        const count = s => X.filter(m => m.state === s).length;
        const mBadge = m => m.state === 'sent' ? badge('sent', 'won') : m.state === 'failed' ? badge('failed', 'lost') : m.state === 'skipped' ? badge('not sent', 'st') : badge('being sent', 'st');
        const when = m => m.sent_at || m.failed_at || m.claimed_at || m.created_at;
        shell('The automatic emails of Launch + Partners and the password reset links: what was sent, to which address, about which enquiry and CRM lead, when, and the result (the latest 300). Automatic emails go out from noreply@anvaaya.co.in (Anvaaya Team). The row is written by the same step that sends the email, a sent email also adds one line to the history of its CRM lead, and rows cannot be edited or deleted. Not listed: emails you write yourself, and the short "your password was changed" notice that the sign-in service sends by itself.',
          `<div class="kpis" id="lpMailKpis" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,190px),1fr))"><div class="kpi"><div class="v">${count('sent')}</div><div class="l">Sent</div></div><div class="kpi"><div class="v">${count('failed')}</div><div class="l">Failed</div></div><div class="kpi"><div class="v">${count('skipped')}</div><div class="l">Not sent (rule)</div></div><div class="kpi"><div class="v">${count('claimed')}</div><div class="l">Being sent</div></div></div>`
          + (ctx.mock ? '<p class="muted small" id="lpMailNote">Preview: these are sample rows. Automatic sending is switched off, so nothing has been emailed.</p>' : '')
          + table(['When', 'Register', 'To', 'Email', 'About', 'From', 'Result'], X.map(m => `<tr data-am="${esc(m.ref)}"><td>${fmtDT(when(m))}</td><td><span class="nowrap">${esc(m.ref)}</span></td><td>${esc(m.to_email)}</td>
            <td>${esc(MAIL_TPL[m.template] || words(m.template))}<span class="sub">${esc(m.subject || '')}</span><span class="sub">Template ${esc(m.template)} · version ${esc(m.template_version)}</span></td>
            <td>${m.about_ref ? `<span class="nowrap">${esc(m.about_ref)}</span>` : ''}<span class="sub">${m.crm_lead_id ? 'Lead ' + leadLink(m.crm_lead_id) : 'No CRM lead'}</span></td>
            <td>${esc(m.from_email)}<span class="sub">${m.sent_by === 'sign-in service' ? 'Sent by the sign-in service' : m.reply_to ? 'Replies go to ' + esc(m.reply_to) : 'Replies are not read'}</span></td>
            <td>${mBadge(m)}${m.state === 'skipped' && m.skip_reason ? `<span class="sub">${esc(m.skip_reason)}</span>` : ''}${m.state === 'failed' ? `<span class="sub">${esc(m.error || '')}${m.attempts ? ' (attempt ' + esc(m.attempts) + ')' : ''}</span>` : ''}</td></tr>`), 'No automatic email has been recorded yet.'));
      }

      if (tab === 'audit') {
        const A = await API.audit(); if (stale(tok)) return;
        const j = v => v == null ? '' : esc(Object.entries(v).filter(([, x]) => x != null && typeof x !== 'object').slice(0, 6).map(([k, x]) => words(k) + ': ' + x).join(' · '));
        shell('Every change made in this section, orders placed or cancelled by customers, accepted agreements, and changes to names and contact details: who, when, what, and the values before and after. What people edit in their own Launch profile, skills and plans is not listed. Entries cannot be edited or deleted.',
          table(['When', 'Who', 'Action', 'Record', 'Before', 'After', 'Reason'], A.map(a => `<tr><td>${fmtDT(a.at)}</td><td>${esc(a.actor_email || 'system')}</td><td>${esc(a.action)}</td>
            <td>${esc(words(String(a.entity || '').replace(/^lp_/, '')))}<span class="sub">${esc(String(a.entity_id || '').slice(0, 40))}</span></td><td class="small">${j(a.before)}</td><td class="small">${j(a.after)}</td><td>${esc(a.reason || '')}</td></tr>`), 'Nothing recorded yet.'));
      }
    }
    return { screens: { lp: Screen }, isSuper };
  };
})();
