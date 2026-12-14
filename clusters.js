/* =====================================================================
 * Clusters — a dashboard per cluster and a one-page market update PDF for owners.
 *   Average resale price per sq ft, last sale, villas for sale (Status Sale or Distress)
 *   and Baraa's share of them (Pipeline stage "Listed"). Everything comes from the tracker.
 * Uses units.js (UXB: the tracker's villa list), map.js (askValue) and the main script's
 * helpers ($, esc, toast, valData, b64Blob, pvSendFile, pdfDownload).
 * ===================================================================== */
(function () {
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // same order as the Map tab; any other cluster in the tracker follows in A–Z order
  var ORDER = ['Palmiera 1', 'Palmiera 2', 'Palmiera 3', 'Palmiera Collective', 'Mirage', 'Lavita', 'Mareva', 'Mareva 2', 'Address Villas Tierra', 'Palace Villas Ostra'];
  var FILES = {};      // cluster → {name, b64} once its report is made
  var OPEN = null;     // cluster whose report bar is showing

  function key(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function int(n) { return n ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '0'; }
  function mil(n) { return n ? 'AED ' + (Math.round(n / 1e4) / 100) + 'M' : ''; }
  function plain(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return isNaN(n) ? 0 : n; }
  function dstr(iso) { if (!iso) return ''; var p = iso.split('-'); return +p[2] + ' ' + MON[+p[1] - 1] + ' ' + p[0]; }
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); var n = a.length; return !n ? 0 : n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; }
  function pct(x) { var r = Math.round(x * 100); return (r > 0 ? '+' : '') + r + '%'; }

  /* The tracker's Resale Price is sometimes text: "Resold 11.7M Then 11.5M" → the last price, 11.5M. */
  function resale(v) {
    if (typeof v === 'number') return v;
    var t = String(v || ''), m, last = 0, re = /(\d[\d,]*(?:\.\d+)?)\s*(m(?:n|il)?\b)?/gi;
    while ((m = re.exec(t))) {
      var n = parseFloat(m[1].replace(/,/g, ''));
      if (!n) continue;
      if (m[2] || n < 1000) n *= 1e6;
      last = n;
    }
    return last >= 1e6 && last <= 3e8 ? last : 0;
  }
  function opOf(u) { return typeof u.op === 'number' ? u.op : plain(u.op); }
  function kind(st) { st = String(st || '').toLowerCase(); return /distress/.test(st) ? 'distress' : /\bsale\b/.test(st) ? 'sale' : ''; }
  function listed(u) { var g = window.UXB && UXB.groupOf(u.row); return !!(g && g.pp === 'Listed'); }

  /* ---------- the figures for one cluster ---------- */
  function stats(cl, units) {
    var today = iso(new Date()), y = new Date(); y.setFullYear(y.getFullYear() - 1); var from = iso(y);
    var all = [], sale = [], mine = [], sameAsOp = 0;
    units.forEach(function (u) {
      var rp = resale(u.rp), op = opOf(u), bua = plain(u.bua);
      if (rp && u.td && u.td <= today) {
        if (op && Math.abs(rp - op) < 2) sameAsOp++;          // the original Emaar price again, not a resale
        else all.push({ u: u.u, beds: u.beds, bua: bua, price: rp, op: op, date: u.td });
      }
      var k = kind(u.st), mineHere = listed(u);
      if (k || mineHere) sale.push({ u: u.u, k: k, ask: window.askValue ? askValue(u.ask, u.op) : 0, bua: bua, mine: mineHere });
      if (mineHere) mine.push(u.u);
    });
    all.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    var yr = all.filter(function (s) { return s.date >= from; }), basis = yr.length ? '12' : 'all';
    var use = yr.length ? yr : all, p = 0, b = 0;
    use.forEach(function (s) { if (s.bua) { p += s.price; b += s.bua; } });
    var gains = use.filter(function (s) { return s.op; }).map(function (s) { return s.price / s.op - 1; });
    var asks = sale.filter(function (s) { return s.ask; });
    return {
      cl: cl, villas: units.length, sales: all, year: yr, basis: basis, psf: b ? p / b : 0, used: use.length, sameAsOp: sameAsOp,
      gain: gains.length ? median(gains) : null, last: all[0] || null,
      forSale: sale.length, distress: sale.filter(function (s) { return s.k === 'distress'; }).length, mine: mine.length,
      askLow: asks.length ? Math.min.apply(null, asks.map(function (s) { return s.ask; })) : 0,
      askHigh: asks.length ? Math.max.apply(null, asks.map(function (s) { return s.ask; })) : 0,
      askPsf: median(asks.filter(function (s) { return s.bua; }).map(function (s) { return s.ask / s.bua; })), asks: asks.length
    };
  }
  function byCluster(list) {
    var m = {}, names = {};
    list.forEach(function (u) { var k = key(u.cl); if (!k) return; (m[k] = m[k] || []).push(u); names[k] = names[k] || u.cl; });
    var rank = function (k) { var i = ORDER.map(key).indexOf(k); return i < 0 ? 99 : i; };
    return Object.keys(m).sort(function (a, b) { return rank(a) - rank(b) || (a < b ? -1 : 1); })
      .map(function (k) { return stats(names[k], m[k]); });
  }

  /* ---------- the dashboard ---------- */
  var ST = [];
  window.clDraw = function () {
    var v = $('clusView'); if (!v) return;
    var U = window.UXB && UXB.full();
    if (!U) {
      var e = window.UXB && UXB.err();
      v.innerHTML = e ? '<div class="state"><b>The tracker did not load</b>' + esc((e && e.message) || e) + '<br><a class="ux-link" onclick="clRetry()">Try again</a></div>'
                      : '<div class="state">Loading the resale prices from your tracker…</div>';
      if (!e && window.UXB) UXB.book().then(function () { if (mode === 'clus') clDraw(); }, function () { if (mode === 'clus') clDraw(); });
      return;
    }
    ST = byCluster(U);
    var n12 = ST.reduce(function (a, s) { return a + s.year.length; }, 0), nS = ST.reduce(function (a, s) { return a + s.forSale; }, 0);
    v.innerHTML = '<div class="mp-sum"><b>' + n12 + '</b> resales in the last 12 months · <b>' + nS + '</b> villas for sale</div>' +
      '<div class="cl-grid">' + ST.map(card).join('') + '</div>' +
      '<div class="list-note ux-left">All figures come from your tracker. Price per sq ft = total resale price ÷ total BUA of the resales in the last 12 months ' +
      '(all recorded resales where a cluster has none in that time). A resale price equal to the villa\'s original price is left out, as it is usually the Emaar sale. ' +
      'For sale = Status Sale or Distress. Your listings = Pipeline stage Listed.</div>';
  };
  window.clRetry = function () { if (window.uxRetry) uxRetry(); setTimeout(clDraw, 50); };
  function card(s, i) {
    var last = s.last;
    return '<div class="ux-card cl-card"><div class="ux-head"><div><div class="eye">' + int(s.villas) + ' villas</div><h3>' + esc(s.cl) + '</h3></div>' +
      (s.distress ? '<span class="ux-tag">' + s.distress + ' Distress</span>' : '') + '</div>' +
      '<div class="cl-big">' + (s.psf ? 'AED ' + int(s.psf) + '<small> / sq ft</small>' : '<small>No resales recorded</small>') + '</div>' +
      '<div class="cl-sub">' + (s.psf ? 'Average resale, ' + (s.basis === '12' ? 'last 12 months' : 'all recorded') + ' · ' + s.used + ' resale' + (s.used === 1 ? '' : 's') +
        (s.gain !== null ? ' · ' + pct(s.gain) + ' vs original' : '') : 'Add Resale Price and Transaction Date in the tracker') + '</div>' +
      kv('Last sale', last ? mil(last.price) + ' · ' + dstr(last.date) + ' · <a onclick="uxOpen(\'' + esc(s.cl).replace(/'/g, "\\'") + '\',\'' + esc(last.u) + '\')">' + (/lavita/i.test(s.cl) ? 'Mansion ' : 'Villa ') + esc(last.u) + '</a>' : '–') +
      kv('For sale', s.forSale ? s.forSale + (s.askLow ? ' · from ' + mil(s.askLow) : '') : 'None') +
      kv('Your listings', s.forSale ? s.mine + ' of ' + s.forSale + ' · ' + Math.round(s.mine / s.forSale * 100) + '%' : '–') +
      '<div class="cl-act" id="clA' + i + '">' + actions(s, i) + '</div></div>';
  }
  function kv(k, v) { return '<div class="kv"><span>' + k + '</span><span>' + v + '</span></div>'; }
  function actions(s, i) {
    var f = FILES[s.cl];
    if (f === 'busy') return '<button class="btn btn-line" disabled>Making the report…</button>';
    if (f) return '<div class="cl-two"><button class="btn btn-line" onclick="clSave(' + i + ')">Download</button><button class="btn btn-solid" onclick="clShare(' + i + ')">Share</button></div>' +
      '<a class="ux-link" onclick="clMake(' + i + ')">Make again</a>';
    return '<button class="btn btn-line" onclick="clMake(' + i + ')"' + (s.sales.length || s.forSale ? '' : ' disabled') + '>Market Report PDF</button>';
  }
  function redrawAct(i) { var s = ST[i], a = $('clA' + i); if (s && a) a.innerHTML = actions(s, i); }

  window.clMake = function (i) {
    var s = ST[i]; if (!s) return;
    if (!window.jspdf) { toast('PDF engine still loading, try again in a second'); return; }
    FILES[s.cl] = 'busy'; redrawAct(i);
    valData().then(function (d) {
      var J = build(window.jspdf.jsPDF, d.assets, s);
      var b64 = J.output('datauristring').split(',')[1];
      FILES[s.cl] = { name: 'Market Update - ' + s.cl + ' - ' + MONTH[new Date().getMonth()] + ' ' + new Date().getFullYear() + '.pdf', b64: b64 };
      redrawAct(i); toast('✓ ' + s.cl + ' report ready');
    }).catch(function (e) { delete FILES[s.cl]; redrawAct(i); toast('Report not made: ' + ((e && e.message) || e)); });
  };
  function fileOf(i) {
    var s = ST[i], f = s && FILES[s.cl]; if (!f || !f.b64) return null;
    try { return new File([b64Blob(f.b64, 'application/pdf')], f.name, { type: 'application/pdf' }); } catch (e) { return null; }
  }
  window.clSave = function (i) { var f = fileOf(i); if (f) pdfDownload(f); };
  window.clShare = function (i) {
    var f = fileOf(i), s = ST[i]; if (!f) { toast('Could not open the PDF'); return; }
    pvSendFile({ ch: 'wa', fileObj: f, phone: '' }, '', message(s));
  };
  function message(s) {
    return 'Hi, this is Baraa, The Oasis Specialist.\nHere is this month\'s market update for ' + s.cl + ': resale prices per sq ft, the latest sales and the villas for sale right now (PDF attached).' +
      '\n\nHappy to talk through what it means for your villa.\n\nThanks,\nBaraa\n\nbaraanoura.com';
  }

  /* ---------- the one-page PDF, in the same look as the valuation report ---------- */
  function build(jsPDF, A, s) {
    var J = new jsPDF({ unit: 'pt', format: 'a4' }), W = 595.28, H = 841.89, M = 48;
    J.addFileToVFS('Jost-Light.ttf', A.light); J.addFont('Jost-Light.ttf', 'Jost', 'light');
    J.addFileToVFS('Jost-Regular.ttf', A.regular); J.addFont('Jost-Regular.ttf', 'Jost', 'normal');
    J.addFileToVFS('Jost-Medium.ttf', A.medium); J.addFont('Jost-Medium.ttf', 'Jost', 'medium');
    var BG = [13, 12, 11], PANEL = [22, 20, 18], INK = [239, 231, 219], MUTED = [184, 174, 159], LINE = [46, 40, 34], SAGE = [175, 194, 171], SAGE2 = [195, 207, 190];
    function col(c) { J.setTextColor(c[0], c[1], c[2]); }
    function fill(c) { J.setFillColor(c[0], c[1], c[2]); }
    function draw(c) { J.setDrawColor(c[0], c[1], c[2]); }
    function f(w, z) { J.setFont('Jost', w); J.setFontSize(z); }
    function spaced(t, x, y, sp, align) { J.setCharSpace(sp); J.text(t, x, y, { align: align || 'left' }); J.setCharSpace(0); }
    function heading(t, y) { f('medium', 8.5); col(SAGE); spaced(t.toUpperCase(), M, y, 1.6); draw(SAGE); J.setLineWidth(0.6); J.line(M, y + 8, W - M, y + 8); return y + 22; }
    var d = new Date(), when = MONTH[d.getMonth()] + ' ' + d.getFullYear(), LIMIT = H - 120;

    fill(BG); J.rect(0, 0, W, H, 'F');
    var lw = 112, lh = lw * A.logoRatio; J.addImage(A.logo, 'PNG', (W - lw) / 2, 26, lw, lh);
    var y = 26 + lh + 16;
    draw(SAGE); J.setLineWidth(0.8); J.lines([[14, -5, 26, 5, 40, 0], [14, -5, 26, 5, 40, 0]], W / 2 - 40, y, [1, 1], 'S');
    y += 26;
    f('light', 22); col(INK); J.text('Market Update', W / 2, y, { align: 'center' }); y += 17;
    f('normal', 9.5); col(MUTED); spaced((s.cl + '  ·  The Oasis').toUpperCase(), W / 2, y, 1.4, 'center'); y += 17;
    f('light', 10); col(MUTED); J.text(when, W / 2, y, { align: 'center' }); y += 18;

    // headline panel: average resale price per sq ft
    var ph = 84; fill(PANEL); J.rect(M, y, W - 2 * M, ph, 'F'); draw(SAGE); J.setLineWidth(1); J.line(M, y, W - M, y);
    f('normal', 8.5); col(MUTED); spaced(('Average resale price · ' + (s.basis === '12' ? 'last 12 months' : 'all recorded resales')).toUpperCase(), W / 2, y + 20, 1.4, 'center');
    f('light', 28); col(SAGE); J.text(s.psf ? 'AED ' + int(s.psf) + ' per sq ft' : 'No recent resales', W / 2, y + 51, { align: 'center' });
    f('light', 9.5); col(MUTED);
    J.text(s.psf ? 'Built-up area  ·  from ' + s.used + ' resale' + (s.used === 1 ? '' : 's') +
      (s.gain !== null ? '  ·  typical resale ' + pct(s.gain) + ' over the original Emaar price' : '') : 'Recent sale prices will show here once recorded', W / 2, y + 70, { align: 'center' });
    y += ph + 26;

    // four boxes
    var boxes = [[String(s.year.length), 'Resales, 12 months'], [s.last ? mil(s.last.price) : '–', 'Last resale'],
                 [String(s.forSale), 'Villas for sale'], [s.askLow ? mil(s.askLow) : '–', 'Lowest asking']];
    var gap = 10, bw = (W - 2 * M - gap * 3) / 4, bh = 52;
    boxes.forEach(function (bx, i) {
      var x = M + i * (bw + gap);
      fill(PANEL); J.rect(x, y - 6, bw, bh, 'F');
      f('light', 16); col(SAGE); J.text(bx[0], x + bw / 2, y + 18, { align: 'center' });
      f('normal', 7.5); col(MUTED); spaced(bx[1].toUpperCase(), x + bw / 2, y + 34, 1, 'center');
    });
    y += bh + 8;
    if (s.last) { f('light', 8.5); col(MUTED); J.text('Last resale recorded ' + dstr(s.last.date) + '.', M, y + 4); }
    y += 26;

    // recent resales (no villa numbers: this goes to owners)
    y = heading('Recent Resales', y);
    var rows = s.sales.slice(0, 10);
    if (!rows.length) { f('light', 10); col(MUTED); J.text('No resales recorded in ' + s.cl + ' yet.', M, y); y += 22; }
    else {
      var cols = [['Date', M, 'left'], ['Beds', M + 140, 'right'], ['BUA sq ft', M + 230, 'right'], ['Price', M + 330, 'right'], ['AED / sq ft', M + 420, 'right'], ['Vs original', W - M, 'right']];
      f('normal', 8); col(MUTED); cols.forEach(function (c) { spaced(c[0].toUpperCase(), c[1], y, 0.6, c[2]); });
      y += 8; draw(LINE); J.setLineWidth(0.5); J.line(M, y, W - M, y); y += 16;
      rows.forEach(function (r) {
        if (y > LIMIT - 70) return;
        var v = [dstr(r.date), String(r.beds || '–'), r.bua ? int(r.bua) : '–', mil(r.price), r.bua ? int(r.price / r.bua) : '–', r.op ? pct(r.price / r.op - 1) : '–'];
        cols.forEach(function (c, i) { f(i === 3 ? 'normal' : 'light', 9.5); col(i >= 4 ? SAGE2 : INK); J.text(v[i], c[1], y, { align: c[2] }); });
        y += 6; draw(LINE); J.line(M, y, W - M, y); y += 12;
      });
      y += 10;
    }

    // villas for sale
    if (y < LIMIT - 40) {
      y = heading('Villas For Sale', y);
      var t = !s.forSale ? 'No villas are listed for sale in ' + s.cl + ' at the moment.'
        : s.forSale + ' villa' + (s.forSale === 1 ? ' is' : 's are') + ' for sale in ' + s.cl + ' right now' +
          (s.asks >= 2 ? ', asking from ' + mil(s.askLow) + ' to ' + mil(s.askHigh) : s.asks === 1 ? ', asking ' + mil(s.askLow) : '') +
          (s.askPsf && s.asks >= 2 ? ' (typically AED ' + int(s.askPsf) + ' per sq ft)' : '') + '.';
      f('light', 10); col(INK); var L = J.splitTextToSize(t, W - 2 * M); J.text(L, M, y); y += L.length * 13 + 14;
    }
    if (y < LIMIT - 30) {
      f('light', 10); col(MUTED);
      var c = J.splitTextToSize('Thinking about selling, or curious what your villa would fetch today? I can prepare a valuation of your villa from these sales.', W - 2 * M);
      J.text(c, M, y);
    }

    // footer
    var disc = 'Prepared by Baraa Noura from the resale and listing records he keeps for The Oasis. Figures are indicative, for discussion only, ' +
      'and are not a formal valuation. Price per sq ft is the total resale price divided by the total built-up area of the resales shown.';
    f('light', 7.5); col(MUTED); J.text(J.splitTextToSize(disc, W - 2 * M), M, H - 104);
    var fy = H - 70; draw(LINE); J.setLineWidth(0.6); J.line(M, fy, W - M, fy);
    f('normal', 10); col(INK); J.text('Baraa Noura  ·  The Oasis Specialist', W / 2, fy + 22, { align: 'center' });
    f('light', 9); col(MUTED); J.text('AX CAPITAL Real Estate  ·  BRN 70439', W / 2, fy + 36, { align: 'center' });
    col(SAGE2); J.text('+971 52 132 52 15   ·   oasis@baraanoura.com   ·   baraanoura.com', W / 2, fy + 50, { align: 'center' });
    return J;
  }
  window.OasisClusters = { stats: stats, resale: resale, build: build };
})();
