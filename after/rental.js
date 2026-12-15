/* =====================================================================
 * Rental — draft a tenancy contract on Baraa's own template.
 *   He uploads his blank contract PDF once per device (kept only in this browser, never sent anywhere),
 *   types the details, and the Engine fills the PDF's own fields and the addendum, then Download / Share.
 *   Nothing typed here is saved: the form clears when the page reloads or he taps Clear.
 * The template is not in this repo (the repo is public).
 * ===================================================================== */
(function () {
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
  var F = null, TPL = null, OUT = null, BUSY = false;

  /* Field names in the blank "Tenancy Contract - Option 1" (DLD unified contract + AX addendum). */
  var MAP = {
    date: 'fill_1', no: 'Text6',
    ownerName: 'fill_2', lessorName: 'fill_3', ownerEid: 'fill_4', ownerLic: 'fill_5', ownerAuth: 'fill_6', ownerEmail: 'fill_7', ownerMob: 'fill_8',
    tenName: 'fill_9', tenEid: 'fill_10', tenLic: 'fill_11', tenAuth: 'fill_12', tenEmail: 'fill_13', tenMob: 'fill_14',
    type: 'fill_19', area: 'fill_20', location: 'fill_21', dewa: 'fill_22',
    start: 'fill_25', end: 'Text4', period: 'fill_23', deposit: 'fill_27', payment: 'fill_28',
    extra: 'Text5', addendum: 'Text7'
  };
  /* Boxes whose names don't say which label they sit beside: found by reading the labels on his template (pdf.js). */
  var LABELS = { plot: /\bplot\b/i, makani: /makani/i, building: /building/i, propno: /property\s*no|no\.?\s*property/i,
    value: /contract\s*value|value\s*contract/i, rent: /annual\s*rent|rent\s*annual/i,
    type: /property\s*type|type\s*property/i, dewa: /premises|dewa/i };
  var PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';

  function blank() {
    var d = new Date();
    return { no: 'AXC-', date: iso(d), start: '', end: '', endMode: 'year',
      ownerName: '', ownerEid: '', ownerMob: '', ownerEmail: '', tenName: '', tenEid: '', tenMob: '', tenEmail: '',
      cl: '', u: '', building: '', propno: '', plot: '', type: '', area: '', location: LOC, dewa: '',
      rent: '', dep: '5', depCustom: '', pay: 'Cheques', cheques: '4', extra: '' };
  }
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function nice(s) { if (!s) return ''; var p = s.split('-'); return +p[2] + ' ' + MON[+p[1] - 1] + ' ' + p[0]; }
  function dmy(s) { if (!s) return ''; var p = s.split('-'); return p[2] + '-' + p[1] + '-' + p[0]; }
  function int(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function num(v) { var t = String(v || '').trim().toUpperCase().replace(/,/g, ''), m = parseFloat(t.replace(/[^0-9.]/g, '')); if (isNaN(m)) return 0; if (/M$/.test(t)) m *= 1e6; else if (/K$/.test(t)) m *= 1e3; return m; }
  var LOC = 'Me\'Aisem Second';
  function q(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

  /* End date: one year after the start, less a day. Period in words from the two dates. */
  function autoEnd(start) { if (!start) return ''; var d = new Date(start + 'T00:00:00'); d.setFullYear(d.getFullYear() + 1); d.setDate(d.getDate() - 1); return iso(d); }
  function period(a, b) {
    if (!a || !b) return '';
    var s = new Date(a + 'T00:00:00'), e = new Date(b + 'T00:00:00'); e.setDate(e.getDate() + 1);
    var m = (e.getFullYear() - s.getFullYear()) * 12 + e.getMonth() - s.getMonth() - (e.getDate() < s.getDate() ? 1 : 0);
    var W = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN'];
    if (m > 0 && m % 12 === 0) return m === 12 ? 'ONE YEAR' : (W[m / 12] || m / 12) + ' YEARS';
    if (m > 0 && m < 12) return (W[m] || m) + (m === 1 ? ' MONTH' : ' MONTHS');
    var days = Math.round((e - s) / 864e5); return days + ' DAYS';
  }
  function deposit() {
    var v = num(F.rent);
    if (F.dep === 'custom') return num(F.depCustom);
    return v ? v * (+F.dep) / 100 : 0;
  }
  function contractValue() {
    var r = num(F.rent); if (!r || !F.start || !F.end) return r;
    var s = new Date(F.start + 'T00:00:00'), e = new Date(F.end + 'T00:00:00'); e.setDate(e.getDate() + 1);
    var m = (e.getFullYear() - s.getFullYear()) * 12 + e.getMonth() - s.getMonth();
    var whole = new Date(s); whole.setMonth(whole.getMonth() + m);
    if (+whole === +e && m > 0) return r * m / 12;
    return r * Math.round((e - s) / 864e5) / 365;
  }
  function payText() {
    var n = parseInt(F.cheques, 10) || 1;
    if (F.pay === 'Cheques') return n + (n === 1 ? ' cheque' : ' cheques');
    return F.pay + (n > 1 ? ', ' + n + ' payments' : '');
  }
  function fmtEid(v) { var d = String(v || '').replace(/\D/g, ''); if (d.length !== 15) return String(v || '').trim(); return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7, 14) + '-' + d.slice(14); }
  function fmtMob(v) {
    var t = String(v || '').trim(), d = t.replace(/\D/g, '');
    if (/^05\d{8}$/.test(d)) d = '971' + d.slice(1);
    if (/^9715\d{8}$/.test(d)) return '+971 ' + d.slice(3, 5) + ' ' + d.slice(5, 8) + ' ' + d.slice(8);
    return t;
  }

  /* ---------- the template, kept in this browser only ---------- */
  function db() {
    return new Promise(function (ok, no) {
      var r = indexedDB.open('engine-rental', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('tpl'); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
    });
  }
  function tplGet() { return db().then(function (d) { return new Promise(function (ok) { var g = d.transaction('tpl').objectStore('tpl').get('contract'); g.onsuccess = function () { ok(g.result || null); }; g.onerror = function () { ok(null); }; }); }); }
  function tplPut(v) { return db().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction('tpl', 'readwrite'); t.objectStore('tpl').put(v, 'contract'); t.oncomplete = function () { ok(); }; t.onerror = function () { no(t.error); }; }); }); }
  function lib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = PDFLIB;
      s.onload = function () { ok(window.PDFLib); }; s.onerror = function () { no(new Error('The PDF tool did not load. Check the connection and try again.')); };
      document.head.appendChild(s);
    });
  }

  function pdfjs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = PDFJS + 'pdf.min.js';
      s.onload = function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(window.pdfjsLib); };
      s.onerror = function () { no(new Error('pdf.js did not load')); }; document.head.appendChild(s);
    });
  }
  /* For each label, the fill-in box on the same line just to its right (or just under it). Words of a label can be
     separate text pieces, so pieces on one line are joined first. Trusted only if it also finds the boxes we already know. */
  function locate(buf) {
    return pdfjs().then(function (P) { return P.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise; }).then(function (doc) {
      var out = {}, jobs = [];
      for (var n = 1; n <= Math.min(doc.numPages, 2); n++) jobs.push(doc.getPage(n).then(function (pg) {
        return Promise.all([pg.getTextContent(), pg.getAnnotations()]).then(function (r) {
          var boxes = r[1].filter(function (a) { return a.fieldName && a.rect && a.fieldType === 'Tx'; });
          var items = r[0].items.filter(function (i) { return i.str && i.str.trim(); }).map(function (i) {
            return { s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0, h: Math.abs(i.transform[3]) || 8 };
          });
          var lines = [];
          items.sort(function (p, q) { return q.y - p.y || p.x - q.x; }).forEach(function (it) {
            var L = lines.filter(function (l) { return Math.abs(l.y - it.y) < 2.5; })[0];
            if (!L) { L = { y: it.y, h: it.h, its: [] }; lines.push(L); } L.its.push(it);
          });
          lines.forEach(function (L) {
            L.its.sort(function (p, q) { return p.x - q.x; });
            var str = '', pos = [];
            L.its.forEach(function (it) { pos.push([str.length, str.length + it.s.length, it]); str += it.s + ' '; });
            Object.keys(LABELS).forEach(function (k) {
              if (out[k]) return;
              var re = new RegExp(LABELS[k].source, 'ig'), m;
              while (!out[k] && (m = re.exec(str))) {
                var a = m.index, z = a + m[0].length, used = pos.filter(function (p) { return p[0] < z && p[1] > a; }).map(function (p) { return p[2]; });
                if (!used.length) continue;
                var x0 = Math.min.apply(null, used.map(function (u) { return u.x; })), x1 = Math.max.apply(null, used.map(function (u) { return u.x + u.w; }));
                var best = null, bd = 1e9;
                boxes.forEach(function (b) {
                  var cy = (b.rect[1] + b.rect[3]) / 2, bh = b.rect[3] - b.rect[1], d = 1e9;
                  if (Math.abs(cy - (L.y + L.h / 3)) <= Math.max(9, bh / 2 + 3) && b.rect[2] > x1) d = Math.max(0, b.rect[0] - x1);
                  else if (b.rect[3] <= L.y + 2 && b.rect[3] >= L.y - 24 && b.rect[0] <= x1 && b.rect[2] >= x0) d = 400 + (L.y - b.rect[3]);
                  if (d < bd) { bd = d; best = b.fieldName; }
                });
                if (best) out[k] = best;
              }
            });
          });
        });
      }));
      return Promise.all(jobs).then(function () {
        if (out.type !== MAP.type || (out.dewa && out.dewa !== MAP.dewa)) return null;
        delete out.type; delete out.dewa;
        var seen = {}; Object.keys(out).forEach(function (k) { var f = out[k]; if (seen[f]) { delete out[seen[f]]; delete out[k]; } else seen[f] = k; });
        return out;
      });
    }).catch(function () { return null; });
  }
  function located() {
    if (!TPL) return Promise.resolve(null);
    if (TPL.loc !== undefined) return Promise.resolve(TPL.loc);
    return locate(TPL.buf).then(function (l) { TPL.loc = l; tplPut(TPL).catch(function () { }); return l; });
  }

  window.rtTpl = function (inp) {
    var f = inp.files && inp.files[0]; inp.value = ''; if (!f) return;
    if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) { toast('Pick the contract PDF'); return; }
    f.arrayBuffer().then(function (buf) {
      return lib().then(function (L) { return L.PDFDocument.load(buf); }).then(function (doc) {
        var names = doc.getForm().getFields().map(function (x) { return x.getName(); });
        var hit = Object.keys(MAP).filter(function (k) { return names.indexOf(MAP[k]) >= 0; }).length;
        if (hit < 10) throw new Error('This PDF does not have the contract\'s fill-in boxes. Upload the blank one (Tenancy Contract - Option 1).');
        TPL = { name: f.name, buf: buf, at: Date.now() };
        return locate(buf).then(function (l) { TPL.loc = l; return tplPut(TPL); });
      });
    }).then(function () { toast('✓ Template saved on this device'); OUT = null; rtDraw(); })
      .catch(function (e) { toast((e && e.message) || 'That PDF could not be read'); });
  };

  /* ---------- the page ---------- */
  window.rtDraw = function () {
    var v = $('rentView'); if (!v) return;
    if (!F) F = blank();
    if (TPL === null) { v.innerHTML = '<div class="state">Loading…</div>'; tplGet().then(function (t) { TPL = t || false; rtDraw(); }, function () { TPL = false; rtDraw(); }); return; }
    var dep = deposit();
    var h = '';
    var cv = num(F.rent) && F.start && F.end && Math.round(contractValue()) !== Math.round(num(F.rent));

    h += secR('Contract', '') + '<div class="rt-g">' +
      fld('Contract no.', inp('no', 'AXC-1392')) +
      fld('Contract date', inp('date', '', 'date')) +
      fld('Start date', inp('start', '', 'date')) +
      fld('End date', F.endMode === 'custom' ? inp('end', '', 'date') : '<div class="rt-ro">' + (F.end ? esc(nice(F.end)) : '—') + '</div>') +
      fld('Length', '<div class="dl-chips">' + chip('endMode', 'year', '1 year') + chip('endMode', 'custom', 'Custom') + '</div>', '', 'w2') +
      '</div>' +
      '<div class="rt-docs">' + docBtn('tenant', 'Tenant EID') + docBtn('owner', 'Owner EID') + docBtn('deed', 'Title Deed') + '</div>';

    h += secR('Owner', '') + '<div class="rt-g">' +
      fld('Owner name', inp('ownerName', 'Full name'), '', 'w2') +
      fld('Emirates ID', inp('ownerEid', '784-…', 'text', '', 'numeric')) +
      fld('Mobile', inp('ownerMob', '+971…', 'tel')) +
      fld('Email', inp('ownerEmail', 'Email', 'email'), '', 'pw2') + '</div>';

    h += secR('Tenant', '') + '<div class="rt-g">' +
      fld('Tenant name', inp('tenName', 'Full name'), '', 'w2') +
      fld('Emirates ID', inp('tenEid', '784-…', 'text', '', 'numeric')) +
      fld('Mobile', inp('tenMob', '+971…', 'tel')) +
      fld('Email', inp('tenEmail', 'Email', 'email'), '', 'pw2') + '</div>';

    var cls = clusters();
    h += secR('Property', '') + '<div class="rt-g">' +
      fld('Cluster', '<select onchange="rtSet(\'cl\',this.value);rtVilla()"><option value="">Cluster</option>' + cls.map(function (c) { return '<option' + (c === F.cl ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>') +
      fld('Villa no.', '<input placeholder="Villa no." inputmode="numeric" value="' + q(F.u) + '" oninput="rtSet(\'u\',this.value)" onchange="rtVilla()" autocomplete="off">') +
      fld('Building name', inp('building', 'Palmiera 1, The Oasis'), '', 'w2') +
      fld('Property no.', inp('propno', 'Villa no.')) +
      fld('Plot no.', inp('plot', 'Title deed')) +
      fld('Property type', inp('type', 'Villa - 4 Bed')) +
      fld('Property area', inp('area', '542.87 Sq.M')) +
      fld('Location', inp('location', LOC)) +
      fld('DEWA premise no.', inp('dewa', '9 digits', 'text', '', 'numeric'), readBtn('dewa', 'Bill')) + '</div>';

    h += secR('Payment', '') + '<div class="rt-g">' +
      fld('Annual rent', inp('rent', 'AED 450,000', 'text', '', 'decimal')) +
      fld('Deposit', '<div class="dl-chips">' + chip('dep', '5', '5%') + chip('dep', '10', '10%') + chip('dep', 'custom', 'Custom') + '</div>', '', 'w2') +
      (F.dep === 'custom' ? fld('Deposit AED', inp('depCustom', 'AED', 'text', '', 'decimal')) : fld('Deposit AED', '<div class="rt-ro">' + (dep ? int(dep) : '—') + '</div>')) +
      (cv ? fld('Contract value', '<div class="rt-ro">AED ' + int(contractValue()) + '</div>') : '') +
      fld('Payment', '<div class="dl-chips">' + chip('pay', 'Cheques', 'Cheques') + chip('pay', 'Bank transfer', 'Transfer') + chip('pay', 'Cash', 'Cash') + '</div>', '', 'w2') +
      fld(F.pay === 'Cheques' ? 'Cheques' : 'Payments', '<div class="dl-chips">' + ['1', '2', '4', '6', '12'].map(function (n) { return chip('cheques', n, n); }).join('') + '</div>', '', 'w2') +
      fld('Additional terms (optional)', '<textarea class="ux-ta rt-ta" oninput="rtSet(\'extra\',this.value)" placeholder="Goes in the contract\'s Additional Terms box">' + esc(F.extra) + '</textarea>', '', 'wall') + '</div>';

    var miss = missing();
    h += '<div class="ux-card rt-go">' + (miss.length ? '<div class="rt-hint">Still to fill: ' + esc(miss.join(', ')) + '</div>' : '') +
      (OUT ? '<div class="ux-acts"><button class="btn btn-line" onclick="rtSave()">Download</button><button class="btn btn-solid" onclick="rtShare()">Share</button></div><a class="ux-link" onclick="rtMake()">Make again</a>'
           : '<button class="btn btn-solid" onclick="rtMake()"' + (TPL && !BUSY ? '' : ' disabled') + '>' + (BUSY ? 'Making the contract…' : 'Make Contract PDF') + '</button>') +
      '<a class="ux-link" onclick="rtClear()">Clear form</a></div>';

    h += '<div class="ux-card rt-tpl">' + (TPL ? '<div><div class="eye">Contract template</div><div class="rt-tn">' + esc(TPL.name) + '</div></div>' +
        '<label class="ux-link">Change<input type="file" accept="application/pdf,.pdf" onchange="rtTpl(this)" hidden></label>'
      : '<div><div class="eye">Contract template</div><div class="rt-tn">Blank tenancy contract PDF</div></div>' +
        '<label class="btn btn-solid rt-up">Upload PDF<input type="file" accept="application/pdf,.pdf" onchange="rtTpl(this)" hidden></label>') + '</div>';
    v.innerHTML = '<div class="rt">' + h + '</div>';
  };
  function fld(label, body, btn, cls) { return '<div class="rt-f' + (cls ? ' ' + cls : '') + '"><div class="rt-fl"><label>' + label + '</label>' + (btn || '') + '</div>' + body + '</div>'; }
  function sec(t) { return '<div class="eye ux-sec">' + t + '</div>'; }
  function secR(t, btns) { return '<div class="rt-sr"><div class="eye">' + t + '</div><div class="rt-rb">' + btns + '</div></div>'; }
  function inp(k, ph, type, cls, mode) {
    return '<input' + (cls ? ' class="' + cls + '"' : '') + ' type="' + (type || 'text') + '"' + (mode ? ' inputmode="' + mode + '"' : '') + ' placeholder="' + q(ph) + '" value="' + q(F[k]) +
      '" oninput="rtSet(\'' + k + '\',this.value)" onchange="rtSet(\'' + k + '\',this.value,1)" autocomplete="off">';
  }
  function chip(k, val, label) { return '<button class="chip2' + (F[k] === val ? ' on' : '') + '" onclick="rtSet(\'' + k + '\',\'' + val + '\',1)">' + label + '</button>'; }
  function missing() {
    var m = [];
    [['ownerName', 'owner name'], ['tenName', 'tenant name'], ['tenEid', 'tenant Emirates ID'], ['start', 'start date'], ['rent', 'annual rent'], ['dewa', 'DEWA premise no.']].forEach(function (x) { if (!String(F[x[0]] || '').trim()) m.push(x[1]); });
    return m;
  }

  /* Typing keeps focus; a full redraw only on change (blur), chip taps and dates. */
  window.rtSet = function (k, v, redraw) {
    F[k] = v; OUT = null;
    if (k === 'start' && F.endMode === 'year') F.end = autoEnd(v);
    if (k === 'endMode' && v === 'year') F.end = autoEnd(F.start);
    if (k === 'endMode' && v === 'custom' && !F.end) F.end = autoEnd(F.start);
    if (k === 'ownerEid' || k === 'tenEid') { if (redraw) F[k] = fmtEid(v); }
    if (k === 'ownerMob' || k === 'tenMob') { if (redraw) F[k] = fmtMob(v); }
    if (redraw || k === 'start' || k === 'end') { var y = window.scrollY; rtDraw(); window.scrollTo(0, y); }
  };
  function clusters() {
    var U = window.UXB && UXB.full(); if (!U) return [];
    var s = {}; U.forEach(function (u) { if (u.cl) s[u.cl] = 1; }); return Object.keys(s);
  }
  window.rtVilla = function () {
    var U = window.UXB && UXB.full();
    if (F.cl && !F.u) { F.building = F.cl + ', The Oasis'; OUT = null; var y0 = window.scrollY; rtDraw(); window.scrollTo(0, y0); return; }
    if (!U || !F.cl || !F.u) return;
    var u = U.filter(function (x) { return x.cl === F.cl && String(x.u).trim() === String(F.u).trim(); })[0];
    var word = /lavita/i.test(F.cl) ? 'Mansion' : 'Villa';
    F.building = F.cl + ', The Oasis'; F.propno = String(F.u).trim(); F.location = LOC;
    if (u) {
      if (u.beds) F.type = word + ' - ' + u.beds + ' Bed';
      else if (!F.type) F.type = word;
      if (u.bua) F.area = (Math.round(u.bua * 0.09290304 * 100) / 100).toFixed(2) + ' Sq.M';
    } else if (!F.type) F.type = word;
    OUT = null; var y = window.scrollY; rtDraw(); window.scrollTo(0, y);
  };
  window.rtClear = function () { F = blank(); OUT = null; rtDraw(); window.scrollTo(0, 0); };

  /* ---------- filling the PDF ---------- */
  function values() {
    var dep = deposit();
    return {
      date: dmy(F.date), no: F.no.trim(),
      ownerName: F.ownerName.trim(), lessorName: F.ownerName.trim(), ownerEid: fmtEid(F.ownerEid), ownerLic: 'N/A', ownerAuth: 'N/A', ownerEmail: F.ownerEmail.trim(), ownerMob: fmtMob(F.ownerMob),
      tenName: F.tenName.trim(), tenEid: fmtEid(F.tenEid), tenLic: 'N/A', tenAuth: 'N/A', tenEmail: F.tenEmail.trim(), tenMob: fmtMob(F.tenMob),
      type: F.type.trim(), area: F.area.trim(), location: F.location.trim(), dewa: F.dewa.trim(),
      start: dmy(F.start), end: dmy(F.end), period: period(F.start, F.end),
      rent: num(F.rent) ? 'AED ' + int(num(F.rent)) : '', value: contractValue() ? 'AED ' + int(contractValue()) : '',
      building: F.building.trim(), propno: F.propno.trim(), plot: F.plot.trim(), deposit: dep ? 'AED ' + int(dep) : '', payment: payText(),
      extra: F.extra.trim()
    };
  }
  /* The addendum's blanks: contract no., date, landlord, tenant and deposit; and the brokerage name Baraa set on 16 Nov. */
  function addendum(t, V) {
    if (!t) return t;
    if (V.no) t = t.replace(/ADDENDUM TO CONTRACT\s*(AXC-)?_*/i, function () { return 'ADDENDUM TO CONTRACT ' + V.no; });
    if (V.date) t = t.replace(/(Tenancy Contract dated )_{3,}/, '$1' + V.date);
    if (V.ownerName) t = t.replace(/(landlord\s*[“"])_{3,}([”"])/, '$1' + V.ownerName + '$2');
    if (V.tenName) t = t.replace(/(tenant\s*[“"])_{3,}([”"])/, '$1' + V.tenName + '$2');
    if (V.deposit) t = t.replace(/AED\s*_{3,}(\s*as a security)/, V.deposit + '$1');
    t = t.replace(/D A X Real Estate One Person Company LLC/g, 'A X M CAPITAL REAL ESTATE LLC');
    return t;
  }
  window.rtMake = function () {
    if (!TPL) { toast('Upload the blank contract PDF first'); return; }
    var miss = missing();
    if (miss.length && !confirm('Still empty: ' + miss.join(', ') + '.\nMake the PDF anyway?')) return;
    BUSY = true; OUT = null; rtDraw();
    var V = values(), LOC = null;
    located().then(function (l) { LOC = l; return lib(); }).then(function (L) {
      return L.PDFDocument.load(TPL.buf.slice(0)).then(function (doc) {
        var form = doc.getForm();
        /* label-found boxes; if the labels could not be read, only the annual rent goes in fill_26, as on his past contracts */
        var M2 = LOC || { rent: 'fill_26' }, taken = {};
        Object.keys(M2).forEach(function (k) { taken[M2[k]] = 1; });
        Object.keys(MAP).forEach(function (k) {
          if (k === 'addendum' || taken[MAP[k]]) return;
          var f; try { f = form.getTextField(MAP[k]); } catch (e) { return; }
          if (V[k] == null || V[k] === '') return;
          try { f.setText(V[k]); } catch (e) { }
        });
        Object.keys(M2).forEach(function (k) { if (k === 'makani' || !V[k]) return; try { form.getTextField(M2[k]).setText(V[k]); } catch (e) { } });
        if (V.extra) { try { form.getTextField(MAP.extra).setText(V.extra); } catch (e) { } }
        else if (V.no) { try { var x = form.getTextField(MAP.extra); if (!x.getText()) x.setText('The Addendum attached is an integral part of Tenancy Contract ' + V.no); } catch (e) { } }
        try { var a = form.getTextField(MAP.addendum); a.setText(addendum(a.getText() || '', V)); } catch (e) { }
        try { form.updateFieldAppearances(); } catch (e) { }
        return doc.save();
      });
    }).then(function (bytes) {
      var who = (F.tenName || 'Tenant').trim().split(/\s+/).slice(0, 2).join(' ');
      var name = ('Tenancy Contract - ' + (F.no && F.no !== 'AXC-' ? F.no.trim() + ' - ' : '') + who + '.pdf').replace(/[\\/:*?"<>|]/g, '');
      OUT = new File([bytes], name, { type: 'application/pdf' });
      BUSY = false; rtDraw(); toast('✓ Contract ready');
      var g = document.querySelector('.rt-go'); if (g) g.scrollIntoView({ block: 'center' });
    }).catch(function (e) { BUSY = false; rtDraw(); toast('Contract not made: ' + ((e && e.message) || e)); });
  };
  window.rtSave = function () { if (OUT) pdfDownload(OUT); };
  window.rtShare = function () {
    if (!OUT) return;
    if (navigator.canShare && navigator.canShare({ files: [OUT] })) navigator.share({ files: [OUT], title: OUT.name }).catch(function () { });
    else pdfDownload(OUT);
  };

  /* ---------- reading document photos, on this device only (tesseract.js, no upload) ---------- */
  var OCRLIB = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', WORKER = null, READING = '';
  function ocrLib() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = OCRLIB;
      s.onload = function () { ok(window.Tesseract); }; s.onerror = function () { no(new Error('The photo reader did not load. Check the connection and try again.')); };
      document.head.appendChild(s);
    });
  }
  function worker() { if (WORKER) return WORKER; WORKER = ocrLib().then(function (T) { return T.createWorker('eng'); }); WORKER.catch(function () { WORKER = null; }); return WORKER; }
  function lines(t) { return String(t || '').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function cleanName(n) { return String(n || '').replace(/[^A-Za-z .'\-]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b([a-z])/g, function (c) { return c.toUpperCase(); }); }
  function readEid(t) {
    var out = {}, L = lines(t);
    L.forEach(function (l) { if (out.eid) return; var d = l.replace(/[Oo]/g, '0').replace(/[^0-9]/g, ''), i = d.indexOf('784'); if (i >= 0 && d.length - i >= 15) out.eid = fmtEid(d.substr(i, 15)); });
    var STOP = /\b(nationality|sex|gender|date|birth|card|id\s*number|identity|expiry|issuing|signature|employer|occupation)\b.*$/i;
    for (var i = 0; i < L.length; i++) {
      var m = L[i].match(/\bname\s*[:.;]?\s*(.*)$/i);
      if (m && !/(employer|company|father|mother)\s*name/i.test(L[i])) {
        var v = cleanName(m[1].replace(STOP, ''));
        if (v.length < 4 && L[i + 1] && !/\d/.test(L[i + 1])) v = cleanName(L[i + 1].replace(STOP, ''));
        if (v.split(' ').length >= 2) { out.name = v; break; }
      }
    }
    if (!out.name) { /* back of the card: machine-readable line SURNAME<<GIVEN<NAMES */
      for (var j = 0; j < L.length; j++) {
        var z = L[j].replace(/\s/g, '').replace(/[«‹]/g, '<'), mz = z.match(/^([A-Z]+(?:<[A-Z]+)*)<<([A-Z]+(?:<[A-Z]+)*)(?:<|$)/);
        if (mz && !/\d/.test(z) && mz[1].length > 1 && mz[2].length > 1) { out.name = cleanName((mz[2].replace(/</g, ' ') + ' ' + mz[1].replace(/</g, ' ')).toLowerCase()); break; }
      }
    }
    return out;
  }
  function readDewa(t) {
    var s = String(t || ''), m = s.match(/premise[s]?\s*(?:no\.?|number|#)?\s*[:.]?\s*((?:\d\s?){9})(?!\d)/i);
    if (m) return { dewa: m[1].replace(/\s/g, '') };
    var all = (s.match(/(?:^|\D)(\d{9})(?!\d)/g) || []).map(function (x) { return x.replace(/\D/g, ''); });
    all = all.filter(function (x, i) { return all.indexOf(x) === i; });
    return all.length === 1 ? { dewa: all[0] } : {};
  }
  function readDeed(t) {
    var out = {}, L = lines(t);
    for (var i = 0; i < L.length; i++) {
      var pl = L[i].match(/plot\s*(?:no\.?|number|#)?\s*[:.]?\s*([0-9][0-9\-\/]{0,14}[0-9])/i);
      if (pl && !out.plot) out.plot = pl[1];
      var m = L[i].match(/owner(?:s|\(s\))?\s*(?:name)?\s*[:.]?\s*([A-Za-z].*)$/i);
      if (m && !out.name) { var v = cleanName(m[1].replace(/\(.*$/, '')); if (v.split(' ').length >= 2) out.name = v; }
      var un = L[i].match(/(?:villa|unit|property|building)\s*(?:no\.?|number|#)\s*[:.]?\s*([0-9]{1,4})\b/i);
      if (un && !out.unit) out.unit = un[1];
      var a = L[i].match(/area[^0-9]{0,25}([\d,]+\.?\d*)\s*(sq\.?\s*m|square\s*met|m2|sqm)?/i);
      if (a && !out.area) { var n = parseFloat(a[1].replace(/,/g, '')); if (n > 20 && n < 20000) out.area = (/ft|feet/i.test(L[i]) ? (n * 0.09290304).toFixed(2) : n.toFixed(2)) + ' Sq.M'; }
    }
    return out;
  }
  function deedCluster(t) {
    var flat = String(t).replace(/\s+/g, ' ').toLowerCase(), best = '';
    clusters().forEach(function (c) { if (c.length > best.length && flat.indexOf(c.toLowerCase()) >= 0) best = c; });
    return best;
  }
  /* Text of a photo or a PDF. A PDF with its own text is read directly; a scanned PDF (or one whose text misses
     what this button needs) has its pages drawn and read like a photo. */
  function isPdf(f) { return /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || ''); }
  function enough(kind, t) {
    if (kind === 'owner' || kind === 'tenant') { var e = readEid(t); return e.name && e.eid; }
    if (kind === 'dewa') return !!readDewa(t).dewa;
    var d = readDeed(t); return d.plot && d.name;
  }
  function ocr(src) { return worker().then(function (w) { return w.recognize(src); }).then(function (r) { return (r && r.data && r.data.text) || ''; }); }
  function pageLines(tc) {
    var rows = [];
    tc.items.forEach(function (it) {
      if (!it.str || !it.str.trim()) return;
      var y = it.transform[5], x = it.transform[4], r = rows.filter(function (q) { return Math.abs(q.y - y) < 3; })[0];
      if (!r) { r = { y: y, items: [] }; rows.push(r); } r.items.push({ x: x, s: it.str });
    });
    rows.sort(function (a, b) { return b.y - a.y; });
    return rows.map(function (r) { return r.items.sort(function (a, b) { return a.x - b.x; }).map(function (i) { return i.s; }).join(' ').replace(/\s+/g, ' '); }).join('\n');
  }
  function docText(f, kind) {
    if (!isPdf(f)) return ocr(f);
    return f.arrayBuffer().then(function (buf) { return pdfjs().then(function (P) { return P.getDocument({ data: new Uint8Array(buf) }).promise; }); }).then(function (doc) {
      var ps = []; for (var n = 1; n <= Math.min(doc.numPages, 4); n++) ps.push(doc.getPage(n));
      return Promise.all(ps);
    }).then(function (pages) {
      return Promise.all(pages.map(function (pg) { return pg.getTextContent().then(pageLines); })).then(function (txt) {
        var t = txt.join('\n');
        if (enough(kind, t)) return t;
        return pages.reduce(function (pr, pg) {
          return pr.then(function (acc) {
            var vp = pg.getViewport({ scale: 2.5 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
            return pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.then(function () { return ocr(c); }).then(function (o) { return acc + '\n' + o; });
          });
        }, Promise.resolve(t));
      });
    });
  }
  window.rtRead = function (kind, inp) {
    var f = inp.files && inp.files[0]; inp.value = ''; if (!f) return;
    READING = kind; rtDraw(); toast('Reading on this device…');
    docText(f, kind).then(function (t) {
      var got = [], miss = [];
      function put(k, v, label) { if (v) { F[k] = v; got.push(label); } else miss.push(label); }
      if (kind === 'owner' || kind === 'tenant') { var e = readEid(t), pre = kind === 'owner' ? 'owner' : 'ten'; put(pre + 'Name', e.name, 'name'); put(pre + 'Eid', e.eid, 'ID number'); }
      else if (kind === 'dewa') { put('dewa', readDewa(t).dewa, 'premise number'); }
      else if (kind === 'deed') {
        var d = readDeed(t), cl = deedCluster(t);
        if (cl) { F.cl = cl; got.push('cluster'); }
        if (d.unit) { F.u = d.unit; got.push('villa no.'); }
        if (F.cl) { var y = window.scrollY; rtVilla(); window.scrollTo(0, y); }
        put('plot', d.plot, 'plot no.'); put('ownerName', d.name, 'owner name'); if (d.area) put('area', d.area, 'area');
      }
      OUT = null; READING = ''; rtDraw();
      toast(got.length ? '✓ Filled ' + got.join(' and ') + (miss.length ? '. Could not read the ' + miss.join(' and ') : '') + '. Check them before making the contract.'
                       : 'Could not read the ' + miss.join(' and ') + '. A sharper, straight photo helps, or type it in.');
    }).catch(function (e) { READING = ''; rtDraw(); toast((e && e.message) || 'The file could not be read'); });
  };
  function docBtn(kind, label) {
    return '<label class="rt-doc' + (READING === kind ? ' busy' : '') + '">' + (READING === kind ? 'Reading…' : label) +
      '<input type="file" accept="image/*,application/pdf,.pdf" onchange="rtRead(\'' + kind + '\',this)" hidden' + (READING ? ' disabled' : '') + '></label>';
  }
  function readBtn(kind, label) {
    return '<label class="rt-read' + (READING === kind ? ' busy' : '') + '">' + (READING === kind ? 'Reading…' : label) +
      '<input type="file" accept="image/*,application/pdf,.pdf" onchange="rtRead(\'' + kind + '\',this)" hidden' + (READING ? ' disabled' : '') + '></label>';
  }
  window.OasisRental = { locate: locate, docText: docText, contractValue: function () { return contractValue(); }, readEid: readEid, readDewa: readDewa, readDeed: readDeed, period: period, autoEnd: autoEnd, addendum: addendum, fmtEid: fmtEid, fmtMob: fmtMob, MAP: MAP };
})();
