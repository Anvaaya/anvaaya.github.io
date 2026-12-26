/* Anvaaya Launch + Partners - signed-in pages: /account/ (sign in, invitation) and /launch/app/ (customer dashboard).
   Live mode: supabase-js v2 (pinned, integrity-checked) + row-level security. Every rule is enforced by the database;
   this file only shows what the database returns. MOCK mode (preview): invented sample data in this browser only.
   Every value from the data is HTML-escaped before it is put on the page. A field being typed in is never redrawn. */
(() => {
  'use strict';
  const HASH0 = location.hash;                          // as the page was opened (a reset link carries its codes here; they are cleared from the address bar)
  const CFG = window.LP_CONFIG || {};
  if (window.top !== window.self) { document.documentElement.innerHTML = ''; return; }      // never run inside a frame
  document.documentElement.classList.add('js');
  const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
  const SUPABASE_SRI = 'sha384-0w2KAL2YHP6wKOkUDzkCDGgVvfmHnj02DHeQ6XcHOgTfFsGyonKOpShMH1x6nk9o';
  const PAGE = document.body.getAttribute('data-page');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = v => v == null ? '' : String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = v => '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: Number(v) % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtD = v => { if (!v) return ''; const d = new Date(v); return isNaN(d) ? '' : `${String(d.getDate()).padStart(2, '0')}-${MON[d.getMonth()]}-${d.getFullYear()}`; };
  const words = s => String(s == null ? '' : s).replace(/_/g, ' ');
  const must = r => { if (r.error) throw new Error(r.error.message || 'Request failed'); return r.data; };
  let toastT;
  const toast = (msg, bad) => { const t = $('#toast'); if (!t) return; t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(() => (t.className = 'toast'), bad ? 6000 : 2600); };
  const fail = e => { console.warn(e); toast(friendly(e), true); };
  const friendly = e => { const m = (e && e.message) || String(e);
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Could not reach the server. Please check your connection and try again.';
    if (/row-level security|permission denied|not allowed/i.test(m)) return 'This action is not available for your account.';
    return m.charAt(0).toUpperCase() + m.slice(1); };
  // one password rule everywhere: these pages, the database (invitations) and the sign-in service
  const PW_NEED = { len: 'at least 12 characters', lower: 'a small letter', upper: 'a capital letter', digit: 'a number', symbol: 'a symbol such as ! ? @ #' };
  const pwNeed = keys => { const w = keys.map(k => PW_NEED[k]); return 'Please add what is missing. The password needs ' + (w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' : '') + w[w.length - 1] + '.'; };
  const PW_WHY = { short: pwNeed(['len']), lower: pwNeed(['lower']), upper: pwNeed(['upper']), digit: pwNeed(['digit']), symbol: pwNeed(['symbol']), long: 'Use at most 72 characters.', spaces: 'The password cannot start or end with a space.',
    email: 'The password cannot contain your email address.', common: 'That password is too common. Please choose another.' };
  // the same list and steps as lp__pw_problem in the database (a test compares the two); no outside service is asked
  const PW_WORDS = 'administrator jaishriram qwertyuiop asdfghjkl bangalore bengaluru hyderabad qazwsxedc september wednesday abcdefgh baseball business changeme computer december february football iloveyou internet november omsairam passcode password passwort princess saturday starwars sunshine superman thursday whatever anvaaya chennai company cricket default freedom hanuman january kolkata krishna lakshmi letmein michael october tuesday welcome zxcvbnm abcdef access asdfgh august autumn azerty batman bharat dragon friday ganesh master monday monkey mumbai office qazwsx qwerty qwertz sairam secret shadow spring summer sunday winter zxcvbn admin april delhi guest hello india login march shiva abcd asdf july june love pass pune root temp test user zxcv abc edc qaz wsx'.split(' ');
  const pwCommon = pw => { const low = String(pw || '').toLowerCase(); if (new Set(low).size < 5 || /(012345|123456|234567|345678|456789|567890|098765|987654|876543|765432|654321)/.test(low)) return true;
    const map = { '@': 'a', 4: 'a', 0: 'o', 3: 'e', 1: 'i', '!': 'i', $: 's', 5: 's', 7: 't' };
    return [low, low.replace(/^[0-9]+/, '').replace(/[^a-z]+$/, '').replace(/[@4031!$57]/g, c => map[c])].some(t => { const core = t.replace(/[^a-z]/g, ''), rest = PW_WORDS.reduce((x, w) => x.split(w).join(''), core); return rest !== core && rest.length < 4; }); };
  window.LP_PW_COMMON = pwCommon;                      // the preview data uses the same function
  const BUDGET = [['under_5k', 'Under ₹5,000'], ['5k_15k', '₹5,000 to ₹15,000'], ['15k_30k', '₹15,000 to ₹30,000'], ['30k_plus', 'Above ₹30,000'], ['undecided', 'Not decided yet']];
  const STATUS = { placed: ['Awaiting payment', 'wait'], invoiced: ['Invoice sent', 'wait'], part_paid: ['Part paid', 'wait'], paid: ['Paid', 'ok'], cancelled: ['Cancelled', 'bad'], refunded: ['Refunded', 'bad'], disputed: ['Under review', 'bad'] };

  function ask(title, body, okLabel) {
    return new Promise(resolve => {
      const back = document.activeElement, m = document.createElement('div');
      m.className = 'dlg';
      m.innerHTML = `<div class="card" role="alertdialog" aria-modal="true" aria-labelledby="dlgT"><h2 id="dlgT">${esc(title)}</h2>${body}
        <div class="act"><button class="btn ghost" type="button" data-no>Cancel</button><button class="btn" type="button" data-yes>${esc(okLabel)}</button></div></div>`;
      document.body.appendChild(m);
      const yes = $('[data-yes]', m), no = $('[data-no]', m);
      const done = v => { m.remove(); if (back && back.focus) { try { back.focus(); } catch (e) { /* gone */ } } resolve(v); };
      yes.onclick = () => done(true); no.onclick = () => done(false);
      m.addEventListener('click', e => { if (e.target === m) done(false); });
      m.addEventListener('keydown', e => { if (e.key === 'Escape') done(false); if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === yes ? no : yes).focus(); } });
      no.focus();
    });
  }

  // a message beside the field it is about (and focus moved there); it clears as soon as the person types
  const bad = (f, key, msg) => { const el = (f && f.elements && f.elements[key]) || document.getElementById(key); if (!el) return toast(msg, true);
    const fld = el.closest('.fld') || el.parentElement; let e = fld.querySelector('.err'); if (!e) { e = document.createElement('p'); e.className = 'err'; fld.appendChild(e); }
    e.textContent = msg; fld.classList.add('bad'); el.setAttribute('aria-invalid', 'true'); try { el.focus(); } catch (x) { /* hidden */ }
    const clear = () => { fld.classList.remove('bad'); el.removeAttribute('aria-invalid'); el.removeEventListener('input', clear); el.removeEventListener('change', clear); }; el.addEventListener('input', clear); el.addEventListener('change', clear); };
  // what the person has typed but not saved, in every form except the one being sent: put back after the screen is redrawn
  const keepTyped = skip => { const kept = $$('#view input[id], #view textarea[id], #view select[id]').filter(el => el.form !== skip && (el.type === 'checkbox' ? el.checked !== el.defaultChecked : el.tagName === 'SELECT' ? Array.from(el.options).some(o => o.selected !== o.defaultSelected) : el.value !== el.defaultValue))
      .map(el => ({ id: el.id, v: el.type === 'checkbox' ? el.checked : el.value })); const y = window.scrollY, act = document.activeElement && document.activeElement.id;
    return () => { kept.forEach(k => { const el = document.getElementById(k.id); if (!el) return; if (el.type === 'checkbox') el.checked = k.v; else el.value = k.v; }); window.scrollTo(0, y); const a = act && document.getElementById(act); if (a) { try { a.focus({ preventScroll: true }); } catch (x) { /* gone */ } } }; };
  let acting = false;                                  // one action at a time: a second click while the first is being saved is ignored
  let lastEl = null;                                   // the button or form the person last used: that is the one shown as busy
  document.addEventListener('click', e => { const b = e.target && e.target.closest && e.target.closest('button'); if (b) lastEl = b; }, true);
  document.addEventListener('submit', e => { lastEl = e.target; }, true);
  const runAct = async (fn, ok, route) => { if (acting) return; acting = true; const src = lastEl && lastEl.isConnected ? lastEl : null, form = src ? (src.tagName === 'FORM' ? src : src.form) : null,
      b = src ? (src.tagName === 'FORM' ? src.querySelector('button[type=submit],button:not([type])') : src) : null;
    if (b) busy(b, true); try { const r = await fn(); const back = keepTyped(form); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); await route(true); back(); } catch (e) { if (b && b.isConnected) busy(b, false); fail(e); } finally { acting = false; } };
  const journey = (steps, label) => { const cur = steps.findIndex(x => !x[1]); return `<ol class="journey" aria-label="${esc(label)}">${steps.map((x, i) => `<li class="${x[1] ? 'done' : i === cur ? 'now' : ''}"><i aria-hidden="true">${x[1] ? '✓' : i + 1}</i><span>${esc(x[0])}<small>${x[1] ? 'Done' : i === cur ? 'Now' : 'Later'}</small></span></li>`).join('')}</ol>`; };
  const noAccess = (title, email, mail, other) => { const sh = $('#app'); sh.classList.add('solo'); $('#side').hidden = true;
    $('#view').innerHTML = `<div class="panel narrow"><p class="eyebrow">Signed in as ${esc(email)}</p><h1>${esc(title)}</h1><p>This account does not have access to this area. If you think this is a mistake, email <a href="mailto:${mail}">${mail}</a>.</p>
      <div class="acts">${other ? `<a class="btn" href="${other[0]}">${esc(other[1])}</a>` : ''}<button class="btn ghost" type="button" id="soloOut">Sign out and use another account</button></div></div>`;
    $('#soloOut').addEventListener('click', async () => { await API.signOut(); go('/account/'); }); };
  // a new version of the terms or the privacy notice: read and accept it before going on. True = the screen is taken.
  const DOCS = { terms: ['Terms', '/legal/terms/'], privacy: ['Privacy notice', '/legal/privacy/'] };
  const docsGate = async (email, mail) => { let due = {}; try { due = (await API.docsDue()) || {}; } catch (e) { return false; }
    const k = Object.keys(DOCS).filter(x => due[x]); if (!k.length) return false; const sh = $('#app'); sh.classList.add('solo'); $('#side').hidden = true;
    const names = k.map(x => `<a href="${DOCS[x][1]}" target="_blank" rel="noopener">${DOCS[x][0]}</a>`).join(' and the ');
    $('#view').innerHTML = `<div class="panel narrow" id="docsGate"><p class="eyebrow">Signed in as ${esc(email)}</p><h1>Please accept the new version</h1><p>We have updated the ${names} since you last accepted ${due.terms ? 'them' : 'it'}. Please read ${due.terms ? 'them' : 'it'} before you continue.</p>
      <ul class="plain">${k.map(x => `<li>${DOCS[x][0]}, version ${esc(due[x])}</li>`).join('')}</ul>
      <form class="f" id="docsForm" novalidate><div class="msg" id="docsErr" role="alert" tabindex="-1"></div><div class="fld"><label class="check" for="docs-ok"><input id="docs-ok" type="checkbox"><span>I have read and accept the ${k.map(x => DOCS[x][0]).join(' and the ')}.</span></label></div>
      <p class="note">If you do not agree, write to <a href="mailto:${mail}">${mail}</a>. Your account and your orders stay as they are.</p>
      <div class="acts"><button class="btn" type="submit" id="docsBtn">Accept and continue</button><button class="btn ghost" type="button" id="docsOut">Sign out</button></div></form>
      </div>`;
    const say = m => { const e = $('#docsErr'); e.textContent = m; e.classList.add('bad'); e.focus(); };
    $('#docsOut').addEventListener('click', async () => { await API.signOut(); go('/account/'); });
    $('#docsForm').addEventListener('submit', async e => { e.preventDefault(); if (!$('#docs-ok').checked) return say('Please tick the box to accept.'); const b = $('#docsBtn'); if (b.disabled) return; busy(b, true, 'Saving...');
      try { const r = await API.docsAccept(due); if (r && r.state === 'done') return location.reload(); busy(b, false); say('A newer version was published just now. Please reload this page.'); } catch (x) { busy(b, false); say(friendly(x)); } });
    return true; };
  const loadFail = (e, again) => { $('#view').innerHTML = `<div class="panel"><h2>Could not load your data</h2><p>${esc(friendly(e))}</p><p><button class="btn" type="button" id="retryLoad">Try again</button></p></div>`; $('#retryLoad').addEventListener('click', () => again()); };
  const https = v => v && /^www\./i.test(v) ? 'https://' + v : v;      // a link typed without https:// is completed, not refused

  // ================================================================== data: live
  function Live(sb, second) {
    const rpc = async (fn, args) => must(await sb.rpc(fn, args || {}));
    let uid = null, rs = null;
    return {
      session: async () => { const s = (await sb.auth.getSession()).data.session; uid = s ? s.user.id : null; return s ? { email: s.user.email } : null; },
      signIn: async (email, pw) => { const r = await sb.auth.signInWithPassword({ email, password: pw }); if (r.error) throw new Error('The email or password is not correct.'); uid = r.data.user.id; },
      signOut: async () => { await sb.auth.signOut(); uid = null; },
      // forgotten password: the sign-in provider's own mailer sends the one-time link (one hour, single use); this page holds no mail login.
      // The answer is the same whether or not the address has an account.
      reset: {
        request: async email => { try { await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/account/' }); } catch (e) { /* never reveals anything */ } return {}; },
        check: async () => { if (/error_code=otp_expired|error=access_denied/.test(HASH0)) return { state: 'expired' };
          // the email carries #reset=<one-time code>. Mail systems open links by themselves to scan them, so nothing is used up here: only the button (open) does that
          if (/^#reset=[A-Za-z0-9_-]{20,200}$/.test(HASH0)) return { state: 'confirm', code: HASH0.slice(7) }; if (/^#reset=/.test(HASH0)) return { state: 'expired' };
          if (!/[#&]type=recovery(&|$)/.test(HASH0)) return { state: 'none' };
          // the library is told never to read a session from an address (see createClient below), so the one-time codes of a reset link are handed over here.
          // They go to a second connection that lives only in this page's memory: opening the link does not sign this browser in, and the session of the link is ended in finish()
          const q = new URLSearchParams(HASH0.slice(1)), r = await (rs = second()).auth.setSession({ access_token: q.get('access_token') || '', refresh_token: q.get('refresh_token') || '' }), u = !r.error && r.data && r.data.session && r.data.session.user; return u ? { state: 'ok', email: u.email } : { state: 'expired' }; },
        open: async code => { const r = await (rs = second()).auth.verifyOtp({ token_hash: code, type: 'recovery' }), u = !r.error && r.data && r.data.session && r.data.user;
          if (u) return { state: 'ok', email: u.email }; if (r.error && !(r.error.status >= 400 && r.error.status < 500 && r.error.status !== 429)) throw r.error; if (r.error && r.error.status === 429) throw new Error('Too many tries just now. Please wait a minute and press the button again.'); return { state: 'expired' }; },
        finish: async pw => { const r = await rs.auth.updateUser({ password: pw }); if (r.error) throw new Error(/different from the old/i.test(r.error.message) ? 'Please choose a password you have not used here before.'
          : r.error.code === 'weak_password' || /weak|at least|characters/i.test(r.error.message) ? ((r.error.reasons || []).includes('pwned') || /known to be weak|leaked|pwned/i.test(r.error.message) ? 'This password was refused because it appears in known lists of stolen passwords. Please choose another.' : 'This password was refused. Use at least 12 characters with a small letter, a capital letter, a number and a symbol such as ! ? @ #.')
          : /current password|reauthent/i.test(r.error.message) ? 'This page was opened without a valid reset link. Please ask for a new one.' : /session|expired|jwt/i.test(r.error.message) ? 'This reset link has expired. Please ask for a new one.' : 'We could not save the new password just now. Please try again.'); 
          // the session of a reset link may change the password without the current one: end it, and every other open session of this person.
          // Nobody is signed in by a reset link: the person signs in with the new password, as always
          const out = async () => { try { return !(await rs.auth.signOut({ scope: 'global' })).error; } catch (e) { return false; } };
          const all = await out() || await out();
          try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* this browser had no session */ } uid = null; return all ? 'done' : 'partly'; }
      },
      docsDue: () => rpc('lp_documents_due'),
      docsAccept: v => rpc('lp_accept_documents', { p_versions: v }),
      inviteCheck: t => rpc('lp_invite_check', { p_token: t }),
      inviteActivate: (t, pw, accept) => rpc('lp_invite_activate', { p_token: t, p_password: pw, p_accept: accept, p_versions: CFG.POLICY_VERSIONS || {} }),
      inviteAccept: (t, accept) => rpc('lp_invite_accept', { p_token: t, p_accept: accept, p_versions: CFG.POLICY_VERSIONS || {} }),      // a person who already has a login adds the invited area to it
      me: () => rpc('lp_me'),
      account: async () => must(await sb.from('lp_user_profiles').select('full_name,email,phone,country,contact_pref,linkedin_url').eq('user_id', uid).maybeSingle()),
      saveAccount: async a => { must(await sb.from('lp_user_profiles').update(a).eq('user_id', uid)); },
      launch: async () => must(await sb.from('lp_launch_profiles').select('*').eq('user_id', uid).maybeSingle()),
      saveLaunch: async (p, exists) => { if (exists) must(await sb.from('lp_launch_profiles').update(p).eq('user_id', uid)); else must(await sb.from('lp_launch_profiles').insert({ ...p, user_id: uid })); },
      skills: async () => must(await sb.from('lp_profile_skills').select('id,skill,level').eq('user_id', uid).order('id')),
      addSkill: async (skill, level) => { must(await sb.from('lp_profile_skills').insert({ user_id: uid, skill, level })); },
      removeSkill: async id => { must(await sb.from('lp_profile_skills').delete().eq('id', id).eq('user_id', uid)); },
      latestRec: async () => must(await sb.from('lp_recommendations').select('id,generated_at,engine,input_snapshot,items').eq('user_id', uid).order('generated_at', { ascending: false }).limit(1).maybeSingle()),
      generate: () => rpc('lp_generate_recommendations'),
      plan: async () => must(await sb.from('lp_business_plans').select('id,title,direction,status,recommendation_id').eq('user_id', uid).eq('status', 'selected').maybeSingle()),
      selectDirection: (rec, index, title) => rpc('lp_select_direction', { p_recommendation: rec, p_index: index, p_title: title || null }),
      savePlan: async (id, title, direction) => { must(await sb.from('lp_business_plans').update({ title, direction }).eq('id', id).eq('user_id', uid)); },
      packages: async () => must(await sb.from('lp_packages').select('code,name,price,price_includes_gst,gst_rate,inclusions,exclusions,limits,sort_order').order('sort_order')),
      placeOrder: code => rpc('lp_place_order', { p_package_code: code }),
      cancelOrder: id => rpc('lp_cancel_order', { p_order: id }),
      pApply: p => rpc('lp_partner_apply', { p }),
      pAccept: v => rpc('lp_partner_accept_agreement', { p_version: v }),
      pTerms: () => rpc('lp_partner_commission_terms'),
      pLeads: async () => must(await sb.from('lp_partner_leads').select('id,lead_no,company,contact_person,interested_service,status,status_note,protected_until,followup_date,notes,created_at').eq('partner_user_id', uid).order('created_at', { ascending: false })),
      pRegisterLead: p => rpc('lp_partner_register_lead', { p }),
      pUpdateLead: async (id, followup_date, notes) => { must(await sb.from('lp_partner_leads').update({ followup_date, notes }).eq('id', id).eq('partner_user_id', uid)); },
      pLedger: () => rpc('lp_partner_ledger'),
      pOverview: () => rpc('lp_partner_overview'),
      pRecoveries: () => rpc('lp_partner_recoveries'),
      pPayouts: async () => must(await sb.from('lp_commission_payouts').select('id,amount,tds_amount,recovered_amount,paid_on,payment_reference').eq('partner_user_id', uid).order('paid_on', { ascending: false })),
      pDemos: () => rpc('lp_partner_demo_library'),
      orders: async () => { const [o, i, p] = await Promise.all([sb.from('lp_orders').select('id,order_no,amount_taxable,amount_tax,amount_total,refunded_gross,status,created_at').eq('customer_user_id', uid).order('created_at', { ascending: false }),
        sb.from('lp_order_items').select('order_id,description'), sb.from('lp_payments').select('order_id,amount,received_on,reference,status')]);
        const I = must(i), P = must(p); return must(o).map(x => ({ ...x, items: I.filter(y => y.order_id === x.id), payments: P.filter(y => y.order_id === x.id && y.status === 'recorded') })); }
    };
  }

  // ================================================================== /partners/app/
  const PSECTIONS = [['overview', 'Overview'], ['application', 'Application'], ['terms', 'Commission terms'], ['leads', 'My leads'], ['commissions', 'Commissions'], ['demos', 'Demo library']];
  const PCAT = { referral: 'Referral partner', sales: 'Sales partner', implementation: 'Implementation partner', strategic: 'Strategic partner' };
  const LSTATUS = { rejected: ['Not accepted', 'bad'], submitted: ['Received', 'wait'], under_review: ['Under review', 'wait'], approved: ['Approved', 'ok'], duplicate: ['Not accepted: already known', 'bad'], contacted: ['Contacted', 'ok'], qualified: ['Qualified', 'ok'],
    demo_scheduled: ['Demo scheduled', 'ok'], proposal_sent: ['Proposal sent', 'ok'], negotiation: ['In negotiation', 'ok'], won: ['Won', 'ok'], lost: ['Lost', 'bad'], disqualified: ['Not taken forward', 'bad'] };
  const CSTATUS = { pending: ['Pending', 'wait'], awaiting_customer_payment: ['Awaiting customer payment', 'wait'], under_review: ['Under review by Anvaaya', 'wait'], approved: ['Approved', 'ok'], payable: ['Payable', 'ok'], paid: ['Paid', 'ok'], reversed: ['Withdrawn', 'bad'], disputed: ['On hold: disputed', 'bad'] };
  const AGREEMENT_VERSION = '2026-12-draft';
  async function PartnerApp() {
    const s = await API.session();
    if (!s) return toSignIn();
    let me; try { me = await API.me(); } catch (e) { me = null; }
    $('#whoName').textContent = s.email; $('#app').hidden = false;
    $('#signOut').addEventListener('click', async () => { await API.signOut(); go('/account/'); });
    if (!me || !me.has_profile || me.is_staff) return noAccess('This area is for Anvaaya partners', s.email, 'partner@anvaaya.co.in', me && (me.roles || []).includes('launch_customer') ? ['/launch/app/', 'Go to my Launch workspace'] : null);
    if (await docsGate(s.email, 'partner@anvaaya.co.in')) return;
    let tok = 0; const S = {};
    const state = () => me.partner ? me.partner.status : me.application ? me.application.status : 'none';
    const approved = () => ['pending_agreement', 'active'].includes(state());
    const agreementNew = () => { const v = S.terms && S.terms.agreement_version; return state() === 'active' && !!me.partner.agreement_version && !!v && me.partner.agreement_version !== v; };
    const load = async () => {
      me = await API.me(); const st = state();
      S.terms = approved() ? await API.pTerms() : null;
      if (!S.account) { try { S.account = await API.account(); } catch (e) { S.account = null; } }
      if (st === 'active') [S.leads, S.ledger, S.over, S.demos, S.rec, S.payouts] = await Promise.all([API.pLeads(), API.pLedger(), API.pOverview(), API.pDemos(), API.pRecoveries(), API.pPayouts()]);
      else { S.leads = []; S.ledger = []; S.over = null; S.demos = []; S.rec = null; S.payouts = []; }
    };
    const V = html => { $('#view').innerHTML = html; };
    const tag = (map, st) => { const x = map[st] || [words(st), '']; return `<span class="tag ${x[1]}">${esc(x[0])}</span>`; };
    const val = (f, k) => { const v = f.elements[k].value.trim(); return v === '' ? null : v; };
    const opts = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === (sel || '') ? 'selected' : ''}>${esc(l)}</option>`).join('');
    const pct = v => String(Number(v)).replace(/\.0+$/, '') + '%';
    const locked = what => `<div class="panel"><h2>${esc(what)}</h2><p class="empty">This opens once your partner account is active: after your application is approved and you have accepted the partner agreement.</p><p><button class="btn ghost" type="button" data-go="overview">Back to overview</button></p></div>`;
    const jsteps = () => { const st = state(), o = S.over || {}; return [['Application', st !== 'none' && st !== 'rejected'], ['Approval', approved() || ['suspended', 'ended'].includes(st)], ['Agreement', st === 'active'], ['First lead', st === 'active' && o.leads_total > 0], ['First commission', st === 'active' && (S.ledger || []).length > 0]]; };
    const steps = () => { const st = state(); return [
      ['Application sent', 'Your background and the kind of partnership you are asking for', st !== 'none'],
      ['Reviewed by Anvaaya', st === 'rejected' ? 'Not approved this time' : 'Every application is read by a person', approved() || ['suspended', 'ended'].includes(st)],
      ['Agreement accepted', 'You read the commission terms and accept the partner agreement', st === 'active'],
      ['Account active', 'Register leads, follow their progress and see your commissions', st === 'active']]; };
    const nav = cur => { $('#side').innerHTML = PSECTIONS.map(([k, l], i) => `<button type="button" data-go="${k}" ${k === cur ? 'aria-current="page"' : ''}><span class="n" aria-hidden="true">${i === 0 ? '•' : i}</span>${esc(l)}</button>`).join('') +
      ((me.roles || []).includes('launch_customer') ? '<p class="later link"><a href="/launch/app/">Go to my Launch workspace</a></p>' : ''); const c = $('#side [aria-current]'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
    const route = async stay => {
      const cur = PSECTIONS.some(x => x[0] === location.hash.slice(2)) ? location.hash.slice(2) : 'overview', t = ++tok;
      try { await load(); } catch (e) { if (t === tok) loadFail(e, route); return; }
      if (t !== tok) return;
      nav(cur); VIEWS[cur](); if (stay !== true) { $('#view').focus({ preventScroll: true }); window.scrollTo(0, 0); }
    };
    const act = (fn, ok) => runAct(fn, ok, route);
    $('#side').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) location.hash = '#/' + b.dataset.go; });
    $('#view').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) location.hash = '#/' + b.dataset.go; });
    window.addEventListener('hashchange', () => route());

    const VIEWS = {
      overview: () => {
        const st = state(), sp = steps(), o = S.over;
        const next = st === 'none' ? ['Tell us about yourself', 'Send your partner application. It takes about five minutes.', 'application', 'Start the application']
          : st === 'submitted' || st === 'under_review' ? ['Your application is with Anvaaya', 'We read every application. You will hear from us by email; there is nothing more to do for now.', null]
          : st === 'rejected' ? ['Your application was not approved', (me.application.rejection_reason ? 'Reason given: ' + me.application.rejection_reason + ' ' : '') + 'You may apply again if your circumstances change.', 'application', 'Open the application']
          : st === 'pending_agreement' ? ['You are approved. One step left', 'Read the commission terms and accept the partner agreement to activate your account.', 'terms', 'Read the terms']
          : agreementNew() ? ['The partner agreement has a new version', 'Please read it again and accept it.', 'terms', 'Read the agreement']
          : st === 'active' ? null : ['Your partner account is not active', 'Please email partner@anvaaya.co.in.', null];
        V(`<h1>Partner area</h1><p class="intro">Welcome, ${esc((((S.account && S.account.full_name) || s.email) + '').split(/[ @]/)[0])}. ${me.partner ? `Partner code <b>${esc(me.partner.code)}</b> · ${esc(PCAT[me.partner.category] || '')}.` : 'This is where your partnership with Anvaaya is managed.'}</p>
          ${journey(jsteps(), 'Your partnership, step by step')}
          ${o ? `<div class="stats"><div><b>${o.leads_total}</b><span>Leads registered</span></div><div><b>${o.leads_open}</b><span>In progress</span></div><div><b>${o.leads_won}</b><span>Won</span></div>
            <div><b>${money(o.commission_awaiting)}</b><span>Commission not yet payable</span></div><div><b>${money(o.commission_payable)}</b><span>Payable</span></div><div><b>${money(o.commission_paid)}</b><span>Paid</span></div>${Number(o.commission_to_recover) > 0 ? `<div><b>${money(o.commission_to_recover)}</b><span>To be recovered from you</span></div>` : Number(o.commission_to_recover) < 0 ? `<div><b>${money(-o.commission_to_recover)}</b><span>Owed back to you</span></div>` : ''}</div>` : ''}
          ${next ? `<div class="panel"><h2>${esc(next[0])}</h2><p>${esc(next[1])}</p>${next[2] ? `<p><button class="btn" type="button" data-go="${next[2]}">${esc(next[3])}</button></p>` : ''}</div>` : `<div class="panel"><h2>What you can do</h2><p>Register a business that has agreed to hear from Anvaaya, follow its progress, and see the commission on any sale that results.</p><p><button class="btn" type="button" data-go="leads">Register a lead</button></p></div>`}
          <div class="panel"><h2>Please keep in mind</h2><p>A partnership does not promise income, leads or customers. Commission is earned only on a completed sale to a customer you introduced, after that customer has paid. There is no payment for bringing in other partners.</p></div>`);
      },
      application: () => {
        const st = state(), a = me.application;
        if (st === 'none' || st === 'rejected') {
          V(`<h1>Partner application</h1><p class="intro">Tell us about your background. Please do not enter your employer's confidential information or customer lists.</p>
            ${st === 'rejected' ? `<div class="panel"><h2>Your earlier application was not approved</h2><p>${a.rejection_reason ? 'Reason given: ' + esc(a.rejection_reason) : 'No reason was recorded.'}</p></div>` : ''}
            <div class="panel"><form class="f" id="appForm" novalidate>
              <div class="row"><div class="fld"><label for="a-loc">City and country</label><input id="a-loc" name="location" maxlength="120" required></div>
                <div class="fld"><label for="a-prof">Current profession</label><input id="a-prof" name="profession" maxlength="120" required></div></div>
              <div class="row"><div class="fld"><label for="a-yrs">Years of experience</label><input id="a-yrs" name="years_experience" type="number" inputmode="numeric" min="0" max="60" required></div>
                <div class="fld"><label for="a-cat">Partnership you are asking for</label><select id="a-cat" name="category_requested">${opts(Object.entries(PCAT))}</select><p class="note">Not sure yet? Choose the closest one. The category is confirmed with you before approval.</p></div></div>
              <div class="fld"><label for="a-ind">Industries you know well <i>(optional)</i></label><input id="a-ind" name="industry_expertise" maxlength="500"></div>
              <div class="row"><div class="fld"><label for="a-sales">Sales experience</label><select id="a-sales" name="sales_experience">${opts(['None', 'Some, informally', '1 to 3 years', 'More than 3 years'].map(x => [x, x]))}</select></div>
                <div class="fld"><label for="a-tech">Technical knowledge</label><select id="a-tech" name="technical_knowledge">${opts(['Non-technical', 'Comfortable with business software', 'Can configure tools and automations', 'Software developer or data professional'].map(x => [x, x]))}</select></div></div>
              <div class="fld"><label for="a-av">Time you can give <i>(optional)</i></label><select id="a-av" name="availability">${opts([['', 'Please choose']].concat(['A few hours a month', 'A few hours a week', 'Part-time', 'Full-time'].map(x => [x, x])))}</select></div>
              <div class="fld"><label for="a-biz">Business development experience <i>(optional)</i></label><textarea id="a-biz" name="bizdev_experience" maxlength="1000"></textarea></div>
              <div class="fld"><label class="check" for="a-ok"><input id="a-ok" type="checkbox"><span>The information above is accurate, and my employment terms allow me to do this.</span></label></div>
              <div class="actions"><button class="btn" type="submit">Send application</button></div></form></div>`);
          $('#appForm').addEventListener('submit', e => { e.preventDefault(); const f = e.target, y = val(f, 'years_experience');
            if (!val(f, 'location') || val(f, 'location').length < 2) return bad(f, 'location', 'Please enter your city and country.');
            if (!val(f, 'profession') || val(f, 'profession').length < 2) return bad(f, 'profession', 'Please enter your profession.');
            if (y === null || !/^\d+$/.test(y) || +y > 60) return bad(f, 'years_experience', 'Years of experience must be a whole number between 0 and 60.');
            if (!$('#a-ok').checked) return bad(null, 'a-ok', 'Please confirm the statement at the end of the form.');
            act(() => API.pApply({ location: val(f, 'location'), profession: val(f, 'profession'), years_experience: +y, category_requested: val(f, 'category_requested'), industry_expertise: val(f, 'industry_expertise'),
              sales_experience: val(f, 'sales_experience'), technical_knowledge: val(f, 'technical_knowledge'), availability: val(f, 'availability'), bizdev_experience: val(f, 'bizdev_experience') }), 'Application sent'); });
          return;
        }
        V(`<h1>Partner application</h1><div class="panel"><h2>${st === 'submitted' || st === 'under_review' ? 'Your application is under review' : 'Your application was approved'}</h2>
          <p>${st === 'submitted' || st === 'under_review' ? `Sent on ${fmtD(a && a.created_at)} for: ${esc(PCAT[a && a.category_requested] || '')}. We will reply by email. An application can be approved or declined; approval is not automatic.` : `You are approved as: ${esc(PCAT[me.partner.category] || '')} (code ${esc(me.partner.code)}).`}</p>
          ${st === 'pending_agreement' ? '<p><button class="btn" type="button" data-go="terms">Read the terms and accept the agreement</button></p>' : ''}</div>`);
      },
      terms: () => {
        const t = S.terms, st = state();
        if (!t) return V(`<h1>Commission terms</h1><div class="panel"><h2>Shared with approved partners</h2><p class="empty">The commission structure is shown here once your application has been approved.</p><p><button class="btn ghost" type="button" data-go="overview">Back to overview</button></p></div>`);
        const renew = agreementNew();
        const rate = !t.rate_set ? 'Agreed individually. Your rate has not been recorded yet; Anvaaya will confirm it in writing before any sale is recorded.'
          : Number(t.rate_min) === Number(t.rate_max) ? `${pct(t.rate_min)} of the eligible amount.` : `${pct(t.rate_min)} to ${pct(t.rate_max)} of the eligible amount, set for each sale. The standard rate is ${pct(t.rate_default)}.`;
        V(`<h1>Commission terms</h1><p class="intro">These terms apply to your partner account only. Please keep them confidential.</p>
          <div class="panel"><h2>${esc(PCAT[t.category] || '')}</h2><p class="rate" id="rateLine"><b>Your commission:</b> ${esc(rate)}${t.individually_agreed ? ' <span class="tag">Agreed with you individually</span>' : ''}</p>
            <h3>How it is worked out</h3><ul class="plain">${(t.basis || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
            <h3>Lead protection</h3><p>A lead you register and Anvaaya approves is recorded as yours for ${esc(t.protection_days)} days from approval, unless Anvaaya extends it. A business that is already known to Anvaaya, or registered by another partner, cannot be accepted.</p></div>
          ${st === 'pending_agreement' || st === 'active' ? `<div class="panel" id="agreement"><h2>Partner agreement</h2>${renew ? `<p id="agRenew"><b>The partner agreement has a new version.</b> You accepted version ${esc(me.partner.agreement_version)}. Please read it again below and accept it.</p>` : st === 'active' ? `<p><span class="tag ok">Accepted</span> You accepted the partner agreement${me.partner.agreement_version ? ', version ' + esc(me.partner.agreement_version) : ''}${me.partner.agreement_accepted_at ? ', on ' + fmtD(me.partner.agreement_accepted_at) : ''}. It stays here for you to read.</p>` : ''}<p class="note">Draft wording, version ${esc(t.agreement_version || AGREEMENT_VERSION)}. It has not yet been reviewed by a lawyer.</p>
            <ul class="plain"><li>You introduce only businesses that have agreed to be contacted by Anvaaya.</li><li>You do not make promises about price, results or delivery dates on Anvaaya's behalf.</li><li>You keep customer and Anvaaya information confidential.</li>
            <li>You are an independent partner, not an employee or agent of Anvaaya, and you are responsible for your own taxes.</li><li>Commission is paid as set out above and only on completed, paid sales.</li><li>Either side may end the partnership in writing; commissions already earned on paid sales remain due.</li></ul>
            ${st === 'pending_agreement' || renew ? `<form class="f" id="agForm" novalidate><div class="fld"><label class="check" for="ag-ok"><input id="ag-ok" type="checkbox"><span>I have read the commission terms and I accept the partner agreement.</span></label></div>
            <div class="actions"><button class="btn" type="submit">${renew ? 'Accept the new version' : 'Accept and activate my account'}</button></div></form>` : ''}</div>` : ''}`);
        if ($('#agForm')) $('#agForm').addEventListener('submit', e => { e.preventDefault(); if (!$('#ag-ok').checked) return bad(null, 'ag-ok', 'Please tick the box to accept the agreement.'); act(() => API.pAccept(t.agreement_version || AGREEMENT_VERSION), renew ? 'New version accepted' : 'Your partner account is active'); });
      },
      leads: () => {
        if (state() !== 'active') return V('<h1>My leads</h1>' + locked('Lead registration'));
        const L = S.leads;
        V(`<h1>My leads</h1><p class="intro">Register a business only after the person there has agreed to hear from Anvaaya. Each lead is checked before it is accepted.</p>
          <div class="panel"><h2>Register a lead</h2><form class="f" id="leadForm" novalidate>
            <div class="row"><div class="fld"><label for="l-co">Company</label><input id="l-co" name="company" maxlength="200" required></div><div class="fld"><label for="l-cp">Contact person</label><input id="l-cp" name="contact_person" maxlength="120" required></div></div>
            <div class="row"><div class="fld"><label for="l-em">Their work email</label><input id="l-em" name="email" type="email" maxlength="200" required></div><div class="fld"><label for="l-ph">Phone <i>(optional)</i></label><input id="l-ph" name="phone" type="tel" maxlength="30"></div></div>
            <div class="row"><div class="fld"><label for="l-in">Industry <i>(optional)</i></label><input id="l-in" name="industry" maxlength="120"></div><div class="fld"><label for="l-lo">City <i>(optional)</i></label><input id="l-lo" name="location" maxlength="120"></div></div>
            <div class="row"><div class="fld"><label for="l-sv">What they are interested in <i>(optional)</i></label><input id="l-sv" name="interested_service" maxlength="200"></div><div class="fld"><label for="l-ev">Estimated value in rupees <i>(optional)</i></label><input id="l-ev" name="estimated_value" type="number" inputmode="numeric" min="0"></div></div>
            <div class="fld"><label for="l-bp">The problem they want solved <i>(optional)</i></label><textarea id="l-bp" name="business_problem" maxlength="4000"></textarea></div>
            <div class="fld"><label class="check" for="l-ok"><input id="l-ok" type="checkbox"><span>This person has agreed to be contacted by Anvaaya about this.</span></label></div>
            <div class="actions"><button class="btn" type="submit">Register lead</button></div></form></div>
          <div class="panel"><h2>Leads you have registered</h2>${L.length ? `<table class="tbl"><thead><tr><th>Lead</th><th>Company</th><th>Interest</th><th>Status</th><th>Protected until</th><th>Your follow-up</th></tr></thead><tbody>
            ${L.map(l => `<tr><td data-l="Lead">${esc(l.lead_no)}<br><span class="note">${fmtD(l.created_at)}</span></td><td data-l="Company">${esc(l.company)}<br><span class="note">${esc(l.contact_person)}</span></td><td data-l="Interest">${esc(l.interested_service || '')}</td>
              <td data-l="Status">${tag(LSTATUS, l.status)}${l.status_note ? `<br><span class="note">Note from Anvaaya: ${esc(l.status_note)}</span>` : ''}</td><td data-l="Protected until">${l.protected_until ? fmtD(l.protected_until) : '<span class="note">After approval</span>'}</td>
              <td data-l="Your follow-up"><form class="fu" data-lead="${esc(l.id)}"><input type="date" id="fd-${esc(l.id)}" name="followup_date" aria-label="Follow-up date for ${esc(l.lead_no)}" value="${esc(l.followup_date || '')}"><input type="text" id="fn-${esc(l.id)}" name="notes" maxlength="300" aria-label="Your note for ${esc(l.lead_no)}" placeholder="Your note" value="${esc(l.notes || '')}"><button class="btn ghost sm" type="submit">Save</button></form></td></tr>`).join('')}</tbody></table>` : '<p class="empty">You have not registered a lead yet.</p>'}</div>`);
        $('#leadForm').addEventListener('submit', e => { e.preventDefault(); const f = e.target, ev = val(f, 'estimated_value');
          if (!val(f, 'company') || val(f, 'company').length < 2) return bad(f, 'company', 'Please enter the company name.');
          if (!val(f, 'contact_person') || val(f, 'contact_person').length < 2) return bad(f, 'contact_person', 'Please enter the contact person.');
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val(f, 'email') || '')) return bad(f, 'email', 'Please enter a valid email address.');
          if (ev !== null && (isNaN(Number(ev)) || Number(ev) < 0)) return bad(f, 'estimated_value', 'Estimated value must be a number.');
          if (!$('#l-ok').checked) return bad(null, 'l-ok', 'Please confirm that the person has agreed to be contacted.');
          const p = { prospect_consent: true }; ['company', 'contact_person', 'email', 'phone', 'industry', 'location', 'interested_service', 'estimated_value', 'business_problem'].forEach(k => { if (val(f, k) !== null) p[k] = val(f, k); });
          act(() => API.pRegisterLead(p), r => r.result === 'possible_duplicate' ? `Lead ${r.lead_no} received. It needs a check by Anvaaya before it can be accepted.` : `Lead ${r.lead_no} received`); });
        $$('form.fu').forEach(f => f.addEventListener('submit', e => { e.preventDefault(); act(() => API.pUpdateLead(f.dataset.lead, val(f, 'followup_date'), val(f, 'notes')), 'Follow-up saved'); }));
      },
      commissions: () => {
        if (state() !== 'active') return V('<h1>Commissions</h1>' + locked('Commission ledger'));
        const C = S.ledger || [], Y = S.payouts || [], R = S.rec || { balance: 0, lines: [] }, anyRec = C.some(c => Number(c.to_recover) > 0);
        const RK = { clawback: 'Sale refunded, cancelled or its payment reversed after you were paid', clawback_reduced: 'Amount to recover reduced', set_off: 'Taken out of a payout', repaid: 'Repaid by you', written_off: 'Written off by Anvaaya', returned: 'Paid back to you by Anvaaya', write_off_cancelled: 'Write-off no longer needed' };
        V(`<h1>Commissions</h1><p class="intro">Each line is one sale from a lead you registered. The eligible amount is before GST and after pass-through costs, refunds and disputed amounts.</p>
          <div class="panel"><h2>Your ledger</h2>${C.length ? `<table class="tbl wide"><thead><tr><th>Date</th><th>Sale</th><th class="num">Eligible amount</th><th class="num">Rate</th><th class="num">Commission</th><th>Status</th><th>Paid</th></tr></thead><tbody>
            ${C.map(c => `<tr><td data-l="Date">${fmtD(c.transaction_date)}</td><td data-l="Sale">${esc(c.company)}<br><span class="note">${esc(c.order_no)} · ${esc(c.lead_no)}</span></td><td class="num" data-l="Eligible amount">${money(c.eligible_amount)}</td>
              <td class="num" data-l="Rate">${pct(c.rate_pct)}</td><td class="num" data-l="Commission">${money(c.amount)}</td><td data-l="Status">${tag(CSTATUS, c.status)}${Number(c.to_recover) > 0 ? `<br><span class="note">To recover: ${money(c.to_recover)}</span>` : ''}</td><td data-l="Paid">${c.paid_on ? fmtD(c.paid_on) + '<br><span class="note">' + esc(c.payment_reference || '') + '</span>' : ''}</td></tr>`).join('')}</tbody></table>` :
            '<p class="empty">No commission lines yet. A line appears when Anvaaya records a sale from one of your approved leads.</p>'}</div>
          ${Y.length ? `<div class="panel" id="payouts"><h2>Payouts to you</h2><p class="note">Commission covered, less anything set off against an earlier over-payment (or plus anything owed back to you), less tax deducted, is the amount sent to your bank.</p>
            <table class="tbl wide"><thead><tr><th>Paid on</th><th>Reference</th><th class="num">Commission</th><th class="num">Set off</th><th class="num">Tax deducted</th><th class="num">Sent to you</th></tr></thead><tbody>
            ${Y.map(y => `<tr><td data-l="Paid on">${fmtD(y.paid_on)}</td><td data-l="Reference">${esc(y.payment_reference || '')}</td><td class="num" data-l="Commission">${money(y.amount)}</td><td class="num" data-l="Set off">${Number(y.recovered_amount) < 0 ? `${money(-y.recovered_amount)} added` : money(y.recovered_amount || 0)}</td>
              <td class="num" data-l="Tax deducted">${money(y.tds_amount || 0)}</td><td class="num" data-l="Sent to you"><b>${money(Number(y.amount) - Number(y.recovered_amount || 0) - Number(y.tds_amount || 0))}</b></td></tr>`).join('')}</tbody></table></div>` : ''}
          ${R.lines.length ? `<div class="panel" id="recoveries"><h2>Amounts to recover</h2><p>${Number(R.balance) > 0 ? `<b>${money(R.balance)}</b> is still to be recovered from you. It is taken out of your next payout; you can also pay it back directly.` : Number(R.balance) < 0 ? `Anvaaya owes you <b>${money(-R.balance)}</b> that was taken back earlier and is due to you after all. It is paid with your next payout, or separately before that.` : 'Nothing is outstanding. The lines below are kept as the record.'}</p>
            <table class="tbl wide"><thead><tr><th>Date</th><th>What happened</th><th>Sale or reference</th><th class="num">Amount</th></tr></thead><tbody>
            ${R.lines.map(x => `<tr><td data-l="Date">${fmtD(x.at)}</td><td data-l="What happened">${esc(RK[x.kind] || words(x.kind))}</td><td data-l="Sale or reference">${esc(x.order_no || x.reference || '')}</td><td class="num" data-l="Amount">${Number(x.amount) > 0 ? '+' : '−'}${money(Math.abs(x.amount))}</td></tr>`).join('')}</tbody></table>
            <p class="note">A plus sign adds to what is to be recovered, or records money paid back to you; a minus sign reduces it.</p></div>` : ''}
          <div class="panel"><h2>When a commission is paid</h2><p>A commission becomes payable after the customer's payment has been received and recorded, and Anvaaya has approved it. Tax may be deducted where the law requires it.</p>
            <p>A commission that has been paid is never rewritten. If that sale is later refunded or cancelled, or its payment is reversed, the amount over-paid is shown above as an amount to recover${anyRec ? '' : ' (you have none)'}.</p></div>`);
      },
      demos: () => {
        if (state() !== 'active') return V('<h1>Demo library</h1>' + locked('Demo library'));
        const D = S.demos || [];
        V(`<h1>Demo library</h1><p class="intro">Demos that Anvaaya has opened for you to show to prospects. Each demo uses invented sample data.</p>
          <div class="panel"><h2>Your demos</h2>${D.length ? `<ul class="demos">${D.map(d => `<li><b>${esc(d.name)}</b><span class="note">${esc(d.category || '')} · open until ${fmtD(d.expires_at)}</span><p>${esc(d.description || '')}</p><a class="btn ghost sm" href="/demo/">Open the demo portal</a></li>`).join('')}</ul>` :
            '<p class="empty">No demo has been opened for you yet. Ask Anvaaya for the demos that fit the businesses you speak to.</p>'}</div>`);
      }
    };
    await route();
  }

  // ================================================================== start
  let API = null;
  async function boot() {
    if (CFG.MOCK) {                                       // preview only: the sample data lives in its own file, which is never uploaded to the website
      const b = $('#mockbar'); if (b) b.hidden = false;
      for (const f of ['lp-preview-store.js', 'lp-preview.js']) await new Promise((ok, no) => { const p = document.createElement('script'); p.src = '/lp-assets/' + f; p.onload = ok; p.onerror = () => no(new Error('This page is not set up yet.')); document.head.appendChild(p); });
      API = window.LP_PREVIEW(); return;
    }
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(CFG.SUPABASE_URL || '') || !CFG.SUPABASE_ANON_KEY) throw new Error('This page is not set up yet.');
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = SUPABASE_JS; s.integrity = SUPABASE_SRI; s.crossOrigin = 'anonymous'; s.referrerPolicy = 'no-referrer';
      s.onload = ok; s.onerror = () => no(new Error('Could not load a required file. Please try again.')); document.head.appendChild(s); });
    // detectSessionInUrl false: nothing in the address is turned into a session by the library; only a reset link is, in reset.check above
    const mk = auth => window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { detectSessionInUrl: false, ...auth } });
    API = Live(mk({ persistSession: true, autoRefreshToken: true, storageKey: 'anv-lp-auth' }), () => mk({ persistSession: false, autoRefreshToken: false, storageKey: 'anv-lp-reset' }));
  }
  const go = path => { location.href = path; };
  // a Launch customer goes to the workspace; someone invited as a partner (or with a partner application or account) goes to the partner area
  const home = async () => { let me = null; try { me = await API.me(); } catch (e) { /* decided by the page it lands on */ }
    return me && !(me.roles || []).includes('launch_customer') && (me.partner || me.application || me.has_profile) ? '/partners/app/' : '/launch/app/'; };

  // ================================================================== /account/
  const HELP = { launch: ['launch@anvaaya.co.in', 'Anvaaya Launch'], partner: ['partner@anvaaya.co.in', 'Anvaaya Partners'] };
  const mailTo = k => `<a href="mailto:${HELP[k][0]}">${HELP[k][0]}</a>`;
  const bothMail = () => `<ul class="plain"><li>${HELP.launch[1]}: ${mailTo('launch')}</li><li>${HELP.partner[1]}: ${mailTo('partner')}</li></ul>`;
  const SS = { get: k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } }, del: k => { try { sessionStorage.removeItem(k); } catch (e) { /* private mode */ } } };
  // signed out on a workspace screen: remember the screen, so sign-in returns to it
  const toSignIn = () => { if (/^\/(launch|partners)\/app\/$/.test(location.pathname)) SS.set('lpNext', location.pathname + location.hash); go('/account/'); };
  const afterSignIn = async () => { const h = await home(), n = SS.get('lpNext'); SS.del('lpNext'); return n && n.indexOf(h) === 0 && /^\/(launch|partners)\/app\/(#\/[a-z]+)?$/.test(n) ? n : h; };
  // password field with a show/hide button and a Caps Lock hint
  const pwField = (id, label, auto, extra) => `<div class="fld"><label for="${id}">${label}</label><div class="pw"><input id="${id}" type="password" autocomplete="${auto}" required ${extra || ''}><button type="button" class="pw-t" data-pw="${id}" aria-pressed="false" aria-label="Show the password">Show</button></div>
    <p class="hint caps" data-caps="${id}" hidden>Caps Lock is on.</p><p class="err" id="${id}Err"></p></div>`;
  const wirePw = root => {
    $$('.pw-t', root).forEach(b => b.addEventListener('click', () => { const i = $('#' + b.dataset.pw), show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', String(show)); b.setAttribute('aria-label', show ? 'Hide the password' : 'Show the password'); i.focus(); }));
    $$('.pw input', root).forEach(i => { const caps = e => { const h = $(`[data-caps="${i.id}"]`, root); if (h && e.getModifierState) h.hidden = !e.getModifierState('CapsLock'); }; i.addEventListener('keydown', caps); i.addEventListener('keyup', caps); i.addEventListener('blur', () => { const h = $(`[data-caps="${i.id}"]`, root); if (h) h.hidden = true; }); });
  };
  const fieldErr = (id, msg) => { const i = $('#' + id), f = i && i.closest('.fld'), e = $('#' + id + 'Err'); if (!i || !f) return; f.classList.toggle('bad', !!msg); if (msg) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); if (e) e.textContent = msg || ''; };
  const busy = (btn, on, label) => { if (!btn) return; if (on) { btn.dataset.label = btn.textContent; if (label) btn.textContent = label; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); } else { if (btn.dataset.label) btn.textContent = btn.dataset.label; btn.disabled = false; btn.removeAttribute('aria-busy'); } };
  async function Account() {
    const box = $('#authBox');
    const PWRULES = '<ul class="rules" id="pwRules"><li data-rule="len">At least 12 characters</li><li data-rule="lower">A small letter</li><li data-rule="upper">A capital letter</li><li data-rule="digit">A number</li><li data-rule="symbol">A symbol, such as ! ? @ #</li><li data-rule="email">Does not contain your email address</li></ul>';
    const pwOk = (a, email) => { const local = String(email || '').split('@')[0].toLowerCase(); return { len: a.length >= 12, lower: /[a-z]/.test(a), upper: /[A-Z]/.test(a), digit: /[0-9]/.test(a), symbol: /[!-\/:-@[-`{-~]/.test(a), email: a.length > 0 && !(email && a.toLowerCase().includes(String(email).toLowerCase())) && !(local.length >= 4 && a.toLowerCase().includes(local)) }; };
    // what is wrong with this password, in plain words; empty when it may be sent
    const pwSay = (a, email) => { const ok = pwOk(a, email), miss = Object.keys(PW_NEED).filter(k => !ok[k]);
      return miss.length ? pwNeed(miss) : a !== a.trim() ? PW_WHY.spaces : new TextEncoder().encode(a).length > 72 ? PW_WHY.long : !ok.email ? PW_WHY.email : pwCommon(a) ? PW_WHY.common : ''; };
    const hp = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    const fresh = hp.get('invite');
    if (fresh) SS.set('lpInvite', fresh);                     // kept for this tab only, so a refresh on the password step does not lose the invitation
    const navType = (() => { try { return (performance.getEntriesByType('navigation')[0] || {}).type || ''; } catch (e) { return ''; } })();
    if (!fresh && navType !== 'reload') SS.del('lpInvite');      // typing /account/ again, or coming back from another page, shows the sign-in form
    const token = fresh || SS.get('lpInvite');
    window.addEventListener('hashchange', () => { if (/^#(invite|reset)=/.test(location.hash)) location.reload(); });   // an invitation or reset link opened while this page is already open
    const err = (id, msg) => { const e = $(id); e.textContent = msg || ''; e.className = msg ? 'msg bad' : 'msg'; if (msg) e.focus(); };
    const signInView = (note, email) => {
      SS.del('lpInvite'); document.title = 'Sign in | Anvaaya';
      box.innerHTML = `<p class="eyebrow">Launch customers and partners</p><h1>Sign in</h1><p class="sub">Use the email address your invitation was sent to.</p>${note ? `<div class="msg ok" role="status">${esc(note)}</div>` : ''}
        <form class="f f-single" id="signin" novalidate><div class="msg" id="siErr" role="alert" tabindex="-1"></div>
        <div class="fld"><label for="siEmail">Email</label><input id="siEmail" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" required value="${esc(email || '')}"><p class="err" id="siEmailErr"></p></div>
        ${pwField('siPass', 'Password', 'current-password')}
        <button class="btn" type="submit" id="siBtn">Sign in</button></form>
        <p class="alt"><button type="button" class="linkish" id="toForgot">Forgotten your password?</button></p>
        <details class="help"><summary>Cannot sign in?</summary><p>If the reset link does not reach you, email us from your registered address:</p>${bothMail()}</details>
        ${CFG.MOCK && API.people ? `<details class="help" id="mockHint"><summary>Preview sign-ins (sample people)</summary><p>Password for all of them: <code>${esc(API.people.pw)}</code></p><ul class="plain">${API.people.list.map(p => `<li><button type="button" class="linkish" data-fill="${esc(p[0])}">${esc(p[0])}</button> <span class="note">${esc(p[1])}</span></li>`).join('')}</ul></details>` : ''}`;
      wirePw(box);
      $$('[data-fill]', box).forEach(b => b.addEventListener('click', () => { $('#siEmail').value = b.dataset.fill; $('#siPass').value = API.people.pw; $('#siBtn').focus(); }));
      ['siEmail', 'siPass'].forEach(id => $('#' + id).addEventListener('input', () => fieldErr(id)));
      $('#signin').addEventListener('submit', async e => {
        e.preventDefault(); const btn = $('#siBtn'); if (btn.disabled) return; err('#siErr'); fieldErr('siEmail'); fieldErr('siPass');
        const em = $('#siEmail').value.trim(), pw = $('#siPass').value;
        if (!em || !pw) { if (!pw) fieldErr('siPass', 'Enter your password.'); if (!em) fieldErr('siEmail', 'Enter your email address.'); err('#siErr', 'Please enter your email and password.'); $(em ? '#siPass' : '#siEmail').focus(); return; }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { fieldErr('siEmail', 'This does not look like an email address.'); err('#siErr', 'The email or password is not correct.'); $('#siEmail').focus(); return; }
        busy(btn, true, 'Signing in...');
        try { await API.signIn(em, pw); $('#siPass').value = ''; go(await afterSignIn()); }
        catch (ex) { busy(btn, false); err('#siErr', friendly(ex)); $('#siPass').value = ''; $('#siPass').focus(); }
      });
      $('#toForgot').addEventListener('click', () => forgotView($('#siEmail').value.trim()));
      $(email ? '#siPass' : '#siEmail').focus();
    };
    // ---- forgotten password: ask for a link (same answer for every address), then set a new password from the link
    const forgotView = email => {
      document.title = 'Reset your password | Anvaaya';
      box.innerHTML = `<p class="eyebrow">Launch customers and partners</p><h1>Reset your password</h1><p class="sub">Enter the email address you sign in with. We will send a link to set a new password.</p>
        <form class="f f-single" id="forgot" novalidate><div class="fld"><label for="fgEmail">Email</label><input id="fgEmail" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" required value="${esc(email || '')}"><p class="err" id="fgEmailErr"></p></div>
        <button class="btn" type="submit" id="fgBtn">Send reset link</button></form>
        <p class="alt"><button type="button" class="linkish" id="backSignIn">Back to sign in</button></p>`;
      $('#backSignIn').addEventListener('click', () => signInView(null, $('#fgEmail').value.trim()));
      $('#fgEmail').addEventListener('input', () => fieldErr('fgEmail'));
      $('#forgot').addEventListener('submit', async e => {
        e.preventDefault(); const btn = $('#fgBtn'); if (btn.disabled) return; const em = $('#fgEmail').value.trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { fieldErr('fgEmail', em ? 'This does not look like an email address.' : 'Enter your email address.'); $('#fgEmail').focus(); return; }
        busy(btn, true, 'Sending...'); let r = {}; try { r = (await API.reset.request(em)) || {}; } catch (ex) { r = {}; }
        document.title = 'Check your email | Anvaaya';
        box.innerHTML = `<p class="eyebrow">Reset your password</p><h1>Check your email</h1><p class="sub">If an account exists for <b>${esc(em)}</b>, a link to set a new password is on its way.</p>
          <div class="state"><p><b>What to do next</b></p><p>Open the link within one hour. It works once. If nothing arrives in a few minutes, look in the spam folder, or write to us from that address:</p>${bothMail()}</div>
          ${CFG.MOCK ? `<div class="msg ok" role="status">Preview: no email is sent. ${r.preview_link ? `The link that the email would carry: <a id="pvReset" href="${esc(r.preview_link)}">open the reset link</a>` : 'This address has no sample account, so no link exists. The screen above is the same either way.'}</div>` : ''}
          <div class="acts"><button class="btn ghost" type="button" id="backSignIn">Back to sign in</button></div>`;
        $('#backSignIn').addEventListener('click', () => signInView(null, em));
      });
      $('#fgEmail').focus();
    };
    const resetStop = () => {
      document.title = 'This reset link cannot be used | Anvaaya';
      box.innerHTML = `<p class="eyebrow">Reset your password</p><h1>This reset link cannot be used</h1><p class="sub">A reset link works for one hour and only once. This one has expired, has already been used, or was replaced by a newer one.</p>
        <div class="acts"><button class="btn" type="button" id="again">Send a new link</button><a class="btn ghost" href="/account/">Go to sign in</a></div>`;
      $('#again').addEventListener('click', () => forgotView());
    };
    const resetConfirm = code => { document.title = 'Reset your password | Anvaaya';
      box.innerHTML = `<p class="eyebrow">Reset your password</p><h1>Choose a new password</h1><p class="sub">Press the button to continue. The link in your email works once.</p>
        <div class="msg" id="rcErr" role="alert" tabindex="-1"></div><div class="acts"><button class="btn" type="button" id="rcBtn">Continue</button></div>`;
      $('#rcBtn').addEventListener('click', async () => { const btn = $('#rcBtn'); if (btn.disabled) return; err('#rcErr'); busy(btn, true, 'Checking...');
        try { const r = await API.reset.open(code); return r.state === 'ok' ? newPwView(r.email) : resetStop(); } catch (ex) { busy(btn, false); err('#rcErr', friendly(ex)); } });
      $('#rcBtn').focus(); };
    const resetDone = all => { document.title = 'Your password was changed | Anvaaya';
      box.innerHTML = '<p class="eyebrow">Reset your password</p><h1>Your password was changed</h1><p class="sub">' + (all ? 'You have been signed out on every device. Please sign in with the new password.' : 'Please sign in with the new password. We could not sign you out on your other devices just now: please sign out there yourself.') + '</p><div class="acts"><a class="btn" href="/account/">Go to sign in</a></div>'; };
    const newPwView = (email, ctx) => {
      document.title = 'Choose a new password | Anvaaya';
      box.innerHTML = `<p class="eyebrow">Reset your password</p><h1>Choose a new password</h1><p class="sub">For <b>${esc(email)}</b>. After saving you are signed out on every device and sign in with the new password.</p>
        <form class="f f-single" id="newpw" novalidate><div class="msg" id="npErr" role="alert" tabindex="-1"></div>
        <input type="email" autocomplete="username" value="${esc(email)}" readonly hidden>
        ${pwField('pw1', 'New password', 'new-password', 'aria-describedby="pwRules" maxlength="72"')}${PWRULES}
        ${pwField('pw2', 'Repeat password', 'new-password', 'maxlength="72"')}
        <button class="btn" type="submit" id="npBtn">Save new password</button></form>`;
      wirePw(box);
      const rules = () => { const ok = pwOk($('#pw1').value, email); $$('#pwRules li').forEach(li => li.classList.toggle('ok', !!ok[li.dataset.rule])); return ok; };
      $('#pw1').addEventListener('input', () => { fieldErr('pw1'); rules(); }); $('#pw2').addEventListener('input', () => fieldErr('pw2'));
      $('#pw1').focus();
      $('#newpw').addEventListener('submit', async e => {
        e.preventDefault(); const btn = $('#npBtn'); if (btn.disabled) return; err('#npErr'); fieldErr('pw1'); fieldErr('pw2');
        const a = $('#pw1').value, b = $('#pw2').value, no = pwSay(a, email); rules();
        const bad = (id, msg) => { fieldErr(id, msg); err('#npErr', msg); const fe = $('#' + id + 'Err'); if (fe) fe.textContent = ''; $('#' + id).focus(); };
        if (no) return bad('pw1', no);
        if (a !== b) return bad('pw2', 'The two passwords do not match.');
        busy(btn, true, 'Saving...');
        try { resetDone(await API.reset.finish(a, ctx) !== 'partly'); }
        catch (ex) { busy(btn, false); if (/expired|cannot be used/i.test(ex.message || '')) return resetStop(); err('#npErr', friendly(ex)); }
      });
    };
    if (API.reset) {
      let rs = { state: 'none' }; try { rs = await API.reset.check(HASH0); } catch (e) { rs = { state: 'none' }; }
      if (rs.state !== 'none') { try { history.replaceState(null, '', location.pathname); } catch (e) { /* keep going */ } SS.del('lpInvite'); return rs.state === 'confirm' ? resetConfirm(rs.code) : rs.state === 'ok' ? newPwView(rs.email, rs.ctx) : resetStop(); }
    }
    if (!token) { const s = await API.session(); if (s) return go(await afterSignIn()); return signInView(); }
    // invitation link: the token is checked only against the database, and is removed from the address bar straight away
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* keep going */ }
    const stop = (title, text, kind, retry) => {
      if (!retry) SS.del('lpInvite'); document.title = title + ' | Anvaaya';
      const k = kind === 'partner' ? 'partner' : kind === 'launch' ? 'launch' : null;
      box.innerHTML = `<p class="eyebrow">Invitation</p><h1>${esc(title)}</h1><p class="sub">${esc(text)}</p>
        <div class="state"><p><b>What to do next</b></p>${retry ? '<p>Your link has not been used up. Please try once more in a few minutes.</p>' : `<p>Ask us for a new invitation link${k ? ` at ${mailTo(k)}` : ''}. Please write from the address the invitation was sent to.</p>${k ? '' : bothMail()}`}</div>
        <div class="acts">${retry ? '<button class="btn" type="button" id="invRetry">Try again</button>' : ''}<a class="btn${retry ? ' ghost' : ''}" href="/account/" id="toSignIn">Go to sign in</a></div>`;
      $('#toSignIn').addEventListener('click', () => SS.del('lpInvite'));
      const r = $('#invRetry'); if (r) r.addEventListener('click', () => { busy(r, true, 'Checking...'); check(); });
    };
    const EXPIRED = ['This invitation has expired', 'Invitation links work for a limited number of days, and this one has passed its date.'];
    const check = async () => {
      let st; try { st = await API.inviteCheck(token); } catch (e) { st = { state: 'error' }; }
      if (st.state === 'used') return signInView('This invitation has already been used. Please sign in.');
      if (st.state === 'ok' && st.existing) return existingView(st);
      if (st.state === 'expired') return stop(EXPIRED[0], EXPIRED[1], st.kind);
      if (st.state === 'error') return stop('We could not check your invitation', 'The page could not reach the server just now.', null, true);
      if (st.state !== 'ok') return stop('This link cannot be used', 'The invitation link is not valid. It may have been copied incompletely, or replaced by a newer invitation. Please open the link from your most recent invitation email.', st.kind);
      setView(st);
    };
    // The invited address already has an Anvaaya login (for example a demo login): no second login is made.
    // The person signs in with the password they already have and accepts the terms; the invited area is added to that login.
    const existingView = async st => {
      const prog = st.kind === 'partner' ? 'Anvaaya Partners' : 'Anvaaya Launch', dest = st.kind === 'partner' ? '/partners/app/' : '/launch/app/';
      let cur = null; try { cur = await API.session(); } catch (e) { cur = null; }
      const same = !!cur && String(cur.email).toLowerCase() === String(st.email).toLowerCase();
      document.title = 'Add ' + prog + ' to your login | Anvaaya';
      box.innerHTML = `<p class="eyebrow">Invitation · ${prog}</p><h1>Welcome back, ${esc(st.name)}</h1><p class="sub">You already have an Anvaaya login for <b>${esc(st.email)}</b>. ${same ? 'Accept the terms below' : 'Sign in with the password you already use'} and ${prog} is added to it. Your password does not change.</p>
        <form class="f f-single" id="exForm" novalidate><div class="msg" id="exErr" role="alert" tabindex="-1"></div>
        <input type="email" autocomplete="username" value="${esc(st.email)}" readonly hidden>
        ${same ? '' : pwField('exPass', 'Your password', 'current-password')}
        <div class="fld"><label class="check" for="exAcc"><input id="exAcc" type="checkbox"><span>I accept the <a href="/legal/terms/" target="_blank" rel="noopener">Terms of Service</a> and the <a href="/legal/privacy/" target="_blank" rel="noopener">Privacy Policy</a>.</span></label><p class="err" id="exAccErr"></p></div>
        <button class="btn" type="submit" id="exBtn">${same ? 'Continue' : 'Sign in and continue'}</button></form>
        <p class="alt">${same ? '' : 'Forgotten the password? <a href="/account/" id="toSignIn">Go to sign in</a> and use "Forgotten your password?". '}Anvaaya staff never see your password.</p>`;
      wirePw(box);
      const ts = $('#toSignIn'); if (ts) ts.addEventListener('click', () => SS.del('lpInvite'));
      $('#exAcc').addEventListener('change', () => fieldErr('exAcc'));
      $(same ? '#exAcc' : '#exPass').focus();
      $('#exForm').addEventListener('submit', async e => {
        e.preventDefault(); const btn = $('#exBtn'); if (btn.disabled) return; err('#exErr'); fieldErr('exAcc'); if (!same) fieldErr('exPass');
        const bad = (id, msg) => { fieldErr(id, msg); const fe = $('#' + id + 'Err'); if (fe) fe.textContent = ''; err('#exErr', msg); $('#' + id).focus(); };
        if (!same && !$('#exPass').value) return bad('exPass', 'Enter your password.');
        if (!$('#exAcc').checked) return bad('exAcc', 'Please accept the Terms of Service and the Privacy Policy to continue.');
        busy(btn, true, 'One moment...');
        try {
          if (!same) { try { await API.signIn(st.email, $('#exPass').value); } catch (ex) { busy(btn, false); $('#exPass').value = ''; return bad('exPass', 'The password is not correct.'); } }
          const r = await API.inviteAccept(token, true);
          if (r.state === 'done') { SS.del('lpInvite'); return go(dest); }
          if (r.state === 'used') return signInView('This invitation has already been used. Please sign in.');
          if (r.state === 'expired') return stop(EXPIRED[0], EXPIRED[1], st.kind);
          if (r.state === 'other_account') err('#exErr', 'You are signed in with a different email address. Please sign out, then open the invitation link again.');
          else if (r.state === 'versions') err('#exErr', 'The Terms of Service or the Privacy Policy have been updated. Please reload this page and read the current versions.');
          else if (r.state === 'consent') bad('exAcc', 'Please accept the Terms of Service and the Privacy Policy to continue.');
          else err('#exErr', 'We could not add ' + prog + ' to your login just now. Please try again, or email ' + HELP[st.kind === 'partner' ? 'partner' : 'launch'][0] + '.');
        } catch (ex) { err('#exErr', friendly(ex)); }
        busy(btn, false);
      });
    };
    const setView = st => {
      const prog = st.kind === 'partner' ? 'Anvaaya Partners' : 'Anvaaya Launch';
      document.title = 'Create your password | Anvaaya';
      box.innerHTML = `<p class="eyebrow">Invitation · ${prog}</p><h1>Welcome, ${esc(st.name)}</h1><p class="sub">Create a password for <b>${esc(st.email)}</b>. You will sign in with this email address.</p>
        <ol class="ministeps" aria-label="Steps"><li class="on"><span>1</span>Create your password</li><li><span>2</span>${st.kind === 'partner' ? 'Send your partner application' : 'Complete your profile'}</li></ol>
        <form class="f f-single" id="setpw" novalidate><div class="msg" id="spErr" role="alert" tabindex="-1"></div>
        <input type="email" autocomplete="username" value="${esc(st.email)}" readonly hidden>
        ${pwField('pw1', 'New password', 'new-password', 'aria-describedby="pwRules" maxlength="72"')}
        ${PWRULES}
        ${pwField('pw2', 'Repeat password', 'new-password', 'maxlength="72"')}
        <div class="fld"><label class="check" for="acc"><input id="acc" type="checkbox"><span>I accept the <a href="/legal/terms/" target="_blank" rel="noopener">Terms of Service</a> and the <a href="/legal/privacy/" target="_blank" rel="noopener">Privacy Policy</a>.</span></label><p class="err" id="accErr"></p></div>
        <button class="btn" type="submit" id="spBtn">Create my account</button></form>
        <p class="alt">Opening this link from your email confirms your email address. Anvaaya staff never see your password. Already have an account? <a href="/account/" id="toSignIn">Sign in</a></p>`;
      wirePw(box);
      $('#toSignIn').addEventListener('click', () => SS.del('lpInvite'));
      const rules = () => { const a = $('#pw1').value, ok = pwOk(a, st.email);
        $$('#pwRules li').forEach(li => li.classList.toggle('ok', !!ok[li.dataset.rule])); return ok; };
      const match = () => { const a = $('#pw1').value, b = $('#pw2').value; fieldErr('pw2', b && a !== b && b.length >= a.length ? 'The two passwords do not match.' : ''); };
      $('#pw1').addEventListener('input', () => { fieldErr('pw1'); rules(); match(); }); $('#pw2').addEventListener('input', match); $('#acc').addEventListener('change', () => fieldErr('acc'));
      $('#pw1').focus();
      $('#setpw').addEventListener('submit', async e => {
        e.preventDefault(); const btn = $('#spBtn'); if (btn.disabled) return; err('#spErr'); ['pw1', 'pw2', 'acc'].forEach(k => fieldErr(k));
        const a = $('#pw1').value, b = $('#pw2').value, no = pwSay(a, st.email); rules();
        const bad = (id, msg) => { fieldErr(id, msg); const fe = $('#' + id + 'Err'); if (fe) fe.textContent = ''; err('#spErr', msg); $('#' + id).focus(); };
        if (no) return bad('pw1', no);
        if (a !== b) return bad('pw2', 'The two passwords do not match.');
        if (!$('#acc').checked) return bad('acc', 'Please accept the Terms of Service and the Privacy Policy to continue.');
        busy(btn, true, 'Creating your account...');
        try {
          const r = await API.inviteActivate(token, a, true);
          if (r.state === 'done') { SS.del('lpInvite'); try { await API.signIn(r.email, a); return go(r.kind === 'partner' ? '/partners/app/' : '/launch/app/'); } catch (ex) { return signInView('Your account is ready. Please sign in.', r.email); } }
          if (r.state === 'weak') bad('pw1', PW_WHY[r.why] || 'Please choose a stronger password.');
          else if (r.state === 'consent') bad('acc', 'Please accept the Terms of Service and the Privacy Policy to continue.');
          else if (r.state === 'signin') return existingView(st);
          else if (r.state === 'versions') err('#spErr', 'The Terms of Service or the Privacy Policy have been updated. Please reload this page and read the current versions.');
          else if (r.state === 'used' || r.state === 'exists') return signInView('An account already exists for this email. Please sign in.', r.email);
          else if (r.state === 'expired') return stop(EXPIRED[0], EXPIRED[1], st.kind);
          else err('#spErr', 'We could not create the account just now. Please try again, or email ' + HELP[st.kind === 'partner' ? 'partner' : 'launch'][0] + '.');
        } catch (ex) { err('#spErr', friendly(ex)); }
        busy(btn, false);
      });
    };
    box.innerHTML = '<p class="eyebrow">Invitation</p><h1>Checking your invitation</h1><p class="sub">One moment...</p>';
    await check();
  }

  // ================================================================== /launch/app/
  const SECTIONS = [['overview', 'Overview'], ['profile', 'My profile'], ['skills', 'Skills'], ['directions', 'Business directions'], ['packages', 'Packages'], ['orders', 'Orders and payments']];
  async function LaunchApp() {
    const s = await API.session();
    if (!s) return toSignIn();
    let me; try { me = await API.me(); } catch (e) { me = null; }
    $('#whoName').textContent = s.email; $('#app').hidden = false;
    $('#signOut').addEventListener('click', async () => { await API.signOut(); go('/account/'); });
    if (!me || !(me.roles || []).includes('launch_customer')) return noAccess('This area is for Anvaaya Launch customers', s.email, 'launch@anvaaya.co.in', me && (me.partner || me.application || (me.has_profile && !me.is_staff)) ? ['/partners/app/', 'Go to my partner area'] : null);
    if (await docsGate(s.email, 'launch@anvaaya.co.in')) return;
    let tok = 0; const S = {};
    const load = async () => { const [account, launch, skills, rec, plan, orders] = await Promise.all([API.account(), API.launch(), API.skills(), API.latestRec(), API.plan(), API.orders()]); Object.assign(S, { account: account || {}, launch, skills, rec, plan, orders }); };
    const CLOSED = ['cancelled', 'refunded'];
    const steps = () => [
      ['profile', 'Professional profile', 'Your profession, industry and experience', !!(S.launch && S.launch.profession)],
      ['skills', 'Skills', 'The skills you use in your work', S.skills.length > 0],
      ['directions', 'Business direction', 'Explore the suggestions and choose one, or enter your own', !!S.plan],
      ['packages', 'Setup package', 'Choose the package that fits where you are', S.orders.some(o => !CLOSED.includes(o.status))],
      ['orders', 'Payment', 'Your order is confirmed when your payment is recorded', S.orders.some(o => o.status === 'paid')]];
    const nav = cur => { const st = Object.fromEntries(steps().map(x => [x[0], x[3]]));
      $('#side').innerHTML = SECTIONS.map(([k, l], i) => `<button type="button" data-go="${k}" class="${st[k] ? 'done' : ''}" ${k === cur ? 'aria-current="page"' : ''}><span class="n" aria-hidden="true">${st[k] ? '✓' : i === 0 ? '•' : i}</span>${esc(l)}</button>`).join('') +
        '<p class="later">Project progress, documents, automations, AI tools, subscriptions and support open here in later stages.</p>' + (me.partner || me.application ? '<p class="later link"><a href="/partners/app/">Go to my partner area</a></p>' : ''); const c = $('#side [aria-current]'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
    const route = async stay => {
      const cur = SECTIONS.some(x => x[0] === location.hash.slice(2)) ? location.hash.slice(2) : 'overview', t = ++tok;
      try { await load(); } catch (e) { if (t === tok) loadFail(e, route); return; }
      if (t !== tok) return;
      nav(cur); await VIEWS[cur](); if (stay !== true) { $('#view').focus({ preventScroll: true }); window.scrollTo(0, 0); }
    };
    const act = (fn, ok) => runAct(fn, ok, route);
    const REFUND = 'You can cancel a paid order within one month of the date of your payment and get back 80% of the amount you paid. To cancel, write to <a href="mailto:launch@anvaaya.co.in">launch@anvaaya.co.in</a>. The full text is in the <a href="/legal/terms/">terms</a>.';      // owner, 26-Dec-2026; the same rule is in section 7 of the terms
  const OPENST = ['placed', 'invoiced', 'part_paid'];
    const nice = k => (S.skills.find(x => x.skill.toLowerCase() === String(k).toLowerCase()) || {}).skill || k;      // show a skill the way the person typed it
    $('#side').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) location.hash = '#/' + b.dataset.go; });
    $('#view').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) location.hash = '#/' + b.dataset.go; });
    window.addEventListener('hashchange', () => route());
    const V = html => { $('#view').innerHTML = html; };
    const list = (a, cls) => `<ul class="${cls || 'list'}">${(a || []).map(x => `<li>${cls ? '' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17.5 19 7"/></svg>'}<span>${esc(x)}</span></li>`).join('')}</ul>`;
    const plain = a => `<ul>${(a || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
    const tag = st => { const x = STATUS[st] || [words(st), '']; return `<span class="tag ${x[1]}">${esc(x[0])}</span>`; };
    const val = (f, k) => { const v = f.elements[k].value.trim(); return v === '' ? null : v; };

    const VIEWS = {
      overview: async () => {
        const st = steps(), next = st.find(x => !x[3]), name = (S.account.full_name || '').split(' ')[0];
        const opens = S.orders.filter(o => OPENST.includes(o.status));
        const shut = !S.orders.some(o => !CLOSED.includes(o.status)) && S.orders.find(o => o.payments.length);      // the only order was paid and is closed: nobody is asked to pay again
        const got = shut ? shut.payments.reduce((a, p) => a + Number(p.amount), 0) : 0, back = shut ? Number(shut.refunded_gross || 0) : 0;
        V(`<h1>Welcome${name ? ', ' + esc(name) : ''}</h1><p class="intro">This is your Anvaaya Launch workspace. Work through the steps in order; you can come back and change your answers at any time.</p>
          ${journey(st.map(x => [x[1], x[3]]), 'Your Launch journey, step by step')}
          ${shut ? `<div class="panel" id="orderClosed"><h2>Your order ${esc(shut.order_no)} is ${shut.status === 'refunded' ? 'refunded' : 'cancelled'}</h2><p>You paid ${money(got)}. ${money(back)} was refunded${got - back > 0.004 ? ` and ${money(got - back)} was kept` : ''}. There is nothing more to pay.</p><p>Your profile, skills and business direction stay here. If you would like to start again later, you can choose a package at any time.</p><p><button class="btn ghost" type="button" data-go="orders">View orders and payments</button></p></div>` : next ? `<div class="panel"><p class="eyebrow">Next step</p><h2>${esc(next[1])}</h2><p>${esc(next[2])}</p><p><button class="btn" type="button" data-go="${next[0]}">${next[0] === 'orders' ? 'View orders and payments' : 'Continue'}</button></p></div>` : `<div class="panel"><h2>All five steps are done</h2><p>Your order is paid. We will be in touch by email about the setup.</p></div>`}
          ${S.plan ? `<div class="panel"><h2>Your chosen direction</h2><p><b>${esc(S.plan.title)}</b></p><p><button class="btn ghost sm" type="button" data-go="directions">Review or change</button></p></div>` : ''}
          ${opens.length ? `<div class="panel"><h2>${opens.length === 1 ? 'Your open order' : 'Your open orders'}</h2>${opens.map(o => `<p><b>${esc(o.order_no)}</b> · ${esc((o.items[0] || {}).description || '')} · ${money(o.amount_total)} including GST · ${tag(o.status)}</p>`).join('')}<p>We will email you the invoice and payment details. An order shows as paid here once your payment has been recorded by Anvaaya.</p><p><button class="btn ghost sm" type="button" data-go="orders">Orders and payments</button></p></div>` : ''}
          <div class="panel"><h2>Please keep in mind</h2><p>Business outcomes depend on your expertise, your effort, market demand and how well you acquire customers. Anvaaya provides the setup, the technology and guidance; it does not promise income, customers or results.</p></div>`);
      },
      profile: async () => {
        const a = S.account, p = S.launch || {};
        const o = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === (sel || '') ? 'selected' : ''}>${esc(l)}</option>`).join('');
        const F = (label, name, value, attrs, opt) => `<div class="fld"><label for="p-${name}">${esc(label)}${opt ? ' <i>(optional)</i>' : ''}</label><input id="p-${name}" name="${name}" value="${esc(value == null ? '' : value)}" ${attrs || ''}></div>`;
        V(`<h1>My profile</h1><p class="intro">Tell us about your professional background. Please do not enter your employer's confidential information, documents or passwords.</p>
          <div class="panel"><h2>Professional profile</h2><form class="f" id="launchForm" novalidate>
            <div class="row">${F('Current profession', 'profession', p.profession, 'required maxlength="120" placeholder="For example: Senior Financial Analyst"')}${F('Current job designation', 'designation', p.designation, 'maxlength="120"', true)}</div>
            <div class="row">${F('Current industry', 'industry', p.industry, 'required maxlength="120"')}${F('Years of experience', 'years_experience', p.years_experience, 'type="number" min="0" max="60" required inputmode="numeric"')}</div>
            <div class="row"><div class="fld"><label for="p-budget_band">Approximate setup budget</label><select id="p-budget_band" name="budget_band">${o([['', 'Please choose']].concat(BUDGET), p.budget_band)}</select></div>
              ${F('Time available per week (hours)', 'hours_per_week', p.hours_per_week, 'type="number" min="0" max="80" inputmode="numeric"', true)}</div>
            <div class="fld"><label for="p-prior_experience">Existing freelance or business experience <i>(optional)</i></label><textarea id="p-prior_experience" name="prior_experience" maxlength="2000">${esc(p.prior_experience || '')}</textarea></div>
            <div class="row">${F('Portfolio link', 'portfolio_url', p.portfolio_url, 'type="url" maxlength="200" placeholder="https://"', true)}${F('Existing website', 'website_url', p.website_url, 'type="url" maxlength="200" placeholder="https://"', true)}</div>
            <div class="actions"><button class="btn" type="submit">Save profile</button></div></form></div>
          <div class="panel"><h2>Contact details</h2><form class="f" id="accForm" novalidate>
            <div class="row">${F('Full name', 'full_name', a.full_name, 'required maxlength="120" autocomplete="name"')}<div class="fld"><label for="p-email">Email</label><input id="p-email" value="${esc(a.email || '')}" readonly aria-describedby="emailNote"><p class="note" id="emailNote">To change your email, write to <a href="mailto:launch@anvaaya.co.in">launch@anvaaya.co.in</a>.</p></div></div>
            <div class="row">${F('Phone', 'phone', a.phone, 'type="tel" maxlength="20" autocomplete="tel"', true)}${F('Country', 'country', a.country || 'India', 'required maxlength="60"')}</div>
            <div class="row"><div class="fld"><label for="p-contact_pref">Preferred way to reach you</label><select id="p-contact_pref" name="contact_pref">${o([['', 'No preference'], ['email', 'Email'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp']], a.contact_pref)}</select></div>
              ${F('LinkedIn profile', 'linkedin_url', a.linkedin_url, 'type="url" maxlength="200" placeholder="https://www.linkedin.com/in/..."', true)}</div>
            <div class="actions"><button class="btn" type="submit">Save contact details</button></div></form></div>`);
        $('#launchForm').addEventListener('submit', e => { e.preventDefault(); const f = e.target;
          const y = val(f, 'years_experience'), h = val(f, 'hours_per_week');
          if (!val(f, 'profession') || !val(f, 'industry')) return bad(f, 'profession', 'Please enter your profession and industry.');
          if (y === null || !/^\d{1,2}$/.test(y) || +y > 60) return bad(f, 'years_experience', 'Please enter years of experience between 0 and 60.');
          if (h !== null && (!/^\d{1,2}$/.test(h) || +h > 80)) return bad(f, 'hours_per_week', 'Hours per week must be between 0 and 80.');
          for (const k of ['portfolio_url', 'website_url']) { f.elements[k].value = https(val(f, k)) || ''; if (val(f, k) && !/^https:\/\/\S+\.\S+/.test(val(f, k))) return bad(f, k, 'Please enter a full web address, for example https://www.example.com'); }
          act(() => API.saveLaunch({ profession: val(f, 'profession'), designation: val(f, 'designation'), industry: val(f, 'industry'), years_experience: +y, budget_band: val(f, 'budget_band'),
            hours_per_week: h === null ? null : +h, prior_experience: val(f, 'prior_experience'), portfolio_url: val(f, 'portfolio_url'), website_url: val(f, 'website_url') }, !!S.launch), 'Profile saved'); });
        $('#accForm').addEventListener('submit', e => { e.preventDefault(); const f = e.target;
          if (!val(f, 'full_name') || val(f, 'full_name').length < 2) return bad(f, 'full_name', 'Please enter your full name.');
          if (val(f, 'phone') && !/^\+?[0-9 ()-]{7,20}$/.test(val(f, 'phone'))) return bad(f, 'phone', 'Please enter a valid phone number, or leave it blank.');
          if (!val(f, 'country') || val(f, 'country').length < 2) return bad(f, 'country', 'Please enter your country.');
          f.elements.linkedin_url.value = https(val(f, 'linkedin_url')) || '';
          if (val(f, 'linkedin_url') && !/^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(val(f, 'linkedin_url'))) return bad(f, 'linkedin_url', 'Please paste a LinkedIn link starting with https://');
          act(() => API.saveAccount({ full_name: val(f, 'full_name'), phone: val(f, 'phone'), country: val(f, 'country'), contact_pref: val(f, 'contact_pref'), linkedin_url: val(f, 'linkedin_url') }), 'Contact details saved'); });
      },
      skills: async () => {
        if (!S.launch) return V(`<h1>Skills</h1><div class="panel"><h2>Start with your profile</h2><p>Please save your professional profile first.</p><p><button class="btn" type="button" data-go="profile">Go to my profile</button></p></div>`);
        const chips = lvl => S.skills.filter(s => s.level === lvl).map(s => `<li class="${lvl === 'secondary' ? 'sec' : ''}"><span>${esc(s.skill)}</span><button type="button" data-rm="${esc(s.id)}" aria-label="Remove ${esc(s.skill)}">×</button></li>`).join('');
        V(`<h1>Skills</h1><p class="intro">List the skills you use in your work, in your own words. The business directions are suggested by comparing these skills and your profession with a fixed list.</p>
          <div class="panel"><h2>Your skills</h2>
            <h3>Primary skills</h3>${chips('primary') ? `<ul class="skills" id="skP">${chips('primary')}</ul>` : '<p class="empty">None yet.</p>'}
            <h3>Secondary skills</h3>${chips('secondary') ? `<ul class="skills" id="skS">${chips('secondary')}</ul>` : '<p class="empty">None yet.</p>'}
            <form class="f" id="skForm" novalidate><div class="inline"><div class="fld"><label for="skName">Add a skill</label><input id="skName" name="skill" maxlength="60" placeholder="For example: Power BI" autocomplete="off"></div>
              <div class="fld"><label for="skLevel">Level</label><select id="skLevel" name="level"><option value="primary">Primary</option><option value="secondary">Secondary</option></select></div>
              <div class="fld"><button class="btn" type="submit">Add</button></div></div></form></div>
          <div class="panel"><h2>Next step</h2><p>${S.skills.length ? 'When your list is complete, see the business directions it points to.' : 'Add at least one skill to see business directions.'}</p>
            <p><button class="btn" type="button" id="genBtn" ${S.skills.length ? '' : 'disabled'}>Show business directions</button></p></div>`);
        $('#skForm').addEventListener('submit', e => { e.preventDefault(); const v = $('#skName').value.trim();
          if (v.length < 2) return bad(null, 'skName', 'Please type a skill (at least 2 characters).');
          if (S.skills.some(s => s.skill.toLowerCase() === v.toLowerCase())) return bad(null, 'skName', 'That skill is already listed.');
          if (S.skills.length >= 30) return bad(null, 'skName', 'You can list up to 30 skills.');
          act(async () => { await API.addSkill(v, $('#skLevel').value); }).then(() => { const i = $('#skName'); if (i) i.focus(); }); });
        $('#view').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) act(() => API.removeSkill(isNaN(+b.dataset.rm) ? b.dataset.rm : +b.dataset.rm)); };
        $('#genBtn').addEventListener('click', async () => { const b = $('#genBtn'); b.disabled = true; try { await API.generate(); location.hash = '#/directions'; } catch (e) { fail(e); b.disabled = false; } });
      },
      directions: async () => {
        $('#view').onclick = null;
        const r = S.rec, p = S.plan;
        const selPanel = p ? `<div class="panel"><h2>Your chosen direction</h2><p>You can rename it and keep your own notes. Choosing another direction below replaces it.</p>
            <form class="f" id="planForm" novalidate><div class="fld"><label for="plTitle">Name of your direction</label><input id="plTitle" name="title" required maxlength="160" value="${esc(p.title)}"></div>
            <div class="fld"><label for="plNotes">My notes <i>(optional)</i></label><textarea id="plNotes" name="notes" maxlength="4000">${esc((p.direction || {}).my_notes || '')}</textarea></div>
            <div class="actions"><button class="btn" type="submit">Save</button><button class="btn ghost" type="button" data-go="packages">Continue to packages</button></div></form></div>` : '';
        const card = (x, i) => { const c = x.content || {}, f = x.facts || {}, chosen = p && (p.direction || {}).from_template === x.title;
          return `<article class="dir${chosen ? ' sel' : ''}"><header><h3>${esc(x.title)}</h3><span class="tag">${esc(x.category)}</span></header><p>${esc(c.summary || '')}</p>
            <div class="cols"><div class="fact"><b>Based on what you entered</b><ul><li>Profession: ${esc(f.profession)}${f.profession_matched ? '' : ' (not a direct match for this direction)'}</li>
              ${(f.skills_matched || []).length ? `<li>Skills that match: ${esc(f.skills_matched.map(nice).join(', '))}</li>` : ''}<li>Experience: ${esc(f.years_experience)} years</li></ul></div>
              <div class="assume"><b>Assumptions, not checked</b>${plain(c.assumptions)}</div></div>
            ${f.years_note ? `<p class="note">${esc(f.years_note)}</p>` : ''}
            <details><summary>See the full outline</summary>
              <h4>Services you could offer</h4>${plain(c.what_you_offer)}<h4>Typical customers</h4>${plain(c.typical_customers)}
              <h4>Business name</h4><p>${esc(c.name_concept)}</p><h4>How to charge</h4><p>${esc(c.pricing_model)}</p>
              <h4>Tools you would need</h4>${plain(c.tools)}<h4>Costs to expect at the start</h4>${plain(c.cost_items)}<p class="note">${esc(c.cost_note)}</p>
              ${(f.skills_not_listed || []).length ? `<h4>Skills this direction often uses that you did not list</h4><p>${esc(f.skills_not_listed.join(', '))}</p>` : ''}
              <h4>Ways to find customers</h4>${plain(c.channels)}<h4>A 30-day plan to test the idea</h4>${plain(c.validation_plan)}<h4>First steps</h4>${plain(c.first_steps)}
              <h4>Risks and practical limits</h4>${plain(c.risks)}</details>
            <div class="act">${chosen ? '<span class="tag ok">Your chosen direction</span>' : `<button class="btn sm" type="button" data-pick="${i}">Choose this direction</button>`}</div></article>`; };
        V(`<h1>Business directions</h1><p class="intro">Independent business directions that fit the profession and skills you entered. They are suggestions to consider. They are not a forecast of demand, customers or income.</p>
          ${selPanel}
          <div class="panel"><h2>Suggested for you</h2>${!S.launch || !S.skills.length ? `<p>Save your profile and add your skills first.</p><p><button class="btn" type="button" data-go="${S.launch ? 'skills' : 'profile'}">Continue</button></p>` :
            !r ? '<p>No suggestions have been prepared yet.</p><p><button class="btn" type="button" id="genBtn">Show business directions</button></p>' :
            `<p class="note">Prepared on ${fmtD(r.generated_at)} from: ${esc(r.input_snapshot.profession)}, ${esc(r.input_snapshot.years_experience)} years, skills: ${esc((r.input_snapshot.skills || []).map(nice).join(', '))}. Method: fixed matching rules (no AI). <button class="btn ghost sm" type="button" id="genBtn">Prepare again from my current profile</button></p>
             ${r.items.map(card).join('') || '<p class="empty">No direction matched.</p>'}`}</div>
          <div class="panel"><h2>Have your own idea?</h2><p>You can enter a direction of your own instead.</p><form class="f" id="ownForm" novalidate><div class="inline"><div class="fld"><label for="ownTitle">My business direction</label><input id="ownTitle" maxlength="160" placeholder="Describe it in a few words"></div><div></div><div class="fld"><button class="btn ghost" type="submit">Use this</button></div></div></form></div>`);
        const g = $('#genBtn'); if (g) g.addEventListener('click', async () => { g.disabled = true; await act(() => API.generate(), 'Suggestions prepared'); });
        $$('[data-pick]').forEach(b => b.addEventListener('click', () => act(() => API.selectDirection(r.id, +b.dataset.pick), 'Direction chosen')));
        const pf = $('#planForm'); if (pf) pf.addEventListener('submit', e => { e.preventDefault(); const t = $('#plTitle').value.trim(); if (t.length < 2) return bad(null, 'plTitle', 'Please enter a name.');
          act(() => API.savePlan(p.id, t, Object.assign({}, p.direction, { my_notes: $('#plNotes').value.trim() })), 'Saved'); });
        $('#ownForm').addEventListener('submit', e => { e.preventDefault(); const t = $('#ownTitle').value.trim(); if (t.length < 2) return bad(null, 'ownTitle', 'Please describe your direction.'); act(() => API.selectDirection(null, null, t), 'Direction saved'); });
      },
      packages: async () => {
        $('#view').onclick = null;
        const P = await API.packages();
        const openFor = k => S.orders.find(o => OPENST.includes(o.status) && (o.package_code === k.code || (o.items[0] || {}).description === k.name));
        const lim = l => Object.entries(l || {}).map(([k, v]) => `${words(k).replace(/^./, c => c.toUpperCase()).replace(/^Ai\b/, 'AI')}: ${v}`);
        V(`<h1>Packages</h1><p class="intro">Each package has a fixed list of what is delivered and what is not. Prices include GST. Anything outside a package is quoted separately.</p>
          <div class="pk">${P.map(k => `<div class="plan" data-code="${esc(k.code)}"><h3>${esc(k.name)}</h3><p class="price">${money(k.price)}<small>${k.price_includes_gst ? 'including GST' : 'plus GST at ' + Number(k.gst_rate) + '%'} · one-time</small></p>
            <h4>Included</h4>${list(k.inclusions)}<h4>Not included</h4>${list(k.exclusions, 'list x plainx')}${lim(k.limits).length ? `<h4>Limits</h4>${list(lim(k.limits), 'list x plainx')}` : ''}
            ${openFor(k) ? `<p class="openord"><span class="tag wait">Order ${esc(openFor(k).order_no)} is open</span></p><button class="btn ghost" type="button" data-go="orders">View my order</button>` : `<button class="btn" type="button" data-order="${esc(k.code)}">Order ${esc(k.name)}</button>`}</div>`).join('') || '<p class="empty">No packages are available at the moment.</p>'}</div>
          <div class="panel"><h2>Need something else?</h2><p>For requirements outside these packages, email <a href="mailto:launch@anvaaya.co.in">launch@anvaaya.co.in</a> and we will prepare a separate quotation.</p></div>`);
        $$('.plainx li').forEach(li => li.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg>'));
        $$('[data-order]').forEach(b => b.addEventListener('click', async () => { const k = P.find(x => x.code === b.dataset.order);
          if (!await ask(`Order ${k.name}?`, `<p>${money(k.price)} ${k.price_includes_gst ? 'including GST' : 'plus GST'}, one-time.</p><p>Placing the order does not take any payment. We will email you the invoice and payment details. Work starts after your payment has been recorded.</p><p>${REFUND}</p>`, 'Place order')) return;
          if (b.disabled) return; busy(b, true, 'Placing your order...'); try { const o = await API.placeOrder(k.code); toast('Order ' + o.order_no + ' placed'); location.hash = '#/orders'; } catch (e) { fail(e); busy(b, false); if (/open order/i.test(e.message || '')) route(true); } }));
      },
      orders: async () => {
        $('#view').onclick = null;
        const O = S.orders, paid = o => o.payments.reduce((a, p) => a + Number(p.amount), 0);
        const canCancel = o => o.status === 'placed' && !o.payments.length && !!API.cancelOrder;
        V(`<h1>Orders and payments</h1><p class="intro">An order shows as paid once Anvaaya has recorded your payment. If you have paid and it is not shown within two working days, email <a href="mailto:launch@anvaaya.co.in">launch@anvaaya.co.in</a> with your payment reference.</p>
          <div class="panel"><h2>Your orders</h2>${O.length ? `<table class="tbl"><thead><tr><th>Order</th><th>Package</th><th class="num">Before GST</th><th class="num">GST</th><th class="num">Total</th><th class="num">Received</th><th>Status</th></tr></thead><tbody>
            ${O.map(o => `<tr><td data-l="Order">${esc(o.order_no)}<br><span class="note">${fmtD(o.created_at)}</span></td><td data-l="Package">${esc((o.items[0] || {}).description || '')}</td><td class="num" data-l="Before GST">${money(o.amount_taxable)}</td><td class="num" data-l="GST">${money(o.amount_tax)}</td>
              <td class="num" data-l="Total">${money(o.amount_total)}</td><td class="num" data-l="Received">${money(paid(o))}${OPENST.includes(o.status) && paid(o) > 0 ? `<br><span class="note">Balance ${money(Math.max(0, o.amount_total - paid(o)))}</span>` : ''}${o.status !== 'cancelled' && Number(o.refunded_gross) > 0 ? `<br><span class="note">Refunded ${money(o.refunded_gross)}</span>` : ''}</td><td data-l="Status">${tag(o.status)}${o.status === 'cancelled' && paid(o) > 0 ? `<br><span class="note">Paid ${money(paid(o))}</span><br><span class="note">Refunded ${money(o.refunded_gross || 0)}</span><br><span class="note">Kept by Anvaaya ${money(paid(o) - Number(o.refunded_gross || 0))}</span>` : ''}</td></tr>`).join('')}</tbody></table>${O.some(canCancel) ? `<div class="rowact"><p class="note">An order with no payment recorded can be cancelled.</p><div class="acts">${O.filter(canCancel).map(o => `<button class="btn ghost sm" type="button" data-cancel="${esc(o.id)}" data-no="${esc(o.order_no)}">Cancel order ${esc(o.order_no)}</button>`).join('')}</div></div>` : ''}` :
            '<p class="empty">You have not placed an order yet.</p><p><button class="btn" type="button" data-go="packages">See the packages</button></p>'}</div>
          <div class="panel" id="refundRule"><h2>Cancelling and refunds</h2><p>An order that is not paid yet can be cancelled here. ${REFUND}</p></div>
          ${O.some(o => o.payments.length) ? `<div class="panel"><h2>Payments recorded</h2><table class="tbl"><thead><tr><th>Date</th><th>Order</th><th>Reference</th><th class="num">Amount</th></tr></thead><tbody>
            ${O.flatMap(o => o.payments.map(p => `<tr><td data-l="Date">${fmtD(p.received_on)}</td><td data-l="Order">${esc(o.order_no)}</td><td data-l="Reference">${esc(p.reference)}</td><td class="num" data-l="Amount">${money(p.amount)}</td></tr>`)).join('')}</tbody></table></div>` : ''}`);
        $$('[data-cancel]').forEach(b => b.addEventListener('click', async () => { if (!await ask(`Cancel order ${b.dataset.no}?`, '<p>No payment has been recorded for this order. Cancelling it cannot be undone; you can place a new order at any time.</p>', 'Cancel this order')) return; act(() => API.cancelOrder(b.dataset.cancel), 'Order ' + b.dataset.no + ' cancelled'); }));
      }
    };
    await route();
  }

  boot().then(() => PAGE === 'account' ? Account() : PAGE === 'launch-app' ? LaunchApp() : PAGE === 'partner-app' ? PartnerApp() : null)
    .catch(e => { const t = $('#authBox') || $('#view'); if (t) { t.innerHTML = `<h1>Not available</h1><p>${esc(friendly(e))}</p>`; const a = $('#app'); if (a) a.hidden = false; } });
})();
