import { describe, expect, it } from "vitest";
import {
  NO_ZONE, buildStatsModel, filterStatsJobs, formatClock, formatMinutes, formatPercent, isClientOt, presetRange,
  rankEmployees, statsJob, withLocations, zoneStats,
} from "./field-stats";

// Invented people only (Loi 25).
const names = new Map([["u1", "Personne Exemple"], ["u2", "Autre Exemple"]]);
let seq = 0;
const job = (over = {}) => ({
  id: `j${(seq += 1)}`, user_id: "u1", job_date: "2026-12-07", status: "approved", ot: "270825",
  depart: "07:00", arrivee: "07:30", fin: "09:00", km_aller: 20, km_retour: 0, return_time_minutes: 0, ...over,
});

describe("statsJob", () => {
  it("splits route and terrain like the Sheet", () => {
    const j = statsJob(job());
    expect(j).toMatchObject({ total: 120, route: 30, onsite: 90, arrOk: true, km: 20 });
  });
  it("a Fin at or before Départ ends the next day", () => {
    expect(statsJob(job({ depart: "22:00", arrivee: "22:30", fin: "01:00" })).total).toBe(180);
  });
  it("an arrival outside the job is not counted as route", () => {
    const j = statsJob(job({ arrivee: "10:00" }));
    expect(j.arrOk).toBe(false);
    expect(j.route).toBe(0);
  });
});

describe("buildStatsModel", () => {
  it("computes efficiency over the jobs whose arrival is counted", () => {
    const m = buildStatsModel([
      job(),
      job({ depart: "09:00", arrivee: "09:30", fin: "11:00" }),
      job({ depart: "12:00", arrivee: null, fin: "13:00" }),
    ], names);
    expect(m.kpi.totalMin).toBe(300);
    expect(m.kpi.routePct).toBeCloseTo(60 / 240);
    expect(m.kpi.efficiency).toBeCloseTo(1 - 60 / 240);
    expect(m.emps[0].name).toBe("Personne Exemple");
    expect(m.kpi.personDays).toBe(1);
  });

  it("counts the minutes past 8 h of each person-day", () => {
    const m = buildStatsModel([job({ depart: "06:00", arrivee: "06:30", fin: "15:30" })], names);
    expect(m.kpi.otMin).toBe(90);
  });

  it("raises the Sheet's alerts", () => {
    const m = buildStatsModel([
      job({ id: "a", depart: "07:00", arrivee: "07:05", fin: "09:00", km_aller: 30 }), // 360 km/h
      job({ id: "b", depart: "08:30", arrivee: "08:40", fin: "10:00", ot: "123456", km_aller: 5 }), // overlaps a
      job({ id: "c", user_id: "u2", depart: null, fin: "10:00" }),
      job({ id: "d", user_id: "u2", job_date: "2026-12-08", depart: "07:00", arrivee: "08:00", fin: "08:30", km_aller: 0 }),
    ], names);
    const codes = (id) => m.jobs.find((j) => j.id === id).alerts.map((a) => a.code);
    expect(codes("a")).toEqual(expect.arrayContaining(["speed", "overlap"]));
    expect(codes("b")).toContain("overlap");
    expect(codes("c")).toEqual(["missingHours"]);
    expect(codes("d")).toEqual(expect.arrayContaining(["routeNoKm", "routeShare"]));
    expect(m.kpi.critical).toBe(3);
    expect(m.alertJobs[0].sev).toBe(3);
  });

  it("no speed alert for an internal OT", () => {
    const m = buildStatsModel([job({ ot: "Entrepôt", arrivee: "07:05", km_aller: 30 })], names);
    expect(m.jobs[0].alerts.map((a) => a.code)).not.toContain("speed");
    expect(isClientOt("Entrepôt")).toBe(false);
  });

  it("groups by CCQ week with the change from the previous week", () => {
    const m = buildStatsModel([job({ job_date: "2026-11-30" }), job({ job_date: "2026-12-07", fin: "11:00" })], names);
    expect(m.weeks).toHaveLength(2);
    expect(m.weeks[1].delta).toBeCloseTo(1);
  });
});

describe("zones", () => {
  const history = [
    { user_id: "u1", zone_id: "z1", warehouse_group_id: "w1", effective_from: "2000-01-01" },
    { user_id: "u1", zone_id: "z2", warehouse_group_id: "w1", effective_from: "2026-12-08" },
  ];
  const jobs = withLocations([job(), job({ job_date: "2026-12-08" }), job({ user_id: "u2" })], history);

  it("takes the zone in force on the job's day", () => {
    expect(jobs.map((j) => j.zoneId)).toEqual(["z1", "z2", null]);
  });
  it("filters by zone, without zone and by person", () => {
    expect(filterStatsJobs(jobs, { zone: "z1" })).toHaveLength(1);
    expect(filterStatsJobs(jobs, { zone: NO_ZONE })).toHaveLength(1);
    expect(filterStatsJobs(jobs, { userId: "u1" })).toHaveLength(2);
  });
  it("puts « Sans zone » last", () => {
    const rows = zoneStats(jobs, [{ id: "z1", name: "Nord" }, { id: "z2", name: "Sud" }], [{ id: "w1", name: "Entrepôt A" }]);
    expect(rows.at(-1).key).toBe(NO_ZONE);
    expect(rows[0].warehouses).toEqual(["Entrepôt A"]);
    expect(rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1);
  });
});

describe("helpers", () => {
  it("ranks and formats", () => {
    const emps = [{ name: "B", total: 10, jobs: 1 }, { name: "A", total: 20, jobs: 3 }];
    expect(rankEmployees(emps, "total").map((e) => e.name)).toEqual(["A", "B"]);
    expect(rankEmployees(emps, "name", true).map((e) => e.name)).toEqual(["A", "B"]);
    expect(formatMinutes(485)).toBe("8h05");
    expect(formatPercent(0.1234)).toBe("12,3 %");
    expect(formatPercent(null)).toBe("—");
    expect(formatClock(1500)).toBe("01:00");
  });
  it("presets are Sunday → Saturday weeks", () => {
    expect(presetRange("thisWeek", "2026-12-10")).toEqual({ from: "2026-12-06", to: "2026-12-10" });
    expect(presetRange("lastWeek", "2026-12-10")).toEqual({ from: "2026-11-29", to: "2026-12-05" });
    expect(presetRange("weeks4", "2026-12-10").from).toBe("2026-11-15");
  });
});
