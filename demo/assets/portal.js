/* Anvaaya client demos: sign-in session and calls to Supabase (demo_my, demo_key). No secrets in here. */
(function () {
  var C = window.ANV_DEMO_CFG, SK = 'anv_demo_session_v1';
  function load() { try { return JSON.parse(localStorage.getItem(SK)); } catch (e) { return null; } }
  function save(s) { try { localStorage.setItem(SK, JSON.stringify(s)); } catch (e) {} }
  function clear() { try { localStorage.removeItem(SK); } catch (e) {} }
  function err(msg, code) { var e = new Error(msg); e.code = code || msg; return e; }
  async function token(body, grant) {
    var r = await fetch(C.url + '/auth/v1/token?grant_type=' + grant, {
      method: 'POST', headers: { apikey: C.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) {
      var m = j.error_description || j.msg || j.message || '';
      throw err(/invalid/i.test(m) ? 'The email or password is not correct.' : (m || 'Sign-in failed. Please try again.'), 'auth');
    }
    var s = { access_token: j.access_token, refresh_token: j.refresh_token,
      expires_at: j.expires_at || (Date.now() / 1000 + (j.expires_in || 3600)), email: (j.user && j.user.email) || body.email };
    save(s); return s;
  }
  async function session() {
    var s = load(); if (!s || !s.access_token) return null;
    if (s.expires_at * 1000 < Date.now() + 60000) {
      try { s = await token({ refresh_token: s.refresh_token }, 'refresh_token'); } catch (e) { clear(); return null; }
    }
    return s;
  }
  async function rpc(name, args) {
    var s = await session(); if (!s) throw err('Please sign in.', 'signin');
    var r = await fetch(C.url + '/rest/v1/rpc/' + name, { method: 'POST',
      headers: { apikey: C.key, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {}) });
    var j = await r.json().catch(function () { return null; });
    if (r.status === 401) { clear(); throw err('Please sign in.', 'signin'); }
    if (!r.ok) { var m = (j && (j.message || j.hint)) || ('Error ' + r.status); throw err(m, m); }
    return j;
  }
  /* Calls made before sign-in (invitation and reset links). With the public key alone, Supabase lets these reach only the
     five invite / reset functions; every table stays closed. */
  async function pub(name, args) {
    var r;
    try {
      r = await fetch(C.url + '/rest/v1/rpc/' + name, { method: 'POST',
        headers: { apikey: C.key, Authorization: 'Bearer ' + C.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) });
    } catch (e) { throw err('Network problem.', 'net'); }
    var j = await r.json().catch(function () { return null; });
    if (!r.ok || !j) throw err('Service problem.', 'net');
    return j;
  }
  async function signIn(email, pw) {
    var r = await token({ email: String(email).trim().toLowerCase(), password: pw }, 'password');
    /* 24-Dec-2026: note each sign-in (time and device only) for the usage report. Never blocks or fails the sign-in.
       keepalive: the page often moves straight on to the demo, and the note must still arrive. */
    try { var w = window.innerWidth;
      fetch(C.url + '/rest/v1/rpc/demo_note_signin', { method: 'POST', keepalive: true,
        headers: { apikey: C.key, Authorization: 'Bearer ' + r.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_device: (w < 700 ? 'phone' : w < 1100 ? 'tablet' : 'desktop') + ' ' + ((navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari)\/[\d]+/) || [''])[0]) }) }).catch(function () {});
    } catch (e) {}
    return r;
  }
  async function signOut() {
    var s = load(); clear();
    if (s) { try { await fetch(C.url + '/auth/v1/logout', { method: 'POST', headers: { apikey: C.key, Authorization: 'Bearer ' + s.access_token } }); } catch (e) {} }
  }
  window.AnvDemo = { session: session, rpc: rpc, pub: pub, signIn: signIn, signOut: signOut, current: load };
})();
