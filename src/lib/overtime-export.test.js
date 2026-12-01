import { describe, expect, it } from "vitest";
import { OVERTIME_JOB_STATUSES, overtimeFileName, overtimeHtml, overtimeTable, overtimeWeekRows, overtimeTotals, overtimeWidths, shownDayIndexes } from "./overtime-export";

const days = ["2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"]; // Sunday → Saturday
const t = (key) => ({ "live.week.employee": "Employé", "live.week.total": "Total", "overtimeExport.x15": "1,5x", "overtimeExport.x20": "2x", "overtimeExport.all": "Total", "overtimeExport.totals": "Total", "overtimeExport.title": "Temps supplémentaire de la semaine", "overtimeExport.note": "note", "overtimeExport.empty": "Aucun" }[key] ?? key);
const job = (id, user_id, job_date, depart, fin, ot = "") => ({ id, user_id, job_date, ot, depart, arrivee: null, fin, return_time_minutes: 0, km_total: 0, km_aller: 0, km_retour: 0, status: "approved" });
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
    expect(alex.days[1]).toMatchObject({ ot50: 60, ot100: 60, ret: 0 }); // Monday
    expect(alex.ot50 + alex.ot100).toBe(120);
    expect(alex.total).toBe(120);
    expect(alex.days[0]).toMatchObject({ ot50: 0, ot100: 0, ret: 0, ots: "" });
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

describe("OT numbers", () => {
  const one = [{ id: "a", full_name: "Numéro Test", role: "employee" }];
  const jobs = [
    job("1", "a", "2026-11-24", "06:00:00", "16:00:00", "OT-300000"), // Tuesday, 2 h over
    job("2", "a", "2026-11-23", "06:00:00", "16:00:00", "270185"), // Monday, 2 h over
    job("3", "a", "2026-11-25", "06:00:00", "16:00:00", "270185"), // Wednesday, same OT again, overtime again
    job("4", "a", "2026-11-26", "06:00:00", "14:00:00", "999999"), // exactly 8 h: no overtime, not listed
    job("5", "a", "2026-11-27", "06:00:00", "16:00:00", ""), // no OT written
  ];

  it("gives, for each day, the OT of the jobs that carry overtime that day (so the owner sees which OT is on which day)", () => {
    const [row] = overtimeWeekRows({ people: one, jobs, days });
    expect(row.days.map((day) => day.ots)).toEqual(["", "270185", "OT-300000", "270185", "", "", ""]);
    expect(row.ots).toBe("270185, OT-300000"); // the week, each once
  });

  it("two OT on the same day with overtime are both listed that day", () => {
    const [row] = overtimeWeekRows({ people: one, jobs: [job("1", "a", "2026-11-23", "06:00:00", "12:00:00", "111111"), job("2", "a", "2026-11-23", "12:00:00", "17:00:00", "222222")], days });
    expect(row.days[1].ots).toBe("222222"); // only the job that carries the overtime
  });

  it("writes them in the OT column of their day in the spreadsheet, and in the printed page", () => {
    const rows = overtimeWeekRows({ people: one, jobs, days });
    const { rows: body } = overtimeTable(rows, days, t);
    expect(body[0][4]).toBe("270185"); // Monday OT column
    expect(body[0][8]).toBe("OT-300000"); // Tuesday OT column
    expect(body[body.length - 1][4]).toBe(""); // the totals line has none
    expect(overtimeHtml({ rows, days, weekStart: "a", weekEnd: "b", t })).toContain("OT-300000");
  });

  it("escapes what is written as an OT", () => {
    const rows = overtimeWeekRows({ people: one, jobs: [job("1", "a", "2026-11-23", "06:00:00", "16:00:00", "<i>x</i>")], days });
    const html = overtimeHtml({ rows, days, weekStart: "a", weekEnd: "b", t });
    expect(html).toContain("&lt;i&gt;x&lt;/i&gt;");
    expect(html).not.toContain("<i>x</i>");
  });
});

describe("return time beside the overtime", () => {
  const withReturn = (job_date, fin, returnMinutes) => ({ ...job("r" + job_date, "a", job_date, "06:00:00", fin), return_time_minutes: returnMinutes });
  const one = [{ id: "a", full_name: "Retour Test", role: "employee" }];

  it("shows the return paid without benefits on a day that has overtime, and keeps it out of the overtime", () => {
    // Monday 06:00-16:00 with 30 min of return: 9 h 30 of work = 1 h 30 of overtime, the 30 min of return are not overtime.
    const [row] = overtimeWeekRows({ people: one, jobs: [withReturn("2026-11-23", "16:00:00", 30)], days });
    expect(row.days[1]).toMatchObject({ ot50: 60, ot100: 30, ret: 30 });
    expect(row.ret).toBe(30);
    expect(row.total).toBe(90); // the return is not in the overtime total
  });

  it("ignores the return of a day without overtime", () => {
    const [row] = overtimeWeekRows({ people: one, jobs: [withReturn("2026-11-23", "16:00:00", 30), withReturn("2026-11-24", "14:00:00", 45)], days });
    expect(row.days[2]).toMatchObject({ ot50: 0, ot100: 0, ret: 0 }); // Tuesday: 8 h worked incl. a return, no overtime
    expect(row.ret).toBe(30);
  });

  it("writes it in its own column and prints it", () => {
    const rows = overtimeWeekRows({ people: one, jobs: [withReturn("2026-11-23", "16:00:00", 30)], days });
    const { rows: body } = overtimeTable(rows, days, t);
    expect(body[0][3]).toBe(0.5); // Monday « Retour »
    expect(body[0][23]).toBe(0.5); // total « Retour »
    expect(body[0][24]).toBe(1.5); // total overtime
    expect(overtimeHtml({ rows, days, weekStart: "a", weekEnd: "b", t })).toContain("0h30");
  });
});

describe("Saturday and Sunday", () => {
  const one = [{ id: "a", full_name: "Fin Semaine", role: "employee" }];
  const weekdays = [job("1", "a", "2026-11-23", "06:00:00", "16:00:00", "111111")];
  const dayLabels = (rows) => overtimeTable(rows, days, t).headers[0].filter(Boolean).slice(1, -1);

  it("are left out when nobody has overtime on them", () => {
    const rows = overtimeWeekRows({ people: one, jobs: weekdays, days });
    expect(shownDayIndexes(rows, days)).toEqual([1, 2, 3, 4, 5]); // Monday → Friday
    expect(dayLabels(rows)).toHaveLength(5);
    expect(overtimeWidths(rows, days)).toHaveLength(1 + 5 * 4 + 4);
  });

  it("a Saturday with overtime is shown (and only that weekend day)", () => {
    const rows = overtimeWeekRows({ people: one, jobs: [...weekdays, job("2", "a", "2026-11-28", "06:00:00", "10:00:00", "222222")], days });
    expect(shownDayIndexes(rows, days)).toEqual([1, 2, 3, 4, 5, 6]);
    const { rows: body } = overtimeTable(rows, days, t);
    expect(body[0][22]).toBe(4); // Saturday is the 6th day shown: the week's first overtime hour went on Monday, so its 4 h are at 2x
  });

  it("a Sunday with overtime is shown first", () => {
    const rows = overtimeWeekRows({ people: one, jobs: [...weekdays, job("2", "a", "2026-11-22", "06:00:00", "10:00:00", "333333")], days });
    expect(shownDayIndexes(rows, days)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(overtimeHtml({ rows, days, weekStart: "a", weekEnd: "b", t })).toContain("333333");
  });

  it("the printed page leaves them out too", () => {
    const rows = overtimeWeekRows({ people: one, jobs: weekdays, days });
    const html = overtimeHtml({ rows, days, weekStart: "a", weekEnd: "b", t });
    expect(html).not.toContain("Sun 22 Nov");
    expect(html).not.toContain("Sat 28 Nov");
    expect(html).toContain("Mon 23 Nov");
  });
});

describe("spreadsheet table", () => {
  const rows = overtimeWeekRows({ people, jobs, days });
  const { headers, merges, rows: body } = overtimeTable(rows, days, t);

  it("has a two-line header, a day over its four columns, and a total over four", () => {
    expect(headers).toHaveLength(2);
    expect(headers[0][0]).toBe("Employé");
    expect(headers[1].slice(1, 5)).toEqual(["1,5x", "2x", "overtimeExport.return", "overtimeExport.ot"]);
    expect(merges).toContain("A1:A2");
    expect(merges).toContain("B1:E1"); // Monday (the weekend is hidden): 1,5x · 2x · Retour · OT
    expect(merges).toContain("F1:I1");
    expect(merges).toContain("V1:Y1"); // the total block (4 columns) starts after the 5 × 4 day columns
  });

  it("writes decimal hours, an empty cell for a day without overtime, and a totals line", () => {
    expect(body[0][0]).toBe("Alex Test");
    expect(body[0][17]).toBe(""); // Friday
    expect(body[0][1]).toBe(1); // Monday 1,5x = 1 h
    expect(body[0][2]).toBe(1); // Monday 2x = 1 h
    expect(body[0][3]).toBe(""); // no return that day
    expect(body[0][24]).toBe(2); // total overtime (1,5x + 2x)
    expect(body[body.length - 1][0]).toBe("Total");
    expect(body[body.length - 1][24]).toBe(4.5);
  });

  it("has no totals line without a row", () => {
    expect(overtimeTable([], days, t).rows).toEqual([]);
  });
});

describe("hours per OT", () => {
  const one = [{ id: "a", full_name: "Abdul Test", role: "employee" }];
  const jobsOt = [
    job("1", "a", "2026-11-23", "06:00:00", "17:00:00", "111111"), // Monday 11 h: 3 h over
    job("2", "a", "2026-11-24", "06:00:00", "16:00:00", "222222"), // Tuesday 10 h: 2 h over
    job("3", "a", "2026-11-25", "06:00:00", "14:00:00", "222222"), // Wednesday 8 h: none
  ];
  const [row] = overtimeWeekRows({ people: one, jobs: jobsOt, days });

  it("gives the 1,5x / 2x hours of each OT (an OT with no overtime is not listed)", () => {
    expect(row.byOt.map((slot) => [slot.ot, slot.ot50, slot.ot100, slot.total])).toEqual([["111111", 60, 120, 180], ["222222", 0, 120, 120]]);
    expect(row.byOt.reduce((sum, slot) => sum + slot.total, 0)).toBe(row.total); // the OT add up to the week
  });

  it("writes them under the weekly table in the spreadsheet and on the printed page, without changing the table", () => {
    const table = overtimeTable([row], days, t);
    expect(table.rows[table.rows.length - 1][0]).toBe("Total");
    expect(table.byOtRows[1].slice(0, 2)).toEqual(["overtimeExport.byOt", "overtimeExport.ot"]);
    expect(table.byOtRows[2]).toEqual(["Abdul Test", "111111", 1, 2, "", 3]);
    expect(table.byOtRows[3]).toEqual(["Abdul Test", "222222", "", 2, "", 2]);
    expect(overtimeHtml({ rows: [row], days, weekStart: "2026-11-22", weekEnd: "2026-11-28", t })).toContain("111111");
  });

  it("a job without an OT is listed as « sans OT »", () => {
    const [r] = overtimeWeekRows({ people: one, jobs: [job("1", "a", "2026-11-23", "06:00:00", "17:00:00", "")], days });
    expect(overtimeTable([r], days, t).byOtRows[2][1]).toBe("overtimeExport.noOt");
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
