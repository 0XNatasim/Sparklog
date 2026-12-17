// Statistiques « Efficacité »: Hilo 4000 W-only jobs, thermostats against the time at the client (invented data).
import { describe, expect, it } from "vitest";
import { buildHiloEfficiency, hiloOnlyJobs } from "@/lib/hilo-efficiency";
import { statsJob } from "@/lib/field-stats";

const job = (id, userId, date, arrivee, fin, ret = 0) => statsJob({ id, user_id: userId, job_date: date, ot: "270000", depart: "07:00", arrivee, fin, return_time_minutes: ret });
const item = (jobId, code, done) => ({ job_id: jobId, code, done });

describe("hilo efficiency", () => {
  const jobs = [
    job("a", "u1", "2026-12-14", "07:30", "08:30"), // 60 min, 3 × 4000W → 20 min each
    job("b", "u2", "2026-12-14", "07:30", "09:30", 30), // 120 − 30 = 90 min, 3 × 4000W → 30 min each
    job("c", "u1", "2026-12-15", "07:30", "08:30"), // 4000W + CCE: not counted
    job("d", "u2", "2026-12-15", "07:30", "08:30"), // 0/1 only: nothing installed
    job("e", "u2", "2026-12-21", null, "08:30"), // arrival unknown: not counted
  ];
  const items = [
    item("a", "EQ000016", 3), item("b", "EQ000016", 3),
    item("c", "EQ000016", 2), item("c", "EQ000026", 1),
    item("d", "EQ000016", 0), item("e", "EQ000016", 2),
    item("b", "EQ000040", 0), // listed, not installed: the job stays Hilo-4000-only
  ];

  it("keeps only jobs whose installed devices are all Hilo 4000 W", () => {
    expect(hiloOnlyJobs(jobs, items).map((r) => [r.id, r.count, r.client])).toEqual([["a", 3, 60], ["b", 3, 90]]);
  });

  it("without a reference, 100 % = the average of the jobs shown", () => {
    const eff = buildHiloEfficiency({ jobs, items });
    expect(eff.baseSource).toBe("average");
    expect(eff.base).toBe(25);
    expect(eff.overall.efficiency).toBeCloseTo(1);
    expect(eff.byUser.get("u1").efficiency).toBeCloseTo(1.25);
    expect(eff.byUser.get("u2").efficiency).toBeCloseTo(75 / 90);
    expect(eff.byWeek.get("2026-12-13").jobs).toBe(2);
  });

  it("with the typed reference, efficiency = thermostats × reference ÷ client time", () => {
    const eff = buildHiloEfficiency({ jobs, items, refMinutes: 20 });
    expect(eff.baseSource).toBe("ref");
    expect(eff.overall.efficiency).toBeCloseTo(120 / 150);
    expect(eff.byUser.get("u1").efficiency).toBeCloseTo(1);
  });

  it("no matching job = no figure, never a guess", () => {
    const eff = buildHiloEfficiency({ jobs, items: [] });
    expect(eff.baseSource).toBeNull();
    expect(eff.overall.efficiency).toBeNull();
  });
});
