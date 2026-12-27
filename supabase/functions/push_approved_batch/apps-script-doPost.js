// Paste this into your Google Apps Script project, overwriting your current
// doPost(). It accepts BOTH shapes:
//
//   - Single row (legacy, from push_approved_to_sheet):
//       { token, job_id, job_date, employee_name, ..., approved_at, approved_by }
//
//   - Batch (from push_approved_batch):
//       { token, rows: [ { job_id, job_date, employee_name, ... }, ... ] }
//
// COLUMNS ARE FOUND BY THEIR HEADER, NOT BY POSITION. Each value is written under its
// header in row 1 of the master tab "Data" (formerly "Feuille 1"; both names are
// accepted), so the columns can be moved or reordered in the sheet without breaking the
// export. A header that is missing is added at the end of row 1. Header names (accents,
// case and extra spaces do not matter):
//   Date · Employé · Courriel · Téléphone · OT · Départ · Arrivée · Fin · Heures · KM ·
//   Approuvé par · Approuvé le · JobID (dedup key — can be hidden) ·
//   Trajet non payé (min) · Heures payées · Minimum 8 h (min) · KM retour · Zone · Entrepôt ·
//   Temps retour (min)
// On an empty sheet, row 1 is created in that order. Other columns (your own notes,
// formulas) are left alone. Do not give two columns the same header: the first one wins.
// The « Stats » script (Feuille3) also finds the columns by header, so both stay in step.
//
// FIRST TRIP UNPAID: when a row carries employee_first_trip_unpaid = true, the time
// between Départ and Arrivée of that employee's FIRST job of the day (earliest Départ,
// ties broken by job id — same order as SparkLog's payroll engine) is not paid. « Heures »
// still shows the full Départ→Fin span; « Trajet non payé (min) » holds the unpaid minutes
// and « Heures payées » the paid hours (Heures minus the unpaid minutes). Rows of other
// jobs, employees without the option, and jobs with no Arrivée get 0 and Heures. If an
// earlier job of the same day is exported after a later one, the unpaid minutes move to
// the earlier job.
//
// LONG FIRST TRIP: when that first job is 65 km or more (km_aller + km_retour, or km_total when
// larger) on or after 2026-10-11, its trip is paid even with the option: unpaid minutes 0.
// Same rule as SparkLog's payroll engine 2.7.0 (FIRST_TRIP_PAID_FROM_KM).
//
// FOREMAN (contremaître, engine 2.8.0): a row carries employee_day_minimum_minutes = 480 for a foreman on a
// weekday that is not a holiday (the function decides; Saturday, Sunday and holidays get 0). The day is paid at
// least that long: « Minimum 8 h (min) » holds the shortfall (480 minus the day's paid minutes, all of that
// employee's jobs of the day) on the day's FIRST job, 0 on the others, and « Heures payées » includes it.
// When another job of the day is exported later the shortfall is recomputed. Overtime beyond 8 h, the return
// time and the first trip are not touched here (the function sends no first trip option for a foreman).
//
// IDEMPOTENCY: each row carries a job_id, stored under « JobID ». Before appending we
// read every job_id already in that column and skip any incoming row that's already
// there. So posting the same job twice — a retry, a double-click, or two managers
// exporting at once — never creates a duplicate row. A ScriptLock serializes concurrent
// posts so the "read existing ids -> append new" step is race-free.
//
// After saving, do Deploy -> Manage deployments -> Edit -> New version -> Deploy.
// Otherwise the web app keeps serving the old code.

var FIRST_TRIP_PAID_KM = 65;
var FIRST_TRIP_PAID_FROM = "2026-10-11";

// [header label, field of the incoming row]. Order = layout of a brand-new sheet.
var COLUMNS = [
  ["Date", "job_date"],
  ["Employé", "employee_name"],
  ["Courriel", "employee_email"],
  ["Téléphone", "employee_phone"],
  ["OT", "ot"],
  ["Départ", "depart"],
  ["Arrivée", "arrivee"],
  ["Fin", "fin"],
  ["Heures", "heures"],
  ["KM", "km_aller"],
  ["Approuvé par", "approved_by"],
  ["Approuvé le", "approved_at"],
  ["JobID", "job_id"],
  ["Trajet non payé (min)", "_unpaid"],
  ["Heures payées", "_paid"],
  ["Minimum 8 h (min)", "_min"],
  ["KM retour", "km_retour"], // billable return km (KM = outbound only); the Stats tab shows it beside KM
  ["Zone", "zone"],           // work zone in force on the job's day (frozen by date, migration 0176)
  ["Entrepôt", "warehouse"],  // principal warehouse in force on the job's day
  ["Temps retour (min)", "return_time_minutes"], // billable return time in minutes (0 = no billable return); Stats shows it beside KM retour
  ["Secteur", "sector"],      // CCQ sector of the sheet: IC, IND, RES, RESL or GCV (V2.4.440)
];
// Columns an older row may lack: a re-send fills the empty cell of a row already in the sheet (nothing else is touched).
var BACKFILL = ["KM retour", "Zone", "Entrepôt", "Temps retour (min)", "Secteur"];
var NUMERIC_BACKFILL = { "KM retour": true, "Temps retour (min)": true };

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000); // wait up to 30s for an in-flight post to finish
  } catch (lockErr) {
    return jsonOut({ success: false, error: "Busy — another export is running, please retry" });
  }

  try {
    var data = JSON.parse(e.postData.contents);

    var expected = PropertiesService.getScriptProperties().getProperty("TOKEN");
    if (!expected || data.token !== expected) {
      return jsonOut({ success: false, error: "Unauthorized" });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("Data") || ss.getSheetByName("Feuille 1");
    if (!sheet) {
      return jsonOut({ success: false, error: "Sheet not found" });
    }

    var inputRows = Array.isArray(data.rows) ? data.rows : [data];
    var col = ensureHeaders(sheet); // header label -> 1-based column
    var width = Math.max(sheet.getLastColumn(), maxCol(col));

    // job_ids already in the sheet + the rows needed to find each day's first job
    // (date, employee, Départ, current unpaid minutes).
    var existing = {};
    var rowOf = {};      // job_id -> sheet row
    var emptyCells = {}; // job_id -> { header: true } for the BACKFILL cells still empty (older rows)
    var lastRow = sheet.getLastRow();
    var tz = ss.getSpreadsheetTimeZone();
    var sheetJobs = [];
    if (lastRow >= 2) {
      var vals = sheet.getRange(2, 1, lastRow - 1, width).getValues();
      var disp = sheet.getRange(2, 1, lastRow - 1, width).getDisplayValues();
      for (var i = 0; i < vals.length; i++) {
        var v = vals[i][col["JobID"] - 1];
        if (v !== "" && v !== null) {
          existing[String(v)] = true;
          rowOf[String(v)] = i + 2;
          var empties = {};
          for (var b = 0; b < BACKFILL.length; b++) if (vals[i][col[BACKFILL[b]] - 1] === "") empties[BACKFILL[b]] = true;
          emptyCells[String(v)] = empties;
        }
        sheetJobs.push({
          row: i + 2,
          key: empKey(disp[i][col["Employé"] - 1], disp[i][col["Courriel"] - 1]) + "|" + dateKey(vals[i][col["Date"] - 1], tz),
          depart: parseHM(disp[i][col["Départ"] - 1]),
          id: String(v == null ? "" : v),
          unpaid: Number(vals[i][col["Trajet non payé (min)"] - 1]) || 0,
          top: Number(vals[i][col["Minimum 8 h (min)"] - 1]) || 0,
          heures: disp[i][col["Heures"] - 1],
        });
      }
    }

    // Keep only rows whose job_id we haven't written yet (also dedup within
    // the incoming batch).
    var toWrite = [];
    var skippedIds = [];
    for (var j = 0; j < inputRows.length; j++) {
      var d = inputRows[j];
      var jobId = d.job_id != null ? String(d.job_id) : "";
      if (jobId && existing[jobId]) {
        skippedIds.push(jobId);
        // Older rows predate these columns: a re-send fills the empty ones (never overwrites a value).
        var gaps = emptyCells[jobId];
        if (gaps && rowOf[jobId]) {
          for (var g = 0; g < BACKFILL.length; g++) {
            var head = BACKFILL[g];
            var field = null;
            for (var cc = 0; cc < COLUMNS.length; cc++) if (COLUMNS[cc][0] === head) field = COLUMNS[cc][1];
            var incoming = d[field];
            if (gaps[head] && incoming != null && incoming !== "") {
              sheet.getRange(rowOf[jobId], col[head]).setValue(NUMERIC_BACKFILL[head] ? (Number(incoming) || 0) : incoming);
              gaps[head] = false;
            }
          }
        }
        continue;
      }
      if (jobId) existing[jobId] = true;
      toWrite.push({ d: d, jobId: jobId });
    }

    // Decide, per incoming row, whether it is its day's first job and how many
    // minutes of travel are unpaid. `peers` = every job of that employee+day known so
    // far (already in the sheet + earlier incoming rows).
    var clears = []; // existing rows that lose their unpaid minutes
    var out = [];
    var dayMinimums = {}; // employee|day -> minimum paid minutes (foreman weekdays)
    for (var k = 0; k < toWrite.length; k++) {
      var row = toWrite[k].d;
      var dep = parseHM(row.depart);
      var key = empKey(row.employee_name, row.employee_email) + "|" + dateKey(row.job_date, tz);
      var me = { key: key, depart: dep, id: toWrite[k].jobId, heures: row.heures, top: 0 };
      if ((Number(row.employee_day_minimum_minutes) || 0) > 0) dayMinimums[key] = Number(row.employee_day_minimum_minutes);
      var unpaid = 0;
      if (row.employee_first_trip_unpaid === true) {
        var isFirst = true;
        for (var m = 0; m < sheetJobs.length; m++) {
          if (sheetJobs[m].key === key && jobBefore(sheetJobs[m], me)) { isFirst = false; break; }
        }
        if (isFirst) {
          var arr = parseHM(row.arrivee), fin = parseHM(row.fin);
          // Long first trip (owner decision 2026-10-30, engine 2.7.0): a first job of
          // FIRST_TRIP_PAID_KM or more, on or after FIRST_TRIP_PAID_FROM, keeps its trip paid.
          var longTrip = String(row.job_date || "").slice(0, 10) >= FIRST_TRIP_PAID_FROM
            && Math.max(Number(row.km_total) || 0, (Number(row.km_aller) || 0) + (Number(row.km_retour) || 0)) >= FIRST_TRIP_PAID_KM;
          if (dep !== null && arr !== null && !longTrip) {
            var span = spanMinutes(dep, fin);
            unpaid = Math.min(spanMinutes(dep, arr), span === null ? Infinity : span);
          }
          // The unpaid trip now belongs to this (earlier) job, not a later one.
          for (var c = 0; c < sheetJobs.length; c++) {
            if (sheetJobs[c].key === key && sheetJobs[c].unpaid > 0) {
              if (sheetJobs[c].row) clears.push({ row: sheetJobs[c].row, heures: sheetJobs[c].heures });
              else { // earlier row of this same batch, not written yet
                out[sheetJobs[c].outIdx][col["Trajet non payé (min)"] - 1] = 0;
                out[sheetJobs[c].outIdx][col["Heures payées"] - 1] = out[sheetJobs[c].outIdx][col["Heures"] - 1];
              }
              sheetJobs[c].unpaid = 0;
            }
          }
        }
      }
      me.unpaid = unpaid;
      me.outIdx = out.length;
      sheetJobs.push(me);
      out.push(rowFrom(row, toWrite[k].jobId, unpaid, col, width));
    }

    // Foreman minimum: complete each affected day to its minimum on the day's first job.
    var topUpdates = []; // existing rows whose shortfall changed
    for (var dayKey in dayMinimums) {
      var peers = [];
      for (var p = 0; p < sheetJobs.length; p++) if (sheetJobs[p].key === dayKey) peers.push(sheetJobs[p]);
      peers.sort(function (a, b) { return jobBefore(a, b) ? -1 : jobBefore(b, a) ? 1 : 0; });
      var worked = 0;
      for (var q = 0; q < peers.length; q++) worked += Math.max(0, hoursToMinutes(peers[q].heures) - (peers[q].unpaid || 0));
      var shortfall = Math.max(0, dayMinimums[dayKey] - worked);
      for (var r = 0; r < peers.length; r++) {
        var top = r === 0 ? shortfall : 0;
        if (peers[r].row) {
          if (top !== peers[r].top) topUpdates.push({ row: peers[r].row, top: top, heures: peers[r].heures, unpaid: peers[r].unpaid || 0 });
        } else {
          out[peers[r].outIdx][col["Minimum 8 h (min)"] - 1] = top;
          out[peers[r].outIdx][col["Heures payées"] - 1] = paidHours(peers[r].heures, (peers[r].unpaid || 0) - top);
        }
        peers[r].top = top;
      }
    }

    if (out.length > 0) {
      var startRow = sheet.getLastRow() + 1;
      sheet.getRange(startRow, 1, out.length, width).setValues(out);
      for (var x = 0; x < clears.length; x++) {
        sheet.getRange(clears[x].row, col["Trajet non payé (min)"]).setValue(0);
        sheet.getRange(clears[x].row, col["Heures payées"]).setValue(clears[x].heures);
      }
      for (var y = 0; y < topUpdates.length; y++) {
        sheet.getRange(topUpdates[y].row, col["Minimum 8 h (min)"]).setValue(topUpdates[y].top);
        sheet.getRange(topUpdates[y].row, col["Heures payées"]).setValue(paidHours(topUpdates[y].heures, topUpdates[y].unpaid - topUpdates[y].top));
      }
    }

    return jsonOut({
      success: true,
      written: out.length,
      skipped: skippedIds.length,
      skipped_ids: skippedIds,
    });
  } catch (err) {
    return jsonOut({ success: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}

// Finds each expected header in row 1 (accents, case and spaces ignored) and adds the
// missing ones at the end of the row. Returns { "Date": 1, "Employé": 2, ... }.
function ensureHeaders(sheet) {
  var lastCol = sheet.getLastColumn();
  var header = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0] : [];
  var found = {};
  for (var i = 0; i < header.length; i++) {
    var name = normHeader(header[i]);
    if (name && !(name in found)) found[name] = i + 1;
  }
  var col = {};
  var next = header.length;
  // A brand-new sheet (empty row 1) gets the full header in the COLUMNS order.
  if (!Object.keys(found).length) next = 0;
  for (var c = 0; c < COLUMNS.length; c++) {
    var label = COLUMNS[c][0];
    var at = found[normHeader(label)];
    if (!at) {
      next += 1;
      at = next;
      sheet.getRange(1, at).setValue(label);
    }
    col[label] = at;
  }
  return col;
}

// "Approuvé  Le" -> "approuve le"
function normHeader(v) {
  return String(v == null ? "" : v)
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();
}

function maxCol(col) {
  var max = 0;
  for (var k in col) if (col[k] > max) max = col[k];
  return max;
}

// One sheet row (`width` cells): each value under its header, other cells left empty.
function rowFrom(d, jobId, unpaid, col, width) {
  var cells = [];
  for (var i = 0; i < width; i++) cells.push("");
  var values = { _unpaid: unpaid, _paid: paidHours(d.heures, unpaid), _min: 0, job_id: jobId };
  for (var c = 0; c < COLUMNS.length; c++) {
    var field = COLUMNS[c][1];
    var value = field in values ? values[field] : d[field];
    cells[col[COLUMNS[c][0]] - 1] = value == null ? "" : value;
  }
  return cells;
}

// ---- first-trip-unpaid helpers ---------------------------------------------

function empKey(name, email) {
  return String(email || name || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function dateKey(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, "yyyy-MM-dd");
  return String(v || "").slice(0, 10);
}

// "H:MM" / "HH:MM" (display value or JSON string) -> minutes since midnight, or null.
function parseHM(v) {
  var m = /^(\d{1,2}):(\d{2})/.exec(String(v == null ? "" : v).trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Minutes from a to b, wrapping past midnight; null when either is missing.
function spanMinutes(a, b) {
  if (a === null || b === null) return null;
  var d = b - a;
  return d < 0 ? d + 1440 : d;
}

// Same ordering as the payroll engine: Départ, then job id (missing Départ sorts last).
function jobBefore(a, b) {
  var da = a.depart === null ? 1e9 : a.depart, db = b.depart === null ? 1e9 : b.depart;
  if (da !== db) return da < db;
  return String(a.id) < String(b.id);
}

// "8h30" -> 510 (0 when the text is not in that format).
function hoursToMinutes(heures) {
  var m = /^(\d+)h(\d{2})$/.exec(String(heures || ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

// "8h30" minus unpaid minutes -> "7h45" (same format as the Heures column).
function paidHours(heures, unpaid) {
  var m = /^(\d+)h(\d{2})$/.exec(String(heures || ""));
  if (!m) return heures || "";
  var total = Math.max(0, Number(m[1]) * 60 + Number(m[2]) - (unpaid || 0));
  return Math.floor(total / 60) + "h" + ("0" + (total % 60)).slice(-2);
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
