import { describe, expect, it } from "vitest";
import { OVERTIME_JOB_STATUSES, overtimeFileName, overtimeHtml, overtimeLines, overtimeTable, overtimeTotals } from "./overtime-export";

const days = ["2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"]; // Sunday → Saturday
const t = (key) => ({ "live.week.employee": "Employé", "overtimeExport.day": "Jour", "overtimeExport.x15": "1,5x", "overtimeExport.x20": "2x", "overtimeExport.all": "Total", "overtimeExport.totals": "Total", "overtimeExport.title": "Temps supplémentaire de la semaine", "overtimeExport.note": "note", "overtimeExport.empty": "Aucun" }[key] ?? key);
const job = (id, user_id, job_date, depart, fin, ot = "", returnMinutes = 0) => ({ id, user_id, job_date, ot, depart, arrivee: null, fin, return_time_minutes: returnMinutes, km_total: 0, km_aller: 0, km_retour: 0, status: "approved" });
const people = [
  { id: "a", full_name: "Zélie Test", role: "employee" },
  { id: "b", full_name: "Alex Test", role: "employee" },
  { id: "c", full_name: "Sans Heures", role: "employee" },
];
const one = [{ id: "a", full_name: "Employé Test", role: "employee" }];

describe("overtime lines (one per employee, day and OT)", () => {
  // Alex: Monday 10 h (OT 111111) ; Zélie: Monday 9 h 30 (OT 222222) and Tuesday 9 h (OT 333333) ; « Sans Heures »: exactly 8 h, no overtime.
  const lines = overtimeLines({
    people,
    jobs: [
      job("1", "b", "2026-11-23", "06:00:00", "16:00:00", "111111"),
      job("2", "a", "2026-11-23", "06:00:00", "15:30:00", "222222"),
      job("3", "a", "2026-11-24", "06:00:00", "15:00:00", "333333"),
      job("4", "c", "2026-11-23", "06:00:00", "14:00:00", "444444"),
    ],
    days,
  });

  it("keeps only what has overtime, sorted by employee then day", () => {
    expect(lines.map((l) => [l.name, l.date, l.ot])).toEqual([["Alex Test", "2026-11-23", "111111"], ["Zélie Test", "2026-11-23", "222222"], ["Zélie Test", "2026-11-24", "333333"]]);
  });

  it("splits the first overtime hour of the week at 1,5x and the rest at 2x (the engine's own rule)", () => {
    expect(lines[0]).toMatchObject({ ot50: 60, ot100: 60, total: 120 });
  });

  it("totals the columns", () => {
    expect(overtimeTotals(lines).total).toBe(lines.reduce((sum, l) => sum + l.total, 0));
  });

  it("sorts each employee's days Monday → Friday, then Saturday, then Sunday", () => {
    const weekend = overtimeLines({
      people: one,
      jobs: [
        job("1", "a", "2026-11-22", "06:00:00", "16:00:00", "111111"), // Sunday
        job("2", "a", "2026-11-28", "06:00:00", "16:00:00", "222222"), // Saturday
        job("3", "a", "2026-11-25", "06:00:00", "16:00:00", "333333"), // Wednesday
        job("4", "a", "2026-11-23", "06:00:00", "16:00:00", "444444"), // Monday
      ],
      days,
    });
    expect(weekend.map((l) => l.date)).toEqual(["2026-11-23", "2026-11-25", "2026-11-28", "2026-11-22"]);
  });

  it("a week with no overtime gives no line", () => {
    expect(overtimeLines({ people, jobs: [job("4", "c", "2026-11-23", "06:00:00", "14:00:00")], days })).toEqual([]);
  });

  it("the loader reads the submitted, updated and approved jobs only (a draft is not work yet)", () => {
    expect(OVERTIME_JOB_STATUSES).toEqual(["submitted", "updated", "approved"]);
  });
});

describe("hours per OT and per day", () => {
  const jobsOt = [
    job("1", "a", "2026-11-23", "06:00:00", "17:00:00", "111111"), // Monday 11 h: 3 h over
    job("2", "a", "2026-11-24", "06:00:00", "16:00:00", "222222"), // Tuesday 10 h: 2 h over
    job("3", "a", "2026-11-25", "06:00:00", "14:00:00", "222222"), // Wednesday 8 h: none
  ];
  const lines = overtimeLines({ people: one, jobs: jobsOt, days });

  it("gives one line per OT and per day; a day with no overtime is not listed", () => {
    expect(lines.map((l) => [l.date, l.ot, l.ot50, l.ot100, l.total])).toEqual([["2026-11-23", "111111", 60, 120, 180], ["2026-11-24", "222222", 0, 120, 120]]);
  });

  it("the same OT on two days is two lines (the day is in its own column)", () => {
    const two = overtimeLines({ people: one, jobs: [job("1", "a", "2026-11-23", "06:00:00", "17:00:00", "111111"), job("2", "a", "2026-11-24", "06:00:00", "17:00:00", "111111")], days });
    expect(two.map((l) => [l.date, l.ot])).toEqual([["2026-11-23", "111111"], ["2026-11-24", "111111"]]);
  });

  it("two jobs of one day on one OT are one line, on two OT two lines", () => {
    const same = overtimeLines({ people: one, jobs: [job("1", "a", "2026-11-23", "06:00:00", "12:00:00", "111111"), job("2", "a", "2026-11-23", "12:00:00", "17:00:00", "111111")], days });
    expect(same).toHaveLength(1);
    const other = overtimeLines({ people: one, jobs: [job("1", "a", "2026-11-23", "06:00:00", "12:00:00", "111111"), job("2", "a", "2026-11-23", "12:00:00", "17:00:00", "222222")], days });
    expect(other.map((l) => l.ot)).toEqual(["222222"]); // only the job that crosses the 8 h carries overtime
  });

  it("a job without an OT is listed as « sans OT »", () => {
    const l = overtimeLines({ people: one, jobs: [job("1", "a", "2026-11-23", "06:00:00", "17:00:00", "")], days });
    expect(overtimeTable(l, t).rows[0][2]).toBe("overtimeExport.noOt");
  });

  it("shows the return paid without benefits of the job that has overtime, and keeps it out of the total", () => {
    const [l] = overtimeLines({ people: one, jobs: [job("1", "a", "2026-11-23", "06:00:00", "16:00:00", "111111", 30)], days });
    expect(l.ret).toBe(30);
    expect(l.total).toBe(l.ot50 + l.ot100);
  });

  it("ignores a day outside the week", () => {
    expect(overtimeLines({ people: one, jobs: [job("1", "a", "2026-12-05", "06:00:00", "17:00:00", "111111")], days })).toEqual([]);
  });
});

describe("spreadsheet table", () => {
  const lines = overtimeLines({ people: one, jobs: [job("1", "a", "2026-11-23", "06:00:00", "16:00:00", "111111", 30)], days }); // 10 h with 30 min of return: 9 h 30 worked
  const { headers, rows } = overtimeTable(lines, t);

  it("has one header line with the day in its own column", () => {
    expect(headers).toEqual([["Employé", "Jour", "overtimeExport.ot", "1,5x", "2x", "overtimeExport.return", "Total"]]);
  });

  it("writes the day, the OT, hours as durations in minutes (empty cell instead of 0) and a totals line", () => {
    const hm = (v) => ({ v, style: "duration" });
    expect([rows[0][0], rows[0][2], ...rows[0].slice(3)]).toEqual(["Employé Test", "111111", hm(60), hm(30), hm(30), hm(90)]);
    expect(rows[0][1]).toMatch(/23/);
    expect(rows[1]).toEqual(["Total", "", "", hm(60), hm(30), hm(30), hm(90)]);
  });

  it("has no totals line without a line", () => {
    expect(overtimeTable([], t).rows).toEqual([]);
  });
});

describe("file name and printable page", () => {
  it("names the file after the week", () => {
    expect(overtimeFileName("2026-11-22", "2026-11-28", "xlsx")).toBe("temps supp 2026-11-22 au 2026-11-28.xlsx");
    expect(overtimeFileName("2026-11-22", "2026-11-28", "pdf")).toBe("temps supp 2026-11-22 au 2026-11-28.pdf");
  });
  it("prints the lines with the day and the OT, hours as 1h00, and escapes what is written", () => {
    const lines = overtimeLines({ people: [{ id: "a", full_name: "<b>Éric</b> & Cie", role: "employee" }], jobs: [job("1", "a", "2026-11-23", "06:00:00", "16:00:00", "<i>x</i>")], days });
    const html = overtimeHtml({ lines, weekStart: "2026-11-22", weekEnd: "2026-11-28", t });
    expect(html).toContain("&lt;b&gt;Éric&lt;/b&gt; &amp; Cie");
    expect(html).toContain("&lt;i&gt;x&lt;/i&gt;");
    expect(html).not.toContain("<b>Éric");
    expect(html).toContain("1h00");
    expect(html).toContain("2026-11-22 → 2026-11-28");
  });
  it("says so when there is no overtime", () => {
    expect(overtimeHtml({ lines: [], weekStart: "a", weekEnd: "b", t })).toContain("Aucun");
  });
});
