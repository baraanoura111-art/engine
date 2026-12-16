/* Tools → Fact sheet, Offer, Compare, Shortlist: pick the villas instead of typing.
   Each form builds the same text Baraa used to type and sends it to the bot:
     Fact sheet  "palmiera 1 17"
     Offer       "palmiera 1 17 at 12500000 85% paid"
     Compare     "palmiera 1 17 vs tierra 12"          (2 or 3 villas, the bot's limit)
     Shortlist   "palmiera 1 17 and tierra 12 and …"   (2 to 8 villas, the bot's limit)
   "Type instead" brings back the text box. */
(function () {
  var MAX = { compare: 3, shortlist: 8 };
  var F = { kind: '', rows: [], price: '', paid: '' };

  function $(i) { return document.getElementById(i); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { if (typeof v === 'number') return v; var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return isNaN(n) ? 0 : n; }
  function aed(v) {                         // "12.75m", "12,750,000", "950k", "12.5" → number
    if (typeof v === 'number') return v;
    var t = String(v || '').toLowerCase().replace(/aed|,|\s/g, ''), m = t.match(/^([0-9]*\.?[0-9]+)(m|k)?$/);
    if (!m) return 0; var n = parseFloat(m[1]);
    return m[2] === 'm' ? n * 1e6 : m[2] === 'k' ? n * 1e3 : n < 1000 ? n * 1e6 : n;
  }
  function full(n) { return 'AED ' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function plain(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function units() { return (window.UXB && UXB.full()) || []; }
  function clusterList() {
    var seen = {}, out = [];
    units().forEach(function (u) { if (!seen[u.cl]) { seen[u.cl] = 1; out.push(u.cl); } });
    return out.sort();
  }
  function villaList(cl) {
    return units().filter(function (u) { return u.cl === cl && /^\d+$/.test(String(u.u)); }).map(function (u) { return u.u; })
      .sort(function (a, b) { return a - b; });
  }
  function unitOf(r) { return units().filter(function (x) { return x.cl === r.cl && String(x.u) === String(r.u); })[0] || null; }
  function opOf(u) {                          // the tracker's Original Price: unit book, else the Contacts row
    if (!u) return 0;
    var g = window.UXB && UXB.groupOf(u.row), o = g && g.rows && g.rows[0] || {};
    return aed(u.op) || aed(o.op);
  }
  function sel(list, cur, ph, on) {
    return '<select onchange="' + on + '"><option value="">' + ph + '</option>' +
      list.map(function (v) { return '<option' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select>';
  }
  function cell(label, body, cls) { return '<div class="rp-f' + (cls ? ' ' + cls : '') + '"><label>' + label + '</label>' + body + '</div>'; }

  // "85", "85%" → 85; an amount ("3.2m", "3,200,000") → its share of the original price
  function paidPct(v, op) {
    var t = String(v || '').trim(); if (!t) return { pct: null };
    if (/%$/.test(t) || (num(t) > 0 && num(t) <= 100 && !/m|k/i.test(t))) { var p = num(t); return p > 0 && p <= 100 ? { pct: p } : { err: 'Paid must be 1 to 100%.' }; }
    var a = aed(t); if (!a) return { err: 'Paid: type a % or an amount.' };
    if (!op) return { err: 'No original price in the tracker, so type Paid as a %.' };
    var p2 = Math.round(a / op * 10000) / 100;
    return p2 > 0 && p2 <= 100 ? { pct: p2, amt: a } : { err: 'Paid is more than the original price.' };
  }

  function draw() {
    var box = $('tPickBox'); if (!box) return;
    if (!units().length) {
      box.innerHTML = '<div class="state">Loading the villas from the tracker…</div>';
      if (window.UXB) UXB.book().then(draw, function (e) { box.innerHTML = '<div class="state"><b>The tracker did not load</b>' + esc((e && e.message) || e) + '</div>'; });
      return;
    }
    var many = F.kind === 'compare' || F.kind === 'shortlist', h = '';
    F.rows.forEach(function (r, i) {
      h += '<div class="rp-g pk-row">' +
        cell(many ? 'Cluster ' + (i + 1) : 'Cluster', sel(clusterList(), r.cl, 'Choose', 'pkCl(' + i + ',this.value)')) +
        cell('Villa no.', sel(r.cl ? villaList(r.cl) : [], r.u, r.cl ? 'Choose' : '–', 'pkU(' + i + ',this.value)')) +
        (many && i >= 2 ? '<button class="pk-x" title="Remove" onclick="pkDel(' + i + ')">×</button>' : '') + '</div>';
    });
    if (many && F.rows.length < MAX[F.kind]) h += '<button class="chip2 pk-add" onclick="pkAdd()">+ Add villa</button>';
    if (F.kind === 'offer') {
      var u = unitOf(F.rows[0]), op = opOf(u), pp = paidPct(F.paid, op);
      h += '<div class="rp-g pk-row">' + cell('Selling price', '<input id="pkPr" inputmode="decimal" placeholder="e.g. 12.5M" value="' + esc(F.price) + '" oninput="pkSet(\'price\',this.value)">') +
        cell('Paid', '<input id="pkPaid" inputmode="decimal" placeholder="85% or AED paid" value="' + esc(F.paid) + '" oninput="pkSet(\'paid\',this.value)">') + '</div>';
      h += '<div class="rp-note" id="pkNote">' + offerNote(u, op, pp) + '</div>';
    }
    h += '<div class="rp-go"><button class="btn btn-solid" id="pkRun" onclick="pkRun()">Run</button><a class="rp-own" onclick="pkOwn()">Type instead</a></div>';
    box.innerHTML = h;
  }
  function offerNote(u, op, pp) {
    if (!u) return '';
    var t = op ? 'Original price ' + full(op) + ' (tracker).' : '<b>Original Price is empty for this villa in the tracker.</b>';
    if (pp.err) t += ' ' + esc(pp.err);
    else if (pp.amt) t += ' Paid ' + full(pp.amt) + ' is ' + pp.pct + '% of it.';
    return t;
  }
  function text() {
    var rows = F.rows.filter(function (r) { return r.cl || r.u; });
    if (!rows.length || rows.some(function (r) { return !r.cl || !r.u; })) return { err: 'Pick the cluster and villa' + (rows.length > 1 ? ' in every row.' : '.') };
    var refs = rows.map(function (r) { return plain(r.cl) + ' ' + r.u; });
    if (F.kind === 'fact') return { t: refs[0] };
    if (F.kind === 'compare' || F.kind === 'shortlist') {
      if (refs.length < 2) return { err: 'Pick at least two villas.' };
      return { t: refs.join(F.kind === 'compare' ? ' vs ' : ' and ') };
    }
    var price = aed(F.price); if (!price) return { err: 'Type the selling price.' };
    var pp = paidPct(F.paid, opOf(unitOf(F.rows[0]))); if (pp.err) return { err: pp.err };
    return { t: refs[0] + ' at ' + Math.round(price) + (pp.pct != null ? ' ' + pp.pct + '% paid' : '') };
  }

  window.pkCl = function (i, v) { F.rows[i] = { cl: v, u: '' }; draw(); };
  window.pkU = function (i, v) { F.rows[i].u = v; if (F.kind === 'offer') draw(); };
  window.pkAdd = function () { if (F.rows.length < MAX[F.kind]) { var last = F.rows[F.rows.length - 1] || {}; F.rows.push({ cl: last.cl || '', u: '' }); draw(); } };
  window.pkDel = function (i) { F.rows.splice(i, 1); draw(); };
  window.pkSet = function (k, v) {
    F[k] = v;
    if (F.kind === 'offer' && $('pkNote')) { var u = unitOf(F.rows[0]), op = opOf(u); $('pkNote').innerHTML = offerNote(u, op, paidPct(F.paid, op)); }
  };
  window.pkRun = function () {
    var r = text();
    if (r.err) { $('tOut').innerHTML = '<div class="state"><b>Not ready</b>' + esc(r.err) + '</div>'; return; }
    if (toolBusy) return;
    $('tq').value = r.t; tFilled = false;          // the box holds the same text, for "Type instead"
    runTool();
  };
  window.pkOwn = function () { pickMode('own'); };

  window.pickMode = function (kind) {
    var box = $('tPickBox'), tb = $('tq') && $('tq').parentNode;
    if (!box || !tb) return;
    if (kind === 'fact' || kind === 'offer' || kind === 'compare' || kind === 'shortlist') {
      if (F.kind !== kind) { F = { kind: kind, rows: [], price: '', paid: '' }; for (var i = 0; i < (kind === 'compare' || kind === 'shortlist' ? 2 : 1); i++) F.rows.push({ cl: '', u: '' }); }
      box.style.display = ''; tb.style.display = 'none'; draw();
    } else {
      box.style.display = 'none';
      if (kind === 'own') { tb.style.display = ''; $('tq').focus(); }
    }
  };
  window.OasisPick = { text: text, state: function () { return F; } };
})();
