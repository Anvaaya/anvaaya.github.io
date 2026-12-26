(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var calm = matchMedia('(prefers-reduced-motion: reduce)');
  var sw = $('meta[name="lpp-analytics"]');
  if (sw && sw.content === 'on' && !window.gtag) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date()); window.gtag('config', sw.getAttribute('data-id'));
    var g = document.createElement('script'); g.async = true; g.src = 'https://www.googletagmanager.com/gtag/js?id=' + sw.getAttribute('data-id');
    document.head.appendChild(g);
  }
  function track(name, params) {
    try { document.dispatchEvent(new CustomEvent('lpp:track', { detail: { name: name, params: params || {} } })); } catch (e) {  }
    if (window.gtag) { try { window.gtag('event', name, params || {}); } catch (e) {  } }
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-ev]'); if (!a) return;
    var p = { link_text: a.textContent.trim().slice(0, 60) };
    if (a.dataset.place) p.placement = a.dataset.place;
    if (a.dataset.ev === 'section_nav') p.section = a.getAttribute('href').slice(1);
    track(a.dataset.ev, p);
  }, true);
  var qs = new URLSearchParams(location.search), keep = new URLSearchParams();
  ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (k) {
    var v = (qs.get(k) || '').replace(/[^\w .-]/g, '').slice(0, 60); if (v) keep.set(k, v);
  });
  if (keep.toString()) $$('a[href^="/launch/"], a[href^="/partners/"]').forEach(function (a) {
    var u = new URL(a.href); keep.forEach(function (v, k) { u.searchParams.set(k, v); }); a.href = u.pathname + u.search + u.hash;
  });
  var menu = $('.menu'), nav = $('#nav');
  function setMenu(open) { nav.classList.toggle('open', open); menu.setAttribute('aria-expanded', String(open)); }
  menu.addEventListener('click', function () { setMenu(!nav.classList.contains('open')); });
  nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  $('.top .btn').addEventListener('click', function () { setMenu(false); });
  $('.top').addEventListener('focusout', function (e) { if (e.relatedTarget && !e.relatedTarget.closest('.top')) setMenu(false); });
  function room() { document.documentElement.style.scrollPaddingTop = ($('.top').offsetHeight + 15) + 'px'; }
  document.addEventListener('click', function (e) { if (!e.target.closest('.top')) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); menu.focus(); } });
  var sets = {};
  $$('[data-tabs]').forEach(function (list) {
    var name = list.dataset.tabs, tabs = $$('[role=tab]', list), at = 0;
    var pans = tabs.map(function (t) { return document.getElementById(t.getAttribute('aria-controls')); });
    var log = $('[data-log="' + name + '"]'), box = list.closest('.swimbox'), lit = box && $('.lit', box);
    var wrap = pans[0].closest('[data-ev-tab]');
    function go(i, how) {
      at = (i + tabs.length) % tabs.length;
      tabs.forEach(function (t, n) {
        var on = n === at; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
        t.classList.toggle('past', n < at); pans[n].classList.toggle('on', on);
      });
      list.style.setProperty('--at', String(tabs.length > 1 ? at / (tabs.length - 1) : 0));
      if (log) $$('li', log).forEach(function (li, n) { li.classList.toggle('on', n <= at); });
      if (lit) lit.style.strokeDashoffset = String(1 - litAt(lit, at, tabs.length));
      if (how === 'user' && pans[at].getBoundingClientRect().top > innerHeight - 140) pans[at].scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
      if (how === 'user' && wrap) track(wrap.dataset.evTab, { group: name, item: tabs[at].textContent.trim() });
    }
    tabs.forEach(function (t, i) { t.addEventListener('click', function () { go(i, 'user'); }); });
    list.addEventListener('keydown', function (e) {
      var n = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (n === undefined) return;
      e.preventDefault(); go(n, 'user'); tabs[at].focus();
    });
    sets[name] = { go: go, at: function () { return at; }, n: tabs.length };
    go(0);
  });
  function litAt(path, i, n) {
    var total = path.getTotalLength(), x = (i + 0.5) * 1000 / n, lo = 0, hi = total;
    for (var k = 0; k < 18; k++) { var m = (lo + hi) / 2; if (path.getPointAtLength(m).x < x) lo = m; else hi = m; }
    return lo / total;
  }
  var LEAST = 3500, MOST = 6500, WORD = 200;
  if ('IntersectionObserver' in window) {
    $$('.dia').forEach(function (box) {
      var held = false, focus = false, hover = matchMedia('(hover: hover)');
      box.addEventListener('click', function () { held = true; });
      box.addEventListener('keydown', function () { held = true; });
      box.addEventListener('focusin', function () { focus = true; });
      box.addEventListener('focusout', function () { focus = false; });
      new IntersectionObserver(function (l) { if (!l[l.length - 1].isIntersecting) held = focus = false; }).observe(box);
      function waits() {
        if (held || focus || calm.matches || document.hidden || (hover.matches && box.matches(':hover'))) return true;
        var a = document.activeElement; if (box.contains(a) && a.matches(':focus-visible')) return true;
        var t = getSelection(); return !!t && !t.isCollapsed && t.rangeCount > 0 && t.getRangeAt(0).intersectsNode(box);
      }
      $$('.steady', box).forEach(function (text) {
        var pans = $$('.pan', text), s = sets[pans[0].id.slice(0, 2)], seen = false, since = 0;
        var hold = pans.map(function (n) { return Math.min(MOST, Math.max(LEAST, n.innerHTML.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).length * WORD)); });
        var list = pans[0].getAttribute('aria-labelledby'), strip = document.getElementById(list).closest('[role=tablist]');
        new IntersectionObserver(function (l) { seen = l[l.length - 1].isIntersecting; since = 0; }, { threshold: 0.6 }).observe(text);
        strip.addEventListener('click', function () { since = 0; });
        setInterval(function () {
          if (!seen || !strip.offsetWidth || waits()) { since = 0; return; }
          var now = Date.now();
          if (!since) since = now;
          else if (now - since >= hold[s.at()]) { s.go(s.at() + 1); since = now; }
        }, 200);
      });
    });
  }
  var form = $('#wants'), result = $('#result'), last = 'none', peek = $('#peek'), inView = { wants: false, answer: false };
  var SAY = { launch: 'Launch looks like your path', partner: 'Partner looks like your path', both: 'You have a foot on each path' };
  function showPeek() { peek.hidden = !SAY[last] || !inView.wants || inView.answer; if (SAY[last]) $('b', peek).textContent = SAY[last]; }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (l) { inView.wants = l[l.length - 1].isIntersecting; showPeek(); }).observe(form);
    new IntersectionObserver(function (l) { var en = l[l.length - 1]; inView.answer = en.isIntersecting || en.boundingClientRect.top < 0; showPeek(); }, { rootMargin: '0px 0px -200px 0px' }).observe(result);
  }
  function suggest() {
    var l = $$('input[value=L]:checked', form).length, p = $$('input[value=P]:checked', form).length;
    var r = !l && !p ? 'none' : l === p ? 'both' : l > p ? 'launch' : 'partner';
    $$('.res', result).forEach(function (n) { n.classList.toggle('on', n.dataset.res === r); });
    result.dataset.to = r;
    if (r !== last && r !== 'none') track('selector_result', { result: r }); last = r; showPeek();
  }
  form.addEventListener('change', suggest);
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('reset', function () { setTimeout(suggest, 0); });
  suggest();
  addEventListener('pageshow', function () { setTimeout(suggest, 0); });
  function unfold(list, open) {
    list.classList.toggle('all', open); $('.more[aria-controls=' + list.id + ']').setAttribute('aria-expanded', String(open));
  }
  $$('.more').forEach(function (b) {
    var list = document.getElementById(b.getAttribute('aria-controls'));
    b.addEventListener('click', function () {
      var open = b.getAttribute('aria-expanded') !== 'true', first = list.children[+list.dataset.first];
      unfold(list, open);
      if (open) { first.tabIndex = -1; first.focus({ preventScroll: true }); track('show_all', { item: list.id }); } else b.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
  });
  $$('[data-f]').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('[data-f]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      $$('.sc').forEach(function (c) { c.hidden = b.dataset.f !== 'all' && c.dataset.kind.indexOf(b.dataset.f) < 0; });
      unfold($('#sc-list'), true);
      track('example_filter', { item: b.textContent });
    });
  });
  var paper = null;
  addEventListener('beforeprint', function () { paper = $$('.faq details:not([open])'); paper.forEach(function (d) { d.open = true; }); });
  addEventListener('afterprint', function () { (paper || []).forEach(function (d) { d.open = false; }); setTimeout(function () { paper = null; }, 100); });
  $$('.faq details').forEach(function (d) {
    d.addEventListener('toggle', function () { if (d.open && !paper) track('faq_open', { question: $('summary', d).textContent.slice(0, 90) }); });
  });
  var bar = $('#bar'), links = $$('#nav a[href^="#"]'), marks = [25, 50, 75, 100], busy = false;
  var spots = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
  function onScroll() {
    busy = false;
    var max = document.documentElement.scrollHeight - innerHeight, r = max > 0 ? Math.min(1, scrollY / max) : 1;
    bar.style.transform = 'scaleX(' + r + ')';
    var cur = 0; spots.forEach(function (s, i) { if (s.getBoundingClientRect().top < innerHeight * 0.4) cur = i; });
    links.forEach(function (a, i) { if (i === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    while (marks.length && r * 100 >= marks[0] - 0.5) track('scroll_depth', { percent: marks.shift() });
  }
  addEventListener('scroll', function () { if (!busy) { busy = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', function () { room(); onScroll(); }); room(); onScroll();
  if ('IntersectionObserver' in window) {
    var waits = new Map();
    var io = new IntersectionObserver(function (list) {
      list.forEach(function (en) {
        var el = en.target;
        if (en.isIntersecting) waits.set(el, setTimeout(function () { track('section_view', { section: el.dataset.sec }); io.unobserve(el); }, 2000));
        else { clearTimeout(waits.get(el)); waits.delete(el); }
      });
    }, { rootMargin: '-35% 0px -35% 0px' });
    $$('[data-sec]').forEach(function (s) { io.observe(s); });
  }
  document.documentElement.classList.add('ready');
})();
