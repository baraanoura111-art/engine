/* =====================================================================
 * Units.gs — Unit page, Deals checklist and the Sales feed for the Engine.
 *
 * How to add it: in the tracker → Extensions → Apps Script → + → Script,
 * name it "Units", paste this whole file, Save, then Deploy → Manage
 * deployments → edit the web app → Version: New version → Deploy.
 * It must sit BELOW Code.gs in the file list (new files go to the bottom).
 *
 * It adds these app actions to the API list in Code.gs by itself:
 *   getUnitBook, getSalesFeed, applySalesFeed, setSalesFeedAuto,
 *   getDeals, saveDeal, setDealItem, uploadDealFile, getDealFiles
 * Nothing here messages anyone. The tracker is only written when you
 * press "Write ticked sales" in the app (or turn on the daily feed).
 * ===================================================================== */

/* ---------- small helpers (own names, so nothing in Code.gs is replaced) ---------- */
function un_sheet_() {
  if (typeof getSheet_ === 'function') return getSheet_();
  return SpreadsheetApp.getActive().getSheetByName('Sheet1');
}
function un_cols_(sh) {
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], c = {};
  head.forEach(function (h, i) { var k = String(h).trim().toLowerCase(); if (k && c[k] === undefined) c[k] = i; });
  var pick = function (name) { if (c[name] === undefined) throw new Error('Column "' + name + '" not found in the tracker.'); return c[name]; };
  return {
    cl: pick('location'), u: pick('unit no'), beds: pick('beds'), bua: pick('bua'), plot: pick('plot'),
    op: pick('original price'), ippsf: pick('initial ppsf'), st: pick('status'), ask: pick('asking price'),
    n: pick('owner name'), rp: pick('resale price'), td: pick('transaction date'), notes: pick('listing/notes'),
    sy: c['style'], po: c['position'], vw: c['view'], ho: c['handover'], width: head.length
  };
}
function un_plain_(v) { if (typeof v === 'number') return v; var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return isNaN(n) ? 0 : n; }
function un_num_(v) {
  if (typeof v === 'number') return v;
  var t = String(v == null ? '' : v).toUpperCase().replace(/AED|,|\s/g, ''), m = t.match(/^(\d+(?:\.\d+)?)(M|K)?$/);
  if (!m) return 0;
  var n = parseFloat(m[1]);
  return m[2] === 'M' || (n > 0 && n < 1000 && !m[2]) ? n * 1e6 : m[2] === 'K' ? n * 1e3 : n;
}
var UN_MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function un_day_(v) {                     // Date or "7 Dec 2026" / "05-Sep-2026" / "2026-12-07" → "2026-12-07"
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var s = String(v || '').trim().toLowerCase(), m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[0];
  if ((m = s.match(/(\d{1,2})[\s\-\/]+([a-z]{3})[a-z]*[\s\-\/,]+(\d{4})/)) && UN_MON[m[2]])
    return m[3] + '-' + ('0' + UN_MON[m[2]]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}
function un_key_(s) {                     // "Marèva 2" and "Mareva 2" are the same cluster
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}
function un_safe_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }
function un_lock_(fn) {
  var l = LockService.getScriptLock(); l.waitLock(20000);
  try { return fn(); } finally { l.releaseLock(); }
}
function un_bump_() { try { if (typeof bumpAll_ === 'function') bumpAll_(); } catch (e) {} }
function un_today_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function un_rows_() {
  var sh = un_sheet_(), c = un_cols_(sh), last = sh.getLastRow();
  var v = last < 2 ? [] : sh.getRange(2, 1, last - 1, c.width).getValues();
  return { sh: sh, c: c, v: v };
}
function un_mil_(n) { return 'AED ' + (Math.round(n / 1e4) / 100) + 'M'; }

/* ---------- Unit page: every villa in the tracker (owner name, prices, last resale) ---------- */
function getUnitBook() {
  var R = un_rows_(), c = R.c, out = [];
  R.v.forEach(function (r, i) {
    var cl = String(r[c.cl]).trim(), u = String(r[c.u]).trim();
    if (!cl || !u) return;
    out.push([i + 2, cl, u, String(r[c.beds]).trim(), un_plain_(r[c.bua]), un_plain_(r[c.plot]), un_num_(r[c.op]), un_plain_(r[c.ippsf]),
      String(r[c.st]).trim(), r[c.ask] instanceof Date ? '' : String(r[c.ask]).trim(), String(r[c.rp]).trim(), un_day_(r[c.td]),
      String(r[c.n]).trim(), c.sy === undefined ? '' : String(r[c.sy]).trim(), c.po === undefined ? '' : String(r[c.po]).trim(),
      c.vw === undefined ? '' : String(r[c.vw]).trim()]);
  });
  return { fields: ['row', 'cl', 'u', 'beds', 'bua', 'plot', 'op', 'ippsf', 'st', 'ask', 'rp', 'td', 'n', 'sy', 'po', 'vw'], units: out };
}

/* ---------- Sales feed ----------
 * Source: baraanoura.com/data/sales-archive.json — Dubai Land Department records as published by
 * Property Finder, the same file the website and the valuation reports use. Records carry no villa
 * number, so a sale is placed on a villa only when exactly one villa in that cluster has the same
 * plot and BUA (within 1 sq ft). Anything less certain is shown, never written. */
function un_archive_() {
  if (typeof getValuationData === 'function') { var d = getValuationData(); if (d && d.sales && d.sales.s) return d.sales; }
  var base = typeof SITE === 'string' ? SITE : 'https://baraanoura.com';
  return JSON.parse(UrlFetchApp.fetch(base + '/data/sales-archive.json', { muteHttpExceptions: false }).getContentText());
}
function un_feed_(days) {
  days = Math.max(7, Math.min(800, Number(days) || 120));
  var A = un_archive_(), R = un_rows_(), c = R.c, byCl = {};
  R.v.forEach(function (r, i) {
    var cl = un_key_(r[c.cl]), p = un_plain_(r[c.plot]), b = un_plain_(r[c.bua]);
    if (!cl || !p || !b) return;
    (byCl[cl] = byCl[cl] || []).push({ row: i + 2, cl: String(r[c.cl]).trim(), u: String(r[c.u]).trim(), p: p, b: b,
      st: String(r[c.st]).trim(), ask: String(r[c.ask] instanceof Date ? '' : r[c.ask]).trim(), rpRaw: String(r[c.rp]).trim(),
      rp: un_num_(r[c.rp]), td: un_day_(r[c.td]) });
  });
  var since = new Date(); since.setDate(since.getDate() - days);
  since = Utilities.formatDate(since, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var out = { since: since, latest: '', source: A.source || 'Dubai Land Department records, as published by Property Finder',
              write: [], check: [], many: [], dev: [], newer: [], none: [], have: 0 };
  A.s.forEach(function (s) {
    var d = s[0], cl = A.c[s[1]], price = s[2], plot = s[3], bua = s[4], beds = s[5], ty = s[6];
    if (d > out.latest) out.latest = d;
    if (d < since) return;
    var base = { date: d, cl: cl, price: price, plot: plot, bua: bua, beds: beds, resale: ty !== 0 };
    var m = (byCl[un_key_(cl)] || []).filter(function (t) { return Math.abs(t.p - plot) <= 1 && Math.abs(t.b - bua) <= 1; });
    if (m.length !== 1) {
      base.units = m.slice(0, 10).map(function (t) { return t.u; });
      (m.length ? out.many : out.none).push(base); return;
    }
    var t = m[0];
    base.row = t.row; base.u = t.u; base.trackerCl = t.cl; base.st = t.st; base.ask = t.ask; base.rpRaw = t.rpRaw; base.td = t.td;
    base.listed = /^(sale|distress)$/i.test(t.st) || un_num_(t.ask) > 0;
    if ((t.rp && Math.abs(t.rp - price) < 1000) || t.td === d) { out.have++; return; }
    if (ty === 0) { out.dev.push(base); return; }                       // first sale by Emaar: shown only
    if (t.td && t.td > d) { out.newer.push(base); return; }             // the tracker already has a later sale
    if (t.rpRaw && !t.rp) { base.why = 'The Resale Price cell has text in it'; out.check.push(base); return; }
    out.write.push(base);
  });
  ['write', 'check', 'many', 'dev', 'newer', 'none'].forEach(function (k) { out[k].sort(function (a, b) { return a.date < b.date ? 1 : -1; }); });
  out.auto = PropertiesService.getScriptProperties().getProperty('SALES_FEED_AUTO') === '1';
  return out;
}
function getSalesFeed(days) { return un_feed_(days); }

/* Writes only the sales you ticked. Each one is checked again against the villa before writing. */
function applySalesFeed(items, by) {
  if (!by && typeof CURRENT_USER !== 'undefined') by = CURRENT_USER;
  items = (items || []).slice(0, 200);
  return un_lock_(function () {
    var sh = un_sheet_(), c = un_cols_(sh), tz = Session.getScriptTimeZone(), done = [], skipped = [];
    items.forEach(function (it) {
      var row = Number(it.row);
      if (!(row >= 2) || !it.price || !/^\d{4}-\d{2}-\d{2}$/.test(String(it.date))) { skipped.push(it.u || row); return; }
      var r = sh.getRange(row, 1, 1, c.width).getValues()[0];
      if (un_key_(r[c.cl]) !== un_key_(it.trackerCl || it.cl) || String(r[c.u]).trim() !== String(it.u)) { skipped.push(it.u); return; }
      var oldRp = un_num_(r[c.rp]), oldTd = un_day_(r[c.td]);
      if (oldTd && oldTd >= it.date) { skipped.push(it.u); return; }     // a newer or the same sale is already there
      if (String(r[c.rp]).trim() && !oldRp) { skipped.push(it.u); return; }
      var a = it.date.split('-').map(Number), dt = new Date(a[0], a[1] - 1, a[2]);
      sh.getRange(row, c.rp + 1).setValue(Number(it.price));
      sh.getRange(row, c.td + 1).setNumberFormat('d mmm yyyy').setValue(dt);
      var line = 'DLD sale ' + un_mil_(it.price) + ' on ' + Utilities.formatDate(dt, tz, 'd MMM yyyy') + ' (sales feed' + (by ? ', ' + by : '') + ')' +
        (oldRp ? '. Earlier resale ' + un_mil_(oldRp) + (oldTd ? ' on ' + oldTd : '') : '');
      var notes = String(r[c.notes] || '').trim();
      sh.getRange(row, c.notes + 1).setValue(un_safe_(notes ? notes + '\n' + line : line));
      if (it.markSold && /^(sale|distress)$/i.test(String(r[c.st]).trim())) sh.getRange(row, c.st + 1).setValue('Sold');
      done.push(it.cl + ' ' + it.u);
    });
    un_bump_();
    return { written: done, skipped: skipped };
  });
}

/* Daily feed (off unless you turn it on): writes only resales placed on exactly one villa. */
function setSalesFeedAuto(on) {
  var props = PropertiesService.getScriptProperties();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'salesFeedDaily') ScriptApp.deleteTrigger(t); });
  if (on) ScriptApp.newTrigger('salesFeedDaily').timeBased().everyDays(1).atHour(7).create();
  props.setProperty('SALES_FEED_AUTO', on ? '1' : '0');
  return !!on;
}
function turnOnDailySalesFeed() { return setSalesFeedAuto(true); }
function turnOffDailySalesFeed() { return setSalesFeedAuto(false); }
function salesFeedDaily() {
  if (PropertiesService.getScriptProperties().getProperty('SALES_FEED_AUTO') !== '1') return;
  var f = un_feed_(30);
  if (f.write.length) applySalesFeed(f.write.map(function (x) { x.markSold = x.listed; return x; }), 'daily');
}

/* ---------- Deals: offer → Form F → Emaar NOC → transfer, with the documents in one folder ---------- */
var DEAL_SHEET = 'Deals';
var DEAL_HEAD = ['ID', 'Created', 'Cluster', 'Unit', 'Row', 'Buyer', 'Seller', 'Price', 'Stage', 'Checklist', 'Notes', 'Folder ID', 'Updated', 'Closed'];
function un_dealSheet_() {
  var ss = un_sheet_().getParent(), sh = ss.getSheetByName(DEAL_SHEET);
  if (!sh) {
    sh = ss.insertSheet(DEAL_SHEET);
    sh.getRange(1, 1, 1, DEAL_HEAD.length).setValues([DEAL_HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function un_dealsFolder_() {
  var it = DriveApp.getFoldersByName('Oasis Deals');
  return it.hasNext() ? it.next() : DriveApp.createFolder('Oasis Deals');
}
function un_dealObj_(r, row) {
  var ck = {}; try { ck = JSON.parse(r[9] || '{}'); } catch (e) {}
  var f = function (d) { return d instanceof Date ? Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(d || ''); };
  return { id: String(r[0]), created: f(r[1]), cl: String(r[2]), u: String(r[3]), row: Number(r[4]) || 0, buyer: String(r[5]), seller: String(r[6]),
           price: Number(r[7]) || 0, stage: String(r[8]), ck: ck, notes: String(r[10]), folder: String(r[11]), updated: f(r[12]), closed: f(r[13]), _row: row };
}
function un_dealRow_(sh, id) {
  var last = sh.getLastRow(); if (last < 2) return 0;
  var ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}
function getDeals() {
  var sh = un_dealSheet_(), last = sh.getLastRow(); if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, DEAL_HEAD.length).getValues()
    .map(function (r, i) { return un_dealObj_(r, i + 2); }).filter(function (d) { return d.id; })
    .reverse();
}
function saveDeal(d) {
  d = d || {};
  return un_lock_(function () {
    var sh = un_dealSheet_(), now = new Date(), row = d.id ? un_dealRow_(sh, d.id) : 0;
    if (d.id && !row) throw new Error('Deal not found.');
    if (!row) {
      if (!d.cl || !d.u) throw new Error('Pick the cluster and villa first.');
      var id = Utilities.getUuid().replace(/-/g, '').slice(0, 10);
      var name = d.cl + ' ' + d.u + (d.buyer ? ' - ' + d.buyer : '') + ' - ' + un_today_();
      var folder = un_dealsFolder_().createFolder(name);
      sh.appendRow([id, now, d.cl, String(d.u), Number(d.row) || '', d.buyer || '', d.seller || '', Number(d.price) || '', d.stage || 'Offer', '{}',
        d.notes || '', folder.getId(), now, ''].map(un_safe_));
      return un_dealObj_(sh.getRange(sh.getLastRow(), 1, 1, DEAL_HEAD.length).getValues()[0], sh.getLastRow());
    }
    var r = sh.getRange(row, 1, 1, DEAL_HEAD.length).getValues()[0];
    ['buyer', 'seller', 'notes'].forEach(function (k, i) { if (d[k] !== undefined) r[[5, 6, 10][i]] = un_safe_(String(d[k])); });
    if (d.price !== undefined) r[7] = Number(d.price) || '';
    if (d.stage) r[8] = d.stage;
    if (d.closed !== undefined) r[13] = d.closed ? now : '';
    r[12] = now;
    sh.getRange(row, 1, 1, DEAL_HEAD.length).setValues([r]);
    return un_dealObj_(r, row);
  });
}
function setDealItem(id, key, on, stage) {
  return un_lock_(function () {
    var sh = un_dealSheet_(), row = un_dealRow_(sh, id); if (!row) throw new Error('Deal not found.');
    var r = sh.getRange(row, 1, 1, DEAL_HEAD.length).getValues()[0], ck = {};
    try { ck = JSON.parse(r[9] || '{}'); } catch (e) {}
    key = String(key).slice(0, 40);
    if (on) ck[key] = un_today_(); else delete ck[key];
    r[9] = JSON.stringify(ck); if (stage) r[8] = String(stage).slice(0, 40); r[12] = new Date();
    sh.getRange(row, 1, 1, DEAL_HEAD.length).setValues([r]);
    return un_dealObj_(r, row);
  });
}
function un_dealFolder_(id) {
  var sh = un_dealSheet_(), row = un_dealRow_(sh, id); if (!row) throw new Error('Deal not found.');
  return DriveApp.getFolderById(String(sh.getRange(row, 12).getValue()));
}
function uploadDealFile(id, name, mime, b64) {
  name = String(name || 'Document').replace(/[\\\/:*?"<>|]/g, ' ').slice(0, 120);
  var f = un_dealFolder_(id).createFile(Utilities.newBlob(Utilities.base64Decode(b64), mime || 'application/octet-stream', name));
  return { id: f.getId(), name: f.getName(), url: f.getUrl() };
}
function getDealFiles(id) {
  var it = un_dealFolder_(id).getFiles(), out = [];
  while (it.hasNext() && out.length < 100) {
    var f = it.next();
    out.push({ id: f.getId(), name: f.getName(), url: f.getUrl(), date: Utilities.formatDate(f.getDateCreated(), Session.getScriptTimeZone(), 'd MMM') });
  }
  return out.sort(function (a, b) { return a.name.localeCompare(b.name); });
}

/* ---------- register the new app actions (Code.gs has the API list) ---------- */
try {
  Object.assign(API, {
    getUnitBook: getUnitBook, getSalesFeed: getSalesFeed, applySalesFeed: applySalesFeed, setSalesFeedAuto: setSalesFeedAuto,
    getDeals: getDeals, saveDeal: saveDeal, setDealItem: setDealItem, uploadDealFile: uploadDealFile, getDealFiles: getDealFiles
  });
} catch (e) {
  // If Units sits above Code.gs in the file list, drag it below Code.gs.
}
