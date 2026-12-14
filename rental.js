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
    start: 'fill_25', end: 'Text4', period: 'fill_23', value: 'fill_26', deposit: 'fill_27', payment: 'fill_28',
    extra: 'Text5', addendum: 'Text7'
  };

  function blank() {
    var d = new Date();
    return { no: 'AXC-', date: iso(d), start: '', end: '', endSet: false,
      ownerName: '', ownerEid: '', ownerMob: '', ownerEmail: '', tenName: '', tenEid: '', tenMob: '', tenEmail: '',
      cl: '', u: '', type: '', area: '', location: '', dewa: '',
      value: '', dep: '5', depCustom: '', pay: 'Cheques', cheques: '4', extra: '' };
  }
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function dmy(s) { if (!s) return ''; var p = s.split('-'); return p[2] + '-' + p[1] + '-' + p[0]; }
  function int(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function num(v) { var t = String(v || '').trim().toUpperCase().replace(/,/g, ''), m = parseFloat(t.replace(/[^0-9.]/g, '')); if (isNaN(m)) return 0; if (/M$/.test(t)) m *= 1e6; else if (/K$/.test(t)) m *= 1e3; return m; }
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
    var v = num(F.value);
    if (F.dep === 'custom') return num(F.depCustom);
    return v ? v * (+F.dep) / 100 : 0;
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

  window.rtTpl = function (inp) {
    var f = inp.files && inp.files[0]; inp.value = ''; if (!f) return;
    if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) { toast('Pick the contract PDF'); return; }
    f.arrayBuffer().then(function (buf) {
      return lib().then(function (L) { return L.PDFDocument.load(buf); }).then(function (doc) {
        var names = doc.getForm().getFields().map(function (x) { return x.getName(); });
        var hit = Object.keys(MAP).filter(function (k) { return names.indexOf(MAP[k]) >= 0; }).length;
        if (hit < 10) throw new Error('This PDF does not have the contract\'s fill-in boxes. Upload the blank one (Tenancy Contract - Option 1).');
        TPL = { name: f.name, buf: buf, at: Date.now() };
        return tplPut(TPL);
      });
    }).then(function () { toast('✓ Template saved on this device'); OUT = null; rtDraw(); })
      .catch(function (e) { toast((e && e.message) || 'That PDF could not be read'); });
  };

  /* ---------- the page ---------- */
  window.rtDraw = function () {
    var v = $('rentView'); if (!v) return;
    if (!F) F = blank();
    if (TPL === null) { v.innerHTML = '<div class="state">Loading…</div>'; tplGet().then(function (t) { TPL = t || false; rtDraw(); }, function () { TPL = false; rtDraw(); }); return; }
    var dep = deposit(), sel = function (k, val) { return F[k] === val ? ' on' : ''; };
    var h = '';
    h += '<div class="ux-card rt-tpl">' + (TPL ? '<div><div class="eye">Contract template</div><div class="rt-tn">' + esc(TPL.name) + '</div></div>' +
        '<label class="ux-link">Change<input type="file" accept="application/pdf,.pdf" onchange="rtTpl(this)" hidden></label>'
      : '<div><div class="eye">Contract template</div><div class="rt-tn">Upload your blank tenancy contract PDF once on this device. It stays on this device only.</div></div>' +
        '<label class="btn btn-solid rt-up">Upload PDF<input type="file" accept="application/pdf,.pdf" onchange="rtTpl(this)" hidden></label>') + '</div>';

    h += sec('Contract') +
      '<div class="ux-two"><div><label class="ux-l">Contract no.</label>' + inp('no', 'AXC-1392') + '</div><div><label class="ux-l">Contract date</label>' + inp('date', '', 'date') + '</div></div>' +
      '<div class="ux-two"><div><label class="ux-l">Start</label>' + inp('start', '', 'date') + '</div><div><label class="ux-l">End</label>' + inp('end', '', 'date') + '</div></div>' +
      '<div class="rt-hint">' + (F.start && F.end ? 'Period: ' + esc(period(F.start, F.end)) : 'The end date fills itself one year after the start.') + '</div>';

    h += secR('Owner', readBtn('owner', 'Read Emirates ID') + readBtn('deed', 'Read title deed')) + inp('ownerName', 'Owner name', 'text', 'ux-in') +
      '<div class="ux-two">' + inp('ownerEid', 'Emirates ID 784-…', 'text', '', 'numeric') + inp('ownerMob', 'Mobile +971…', 'tel') + '</div>' + inp('ownerEmail', 'Email', 'email', 'ux-in');
    h += secR('Tenant', readBtn('tenant', 'Read Emirates ID')) + inp('tenName', 'Tenant name', 'text', 'ux-in') +
      '<div class="ux-two">' + inp('tenEid', 'Emirates ID 784-…', 'text', '', 'numeric') + inp('tenMob', 'Mobile +971…', 'tel') + '</div>' + inp('tenEmail', 'Email', 'email', 'ux-in');

    var cls = clusters();
    h += sec('Property') +
      '<div class="ux-find rt-find"><select onchange="rtSet(\'cl\',this.value);rtVilla()"><option value="">Cluster</option>' + cls.map(function (c) { return '<option' + (c === F.cl ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<input placeholder="Villa no." inputmode="numeric" value="' + q(F.u) + '" oninput="rtSet(\'u\',this.value)" onchange="rtVilla()"></div>' +
      '<div class="ux-two"><div><label class="ux-l">Property type</label>' + inp('type', 'Villa - 4 Bed') + '</div><div><label class="ux-l">Area</label>' + inp('area', '251.93 Sq.M') + '</div></div>' +
      '<label class="ux-l">Location</label>' + inp('location', 'The Oasis - Palmiera 1, Villa 17') +
      '<div class="rt-lr"><label class="ux-l">DEWA premise no.</label>' + readBtn('dewa', 'Read DEWA bill') + '</div>' + inp('dewa', '9 digits on the DEWA bill', 'text', '', 'numeric');

    h += sec('Payment') +
      '<label class="ux-l">Contract value (annual rent)</label>' + inp('value', 'AED, e.g. 450,000', 'text', '', 'decimal') +
      '<label class="ux-l">Security deposit</label><div class="dl-chips">' +
        chip('dep', '5', '5%') + chip('dep', '10', '10%') + chip('dep', 'custom', 'Custom') + '</div>' +
      (F.dep === 'custom' ? inp('depCustom', 'Deposit in AED', 'text', 'ux-in', 'decimal') : '') +
      '<div class="rt-hint">' + (dep ? 'Deposit: AED ' + int(dep) : 'Type the contract value to work out the deposit.') + '</div>' +
      '<label class="ux-l">Mode of payment</label><div class="dl-chips">' + chip('pay', 'Cheques', 'Cheques') + chip('pay', 'Bank transfer', 'Bank transfer') + chip('pay', 'Cash', 'Cash') + '</div>' +
      '<label class="ux-l">' + (F.pay === 'Cheques' ? 'Number of cheques' : 'Number of payments') + '</label><div class="dl-chips">' +
        ['1', '2', '4', '6', '12'].map(function (n) { return chip('cheques', n, n); }).join('') + '</div>' +
      '<div class="rt-hint">In the contract: ' + esc(payText()) + '</div>' +
      '<label class="ux-l">Additional terms (optional)</label><textarea class="ux-ta" oninput="rtSet(\'extra\',this.value)" placeholder="Goes in the contract\'s Additional Terms box">' + esc(F.extra) + '</textarea>';

    var miss = missing();
    h += '<div class="ux-card rt-go">' + (miss.length ? '<div class="rt-hint">Still to fill: ' + esc(miss.join(', ')) + '</div>' : '') +
      (OUT ? '<div class="ux-acts"><button class="btn btn-line" onclick="rtSave()">Download</button><button class="btn btn-solid" onclick="rtShare()">Share</button></div><a class="ux-link" onclick="rtMake()">Make again</a>'
           : '<button class="btn btn-solid" onclick="rtMake()"' + (TPL && !BUSY ? '' : ' disabled') + '>' + (BUSY ? 'Making the contract…' : 'Make Contract PDF') + '</button>') +
      '<a class="ux-link" onclick="rtClear()">Clear form</a></div>' +
      '<div class="list-note ux-left">Read buttons look at a photo on this device only; the photo is not uploaded or kept. Always check what they fill in. Nothing you type here is saved. It clears when you reload the page or tap Clear form. The PDF keeps its boxes editable, so you can still change a detail in any PDF app before signing. Signatures stay blank.</div>';
    v.innerHTML = '<div class="rt">' + h + '</div>';
  };
  function sec(t) { return '<div class="eye ux-sec">' + t + '</div>'; }
  function secR(t, btns) { return '<div class="rt-sr"><div class="eye">' + t + '</div><div class="rt-rb">' + btns + '</div></div>'; }
  function inp(k, ph, type, cls, mode) {
    return '<input' + (cls ? ' class="' + cls + '"' : '') + ' type="' + (type || 'text') + '"' + (mode ? ' inputmode="' + mode + '"' : '') + ' placeholder="' + q(ph) + '" value="' + q(F[k]) +
      '" oninput="rtSet(\'' + k + '\',this.value)" onchange="rtSet(\'' + k + '\',this.value,1)" autocomplete="off">';
  }
  function chip(k, val, label) { return '<button class="chip2' + (F[k] === val ? ' on' : '') + '" onclick="rtSet(\'' + k + '\',\'' + val + '\',1)">' + label + '</button>'; }
  function missing() {
    var m = [];
    [['ownerName', 'owner name'], ['tenName', 'tenant name'], ['tenEid', 'tenant Emirates ID'], ['start', 'start date'], ['value', 'contract value'], ['dewa', 'DEWA premise no.']].forEach(function (x) { if (!String(F[x[0]] || '').trim()) m.push(x[1]); });
    return m;
  }

  /* Typing keeps focus; a full redraw only on change (blur), chip taps and dates. */
  window.rtSet = function (k, v, redraw) {
    F[k] = v; OUT = null;
    if (k === 'start' && v && (!F.end || !F.endSet)) F.end = autoEnd(v);
    if (k === 'end') F.endSet = !!v;
    if (k === 'ownerEid' || k === 'tenEid') { if (redraw) F[k] = fmtEid(v); }
    if (k === 'ownerMob' || k === 'tenMob') { if (redraw) F[k] = fmtMob(v); }
    if (redraw || k === 'start' || k === 'end') { var y = window.scrollY; rtDraw(); window.scrollTo(0, y); }
  };
  function clusters() {
    var U = window.UXB && UXB.full(); if (!U) return [];
    var s = {}; U.forEach(function (u) { if (u.cl) s[u.cl] = 1; }); return Object.keys(s);
  }
  window.rtVilla = function () {
    var U = window.UXB && UXB.full(); if (!U || !F.cl || !F.u) return;
    var u = U.filter(function (x) { return x.cl === F.cl && String(x.u).trim() === String(F.u).trim(); })[0];
    var word = /lavita/i.test(F.cl) ? 'Mansion' : 'Villa';
    F.location = 'The Oasis - ' + F.cl + ', ' + word + ' ' + F.u;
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
      value: num(F.value) ? 'AED ' + int(num(F.value)) : '', deposit: dep ? 'AED ' + int(dep) : '', payment: payText(),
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
    var V = values();
    lib().then(function (L) {
      return L.PDFDocument.load(TPL.buf.slice(0)).then(function (doc) {
        var form = doc.getForm();
        Object.keys(MAP).forEach(function (k) {
          if (k === 'addendum') return;
          var f; try { f = form.getTextField(MAP[k]); } catch (e) { return; }
          if (V[k] == null || V[k] === '') return;
          try { f.setText(V[k]); } catch (e) { }
        });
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
    for (var i = 0; i < L.length; i++) {
      var m = L[i].match(/^\W*name\s*[:.;]?\s*(.*)$/i);
      if (m) { var v = cleanName(m[1]); if (v.length < 4 && L[i + 1] && !/\d/.test(L[i + 1])) v = cleanName(L[i + 1]); if (v.split(' ').length >= 2) { out.name = v; break; } }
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
      var m = L[i].match(/owner(?:s|\(s\))?\s*(?:name)?\s*[:.]?\s*([A-Za-z].*)$/i);
      if (m && !out.name) { var v = cleanName(m[1].replace(/\(.*$/, '')); if (v.split(' ').length >= 2) out.name = v; }
      var a = L[i].match(/area[^0-9]{0,25}([\d,]+\.?\d*)\s*(sq\.?\s*m|square\s*met|m2|sqm)?/i);
      if (a && !out.area) { var n = parseFloat(a[1].replace(/,/g, '')); if (n > 20 && n < 20000) out.area = (/ft|feet/i.test(L[i]) ? (n * 0.09290304).toFixed(2) : n.toFixed(2)) + ' Sq.M'; }
    }
    return out;
  }
  window.rtRead = function (kind, inp) {
    var f = inp.files && inp.files[0]; inp.value = ''; if (!f) return;
    READING = kind; rtDraw(); toast('Reading the photo on this device…');
    worker().then(function (w) { return w.recognize(f); }).then(function (r) {
      var t = r && r.data && r.data.text || '', got = [], miss = [];
      function put(k, v, label) { if (v) { F[k] = v; got.push(label); } else miss.push(label); }
      if (kind === 'owner' || kind === 'tenant') { var e = readEid(t), pre = kind === 'owner' ? 'owner' : 'ten'; put(pre + 'Name', e.name, 'name'); put(pre + 'Eid', e.eid, 'ID number'); }
      else if (kind === 'dewa') { put('dewa', readDewa(t).dewa, 'premise number'); }
      else if (kind === 'deed') { var d = readDeed(t); put('ownerName', d.name, 'owner name'); put('area', d.area, 'area'); }
      OUT = null; READING = ''; rtDraw();
      toast(got.length ? '✓ Filled ' + got.join(' and ') + (miss.length ? '. Could not read the ' + miss.join(' and ') : '') + '. Check them before making the contract.'
                       : 'Could not read the ' + miss.join(' and ') + '. A sharper, straight photo helps, or type it in.');
    }).catch(function (e) { READING = ''; rtDraw(); toast((e && e.message) || 'The photo could not be read'); });
  };
  function readBtn(kind, label) {
    return '<label class="rt-read' + (READING === kind ? ' busy' : '') + '">' + (READING === kind ? 'Reading…' : label) +
      '<input type="file" accept="image/*" onchange="rtRead(\'' + kind + '\',this)" hidden' + (READING ? ' disabled' : '') + '></label>';
  }
  window.OasisRental = { readEid: readEid, readDewa: readDewa, readDeed: readDeed, period: period, autoEnd: autoEnd, addendum: addendum, fmtEid: fmtEid, fmtMob: fmtMob, MAP: MAP };
})();
