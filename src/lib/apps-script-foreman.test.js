import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

// Runs the Google Apps Script doPost (pasted by hand in Google) against an in-memory sheet.
const source = readFileSync(new URL("../../supabase/functions/push_approved_batch/apps-script-doPost.js", import.meta.url), "utf8");

function run(batches) {
  const cells = []; // cells[row-1][col-1]
  const at = (r) => (cells[r - 1] = cells[r - 1] || []);
  const width = () => cells.reduce((m, row) => Math.max(m, row.length), 0);
  const read = (r, c, nr, nc) => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => at(r + i)[c - 1 + j] ?? ""));
  const sheet = {
    getLastColumn: () => width(),
    getLastRow: () => cells.length,
    getRange: (r, c, nr = 1, nc = 1) => ({
      getDisplayValues: () => read(r, c, nr, nc).map((row) => row.map(String)),
      getValues: () => read(r, c, nr, nc),
      setValues: (vals) => vals.forEach((row, i) => row.forEach((v, j) => { at(r + i)[c - 1 + j] = v; })),
      setValue: (v) => { at(r)[c - 1] = v; },
    }),
  };
  const context = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => (n === "Data" ? sheet : null), getSpreadsheetTimeZone: () => "America/Toronto" }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => "tok" }) },
    ContentService: { createTextOutput: (t) => ({ setMimeType: () => t }), MimeType: { JSON: "json" } },
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
    LL: null,
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  for (const rows of batches) {
    const result = JSON.parse(context.doPost({ postData: { contents: JSON.stringify({ token: "tok", rows }) } }));
    expect(result.success).toBe(true);
  }
  const header = cells[0];
  return cells.slice(1).map((row) => Object.fromEntries(header.map((h, i) => [h, row[i]])));
}

const row = (id, depart, fin, heures, extra = {}) => ({
  job_id: id, job_date: "2026-11-03", employee_name: "Paul", employee_email: "p@x.test", ot: "CONTREMAÎTRE",
  depart, arrivee: depart, fin, heures, km_aller: 5, employee_day_minimum_minutes: 480, ...extra,
});

describe("Google script — foreman minimum day", () => {
  it("tops a short day up to 8 h on its first job", () => {
    const [a] = run([[row("a", "08:00", "11:00", "3h00")]]);
    expect(a["Minimum 8 h (min)"]).toBe(300);
    expect(a["Heures payées"]).toBe("8h00");
  });

  it("recomputes when a later job of the day arrives in another batch", () => {
    const [a, b] = run([[row("a", "08:00", "11:00", "3h00")], [row("b", "13:00", "17:00", "4h00")]]);
    expect(a["Minimum 8 h (min)"]).toBe(60);
    expect(a["Heures payées"]).toBe("4h00");
    expect(b["Minimum 8 h (min)"]).toBe(0);
    expect(b["Heures payées"]).toBe("4h00");
  });

  it("moves the top-up to an earlier job exported afterwards", () => {
    const [late, early] = run([[row("late", "13:00", "16:00", "3h00")], [row("early", "07:00", "09:00", "2h00")]]);
    expect(late["Minimum 8 h (min)"]).toBe(0);
    expect(early["Minimum 8 h (min)"]).toBe(180);
    expect(early["Heures payées"]).toBe("5h00");
  });

  it("adds nothing at 8 h or more, on a non-weekday, or for other employees", () => {
    const rows = run([[
      row("a", "06:00", "15:00", "9h00"),
      row("b", "08:00", "10:00", "2h00", { job_date: "2026-11-07", employee_day_minimum_minutes: 0 }),
      row("c", "08:00", "10:00", "2h00", { employee_name: "Luc", employee_email: "l@x.test", employee_day_minimum_minutes: 0 }),
    ]]);
    expect(rows.map((r) => r["Minimum 8 h (min)"])).toEqual([0, 0, 0]);
    expect(rows[2]["Heures payées"]).toBe("2h00");
  });
});

describe("Google script — KM retour column", () => {
  const base = (id, extra = {}) => row(id, "08:00", "11:00", "3h00", { employee_day_minimum_minutes: 0, ...extra });

  it("writes the return km beside the outbound km", () => {
    const [a] = run([[base("a", { km_aller: 97, km_retour: 33 })]]);
    expect(a["KM"]).toBe(97);
    expect(a["KM retour"]).toBe(33);
  });

  it("a re-send fills the empty return km of an older row, once, without a duplicate row", () => {
    const rows = run([[base("a")], [base("a", { km_retour: 12 })], [base("a", { km_retour: 99 })]]);
    expect(rows).toHaveLength(1);
    expect(rows[0]["KM retour"]).toBe(12);
  });

  it("never overwrites a return km already written", () => {
    const rows = run([[base("a", { km_retour: 5 })], [base("a", { km_retour: 8 })]]);
    expect(rows[0]["KM retour"]).toBe(5);
  });
});

describe("Google script — Zone and Entrepôt columns", () => {
  const job = (id, extra = {}) => row(id, "08:00", "11:00", "3h00", { employee_day_minimum_minutes: 0, ...extra });

  it("writes the zone and the entrepôt of the job's day", () => {
    const [a] = run([[job("a", { zone: "Rive-Sud 1", warehouse: "Entrepôt Laval" })]]);
    expect(a["Zone"]).toBe("Rive-Sud 1");
    expect(a["Entrepôt"]).toBe("Entrepôt Laval");
  });
  it("a re-send fills the empty zone of an older row, never overwrites one", () => {
    const rows = run([[job("a")], [job("a", { zone: "Rive-Sud 1", warehouse: "Entrepôt Laval" })], [job("a", { zone: "Autre", warehouse: "Autre" })]]);
    expect(rows).toHaveLength(1);
    expect(rows[0]["Zone"]).toBe("Rive-Sud 1");
    expect(rows[0]["Entrepôt"]).toBe("Entrepôt Laval");
  });
});

describe("Google script — Temps retour column", () => {
  const job = (id, extra = {}) => row(id, "08:00", "11:00", "3h00", { employee_day_minimum_minutes: 0, ...extra });

  it("writes the billable return time in minutes", () => {
    const [a] = run([[job("a", { return_time_minutes: 45, km_retour: 30 })]]);
    expect(a["Temps retour (min)"]).toBe(45);
    expect(a["KM retour"]).toBe(30);
  });
  it("a re-send fills the empty return time of an older row as a number, never overwrites one", () => {
    const rows = run([[job("a")], [job("a", { return_time_minutes: "30" })], [job("a", { return_time_minutes: 60 })]]);
    expect(rows).toHaveLength(1);
    expect(rows[0]["Temps retour (min)"]).toBe(30);
  });
});

describe("Google script — Secteur column (V2.4.424)", () => {
  const job = (id, extra = {}) => row(id, "08:00", "11:00", "3h00", { employee_day_minimum_minutes: 0, ...extra });

  it("writes the CCQ sector of the sheet", () => {
    const [a] = run([[job("a", { sector: "RES" })]]);
    expect(a["Secteur"]).toBe("RES");
  });
  it("a re-send fills the empty sector of an older row, never overwrites one", () => {
    const rows = run([[job("a")], [job("a", { sector: "IC" })], [job("a", { sector: "GCV" })]]);
    expect(rows).toHaveLength(1);
    expect(rows[0]["Secteur"]).toBe("IC");
  });
});
