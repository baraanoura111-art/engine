/* =====================================================================
 * Map — the cluster maps from baraanoura.com's interactive map, with the
 * villas that are for sale (tracker Status "Sale" or "Distress") pinned on them.
 * Positions: mapdata.js (copied from the website). Images load from the website.
 * Uses the main script's helpers ($, esc, G, GD, askTxt, opAskTxt, openOwner) and uxOpen from units.js.
 * ===================================================================== */
/* Asking prices in the tracker are often text ("6% below OP", "OP+DLD", "5% premium", "17M +").
 * askValue gives a number only when the text clearly says one, askShow gives words to show. */
window.askValue = function (v, op) {
  if (typeof v === 'number') return v;
  var t = String(v || '').trim(); if (!t) return 0;
  var k = opAsk(t), o = askNum(op), m;
  if (k) {
    if (!o) return 0;
    if (k === 'OP' || k === 'OP + DLD') return o;
    if ((m = k.match(/^OP ([+-])([\d.]+)%$/))) return o * (1 + (m[1] === '-' ? -1 : 1) * parseFloat(m[2]) / 100);
    if ((m = k.match(/^([\d.]+)% (below|above) OP$/))) return o * (1 + (m[2] === 'below' ? -1 : 1) * parseFloat(m[1]) / 100);
    return 0;
  }
  var s = t.replace(/\(.*?\)/g, '').trim();
  return /^(aed)?\s*[\d.,]+\s*(m|mn|k)?\s*\+?$/i.test(s) ? askNum(s.replace(/\+$/, '')) : 0;
};
window.askShow = function (v, op) {
  var t = String(v == null ? '' : v).trim(); if (!t) return '';
  var a = opAsk(t) ? opAskTxt(t, op) : ''; if (a) return a;
  var n = askValue(t, op); return n ? askTxt(String(n)) + (/\+\s*$/.test(t) ? '+' : '') : t;
};
(function () {
  var IMG = 'https://baraanoura.com/images/maps/v_';
  var MAPS = [['cm_p1', 'Palmiera 1'], ['cm_p2', 'Palmiera 2'], ['cm_p3', 'Palmiera 3'], ['cm_pc', 'Palmiera Collective'],
    ['cm_mirage', 'Mirage'], ['cm_lavita', 'Lavita'], ['cm_mareva', 'Mareva'], ['cm_mareva2', 'Mareva 2'],
    ['cm_tierra', 'Address Villas Tierra'], ['cm_ostra', 'Palace Villas Ostra']];
  var ZOOMS = [1, 1.5, 2.25, 3.4, 5];
  var cur = null, zi = null, show = { sale: true, distress: true, all: false }, sel = null, AV = [], ALL = [];
  var PK = [], pickMode = false, SL = null, FL = { b: [], sy: [], o: [] }, fOpen = false;   // shortlist: picked villa keys (in order), select mode, the made PDF
  try { var s = JSON.parse(localStorage.getItem('mpPrefs') || '{}'); if (s.cur) cur = s.cur; if (s.show) show = s.show; if (s.fl) FL = s.fl; } catch (e) {}
  function save() { try { localStorage.setItem('mpPrefs', JSON.stringify({ cur: cur, show: show, fl: FL })); } catch (e) {} }

  function key(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\b(villas?|the|address|palace)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  var IDOF = {}; MAPS.forEach(function (m) { IDOF[key(m[1])] = m[0]; });
  function kind(st) { st = String(st || '').toLowerCase(); return /distress/.test(st) ? 'distress' : /\bsale\b/.test(st) ? 'sale' : ''; }
  function mil(v) { return v ? 'AED ' + (Math.round(v / 1e4) / 100) + 'M' : ''; }
  function int(n) { n = parseFloat(String(n || '').replace(/[^0-9.]/g, '')); return n ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''; }
  function askOf(g) { return askShow(g.ask, g.rows[0].op); }
  function askShort(g) { var n = askValue(g.ask, g.rows[0].op); return n ? mil(n) : String(g.ask || '').trim().slice(0, 22); }
  function askVal(g) { return askValue(g.ask, g.rows[0].op); }

  // every tracker villa, with its map and status
  function fv(v) { return String(v == null ? '' : v).trim().replace(/\s+/g, ' '); }
  function fit(x) { return ['b', 'sy', 'o'].every(function (k) { return !FL[k].length || FL[k].indexOf(x.f[k]) !== -1; }); }
  function vals(k) {
    var a = uniq(ALL.filter(function (x) { return x.id === cur && x.f[k]; }).map(function (x) { return x.f[k]; }));
    FL[k].forEach(function (v) { if (a.indexOf(v) === -1) a.push(v); });
    return a.sort(function (p, q) { var n = parseFloat(p) - parseFloat(q); return isNaN(n) || !n ? p.localeCompare(q) : n; });
  }
  function fChips(k, label) {
    var a = vals(k); if (!a.length) return '';
    return '<div class="mp-fg"><div class="mp-fl">' + label + '</div><div class="mp-fc">' + a.map(function (v) {
      return '<button class="mp-f' + (FL[k].indexOf(v) !== -1 ? ' on' : '') + '" onclick="mpFl(\'' + k + '\',\'' + esc(v).replace(/'/g, "\\'") + '\')">' + esc(v) + '</button>';
    }).join('') + '</div></div>';
  }
  function units() {
    return (G || []).concat(GD || []).map(function (g) {
      var o = g.rows[0], id = IDOF[key(o.cl)] || '', P = id && window.OASIS_MAPPOS && OASIS_MAPPOS[id];
      return { g: g, o: o, cl: o.cl, u: String(o.u), id: id, k: kind(g.st), pos: P ? P.u[String(o.u)] || null : null,
        f: { b: fv(o.b), sy: fv(o.sy), o: fv(o.o) } };
    });
  }

  window.mpDraw = function () {
    var v = $('mapView'); if (!v) return;
    if (!O || !O.length) { v.innerHTML = '<div class="list-note">Loading the tracker…</div>'; return; }
    var old = $('mpStage'), keep = old && old.getAttribute('data-id') === cur ? [old.scrollLeft, old.scrollTop] : null;
    ALL = units();
    var cnt = {}; ALL.forEach(function (x) { if (x.k && fit(x)) { cnt[x.id || 'none'] = cnt[x.id || 'none'] || { sale: 0, distress: 0 }; cnt[x.id || 'none'][x.k]++; } });
    if (!cur) { var best = MAPS.slice().sort(function (a, b) { return tot(b[0]) - tot(a[0]); })[0]; cur = best[0]; }
    function tot(id) { var c = cnt[id]; return c ? c.sale + c.distress : 0; }
    var nS = 0, nD = 0; ALL.forEach(function (x) { if (x.k === 'sale') nS++; else if (x.k === 'distress') nD++; });
    var noMap = ALL.filter(function (x) { return x.k && !x.id; });
    var name = MAPS.filter(function (m) { return m[0] === cur; })[0][1];
    v.innerHTML =
      '<div class="mp-sum"><b>' + (nS + nD) + '</b> villas for sale in the tracker · ' + nS + ' Sale · ' + nD + ' Distress</div>' +
      '<div class="mp-fx' + (fOpen ? ' open' : '') + '"><button class="mp-fh" onclick="mpFOpen()"><span class="mp-fhl">Filter</span><span class="mp-fhs">' +
        esc([name].concat(FL.b.length ? [FL.b.join(', ') + ' BR'] : [], FL.sy, FL.o).join(' · ')) + '</span><i>' + (fOpen ? '−' : '+') + '</i></button>' +
      (fOpen ? '<div class="mp-fp"><div class="mp-fg"><div class="mp-fl">Cluster</div><div class="mp-fc">' + MAPS.map(function (m) {
          var c = cnt[m[0]], n = c ? c.sale + c.distress : 0;
          return '<button class="mp-f' + (m[0] === cur ? ' on' : '') + (n ? '' : ' none') + '" onclick="mpCl(\'' + m[0] + '\')">' + esc(m[1]) + ' · ' + n + '</button>';
        }).join('') + '</div></div>' + fChips('b', 'Beds') + fChips('sy', 'Style') + fChips('o', 'Orientation') +
        (FL.b.length || FL.sy.length || FL.o.length ? '<a class="ux-link mp-fclr" onclick="mpFClear()">Clear filters</a>' : '') + '</div>' : '') + '</div>' +
      (noMap.length ? '<div class="mp-note">' + noMap.length + ' for sale in clusters with no map yet (' + esc(uniq(noMap.map(function (x) { return x.cl; })).join(', ')) + '). They are in the list below the map.</div>' : '') +
      '<div class="mp-bar"><div class="mp-flt">' +
        chip('sale', 'Sale', cnt[cur] ? cnt[cur].sale : 0) + chip('distress', 'Distress', cnt[cur] ? cnt[cur].distress : 0) +
        '<button class="mp-f' + (show.all ? ' on' : '') + '" onclick="mpShow(\'all\')">All villas</button>' +
        '<button class="mp-f mp-sel' + (pickMode ? ' on' : '') + '" onclick="mpSelMode()">' + (pickMode ? '✓ Selecting' : 'Select for shortlist') + '</button></div>' +
        '<div class="mp-z"><button onclick="mpZoom(-1)" aria-label="Zoom out">−</button><button onclick="mpZoom(0)">Fit</button><button onclick="mpZoom(1)" aria-label="Zoom in">+</button></div></div>' +
      '<div class="mp-stage" id="mpStage" data-id="' + cur + '"><div class="mp-in" id="mpIn"><img id="mpImg" alt="' + esc(name) + ' map" width="' + OASIS_MAPPOS[cur].w + '" height="' + OASIS_MAPPOS[cur].h + '" src="' + IMG + cur + '.jpg" onerror="mpImgErr()"><div id="mpPins"></div></div></div>' +
      (pickMode ? '<div class="mp-note">Tap villas on the map or tick them in the list to add them to a shortlist (up to 8).</div>' : '') +
      '<div id="mpCard"></div><div id="mpList"></div><div id="mpSL"></div>';
    if (zi === null) zi = $('mpStage').clientWidth < 600 ? 2 : 0;
    setZoom(zi, true); if (keep) { $('mpStage').scrollLeft = keep[0]; $('mpStage').scrollTop = keep[1]; }
    pins(); list(); card(); slBar(); drag();
  };
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
  function chip(k, t, n) { return '<button class="mp-f ' + k + (show[k] ? ' on' : '') + '" onclick="mpShow(\'' + k + '\')"><span class="mp-dot ' + k + '"></span>' + t + ' · ' + n + '</button>'; }

  function visible(x) { return x.id === cur && x.pos && fit(x) && ((x.k && show[x.k]) || show.all); }
  function pins() {
    var P = OASIS_MAPPOS[cur], box = $('mpPins'); if (!P || !box) return;
    AV = ALL.filter(visible).sort(function (a, b) { return (a.k ? 1 : 0) - (b.k ? 1 : 0); });   // for-sale pins on top
    box.innerHTML = AV.map(function (x, i) {
      var l = (x.pos[0] / P.w * 100).toFixed(3), t = (x.pos[1] / P.h * 100).toFixed(3);
      var pk = picked(x) ? ' pk' : '';
      if (!x.k || !show[x.k]) return '<span class="mp-p dim' + pk + '" style="left:' + l + '%;top:' + t + '%" onclick="mpPick(' + i + ')" title="Villa ' + esc(x.u) + '"></span>';
      return '<button class="mp-p ' + x.k + pk + (sel && sel.g === x.g ? ' sel' : '') + '" style="left:' + l + '%;top:' + t + '%" onclick="mpPick(' + i + ')">' + esc(x.u) + '</button>';
    }).join('');
  }
  function list() {
    var box = $('mpList'); if (!box) return;
    var L = ALL.filter(function (x) { return x.k && show[x.k] && x.id === cur && fit(x); })
      .sort(function (a, b) { return (askVal(a.g) || 9e12) - (askVal(b.g) || 9e12); });
    var other = ALL.filter(function (x) { return x.k && !x.id && show[x.k] && fit(x); });
    var row = function (x) {
      return '<div class="mp-r' + (sel && sel.g === x.g ? ' on' : '') + '" onclick="mpGo(\'' + esc(x.g.key) + '\')">' +
        '<label class="mp-tick" onclick="event.stopPropagation()"><input type="checkbox"' + (picked(x) ? ' checked' : '') + ' onchange="mpTick(\'' + esc(x.g.key) + '\',this)" aria-label="Add to shortlist"></label>' +
        '<span class="mp-dot ' + x.k + '"></span>' +
        '<div class="mp-rm"><b>' + (x.id ? '' : esc(x.cl) + ' · ') + (/lavita/i.test(x.cl) ? 'Mansion ' : 'Villa ') + esc(x.u) + '</b><span>' + esc([x.g.st, x.g.n].filter(Boolean).join(' · ')) + (x.pos || !x.id ? '' : ' · not on the map') + '</span></div>' +
        '<span class="mp-ra">' + (esc(askShort(x.g)) || '<i>No asking</i>') + '</span></div>';
    };
    box.innerHTML = '<div class="td-sec">For sale here · ' + L.length + '</div>' + (L.length ? L.map(row).join('') : '<div class="list-note" style="text-align:left">Nothing for sale in this cluster with these filters.</div>') +
      (other.length ? '<div class="td-sec" style="margin-top:22px">No map yet · ' + other.length + '</div>' + other.map(row).join('') : '');
  }
  function card() {
    var box = $('mpCard'); if (!box) return;
    if (!sel) { box.innerHTML = ''; return; }
    var x = sel, o = x.o, g = x.g, q = function (s) { return esc(s).replace(/'/g, "\\'"); };
    var kv = function (k, v) { return v ? '<div class="kv"><span>' + k + '</span><span>' + v + '</span></div>' : ''; };
    box.innerHTML = '<div class="mp-c"><div class="mp-ch"><div><div class="eye">' + esc(x.cl) + '</div><b>' + (/lavita/i.test(x.cl) ? 'Mansion ' : 'Villa ') + esc(x.u) + '</b></div>' +
      (g.st ? '<span class="mp-pill ' + (x.k || '') + '">' + esc(g.st) + '</span>' : '') + '<button class="td-x" onclick="mpPick(-1)" aria-label="Close">×</button></div>' +
      kv('Owner', esc(g.n || '')) + kv('Asking', esc(askOf(g))) + kv('Original price', esc(mil(askNum(o.op)))) +
      kv('BUA / Plot', [int(o.bua), int(o.pl)].filter(Boolean).join(' / ') + (o.bua || o.pl ? ' sq ft' : '')) +
      kv('Beds', esc(o.b || '')) + kv('View', esc(o.vw || '')) +
      '<div class="mp-cb"><button class="btn btn-solid" onclick="openOwner(\'' + q(g.key) + '\')">Open Card</button>' +
      '<button class="btn btn-line" onclick="uxOpen(\'' + q(x.cl) + '\',\'' + q(x.u) + '\')">Unit Page</button></div>' +
      '<button class="btn btn-line mp-add" onclick="mpTick(\'' + q(g.key) + '\')">' + (picked(x) ? 'Remove from Shortlist' : 'Add to Shortlist') + '</button></div>';
  }

  window.mpCl = function (id) { cur = id; sel = null; save(); mpDraw(); var s = $('mpStage'); if (s) { s.scrollLeft = 0; s.scrollTop = 0; } };
  window.mpFOpen = function () { fOpen = !fOpen; mpDraw(); };
  window.mpFl = function (k, v) { var i = FL[k].indexOf(v); if (i === -1) FL[k].push(v); else FL[k].splice(i, 1); sel = null; save(); mpDraw(); };
  window.mpFClear = function () { FL = { b: [], sy: [], o: [] }; sel = null; save(); mpDraw(); };
  window.mpShow = function (k) { show[k] = !show[k]; save(); mpDraw(); };
  window.mpPick = function (i) { if (pickMode && i >= 0 && AV[i]) { mpTick(AV[i].g.key); return; } sel = i < 0 ? null : AV[i]; pins(); list(); card(); if (sel && innerWidth < 600) $('mpCard').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  window.mpGo = function (k) {
    var x = ALL.filter(function (y) { return y.g.key === k; })[0]; if (!x) return;
    sel = x; pins(); list(); card();
    if (x.pos) { if (zi < 2) setZoom(2); center(x); $('mpStage').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    else $('mpCard').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  /* Shortlist from the map: pick villas, the bot makes one PDF (same as Inquiries and Tools), then Share sends it straight on */
  function picked(x) { return PK.indexOf(x.g.key) !== -1; }
  function pickedUnits() { return PK.map(function (k) { return ALL.filter(function (y) { return y.g.key === k; })[0]; }).filter(Boolean); }
  window.mpSelMode = function () { pickMode = !pickMode; if (pickMode) sel = null; mpDraw(); };
  window.mpTick = function (k, el) {
    var i = PK.indexOf(k), on = el ? el.checked : i === -1;
    if (on && i === -1) { if (PK.length >= 8) { if (el) el.checked = false; toast('A shortlist can have up to 8 villas'); return; } PK.push(k); }
    if (!on && i !== -1) PK.splice(i, 1);
    if (!(SL && SL.busy)) SL = null;
    pins(); list(); card(); slBar();
  };
  window.mpClear = function () { PK = []; SL = null; pins(); list(); card(); slBar(); };
  function slBar() {
    var box = $('mpSL'); if (!box) return;
    var P = pickedUnits();
    if (!P.length && !(SL && SL.b64)) { box.innerHTML = ''; return; }
    var names = P.map(function (x) { return x.cl + ' ' + x.u; }).join(', ');
    if (SL && SL.busy) { box.innerHTML = '<div class="sl-bar mp-slb"><span>Making the shortlist PDF for ' + P.length + ' villa' + (P.length === 1 ? '' : 's') + '…</span><button class="mini" disabled>Please wait</button></div>'; return; }
    if (SL && SL.b64) { box.innerHTML = '<div class="sl-bar mp-slb"><span>Shortlist ready · ' + SL.n + ' villa' + (SL.n === 1 ? '' : 's') + '<i>' + esc(SL.names) + '</i></span>' +
      '<span class="mp-slbtn"><button class="mini" onclick="mpSLsave()">Download</button><button class="mini pri" onclick="mpSLshare()">Share</button></span></div>'; return; }
    box.innerHTML = '<div class="sl-bar mp-slb"><span>' + P.length + ' selected<i>' + esc(names) + '</i></span>' +
      '<span class="mp-slbtn"><button class="mini" onclick="mpClear()">Clear</button><button class="mini pri" onclick="mpSLmake()">Make Shortlist</button></span></div>';
  }
  window.mpSLmake = function () {
    var P = pickedUnits(); if (!P.length || (SL && SL.busy)) return;
    var names = P.map(function (x) { return x.cl + ' ' + x.u; }).join(', ');
    SL = { busy: true }; slBar();
    slBuild(P.map(function (x) { return { cl: x.cl, u: x.u }; }), '').then(function (L) {
      L.names = names; SL = L; slBar(); toast('✓ Shortlist ready · saved to Drive · Oasis Shortlists');
    }).catch(function (e) { SL = null; slBar(); toast('Shortlist not made: ' + String((e && e.message) || e)); });
  };
  function slFile() { try { return new File([b64Blob(SL.b64, 'application/pdf')], SL.name, { type: 'application/pdf' }); } catch (e) { return null; } }
  window.mpSLshare = function () {
    if (!SL || !SL.b64) return; var f = slFile();
    if (!f) { toast('Could not open the PDF'); return; }
    pvSendFile({ ch: 'wa', fileObj: f, phone: '' }, '', slMessage('', SL.n));
  };
  window.mpSLsave = function () { if (SL && SL.b64) { var f = slFile(); if (f) pdfDownload(f); } };
  window.mpImgErr = function () { var s = $('mpStage'); if (s) s.innerHTML = '<div class="list-note">The map picture did not load from baraanoura.com. Check the connection and open the tab again.</div>'; };
  window.mpZoom = function (d) { setZoom(d === 0 ? 0 : Math.max(0, Math.min(ZOOMS.length - 1, zi + d))); };

  function setZoom(i, first) {
    var st = $('mpStage'), inn = $('mpIn'); if (!st || !inn) return;
    var W = inn.offsetWidth || 1, H = inn.offsetHeight || 1;
    var cx = (st.scrollLeft + st.clientWidth / 2) / W, cy = (st.scrollTop + st.clientHeight / 2) / H;
    zi = i; inn.style.width = (ZOOMS[i] * 100) + '%';
    inn.classList.toggle('small', ZOOMS[i] * st.clientWidth < 1100);
    if (first) return;
    st.scrollLeft = cx * inn.offsetWidth - st.clientWidth / 2; st.scrollTop = cy * inn.offsetHeight - st.clientHeight / 2;
  }
  function center(x) {
    var st = $('mpStage'), inn = $('mpIn'), P = OASIS_MAPPOS[x.id];
    st.scrollLeft = x.pos[0] / P.w * inn.offsetWidth - st.clientWidth / 2;
    st.scrollTop = x.pos[1] / P.h * inn.offsetHeight - st.clientHeight / 2;
  }
  // drag to move around with a mouse (touch scrolls by itself)
  var D = null;
  function drag() {
    var st = $('mpStage'); if (!st) return;
    st.addEventListener('mousedown', function (e) { if (e.button) return; D = { st: st, x: e.clientX, y: e.clientY, l: st.scrollLeft, t: st.scrollTop, m: 0 }; });
    st.addEventListener('click', function (e) { if (st.classList.contains('drag')) { e.stopPropagation(); e.preventDefault(); } }, true);
  }
  addEventListener('mousemove', function (e) {
    if (!D) return; var dx = e.clientX - D.x, dy = e.clientY - D.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) { D.m = 1; D.st.classList.add('drag'); }
    D.st.scrollLeft = D.l - dx; D.st.scrollTop = D.t - dy;
  });
  addEventListener('mouseup', function () { if (D && D.m) { var st = D.st; setTimeout(function () { st.classList.remove('drag'); }, 0); } D = null; });
})();
