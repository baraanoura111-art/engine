/* Test data only: fakes the engine so the app runs with no tracker. */
(function () {
  try { localStorage.setItem('oasisToken', 'test'); localStorage.setItem('oasisUser', 'Engine'); localStorage.removeItem('oasisData'); } catch (e) {}
  var TODAY = '2026-12-17';
  var F = ['r', 'cl', 'u', 'n', 'p', 'e', 'st', 'b', 'bua', 'pl', 'op', 'ask', 'sy', 'po', 'vw', 'o'];
  var owners = [], cls = ['Palmiera 1', 'Palmiera 2', 'Mirage', 'Tierra', 'Lavita'], r = 2;
  cls.forEach(function (c) { for (var i = 1; i <= 6; i++) owners.push([r++, c, String(i * 3), 'Test Owner ' + r, '9715000000' + r, '', i % 3 ? '' : 'Sale', '4', 4500, 6000, 9000000, '', '', '', '', '']); });
  var todos = [
    { id: 't1', t: 'Send Form F to buyer', d: 0, a: '2026-12-10', dn: '' },
    { id: 't2', t: 'Renew trade licence', d: 0, a: '2026-12-11', dn: '' },
    { id: 't3', t: 'Call DEWA', d: 0, a: '2026-12-12', dn: '' },
    { id: 't4', t: 'Book photographer', d: 1, a: '2026-12-01', dn: '2026-12-05' }
  ];
  var cal = [
    { id: 'c1', type: 'viewing', title: 'Viewing · Palmiera 1 9', date: '2026-12-17', time: '11:00', endTime: '11:30', who: 'Mr Test Buyer', phone: '+971500000001', cl: 'Palmiera 1', u: '9', row: 4, notes: 'Bring keys' },
    { id: 'c2', type: 'meeting', title: 'Developer catch-up', date: '2026-12-17', time: '15:00', endTime: '16:00', who: 'Sales team', place: 'Office' },
    { id: 'c3', type: 'holiday', title: 'Lebanon trip', date: '2026-12-24', end: '2026-12-28' },
    { id: 'c4', type: 'custom', title: 'Gym', date: '2026-12-19', time: '07:00' },
    { id: 'c5', type: 'todo', todo: 't1', title: 'Send Form F to buyer', date: '2026-12-18' },
    { id: 'c6', type: 'todo', todo: 't3', title: 'Call DEWA', date: '2026-12-15' },
    { id: 'c7', type: 'viewing', title: 'Viewing · Mirage 12', date: '2026-12-22', time: '10:00', endTime: '10:30', who: 'Test Client', cl: 'Mirage', u: '12' },
    { id: 'c8', type: 'meeting', title: 'Valuation visit', date: '2026-12-22', time: '13:00', who: 'Owner', place: 'Tierra 6' },
    { id: 'c9', type: 'custom', title: 'Dinner', date: '2026-12-22', time: '20:00' },
    { id: 'c10', type: 'viewing', title: 'Viewing · Lavita 3', date: '2026-12-22', time: '16:00', who: 'Another Client', cl: 'Lavita', u: '3' }
  ];
  var unitF = ['row', 'cl', 'u', 'beds', 'bua', 'plot', 'op', 'ippsf', 'st', 'ask', 'rp', 'td', 'n', 'sy', 'po', 'vw'];
  var A = {
    getAll: function () { return { fields: F, owners: owners, pins: [], tpl: {}, stats: { sentToday: 0, cap: 30, today: TODAY, followDays: 5, finalDays: 10 }, sheetUrl: '', views: [] }; },
    getTodos: function () { return JSON.parse(JSON.stringify(todos)); },
    addTodo: function (t) { var x = { id: 't' + (todos.length + 10), t: t, d: 0, a: TODAY, dn: '' }; todos.push(x); return { id: x.id, t: t }; },
    setTodoDone: function (id, on) { todos.forEach(function (x) { if (x.id === id) { x.d = on ? 1 : 0; } }); return true; },
    deleteTodo: function (id) { todos = todos.filter(function (x) { return x.id !== id; }); return true; },
    getCalendar: function () { return JSON.parse(JSON.stringify(cal)); },
    saveCalEntry: function (e) { var o = JSON.parse(JSON.stringify(e)); cal = cal.filter(function (x) { return x.id !== o.id && !(o.type === 'todo' && x.todo === o.todo); }); cal.push(o); window.__saved = (window.__saved || []).concat([o]); return o; },
    deleteCalEntry: function (id, td) { var n = cal.length; cal = cal.filter(function (x) { return x.id !== id && !(td && x.todo === td); }); return { ok: true, gone: n !== cal.length }; },
    getUnitBook: function () { return { fields: unitF, units: owners.map(function (o) { return [o[0], o[1], o[2], '4', 4500, 6000, 9000000, 2000, o[6], '', '', '', o[3], '', '', '']; }) }; },
    getLeads: function () { return []; }, getInquiries: function () { return []; }, getLinks: function () { return []; }
  };
  window.__mockLog = [];
  var realFetch = window.fetch;
  window.fetch = function (url, opt) {
    if (String(url).indexOf('script.google.com') < 0) return realFetch ? realFetch.apply(this, arguments) : Promise.reject(new Error('no fetch'));
    var b = JSON.parse(opt.body), f = A[b.action]; window.__mockLog.push(b.action);
    var res = f ? { ok: true, result: f.apply(null, b.args || []) } : { ok: false, error: 'Not in the test mock: ' + b.action };
    return new Promise(function (ok) { setTimeout(function () { ok({ ok: true, json: function () { return Promise.resolve(res); } }); }, 30); });
  };
})();
