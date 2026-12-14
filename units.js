/* =====================================================================
 * Units, Deals and Sales Feed — extra tabs for the Engine.
 *   Unit:  a villa's owner, original price, resales, asking and price per sq ft vs its cluster,
 *          with a one-tap valuation PDF from recent same-cluster, same-size sales.
 *   Deals: offer → Form F → Emaar NOC → transfer checklist, documents kept in one Drive folder.
 *   Sales Feed: recent DLD sales placed on tracker villas, written only when ticked.
 *   Map: villas for sale pinned on the cluster maps (drawing is in map.js).
 * Loaded after the main script; uses its helpers ($, esc, toast, tab, msgPreview, valData, G, GD, T).
 * Backend actions live in apps-script/Units.gs.
 * ===================================================================== */
(function () {
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var UB = null, UBload = null, UNIT = null, DEALS = null, DEAL = null, FEED = null, feedDays = 120;

  /* ---------- setup: three views, three menu entries ---------- */
  function setup() {
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'units.css'; document.head.appendChild(css);
    var before = $('bnav');
    [['unitView', ''], ['dealView', ''], ['feedView', ''], ['mapView', '']].forEach(function (v) {
      var d = document.createElement('div'); d.id = v[0]; d.className = 'ux'; d.style.display = 'none'; before.parentNode.insertBefore(d, before);
    });
    var tiles = document.querySelector('.dn-tiles');
    var ICON = {
      unit: '<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4v-5h-6v5H5a1 1 0 0 1-1-1z"/><circle cx="18" cy="6" r="2.4"/>',
      deal: '<path d="M7 4h10v16H7z"/><path d="M10 9l1.5 1.5L14 8M10 14h4"/>',
      feed: '<path d="M4 18 9 12l4 3 7-8"/><path d="M15 7h5v5"/>',
      map: '<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/>'
    };
    [['map', 'Map'], ['unit', 'Unit'], ['deal', 'Deals'], ['feed', 'Sales Feed']].forEach(function (x) {
      if (tiles) {
        var a = document.createElement('a'); a.id = 'd' + cap(x[0]); a.setAttribute('onclick', "tab('" + x[0] + "')");
        a.innerHTML = '<svg viewBox="0 0 24 24">' + ICON[x[0]] + '</svg><span>' + x[1] + '</span>'; tiles.appendChild(a);
      }
    });
    var foot = $('moreFoot');
    [['map', 'Map', 'Villas for sale on each cluster map'],
     ['unit', 'Unit', 'Owner, prices, resales and a valuation for one villa'],
     ['deal', 'Deals', 'Offer, Form F, Emaar NOC and transfer, with the documents'],
     ['feed', 'Sales Feed', 'New Oasis sales to add to the tracker']].forEach(function (x) {
      var b = document.createElement('button'); b.className = 'sheet-opt'; b.id = 't' + cap(x[0]);
      b.setAttribute('onclick', "toggleMore(false);tab('" + x[0] + "')");
      b.innerHTML = '<b>' + x[1] + '</b><span>' + x[2] + '</span>'; foot.parentNode.insertBefore(b, foot);
    });
    // menu order Baraa chose (14 Dec): All Owners last. The phone's More list follows it; its bottom bar stays as it is.
    var ORDER = ['Home', 'List', 'Pipe', 'Leads', 'Inq', 'Map', 'Tools', 'Unit', 'Deal', 'Todo', 'Feed', 'Res', 'Own'];
    if (tiles) ORDER.forEach(function (k) { if ($('d' + k)) tiles.appendChild($('d' + k)); });
    ORDER.forEach(function (k) { var b = $('t' + k); if (b && b.parentNode === foot.parentNode && b.classList.contains('sheet-opt')) foot.parentNode.insertBefore(b, foot); });
    var base = window.tab;
    window.tab = function (t) {
      var mine = t === 'unit' || t === 'deal' || t === 'feed' || t === 'map';
      ['unit', 'deal', 'feed', 'map'].forEach(function (k) {
        $(k + 'View').style.display = k === t ? '' : 'none';
        $('t' + cap(k)).className = 'sheet-opt' + (k === t ? ' on' : '');
        if ($('d' + cap(k))) $('d' + cap(k)).className = k === t ? 'on' : '';
      });
      if (!mine) return base.apply(this, arguments);
      mode = t; window.scrollTo(0, 0); document.body.classList.remove('m-two');
      ['homeView', 'listView', 'pipeView', 'resView', 'todoView', 'ownView', 'inqView', 'leadsView', 'toolsView', 'main'].forEach(function (id) { if ($(id)) $(id).style.display = 'none'; });
      ['dHome', 'dList', 'dPipe', 'dLeads', 'dOwn', 'dInq', 'dTodo', 'dTools', 'dRes', 'tList', 'tPipe', 'tLeads', 'tTools'].forEach(function (id) { if ($(id)) $(id).className = ''; });
      ['tTodo', 'tOwn', 'tInq', 'tRes'].forEach(function (id) { if ($(id)) $(id).className = 'sheet-opt'; });
      $('tMore').className = 'on'; $('deskWrap').style.display = 'none';
      if (t === 'unit') drawUnit(); else if (t === 'deal') drawDeals(); else if (t === 'map') { if (window.mpDraw) mpDraw(); } else drawFeed();
    };
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function run(action, args) {
    return new Promise(function (ok, no) {
      var r = google.script.run.withSuccessHandler(ok).withFailureHandler(function (e) { no(e); });
      r[action].apply(r, args || []);
    });
  }
  function errTxt(e) { return esc((e && e.message) || e || 'Unknown error'); }
  function dstr(iso) { if (!iso) return ''; var p = iso.split('-'); return +p[2] + ' ' + MON[+p[1] - 1] + ' ' + p[0]; }
  function mil(n) { return n ? 'AED ' + (Math.round(n / 1e4) / 100).toString() + 'M' : ''; }
  function int(n) { return n ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''; }
  function key(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\b(villas?|the|address|palace)\b/g, '').replace(/\s+/g, ' ').trim(); }
  function num(v) { if (typeof v === 'number') return v; var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return isNaN(n) ? 0 : n; }
  function price(v) { return typeof v === 'number' ? v : askNum(v); }
  function monthsBack(iso, m) { var a = iso.split('-').map(Number), d = new Date(Date.UTC(a[0], a[1] - 1 - m, a[2])); return d.toISOString().slice(0, 10); }
  function villaWord(cl) { return /lavita/i.test(cl) ? 'Mansion' : 'Villa'; }
  function groupOf(row) { var k = 'r' + row; return (G || []).filter(function (g) { return g.key === k; })[0] || (GD || []).filter(function (g) { return g.key === k; })[0] || null; }

  /* ---------- the unit book: every villa in the tracker ---------- */
  // Every villa comes from the tracker (getUnitBook). Until that arrives, or if it fails,
  // the villas already loaded for Contacts are used, so the page is never empty.
  var UBerr = null, LB = null, LBsrc = null;
  function localBook() {
    var src = (G || []).concat(GD || []);
    if (LB && LBsrc === src.length + ':' + (G[0] || {}).key) return LB;
    LBsrc = src.length + ':' + (G[0] || {}).key;
    LB = src.map(function (g) {
      var o = g.rows[0];
      return { row: o.r, cl: o.cl, u: String(o.u), beds: o.b || '', bua: num(o.bua), plot: num(o.pl), op: price(o.op), ippsf: 0,
               st: o.st || '', ask: o.ask || '', rp: '', td: '', n: o.n || '', sy: o.sy || '', po: o.po || '', vw: o.vw || '', local: 1 };
    });
    return LB;
  }
  function allUnits() { return UB || localBook(); }
  function book() {
    if (UB) return Promise.resolve(UB);
    if (!UBload) {
      var got = run('getUnitBook').then(function (d) {
        if (!d || !d.units || !d.fields) throw new Error('The tracker sent no villas.');
        var F = d.fields;
        UB = d.units.map(function (a) { var o = {}; for (var i = 0; i < F.length; i++) o[F[i]] = a[i]; return o; });
        UBerr = null; NCG = null; bookArrived();
        return UB;
      }, function (e) { UBload = null; UBerr = e; throw e; });
      var slow = new Promise(function (ok, no) { setTimeout(function () { no(new Error('The tracker is taking too long to answer')); }, 40000); });
      UBload = Promise.race([got, slow]);
      UBload.catch(function (e) { if (!UB) { UBload = null; UBerr = UBerr || e; } });
    }
    return UBload;
  }
  function ready() { return book().catch(function () { return allUnits(); }); }   // never blocks the page
  function bookArrived() {
    if (mode === 'unit' && $('uxCl')) fillUnitPick();
    // only redraw Contacts when nothing is open, so an owner card the user is reading stays put
    if (mode === 'list' && typeof drawList === 'function' && !document.querySelector('#list .li.open') && !document.querySelector('.panel.open, .dpanel.open')) try { drawList(); } catch (e) {}
  }
  /* Contacts: villas whose owner has no phone or email are not sent with the owner list.
     They are added here from the unit book, so a search or filter still finds them. */
  var NCG = null, NCsrc = '';
  window.noContactGroups = function () {
    if (!UB || !G.length) return [];
    var src = G.length + ':' + GD.length + ':' + G[0].key;
    if (NCG && NCsrc === src) return NCG;
    var have = {}; G.concat(GD).forEach(function (g) { g.rows.forEach(function (o) { have[o.r] = 1; }); });
    NCG = UB.filter(function (u) { return !have[u.row] && u.n; }).map(function (u) {
      var o = { r: u.row, n: u.n, cl: u.cl, u: u.u, st: u.st, b: u.beds, sy: u.sy, bs: '', fl: '', pl: u.plot || '', po: u.po, vw: u.vw, o: '',
                p: '', e: '', wa: 'none', wd: 0, em: 0, gh: 0, f: '', sp: 0, rp: 0, nt: '', wt: '', wdt: '', edt: '', p2: '', tel: '',
                cb: '', pp: '', ask: u.ask, rpt: '', bua: u.bua || '', ho: '', es: 0, dev: 0, op: u.op || '', nc: 1 };
      o.k = kindOf(o); o.dnd = /\bdnd\b/.test(String(u.st).toLowerCase()) ? 1 : 0;
      var g = finishGroup({ key: 'r' + u.row, rows: [o] }); g.siblings = []; g.nc = 1;
      return g;
    });
    NCsrc = src;
    return NCG;
  };
  function clusters() {
    var seen = {}, out = [];
    allUnits().forEach(function (u) { if (!seen[u.cl]) { seen[u.cl] = 1; out.push(u.cl); } });
    return out.sort();
  }
  function findUnit(cl, u) {
    u = String(u || '').trim().toLowerCase();
    return allUnits().filter(function (x) { return x.cl === cl && String(x.u).toLowerCase() === u; })[0] || null;
  }
  function salesRows(S, cl) {
    var ci = S.c.map(key).indexOf(key(cl));
    return S.s.filter(function (r) { return r[1] === ci; }).map(function (r) {
      return { date: r[0], cl: S.c[r[1]], ci: r[1], price: r[2], plot: r[3], bua: r[4], beds: r[5], ty: r[6] };
    }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
  }
  function latestOf(S) { return S.s.reduce(function (m, r) { return r[0] > m ? r[0] : m; }, ''); }
  function sameSize(rows, u) { return rows.filter(function (s) { return Math.abs(s.plot - u.plot) <= 1 && Math.abs(s.bua - u.bua) <= 1; }); }
  function twinCount(u) { return allUnits().filter(function (x) { return x.cl === u.cl && Math.abs(x.plot - u.plot) <= 1 && Math.abs(x.bua - u.bua) <= 1; }).length; }
  function psfOf(rows) { var p = 0, b = 0; rows.forEach(function (s) { if (s.bua) { p += s.price; b += s.bua; } }); return b ? p / b : 0; }

  /* ---------- Unit page ---------- */
  function drawUnit() {
    var v = $('unitView');
    if (!v.innerHTML) v.innerHTML =
      '<div class="ux-find"><select id="uxCl"><option value="">Cluster</option></select>' +
      '<input id="uxU" placeholder="Villa no." inputmode="numeric" autocomplete="off" onkeydown="if(event.key===\'Enter\')uxShow()">' +
      '<button class="btn btn-solid" onclick="uxShow()">Show</button></div><div id="uxOut"><div class="state">Pick a cluster and type the villa number.</div></div>';
    fillUnitPick();
    if (!UB) book().catch(function (e) { fillUnitPick(); });
  }
  function fillUnitPick() {
    var sel = $('uxCl'); if (!sel) return;
    var keep = sel.value, list = clusters();
    sel.innerHTML = '<option value="">Cluster</option>' + list.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
    if (keep) sel.value = keep;
    else try { var last = JSON.parse(localStorage.getItem('uxLast') || 'null'); if (last && !UNIT) { sel.value = last.cl; $('uxU').value = last.u; } } catch (e) {}
    var note = $('uxNote');
    if (!note) { note = document.createElement('div'); note.id = 'uxNote'; note.className = 'list-note ux-left'; $('uxOut').parentNode.insertBefore(note, $('uxOut')); }
    note.innerHTML = UB ? '' : UBerr ? 'Showing the villas in Contacts only. The full tracker list did not load: ' + errTxt(UBerr) + ' · <a onclick="uxRetry()">Try again</a>'
      : list.length ? 'Loading every villa from the tracker…' : 'Loading the villas…';
  }
  // Load the full villa list once the owners are in, so a Contacts search also finds villas with no phone or email.
  var bootT = setInterval(function () {
    if (!window.loaded || !G.length) return;
    clearInterval(bootT); setTimeout(function () { book().catch(function () {}); }, 1500);
  }, 1000);
  window.uxRetry = function () { UBerr = null; fillUnitPick(); book().catch(function () { fillUnitPick(); }); };
  window.uxOpen = function (cl, u) { tab('unit'); ready().then(function () { fillUnitPick(); $('uxCl').value = cl; $('uxU').value = u; uxShow(); }); };
  window.uxShow = function () {
    var cl = $('uxCl').value, uq = $('uxU').value.trim(), out = $('uxOut');
    if (!cl || !uq) { toast('Pick a cluster and type the villa number'); return; }
    var u = findUnit(cl, uq);
    if (!u && !UB && !UBerr) { out.innerHTML = '<div class="state">Looking for ' + esc(cl) + ' ' + esc(uq) + ' in the tracker…</div>'; ready().then(function () { if (UB) uxShow(); else out.innerHTML = '<div class="state"><b>' + esc(cl) + ' ' + esc(uq) + ' could not be found</b>The full tracker list did not load. Try again in a moment.</div>'; }); return; }
    if (!u) { out.innerHTML = '<div class="state"><b>' + esc(cl) + ' ' + esc(uq) + (UB ? ' is not in the tracker</b>Check the villa number.' : ' is not in Contacts</b>The full tracker list did not load, so villas with no phone or email are missing. Tap Try again above.') + '</div>'; return; }
    try { localStorage.setItem('uxLast', JSON.stringify({ cl: cl, u: u.u })); } catch (e) {}
    UNIT = u; out.innerHTML = '<div class="state">Loading the sales…</div>';
    valData().then(function (d) { if (UNIT === u) out.innerHTML = unitHtml(u, d); })
      .catch(function (e) { out.innerHTML = unitHtml(u, null) + '<div class="list-note">Sales could not load: ' + errTxt(e) + '</div>'; });
  };
  function unitHtml(u, d) {
    var g = groupOf(u.row), S = d && d.sales, h = '';
    var rp = price(u.rp), ask = askValue(u.ask, u.op), op = u.op;
    h += '<div class="ux-card"><div class="ux-head"><div><div class="eye">' + esc(u.cl) + '</div><h3>' + villaWord(u.cl) + ' ' + esc(u.u) + '</h3></div>' +
      (u.st ? '<span class="ux-tag">' + esc(u.st) + '</span>' : '') + '</div>';
    h += kv('Owner', esc(u.n || '–') + (g ? ' · <a onclick="openOwner(\'' + g.key + '\')">Open card</a>' : ''));
    h += kv('Villa', esc([u.beds ? u.beds + ' bed' : '', u.sy, u.po, u.vw].filter(Boolean).join(' · ') || '–'));
    h += kv('BUA / Plot', (u.bua ? int(u.bua) + ' sq ft' : '–') + ' / ' + (u.plot ? int(u.plot) + ' sq ft' : '–'));
    h += kv('Original price', op ? mil(op) + (u.ippsf ? ' · AED ' + int(u.ippsf) + '/sq ft' : '') : '–');
    h += kv('Last resale', rp ? mil(rp) + (u.td ? ' · ' + dstr(u.td) : '') : (u.rp ? esc(u.rp) : u.local ? '–' : 'None in the tracker'));
    h += kv('Asking', u.ask ? esc(askShow(u.ask, u.op)) : '–');
    h += '</div>';

    if (S) {
      var rows = salesRows(S, u.cl), same = sameSize(rows, u), twins = twinCount(u);
      h += '<div class="eye ux-sec">Sales Records (DLD)</div>';
      if (!same.length) h += '<div class="list-note ux-left">No sale of a villa with this plot and BUA in the records.</div>';
      else {
        h += (twins > 1 ? '<div class="list-note ux-left">' + twins + ' villas in ' + esc(u.cl) + ' have this exact plot and BUA, so these sales may be of another of them.</div>' : '') +
          '<div class="ux-tbl">' + same.map(function (s) {
            return '<div class="ux-tr"><span>' + dstr(s.date) + '</span><span>' + mil(s.price) + '</span><span>AED ' + int(s.price / s.bua) + '</span><span class="m">' + (s.ty === 0 ? 'Emaar' : 'Resale') + '</span></div>';
          }).join('') + '</div>';
      }
      // price per sq ft vs the cluster (website method: total price ÷ total BUA, last 6 months)
      var latest = latestOf(S), six = rows.filter(function (s) { return s.date >= monthsBack(latest, 6); });
      var cl6 = psfOf(six), bedsN = num(u.beds), sameB = bedsN ? six.filter(function (s) { return s.beds === bedsN; }) : [], clB = psfOf(sameB);
      h += '<div class="eye ux-sec">Price Per Sq Ft vs ' + esc(u.cl) + '</div>';
      if (!cl6) h += '<div class="list-note ux-left">No sales in ' + esc(u.cl) + ' in the last 6 months.</div>';
      else {
        var bars = [['Cluster, last 6 months (' + six.length + ' sales)', cl6, '']];
        if (clB && sameB.length >= 2) bars.push([bedsN + '-bed, last 6 months (' + sameB.length + ' sales)', clB, '']);
        if (u.ippsf) bars.push(['This villa, original price', u.ippsf, 'me']);
        if (rp && u.bua) bars.push(['This villa, last resale', rp / u.bua, 'me']);
        if (ask && u.bua) bars.push(['This villa, asking', ask / u.bua, 'me']);
        var max = Math.max.apply(null, bars.map(function (b) { return b[1]; }));
        h += '<div class="ux-bars">' + bars.map(function (b) {
          var diff = b[2] ? Math.round((b[1] / cl6 - 1) * 100) : null;
          return '<div class="ux-bar ' + b[2] + '"><div class="ux-bl"><span>' + b[0] + '</span><b>AED ' + int(b[1]) +
            (diff !== null ? ' <em>' + (diff > 0 ? '+' : '') + diff + '%</em>' : '') + '</b></div><div class="ux-bt"><i style="width:' + Math.max(3, b[1] / max * 100) + '%"></i></div></div>';
        }).join('') + '</div><div class="list-note ux-left">Cluster figure = total price ÷ total BUA of its sales in the 6 months to ' + dstr(latest) + '. % is against that figure.</div>';
      }
    }
    h += '<div class="ux-acts"><button class="btn btn-solid" onclick="uxVal()">Valuation PDF</button>' +
      '<button class="btn btn-line" onclick="dlNew(UNIT_CUR())">Start Deal</button></div><div id="uxVal"></div>';
    return h;
  }
  window.UNIT_CUR = function () { return UNIT; };
  function kv(k, v) { return '<div class="kv"><span>' + k + '</span><span>' + v + '</span></div>'; }

  /* ---------- One-tap valuation: latest same-cluster, same-size sales ---------- */
  function sizeComps(S, u, max) {
    var rows = salesRows(S, u.cl), latest = latestOf(S), b = u.bua, bedsN = num(u.beds);
    var near = function (s, pct) { return b && s.bua && Math.abs(s.bua / b - 1) <= pct; };
    var steps = [
      ['same cluster, same size (BUA within 5%), last 6 months', function (s) { return near(s, 0.05) && s.date >= monthsBack(latest, 6); }],
      ['same cluster, similar size (BUA within 10%), last 6 months', function (s) { return near(s, 0.10) && s.date >= monthsBack(latest, 6); }],
      ['same cluster, similar size (BUA within 10%), last 12 months', function (s) { return near(s, 0.10) && s.date >= monthsBack(latest, 12); }],
      ['same cluster, similar size (BUA within 10%)', function (s) { return near(s, 0.10); }]
    ];
    if (bedsN) steps.splice(2, 0, ['same cluster and bedrooms, last 6 months', function (s) { return s.beds === bedsN && s.date >= monthsBack(latest, 6); }]);
    for (var i = 0; i < steps.length; i++) {
      var c = rows.filter(steps[i][1]);
      if (c.length >= 3) return { comps: c.slice(0, max), basis: steps[i][0], latest: latest };
    }
    return window.OasisValuation.pickComps(S, { cluster: u.cl, beds: u.beds, bua: u.bua }, max);
  }
  function unitFor(u) {
    var g = groupOf(u.row);
    if (g) return unitOf(g);
    return { cluster: u.cl, unit: u.u, beds: u.beds, style: u.sy, position: u.po, view: u.vw, bua: u.bua, plot: u.plot };
  }
  var VAL = null;
  window.uxVal = function () {
    var u = UNIT, box = $('uxVal'); if (!u) return;
    if (box.innerHTML) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="val-box"><div class="val-sum">Loading the latest sales…</div></div>';
    valData().then(function (d) {
      var V = window.OasisValuation, unit = unitFor(u), pc = sizeComps(d.sales, u, 6), sg = V.suggest(pc.comps, u.bua), mk = V.snapshot(d.sales, u.cl, d.construction);
      VAL = { u: u, unit: unit, pc: pc, mk: mk, d: d, file: null };
      box.innerHTML = '<div class="val-box">' +
        '<div class="val-sum"><b>' + pc.comps.length + '</b> sales (' + esc(pc.basis) + ')' + (sg.psf ? ' · median <b>AED ' + V.fmt(sg.psf) + '</b> per sq ft' : '') +
        '<br>Suggested: <b>' + V.mil(sg.low) + ' – ' + V.mil(sg.high).replace('AED ', '') + '</b></div>' +
        '<div class="ux-comps">' + pc.comps.map(function (s) { return '<div>' + dstr(s.date) + ' · ' + mil(s.price) + ' · ' + int(s.bua) + ' sq ft' + (s.beds ? ' · ' + s.beds + ' bed' : '') + '</div>'; }).join('') + '</div>' +
        '<div class="val-grid"><div><label>Low (AED)</label><input id="uxLo" value="' + (sg.low / 1e6).toFixed(2) + 'M"></div>' +
        '<div><label>High (AED)</label><input id="uxHi" value="' + (sg.high / 1e6).toFixed(2) + 'M"></div></div>' +
        '<label class="fl">Villa highlights (edit if needed)</label><textarea id="uxNote">' + esc(V.autoNote(unit, pc.comps, mk)) + '</textarea>' +
        '<button class="btn btn-solid" id="uxVb" onclick="uxMake()">Create PDF</button><div id="uxVo"></div></div>';
    }).catch(function (e) { box.innerHTML = '<div class="val-box"><div class="val-sum">Could not load the sales: ' + errTxt(e) + '</div></div>'; });
  };
  window.uxMake = function () {
    var v = VAL; if (!v) return;
    var lo = parseAED($('uxLo').value), hi = parseAED($('uxHi').value);
    if (!lo || !hi || hi < lo) { toast('Check the Low and High values'); return; }
    if (!window.jspdf) { toast('PDF engine still loading, try again in a second'); return; }
    var btn = $('uxVb'); btn.disabled = true; btn.textContent = 'Creating…';
    try {
      var J = window.OasisValuation.build(window.jspdf.jsPDF, v.d.assets, {
        owner: v.u.n || '', unit: v.unit, low: lo, high: hi, comps: v.pc.comps, basis: v.pc.basis, market: v.mk, note: $('uxNote').value.trim() });
      var b64 = J.output('datauristring').split(',')[1];
      var name = 'Valuation - ' + v.u.cl + ' ' + villaWord(v.u.cl) + ' ' + v.u.u + ' - ' + new Date().toISOString().slice(0, 10) + '.pdf';
      run('saveValuationPdf', [b64, name, v.u.row]).then(function (saved) {
        btn.disabled = false; btn.textContent = 'Create Again'; v.file = { name: name, b64: b64 };
        var g = groupOf(v.u.row);
        $('uxVo').innerHTML = '<div class="val-done"><a class="pri" href="' + esc(saved.url) + '" target="_blank">Open PDF</a>' +
          (g && g.p ? '<a onclick="uxSend(\'wa\')">WhatsApp</a>' : '<a style="opacity:.4">No WA</a>') +
          (g && g.e ? '<a onclick="uxSend(\'em\')">Email</a>' : '<a style="opacity:.4">No Email</a>') + '</div>' +
          '<div class="list-note" style="margin-top:8px">Saved in Google Drive → Valuation Reports. Nothing is sent until you press WhatsApp or Email and send it yourself.</div>';
        toast('✓ Valuation report created');
      }).catch(function (e) { btn.disabled = false; btn.textContent = 'Create PDF'; toast('Report not created: ' + ((e && e.message) || e)); });
    } catch (e) { btn.disabled = false; btn.textContent = 'Create PDF'; toast('Report not created: ' + (e.message || e)); }
  };
  window.uxSend = function (ch) {
    var v = VAL, g = v && groupOf(v.u.row); if (!v || !v.file || !g || (ch === 'wa' ? !g.p : !g.e)) return;
    var where = villaWord(v.u.cl).toLowerCase() + ' ' + v.u.u + ' in ' + v.u.cl;
    if (ch === 'wa') msgPreview({ ch: 'wa', title: 'Valuation report · WhatsApp', to: g.n + ' · +' + g.p, phone: g.p, file: v.file,
      body: 'Hi ' + (g.f || 'there') + ', this is Baraa, The Oasis Specialist.\nPlease find attached a valuation report I prepared for ' + where + '.\n\nHappy to talk it through anytime.\n\nThanks,\nBaraa' });
    else msgPreview({ ch: 'em', title: 'Valuation report · Email', to: g.n + ' · ' + g.e, email: g.e, file: v.file,
      subject: 'Valuation Report: ' + villaWord(v.u.cl) + ' ' + v.u.u + ' in ' + v.u.cl,
      body: 'Dear ' + (g.f || 'Sir or Madam') + ',\n\nPlease find attached the valuation report for ' + where + '.\n\nI would be happy to talk it through at your convenience.\n\n' + ((T && T.emailSignoff) || 'Best regards,\nBaraa') });
  };

  /* ---------- Deals ---------- */
  var STEPS = [
    ['Offer', [['price', 'Price agreed by buyer and seller'], ['forma', 'Form A signed (seller listing)'], ['formb', 'Form B signed (buyer)']]],
    ['Form F', [['formf', 'Form F (MOU) signed by buyer and seller'], ['deposit', '10% deposit cheque received'], ['ids', 'Passports / IDs and title deed or Oqood copies']]],
    ['Emaar NOC', [['nocapp', 'NOC applied for with Emaar'], ['sc', 'Service charges cleared'], ['dues', 'Outstanding Emaar payments checked'], ['noc', 'NOC issued']]],
    ['Transfer', [['trustee', 'Trustee office appointment booked'], ['cheques', 'Manager\'s cheques ready'], ['transfer', 'Transfer done'], ['deed', 'New title deed or Oqood issued'], ['comm', 'Commission received']]]
  ];
  var ALLK = []; STEPS.forEach(function (s) { s[1].forEach(function (i) { ALLK.push(i[0]); }); });
  function stageOf(ck) {
    for (var i = 0; i < STEPS.length; i++) if (STEPS[i][1].some(function (it) { return !ck[it[0]]; })) return STEPS[i][0];
    return 'Done';
  }
  function doneN(ck) { return ALLK.filter(function (k) { return ck[k]; }).length; }
  var showClosed = false;
  function drawDeals() {
    var v = $('dealView');
    if (DEAL) { drawDeal(); return; }
    v.innerHTML = '<div class="ux-row"><button class="btn btn-solid" onclick="dlNew()">New Deal</button></div><div id="dlList"><div class="state">Loading…</div></div>';
    run('getDeals').then(function (l) { DEALS = l || []; listDeals(); })
      .catch(function (e) { $('dlList').innerHTML = '<div class="state">Could not load the deals: ' + errTxt(e) + '</div>'; });
  }
  function listDeals() {
    var box = $('dlList'); if (!box) return;
    var open = DEALS.filter(function (d) { return !d.closed; }), closed = DEALS.filter(function (d) { return d.closed; });
    var card = function (d) {
      var n = doneN(d.ck);
      return '<div class="dl-card" onclick="dlOpen(\'' + d.id + '\')"><div><b>' + esc(d.cl) + ' · ' + villaWord(d.cl) + ' ' + esc(d.u) + '</b><span>' +
        esc([d.buyer ? 'Buyer ' + d.buyer : '', d.price ? mil(d.price) : ''].filter(Boolean).join(' · ') || 'No buyer yet') + '</span></div>' +
        '<div class="dl-st"><b>' + esc(stageOf(d.ck)) + '</b><span>' + n + ' of ' + ALLK.length + '</span><div class="ux-bt"><i style="width:' + (n / ALLK.length * 100) + '%"></i></div></div></div>';
    };
    box.innerHTML = (open.length ? open.map(card).join('') : '<div class="state"><b>No open deals</b>Start one here or from a villa on the Unit page.</div>') +
      (closed.length ? '<div class="list-note"><a onclick="dlClosed()">' + (showClosed ? 'Hide' : 'Show') + ' ' + closed.length + ' closed</a></div>' + (showClosed ? closed.map(card).join('') : '') : '');
  }
  window.dlClosed = function () { showClosed = !showClosed; listDeals(); };
  window.dlNew = function (u) {
    if (mode !== 'deal') { DEAL = null; tab('deal'); }
    ready().then(function () {
      var o = '<option value="">Cluster</option>' + clusters().map(function (c) { return '<option' + (u && u.cl === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
      $('dealView').innerHTML = '<div class="ux-card"><div class="eye">New Deal</div>' +
        '<div class="ux-find" style="margin-top:10px"><select id="dlCl">' + o + '</select><input id="dlU" placeholder="Villa no." inputmode="numeric" value="' + esc(u ? u.u : '') + '"></div>' +
        '<div class="ux-two"><input id="dlBuyer" placeholder="Buyer name"><input id="dlPrice" placeholder="Price, e.g. 12.5M"></div>' +
        '<input id="dlSeller" class="ux-in" placeholder="Seller (filled from the tracker if empty)" value="' + esc(u ? u.n || '' : '') + '">' +
        '<div class="ux-acts"><button class="btn btn-line" onclick="dlBack()">Cancel</button><button class="btn btn-solid" id="dlMk" onclick="dlCreate()">Create Deal</button></div>' +
        '<div class="list-note ux-left">A folder for the documents is made in Google Drive → Oasis Deals.</div></div>';
    });
  };
  window.dlCreate = function () {
    var cl = $('dlCl').value, uq = $('dlU').value.trim(), u = findUnit(cl, uq);
    if (!u) { toast(cl && uq ? cl + ' ' + uq + ' is not in the tracker' : 'Pick the cluster and villa'); return; }
    var btn = $('dlMk'); btn.disabled = true; btn.textContent = 'Creating…';
    run('saveDeal', [{ cl: u.cl, u: u.u, row: u.row, buyer: $('dlBuyer').value.trim(), seller: $('dlSeller').value.trim() || u.n || '',
      price: parseAED($('dlPrice').value) || '', stage: 'Offer' }]).then(function (d) {
      (DEALS = DEALS || []).unshift(d); DEAL = d; drawDeal(); toast('✓ Deal created');
    }).catch(function (e) { btn.disabled = false; btn.textContent = 'Create Deal'; toast('Not created: ' + ((e && e.message) || e)); });
  };
  window.dlBack = function () { DEAL = null; drawDeals(); };
  window.dlOpen = function (id) { DEAL = (DEALS || []).filter(function (d) { return d.id === id; })[0] || null; drawDeal(); };
  function drawDeal() {
    var d = DEAL, v = $('dealView'); if (!d) return drawDeals();
    var h = '<div class="ux-row"><button class="btn btn-line ux-back" onclick="dlBack()">‹ All Deals</button></div>' +
      '<div class="ux-card"><div class="ux-head"><div><div class="eye">' + esc(d.cl) + '</div><h3>' + villaWord(d.cl) + ' ' + esc(d.u) + '</h3></div>' +
      '<span class="ux-tag">' + esc(d.closed ? 'Closed' : stageOf(d.ck)) + '</span></div>' +
      '<div class="ux-two"><div><label class="ux-l">Buyer</label><input id="dlB" value="' + esc(d.buyer) + '"></div><div><label class="ux-l">Seller</label><input id="dlS" value="' + esc(d.seller) + '"></div></div>' +
      '<label class="ux-l">Price</label><input id="dlP" class="ux-in" value="' + esc(d.price ? (d.price / 1e6).toFixed(3).replace(/\.?0+$/, '') + 'M' : '') + '">' +
      '<label class="ux-l">Notes</label><textarea id="dlN" class="ux-ta">' + esc(d.notes) + '</textarea>' +
      '<button class="btn btn-line" onclick="dlSave()">Save Details</button></div>';
    STEPS.forEach(function (s, i) {
      var n = s[1].filter(function (it) { return d.ck[it[0]]; }).length;
      h += '<div class="dl-step"><div class="dl-sh"><span class="dl-num' + (n === s[1].length ? ' ok' : '') + '">' + (i + 1) + '</span><b>' + s[0] + '</b><em>' + n + '/' + s[1].length + '</em></div>' +
        s[1].map(function (it) {
          var on = d.ck[it[0]];
          return '<label class="dl-it' + (on ? ' on' : '') + '"><input type="checkbox"' + (on ? ' checked' : '') + ' onchange="dlTick(\'' + it[0] + '\',this.checked)"><span>' + esc(it[1]) + '</span>' +
            (on ? '<em>' + esc(dstr(on)) + '</em>' : '') + '</label>';
        }).join('') + '</div>';
    });
    h += '<div class="eye ux-sec">Documents</div><div id="dlFiles"><div class="list-note ux-left">Loading…</div></div>' +
      '<label class="btn btn-solid ux-up">Add Documents<input type="file" multiple onchange="dlUp(this)" hidden></label>' +
      (d.folder ? '<a class="ux-link" href="https://drive.google.com/drive/folders/' + encodeURIComponent(d.folder) + '" target="_blank">Open the folder in Google Drive</a>' : '') +
      '<div class="ux-acts"><button class="btn btn-line" onclick="dlClose(' + (d.closed ? 'false' : 'true') + ')">' + (d.closed ? 'Reopen Deal' : 'Close Deal') + '</button>' +
      '<button class="btn btn-line" onclick="uxOpen(\'' + esc(d.cl).replace(/'/g, "\\'") + '\',\'' + esc(d.u).replace(/'/g, "\\'") + '\')">Open Unit</button></div>';
    v.innerHTML = h;
    run('getDealFiles', [d.id]).then(drawFiles).catch(function (e) { if ($('dlFiles')) $('dlFiles').innerHTML = '<div class="list-note ux-left">Could not list the documents: ' + errTxt(e) + '</div>'; });
  }
  function drawFiles(l) {
    var b = $('dlFiles'); if (!b) return;
    b.innerHTML = l && l.length ? '<div class="dl-files">' + l.map(function (f) {
      return '<a href="' + esc(f.url) + '" target="_blank"><span class="ic">' + esc((f.name.split('.').pop() || 'doc').slice(0, 4).toUpperCase()) + '</span><span>' + esc(f.name) + '</span><em>' + esc(f.date) + '</em></a>';
    }).join('') + '</div>' : '<div class="list-note ux-left">No documents yet.</div>';
  }
  function replaceDeal(nd) { DEAL = nd; DEALS = (DEALS || []).map(function (x) { return x.id === nd.id ? nd : x; }); }
  window.dlTick = function (k, on) {
    var d = DEAL; if (!d) return;
    var ck = JSON.parse(JSON.stringify(d.ck)); if (on) ck[k] = new Date().toISOString().slice(0, 10); else delete ck[k];
    var keep = { b: $('dlB').value, s: $('dlS').value, p: $('dlP').value, n: $('dlN').value };
    d.ck = ck; drawDeal(); $('dlB').value = keep.b; $('dlS').value = keep.s; $('dlP').value = keep.p; $('dlN').value = keep.n;
    run('setDealItem', [d.id, k, on, stageOf(ck)]).then(function (nd) { if (DEAL && DEAL.id === nd.id) DEAL.ck = nd.ck; replaceDealQuiet(nd); })
      .catch(function (e) { toast('Not saved: ' + ((e && e.message) || e)); });
  };
  function replaceDealQuiet(nd) { DEALS = (DEALS || []).map(function (x) { return x.id === nd.id ? nd : x; }); if (DEAL && DEAL.id === nd.id) DEAL = nd; }
  window.dlSave = function () {
    var d = DEAL; if (!d) return;
    run('saveDeal', [{ id: d.id, buyer: $('dlB').value.trim(), seller: $('dlS').value.trim(), price: parseAED($('dlP').value) || '', notes: $('dlN').value.trim() }])
      .then(function (nd) { replaceDeal(nd); toast('✓ Saved'); drawDeal(); })
      .catch(function (e) { toast('Not saved: ' + ((e && e.message) || e)); });
  };
  window.dlClose = function (close) {
    var d = DEAL; if (!d) return;
    run('saveDeal', [{ id: d.id, closed: close }]).then(function (nd) { replaceDeal(nd); toast(close ? 'Deal closed' : 'Deal reopened'); drawDeal(); })
      .catch(function (e) { toast('Not saved: ' + ((e && e.message) || e)); });
  };
  window.dlUp = function (inp) {
    var d = DEAL, files = [].slice.call(inp.files || []); inp.value = ''; if (!d || !files.length) return;
    var big = files.filter(function (f) { return f.size > 20 * 1024 * 1024; });
    if (big.length) { toast(big[0].name + ' is over 20 MB'); return; }
    var left = files.length; toast('Uploading ' + left + ' file' + (left > 1 ? 's' : '') + '…');
    files.forEach(function (f) {
      var r = new FileReader();
      r.onload = function () {
        run('uploadDealFile', [d.id, f.name, f.type || 'application/octet-stream', String(r.result).split(',')[1]]).then(function () {
          if (--left === 0) { toast('✓ Uploaded'); run('getDealFiles', [d.id]).then(drawFiles); }
        }).catch(function (e) { left--; toast('Not uploaded: ' + f.name + ' · ' + ((e && e.message) || e)); });
      };
      r.readAsDataURL(f);
    });
  };

  /* ---------- Sales feed ---------- */
  function drawFeed() {
    var v = $('feedView');
    v.innerHTML = '<div class="ux-row"><span class="eye">Sales since</span><select id="fdDays" onchange="fdLoad(+this.value)">' +
      [[30, '30 days'], [60, '60 days'], [120, '4 months'], [365, '12 months'], [730, '2 years']].map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === feedDays ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
      '</select></div><div id="fdOut"><div class="state">Checking the latest sales against the tracker…</div></div>';
    fdLoad(feedDays);
  }
  window.fdLoad = function (days) {
    feedDays = days || feedDays;
    run('getSalesFeed', [feedDays]).then(function (f) { FEED = f; fdDraw(); })
      .catch(function (e) { if ($('fdOut')) $('fdOut').innerHTML = '<div class="state">Could not load the sales: ' + errTxt(e) + '</div>'; });
  };
  function line(x, extra) {
    return '<div class="fd-t"><b>' + esc(x.cl) + (x.u ? ' · ' + villaWord(x.cl) + ' ' + esc(x.u) : '') + '</b><span>' + mil(x.price) + ' · ' + dstr(x.date) + ' · ' +
      (x.resale ? 'Resale' : 'Emaar sale') + ' · ' + int(x.bua) + ' sq ft BUA</span>' + (extra || '') + '</div>';
  }
  function listedTxt(x) { return x.listed ? '<span class="fd-flag">Listed villa sold' + (x.st ? ' · status ' + esc(x.st) : '') + (x.ask ? ' · asking ' + esc(askShow(x.ask)) : '') + '</span>' : ''; }
  function fdDraw() {
    var f = FEED, b = $('fdOut'); if (!f || !b) return;
    var h = '<div class="list-note ux-left">From Dubai Land Department records, as published by Property Finder, in the sales file on baraanoura.com. Newest sale in the file: <b>' +
      dstr(f.latest) + '</b>. A sale is placed on a villa only when it is the one villa in its cluster with that plot and BUA.</div>';
    h += '<div class="fd-kpis"><div><b>' + f.write.length + '</b><span>Ready to add</span></div><div><b>' + f.have + '</b><span>Already in</span></div><div><b>' +
      (f.many.length + f.none.length + f.check.length + f.newer.length) + '</b><span>Not placed</span></div></div>';
    h += '<div class="eye ux-sec">Ready to Add (' + f.write.length + ')</div>';
    if (!f.write.length) h += '<div class="list-note ux-left">Nothing new to add. Every sale since ' + dstr(f.since) + ' that can be placed on one villa is already in the tracker.</div>';
    else {
      h += f.write.map(function (x, i) {
        return '<div class="fd-r"><label class="fd-c"><input type="checkbox" id="fdW' + i + '" checked></label>' + line(x,
          '<span class="fd-now">Tracker now: ' + esc(x.rpRaw ? askTxt(x.rpRaw) + (x.td ? ' on ' + dstr(x.td) : '') : 'no resale') + '</span>' + listedTxt(x) +
          (x.listed && /^(sale|distress)$/i.test(x.st) ? '<label class="fd-sold"><input type="checkbox" id="fdS' + i + '" checked> Set status to Sold</label>' : '')) + '</div>';
      }).join('') +
      '<div class="list-note ux-left">Writes Resale Price, Transaction Date and a line in Listing/Notes for each ticked villa. Nothing is sent to anyone.</div>' +
      '<button class="btn btn-solid" id="fdGo" onclick="fdWrite()">Write Ticked Sales to the Tracker</button>';
    }
    var sec = function (title, arr, fn, note) {
      if (!arr.length) return '';
      return '<details class="fd-sec"><summary>' + title + ' (' + arr.length + ')</summary>' + (note ? '<div class="list-note ux-left">' + note + '</div>' : '') +
        arr.slice(0, 60).map(function (x) { return '<div class="fd-r">' + line(x, fn ? fn(x) : '') + '</div>'; }).join('') + '</details>';
    };
    h += sec('Check by Hand', f.check, function (x) { return '<span class="fd-now">' + esc(x.why || '') + ': ' + esc(x.rpRaw) + '</span>' + listedTxt(x); });
    h += sec('Tracker Has a Later Sale', f.newer, function (x) { return '<span class="fd-now">Tracker: ' + esc(askTxt(x.rpRaw)) + ' on ' + dstr(x.td) + '</span>'; });
    h += sec('Several Villas Fit', f.many, function (x) { return '<span class="fd-now">Same plot and BUA: ' + esc(villaWord(x.cl).toLowerCase()) + 's ' + esc((x.units || []).join(', ')) + '</span>'; },
      'These villas share the exact plot and BUA, so the records cannot say which one sold.');
    h += sec('Emaar First Sales', f.dev, function (x) { return listedTxt(x); }, 'Sales by Emaar, shown for information only.');
    h += sec('No Villa With That Size', f.none, null, 'No villa in the tracker has this plot and BUA.');
    h += '<label class="fd-auto"><input type="checkbox"' + (f.auto ? ' checked' : '') + ' onchange="fdAuto(this)"> Add new resales by myself every morning (only ones placed on exactly one villa)</label>';
    b.innerHTML = h;
  }
  window.fdWrite = function () {
    var f = FEED, btn = $('fdGo'); if (!f) return;
    var items = f.write.map(function (x, i) {
      if (!$('fdW' + i).checked) return null;
      return { row: x.row, cl: x.cl, trackerCl: x.trackerCl, u: x.u, price: x.price, date: x.date, markSold: !!($('fdS' + i) && $('fdS' + i).checked) };
    }).filter(Boolean);
    if (!items.length) { toast('Nothing ticked'); return; }
    if (!btn.dataset.sure) { btn.dataset.sure = '1'; btn.textContent = 'Tap again to write ' + items.length + ' sale' + (items.length > 1 ? 's' : ''); setTimeout(function () { if (btn) { delete btn.dataset.sure; btn.textContent = 'Write Ticked Sales to the Tracker'; } }, 6000); return; }
    btn.disabled = true; btn.textContent = 'Writing…';
    run('applySalesFeed', [items]).then(function (r) {
      toast('✓ ' + r.written.length + ' written' + (r.skipped.length ? ', ' + r.skipped.length + ' skipped (changed in the tracker)' : ''));
      UB = null; UBload = null; fdLoad(feedDays);
      if (typeof loadAll === 'function') try { loadAll(true, true); } catch (e) {}
    }).catch(function (e) { btn.disabled = false; btn.textContent = 'Write Ticked Sales to the Tracker'; toast('Not written: ' + ((e && e.message) || e)); });
  };
  window.fdAuto = function (el) {
    run('setSalesFeedAuto', [el.checked]).then(function (on) { toast(on ? 'New resales will be added every morning' : 'Daily adding is off'); if (FEED) FEED.auto = on; })
      .catch(function (e) { el.checked = !el.checked; toast('Not changed: ' + ((e && e.message) || e)); });
  };

  setup();
})();
