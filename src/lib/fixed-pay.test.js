import { describe, expect, it } from "vitest";
import { weeklyCosts } from "./employer-cost";
import { fixedPayDayHours, isFixedPayWeek, isPayrollEmployee } from "./fixed-pay";
import { computeEmployeeWeekTalon } from "@/payroll/employee-week.js";

const taxProfile = { fixedWeeklyHours: 40, fixedPayStart: "2026-10-01", eiExempt: true };

describe("fixed weekly pay helpers", () => {
  it("pays every week from the week holding the start date", () => {
    expect(isFixedPayWeek(taxProfile, "2026-09-26")).toBe(false);
    expect(isFixedPayWeek(taxProfile, "2026-10-03")).toBe(true);
    expect(isFixedPayWeek({ fixedWeeklyHours: 40 }, "2026-10-03")).toBe(false); // no start date: never
    // Coûts / Semaine / Mois list every fixed-pay week overlapping the range.
    const weeks = weeklyCosts({ start: "2026-09-20", end: "2026-10-14", profiles: [{ id: "k", role: "owner", hourly_rate: 51 }], taxProfiles: new Map([["k", taxProfile]]) });
    expect(weeks.map((w) => w.weekEnd)).toEqual(["2026-10-03", "2026-10-10", "2026-10-17"]);
  });

  it("stops after the week holding the end date (migration 0187)", () => {
    const bounded = { fixedWeeklyHours: 40, fixedPayStart: "2026-12-20", fixedPayEnd: "2027-01-02" };
    expect(isFixedPayWeek(bounded, "2026-12-19")).toBe(false);
    expect(isFixedPayWeek(bounded, "2026-12-26")).toBe(true);
    expect(isFixedPayWeek(bounded, "2027-01-02")).toBe(true);
    expect(isFixedPayWeek(bounded, "2027-01-09")).toBe(false);
    // An end in the middle of a week keeps that whole week.
    expect(isFixedPayWeek({ ...bounded, fixedPayEnd: "2027-01-07" }, "2027-01-09")).toBe(true);
  });

  it("pays a CCQ employee the fixed hours only inside the bounded period", () => {
    const profile = { id: "p", role: "foreman", hourly_rate: 50, apprentice_level: "compagnon" };
    const tax = { fixedWeeklyHours: 40, fixedPayStart: "2026-12-20", fixedPayEnd: "2027-01-02" };
    const inside = computeEmployeeWeekTalon({ profile, jobs: [], weekDate: "2026-12-27", taxProfile: tax });
    expect(inside.fixedPay).toBe(true);
    expect(inside.ccqAmounts).toBeNull();
    expect(inside.hours.regularHours).toBe(40);
    const job = { id: "j", user_id: "p", job_date: "2027-01-04", depart: "07:00", fin: "15:00", status: "approved", return_time_minutes: 0 };
    const after = computeEmployeeWeekTalon({ profile, jobs: [job], weekDate: "2027-01-03", taxProfile: tax });
    expect(after.fixedPay).toBeFalsy();
  });

  it("puts the owner in the payroll run only with fixed pay", () => {
    expect(isPayrollEmployee({ role: "owner" }, null)).toBe(false);
    expect(isPayrollEmployee({ role: "owner" }, taxProfile)).toBe(true);
    expect(isPayrollEmployee({ role: "employee" }, null)).toBe(true);
  });

  it("costs one week: gross + employer RRQ, RQAP, FSS, CNT, CNESST, and no EI when exempt", () => {
    const employer = { annualPayrollEstimate: 0, fssCategory: "general", cnesstRate: 0.0317, workforceSkillsFundApplicable: false };
    const [cost] = weeklyCosts({ start: "2026-10-04", end: "2026-10-10", profiles: [{ id: "k", role: "owner", hourly_rate: 51 }], taxProfiles: new Map([["k", taxProfile]]), employer });
    expect(cost.minutes.worked).toBe(40 * 60);
    expect(cost.labor).toBe(2040);
    expect(Object.fromEntries(cost.contribLines.map((l) => [l.code, l.amount]))).toEqual({ rrq: 124.28, rqap: 12.28, fss: 33.66, cnt: 1.22, cnesst: 62.62 }); // CNESST on 1 975,45 $ (2026 weekly maximum), not 2 040 $
    expect(cost.contribTotal).toBeCloseTo(234.06, 2);
  });

  it("a week paid in 2027 uses the 2027 CNESST weekly maximum (2 032,99 $)", () => {
    const employer = { annualPayrollEstimate: 0, fssCategory: "general", cnesstRate: 0.0317, workforceSkillsFundApplicable: false };
    const [cost] = weeklyCosts({ start: "2026-12-27", end: "2027-01-02", profiles: [{ id: "k", role: "owner", hourly_rate: 51 }], taxProfiles: new Map([["k", taxProfile]]), employer });
    expect(cost.labor).toBe(2040);
    expect(cost.contribLines.find((l) => l.code === "cnesst").amount).toBe(64.45); // 2 032,99 × 3,17 %
  });
});

describe("fixedPayDayHours (snapshot / Sommaire display)", () => {
  const week = ["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"];
  const tp = { fixedWeeklyHours: 40, fixedPayStart: "2026-12-20", fixedPayEnd: "2027-01-02" };
  it("spreads the week's fixed hours on Monday → Friday", () => {
    const map = fixedPayDayHours(tp, week);
    expect([...map.keys()]).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"]);
    expect([...map.values()]).toEqual([8, 8, 8, 8, 8]);
  });
  it("is empty outside the period", () => {
    const after = ["2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09"];
    expect(fixedPayDayHours(tp, after).size).toBe(0);
    expect(fixedPayDayHours(null, week).size).toBe(0);
  });
});
