import { describe, expect, it } from "vitest";
import { OVERTIME_JOB_STATUSES, overtimeFileName, overtimeHtml, overtimeTable, overtimeWeekRows, overtimeTotals } from "./overtime-export";

const days = ["2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"]; // Sunday → Saturday
const t = (key) => ({ "live.week.employee": "Employé", "live.week.total": "Total", "overtimeExport.x15": "1,5x", "overtimeExport.x20": "2x", "overtimeExport.all": "Total", "overtimeExport.totals": "Total", "overtimeExport.title": "Temps supplémentaire de la semaine", "overtimeExport.note": "note", "overtimeExport.empty": "Aucun" }[key] ?? key);
const job = (id, user_id, job_date, depart, fin) => ({ id, user_id, job_date, depart, arrivee: null, fin, return_time_minutes: 0, km_total: 0, km_aller: 0, km_retour: 0, status: "approved" });
const people = [
  { id: "a", full_name: "Zoé Test", role: "employee" },
  { id: "b", full_name: "Alex Test", role: "employee" },
  { id: "c", full_name: "Sans Heures", role: "employee" },
];
// Alex: Monday 10 h (2 h over the 8 h day) ; Zoé: Monday 9 h 30 and Tuesday 9 h ; nobody for « Sans Heures ».
const jobs = [
  job("1", "b", "2026-11-23", "06:00:00", "16:00:00"),
  job("2", "a", "2026-11-23", "06:00:00", "15:30:00"),
  job("3", "a", "2026-11-24", "06:00:00", "15:00:00"),
  job("4", "c", "2026-11-23", "06:00:00", "14:00:00"), // exactly 8 h: no overtime
];

describe("overtime of the week", () => {
  const rows = overtimeWeekRows({ people, jobs, days });

  it("keeps only the employees who have overtime, sorted by name", () => {
    expect(rows.map((row) => row.name)).toEqual(["Alex Test", "Zoé Test"]);
  });

  it("splits the first overtime hour of the week at 1,5x and the rest at 2x, per day (the engine's own rule)", () => {
    const alex = rows[0];
    expect(alex.days[1]).toEqual({ ot50: 60, ot100: 60 }); // Monday
    expect(alex.ot50 + alex.ot100).toBe(120);
    expect(alex.total).toBe(120);
    expect(alex.days[0]).toEqual({ ot50: 0, ot100: 0 });
  });

  it("adds the days of an employee who worked overtime twice", () => {
    const zoe = rows[1];
    expect(zoe.days[1].ot50 + zoe.days[1].ot100).toBe(90); // Monday 1 h 30
    expect(zoe.days[2].ot50 + zoe.days[2].ot100).toBe(60); // Tuesday 1 h
    expect(zoe.total).toBe(150);
    expect(zoe.ot50).toBe(60); // the first overtime hour of the week
    expect(zoe.ot100).toBe(90);
  });

  it("totals the columns and the days", () => {
    const totals = overtimeTotals(rows, days);
    expect(totals.total).toBe(270);
    expect(totals.days[1].ot50 + totals.days[1].ot100).toBe(210);
  });

  it("a week with no overtime gives no row", () => {
    expect(overtimeWeekRows({ people, jobs: [jobs[3]], days })).toEqual([]);
  });

  it("the loader reads the submitted, updated and approved jobs only (a draft is not work yet)", () => {
    expect(OVERTIME_JOB_STATUSES).toEqual(["submitted", "updated", "approved"]);
  });
});

describe("spreadsheet table", () => {
  const rows = overtimeWeekRows({ people, jobs, days });
  const { headers, merges, rows: body } = overtimeTable(rows, days, t);

  it("has a two-line header, a day over its two columns, and a total over three", () => {
    expect(headers).toHaveLength(2);
    expect(headers[0][0]).toBe("Employé");
    expect(headers[1].slice(1, 3)).toEqual(["1,5x", "2x"]);
    expect(merges).toContain("A1:A2");
    expect(merges).toContain("B1:C1");
    expect(merges).toContain("P1:R1"); // the total block (3 columns) starts after the 14 day columns
  });

  it("writes decimal hours, an empty cell for a day without overtime, and a totals line", () => {
    expect(body[0][0]).toBe("Alex Test");
    expect(body[0][1]).toBe(""); // Sunday
    expect(body[0][3]).toBe(1); // Monday 1,5x = 1 h
    expect(body[0][4]).toBe(1); // Monday 2x = 1 h
    expect(body[0][17]).toBe(2); // grand total
    expect(body[body.length - 1][0]).toBe("Total");
    expect(body[body.length - 1][17]).toBe(4.5);
  });

  it("has no totals line without a row", () => {
    expect(overtimeTable([], days, t).rows).toEqual([]);
  });
});

describe("file name and printable page", () => {
  it("names the file after the week", () => {
    expect(overtimeFileName("2026-11-22", "2026-11-28", "xlsx")).toBe("temps supp 2026-11-22 au 2026-11-28.xlsx");
    expect(overtimeFileName("2026-11-22", "2026-11-28", "pdf")).toBe("temps supp 2026-11-22 au 2026-11-28.pdf");
  });
  it("prints a table with the employees, hours as 1h00, and escapes the names", () => {
    const rows = overtimeWeekRows({ people: [{ id: "a", full_name: "<b>Éric</b> & Cie", role: "employee" }], jobs: [job("1", "a", "2026-11-23", "06:00:00", "16:00:00")], days });
    const html = overtimeHtml({ rows, days, weekStart: "2026-11-22", weekEnd: "2026-11-28", t });
    expect(html).toContain("&lt;b&gt;Éric&lt;/b&gt; &amp; Cie");
    expect(html).not.toContain("<b>Éric");
    expect(html).toContain("1h00");
    expect(html).toContain("2026-11-22 → 2026-11-28");
  });
  it("says so when there is no overtime", () => {
    expect(overtimeHtml({ rows: [], days, weekStart: "a", weekEnd: "b", t })).toContain("Aucun");
  });
});
