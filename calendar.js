/* =====================================================================
 * Calendar — viewings, meetings, holidays, custom entries and To Do dates.
 *   Month view (laptop: entries in the days, the chosen day on the right;
 *   phone: dots in the days, the chosen day below) and a List view of what's coming.
 *   UAE public holidays are shown on their own (moon-based ones marked expected).
 *   A To Do task with a date shows on its day; ticking it here ticks it on To Do.
 * Loaded after units.js; uses the main script's TODOS, todoToggle, todoDel, tdRow, loadTodos, stats, tab.
 * Backend actions live in apps-script/Calendar.gs (tab "Calendar" in the tracker).
 * ===================================================================== */
(function () {
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var WDL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var TYPES = [
    ['viewing', 'Viewing', 'Viewings'], ['meeting', 'Meeting', 'Meetings'], ['holiday', 'Holiday', 'Holidays'],
    ['custom', 'Custom', 'Custom'], ['todo', 'To do', 'To do']
  ];
  var TNAME = {}; TYPES.forEach(function (t) { TNAME[t[0]] = t[1]; });
  // UAE public holidays. Moon-based dates are the expected ones and can move by a day or two.
  var PUBLIC = [
    ['2027-01-01', '', "New Year's Day", 0],
    ['2027-03-09', '2027-03-11', 'Eid Al Fitr', 1],
    ['2027-05-15', '', 'Arafah Day', 1],
    ['2027-05-16', '2027-05-18', 'Eid Al Adha', 1],
    ['2027-06-06', '', 'Islamic New Year', 1],
    ['2027-08-14', '', "Prophet's Birthday", 1],
    ['2027-12-02', '2027-12-03', 'Eid Al Etihad (National Day)', 0]
  ];

  var CAL = null, CALerr = null, CALload = null;
  var P = prefs();                       // { mode, hide:{type:1}, pub }
  var VM = null, SEL = null, FORM = null;

  function $(i) { return document.getElementById(i); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function jsq(s) { return esc(String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")); }
  function prefs() {
    var p = {}; try { p = JSON.parse(localStorage.getItem('engineCal') || '{}') || {}; } catch (e) {}
    return { mode: p.mode === 'list' ? 'list' : 'month', hide: p.hide || {}, pub: p.pub !== false };
  }
  function savePrefs() { try { localStorage.setItem('engineCal', JSON.stringify(P)); } catch (e) {} }
  function run(action, args) {
    return new Promise(function (ok, no) {
      var r = google.script.run.withSuccessHandler(ok).withFailureHandler(no);
      r[action].apply(r, args || []);
    });
  }
  function note(t) { if (window.toast) toast(t); }
  function errTxt(e) { return (e && e.message) || String(e || 'Unknown error'); }

  /* ---------- dates ---------- */
  function pad(n) { return ('0' + n).slice(-2); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return (window.stats && stats.today && /^\d{4}-\d{2}-\d{2}$/.test(stats.today)) ? stats.today : iso(new Date()); }
  function parse(s) { var a = s.split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function dayName(s) {
    var t = today();
    if (s === t) return 'Today'; if (s === addDays(t, 1)) return 'Tomorrow'; if (s === addDays(t, -1)) return 'Yesterday';
    var d = parse(s); return WDL[d.getDay()] + ' ' + d.getDate() + ' ' + MS[d.getMonth()] + (s.slice(0, 4) !== t.slice(0, 4) ? ' ' + s.slice(0, 4) : '');
  }
  function short(s) { var d = parse(s); return d.getDate() + ' ' + MS[d.getMonth()] + (s.slice(0, 4) !== today().slice(0, 4) ? ' ' + s.slice(0, 4) : ''); }
  function hm(t) {                       // "14:30" → "2:30 pm"
    if (!t) return ''; var a = t.split(':').map(Number), h = a[0] % 12 || 12;
    return h + (a[1] ? ':' + pad(a[1]) : '') + (a[0] < 12 ? ' am' : ' pm');
  }
  function plusMin(t, m) { if (!t) return ''; var a = t.split(':').map(Number), x = a[0] * 60 + a[1] + m; x = Math.min(x, 23 * 60 + 59); return pad(Math.floor(x / 60)) + ':' + pad(x % 60); }
  function newId() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------- data ---------- */
  function load(force) {
    if (CAL && !force) return Promise.resolve(CAL);
    if (CALload && !force) return CALload;
    CALload = run('getCalendar').then(function (l) { CAL = Array.isArray(l) ? l : []; CALerr = null; CALload = null; return CAL; },
      function (e) { CALerr = errTxt(e); CALload = null; throw e; });
    return CALload;
  }
  function loadTodosOnce() {
    if (window.TODOS || loadTodosOnce.busy) return;
    loadTodosOnce.busy = 1;
    run('getTodos').then(function (l) { if (!window.TODOS) window.TODOS = l || []; loadTodosOnce.busy = 0; redraw(); }, function () { loadTodosOnce.busy = 0; });
  }
  function todoOf(id) { return (window.TODOS || []).filter(function (x) { return x.id === id; })[0] || null; }
  function todoDate(id) { return (CAL || []).filter(function (e) { return e.type === 'todo' && e.todo === id; })[0] || null; }

  // Everything that shows, as { e (entry or null), type, title, start, end, time, endTime, pub, done, sub }
  function items() {
    var out = [];
    (CAL || []).forEach(function (e) {
      if (P.hide[e.type]) return;
      var it = { e: e, type: e.type, title: e.title, start: e.date, end: e.end || e.date, time: e.time, endTime: e.endTime, sub: '' };
      if (e.type === 'todo') {
        var td = todoOf(e.todo);
        if (window.TODOS && !td) return;              // the task was deleted from To Do
        it.title = td ? td.t : e.title; it.done = td ? !!td.d : false;
      } else if (e.type === 'viewing') {
        it.title = 'Viewing' + (e.cl ? ' · ' + e.cl + (e.u ? ' ' + e.u : '') : '');
        it.sub = [e.who, e.phone].filter(Boolean).join(' · ');
      } else if (e.type === 'meeting') {
        it.title = e.title || ('Meeting' + (e.who ? ' with ' + e.who : ''));
        it.sub = [e.title && e.who ? 'With ' + e.who : '', e.place].filter(Boolean).join(' · ');
      } else if (e.type === 'holiday') {
        it.title = e.title || 'Holiday';
      }
      if (!it.title) it.title = TNAME[e.type];
      out.push(it);
    });
    if (P.pub && !P.hide.holiday) PUBLIC.forEach(function (h) {
      out.push({ e: null, type: 'holiday', pub: 1, title: h[2], start: h[0], end: h[1] || h[0], time: '', sub: 'UAE public holiday' + (h[3] ? ' · expected, set by the moon' : '') });
    });
    return out;
  }
  function onDay(list, d) {
    return list.filter(function (it) { return it.start <= d && it.end >= d; }).sort(order);
  }
  function order(a, b) {
    var ra = rank(a), rb = rank(b); if (ra !== rb) return ra - rb;
    return (a.time || '') < (b.time || '') ? -1 : (a.time || '') > (b.time || '') ? 1 : (a.title < b.title ? -1 : 1);
  }
  function rank(it) { return it.type === 'holiday' ? 0 : !it.time ? (it.type === 'todo' ? 2 : 1) : 3; }   // all-day first, timed after

  /* ---------- setup: the view, menu entries, the To Do page date button ---------- */
  function setup() {
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'calendar.css'; document.head.appendChild(css);
    var before = $('bnav'), v = document.createElement('div'); v.id = 'calView'; v.className = 'ux cal'; v.style.display = 'none';
    before.parentNode.insertBefore(v, before);
    var ov = document.createElement('div'); ov.id = 'calForm'; ov.className = 'cal-ov'; ov.setAttribute('onclick', 'if(event.target===this)calClose()');
    document.body.appendChild(ov);

    var tiles = document.querySelector('.dn-tiles');
    if (tiles) {
      var a = document.createElement('a'); a.id = 'dCal'; a.setAttribute('onclick', "tab('cal')");
      a.innerHTML = '<svg viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg><span>Calendar</span>';
      tiles.insertBefore(a, $('dTodo') && $('dTodo').parentNode === tiles ? $('dTodo') : null);
    }
    var b = document.createElement('button'); b.className = 'sheet-opt'; b.id = 'tCal';
    b.setAttribute('onclick', "toggleMore(false);tab('cal')");
    b.innerHTML = '<b>Calendar</b><span>Viewings, meetings, holidays and dated tasks</span>';
    var foot = $('moreFoot'), td = $('tTodo');
    foot.parentNode.insertBefore(b, td && td.parentNode === foot.parentNode ? td : foot);

    var base = window.tab;
    window.tab = function (t) {
      $('calView').style.display = t === 'cal' ? '' : 'none';
      $('tCal').className = 'sheet-opt' + (t === 'cal' ? ' on' : '');
      if ($('dCal')) $('dCal').className = t === 'cal' ? 'on' : '';
      if (t !== 'cal') return base.apply(this, arguments);
      window.mode = 'cal'; window.scrollTo(0, 0); document.body.classList.remove('m-two');
      ['homeView', 'listView', 'pipeView', 'resView', 'todoView', 'ownView', 'inqView', 'leadsView', 'toolsView', 'main',
       'unitView', 'dealView', 'mapView', 'clusView', 'rentView'].forEach(function (id) { if ($(id)) $(id).style.display = 'none'; });
      ['dHome', 'dList', 'dPipe', 'dLeads', 'dOwn', 'dInq', 'dTodo', 'dTools', 'dRes', 'dUnit', 'dDeal', 'dMap', 'dClus', 'dRent',
       'tList', 'tPipe', 'tLeads', 'tTools'].forEach(function (id) { if ($(id)) $(id).className = ''; });
      ['tTodo', 'tOwn', 'tInq', 'tRes', 'tUnit', 'tDeal', 'tMap', 'tClus', 'tRent'].forEach(function (id) { if ($(id)) $(id).className = 'sheet-opt'; });
      if ($('tMore')) $('tMore').className = 'on'; if ($('deskWrap')) $('deskWrap').style.display = 'none';
      draw();
    };

    // To Do page: each open task gets its date (or a button to give it one)
    var baseRow = window.tdRow;
    if (baseRow) window.tdRow = function (x) {
      var h = baseRow.apply(this, arguments);
      if (x.d || /^tmp/.test(x.id)) return h;
      var e = todoDate(x.id), late = e && e.date < today();
      var btn = '<button class="td-due' + (e ? ' set' : '') + (late ? ' late' : '') + '" onclick="calTodoDate(\'' + jsq(x.id) + '\')" title="' + (e ? 'Change the date' : 'Give it a date') + '">' +
        (e ? (late ? 'Was due ' : 'Due ') + esc(short(e.date)) : '<svg viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>') + '</button>';
      return h.replace('<button class="td-x"', btn + '<button class="td-x"');
    };
    var baseLoad = window.loadTodos;
    if (baseLoad) window.loadTodos = function () {
      var r = baseLoad.apply(this, arguments);
      load().then(function () { if (window.mode === 'todo' && window.drawTodos) drawTodos(); }, function () {});
      return r;
    };
    var baseDel = window.todoDel;
    if (baseDel) window.todoDel = function (id) {
      var e = todoDate(id), r = baseDel.apply(this, arguments);
      if (e) { CAL = CAL.filter(function (y) { return y !== e; }); run('deleteCalEntry', [e.id, id]).catch(function () {}); }
      return r;
    };
  }

  /* ---------- drawing ---------- */
  function redraw() { if (window.mode === 'cal') draw(); if (window.mode === 'todo' && window.drawTodos) drawTodos(); }
  function draw() {
    var box = $('calView'); if (!box) return;
    if (!VM) { var t = today(); VM = { y: +t.slice(0, 4), m: +t.slice(5, 7) - 1 }; }
    if (!SEL) SEL = today();
    if (!CAL && !CALerr) {
      box.innerHTML = head() + '<div class="state">Loading your calendar…</div>';
      load().then(draw, draw); loadTodosOnce(); return;
    }
    loadTodosOnce();
    var body;
    if (!CAL) body = '<div class="state"><b>The calendar did not load</b>' + esc(CALerr) +
      '<div class="cal-err">If you have just added Calendar to the Apps Script, deploy a new version of the web app.</div>' +
      '<button class="btn btn-line" onclick="calRetry()">Try again</button></div>';
    else if (P.mode === 'list') body = listView();
    else body = monthView();
    box.innerHTML = head() + body;
  }
  function head() {
    var title = P.mode === 'list' ? 'Coming up' : MON[VM.m] + ' ' + VM.y;
    var nav = P.mode === 'list' ? '' :
      '<button class="cal-nb" onclick="calMove(-1)" title="Last month">‹</button><button class="cal-nb" onclick="calMove(1)" title="Next month">›</button>';
    return '<div class="cal-top"><div class="cal-t"><h3>' + title + '</h3>' + nav + '</div>' +
      '<div class="cal-tb"><button class="chip2" onclick="calToday()">Today</button>' +
      '<div class="cal-seg"><button class="' + (P.mode === 'month' ? 'on' : '') + '" onclick="calMode(\'month\')">Month</button><button class="' + (P.mode === 'list' ? 'on' : '') + '" onclick="calMode(\'list\')">List</button></div>' +
      '<button class="btn btn-solid cal-new" onclick="calNew()">+ New</button></div></div>' +
      '<div class="cal-flt">' + TYPES.map(function (t) {
        return '<button class="cal-f' + (P.hide[t[0]] ? '' : ' on') + '" onclick="calHide(\'' + t[0] + '\')"><i class="cal-dot t-' + t[0] + '"></i>' + t[2] + '</button>';
      }).join('') +
      '<button class="cal-f' + (P.pub && !P.hide.holiday ? ' on' : '') + '" onclick="calPub()"><i class="cal-dot t-pub"></i>UAE holidays</button></div>';
  }
  function monthView() {
    var list = items(), t = today(), first = new Date(VM.y, VM.m, 1), lead = (first.getDay() + 6) % 7;
    var start = iso(new Date(VM.y, VM.m, 1 - lead)), cells = '', desk = document.body.classList.contains('desk');
    var weeks = Math.ceil((lead + new Date(VM.y, VM.m + 1, 0).getDate()) / 7);
    for (var i = 0; i < weeks * 7; i++) {
      var d = addDays(start, i), dd = parse(d), out = dd.getMonth() !== VM.m, its = onDay(list, d), inner = '';
      if (desk) {
        inner = its.slice(0, 3).map(function (it) {
          return '<span class="cal-c t-' + (it.pub ? 'pub' : it.type) + (it.done ? ' done' : '') + '">' + (it.time ? '<em>' + esc(hm(it.time)) + '</em> ' : '') + esc(it.title) + '</span>';
        }).join('') + (its.length > 3 ? '<span class="cal-more">+' + (its.length - 3) + ' more</span>' : '');
      } else {
        inner = '<span class="cal-dots">' + its.slice(0, 4).map(function (it) { return '<i class="cal-dot t-' + (it.pub ? 'pub' : it.type) + '"></i>'; }).join('') + '</span>';
      }
      cells += '<div class="cal-d' + (out ? ' out' : '') + (d === t ? ' now' : '') + (d === SEL ? ' sel' : '') + (dd.getDay() === 0 || dd.getDay() === 6 ? ' we' : '') +
        '" onclick="calPick(\'' + d + '\')" ondblclick="calNew(\'' + d + '\')"><b>' + dd.getDate() + '</b>' + inner + '</div>';
    }
    return '<div class="cal-wrap"><div class="cal-m"><div class="cal-wd">' + WD.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>' +
      '<div class="cal-g">' + cells + '</div></div>' +
      '<div class="cal-side">' + dayPanel(SEL, onDay(list, SEL)) + overdue(list) + '</div></div>';
  }
  function dayPanel(d, its) {
    return '<div class="cal-day"><div class="cal-dh"><b>' + esc(dayName(d)) + '</b><button class="chip2" onclick="calNew(\'' + d + '\')">+ Add</button></div>' +
      (its.length ? its.map(function (it) { return row(it); }).join('') : '<div class="cal-empty">Nothing on this day.</div>') + '</div>';
  }
  function overdue(list) {
    var t = today(), late = list.filter(function (it) { return it.type === 'todo' && !it.done && it.end < t; }).sort(function (a, b) { return a.start < b.start ? -1 : 1; });
    if (!late.length) return '';
    return '<div class="cal-day cal-late"><div class="cal-dh"><b>Tasks past their date · ' + late.length + '</b></div>' + late.map(function (it) { return row(it, 1); }).join('') + '</div>';
  }
  function row(it, withDate) {
    var e = it.e, cls = 't-' + (it.pub ? 'pub' : it.type);
    var when = it.type === 'holiday' || !it.time ? (it.start !== it.end ? short(it.start) + ' to ' + short(it.end) : (withDate ? short(it.start) : 'All day'))
      : hm(it.time) + (it.endTime ? ' to ' + hm(it.endTime) : '') + (withDate ? ' · ' + short(it.start) : '');
    if (it.type === 'todo') when = (withDate ? 'Was due ' + short(it.start) : 'Due') ;
    var chk = it.type === 'todo' && e ? '<button class="cal-chk' + (it.done ? ' on' : '') + '" onclick="event.stopPropagation();calTick(\'' + jsq(e.todo) + '\')" title="' + (it.done ? 'Move back to To Do' : 'Mark done') + '">' + (it.done ? '✓' : '') + '</button>' : '<i class="cal-bar ' + cls + '"></i>';
    var open = e ? ' onclick="calEdit(\'' + jsq(e.id) + '\')"' : '';
    return '<div class="cal-r' + (it.done ? ' done' : '') + (e ? ' tap' : '') + '"' + open + '>' + chk +
      '<div class="cal-rt"><b>' + esc(it.title) + '</b><span>' + esc(when) + (it.sub ? ' · ' + esc(it.sub) : '') + '</span>' +
      (e && e.notes ? '<span class="cal-n">' + esc(e.notes) + '</span>' : '') + '</div>' +
      '<span class="cal-ty ' + cls + '">' + (it.pub ? 'Public' : esc(TNAME[it.type])) + '</span></div>';
  }
  function listView() {
    var list = items(), t = today(), until = addDays(t, 90), html = overdue(list), n = 0;
    for (var d = t; d <= until; d = addDays(d, 1)) {
      var its = onDay(list, d).filter(function (it) { return it.start === d || d === t; });   // a holiday that spans days shows on its first day
      if (!its.length) continue; n++;
      html += '<div class="cal-day"><div class="cal-dh"><b>' + esc(dayName(d)) + '</b><button class="chip2" onclick="calNew(\'' + d + '\')">+ Add</button></div>' + its.map(function (it) { return row(it); }).join('') + '</div>';
    }
    if (!n) html += '<div class="cal-day"><div class="cal-empty">Nothing in the next 90 days. Tap + New to add a viewing, meeting, holiday or task.</div></div>';
    return '<div class="cal-list">' + html + '</div>';
  }

  /* ---------- the add / edit form ---------- */
  function units() { return (window.UXB && UXB.full()) || []; }
  function clusters() {
    var seen = {}, out = [];
    units().forEach(function (u) { if (!seen[u.cl]) { seen[u.cl] = 1; out.push(u.cl); } });
    if (!out.length) (window.G || []).concat(window.GD || []).forEach(function (g) { var o = g.rows && g.rows[0]; if (o && o.cl && !seen[o.cl]) { seen[o.cl] = 1; out.push(o.cl); } });
    return out.sort();
  }
  function villas(cl) {
    var src = units().length ? units().map(function (u) { return { cl: u.cl, u: String(u.u), row: u.row }; })
      : (window.G || []).concat(window.GD || []).map(function (g) { var o = g.rows[0]; return { cl: o.cl, u: String(o.u), row: o.r }; });
    return src.filter(function (x) { return x.cl === cl; }).sort(function (a, b) { return (parseFloat(a.u) || 0) - (parseFloat(b.u) || 0) || (a.u < b.u ? -1 : 1); });
  }
  function fld(label, html, cls) { return '<div class="cal-fd' + (cls ? ' ' + cls : '') + '"><label>' + label + '</label>' + html + '</div>'; }
  function inp(k, type, ph) { return '<input id="cf_' + k + '" type="' + (type || 'text') + '" value="' + esc(FORM.e[k] || '') + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' oninput="calF(\'' + k + '\',this.value)">'; }
  function openForm() {
    var e = FORM.e, ty = e.type, isNew = FORM.isNew, h = '';
    var label = ty === 'todo' ? (isNew ? (e.todo ? 'Date for this task' : 'New task') : 'Task date') : (isNew ? 'New ' + TNAME[ty].toLowerCase() : TNAME[ty]);
    h += '<div class="cal-fh"><h4>' + esc(label) + '</h4>' +
      '<button class="cal-x" onclick="calClose()" title="Close">×</button></div>';
    if (isNew && !FORM.lockType) h += '<div class="cal-types">' + TYPES.map(function (t) {
      return '<button class="cal-f' + (t[0] === ty ? ' on' : '') + '" onclick="calType(\'' + t[0] + '\')"><i class="cal-dot t-' + t[0] + '"></i>' + t[1] + '</button>';
    }).join('') + '</div>';
    h += '<div class="cal-fg">';
    var when = fld('Date', inp('date', 'date')) + fld('Time', inp('time', 'time')) + fld('Until', inp('endTime', 'time'));
    if (ty === 'viewing') {
      var cl = clusters();
      h += when + fld('Cluster', '<select id="cf_cl" onchange="calF(\'cl\',this.value);calF(\'u\',\'\');calRefill()"><option value="">Pick</option>' +
        cl.map(function (c) { return '<option' + (c === e.cl ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
        (e.cl && cl.indexOf(e.cl) < 0 ? '<option selected>' + esc(e.cl) + '</option>' : '') + '</select>', 'h');
      var vs = e.cl ? villas(e.cl) : [];
      h += fld('Villa', vs.length ? '<select id="cf_u" onchange="calF(\'u\',this.value)"><option value="">Pick</option>' +
        vs.map(function (v) { return '<option' + (v.u === String(e.u) ? ' selected' : '') + '>' + esc(v.u) + '</option>'; }).join('') + '</select>' : inp('u', 'text', 'Villa no.'), 'h');
      h += fld('Client', inp('who', 'text', 'Name'), 'h') + fld('Client phone', inp('phone', 'tel', 'Optional'), 'h');
    } else if (ty === 'meeting') {
      h += fld('Title', inp('title', 'text', 'e.g. Meeting with the developer'), 'w2') + when + fld('With', inp('who', 'text', 'Optional'), 'h') + fld('Place', inp('place', 'text', 'Optional'), 'h');
    } else if (ty === 'holiday') {
      h += fld('Title', inp('title', 'text', 'Holiday'), 'w2') + fld('From', inp('date', 'date'), 'h') + fld('To', inp('end', 'date'), 'h');
    } else if (ty === 'custom') {
      h += fld('Title', inp('title', 'text', 'What is it?'), 'w2') + fld('Date', inp('date', 'date'), 'h') + fld('Ends', inp('end', 'date'), 'h') +
        fld('Time', inp('time', 'time'), 'h') + fld('Until', inp('endTime', 'time'), 'h');
    } else {
      if (isNew && !e.todo) h += fld('Task', inp('title', 'text', 'What needs doing?'), 'w2');
      else h += fld('Task', '<div class="cal-ro">' + esc((todoOf(e.todo) || {}).t || e.title) + '</div>', 'w2');
      h += fld('Due', inp('date', 'date'), 'h');
    }
    if (ty !== 'todo') h += fld('Notes', '<textarea id="cf_notes" rows="2" oninput="calF(\'notes\',this.value)" placeholder="Optional">' + esc(e.notes || '') + '</textarea>', 'w2');
    h += '</div><div class="cal-msg" id="cf_msg"></div>';
    var extra = '';
    if (!isNew && ty === 'viewing' && e.cl && e.u && window.uxOpen) extra += '<button class="btn btn-line" onclick="calUnit()">Unit page</button>';
    if (!isNew && ty === 'viewing' && e.phone) extra += '<a class="btn btn-line" href="tel:' + esc(String(e.phone).replace(/[^0-9+]/g, '')) + '">Call client</a>';
    h += '<div class="cal-acts"><button class="btn btn-solid" onclick="calSave()">Save</button>' +
      (!isNew ? '<button class="btn btn-line cal-del" onclick="calDel()">' + (ty === 'todo' ? 'Remove the date' : 'Delete') + '</button>' : '') + extra + '</div>';
    if (ty === 'todo' && FORM.isNew && !e.todo) h += '<div class="cal-hint">It goes on your To Do list too.</div>';
    if (ty === 'todo' && !isNew) h += '<div class="cal-hint">Removing the date keeps the task on your To Do list.</div>';
    var ov = $('calForm'); ov.innerHTML = '<div class="cal-box">' + h + '</div>'; ov.classList.add('open');
  }
  window.calF = function (k, v) { FORM.e[k] = v; if (k === 'time' && FORM.e.type === 'viewing' && v && !FORM.endSet) { FORM.e.endTime = plusMin(v, 30); var x = $('cf_endTime'); if (x) x.value = FORM.e.endTime; } if (k === 'endTime') FORM.endSet = true; };
  window.calRefill = function () { openForm(); };
  window.calType = function (t) { FORM.e.type = t; openForm(); };
  window.calNew = function (d) {
    var dd = d || (P.mode === 'month' && SEL) || today();
    FORM = { isNew: 1, e: { id: newId(), type: FORM && FORM.lastType || 'viewing', date: dd } };
    openForm();
    if (!units().length && window.UXB) UXB.book().then(function () { if (FORM && FORM.e.type === 'viewing' && $('calForm').classList.contains('open')) openForm(); }, function () {});
  };
  window.calTodoDate = function (todoId) {
    var e = todoDate(todoId), td = todoOf(todoId);
    FORM = e ? { isNew: 0, e: JSON.parse(JSON.stringify(e)) } : { isNew: 1, lockType: 1, e: { id: newId(), type: 'todo', todo: todoId, title: td ? td.t : '', date: today() } };
    load().then(function () {
      var e2 = todoDate(todoId); if (e2 && FORM.isNew) FORM = { isNew: 0, e: JSON.parse(JSON.stringify(e2)) };
      openForm();
    }, function () { openForm(); });
  };
  window.calEdit = function (id) {
    var e = (CAL || []).filter(function (x) { return x.id === id; })[0]; if (!e) return;
    FORM = { isNew: 0, e: JSON.parse(JSON.stringify(e)), endSet: true }; openForm();
  };
  window.calClose = function () { $('calForm').classList.remove('open'); $('calForm').innerHTML = ''; if (FORM) FORM = { lastType: FORM.e && FORM.isNew ? FORM.e.type : FORM.lastType }; };
  window.calUnit = function () { var e = FORM.e; calClose(); uxOpen(e.cl, String(e.u)); };
  function msg(t) { var m = $('cf_msg'); if (m) m.textContent = t; }
  window.calSave = function () {
    var e = FORM.e, ty = e.type;
    ['title', 'who', 'phone', 'place', 'notes', 'u'].forEach(function (k) { if (e[k]) e[k] = String(e[k]).trim(); });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) return msg('Pick a date.');
    if (e.end && e.end < e.date) return msg('The end date is before the start date.');
    if (e.end === e.date) e.end = '';
    if (e.endTime && e.time && e.endTime < e.time && !e.end) return msg('The end time is before the start time.');
    if (ty === 'viewing' && !e.cl) return msg('Pick the cluster.');
    if (ty === 'meeting' && !e.title && !e.who) return msg('Give it a title or say who it is with.');
    if (ty === 'custom' && !e.title) return msg('Give it a title.');
    if (ty === 'todo' && !e.todo && !e.title) return msg('Write the task.');
    if (ty === 'holiday' && !e.title) e.title = 'Holiday';
    if (ty === 'holiday') { e.time = ''; e.endTime = ''; }
    if (ty === 'viewing') {
      var v = villas(e.cl).filter(function (x) { return x.u === String(e.u); })[0]; e.row = v ? v.row : (e.row || '');
      e.title = 'Viewing · ' + e.cl + (e.u ? ' - Villa ' + e.u : '');
    }
    var isNew = FORM.isNew, lastType = isNew ? ty : FORM.lastType;
    calClose(); FORM = { lastType: lastType };
    SEL = e.date; if (P.mode === 'month') { var d = parse(e.date); VM = { y: d.getFullYear(), m: d.getMonth() }; }
    if (ty === 'todo' && !e.todo) return addTask(e);
    put(e);
  };
  function put(e) {
    CAL = CAL || [];
    var old = CAL.filter(function (x) { return x.id === e.id || (e.type === 'todo' && x.type === 'todo' && x.todo === e.todo); })[0];
    if (old) CAL[CAL.indexOf(old)] = e; else CAL.push(e);
    redraw();
    run('saveCalEntry', [e]).then(function (r) {
      if (r && r.queued) return;
      if (r && r.id) { var i = CAL.indexOf(e); if (i >= 0) CAL[i] = r; else { CAL = CAL.filter(function (x) { return x.id !== r.id; }); CAL.push(r); } }
      note('✓ Saved to your calendar'); redraw();
    }, function (err) {
      var i = CAL.indexOf(e); if (i >= 0) { if (old) CAL[i] = old; else CAL.splice(i, 1); }
      redraw(); note('Not saved: ' + errTxt(err));
    });
  }
  function addTask(e) {
    note('Adding the task…');
    run('addTodo', [e.title]).then(function (r) {
      if (!r || !r.id) throw new Error('The task was not added.');
      if (window.TODOS) TODOS.push({ id: r.id, t: r.t || e.title, d: 0, a: today(), dn: '' });
      e.todo = r.id; e.title = r.t || e.title; put(e);
    }).catch(function (err) { note('Task not added: ' + errTxt(err)); });
  }
  window.calDel = function () {
    var e = FORM.e; calClose();
    var old = (CAL || []).filter(function (x) { return x.id === e.id; })[0]; if (!old) return;
    CAL = CAL.filter(function (x) { return x !== old; }); redraw();
    run('deleteCalEntry', [old.id, old.type === 'todo' ? old.todo : '']).then(function (r) {
      if (r && r.queued) return; note(old.type === 'todo' ? 'Date removed' : 'Deleted from your calendar');
    }, function (err) { CAL.push(old); redraw(); note('Not deleted: ' + errTxt(err)); });
  };
  window.calTick = function (todoId) {
    if (!window.TODOS || !todoOf(todoId)) return note('The task list is still loading.');
    todoToggle(todoId); redraw();
  };

  /* ---------- toolbar ---------- */
  window.calMove = function (n) { VM.m += n; if (VM.m < 0) { VM.m = 11; VM.y--; } if (VM.m > 11) { VM.m = 0; VM.y++; } draw(); };
  window.calToday = function () { var t = today(); VM = { y: +t.slice(0, 4), m: +t.slice(5, 7) - 1 }; SEL = t; draw(); };
  window.calPick = function (d) {
    SEL = d; var dd = parse(d);
    if (dd.getMonth() !== VM.m || dd.getFullYear() !== VM.y) VM = { y: dd.getFullYear(), m: dd.getMonth() };
    draw();
    if (!document.body.classList.contains('desk')) { var p = document.querySelector('#calView .cal-side'); if (p && p.scrollIntoView) p.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  };
  window.calMode = function (m) { P.mode = m; savePrefs(); draw(); };
  window.calHide = function (t) { if (P.hide[t]) delete P.hide[t]; else P.hide[t] = 1; savePrefs(); draw(); };
  window.calPub = function () { if (P.hide.holiday) { delete P.hide.holiday; P.pub = true; } else P.pub = !P.pub; savePrefs(); draw(); };
  window.calRetry = function () { CALerr = null; draw(); };
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && $('calForm') && $('calForm').classList.contains('open')) calClose(); });
  window.addEventListener('resize', function () { if (window.mode === 'cal' && !$('calForm').classList.contains('open')) { clearTimeout(window.__calRz); window.__calRz = setTimeout(draw, 150); } });

  window.CALX = { load: load, all: function () { return CAL; } };
  setup();
})();
