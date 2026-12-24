/*!
 * anv_import.js - reads a business's own files (Excel .xlsx/.xls, CSV/TSV/TXT in any delimiter and encoding,
 * Excel 2003 XML, Tally XML exports) and maps columns by their headings, with a "What we read" review panel.
 * Needs SheetJS (window.XLSX) for Excel files. No other dependency. Generic: no company data inside.
 *
 *   AnvImport.read(file)                      -> Promise<book>   book = {name, kind, sheets:[{name, rows:[[cell]]}]}
 *   AnvImport.review({file|book, schema, title, options, onImport(records, ctx)})   opens the review panel
 *   AnvImport.template(schema, fileName)      downloads a blank .xlsx with the template headings
 *   AnvImport.num / numDrCr / date / text     the value parsers (Indian numbers, Dr/Cr, any common date)
 *
 * schema = {id, label, key:'field that every real row has', fields:[{key, label, type, required, syn:[...], multi:/regex/}],
 *           validate(rec) -> [warnings], need:[['a','b']] (at least one of each group must be mapped)}
 * type: text | number | money | qty | percent | date | datetime | gstin | drcr | phone | email
 *
 * Extended 24-Dec-2026 for the Real Estate demo: field flag crore:true ("1.1 Cr" = 1.1 crore, not Credit), type 'datetime' (AI.datetime -> 'YYYY-MM-DDTHH:MM' or 'YYYY-MM-DD'),
 * review({det, sheet}) reopens the panel with a saved heading row + mapping, review({extraHtml, onDraw}) adds a block
 * above the mapping (e.g. a file-type chooser), and review() returns {close, el, state}.
 */
(function (global) {
  'use strict';
  var AI = {};
  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  /* ------------------------------------------------------------------ text helpers */
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9%]/g, ''); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function blank(v) { return v === null || v === undefined || (typeof v === 'string' && v.trim() === ''); }
  AI.norm = norm; AI.esc = esc;
  AI.text = function (v) {
    if (blank(v)) return '';
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toFixed(6));
    if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0, 10);
    return String(v).replace(/[\u00a0\s]+/g, ' ').trim();
  };

  /* ------------------------------------------------------------------ numbers */
  /** "1,23,456.00 Dr" | "(1,234)" | "Rs. 5,000/-" | "5 Nos" | "1000.00/Nos" | 12.5 -> {n, side, signed} or null */
  AI.numDrCr = function (v) {
    if (blank(v)) return null;
    if (typeof v === 'number') return isFinite(v) ? { n: v, side: null, signed: v } : null;
    var s = String(v).replace(/[\u00a0\u2009\u202f]/g, ' ').trim();
    if (/^[-\u2013\u2014.]+$|^(nil|na|n\/a|none)$/i.test(s)) return null;
    var side = null, m = s.match(/\b(dr|cr)\.?\s*$/i) || s.match(/^(dr|cr)\.?\b/i);
    if (m) { side = m[1].toLowerCase() === 'dr' ? 'Dr' : 'Cr'; s = s.replace(m[0], ''); }
    var neg = false;
    s = s.trim();
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/^(inr|rs\.?|\u20b9|\$)\s*/i, '').replace(/\/-\s*$/, '').replace(/\s*(inr|rs\.?|\u20b9)$/i, '');
    if (s.indexOf('/') > 0 && !/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(s)) s = s.split('/')[0];
    s = s.trim();
    if (/^[-\u2212]/.test(s)) { neg = !neg; s = s.slice(1); } else if (/-$/.test(s)) { neg = !neg; s = s.slice(0, -1); }
    s = s.replace(/^\+/, '').replace(/[,\s']/g, '');
    if (/^\d+\.\d{3}\.\d{3}(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    var mm = s.match(/^(\d*\.?\d+(?:e[+-]?\d+)?)%?([a-z.]*)$/i);
    if (!mm) return null;
    var n = parseFloat(mm[1]); if (!isFinite(n)) return null;
    var u = mm[2].toLowerCase().replace(/\./g, '');   // 3.5 lakh, 2 lacs, 1.2 crore / cr (unit words such as Nos, Pcs are ignored)
    if (/^(lakhs?|lacs?|lakh?s)$/.test(u)) n = Math.round(n * 1e5 * 100) / 100; else if (/^(crores?|cr)$/.test(u)) n = Math.round(n * 1e7 * 100) / 100;
    if (neg) n = -n;
    var signed = side === 'Cr' ? -n : n;
    return { n: n, side: side, signed: signed };
  };
  AI.num = function (v) { var r = AI.numDrCr(v); return r ? r.n : null; };

  /* ------------------------------------------------------------------ dates */
  function iso(y, m, d) {
    y = +y; m = +m; d = +d;
    if (y < 100) y += y > 70 ? 1900 : 2000;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2200)) return '';
    var dt = new Date(Date.UTC(y, m - 1, d)); if (dt.getUTCMonth() !== m - 1) return '';
    return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }
  function mon(s) { var i = MONTHS.indexOf(String(s).toLowerCase().slice(0, 3)); return i < 0 ? 0 : i + 1; }
  /** Excel serial, Date, 20260401, 01-04-2026, 1/4/26, 2026-04-01, 1-Apr-26, 1 April 2026, Apr 1, 2026 -> 'YYYY-MM-DD' or '' */
  AI.date = function (v) {
    if (blank(v)) return '';
    if (v instanceof Date) return isNaN(v) ? '' : iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
    if (typeof v === 'number') {
      if (v >= 19000101 && v <= 22001231 && Number.isInteger(v)) return iso(Math.floor(v / 10000), Math.floor(v / 100) % 100, v % 100);
      if (v > 59 && v < 100000) { var d = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 864e5)); return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
      return '';
    }
    var s = String(v).trim().replace(/\s+/g, ' ').replace(/^[a-z]{3,9},\s*/i, '');
    s = s.replace(/[ T]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*(am|pm)?\s*(z|[+-]\d{2}:?\d{2})?$/i, '').trim();
    var m;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))) return iso(m[1], m[2], m[3]);
    if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return iso(m[1], m[2], m[3]);
    if ((m = s.match(/^(\d{1,2})[-\/. ](\d{1,2})[-\/. ](\d{2,4})$/))) {
      var a = +m[1], b = +m[2];
      if (b > 12 && a <= 12) return iso(m[3], a, b);              // clearly month-first (US)
      return iso(m[3], b, a);                                      // Indian default: day-month-year
    }
    if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[-\/. ]*([a-z]{3,9})\.?[-\/.,' ]*(\d{2,4})$/i)) && mon(m[2])) return iso(m[3], mon(m[2]), m[1]);
    if ((m = s.match(/^([a-z]{3,9})\.?[-\/. ]*(\d{1,2})(?:st|nd|rd|th)?,?[-\/. ]*(\d{2,4})$/i)) && mon(m[1])) return iso(m[3], mon(m[1]), m[2]);
    if ((m = s.match(/^\d+(\.\d+)?$/)) && +s > 59 && +s < 100000) return AI.date(+s);
    return '';
  };
  /** Date and time: Excel serial with a fraction, "12-11-2026 10:42 AM", "2026-11-12T10:42", "12/11/26 22:05", Date -> 'YYYY-MM-DDTHH:MM' (no time found -> 'YYYY-MM-DD') */
  AI.datetime = function (v) {
    if (blank(v)) return '';
    var p2 = function (n) { return String(n).padStart(2, '0'); };
    if (v instanceof Date) { if (isNaN(v)) return ''; var dd = AI.date(v); return dd && (v.getHours() || v.getMinutes()) ? dd + 'T' + p2(v.getHours()) + ':' + p2(v.getMinutes()) : dd; }
    var num = typeof v === 'number' ? v : (/^\d{5}\.\d+$/.test(String(v).trim()) ? +String(v).trim() : null);
    if (num !== null && num > 59 && num < 100000) {
      var ms = Math.round(num * 864e5 / 60000) * 60000, d = new Date(Date.UTC(1899, 11, 30) + ms);
      var ds = iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); if (!ds) return '';
      return (num % 1) ? ds + 'T' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) : ds;
    }
    if (typeof v === 'number') return AI.date(v);
    var s = String(v).trim().replace(/\s+/g, ' '), m = s.match(/[ T,]+(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?(?:\.\d+)?\s*(am|pm|a\.m\.|p\.m\.)?\s*(z|[+-]\d{2}:?\d{2}|ist)?$/i);
    var d0 = AI.date(m ? s.slice(0, m.index) : s); if (!d0) return '';
    if (!m) return d0;
    var h = +m[1], mi = +m[2], ap = (m[3] || '').toLowerCase().replace(/\./g, '');
    if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
    if (h > 23 || mi > 59) return d0;
    return d0 + 'T' + p2(h) + ':' + p2(mi);
  };
  AI.gstinOk = function (g) { return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(g || '')); };
  /** GST state codes accepted (an app may replace this with its own list, e.g. AnvImport.gstStates = App.gst.states). */
  AI.gstStates = {};
  ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '26', '27', '29', '30', '31', '32', '33', '34', '35', '36', '37', '38', '97'].forEach(function (c) { AI.gstStates[c] = c; });
  var GCH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function gstCheckDigit(f14) { var t = 0; for (var i = 0; i < 14; i++) { var p = GCH.indexOf(f14[i]) * (i % 2 === 0 ? 1 : 2); t += Math.floor(p / 36) + (p % 36); } return GCH[(36 - (t % 36)) % 36]; }
  /** '' when the GSTIN is valid, else the reason: bad length / bad state code / bad format / check digit fails. A blank GSTIN is not checked here (unregistered party). */
  AI.gstinCheck = function (g) {
    g = String(g || '').toUpperCase().replace(/\s+/g, '');
    if (g.length !== 15) return 'bad length: ' + g.length + ' character' + (g.length === 1 ? '' : 's') + ' (a GSTIN has 15)';
    if (!AI.gstStates[g.slice(0, 2)]) return 'bad state code "' + g.slice(0, 2) + '"';
    if (!AI.gstinOk(g)) return 'bad format (state code + PAN + entity no. + Z + check digit)';
    if (gstCheckDigit(g.slice(0, 14)) !== g[14]) return 'check digit fails (a character is mistyped)';
    return '';
  };

  /* ------------------------------------------------------------------ reading files */
  function decodeText(bytes) {
    if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) return new TextDecoder('utf-8').decode(bytes.subarray(3));
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    // UTF-16 without BOM (every other byte zero)
    var zeros = 0, n = Math.min(bytes.length, 400); for (var i = 1; i < n; i += 2) if (bytes[i] === 0) zeros++;
    if (n > 20 && zeros > n / 4) return new TextDecoder('utf-16le').decode(bytes);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
  }
  AI.decodeText = decodeText;
  /** Delimited text: detects , ; TAB | (and Excel's "sep=" line), quoted fields, CRLF. -> rows[][] */
  AI.parseDelimited = function (text) {
    text = String(text).replace(/^\uFEFF/, '');
    var delim = null, first = text.slice(0, 20).match(/^sep=(.)\r?\n/i);
    if (first) { delim = first[1]; text = text.slice(first[0].length); }
    if (!delim) {
      var lines = text.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 30), best = ',', bestScore = -1;
      [',', ';', '\t', '|'].forEach(function (d) {
        var counts = lines.map(function (l) { var c = 0, q = false; for (var i = 0; i < l.length; i++) { if (l[i] === '"') q = !q; else if (!q && l[i] === d) c++; } return c; });
        var freq = {}; counts.forEach(function (c) { if (c) freq[c] = (freq[c] || 0) + 1; });
        var mode = 0, mf = 0; Object.keys(freq).forEach(function (k) { if (freq[k] > mf || (freq[k] === mf && +k > mode)) { mf = freq[k]; mode = +k; } });
        var score = mf * 10 + mode; if (mode > 0 && score > bestScore) { bestScore = score; best = d; }
      });
      delim = best;
    }
    var rows = [], row = [], cell = '', q = false, i = 0, L = text.length;
    for (; i < L; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
      if (ch === '"' && cell.trim() === '') { q = true; cell = ''; continue; }
      if (ch === delim) { row.push(cell); cell = ''; continue; }
      if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; continue; }
      cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.map(function (r) { return r.map(function (c) { return c.trim(); }); });
  };

  /* ---------------------------------------------------------------- Tally XML */
  function kids(el, name) { var out = []; for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.tagName.toUpperCase() === name) out.push(c); return out; }
  function kid(el, name) { for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.tagName.toUpperCase() === name) return c; return null; }
  function kt(el, names) { for (var i = 0; i < names.length; i++) { var c = kid(el, names[i]); if (c && c.textContent.trim()) return c.textContent.trim(); } return ''; }
  function deep(el, path) { var cur = [el]; path.split('/').forEach(function (p) { var nx = []; cur.forEach(function (e) { nx = nx.concat(kids(e, p)); }); cur = nx; }); return cur; }
  function deepText(el, paths) { for (var i = 0; i < paths.length; i++) { var f = deep(el, paths[i]).filter(function (e) { return e.textContent.trim(); })[0]; if (f) return f.textContent.trim(); } return ''; }
  function tnum(s) { var r = AI.numDrCr(s); return r ? r.n : 0; }
  function nameOf(el) { return el.getAttribute('NAME') || kt(el, ['NAME']) || deepText(el, ['NAME.LIST/NAME', 'LANGUAGENAME.LIST/NAME.LIST/NAME']); }
  function r2(n) { return Math.round(n * 100) / 100; }
  function fmtDrCr(n) { if (!n) return ''; return Math.abs(n).toFixed(2) + (n < 0 ? ' Dr' : ' Cr'); }   // Tally XML: negative amount = debit
  /** Tally XML (Day Book / vouchers, ledger masters, stock items) -> virtual sheets with plain headings. */
  AI.parseTallyXML = function (text) {
    text = String(text).replace(/&#(?:[0-8]|1[124-9]|2\d|3[01]);/g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    var doc = new DOMParser().parseFromString(text, 'text/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('The XML file could not be read (it is not well-formed).');
    var sheets = [];
    var V = [].slice.call(doc.getElementsByTagName('VOUCHER'));
    if (V.length) {
      var H = ['Date', 'Voucher Type', 'Voucher No', 'Party Name', 'Party GSTIN', 'Item Name', 'Quantity', 'Unit', 'Rate', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Round Off', 'Invoice Total', 'Ledger', 'Narration'];
      var rows = [H];
      V.forEach(function (v) {
        var date = kt(v, ['DATE', 'EFFECTIVEDATE']), vt = kt(v, ['VOUCHERTYPENAME']) || v.getAttribute('VCHTYPE') || '', no = kt(v, ['VOUCHERNUMBER', 'REFERENCE']);
        var party = kt(v, ['PARTYLEDGERNAME', 'PARTYNAME', 'BASICBUYERNAME']), gst = kt(v, ['PARTYGSTIN', 'GSTIN', 'BUYERGSTIN']), narr = kt(v, ['NARRATION']);
        var led = kids(v).filter(function (e) { return /^(ALL)?LEDGERENTRIES\.LIST$/.test(e.tagName.toUpperCase()); });
        var inv = kids(v).filter(function (e) { return /^(ALL)?INVENTORYENTRIES\.LIST$/.test(e.tagName.toUpperCase()) || e.tagName.toUpperCase() === 'INVENTORYENTRIESIN.LIST' || e.tagName.toUpperCase() === 'INVENTORYENTRIESOUT.LIST'; });
        var cg = 0, sg = 0, ig = 0, ro = 0, total = 0, other = 0, otherName = '';
        if (!party) { var pe = led.filter(function (e) { return /yes/i.test(kt(e, ['ISPARTYLEDGER'])); })[0]; if (pe) party = kt(pe, ['LEDGERNAME']); }
        led.forEach(function (e) {
          var n = kt(e, ['LEDGERNAME']), a = Math.abs(tnum(kt(e, ['AMOUNT'])));
          if (party && n === party) total += a;
          else if (/cgst|central\s*tax/i.test(n)) cg += a; else if (/sgst|utgst|state\s*tax|ut\s*tax/i.test(n)) sg += a; else if (/igst|integrated/i.test(n)) ig += a;
          else if (/round/i.test(n)) { var ra = tnum(kt(e, ['AMOUNT'])); ro += (/sales|credit/i.test(vt) ? -ra : ra); }
          else { other += a; otherName = otherName || n; }
        });
        var lines = inv.map(function (e) {
          var q = kt(e, ['BILLEDQTY', 'ACTUALQTY']); var u = (q.match(/[a-z][a-z.]*\s*$/i) || [''])[0].trim();
          var alloc = deepText(e, ['ACCOUNTINGALLOCATIONS.LIST/LEDGERNAME', 'BATCHALLOCATIONS.LIST/LEDGERNAME']);
          return { item: kt(e, ['STOCKITEMNAME']), qty: Math.abs(tnum(q)), unit: u, rate: tnum(kt(e, ['RATE'])), amt: Math.abs(tnum(kt(e, ['AMOUNT']))), ledger: alloc };
        }).filter(function (l) { return l.item; });
        var tax = cg + sg + ig;
        if (!total) total = r2((lines.length ? lines.reduce(function (s, l) { return s + l.amt; }, 0) : other) + tax + ro);
        if (lines.length) {
          var base = lines.reduce(function (s, l) { return s + l.amt; }, 0) || 1, acc = { cg: 0, sg: 0, ig: 0, ro: 0, t: 0 };
          lines.forEach(function (l, i) {
            var last = i === lines.length - 1, f = l.amt / base;
            var c1 = last ? r2(cg - acc.cg) : r2(cg * f), s1 = last ? r2(sg - acc.sg) : r2(sg * f), i1 = last ? r2(ig - acc.ig) : r2(ig * f), o1 = last ? r2(ro - acc.ro) : r2(ro * f);
            var t1 = last ? r2(total - acc.t) : r2(l.amt + c1 + s1 + i1 + o1);
            acc.cg += c1; acc.sg += s1; acc.ig += i1; acc.ro += o1; acc.t += t1;
            rows.push([date, vt, no, party, gst, l.item, l.qty || '', l.unit, l.rate || '', l.amt, c1 || '', s1 || '', i1 || '', o1 || '', t1, l.ledger || otherName, narr]);
          });
        } else rows.push([date, vt, no, party, gst, '', '', '', '', /receipt|payment|contra|journal/i.test(vt) ? '' : other, cg || '', sg || '', ig || '', ro || '', total, otherName, narr]);
      });
      sheets.push({ name: 'Vouchers (Tally XML)', rows: rows });
    }
    var LG = [].slice.call(doc.getElementsByTagName('LEDGER')).filter(function (e) { return nameOf(e); });
    if (LG.length) {
      var rowsL = [['Ledger Name', 'Under (Group)', 'Opening Balance', 'Closing Balance', 'GSTIN', 'State', 'Address', 'Pincode', 'Phone', 'Mobile', 'Email', 'Contact Person', 'Credit Period', 'Credit Limit']];
      LG.forEach(function (e) {
        var addr = deep(e, 'ADDRESS.LIST/ADDRESS').map(function (a) { return a.textContent.trim(); }).filter(Boolean).join(', ');
        var sv = function (t) { var r = AI.numDrCr(kt(e, [t])); return r ? r.signed : 0; };
        rowsL.push([nameOf(e), kt(e, ['PARENT']), fmtDrCr(sv('OPENINGBALANCE')), fmtDrCr(sv('CLOSINGBALANCE')),
          kt(e, ['PARTYGSTIN', 'GSTIN']) || deepText(e, ['LEDGSTREGDETAILS.LIST/GSTIN']), kt(e, ['LEDSTATENAME', 'STATENAME', 'PRIORSTATENAME']) || deepText(e, ['LEDMAILINGDETAILS.LIST/STATE']),
          addr || deepText(e, ['LEDMAILINGDETAILS.LIST/ADDRESS.LIST/ADDRESS']), kt(e, ['PINCODE']) || deepText(e, ['LEDMAILINGDETAILS.LIST/PINCODE']), kt(e, ['LEDGERPHONE']), kt(e, ['LEDGERMOBILE']), kt(e, ['EMAIL']), kt(e, ['LEDGERCONTACT']), kt(e, ['BILLCREDITPERIOD']), kt(e, ['CREDITLIMIT'])]);
      });
      sheets.push({ name: 'Ledgers (Tally XML)', rows: rowsL });
    }
    var SI = [].slice.call(doc.getElementsByTagName('STOCKITEM')).filter(function (e) { return nameOf(e); });
    if (SI.length) {
      var rowsS = [['Item Name', 'Under (Stock Group)', 'Category', 'Unit', 'HSN', 'GST Rate', 'Opening Qty', 'Opening Rate', 'Opening Value', 'Closing Qty', 'Closing Rate', 'Closing Value', 'Selling Price', 'Cost Price', 'Part No']];
      SI.forEach(function (e) {
        var rate = '';
        deep(e, 'GSTDETAILS.LIST/STATEWISEDETAILS.LIST/RATEDETAILS.LIST').forEach(function (r) { if (/igst|integrated/i.test(kt(r, ['GSTRATEDUTYHEAD'])) && kt(r, ['GSTRATE'])) rate = tnum(kt(r, ['GSTRATE'])); });
        if (rate === '') { var gr = deepText(e, ['GSTDETAILS.LIST/GSTRATE', 'GSTRATE']); if (gr) rate = tnum(gr); }
        rowsS.push([nameOf(e), kt(e, ['PARENT']), kt(e, ['CATEGORY']), kt(e, ['BASEUNITS']), deepText(e, ['GSTDETAILS.LIST/HSNCODE', 'HSNDETAILS.LIST/HSNCODE', 'HSNCODE']), rate,
          Math.abs(tnum(kt(e, ['OPENINGBALANCE']))) || '', Math.abs(tnum(kt(e, ['OPENINGRATE']))) || '', Math.abs(tnum(kt(e, ['OPENINGVALUE']))) || '',
          Math.abs(tnum(kt(e, ['CLOSINGBALANCE']))) || '', Math.abs(tnum(kt(e, ['CLOSINGRATE']))) || '', Math.abs(tnum(kt(e, ['CLOSINGVALUE']))) || '',
          Math.abs(tnum(deepText(e, ['STANDARDPRICELIST.LIST/RATE', 'FULLPRICELIST.LIST/PRICELEVELLIST.LIST/RATE']))) || '', Math.abs(tnum(deepText(e, ['STANDARDCOSTLIST.LIST/RATE']))) || '', kt(e, ['MAILINGNAME', 'PARTNO'])]);
      });
      sheets.push({ name: 'Stock items (Tally XML)', rows: rowsS });
    }
    if (!sheets.length) throw new Error('No vouchers, ledgers or stock items were found in this XML file.');
    return sheets;
  };

  /** Read any supported file. -> Promise<{name, kind, sheets:[{name, rows}]}> */
  AI.read = function (file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('The file could not be opened.')); };
      fr.onload = function () {
        try {
          var bytes = new Uint8Array(fr.result), name = file.name || 'file', ext = (name.match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();
          var zip = bytes[0] === 0x50 && bytes[1] === 0x4B, ole = bytes[0] === 0xD0 && bytes[1] === 0xCF;
          if (!zip && !ole) {
            var text = decodeText(bytes), head = text.slice(0, 3000).replace(/^\uFEFF/, '').trim();
            if (head[0] === '<') {
              if (/<(ENVELOPE|TALLYMESSAGE|VOUCHER|LEDGER|STOCKITEM)\b/i.test(text.slice(0, 200000))) return resolve({ name: name, kind: 'tally-xml', sheets: AI.parseTallyXML(text) });
              if (!global.XLSX) throw new Error('Spreadsheet reader not loaded.');
              var wbx = global.XLSX.read(text, { type: 'string', raw: true });
              return resolve({ name: name, kind: 'excel-xml', sheets: sheetsOf(wbx) });
            }
            if (/^(xlsx|xlsm|xls|ods)$/.test(ext) && global.XLSX) { var wb0 = global.XLSX.read(bytes, { type: 'array', raw: true }); return resolve({ name: name, kind: 'excel', sheets: sheetsOf(wb0) }); }
            return resolve({ name: name, kind: 'text', sheets: [{ name: name.replace(/\.[^.]+$/, ''), rows: AI.parseDelimited(text) }] });
          }
          if (!global.XLSX) throw new Error('Spreadsheet reader not loaded.');
          var wb = global.XLSX.read(bytes, { type: 'array', cellDates: false });
          resolve({ name: name, kind: 'excel', sheets: sheetsOf(wb) });
        } catch (e) { reject(e); }
      };
      fr.readAsArrayBuffer(file);
    });
  };
  function sheetsOf(wb) {
    return wb.SheetNames.map(function (n) {
      var ws = wb.Sheets[n]; var rows = global.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: true });
      // remember which cells are dates by number format, so a serial in a date column reads as a date
      return { name: n, rows: rows };
    }).filter(function (s) { return s.rows.some(function (r) { return r.some(function (c) { return !blank(c); }); }); });
  }

  /* ---------------------------------------------------------------- mapping */
  function synList(f) { return [f.label].concat(f.syn || []).map(norm).filter(Boolean); }
  /** Auto-map labels (array of heading strings) to schema fields. -> {field: colIndex | [colIndex...]} */
  AI.autoMap = function (labels, schema) {
    var n = labels.map(norm), used = {}, map = {};
    schema.fields.forEach(function (f) {               // pass 1: exact heading match
      var s = synList(f);
      for (var k = 0; k < s.length && map[f.key] === undefined; k++) for (var j = 0; j < n.length; j++) if (!used[j] && n[j] && n[j] === s[k]) { map[f.key] = j; used[j] = 1; break; }
    });
    schema.fields.forEach(function (f) {               // pass 1b: two or more columns of one kind (e.g. "Local Sales @18%" + "Interstate Sales @18%") are summed
      if (!f.multi || map[f.key] !== undefined) return;
      var cols = []; labels.forEach(function (l, j) { if (!used[j] && f.multi.test(String(l || '').trim())) cols.push(j); });
      if (cols.length > 1) { cols.forEach(function (j) { used[j] = 1; }); map[f.key] = cols; }
    });
    schema.fields.forEach(function (f) {               // pass 2: heading starts with / contains a synonym (as a whole word)
      if (map[f.key] !== undefined || f.exactOnly) return;
      var s = synList(f).filter(function (x) { return x.length >= 4; });
      for (var k = 0; k < s.length && map[f.key] === undefined; k++) for (var j = 0; j < n.length; j++) if (!used[j] && n[j] && n[j].indexOf(s[k]) === 0) { map[f.key] = j; used[j] = 1; break; }
      for (k = 0; k < s.length && map[f.key] === undefined; k++) for (j = 0; j < n.length; j++) if (!used[j] && n[j] && s[k].length >= 5 && n[j].indexOf(' ' + s[k]) >= 0) { map[f.key] = j; used[j] = 1; break; }
    });
    schema.fields.forEach(function (f) {               // pass 3: several columns summed (e.g. "Sales @ 18%", "Sales @ 12%")
      if (!f.multi || map[f.key] !== undefined) return;
      var cols = []; labels.forEach(function (l, j) { if (!used[j] && f.multi.test(String(l || '').trim())) cols.push(j); });
      if (cols.length) { cols.forEach(function (j) { used[j] = 1; }); map[f.key] = cols.length === 1 ? cols[0] : cols; }
    });
    return map;
  };
  function labelsAt(rows, r, two) {
    var a = rows[r] || [], width = Math.max(a.length, two ? (rows[r + 1] || []).length : 0), out = [], parent = '';
    for (var j = 0; j < width; j++) {
      var p = AI.text(a[j]);
      if (!two) { out.push(p); continue; }
      if (p) parent = p; var c = AI.text((rows[r + 1] || [])[j]);
      out.push(c ? (parent && parent !== c ? parent + ' ' + c : c) : p);
    }
    return out;
  }
  function score(labels, schema) {
    var map = AI.autoMap(labels, schema), s = 0, hits = 0;
    schema.fields.forEach(function (f) { if (map[f.key] !== undefined) { hits++; s += f.required ? 3 : 1; } });
    var nums = labels.filter(function (l) { return l && AI.numDrCr(l) !== null; }).length;
    return { map: map, score: hits >= 2 ? s - nums * 2 : 0, hits: hits };
  }
  /** Find the best sheet + heading row (single or two-row heading) for a schema. */
  AI.detect = function (book, schema, prefer) {
    var best = { score: 0, sheet: 0, row: 0, two: false, map: {} };
    book.sheets.forEach(function (sh, si) {
      if (prefer !== undefined && prefer !== si) return;
      var lim = Math.min(sh.rows.length, 60);
      for (var r = 0; r < lim; r++) {
        if (!(sh.rows[r] || []).some(function (c) { return !blank(c); })) continue;   // a blank row is never the heading row
        var one = score(labelsAt(sh.rows, r, false), schema);
        if (one.score > best.score) best = { score: one.score, sheet: si, row: r, two: false, map: one.map };
        if (r + 1 < sh.rows.length) {
          var tw = score(labelsAt(sh.rows, r, true), schema);
          if (tw.score > best.score + 1) best = { score: tw.score, sheet: si, row: r, two: true, map: tw.map };
        }
      }
    });
    return best;
  };

  var TOTAL_RX = /^(grand\s*total|total|sub[\s-]*total|net\s*total|page\s*total|closing\s*balance|opening\s*balance|carried\s*(over|forward)|brought\s*forward|c\/f|b\/f|c\/o|b\/o)\s*[:.\-]?\s*(\(.*\)|for\s.*|of\s.*|amount|value|rs\.?|\u20b9)?\s*$/i;
  function parseVal(f, raw) {
    var t = f.type || 'text';
    if (t === 'date') { var d = AI.date(raw); return { v: d, bad: !d && !blank(raw) ? 'date "' + AI.text(raw) + '" not understood' : '' }; }
    if (t === 'datetime') { var dt = AI.datetime(raw); return { v: dt, bad: !dt && !blank(raw) ? 'date "' + AI.text(raw) + '" not understood' : '' }; }
    if (t === 'drcr') { var x = AI.numDrCr(raw); return { v: x, bad: !x && !blank(raw) ? f.label + ' "' + AI.text(raw) + '" is not a number' : '' }; }
    if (t === 'number' || t === 'money' || t === 'qty' || t === 'percent') {
      if (f.crore && typeof raw === 'string' && /^\s*(?:rs\.?|inr|\u20b9)?\s*[\d,.]+\s*(cr|crores?)\.?\s*$/i.test(raw)) { var cn = parseFloat(raw.replace(/[^\d.]/g, '')); if (isFinite(cn)) return { v: Math.round(cn * 1e7), bad: '' }; }   // real estate: "1.1 Cr" = crore, not Credit
      var r = AI.numDrCr(raw); if (!r) return { v: null, bad: !blank(raw) ? f.label + ' "' + AI.text(raw) + '" is not a number' : '' };
      var n = r.n; if (t === 'percent' && n > 0 && n < 1 && !/%/.test(String(raw))) n = Math.round(n * 10000) / 100;
      return { v: n, bad: '' };
    }
    if (t === 'gstin') return { v: AI.text(raw).toUpperCase().replace(/\s+/g, ''), bad: '' };
    if (t === 'phone') { var p = AI.text(raw); if (typeof raw === 'number') p = String(Math.round(raw)); return { v: p, bad: '' }; }
    if (t === 'email') return { v: AI.text(raw).toLowerCase(), bad: '' };
    return { v: AI.text(raw), bad: '' };
  }
  function cellOf(row, idx, f) {
    if (Array.isArray(idx)) { var s = 0, any = false; idx.forEach(function (j) { var r = AI.numDrCr(row[j]); if (r) { s += r.n; any = true; } }); return any ? Math.round(s * 100) / 100 : ''; }
    return row[idx];
  }
  /**
   * Turn a sheet into records with the given heading row + mapping. -> {records, skipped:[{row, reason}], labels}
   * GSTIN fields: a GSTIN that fails the format / state code / check digit rejects the row (rec._gstinBad = {key, label, written, original, reason, fixKey}).
   * fix = {'<field>|<GSTIN as in the file>': 'corrected GSTIN' or '' (= unregistered)} applies the user's inline corrections (rec._gstinFixed).
   */
  AI.extract = function (sheet, det, schema, map, fix) {
    fix = fix || {};
    var rows = sheet.rows, start = det.row + (det.two ? 2 : 1), labels = labelsAt(rows, det.row, det.two);
    var hdrNorm = labels.map(norm).join('|'), records = [], skipped = [], keyF = schema.key;
    var keyIdx = map[keyF], indent = function (r) { var v = r[keyIdx]; return typeof v === 'string' ? (v.match(/^[\s\u00a0]*/)[0].length) : 0; };
    for (var i = start; i < rows.length; i++) {
      var row = rows[i] || [];
      if (!row.some(function (c) { return !blank(c); })) continue;
      if (row.map(norm).join('|') === hdrNorm) { skipped.push({ row: i + 1, reason: 'Heading row repeated' }); continue; }
      var firstTexts = row.filter(function (c) { return typeof c === 'string' && c.trim(); }).slice(0, 3);
      if (firstTexts.some(function (c) { return TOTAL_RX.test(c.trim()); }) && (keyIdx === undefined || blank(row[keyIdx]) || TOTAL_RX.test(String(row[keyIdx]).trim()))) { skipped.push({ row: i + 1, reason: 'Total row' }); continue; }
      var rec = { _row: i + 1, _errors: [], _warnings: [], _info: [] }, anyMapped = false;
      schema.fields.forEach(function (f) {
        if (map[f.key] === undefined || map[f.key] === null || map[f.key] === '') { rec[f.key] = f.type === 'drcr' || /number|money|qty|percent/.test(f.type || '') ? null : ''; return; }
        var raw = cellOf(row, map[f.key], f); if (!blank(raw)) anyMapped = true;
        var p = parseVal(f, raw); rec[f.key] = p.v; if (p.bad) rec._errors.push(p.bad);
      });
      if (!anyMapped) continue;
      if (keyF && keyIdx !== undefined && blank(rec[keyF])) { skipped.push({ row: i + 1, reason: 'No ' + fieldLabel(schema, keyF) + ' (sub-heading, note or total row)' }); continue; }
      if (keyF && keyIdx !== undefined && TOTAL_RX.test(String(rec[keyF]))) { skipped.push({ row: i + 1, reason: 'Total row' }); continue; }
      if (keyF && keyIdx !== undefined && /^(grand\s*|sub[\s-]*|page\s*)?totals?\b[^a-z]*([a-z]+\s*)?[:\-]?\s*[\d,.\s]*$/i.test(String(rec[keyF]).trim()) && row.filter(function (c) { return !blank(c); }).length <= 2) { skipped.push({ row: i + 1, reason: 'Total / count row' }); continue; }   // "Total leads: 18" under a list
      // group heading in an indented Tally report: the next row is indented deeper
      if (schema.groupIndent && keyIdx !== undefined) {
        var nx = null; for (var k = i + 1; k < rows.length; k++) if ((rows[k] || []).some(function (c) { return !blank(c); })) { nx = rows[k]; break; }
        if (nx && !blank(nx[keyIdx]) && indent(nx) > indent(row)) { skipped.push({ row: i + 1, reason: 'Group heading (its items are listed below it)' }); continue; }
      }
      // group heading in a Tally report saved to Excel (indentation lost): a name, but none of the other required values
      if (schema.groupIndent && keyIdx !== undefined) {
        var req = schema.fields.filter(function (f) { return f.required && f.key !== keyF; });
        if (req.length && req.every(function (f) { return rec[f.key] === '' || rec[f.key] === null || rec[f.key] === undefined; })) { skipped.push({ row: i + 1, reason: 'Group heading (no ' + req.map(function (f) { return f.label.toLowerCase(); }).join(', ') + ' on this row)' }); continue; }
      }
      schema.fields.forEach(function (f) {
        if (f.type !== 'gstin' || map[f.key] === undefined || map[f.key] === null || map[f.key] === '') return;
        var orig = rec[f.key] || '', fk = f.key + '|' + orig;
        if (!orig) return;                                             // blank GSTIN = unregistered party (B2C), not an error
        if (Object.prototype.hasOwnProperty.call(fix, fk)) { rec[f.key] = String(fix[fk] || '').toUpperCase().replace(/\s+/g, ''); }
        var reason = rec[f.key] ? AI.gstinCheck(rec[f.key]) : '';
        if (reason) { if (!rec._gstinBad) rec._gstinBad = { key: f.key, label: f.label, written: rec[f.key], original: orig, reason: reason, fixKey: fk }; rec._errors.push('Invalid GSTIN ' + rec[f.key] + ': ' + reason); }
        else if (rec[f.key] !== orig || Object.prototype.hasOwnProperty.call(fix, fk)) { if (!rec._gstinFixed) rec._gstinFixed = { key: f.key, label: f.label, original: orig, value: rec[f.key], fixKey: fk, reason: AI.gstinCheck(orig) }; }
      });
      schema.fields.forEach(function (f) { if (f.required && (rec[f.key] === '' || rec[f.key] === null || rec[f.key] === undefined)) rec._errors.push(f.label + ' is empty'); });
      if (schema.validate) (schema.validate(rec) || []).forEach(function (w) { if (!w) return; if (w.charAt(0) === '!') rec._errors.push(w.slice(1)); else if (w.charAt(0) === '~') rec._info.push(w.slice(1)); else rec._warnings.push(w); });
      records.push(rec);
    }
    return { records: records, skipped: skipped, labels: labels };
  };
  function fieldLabel(schema, k) { var f = schema.fields.filter(function (x) { return x.key === k; })[0]; return f ? f.label.toLowerCase() : k; }
  function colName(j) { var s = ''; j++; while (j > 0) { var m = (j - 1) % 26; s = String.fromCharCode(65 + m) + s; j = Math.floor((j - 1) / 26); } return s; }

  /* ---------------------------------------------------------------- review panel */
  var CSS = '.anvi-ov{position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:2147482000;display:flex;align-items:flex-start;justify-content:center;padding:16px 8px;overflow:auto;font:14px/1.45 Inter,"Segoe UI",system-ui,Arial,sans-serif;color:#1b2430}' +
    '.anvi-m{background:#fff;border-radius:12px;width:min(1120px,100%);box-shadow:0 20px 60px rgba(0,0,0,.25);display:flex;flex-direction:column;max-width:100%;min-width:0}' +
    '.anvi-h{display:flex;gap:10px;align-items:flex-start;padding:14px 16px;border-bottom:1px solid #e3e7ee}.anvi-h h3{margin:0;font-size:16px;flex:1;min-width:0;overflow-wrap:anywhere}.anvi-h p{margin:2px 0 0;color:#5d6878;font-size:12.5px}' +
    '.anvi-x{border:0;background:#f1f3f7;border-radius:8px;width:32px;height:32px;font-size:18px;cursor:pointer;flex:none}' +
    '.anvi-b{padding:12px 16px;min-width:0}.anvi-b h4{margin:14px 0 6px;font-size:13.5px}' +
    '.anvi-bar{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;background:#f6f8fb;border:1px solid #e3e7ee;border-radius:9px;padding:8px 10px}' +
    '.anvi-bar label{font-size:12px;color:#5d6878;display:flex;gap:6px;align-items:center;flex-wrap:wrap;min-width:0}.anvi-bar select{max-width:100%}' +
    '.anvi-sum{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.anvi-chip{border-radius:20px;padding:3px 10px;font-size:12.5px;font-weight:600;background:#eef2f8;color:#1b2430}' +
    '.anvi-chip.ok{background:#e5f4ec;color:#1d6b43}.anvi-chip.warn{background:#fdeee4;color:#9a3f10}.anvi-chip.bad{background:#fbe9e9;color:#a12a2a}' +
    '.anvi-wrap{overflow:auto;max-width:100%;border:1px solid #e3e7ee;border-radius:8px}.anvi-wrap.tall{max-height:340px}' +
    '.anvi-t{border-collapse:collapse;width:100%;font-size:12.5px}.anvi-t th,.anvi-t td{padding:5px 8px;border-bottom:1px solid #eef0f4;text-align:left;vertical-align:top;white-space:nowrap}' +
    '.anvi-t th{background:#f6f8fb;font-weight:600;position:sticky;top:0}.anvi-t td.n{text-align:right;font-variant-numeric:tabular-nums}.anvi-t tr.bad td{background:#fff5f5}.anvi-t tr.warn td{background:#fffaf2}' +
    '.anvi-t select{max-width:240px;font:inherit;padding:3px 5px;border:1px solid #cdd4de;border-radius:6px}.anvi-req{color:#a12a2a}.anvi-mut{color:#5d6878}.anvi-st{white-space:normal!important;min-width:180px}' +
    '.anvi-opt{display:flex;gap:8px;align-items:flex-start;margin:6px 0;font-size:13px}.anvi-opt input{margin-top:3px}' +
    '.anvi-f{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding:12px 16px;border-top:1px solid #e3e7ee}' +
    '.anvi-btn{font:inherit;font-weight:600;border-radius:8px;padding:8px 14px;cursor:pointer;border:1px solid #cdd4de;background:#fff;color:#1b2430}.anvi-btn.pri{background:#1f5fa8;border-color:#1f5fa8;color:#fff}.anvi-btn:disabled{opacity:.5;cursor:not-allowed}' +
    '.anvi-note{font-size:12.5px;color:#5d6878;margin:6px 0}.anvi-err{background:#fbe9e9;color:#a12a2a;border-radius:8px;padding:10px 12px;margin:8px 0}' +
    'details.anvi-d summary{cursor:pointer;font-size:12.5px;color:#1f5fa8;margin:6px 0}' +
    '.anvi-res{background:#e5f4ec;color:#1d6b43;border-radius:8px;padding:8px 12px;margin:6px 0;font-weight:600;font-size:13px}' +
    '.anvi-rej{border:1px solid #f1c4c4;background:#fffafa;border-radius:9px;padding:8px 10px;margin:8px 0;min-width:0}.anvi-rej h4{margin:2px 0 4px;color:#a12a2a}.anvi-rej code{font:12px/1.4 Consolas,monospace}' +
    '.anvi-fix{display:flex;gap:6px;align-items:center}.anvi-fix input{font:12.5px Consolas,monospace;width:17ch;padding:4px 6px;border:1px solid #cdd4de;border-radius:6px;text-transform:uppercase}.anvi-btn.sm{padding:4px 10px;font-size:12.5px;white-space:nowrap}' +
    '@media (max-width:600px){.anvi-ov{padding:0}.anvi-m{border-radius:0;min-height:100%}.anvi-b{padding:10px}.anvi-t select{max-width:170px}.anvi-f .anvi-btn{flex:1}}';
  function injectCss() { if (document.getElementById('anvi-css')) return; var s = document.createElement('style'); s.id = 'anvi-css'; s.textContent = CSS; document.head.appendChild(s); }
  function fmtCell(f, v) {
    if (v === null || v === undefined || v === '') return '';
    if (f.type === 'drcr') return (v.n < 0 ? '-' : '') + Math.abs(v.n).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + (v.side ? ' ' + v.side : '');
    if (/money|number|qty|percent/.test(f.type || '')) return Number(v).toLocaleString('en-IN', { maximumFractionDigits: 4 });
    if (f.type === 'datetime') { var q = String(v).split('T'), pp = q[0].split('-'); return pp[2] + '-' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+pp[1] - 1] + '-' + pp[0] + (q[1] ? ' ' + q[1] : ''); }
    if (f.type === 'date') { var p = v.split('-'); return p[2] + '-' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+p[1] - 1] + '-' + p[0]; }
    return String(v);
  }

  /**
   * Open the "What we read" review. o = {file | book, schema, title, intro, options:[{key, label, checked, help}],
   *   onImport(records, ctx) -> string | Promise<string> (message shown as the result), importLabel}
   */
  AI.review = function (o) {
    injectCss();
    var ov = document.createElement('div'); ov.className = 'anvi-ov'; ov.setAttribute('data-anvi', 'overlay');
    ov.innerHTML = '<div class="anvi-m" role="dialog" aria-modal="true" aria-label="What we read"><div class="anvi-h"><div style="flex:1;min-width:0"><h3>' + esc(o.title || 'Import') + '</h3><p data-anvi="file"></p></div><button class="anvi-x" type="button" aria-label="Close" data-anvi="close">&times;</button></div>' +
      '<div class="anvi-b" data-anvi="body"><p class="anvi-note">Reading the file&hellip;</p></div><div class="anvi-f"><button class="anvi-btn" type="button" data-anvi="cancel">Cancel</button><button class="anvi-btn pri" type="button" data-anvi="import" disabled>Import</button></div></div>';
    document.body.appendChild(ov);
    var body = ov.querySelector('[data-anvi=body]'), btn = ov.querySelector('[data-anvi=import]');
    function close() { ov.remove(); document.removeEventListener('keydown', onKey); if (o.onClose) o.onClose(); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    ov.querySelector('[data-anvi=close]').onclick = close; ov.querySelector('[data-anvi=cancel]').onclick = close;
    var st = { book: null, sheet: 0, det: null, map: {}, res: null, fix: {}, done: false, rowDone: {}, opts: null };
    var schema = o.schema;
    var p = o.book ? Promise.resolve(o.book) : AI.read(o.file);
    p.then(function (book) {
      st.book = book;
      ov.querySelector('[data-anvi=file]').textContent = book.name + ' \u00b7 ' + ({ 'tally-xml': 'Tally XML export', excel: 'Excel workbook', 'excel-xml': 'Excel XML', text: 'Text / CSV file' }[book.kind] || '') + ' \u00b7 ' + book.sheets.length + ' sheet' + (book.sheets.length === 1 ? '' : 's');
      if (!book.sheets.length) throw new Error('The file has no data.');
      var d = o.det ? { row: o.det.row, two: !!o.det.two, sheet: o.sheet || 0, map: JSON.parse(JSON.stringify(o.det.map || {})) } : AI.detect(book, schema);
      if (!(d.sheet < book.sheets.length)) d.sheet = 0;
      st.sheet = d.sheet; st.det = d; st.map = d.map;
      drawAll();
    }).catch(function (e) {
      body.innerHTML = '<div class="anvi-err" data-anvi="error"><b>We could not read this file.</b> ' + esc(e.message || e) + '</div><p class="anvi-note">Supported: Excel (.xlsx, .xls), CSV or text (comma, semicolon, tab or pipe separated) and Tally XML exports.</p>';
    });
    function headerOptions() {
      var rows = st.book.sheets[st.sheet].rows, out = [];
      for (var r = 0; r < Math.min(rows.length, 60); r++) {
        var t = (rows[r] || []).map(AI.text).filter(Boolean).slice(0, 5).join(' | '); if (!t) continue;
        out.push('<option value="' + r + '"' + (r === st.det.row ? ' selected' : '') + '>Row ' + (r + 1) + ': ' + esc(t.slice(0, 70)) + '</option>');
      }
      return out.join('');
    }
    function drawAll() {
      var sh = st.book.sheets[st.sheet], labels = labelsAt(sh.rows, st.det.row, st.det.two);
      var opts = '<option value="">(not in my file)</option>' + labels.map(function (l, j) { return l ? '<option value="' + j + '">' + colName(j) + ': ' + esc(l.slice(0, 50)) + '</option>' : ''; }).join('');
      body.innerHTML = (o.intro ? '<p class="anvi-note">' + o.intro + '</p>' : '') + (o.extraHtml || '') +
        '<div class="anvi-bar">' + (st.book.sheets.length > 1 ? '<label>Sheet <select data-anvi="sheet">' + st.book.sheets.map(function (s, i) { return '<option value="' + i + '"' + (i === st.sheet ? ' selected' : '') + '>' + esc(s.name) + ' (' + s.rows.length + ' rows)</option>'; }).join('') + '</select></label>' : '<span class="anvi-mut" style="font-size:12px">Sheet: <b>' + esc(sh.name) + '</b></span>') +
        '<label>Headings are in <select data-anvi="header-row">' + headerOptions() + '</select></label>' +
        '<label><input type="checkbox" data-anvi="two-row"' + (st.det.two ? ' checked' : '') + '> two-row headings</label></div>' +
        '<div class="anvi-sum" data-anvi="summary"></div><div data-anvi="result"></div><div data-anvi="rejected"></div>' +
        '<h4>Which column is which <span class="anvi-mut" style="font-weight:400">(matched by your headings; change any that are wrong)</span></h4>' +
        '<div class="anvi-wrap"><table class="anvi-t" data-anvi="mapping"><thead><tr><th>We need</th><th>Your column</th><th>First value read</th></tr></thead><tbody>' +
        schema.fields.map(function (f) {
          var m = st.map[f.key], multi = Array.isArray(m);
          return '<tr><td>' + esc(f.label) + (f.required ? ' <span class="anvi-req">*</span>' : '') + (f.help ? '<div class="anvi-mut" style="font-size:11.5px;white-space:normal;max-width:260px">' + esc(f.help) + '</div>' : '') + '</td><td><select data-map="' + f.key + '" aria-label="Column for ' + esc(f.label) + '">' +
            (multi ? '<option value="' + m.join(',') + '" selected>' + m.map(function (j) { return colName(j) + ': ' + esc(labels[j]); }).join(' + ') + ' (added)</option>' : '') +
            opts.replace('value="' + m + '"', 'value="' + m + '" selected') + '</select></td><td class="anvi-mut" data-first="' + f.key + '"></td></tr>';
        }).join('') + '</tbody></table></div><p class="anvi-note" data-anvi="unused"></p>' +
        '<h4>Rows read</h4><div class="anvi-wrap tall" data-anvi="rows"></div><div data-anvi="skipped"></div>' +
        (o.options && o.options.length ? '<h4>Import options</h4>' + o.options.map(function (op) { return '<label class="anvi-opt"><input type="checkbox" data-opt="' + op.key + '"' + (op.checked ? ' checked' : '') + '><span>' + esc(op.label) + (op.help ? '<br><span class="anvi-mut" style="font-size:12px">' + esc(op.help) + '</span>' : '') + '</span></label>'; }).join('') : '');
      var shSel = body.querySelector('[data-anvi=sheet]');
      if (shSel) shSel.onchange = function () { st.sheet = +this.value; var d = AI.detect(st.book, schema, st.sheet); if (!d.score) d = { row: 0, two: false, map: AI.autoMap(labelsAt(st.book.sheets[st.sheet].rows, 0, false), schema) }; st.det = d; st.map = d.map; drawAll(); };
      body.querySelector('[data-anvi=header-row]').onchange = function () { st.det = { row: +this.value, two: st.det.two }; st.map = AI.autoMap(labelsAt(st.book.sheets[st.sheet].rows, st.det.row, st.det.two), schema); drawAll(); };
      body.querySelector('[data-anvi=two-row]').onchange = function () { st.det = { row: st.det.row, two: this.checked }; st.map = AI.autoMap(labelsAt(st.book.sheets[st.sheet].rows, st.det.row, st.det.two), schema); drawAll(); };
      [].forEach.call(body.querySelectorAll('[data-map]'), function (s) {
        s.onchange = function () {
          var k = this.getAttribute('data-map'), v = this.value;
          if (v === '') delete st.map[k]; else { var nv = v.indexOf(',') >= 0 ? v.split(',').map(Number) : +v;
            Object.keys(st.map).forEach(function (x) { if (x !== k && String(st.map[x]) === String(nv)) { delete st.map[x]; var o2 = body.querySelector('[data-map="' + x + '"]'); if (o2) o2.value = ''; } });
            st.map[k] = nv; }
          refresh();
        };
      });
      refresh();
      if (o.onDraw) o.onDraw(body, st);
    }
    function rejectedRows() { return st.res.records.filter(function (r) { return r._gstinBad; }); }
    function refresh() {
      var sh = st.book.sheets[st.sheet];
      var res = st.res = AI.extract(sh, st.det, schema, st.map, st.fix);
      var ok = res.records.filter(function (r) { return !r._errors.length; }), rej = rejectedRows();
      var bad = res.records.filter(function (r) { return r._errors.length && !r._gstinBad; }).length, warn = ok.filter(function (r) { return r._warnings.length; }).length;
      var missing = schema.fields.filter(function (f) { return f.required && st.map[f.key] === undefined; });
      (schema.need || []).forEach(function (g) { if (!g.some(function (k) { return st.map[k] !== undefined; })) missing.push({ label: g.map(function (k) { return schema.fields.filter(function (f) { return f.key === k; })[0].label; }).join(' or ') }); });
      body.querySelector('[data-anvi=summary]').innerHTML = (st.done ? '<span class="anvi-chip ok" data-anvi="rows-imported">' + st.imported + ' row' + (st.imported === 1 ? '' : 's') + ' imported</span>' : '<span class="anvi-chip ok" data-anvi="rows-ok">' + ok.length + ' row' + (ok.length === 1 ? '' : 's') + ' ready to import</span>') +
        (rej.length ? '<span class="anvi-chip bad" data-anvi="rows-rejected">' + rej.length + ' not imported - invalid GSTIN</span>' : '') +
        (bad ? '<span class="anvi-chip bad" data-anvi="rows-bad">' + bad + ' need attention</span>' : '') + (warn ? '<span class="anvi-chip warn">' + warn + ' with warnings</span>' : '') +
        (res.skipped.length ? '<span class="anvi-chip" data-anvi="rows-skipped">' + res.skipped.length + ' skipped (totals, headings, notes)</span>' : '') +
        '<span class="anvi-chip">' + Object.keys(st.map).length + ' of ' + schema.fields.length + ' columns matched</span>' +
        (missing.length ? '<span class="anvi-chip bad" data-anvi="missing">Choose a column for: ' + esc(missing.map(function (f) { return f.label; }).join(', ')) + '</span>' : '');
      drawRejected();
      var first = res.records[0] || {};
      schema.fields.forEach(function (f) { var el = body.querySelector('[data-first="' + f.key + '"]'); if (el) el.textContent = fmtCell(f, first[f.key]); });
      var usedCols = {}; Object.keys(st.map).forEach(function (k) { [].concat(st.map[k]).forEach(function (j) { usedCols[j] = 1; }); });
      var unused = res.labels.map(function (l, j) { return l && !usedCols[j] ? colName(j) + ': ' + l : null; }).filter(Boolean);
      body.querySelector('[data-anvi=unused]').textContent = unused.length ? 'Columns in your file not used: ' + unused.join(', ') : 'Every column in your file is used.';
      var fs = schema.fields.filter(function (f) { return st.map[f.key] !== undefined; });
      body.querySelector('[data-anvi=rows]').innerHTML = res.records.length ? '<table class="anvi-t"><thead><tr><th>Row</th>' + fs.map(function (f) { return '<th>' + esc(f.label) + '</th>'; }).join('') + '<th>Check</th></tr></thead><tbody>' +
        res.records.slice(0, 300).map(function (r) {
          return '<tr class="' + (r._errors.length ? 'bad' : r._warnings.length ? 'warn' : '') + '" data-row="' + r._row + '"><td class="anvi-mut">' + r._row + '</td>' + fs.map(function (f) { return '<td' + (/money|number|qty|percent|drcr/.test(f.type || '') ? ' class="n"' : '') + ' data-f="' + f.key + '">' + esc(fmtCell(f, r[f.key])) + '</td>'; }).join('') +
            '<td class="anvi-st">' + (r._errors.length ? '<b style="color:#a12a2a">' + esc((r._gstinBad ? 'Not imported - ' : '') + r._errors.join('; ')) + '</b>' : r._warnings.length ? '<span style="color:#9a3f10">' + esc(r._warnings.join('; ')) + '</span>' : '<span style="color:#1d6b43">OK' + (r._info.length ? ' \u00b7 ' + esc(r._info.join('; ')) : '') + '</span>') + '</td></tr>';
        }).join('') + '</tbody></table>' + (res.records.length > 300 ? '<p class="anvi-note">Showing the first 300 of ' + res.records.length + ' rows; all of them are imported.</p>' : '') : '<p class="anvi-note" style="padding:8px">No data rows were found under the heading row. Check the sheet and heading row above.</p>';
      body.querySelector('[data-anvi=skipped]').innerHTML = res.skipped.length ? '<details class="anvi-d"><summary>Rows we skipped (' + res.skipped.length + ')</summary><ul class="anvi-note">' + res.skipped.slice(0, 200).map(function (s) { return '<li>Row ' + s.row + ': ' + esc(s.reason) + '</li>'; }).join('') + '</ul></details>' : '';
      if (st.done) { btn.disabled = false; btn.textContent = 'Done'; return; }
      btn.disabled = !ok.length || missing.length > 0;
      btn.textContent = (o.importLabel || 'Import') + ' ' + ok.length + ' row' + (ok.length === 1 ? '' : 's') + (bad + rej.length ? ' (skip ' + (bad + rej.length) + ')' : '');
    }
    /** "Not imported - invalid GSTIN": row, party, GSTIN as written, reason; correct it inline (or clear it = unregistered / B2C) and import the row. */
    function drawRejected() {
      var box = body.querySelector('[data-anvi=rejected]'); if (!box) return;
      var list = st.res.records.filter(function (r) { return r._gstinBad || r._gstinFixed; });
      if (!list.length) { box.innerHTML = ''; return; }
      var rej = rejectedRows(), keyLabel = schema.key ? (schema.fields.filter(function (f) { return f.key === schema.key; })[0] || { label: 'Name' }).label : 'Name';
      var bl = st.done ? 'Import this row' : 'Use this GSTIN';
      box.innerHTML = '<div class="anvi-rej"><h4 data-anvi="rejected-title">Not imported - invalid GSTIN (' + rej.length + ' row' + (rej.length === 1 ? '' : 's') + ')</h4>' +
        '<p class="anvi-note">These rows are not imported: the GSTIN fails the format, state-code or check-digit test. Type the correct GSTIN and press <b>' + bl + '</b>, or clear the box to import the party as unregistered (B2C, no GSTIN). A correction applies to every row with the same GSTIN.' + (st.done ? '' : ' Corrected rows are imported with the rest of the file.') + '</p>' +
        '<div class="anvi-wrap"><table class="anvi-t"><thead><tr><th>Row</th><th>' + esc(keyLabel) + '</th><th>GSTIN as written</th><th>Reason</th><th>Correct GSTIN</th></tr></thead><tbody>' +
        list.map(function (r) {
          var b = r._gstinBad, fx = r._gstinFixed, orig = b ? b.original : fx.original, fk = b ? b.fixKey : fx.fixKey;
          var reason = b ? (b.written !== b.original ? 'You entered ' + b.written + ': ' + b.reason : b.reason) : fx.reason;
          var cell;
          if (b) cell = '<span class="anvi-fix"><input type="text" maxlength="20" spellcheck="false" autocomplete="off" aria-label="Correct GSTIN for row ' + r._row + '" data-gst-in="' + esc(fk) + '" data-gst-row="' + r._row + '" value="' + esc(b.written) + '">' +
            '<button class="anvi-btn sm" type="button" data-gst-go="' + esc(fk) + '" data-gst-row="' + r._row + '">' + bl + '</button></span>';
          else {
            var what = fx.value ? 'with GSTIN ' + fx.value : 'as unregistered (B2C, no GSTIN)';
            cell = r._errors.length ? '<b style="color:#a12a2a">GSTIN ' + (fx.value ? 'corrected' : 'cleared') + ', but: ' + esc(r._errors.join('; ')) + '</b>'
              : '<span style="color:#1d6b43;font-weight:600" data-gst-ok="' + r._row + '">' + (st.rowDone[fk] !== undefined || (st.done && st.mainFixed[fk]) ? 'Imported ' : (st.done ? 'Ready: ' : 'Will be imported ')) + esc(what) + '</span>';
          }
          return '<tr class="' + (b ? 'bad' : '') + '" data-rej-row="' + r._row + '"><td class="anvi-mut">' + r._row + '</td><td>' + esc(r[schema.key] || '') + '</td><td><code>' + esc(orig) + '</code></td><td class="anvi-st">' + esc(reason) + '</td><td>' + cell + '</td></tr>';
        }).join('') + '</tbody></table></div></div>';
      [].forEach.call(box.querySelectorAll('[data-gst-go]'), function (b) {
        b.onclick = function () { var inp = box.querySelector('[data-gst-in][data-gst-row="' + b.getAttribute('data-gst-row') + '"]'); applyFix(b.getAttribute('data-gst-go'), inp ? inp.value : ''); };
      });
      [].forEach.call(box.querySelectorAll('[data-gst-in]'), function (inp) {
        inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); applyFix(inp.getAttribute('data-gst-in'), inp.value); } };
      });
    }
    function ctxFor(extra) { return Object.assign({ options: st.opts, fileName: st.book.name, sheet: st.book.sheets[st.sheet].name, map: st.map, book: st.book, skipped: st.res.skipped, gstinRejected: rejectedRows().length }, extra || {}); }
    function showResult(msg, cls) { var el = body.querySelector('[data-anvi=result]'); el.insertAdjacentHTML('beforeend', '<div class="' + (cls || 'anvi-res') + '" data-anvi="' + (cls ? 'error' : 'done') + '">' + esc(msg) + '</div>'); }
    function applyFix(fk, val) {
      val = String(val || '').toUpperCase().replace(/\s+/g, '');
      st.fix[fk] = val; refresh();
      if (!st.done) return;
      var recs = st.res.records.filter(function (r) { return r._gstinFixed && r._gstinFixed.fixKey === fk && !r._errors.length; });
      if (!recs.length || st.rowDone[fk] !== undefined) return;
      [].forEach.call(body.querySelectorAll('[data-gst-go="' + fk.replace(/"/g, '\\"') + '"]'), function (b) { b.disabled = true; });
      Promise.resolve().then(function () { return o.onImport(recs, ctxFor({ again: true })); })
        .then(function (msg) { st.rowDone[fk] = val; st.imported += recs.length; refresh(); showResult(msg || (recs.length + ' row imported')); })
        .catch(function (e) { console.warn(e); delete st.fix[fk]; refresh(); showResult(e.message || String(e), 'anvi-err'); });
    }
    btn.onclick = function () {
      if (st.done) { close(); return; }
      if (btn.disabled) return;
      var recs = st.res.records.filter(function (r) { return !r._errors.length; });
      var opts = {}; [].forEach.call(body.querySelectorAll('[data-opt]'), function (c) { opts[c.getAttribute('data-opt')] = c.checked; }); st.opts = opts;
      st.mainFixed = {}; recs.forEach(function (r) { if (r._gstinFixed) st.mainFixed[r._gstinFixed.fixKey] = true; });
      btn.disabled = true; btn.textContent = 'Importing\u2026';
      Promise.resolve().then(function () { return o.onImport(recs, ctxFor()); })
        .then(function (msg) {
          if (!o.keepOpen && !rejectedRows().length) { close(); return; }
          st.done = true; st.imported = recs.length;
          [].forEach.call(body.querySelectorAll('.anvi-bar select, .anvi-bar input, [data-map], [data-opt]'), function (c) { c.disabled = true; });
          ov.querySelector('[data-anvi=cancel]').textContent = 'Close';
          refresh(); showResult(msg || 'Imported'); ov.scrollTop = 0;
        })
        .catch(function (e) { console.warn(e); showResult(e.message || String(e), 'anvi-err'); btn.disabled = false; btn.textContent = 'Try again'; });
    };
    return { close: close, el: ov, state: st };
  };

  /** Blank template: one sheet, the schema's template headings in row 1. */
  AI.template = function (schema, fileName, rows) {
    if (!global.XLSX) throw new Error('Spreadsheet writer not loaded.');
    var head = schema.fields.filter(function (f) { return !f.noTemplate; }).map(function (f) { return f.label; });
    var ws = global.XLSX.utils.aoa_to_sheet([head].concat(rows || []));
    ws['!cols'] = head.map(function (h) { return { wch: Math.max(12, Math.min(40, h.length + 4)) }; });
    var wb = global.XLSX.utils.book_new(); global.XLSX.utils.book_append_sheet(wb, ws, (schema.label || 'Template').slice(0, 31));
    global.XLSX.writeFile(wb, fileName);
  };

  /* ---------------------------------------------------------------- images */
  /** Resize an image File to a JPEG/PNG data URL (max side px). -> Promise<dataUrl> */
  AI.imageToDataUrl = function (file, max) {
    max = max || 640;
    return new Promise(function (resolve, reject) {
      var fr = new FileReader(); fr.onerror = function () { reject(new Error('Could not read ' + file.name)); };
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, k = Math.min(1, max / Math.max(w, h || 1));
          var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL(/png$/i.test(file.type) ? 'image/png' : 'image/jpeg', 0.82));
        };
        img.onerror = function () { reject(new Error(file.name + ' is not an image the browser can open')); };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  };
  /** Match an image file name to one of the items: by code/SKU first, then name. items: [{id, code, name}] -> id | null */
  AI.matchImage = function (fileName, items) {
    var base = String(fileName).replace(/\.[a-z0-9]+$/i, ''), b = norm(base), b2 = norm(base.replace(/[\s_-]*(\(\d+\)|\d{1,2}|front|back|side|main|img|image|photo|pic)$/i, ''));
    var hit = null;
    [b, b2].some(function (k) { if (!k) return false; hit = items.filter(function (it) { return it.code && norm(it.code) === k; })[0] || items.filter(function (it) { return it.name && norm(it.name) === k; })[0]; return !!hit; });
    if (!hit) hit = items.filter(function (it) { var c = norm(it.code); return c && c.length >= 4 && b.indexOf(c) >= 0; })[0] || null;
    return hit ? hit.id : null;
  };

  global.AnvImport = AI;
})(window);
