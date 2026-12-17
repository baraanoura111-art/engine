/* =====================================================================
 * Calendar.gs — the Engine's Calendar: viewings, meetings, holidays,
 * custom entries and due dates for To Do tasks.
 *
 * How to add it: in the tracker → Extensions → Apps Script → + → Script,
 * name it "Calendar", paste this whole file, Save, then Deploy → Manage
 * deployments → edit the web app → Version: New version → Deploy.
 * It must sit BELOW Code.gs in the file list (new files go to the bottom).
 *
 * Entries are kept in a new tab of the tracker called "Calendar" (made the
 * first time). The To Do tasks themselves stay in the "To Do" tab; a dated
 * task only gets a row here holding its date.
 *
 * It adds these app actions to the API list in Code.gs by itself:
 *   getCalendar, saveCalEntry, deleteCalEntry
 * Nothing here messages anyone or touches the owners' rows.
 * ===================================================================== */

var CAL_SHEET = 'Calendar';
var CAL_HEAD = ['ID', 'Type', 'Title', 'Date', 'End date', 'Time', 'End time', 'Place', 'With', 'Phone',
                'Cluster', 'Villa', 'Tracker row', 'Notes', 'To Do ID', 'Created', 'Updated'];
var CAL_KEYS = ['id', 'type', 'title', 'date', 'end', 'time', 'endTime', 'place', 'who', 'phone',
                'cl', 'u', 'row', 'notes', 'todo', 'created', 'updated'];
var CAL_TYPES = { viewing: 1, meeting: 1, holiday: 1, custom: 1, todo: 1 };

function cal_sheet_() {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(CAL_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CAL_SHEET);
    sh.getRange(1, 1, 1, CAL_HEAD.length).setValues([CAL_HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, sh.getMaxRows() - 1, CAL_HEAD.length).setNumberFormat('@');   // dates and times stay as typed text
  }
  return sh;
}
function cal_lock_(fn) {
  var l = LockService.getScriptLock(); l.waitLock(20000);
  try { return fn(); } finally { l.releaseLock(); }
}
function cal_txt_(v, k) {                     // a cell back to plain text (Sheets may have turned it into a date)
  var tz = Session.getScriptTimeZone();
  if (v instanceof Date && !isNaN(v)) {
    if (k === 'time' || k === 'endTime') return Utilities.formatDate(v, tz, 'HH:mm');
    if (k === 'created' || k === 'updated') return Utilities.formatDate(v, tz, "yyyy-MM-dd'T'HH:mm");
    return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  }
  return String(v == null ? '' : v);
}
function cal_obj_(r) {
  var o = {}; CAL_KEYS.forEach(function (k, i) { o[k] = cal_txt_(r[i], k); });
  o.row = Number(o.row) || 0;
  return o;
}
function cal_clean_(v, max) {
  var s = String(v == null ? '' : v).replace(/\s+$/, '').slice(0, max || 300);
  return /^=/.test(s) ? "'" + s : s;              // the cells are plain text, so only a leading = needs guarding
}
function cal_day_(v) { var s = String(v || '').trim(); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
function cal_hm_(v) { var s = String(v || '').trim(); return /^\d{1,2}:\d{2}$/.test(s) ? ('0' + s).slice(-5) : ''; }
function cal_find_(sh, col, val) {
  var last = sh.getLastRow(); if (last < 2 || !val) return 0;
  var v = sh.getRange(2, col, last - 1, 1).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === String(val)) return i + 2;
  return 0;
}

/* Every entry, oldest first. */
function getCalendar() {
  var sh = cal_sheet_(), last = sh.getLastRow(); if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, CAL_HEAD.length).getValues()
    .map(cal_obj_).filter(function (e) { return e.id && e.date; });
}

/* Add or change one entry. The app makes the ID, so saving twice never makes two rows.
   A To Do date is kept once per task: saving a new date for the same task replaces the old one. */
function saveCalEntry(e) {
  e = e || {};
  var type = String(e.type || '').toLowerCase();
  if (!CAL_TYPES[type]) throw new Error('Unknown calendar type.');
  var id = String(e.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  if (!id) throw new Error('The entry has no ID.');
  var date = cal_day_(e.date); if (!date) throw new Error('Pick a date.');
  var end = cal_day_(e.end); if (end && end < date) throw new Error('The end date is before the start date.');
  if (type === 'todo' && !e.todo) throw new Error('No task to date.');
  return cal_lock_(function () {
    var sh = cal_sheet_(), now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm");
    var row = cal_find_(sh, 1, id);
    if (!row && type === 'todo') row = cal_find_(sh, 15, e.todo);
    var old = row ? cal_obj_(sh.getRange(row, 1, 1, CAL_HEAD.length).getValues()[0]) : null;
    var o = {
      id: old ? old.id : id, type: type, title: cal_clean_(e.title, 200), date: date, end: end === date ? '' : end,
      time: cal_hm_(e.time), endTime: cal_hm_(e.endTime), place: cal_clean_(e.place, 200), who: cal_clean_(e.who, 120),
      phone: cal_clean_(e.phone, 40), cl: cal_clean_(e.cl, 60), u: cal_clean_(e.u, 20), row: Number(e.row) || '',
      notes: cal_clean_(e.notes, 1000), todo: cal_clean_(e.todo, 60), created: old ? old.created : now, updated: now
    };
    var vals = [CAL_KEYS.map(function (k) { return o[k]; })];
    if (!row) row = sh.getLastRow() + 1;
    var rg = sh.getRange(row, 1, 1, CAL_HEAD.length); rg.setNumberFormat('@'); rg.setValues(vals);
    return cal_obj_(vals[0]);
  });
}

/* Remove one entry (by its ID, or for a To Do date by the task's ID). The task itself stays on the To Do list. */
function deleteCalEntry(id, todoId) {
  return cal_lock_(function () {
    var sh = cal_sheet_(), row = cal_find_(sh, 1, id) || (todoId ? cal_find_(sh, 15, todoId) : 0);
    if (row) sh.deleteRow(row);
    return { ok: true, gone: !!row };
  });
}

/* ---------- register the new app actions (Code.gs has the API list) ---------- */
try {
  Object.assign(API, { getCalendar: getCalendar, saveCalEntry: saveCalEntry, deleteCalEntry: deleteCalEntry });
} catch (e) {
  // If Calendar sits above Code.gs in the file list, drag it below Code.gs.
}
