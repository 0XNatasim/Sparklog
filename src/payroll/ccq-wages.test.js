import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("../supabaseClient", () => ({ supabase: {} }));
import { ccqWageOn, payrollBaseRate, setCcqWageSnapshots } from "./ccq-wages.js";
import { computeEmployeeWeekTalon } from "./employee-week.js";
import { changePoints, regularRatesByAnnex } from "../lib/ccq-wages-load.js";
import fixture from "../lib/ccq-rates-2026-12-11.fixture.json";

const SNAPS = [
  { date: "2026-06-19", sector: "C", skill: "6", rates: { C3: 50.79, C6: 53.2 } },
  { date: "2026-06-19", sector: "C", skill: "1", rates: { C3: 25.4, C6: 26.6 } },
  // Invented raise, to show the rate follows the week.
  { date: "2027-04-25", sector: "C", skill: "6", rates: { C3: 52.5, C6: 55 } },
];

afterEach(() => setCcqWageSnapshots([]));

describe("ccqWageOn", () => {
  it("takes the latest snapshot on or before the date", () => {
    setCcqWageSnapshots(SNAPS);
    expect(ccqWageOn({ level: "compagnon", annex: "C3", date: "2027-04-24" })).toMatchObject({ rate: 50.79, source: "snapshot", asOf: "2026-06-19" });
    expect(ccqWageOn({ level: "compagnon", annex: "C3", date: "2027-04-25" })).toMatchObject({ rate: 52.5, asOf: "2027-04-25" });
    expect(ccqWageOn({ level: "compagnon", annex: "C6", date: "2027-05-01" }).rate).toBe(55);
    expect(ccqWageOn({ level: "apprenti_1", annex: "C3", date: "2026-12-06" }).rate).toBe(25.4);
  });

  it("falls back to the coded C3 grid before the first snapshot, never for another annex", () => {
    setCcqWageSnapshots(SNAPS);
    expect(ccqWageOn({ level: "apprenti_4", annex: "C3", date: "2026-12-06" })).toMatchObject({ rate: 43.17, source: "coded" });
    expect(ccqWageOn({ level: "compagnon", annex: "", date: "2026-01-04" })).toMatchObject({ rate: 50.79, source: "coded", annex: "C3" });
    expect(ccqWageOn({ level: "apprenti_4", annex: "C6", date: "2026-12-06" }).rate).toBeNull();
  });
});

describe("payrollBaseRate", () => {
  it("ignores the profile's rate for a CCQ employee, keeps it for non-CCQ roles", () => {
    setCcqWageSnapshots(SNAPS);
    expect(payrollBaseRate({ role: "employee", apprentice_level: "compagnon", wage_schedule: "C3", hourly_rate: 60 }, "2026-12-06").rate).toBe(50.79);
    expect(payrollBaseRate({ role: "foreman", apprentice_level: "compagnon", wage_schedule: "C3", hourly_rate: 60 }, "2027-05-02").rate).toBe(52.5);
    expect(payrollBaseRate({ role: "admin", hourly_rate: 30 }, "2026-12-06")).toMatchObject({ rate: 30, source: "profile" });
    expect(payrollBaseRate({ role: "subcontractor_1", apprentice_level: "compagnon", hourly_rate: 90 }, "2026-12-06").rate).toBe(90);
    expect(payrollBaseRate({ role: "owner", apprentice_level: "compagnon", hourly_rate: 51 }, "2026-12-06").rate).toBe(51);
  });

  it("uses the profile's rate with a review reason when no CCQ rate is known", () => {
    const r = payrollBaseRate({ role: "employee", apprentice_level: "compagnon", wage_schedule: "C6", hourly_rate: 53 }, "2026-12-06");
    expect(r).toMatchObject({ rate: 53, source: "profileFallback" });
    expect(r.reviewReason).toMatch(/Taux CCQ introuvable/);
  });
});

describe("computeEmployeeWeekTalon takes the CCQ rate of the week", () => {
  const jobs = [{ id: "a", job_date: "2027-04-26", depart: "07:00", arrivee: "07:00", fin: "15:00", return_time_minutes: 0, km_total: 0 }];
  it("pays the CCQ rate, not the profile's", () => {
    setCcqWageSnapshots(SNAPS);
    const profile = { role: "employee", apprentice_level: "compagnon", wage_schedule: "C3", hourly_rate: 99 };
    const t = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2027-04-25" });
    expect(t.pay.baseRate).toBe(52.5);
    expect(t.pay.rateSource).toBe("snapshot");
    expect(t.result.reviewReasons || []).not.toContain(expect.stringMatching(/Taux CCQ introuvable/));
  });
  it("flags the talon when the CCQ rate is unknown", () => {
    const profile = { role: "employee", apprentice_level: "compagnon", wage_schedule: "C6", hourly_rate: 53 };
    const t = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2027-04-25" });
    expect(t.pay.baseRate).toBe(53);
    expect(t.result.requiresReview).toBe(true);
    expect(t.result.reviewReasons.join(" ")).toMatch(/Taux CCQ introuvable/);
  });
});

describe("loader helpers", () => {
  it("keeps the first day of each run of identical content", () => {
    const rows = [
      { id: 3, rates_to_date: "2026-06-21", sector_id: "C", skill_id: "6", content_hash: "a" },
      { id: 1, rates_to_date: "2026-06-19", sector_id: "C", skill_id: "6", content_hash: "a" },
      { id: 4, rates_to_date: "2026-07-02", sector_id: "C", skill_id: "6", content_hash: "b" },
      { id: 2, rates_to_date: "2026-06-19", sector_id: "C", skill_id: "1", content_hash: "a" },
    ];
    expect(changePoints(rows).map((r) => r.id)).toEqual([1, 2, 4]);
  });
  it("reads the regular rate of each annex of a real CCQ response", () => {
    expect(regularRatesByAnnex(fixture["C:6"])).toEqual({ C3: 50.79, C6: 53.2 });
    expect(regularRatesByAnnex(fixture["D:6"]).R).toBe(47.85);
    expect(regularRatesByAnnex(null)).toEqual({});
  });
});
