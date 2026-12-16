/* Tools → Post: the resale transaction post.
   Pick the cluster and villa, type the resale price, press Run. The Engine fills Baraa's
   "Resale Transaction Update" text from the tracker (beds, cluster, original price) and the
   DLD records (the month the first owner bought from Emaar), then the bot draws it as his
   usual Post poster. The same text comes back to copy as the caption.

   The Emaar month is never guessed: DLD records carry no villa number, so a record counts only
   when its cluster, plot and BUA match this villa and its price matches the original price
   (or every Emaar sale of that size fell in the same month). Otherwise Baraa picks the month. */
(function () {
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var P = { cl: '', u: '', price: '', op: '', beds: '', mon: '', src: '', opts: [], unit: null, text: '' };
  var DL = null;   // DLD sales, from the valuation data

  function $(i) { return document.getElementById(i); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function key(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\b(villas?|the|address|palace)\b/g, '').replace(/\s+/g, ' ').trim(); }
  function num(v) { if (typeof v === 'number') return v; var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return isNaN(n) ? 0 : n; }
  function aed(v) {                         // "12.75m", "12,750,000", "AED 12.75M", "950k" → number
    if (typeof v === 'number') return v;
    var t = String(v || '').toLowerCase().replace(/aed|,|\s/g, ''), m = t.match(/^([0-9]*\.?[0-9]+)(m|k)?$/);
    if (!m) return 0; var n = parseFloat(m[1]);
    return m[2] === 'm' ? n * 1e6 : m[2] === 'k' ? n * 1e3 : n < 1000 ? n * 1e6 : n;   // a bare 12.75 means millions
  }
  function full(n) { return 'AED ' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function mm(n) { return 'AED ' + (Math.round(Math.abs(n) / 1e4) / 100).toFixed(2) + 'M'; }
  function pc(n) { var a = Math.abs(n); return (Math.round(a * 10) / 10).toString() + '%'; }
  function bedsOf(u) { var n = parseInt(String(u.beds || '').replace(/[^0-9]/g, ''), 10); return n || 0; }
  function word(cl) { return /lavita/i.test(cl) ? 'mansion' : 'villa'; }
  function dday(iso) { var a = String(iso).split('-'); return a.length === 3 ? +a[2] + ' ' + MON[+a[1] - 1].slice(0, 3) + ' ' + a[0] : iso; }
  function monLabel(ym) { if (!ym) return ''; var a = ym.split('-'); return MON[+a[1] - 1] + ' ' + a[0]; }
  function units() { return (window.UXB && UXB.full()) || []; }

  /* ---------- the month the first owner bought from Emaar ---------- */
  function emaarMonth(u) {
    if (!DL || !DL.s) return { mon: '', src: 'wait', opts: [] };
    var ci = DL.c.map(key).indexOf(key(u.cl)), plot = num(u.plot), bua = num(u.bua), op = num(u.op);
    if (ci < 0 || !plot || !bua) return { mon: '', src: 'none', opts: [] };
    var m = DL.s.filter(function (r) { return r[1] === ci && r[6] === 0 && Math.abs(r[3] - plot) <= 1 && Math.abs(r[4] - bua) <= 1; });
    if (!m.length) return { mon: '', src: 'none', opts: [] };
    var pm = op ? m.filter(function (r) { return Math.abs(r[2] - op) <= Math.max(1000, op * 0.002); }) : [];
    var months = function (list) { var c = {}; list.forEach(function (r) { var k = r[0].slice(0, 7); c[k] = (c[k] || 0) + 1; }); return c; };
    var pc1 = months(pm), all = months(m);
    var bd = {}; (pm.length ? pm : m).forEach(function (r) { if (r[5]) bd[r[5]] = 1; });
    var beds = Object.keys(bd).length === 1 ? Object.keys(bd)[0] : '';    // the DLD bedrooms, when they all agree
    if (Object.keys(pc1).length === 1) return { mon: Object.keys(pc1)[0], src: 'price', opts: [], beds: beds };
    if (!pm.length && Object.keys(all).length === 1) return { mon: Object.keys(all)[0], src: 'size', opts: [], beds: beds };
    var use = pm.length ? pc1 : all;
    return { mon: '', src: 'many', opts: Object.keys(use).sort().map(function (k) { return [k, use[k]]; }), beds: beds };
  }

  /* ---------- the resale price: the tracker first, then the DLD records ---------- */
  function sameSize(a, plot, bua) { return Math.abs(a.plot - plot) <= 1 && Math.abs(a.bua - bua) <= 1; }
  function dldResale(u) {
    if (!DL || !DL.s) return null;
    var ci = DL.c.map(key).indexOf(key(u.cl)), plot = num(u.plot), bua = num(u.bua);
    if (ci < 0 || !plot || !bua) return null;
    var m = DL.s.filter(function (r) { return r[1] === ci && r[6] !== 0 && Math.abs(r[3] - plot) <= 1 && Math.abs(r[4] - bua) <= 1; })
      .sort(function (a, b) { return a[0] < b[0] ? 1 : -1; });
    if (!m.length) return null;
    var twins = units().filter(function (x) { return key(x.cl) === key(u.cl) && sameSize({ plot: num(x.plot), bua: num(x.bua) }, plot, bua); }).length;
    return { price: m[0][2], date: m[0][0], twins: twins };
  }
  function resaleFrom(o) {               // fills the box unless you typed in it
    if (P.prTyped) return;
    var u = P.unit, rp = aed(u.rp) || aed(o.rp), td = u.td || '';
    if (rp) { P.price = full(rp).replace('AED ', ''); P.prFrom = 'Resale price from the tracker' + (td ? ', sold ' + dday(td) : '') + '.'; return; }
    if (!DL) { P.price = ''; P.prFrom = 'No resale in the tracker. Looking in the DLD records…'; return; }
    var d = dldResale(u);
    if (d && d.twins === 1) { P.price = full(d.price).replace('AED ', ''); P.prFrom = 'Resale price from the DLD records, sold ' + dday(d.date) + ' (the only villa in ' + u.cl + ' with this plot and BUA).'; }
    else if (d) { P.price = ''; P.prFrom = 'No resale in the tracker. The DLD records have a sale of this size on ' + dday(d.date) + ' for ' + full(d.price) + ', but ' + d.twins + ' villas share that size, so type the price.'; }
    else { P.price = ''; P.prFrom = 'No resale in the tracker or the DLD records. Type the price.'; }
  }

  /* ---------- the text ---------- */
  function monthsBetween(ym, today) {
    var a = ym.split('-').map(Number), b = today.split('-').map(Number);
    return (b[0] - a[0]) * 12 + (b[1] - a[1]);
  }
  function today() { var d = new Date(Date.now() + 4 * 3600e3); return d.toISOString().slice(0, 10); }   // Dubai
  function build() {
    var u = P.unit, rp = aed(P.price), op = aed(P.op), b = parseInt(P.beds, 10) || 0;
    var miss = [];
    if (!u) miss.push('the villa');
    if (!rp) miss.push('the resale price');
    if (!op) miss.push('the original price');
    if (!P.mon) miss.push('the month it was bought from Emaar');
    if (u && !b) miss.push('the bedrooms');
    if (miss.length) return { err: 'Still to fill: ' + miss.join(', ') + '.' };
    var months = monthsBetween(P.mon, today());
    if (months < 1) return { err: 'The Emaar month is this month or later. Check it.' };
    var diff = rp - op, cost = op * 1.04, gain = rp - cost, gp = gain / cost * 100;
    var lines = [
      'A ' + b + '-bedroom ' + word(u.cl) + ' in ' + u.cl + ', has just resold for ' + full(rp) + '.',
      '',
      'The first owner bought it from Emaar in ' + monLabel(P.mon) + ' for ' + full(op) + '. After ' + months + ' month' + (months === 1 ? '' : 's') +
        ' they sold ' + pc(diff / op * 100) + ' ' + (diff >= 0 ? 'above' : 'below') + ' the original price, a difference of about ' + mm(diff) +
        '. Including the 4% DLD fee paid at purchase, their total cost was about ' + mm(cost) + ', which means a ' + (gain >= 0 ? 'profit' : 'loss') +
        ' of roughly ' + mm(gain) + ' (' + (gain >= 0 ? '+' : '−') + pc(gp) + ').',
      '',
      'Congratulations to the new owner !'
    ];
    return { title: 'Resale Transaction Update', body: lines.join('\n'), loss: diff < 0 || gain < 0 };
  }

  /* ---------- the form ---------- */
  function clusterList() {
    var seen = {}, out = [];
    units().forEach(function (u) { if (!seen[u.cl]) { seen[u.cl] = 1; out.push(u.cl); } });
    return out.sort();
  }
  function villaList(cl) {
    return units().filter(function (u) { return u.cl === cl; }).map(function (u) { return u.u; })
      .sort(function (a, b) { return (parseFloat(a) || 0) - (parseFloat(b) || 0) || (a < b ? -1 : 1); });
  }
  function sel(id, list, cur, ph, fn) {
    return '<select id="' + id + '" onchange="' + fn + '(this.value)"><option value="">' + ph + '</option>' +
      list.map(function (v) { return '<option' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select>';
  }
  function cell(label, body, cls) { return '<div class="rp-f' + (cls ? ' ' + cls : '') + '"><label>' + label + '</label>' + body + '</div>'; }
  function draw() {
    var box = $('tPostBox'); if (!box) return;
    if (!units().length) {
      box.innerHTML = '<div class="state">Loading the villas from the tracker…</div>';
      if (window.UXB) UXB.book().then(draw, function (e) { box.innerHTML = '<div class="state"><b>The tracker did not load</b>' + esc((e && e.message) || e) + '</div>'; });
      return;
    }
    var u = P.unit, h = '<div class="rp-g">';
    h += cell('Cluster', sel('rpCl', clusterList(), P.cl, 'Choose', 'rpCl'));
    h += cell('Villa no.', sel('rpU', P.cl ? villaList(P.cl) : [], P.u, P.cl ? 'Choose' : '–', 'rpU'));
    h += cell('Resale price', '<input id="rpPr" inputmode="decimal" placeholder="e.g. 12.75M" value="' + esc(P.price) + '" oninput="rpSet(\'price\',this.value)">');
    h += cell('Bedrooms', sel('rpBd', ['3', '4', '5', '6', '7'], P.beds, '–', 'rpBd'));
    h += cell('Original price', '<input id="rpOp" inputmode="decimal" placeholder="AED" value="' + esc(P.op) + '" oninput="rpSet(\'op\',this.value)">');
    var ym = P.mon ? P.mon.split('-') : ['', ''], yrs = [], y0 = +today().slice(0, 4);
    for (var y = y0; y >= 2023; y--) yrs.push(String(y));
    h += cell('Bought from Emaar', '<div class="rp-two"><select id="rpMm" onchange="rpMY()"><option value="">Month</option>' +
      MON.map(function (n, i) { var v = (i < 9 ? '0' : '') + (i + 1); return '<option value="' + v + '"' + (v === ym[1] ? ' selected' : '') + '>' + n.slice(0, 3) + '</option>'; }).join('') +
      '</select><select id="rpYy" onchange="rpMY()"><option value="">Year</option>' + yrs.map(function (v) { return '<option' + (v === ym[0] ? ' selected' : '') + '>' + v + '</option>'; }).join('') + '</select></div>', 'w2');
    h += '</div>';
    if (u) {
      var note = [u.sy, u.st].filter(Boolean).join(' · ');
      var m = P.src === 'price' || P.src === 'size' ? 'Emaar month from the DLD records' + (P.src === 'size' ? ' (every Emaar sale of this size was that month)' : '') + '.'
        : P.src === 'many' ? 'The DLD records have Emaar sales of this size in more than one month, so pick it: ' +
            P.opts.map(function (o) { return '<button class="chip2' + (o[0] === P.mon ? ' on' : '') + '" onclick="rpMon(\'' + o[0] + '\')">' + monLabel(o[0]) + (o[1] > 1 ? ' (' + o[1] + ')' : '') + '</button>'; }).join(' ')
        : P.src === 'wait' ? 'Looking in the DLD records…'
        : P.src === 'typed' ? 'Month typed by you.'
        : 'No Emaar sale of this size is in the DLD records. Type the month.';
      var bn = !bedsOf(u) && P.beds ? ' Bedrooms from the DLD records.' : !P.beds ? ' Bedrooms are not in the tracker, so pick them.' : '';
      h += '<div class="rp-note">' + (note ? esc(note) + '<br>' : '') + (P.prTyped ? 'Resale price typed by you.' : esc(P.prFrom || '')) + '<br>' + (P.opFrom ? '<b>' + esc(P.opFrom) + '</b><br>' : '') + m + bn + '</div>';
    }
    h += '<div class="rp-go"><button class="btn btn-solid" id="rpRun" onclick="rpRun()">Run</button>' +
      '<a class="rp-own" onclick="rpOwn()">Write my own post</a></div>';
    box.innerHTML = h;
  }
  function pickUnit() {
    P.unit = null; P.mon = ''; P.src = ''; P.opts = []; P.op = ''; P.beds = ''; P.price = ''; P.prFrom = ''; P.prTyped = false;
    if (!P.cl || !P.u) return draw();
    P.unit = units().filter(function (x) { return x.cl === P.cl && String(x.u) === String(P.u); })[0] || null;
    if (!P.unit) return draw();
    // the tracker's Original Price column for this villa: from the unit book, or the same row as loaded for Contacts
    var g = window.UXB && UXB.groupOf(P.unit.row), o = g && g.rows && g.rows[0] || {};
    var op = aed(P.unit.op) || aed(o.op);
    P.op = op ? full(op).replace('AED ', '') : '';
    P.opFrom = op ? '' : 'Original Price is empty for this villa in the tracker (row ' + P.unit.row + ').';
    P.beds = bedsOf(P.unit) ? String(bedsOf(P.unit)) : bedsOf({ beds: o.b }) ? String(bedsOf({ beds: o.b })) : '';
    resaleFrom(o);
    var go = function () { resaleFrom(o); var r = emaarMonth(P.unit); P.mon = r.mon; P.src = r.src; P.opts = r.opts; if (!P.beds && r.beds) P.beds = String(r.beds); draw(); };
    if (DL) go();
    else {
      P.src = 'wait'; draw();
      var want = P.unit;
      valData().then(function (d) { DL = d && d.sales; if (P.unit === want) go(); }, function () { if (P.unit === want) { P.src = 'none'; draw(); } });
    }
  }
  window.rpCl = function (v) { P.cl = v; P.u = ''; pickUnit(); };
  window.rpU = function (v) { P.u = v; pickUnit(); };
  window.rpBd = function (v) { P.beds = v; };
  window.rpSet = function (k, v) {
    P[k] = v;
    if (k === 'price') P.prTyped = true;
    if (k === 'mon' && P.src !== 'many') P.src = 'typed';
  };
  window.rpMon = function (v) { P.mon = v; draw(); };
  window.rpMY = function () { var m = $('rpMm').value, y = $('rpYy').value; rpSet('mon', m && y ? y + '-' + m : ''); };
  window.rpRun = function () {
    var r = build(), out = $('tOut');
    if (r.err) { out.innerHTML = '<div class="state"><b>Not ready</b>' + esc(r.err) + '</div>'; return; }
    if (toolBusy) return;
    P.text = r.title + '\n\n' + r.body;
    toolBusy = true; var b = $('rpRun'); b.disabled = true; b.textContent = '…';
    out.innerHTML = '<div class="state">Making the poster…</div>';
    botAsk('/post\n' + r.title + '\n' + r.body).then(function (items) {
      var img = items.filter(function (it) { return /^image\//.test(it.mime || ''); });
      showToolItems(img.length ? img.slice(0, 1) : items);
    }).catch(function (e) {
      out.innerHTML = '<div class="state"><b>Poster not made</b>' + esc((e && e.message) || e) + '</div>';
    }).then(function () {
      toolBusy = false; var b2 = $('rpRun'); if (b2) { b2.disabled = false; b2.textContent = 'Run'; }
      out.insertAdjacentHTML('beforeend', '<div class="tres rp-cap"><div class="eye">Caption</div><pre>' + esc(P.text) + '</pre>' +
        '<button class="btn btn-line" onclick="rpCopy()">Copy caption</button></div>');
    });
  };
  window.rpCopy = function () {
    var t = P.text, done = function () { toast('✓ Caption copied'); };
    try { navigator.clipboard.writeText(t).then(done, fb); } catch (e) { fb(); }
    function fb() { var x = document.createElement('textarea'); x.value = t; document.body.appendChild(x); x.select(); try { document.execCommand('copy'); done(); } catch (e) {} x.remove(); }
  };
  window.rpOwn = function () { window.postMode('own'); };

  /* ---------- switching between the resale post and a free post ---------- */
  window.postMode = function (m) {
    var box = $('tPostBox'), tb = $('tq') && $('tq').parentNode;
    if (!box || !tb) return;
    if (m === 'resale') { box.style.display = ''; tb.style.display = 'none'; draw(); }
    else { box.style.display = 'none'; tb.style.display = ''; }
    if (m === 'own') { $('tq').value = ''; $('tq').placeholder = 'Title on the first line, then the post text'; $('tq').focus(); }
  };
  window.OasisPost = { build: build, emaarMonth: emaarMonth, state: P, aed: aed };
})();
