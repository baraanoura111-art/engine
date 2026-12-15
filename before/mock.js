/* Preview only: fake backend with made-up test owners. No real names or numbers. */
(function () {
  var today = new Date().toISOString().slice(0, 10);
  var F = ['r','n','f','p','p2','tel','e','cl','u','st','pp','rp','rpt','cb','ask','wa','wd','sp','wdt','wt','es','em','edt','dev','b','sy','po','pl','o','vw','op','bua','nt'];
  var people = [
    ['Test Owner A','Alex','Palmiera 1',101,'Sale','follow',4,'4.2M','Modern','Single Row',4200,'Corner','Park'],
    ['Test Owner B','Sam','Palmiera 2',212,'','new',3,'','Contemporary','Back to Back',3600,'Middle','Green belt'],
    ['Test Owner C','Jordan','Mirella',35,'Not Selling','done',4,'','Modern','Single Row',4400,'End','Lagoon'],
    ['Test Owner D','Robin','Palmiera 1',144,'Distress','new',5,'5.1M','Modern','Single Row',5600,'Corner','Canal'],
    ['Test Owner E','Casey','Tierra',78,'Handover','follow',3,'','Tropical','Back to Back',3300,'Middle','Open'],
    ['Test Owner F','Taylor','Palmiera 3',9,'','none',4,'','Modern','Single Row',4100,'Middle','Park'],
    ['Test Owner G','Morgan','Mirella',122,'Sale','done',4,'3.9M','Contemporary','Single Row',4300,'End','Amenities'],
    ['Test Owner H','Jamie','Palmiera 2',56,'','new',3,'','Modern','Back to Back',3500,'Middle','Landscape']
  ];
  var owners = people.map(function (x, i) {
    var o = { r: i + 2, n: x[0], f: x[1], p: '97150000000' + i, p2: '', tel: '', e: 'test' + i + '@example.com', cl: x[2], u: x[3], st: x[4],
      pp: '', rp: 0, rpt: '', cb: i === 1 ? '2026-12-10' : '', ask: x[7], wa: x[5], wd: x[5] === 'follow' ? '2026-12-08' : '', sp: 0, wdt: '', wt: '',
      es: 0, em: i % 3 === 0 ? 1 : 0, edt: '', dev: 0, b: x[6], sy: x[8], po: x[9], pl: x[10], o: x[11], vw: x[12], op: 2800000 + i * 150000, bua: 2900 + i * 120,
      nt: i === 0 ? 'Wants a valuation before deciding' : '' };
    return F.map(function (k) { return o[k]; });
  });
  var tpl = { body: 'Hi {name}, test message.', followup: 'Following up, {name}.', waGreeting: 'Hi {name},', waSignoff: 'Best,', waFinal: 'Last note.',
    emailBody: 'Test', emailFinal: 'Test', emailFollow: 'Test', emailGreeting: 'Dear {name},', emailIntro: 'Test', emailSignoff: 'Regards', emailSubject: 'Your villa', ghida: '' };
  var DATA = {
    getAll: { fields: F, owners: owners, pins: [], tpl: tpl, stats: { sentToday: 6, cap: 30, today: today, followDays: 3, finalDays: 7 }, sheetUrl: '', views: ['Park','Canal','Lagoon','Green belt'] },
    getLeads: { leads: [
      { name: 'Test Lead One', phone: '', src: 'Website', st: 'New', date: today, details: 'Asking about 4-bed villas', wa: '' },
      { name: 'Test Lead Two', phone: '', src: 'Bayut', st: 'Contacted', date: '2026-12-12', details: 'Wants a rental', wa: '' } ], subs: [] },
    getInquiries: [ { id: 'q1', t: 'Buyer for a 4-bed in Palmiera', d: today, req: '4 bed · up to 4.5M' } ], getTodos: [
      { id: 't1', t: 'Send valuation to Test Owner C', d: today, done: false },
      { id: 't2', t: 'Call back Test Owner B', d: today, done: false } ],
    getDocs: [], getLinks: []
  };
  window.API_URL = 'https://preview.invalid/api';
  localStorage.setItem('oasisToken', 'preview'); localStorage.setItem('oasisTok', 'preview');
  var real = window.fetch;
  window.fetch = function (url, opt) {
    var body = {}; try { body = JSON.parse(opt.body); } catch (e) {}
    var res = DATA.hasOwnProperty(body.action) ? DATA[body.action] : (body.action === 'login' ? { token: 'preview', user: 'Engine' } : null);
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ ok: true, result: res }); } });
  };
})();
