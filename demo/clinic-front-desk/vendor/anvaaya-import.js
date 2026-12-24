/* Anvaaya demo file reader (23-Dec-2026). Reads a user's OWN file in the browser; nothing is uploaded anywhere.
   Excel (.xlsx/.xlsm/.xls/.ods) and CSV/TSV (any delimiter, UTF-8 with or without BOM, UTF-16, Windows-1252) via vendor/xlsx.full.min.js,
   text PDFs via vendor/pdf.min.js (lines rebuilt from the text positions; scanned PDFs are reported, not guessed),
   plain text, WhatsApp chat exports and "Label: value" e-mail / lead texts.
   Columns are matched by their own headings (any order, common synonyms); the header row may be below title rows;
   blank rows and total rows are skipped. Same file in every demo that uses it. */
(function () {
  'use strict';
  const A = {};
  const here = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : ''; } catch (e) { return ''; } })();
  A.vendor = 'vendor/';

  /* ---------- lazy script loading ---------- */
  const loaded = {};
  function loadScript(p) {
    if (loaded[p]) return loaded[p];
    loaded[p] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = p; s.onload = res; s.onerror = () => { delete loaded[p]; rej(new Error('Could not load ' + p)); }; document.head.appendChild(s); });
    return loaded[p];
  }
  A.needXLSX = () => window.XLSX ? Promise.resolve() : loadScript(A.vendor + 'xlsx.full.min.js');
  A.needPDF = async () => {
    if (!window.pdfjsWorker) await loadScript(A.vendor + 'pdf.worker.min.js');   // in-page worker: works on http(s) and on a double-clicked file
    if (!window.pdfjsLib) await loadScript(A.vendor + 'pdf.min.js');
    try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = A.vendor + 'pdf.worker.min.js'; } catch (e) {}
  };

  /* ---------- text helpers ---------- */
  A.norm = s => String(s == null ? '' : s).toLowerCase().replace(/[\u00a0\u202f]/g, ' ').replace(/&/g, ' and ').replace(/[_./\\#:()\[\]{}'"`*?|,+-]+/g, ' ').replace(/\s+/g, ' ').trim();
  A.clean = v => v == null ? '' : String(v).replace(/[\u00a0\u202f]/g, ' ').replace(/[\u200e\u200f\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  A.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function decodeBytes(buf) {
    const b = new Uint8Array(buf);
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
    if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
    let s;
    try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { s = new TextDecoder('windows-1252').decode(b); }
    return s.replace(/^\ufeff/, '');
  }
  A.decodeBytes = decodeBytes;

  /* delimiter sniffing: the candidate that gives the most consistent column count (outside quotes) over the first lines */
  function sniffDelim(text) {
    const lines = text.split(/\r\n|\n|\r/).filter(l => l.trim()).slice(0, 40);
    let best = ',', bestScore = -1;
    for (const d of [',', ';', '\t', '|']) {
      const counts = lines.map(l => { let n = 0, q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === d && !q) n++; } return n; });
      const withD = counts.filter(c => c > 0);
      if (!withD.length) continue;
      const freq = {}; withD.forEach(c => freq[c] = (freq[c] || 0) + 1);
      const mode = Math.max(...Object.values(freq));
      const score = mode * 10 + withD.length + Math.max(...withD) / 100;
      if (score > bestScore) { bestScore = score; best = d; }
    }
    return best;
  }
  function parseDelimited(text, d) {
    d = d || sniffDelim(text);
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
      if (ch === '"' && cell.trim() === '') { q = true; cell = ''; continue; }
      if (ch === d) { row.push(cell); cell = ''; continue; }
      if (ch === '\r' || ch === '\n') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; continue; }
      cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return { rows: rows.map(r => r.map(c => c.trim())), delim: d };
  }
  A.parseDelimited = parseDelimited;

  /* ---------- numbers and dates ---------- */
  A.parseNum = function (v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v).replace(/[\u00a0\u202f\s]/g, '').toLowerCase();
    if (!/\d/.test(s)) return null;
    const neg = /^\(.*\)$/.test(s) || /^-\d/.test(s) || /^-(rs|₹|inr)/.test(s);
    s = s.replace(/^\(|\)$/g, '').replace(/^-/, '').replace(/^(rs\.?|inr|₹|\$)/, '').replace(/(rs\.?|inr|₹)$/, '').replace(/\/-$/, '').replace(/-$/, '');
    let mult = 1, m;
    if ((m = s.match(/^([\d.,]+)(lakhs?|lacs?|lac|l)$/))) { mult = 1e5; s = m[1]; }
    else if ((m = s.match(/^([\d.,]+)(crores?|cr\.?)$/))) { mult = 1e7; s = m[1]; }
    else if ((m = s.match(/^([\d.,]+)k$/))) { mult = 1e3; s = m[1]; }
    s = s.replace(/,/g, '');
    if (!/^\d*\.?\d+$/.test(s)) { const m2 = s.match(/^(\d*\.?\d+)([a-z%]{1,6}|\/[a-z]{1,8}|\/(-)?)$/); if (!m2) return null; s = m2[1]; }
    const n = parseFloat(s) * mult;
    return isFinite(n) ? (neg ? -n : n) : null;
  };

  const MON = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
  const p2 = n => String(n).padStart(2, '0');
  function valid(y, m, d) { if (y < 100) y += 2000; if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1990 && y <= 2100)) return null; const t = new Date(y, m - 1, d); if (t.getMonth() !== m - 1) return null; return y + '-' + p2(m) + '-' + p2(d); }
  function timeOf(s) {
    const m = String(s).match(/(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([ap])?\.?\s*m?\.?/i);
    if (!m) { const m2 = String(s).match(/\b(\d{1,2})\s*([ap])\.?\s*m\.?\b/i); if (!m2) return null; let h = +m2[1]; if (m2[2].toLowerCase() === 'p' && h < 12) h += 12; if (m2[2].toLowerCase() === 'a' && h === 12) h = 0; return h < 24 ? p2(h) + ':00' : null; }
    let h = +m[1]; const mi = +m[2]; const ap = (m[3] || '').toLowerCase();
    if (ap === 'p' && h < 12) h += 12; if (ap === 'a' && h === 12) h = 0;
    return h < 24 && mi < 60 ? p2(h) + ':' + p2(mi) : null;
  }
  A.timeOf = timeOf;
  /* returns {d:'YYYY-MM-DD', t:'HH:MM'|null} or null. order: 'dmy' (India default) or 'mdy' */
  A.parseDate = function (v, order) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v)) return { d: v.getFullYear() + '-' + p2(v.getMonth() + 1) + '-' + p2(v.getDate()), t: v.getHours() || v.getMinutes() ? p2(v.getHours()) + ':' + p2(v.getMinutes()) : null };
    if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(String(v).trim())) {
      const n = +v; if (!(n > 20000 && n < 80000)) return null;
      const ms = Math.round((n - 25569) * 864e5); const t = new Date(ms);
      const d = t.getUTCFullYear() + '-' + p2(t.getUTCMonth() + 1) + '-' + p2(t.getUTCDate());
      const fr = n % 1; const tm = fr > 0.0001 ? p2(t.getUTCHours()) + ':' + p2(t.getUTCMinutes()) : null;
      return { d, t: tm };
    }
    const s = A.clean(v).replace(/(\d)(st|nd|rd|th)\b/gi, '$1');
    let m, d = null;
    if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) d = valid(+m[1], +m[2], +m[3]);
    else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/))) {
      let a = +m[1], b = +m[2], y = +m[3];
      if (a > 12 && b <= 12) d = valid(y, b, a); else if (b > 12 && a <= 12) d = valid(y, a, b);
      else d = order === 'mdy' ? valid(y, a, b) : valid(y, b, a);
    }
    else if ((m = s.match(/^(\d{1,2})[\s\-/.,]*([a-z]{3,9})\.?[\s\-/.,']*(\d{2,4})\b/i)) && MON[m[2].toLowerCase()]) d = valid(+m[3], MON[m[2].toLowerCase()], +m[1]);
    else if ((m = s.match(/^(?:[a-z]{3,9},?\s+)?([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/i)) && MON[m[1].toLowerCase()]) d = valid(+m[3], MON[m[1].toLowerCase()], +m[2]);
    else if ((m = s.match(/^(?:[a-z]{3,9},?\s+)(\d{1,2})\s+([a-z]{3,9})\s+(\d{4})/i)) && MON[m[2].toLowerCase()]) d = valid(+m[3], MON[m[2].toLowerCase()], +m[1]);
    else if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) d = valid(+m[1], +m[2], +m[3]);
    if (!d) return null;
    const rest = s.replace(m[0], '');
    return { d, t: timeOf(rest) };
  };
  /* decide day-first or month-first from a whole column (any value with first part >12 settles it) */
  A.dateOrder = function (vals) {
    let dmy = 0, mdy = 0;
    vals.forEach(v => { const m = String(v == null ? '' : v).trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/); if (!m) return; if (+m[1] > 12) dmy++; else if (+m[2] > 12) mdy++; });
    return mdy > dmy ? 'mdy' : 'dmy';
  };

  /* ---------- reading a file ---------- */
  /* result: {name, ext, kind:'table'|'text'|'scan'|'empty', sheets:[{name, rows:[[...]], pdf?:true, items?}], text, note, delim} */
  A.readFile = async function (file) {
    const name = file.name || 'file';
    const ext = (name.match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
    const buf = await file.arrayBuffer();
    if (!buf.byteLength) return { name, ext, kind: 'empty', sheets: [], text: '', note: 'The file is empty.' };
    const b = new Uint8Array(buf.slice(0, 8));
    const isZip = b[0] === 0x50 && b[1] === 0x4B, isOle = b[0] === 0xD0 && b[1] === 0xCF, isPdf = b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
    if (isPdf || ext === 'pdf') return readPdf(name, ext, buf);
    if (isZip || isOle || ['xlsx', 'xlsm', 'xls', 'xlsb', 'ods'].includes(ext)) {
      if (isZip && ['docx', 'pptx'].includes(ext)) return { name, ext, kind: 'empty', sheets: [], text: '', note: 'Word and PowerPoint files are not read here. Save it as PDF or Excel, or paste the text.' };
      await A.needXLSX();
      const wb = XLSX.read(buf, { type: 'array', cellDates: false, raw: false });
      const sheets = wb.SheetNames.map(sn => {
        const ws = wb.Sheets[sn];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: true });
        const txt = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: true });
        // keep numbers as numbers (dates come as Excel serials) but take the displayed text for everything that is not a number
        const merged = rows.map((r, i) => r.map((c, j) => typeof c === 'number' ? c : (txt[i] && txt[i][j] != null ? txt[i][j] : c)));
        return { name: sn, rows: merged, display: txt };
      });
      return { name, ext, kind: 'table', sheets, text: '' };
    }
    const text = decodeBytes(buf);
    if (!text.trim()) return { name, ext, kind: 'empty', sheets: [], text: '', note: 'The file is empty.' };
    if (ext === 'csv' || ext === 'tsv' || looksDelimited(text)) {
      const pd = parseDelimited(text, ext === 'tsv' ? '\t' : null);
      if (pd.rows.filter(r => r.filter(c => c).length >= 2).length >= 2) return { name, ext, kind: 'table', sheets: [{ name: ext.toUpperCase() || 'Text', rows: pd.rows }], text, delim: pd.delim };
    }
    return { name, ext, kind: 'text', sheets: [], text };
  };
  function looksDelimited(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 30);
    if (lines.length < 2) return false;
    if (A.whatsapp.test(text)) return false;
    for (const d of ['\t', ';', '|', ',']) {
      const c = lines.map(l => l.split(d).length - 1);
      const good = c.filter(x => x >= 1 && x === c[0]).length;
      if (c[0] >= 1 && good >= Math.max(2, lines.length * 0.7)) return true;
    }
    return false;
  }

  /* PDF text -> table rows. Column starts are the x positions where many lines start a piece of text; a line is cut into cells
     there or at wide gaps. Wrapped cells are joined back into one row: lines that interleave (cells centred vertically) or a
     short continuation line right under a full row. */
  function pdfRows(raw) {
    const xs = []; raw.forEach(L => L.items.forEach(it => xs.push(it.x))); xs.sort((a, b) => a - b);
    const cl = []; xs.forEach(x => { const c = cl[cl.length - 1]; if (c && x - c.max <= 2.5) { c.max = x; c.n++; } else cl.push({ min: x, max: x, n: 1 }); });
    const cols = cl.filter(c => c.n >= 3).map(c => c.min);
    const atCol = x => cols.some(c => Math.abs(c - x) <= 2.5);
    const colOf = x => { let k = -1; cols.forEach((c, i) => { if (x >= c - 2.5) k = i; }); return k; };
    const lines = raw.map(L => {
      const cells = []; let cur = null;
      for (const it of L.items) {
        const cw = it.w / Math.max(1, it.s.length);
        const gap = cur ? it.x - cur.x2 : 0;
        if (cur && !(atCol(it.x) && it.x > cur.x + 2.5 && gap > cw * 0.2) && gap <= Math.max(cw * 1.6, L.h * 0.45)) { cur.s += (gap > cw * 0.25 && !/\s$/.test(cur.s) && !/^\s/.test(it.s) ? ' ' : '') + it.s; cur.x2 = it.x + it.w; }
        else { cur = { s: it.s, x: it.x, x2: it.x + it.w }; cells.push(cur); }
      }
      cells.forEach(c => c.s = A.clean(c.s));
      return { page: L.page, y: L.y, h: L.h, cells: cells.filter(c => c.s) };
    }).filter(l => l.cells.length);
    const ncol = Math.max(1, cols.length);
    const fill = cells => new Set(cells.map(c => colOf(c.x))).size / ncol;
    let small = 0, gaps = 0;
    for (let i = 1; i < lines.length; i++) if (lines[i].page === lines[i - 1].page) { const g = lines[i - 1].y - lines[i].y; gaps++; if (g > 0 && g < 0.8 * lines[i].h) small++; }
    const centred = small >= 3 && small >= gaps * 0.15;
    const isTot = l => /^(grand\s*)?(sub\s*-?\s*)?totals?\b/i.test(l.cells.map(c => c.s).join(' ').trim());
    const groups = []; let g = null;
    for (const l of lines) {
      const gap = g && g.page === l.page ? g.lastY - l.y : 1e9;
      const join = g && !isTot(l) && !g.tot && (centred ? gap <= 1.3 * l.h : gap <= 1.25 * l.h && fill(l.cells) <= 0.3 && g.fill >= 0.5 && ncol >= 3);
      if (join) { g.parts.push(l); g.lastY = l.y; g.fill = fill(g.parts.flatMap(p => p.cells)); }
      else { g = { page: l.page, y: l.y, lastY: l.y, parts: [l], tot: isTot(l), fill: fill(l.cells) }; groups.push(g); }
    }
    return groups.map(g => {
      let cells;
      if (g.parts.length === 1) cells = g.parts[0].cells;
      else { const by = new Map(); g.parts.forEach(p => p.cells.forEach(c => { const k = colOf(c.x); const key = k < 0 || !atCol(c.x) && by.has(k) && Math.abs(by.get(k).x - c.x) > 40 ? 'x' + Math.round(c.x) : k; const o = by.get(key); if (!o) by.set(key, { s: c.s, x: c.x, x2: c.x2 }); else { o.s += (/[-/]$/.test(o.s) ? '' : ' ') + c.s; o.x = Math.min(o.x, c.x); o.x2 = Math.max(o.x2, c.x2); } }));
        cells = [...by.values()].sort((a, b) => a.x - b.x); }
      return { page: g.page, y: g.y, cells, text: cells.map(c => c.s).join('  ') };
    });
  }

  async function readPdf(name, ext, buf) {
    await A.needPDF();
    let doc;
    try { doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise; }
    catch (e) { return { name, ext, kind: 'empty', sheets: [], text: '', note: /password/i.test(e && e.message) ? 'This PDF is password protected. Remove the password and try again.' : 'This PDF could not be opened (' + (e && e.message || 'damaged file') + ').' }; }
    const raw = []; let chars = 0;
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p); const tc = await page.getTextContent();
      const items = tc.items.filter(it => it.str && it.str.trim()).map(it => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width || it.str.length * Math.abs(it.transform[0]) * 0.5, h: Math.abs(it.transform[3]) || Math.abs(it.transform[0]) || 10 }));
      chars += items.reduce((n, it) => n + it.s.trim().length, 0);
      items.sort((a, b) => b.y - a.y || a.x - b.x);
      const pl = [];
      for (const it of items) {          // same line when the baselines are within 40% of the text height
        const L = pl.find(l => Math.abs(l.y - it.y) <= Math.max(2, Math.min(l.h, it.h) * 0.4));
        if (L) { L.items.push(it); L.h = Math.max(L.h, it.h); } else pl.push({ page: p, y: it.y, h: it.h, items: [it] });
      }
      pl.sort((a, b) => b.y - a.y); pl.forEach(L => L.items.sort((a, b) => a.x - b.x)); raw.push(...pl);
    }
    const lines = pdfRows(raw);
    if (chars < 20) return { name, ext, kind: 'scan', sheets: [], text: '', pages: doc.numPages, note: 'This PDF has no readable text: it looks like a scan or a photo (' + doc.numPages + ' page' + (doc.numPages > 1 ? 's' : '') + '). Please upload the Excel or CSV, a PDF saved from the software, or paste the text.' };
    const rows = lines.map(l => l.cells.map(c => c.s));
    return { name, ext, kind: 'table', pdf: true, sheets: [{ name: 'PDF', rows, pdfLines: lines }], text: lines.map(l => l.text).join('\n'), pages: doc.numPages };
  }

  /* ---------- heading matching ---------- */
  /* fields: [{key, label, syn:[...], weak?:[...], type}] -> score of a heading against a field */
  function headScore(h, f) {
    const n = A.norm(h); if (!n) return 0;
    const syn = f.syn.map(A.norm);
    if (syn.includes(n)) return 10 - Math.min(syn.indexOf(n), 6) * 0.1;
    if ((f.weak || []).map(A.norm).includes(n)) return 4;
    let best = 0;
    for (const s of syn) {
      if (s.length < 3) continue;
      const re = new RegExp('(^| )' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( |$)');
      if (re.test(n)) best = Math.max(best, 5 + Math.min(3, s.length / 6) - (n.split(' ').length - s.split(' ').length) * 0.3);
    }
    return best;
  }
  A.headScore = headScore;
  /* map heading cells to fields: greedy by best score; each field and each column once */
  A.mapHeadings = function (heads, fields) {
    const pairs = [];
    heads.forEach((h, i) => fields.forEach(f => { const s = headScore(h, f); if (s > 0) pairs.push([s, i, f.key]); }));
    pairs.sort((a, b) => b[0] - a[0]);
    const map = {}, usedF = new Set(), usedC = new Set();
    for (const [s, i, k] of pairs) { if (usedF.has(k) || usedC.has(i)) continue; map[i] = k; usedF.add(k); usedC.add(i); }
    return map;
  };
  /* find the header row in the first 40 rows: most recognised headings, needing `need` of them */
  A.findHeader = function (rows, fields, need) {
    need = need || 2; let best = null;
    for (let r = 0; r < Math.min(rows.length, 40); r++) {
      const row = rows[r] || []; const filled = row.filter(c => A.clean(c)).length; if (filled < 2) continue;
      if (row.filter(c => typeof c === 'number').length > filled / 2) continue;
      const map = A.mapHeadings(row.map(A.clean), fields); const n = Object.keys(map).length;
      const score = n * 10 - (filled - n) * 0.5;
      if (n >= need && (!best || score > best.score)) best = { hr: r, map, n, score };
    }
    return best;
  };
  A.isTotalRow = function (row) {
    const cells = row.map(A.clean).filter(Boolean);
    return cells.slice(0, 3).some(c => /^(grand\s*)?(sub\s*-?\s*)?totals?\b\s*:?/i.test(c) || /^total\s+(amount|value|qty|quantity)/i.test(c));
  };
  A.isBlank = row => !row || row.every(c => !A.clean(c));

  /* For a PDF: rebuild data rows by the x position of the header cells, so empty cells do not shift values left. */
  A.alignPdf = function (sheet, hr) {
    const L = sheet.pdfLines; if (!L) return sheet.rows;
    const H = L[hr].cells; const starts = H.map(c => c.x); const ends = H.map(c => c.x2);
    const colOf = c => { const mid = (c.x + c.x2) / 2; let best = 0, bd = 1e9;
      H.forEach((h, i) => { const d = (c.x >= h.x - 4 && c.x <= h.x2 + 4) || (mid >= h.x && mid <= h.x2) ? 0 : Math.min(Math.abs(c.x - h.x), Math.abs(c.x2 - h.x2), Math.abs(mid - (h.x + h.x2) / 2)); if (d < bd) { bd = d; best = i; } }); return best; };
    return L.map((l, i) => { if (i <= hr) return l.cells.map(c => c.s); const out = H.map(() => ''); l.cells.forEach(c => { const k = colOf(c); out[k] = out[k] ? out[k] + ' ' + c.s : c.s; }); return out; });
  };

  /* Table extraction: every sheet with a header -> {sheet, hr, heads, rows:[{r, cells}], skipped:{blank, total, title}} */
  A.tables = function (res, fields, need) {
    const out = [];
    for (const sh of res.sheets || []) {
      const h = A.findHeader(sh.rows, fields, need); if (!h) continue;
      const rows = sh.pdfLines ? A.alignPdf(sh, h.hr) : sh.rows;
      const heads = (rows[h.hr] || []).map(A.clean);
      const data = []; const sk = { blank: 0, total: 0, title: h.hr, repeat: 0 }; let afterRepeat = false;
      for (let r = h.hr + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        if (A.isBlank(row)) { sk.blank++; continue; }
        if (A.isTotalRow(row)) { sk.total++; continue; }
        if (row.map(A.clean).join('|').toLowerCase() === heads.join('|').toLowerCase()) { sk.repeat++; afterRepeat = true; continue; }  // header repeated on each PDF page
        if (afterRepeat && sh.pdfLines && data.length && row.filter(c => A.clean(c)).length <= Math.max(1, heads.length * 0.3)) {   // rest of a row that was split by the page break
          const last = data[data.length - 1].cells; row.forEach((c, i) => { if (A.clean(c) && i < last.length) last[i] = A.clean(last[i]) ? A.clean(last[i]) + ' ' + A.clean(c) : c; }); afterRepeat = false; continue; }
        afterRepeat = false;
        if (sh.pdfLines && row.filter(c => A.clean(c)).length === 1 && Object.keys(h.map).length > 2 && /^(page\s*\d+|\d+\s*(of|\/)\s*\d+)$/i.test(A.clean(row.find(c => A.clean(c))))) { sk.blank++; continue; }
        data.push({ r: r + 1, cells: heads.map((_, i) => row[i] == null ? '' : row[i]), disp: sh.display && !sh.pdfLines ? heads.map((_, i) => ((sh.display[r] || [])[i]) == null ? '' : sh.display[r][i]) : null });
      }
      out.push({ sheet: sh.name, hr: h.hr + 1, heads, map: h.map, rows: data, skipped: sk, n: h.n });
    }
    return out;
  };

  /* "Label: value" blocks (lead e-mails, IndiaMART-type mails, copied forms) -> a table */
  A.kvBlocks = function (text) {
    const blocks = []; let cur = {};
    const push = () => { if (Object.keys(cur).length >= 2) blocks.push(cur); cur = {}; };
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.replace(/[\u200e\u200f]/g, '').trim();
      if (!l || /^[-=_*~]{3,}$/.test(l)) { if (Object.keys(cur).length >= 3 || /^[-=_*~]{3,}$/.test(l)) push(); continue; }
      const m = l.match(/^([A-Za-z][A-Za-z0-9 .&/()'#-]{0,40}?)\s*:\s*(.+)$/) || l.match(/^([A-Za-z][A-Za-z0-9 .&/()'#]{0,40}?)\s+[–-]\s+(.+)$/);
      if (m) { const k = A.clean(m[1]); if (cur[k] != null) push(); cur[k] = A.clean(m[2]); }
    }
    push();
    if (!blocks.length) return null;
    const heads = []; blocks.forEach(b => Object.keys(b).forEach(k => { if (!heads.includes(k)) heads.push(k); }));
    return { name: 'Text', rows: [heads, ...blocks.map(b => heads.map(k => b[k] || ''))] };
  };

  /* WhatsApp chat export (Android "dd/mm/yy, 10:15 am - Name: text" and iPhone "[dd/mm/yy, 10:15:22] Name: text") */
  A.whatsapp = /^\u200e?\[?\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4},?\s+\d{1,2}[:.]\d{2}/m;
  A.parseWhatsApp = function (text) {
    const reA = /^\u200e?(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}),?\s+(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:[\s\u202f]*[ap]\.?\s?m\.?)?)\s*[-–]\s+([^:]{1,60}?):\s?(.*)$/i;
    const reI = /^\u200e?\[(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}),?\s+(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:[\s\u202f]*[ap]\.?\s?m\.?)?)\]\s*([^:]{1,60}?):\s?(.*)$/i;
    const sys = /^\u200e?\[?\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4},?\s+\d{1,2}[:.]\d{2}/;
    const msgs = []; const dates = [];
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.replace(/\u202f/g, ' ');
      const m = l.match(reI) || l.match(reA);
      if (m) { dates.push(m[1]); msgs.push({ dRaw: m[1], tRaw: m[2], who: A.clean(m[3]), text: m[4].replace(/[\u200e\u200f]/g, '').trim() }); }
      else if (sys.test(l)) continue;                       // "Messages are end-to-end encrypted", "X added Y" ...
      else if (msgs.length && l.trim()) msgs[msgs.length - 1].text += '\n' + l.trim();
    }
    if (!msgs.length) return null;
    const order = A.dateOrder(dates);
    msgs.forEach(m => { const p = A.parseDate(m.dRaw, order); m.date = p ? p.d : null; m.time = A.timeOf(m.tRaw); m.media = /<media omitted>|\(file attached\)|image omitted|document omitted|<attached:/i.test(m.text); });
    return { msgs, order };
  };

  /* ---------- the "What we read" mapping editor (plain HTML, styled by the demo) ---------- */
  /* tables: output of A.tables; fields: field list; returns HTML. Selects carry data-hmap="<table>|<col>" */
  A.mappingHTML = function (t, ti, fields, opts) {
    opts = opts || {};
    const opt = (sel) => `<option value="">— not used —</option>` + fields.map(f => `<option value="${f.key}"${f.key === sel ? ' selected' : ''}>${A.esc(f.label)}</option>`).join('');
    const sample = i => { const v = []; for (const r of t.rows) { const c = A.clean(r.disp ? r.disp[i] : r.cells[i]); if (c && !v.includes(c)) v.push(c); if (v.length >= 3) break; } return v.map(x => x.length > 28 ? x.slice(0, 27) + '…' : x).join(' · '); };
    return `<table class="anv-map"><thead><tr><th>Your column</th><th>Examples from your file</th><th>Used as</th></tr></thead><tbody>${t.heads.map((h, i) => h || t.rows.some(r => A.clean(r.cells[i])) ? `<tr class="${t.map[i] ? '' : 'unmapped'}"><td><b>${A.esc(h || '(no heading, column ' + (i + 1) + ')')}</b></td><td class="ex">${A.esc(sample(i)) || '<i>empty</i>'}</td><td><select data-hmap="${ti}|${i}" aria-label="Use column ${A.esc(h)} as">${opt(t.map[i] || '')}</select></td></tr>` : '').join('')}</tbody></table>`;
  };
  A.colsOf = (t, key) => Object.keys(t.map).filter(i => t.map[i] === key).map(Number);
  A.get = (t, row, key) => { const c = A.colsOf(t, key)[0]; return c == null ? '' : row.cells[c]; };

  window.AnvImport = A;
})();
