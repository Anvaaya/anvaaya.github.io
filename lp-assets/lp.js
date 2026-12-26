/* Anvaaya Launch + Partners - public pages: menu, form validation, form submit.
   The form posts JSON to the address in the form's data-endpoint attribute.
   STATUS: NOT LIVE. Today that address is a local test stub (see INTEGRATION_STATUS.md). */
(function () {
  'use strict';
  document.documentElement.classList.add('js');

  // ---- mobile menu
  var menu = document.querySelector('.menu'), nav = document.getElementById('nav');
  if (menu && nav) {
    var setOpen = function (open) {
      nav.classList.toggle('open', open);
      menu.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    menu.addEventListener('click', function () { setOpen(!nav.classList.contains('open')); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
  }

  // ---- a button can pre-select what the visitor wants in the form
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-interest]'), sel = document.querySelector('select[name=interest]');
    if (a && sel) sel.value = a.getAttribute('data-interest');
  });

  // ---- where the visitor came from (only the allowed list is ever sent)
  var SOURCES = { linkedin: 'LinkedIn', instagram: 'Instagram', referral: 'Referral', webinar: 'Webinar', google: 'Organic search', email: 'Email outreach' };
  var qs = new URLSearchParams(location.search);
  var utmSource = SOURCES[(qs.get('utm_source') || '').toLowerCase()] || '';
  var campaign = (qs.get('utm_campaign') || '').replace(/[^\w .-]/g, '').slice(0, 60);

  // ---- validation
  var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
  var RULES = {
    full_name: function (v) { return v.length >= 2 && v.length <= 120 ? '' : 'Please enter your full name.'; },
    email: function (v) { return EMAIL.test(v) && v.length <= 200 ? '' : 'Please enter a valid email address.'; },
    phone: function (v) { return v === '' || /^[+0-9][0-9 ()-]{6,19}$/.test(v) ? '' : 'Please enter a valid phone number, or leave it blank.'; },
    phone_required: function (v) { return /^[+0-9][0-9 ()-]{6,19}$/.test(v) ? '' : 'Please enter a phone number we can reach you on.'; },
    required: function (v) { return v !== '' ? '' : 'Please fill this in.'; },
    years: function (v) { return /^\d{1,2}$/.test(v) && +v <= 60 ? '' : 'Please enter years of experience (0 to 60).'; },
    url: function (v) { return v === '' || /^https:\/\/([a-z0-9-]+\.)*linkedin\.com\/.+/i.test(v) ? '' : 'Please paste a LinkedIn link starting with https://, or leave it blank.'; },
    message: function (v) { return v.length <= 4000 ? '' : 'Please keep this under 4,000 characters.'; },
    city: function (v) { return v.length >= 2 && v.length <= 120 ? '' : 'Please enter your city.'; },
    topic: function (v) { return v.length < 10 ? 'Please tell us in a sentence or two what you would like to discuss.' : v.length <= 2000 ? '' : 'Please keep this under 2,000 characters.'; },
    consent: function (v, el) { return el.checked ? '' : 'Please tick this box so that we may contact you.'; }
  };

  // ---- discovery session request: preferred dates in India time, with the same time on the visitor's own clock
  var slotBox = document.querySelector('[data-slots]'), visitorTz = '';
  try { visitorTz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { visitorTz = ''; }
  var WINDOWS = { morning: [10, 13], afternoon: [14, 17], evening: [18, 21] };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  // the instant at which the clock in India shows the given date and hour
  var istInstant = function (iso, hour) { var p = iso.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], hour) - 330 * 60000); };
  var localText = function (iso, win) {
    var w = WINDOWS[win]; if (!iso || !w) return '';
    var a = istInstant(iso, w[0]), b = istInstant(iso, w[1]);
    if (a.getTimezoneOffset() === -330) return '';                     // the device is already on India time
    var day = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, time = { hour: '2-digit', minute: '2-digit' };
    try { return 'On your clock' + (visitorTz ? ' (' + visitorTz.replace(/_/g, ' ') + ')' : '') + ': ' + a.toLocaleString([], day) + ' to ' + b.toLocaleTimeString([], time); }
    catch (e) { return ''; }
  };
  if (slotBox) {
    var DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var ahead = +slotBox.getAttribute('data-days') || 21, ist = new Date(Date.now() + 330 * 60000), opts = [];
    for (var i = 2; i <= ahead; i++) {                                   // from the day after tomorrow (India), never a Sunday
      var d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + i));
      if (d.getUTCDay() === 0) continue;
      opts.push([d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()), DAY[d.getUTCDay()] + ', ' + pad(d.getUTCDate()) + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear()]);
    }
    Array.prototype.forEach.call(slotBox.querySelectorAll('[data-slot]'), function (rowEl) {
      var ds = rowEl.querySelector('[data-slot-date]'), ws = rowEl.querySelector('[data-slot-window]'), note = rowEl.querySelector('[data-slot-local]');
      opts.forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; ds.appendChild(op); });
      var upd = function () { note.textContent = localText(ds.value, ws.value); if (rowEl.classList.contains('bad')) checkSlots(); };
      ds.addEventListener('change', upd); ws.addEventListener('change', upd);
    });
    var line = slotBox.querySelector('[data-tz-line]');
    if (line && new Date().getTimezoneOffset() !== -330) line.textContent = 'Times are India time (IST), Monday to Saturday. Each choice is also shown on your own clock' + (visitorTz ? ' (' + visitorTz.replace(/_/g, ' ') + ')' : '') + '.';
  }
  // returns the list of chosen slots, or null after marking the row that is wrong
  function checkSlots() {
    var out = [], bad = null, seen = {};
    Array.prototype.forEach.call(slotBox.querySelectorAll('[data-slot]'), function (rowEl) {
      var ds = rowEl.querySelector('[data-slot-date]'), ws = rowEl.querySelector('[data-slot-window]'), err = rowEl.querySelector('.err'), msg = '';
      if (ds.hasAttribute('data-need') && !ds.value && !ws.value) msg = 'Please choose at least one date and time.';
      else if (!!ds.value !== !!ws.value) msg = ds.value ? 'Please choose a time for this date.' : 'Please choose a date for this time.';
      else if (ds.value && seen[ds.value + ws.value]) msg = 'This is the same as an earlier choice. Please pick another, or clear it.';
      if (ds.value && ws.value && !msg) { seen[ds.value + ws.value] = 1; out.push({ date: ds.value, window: ws.value }); }
      rowEl.classList.toggle('bad', !!msg); err.textContent = msg;
      [ds, ws].forEach(function (el) { if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); });
      if (msg && !bad) bad = ds.value && !ws.value ? ws : ds;
    });
    checkSlots.first = bad;
    return bad ? null : out;
  }

  function check(el) {
    var rule = RULES[el.getAttribute('data-rule')];
    if (!rule) return true;
    var msg = rule((el.value || '').trim(), el);
    var fld = el.closest('.fld');
    if (fld) {
      fld.classList.toggle('bad', !!msg);
      var err = fld.querySelector('.err');
      if (err) err.textContent = msg;
    }
    if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
    return !msg;
  }

  Array.prototype.forEach.call(document.querySelectorAll('form.f'), function (form) {
    var box = form.querySelector('.msg'), btn = form.querySelector('button[type=submit]');
    var fields = form.querySelectorAll('[data-rule]');
    var started = Date.now();
    var say = function (kind, text) { box.className = 'msg ' + kind; box.textContent = text; box.focus(); };

    Array.prototype.forEach.call(fields, function (el) {
      // An error line appearing or disappearing moves the page. If that happened between mouse-down and mouse-up,
      // the click on the next field or the Send button would be lost. So: clear an error while the visitor types,
      // and show a new one a moment after leaving the field, not at the instant of the click.
      var recheck = function () { if (el.closest('.fld.bad')) check(el); };
      el.addEventListener('input', recheck);
      el.addEventListener('change', recheck);
      el.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement !== el) check(el); }, 250); });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var firstBad = null;
      var slots = null, hasSlots = slotBox && form.contains(slotBox);
      if (hasSlots) { slots = checkSlots(); if (!slots) firstBad = checkSlots.first; }
      Array.prototype.forEach.call(fields, function (el) { if (!check(el) && !firstBad) firstBad = el; });
      if (firstBad) { say('bad', 'Please correct the highlighted fields.'); firstBad.focus(); return; }

      var data = {}, details = {};
      Array.prototype.forEach.call(form.elements, function (el) {
        if (!el.name || el.type === 'submit') return;
        var v = el.type === 'checkbox' ? el.checked : (el.value || '').trim();
        if (el.hasAttribute('data-detail')) { if (v !== '') details[el.name] = v; } else data[el.name] = v;
      });
      // a filled hidden field means a robot: pretend it worked, send nothing
      if (data.website) { form.reset(); say('ok', form.getAttribute('data-thanks')); return; }
      // sent within moments of the page opening (a robot, or a browser that filled the form in by itself): nothing is sent and
      // the visitor is told so, and asked to press the button again - never told "received" when nothing was
      if (Date.now() - started < 2500) { started = 0; say('bad', 'Please check your details, then press the button once more to send them.'); return; }
      delete data.website;
      data.vertical = form.getAttribute('data-vertical');
      data.source = utmSource || data.source || 'Direct enquiry';
      data.campaign = campaign || form.getAttribute('data-campaign') || '';
      data.details = details;
      data.page = location.pathname;
      if (hasSlots) { data.slots = slots; data.time_zone = visitorTz; }

      if (btn.disabled) return;                       // a second click while the first is being sent
      btn.disabled = true;
      var label = btn.textContent; btn.textContent = 'Sending...';
      var contact = form.getAttribute('data-contact') || '';
      var failed = function (why) {
        say('bad', why === 'busy' ? 'We are receiving a lot of requests just now. Please try again in an hour, or email ' + contact + '.'
          : why === 'net' ? 'Sorry, we could not send your details just now. Please check your connection and try again, or email ' + contact + '.'
          : 'Sorry, we could not send your details just now. Please try again, or email ' + contact + '.');
      };
      var cfg = window.LP_CONFIG || {}, live = cfg.MOCK === false && cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY, req;
      if (live) {
        // live: the database function is the only thing a signed-out visitor can call; it answers {ok:true} or {ok:false, reason}
        data.privacy_version = (cfg.POLICY_VERSIONS || {}).privacy || '';
        req = fetch(cfg.SUPABASE_URL + '/rest/v1/rpc/' + (form.getAttribute('data-rpc') === 'lp_discovery_request' ? 'lp_discovery_request' : 'lp_enquiry_submit'), {
          method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + cfg.SUPABASE_ANON_KEY },
          body: JSON.stringify({ p: data })
        });
      } else {
        // preview: a local stub that stores nothing
        req = fetch(form.getAttribute('data-endpoint'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      }
      req.then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j || {} }; });
      }).then(function (r) {
        // the thank-you message is shown only after the server has accepted the enquiry
        if (r.status >= 200 && r.status < 300 && r.body.ok === true) { form.reset(); Array.prototype.forEach.call(form.querySelectorAll('[data-slot-local]'), function (n) { n.textContent = ''; }); say('ok', form.getAttribute('data-thanks')); }
        else failed(r.status === 429 || r.body.reason === 'busy' ? 'busy' : 'other');
      }).catch(function () {
        failed('net');
      }).then(function () { btn.disabled = false; btn.textContent = label; });
    });
  });
})();
