import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculatePayrollEntries, calculatePayrollEntriesFor, computeWeek, overtimeOptionsFromProfile, profileOn } from "./payroll-calculations";

// « Contremaître depuis le » (profiles.foreman_from, engine 2.11.0): earlier weeks are paid like an ordinary employee.
const job = (id, date, depart, fin, extra = {}) => ({ id, job_date: date, depart, arrivee: depart, fin, km_aller: 10, ...extra });
const sum = (entries, key) => [...entries.values()].reduce((total, entry) => total + entry[key], 0);
const foreman = { role: "foreman", foreman_from: "2026-11-02", overtime_first_hour_double: true, return_with_benefits_to_8h: true };

describe("profileOn", () => {
  it("keeps the foreman role from the CCQ week that contains the date (Sunday → Saturday)", () => {
    expect(profileOn(foreman, "2026-11-03").role).toBe("foreman");
    expect(profileOn(foreman, "2026-11-01").role).toBe("foreman"); // Sunday of that same week
    expect(profileOn(foreman, "2026-10-31").role).toBe("employee"); // Saturday before
    expect(profileOn(foreman, "2026-10-14").role).toBe("employee");
  });
  it("changes nothing without a date, or for another role", () => {
    const always = { role: "foreman" };
    expect(profileOn(always, "2020-01-01")).toBe(always);
    const plain = { role: "employee", foreman_from: "2026-11-02" };
    expect(profileOn(plain, "2020-01-01")).toBe(plain);
  });
});

describe("calculatePayrollEntriesFor", () => {
  // A short Thursday (7 h 45) and a Friday of 9 h 30 with 1 h 30 of return, before the role starts.
  const week43 = [job("a", "2026-10-15", "07:45", "15:30"), job("b", "2026-10-16", "07:45", "17:15", { return_time_minutes: 90 })];

  it("pays the weeks before the start date like an employee (no minimum, return time apart)", () => {
    const entries = calculatePayrollEntriesFor(week43, foreman, {});
    const asEmployee = calculatePayrollEntries(week43, overtimeOptionsFromProfile({ ...foreman, role: "employee" }));
    expect(sum(entries, "totalPaidMinutes")).toBe(sum(asEmployee, "totalPaidMinutes"));
    expect(sum(entries, "returnNoBenefitMinutes")).toBe(sum(asEmployee, "returnNoBenefitMinutes"));
    expect(sum(entries, "overtime100Minutes")).toBe(0);
  });

  it("pays the weeks from the start date as a foreman (8 h minimum, return = work)", () => {
    const week45 = [job("c", "2026-11-03", "08:00", "11:00")];
    const entries = calculatePayrollEntriesFor(week45, foreman, {});
    expect(sum(entries, "totalPaidMinutes")).toBe(480);
  });

  it("splits one set of jobs around the start date", () => {
    const mixed = [job("a", "2026-10-15", "08:00", "11:00"), job("c", "2026-11-03", "08:00", "11:00")];
    const entries = calculatePayrollEntriesFor(mixed, foreman, {});
    expect(entries.get("a").totalPaidMinutes).toBe(180);
    expect(entries.get("c").totalPaidMinutes).toBe(480);
  });

  it("is the same as before for a foreman without a date and for other roles", () => {
    const jobs = [job("a", "2026-10-15", "08:00", "11:00")];
    const old = calculatePayrollEntries(jobs, overtimeOptionsFromProfile({ role: "foreman" }));
    expect(sum(calculatePayrollEntriesFor(jobs, { role: "foreman" }, {}), "totalPaidMinutes")).toBe(sum(old, "totalPaidMinutes"));
    expect(sum(calculatePayrollEntriesFor(jobs, { role: "employee" }, {}), "totalPaidMinutes")).toBe(180);
  });

  it("is used by the Edge classification through { profile }", () => {
    const result = computeWeek([job("a", "2026-10-15", "08:00", "11:00")], { profile: foreman });
    expect(result.weeks[0].regularMinutes).toBe(180);
  });
});

describe("migration 0168 and the Edge functions", () => {
  it("adds the column and the functions use it", () => {
    expect(readFileSync("supabase/migrations/20261128150000_0168_foreman_from.sql", "utf8")).toContain("add column if not exists foreman_from date");
    expect(readFileSync("supabase/functions/push_approved_batch/index.ts", "utf8")).toContain("profileOn(profileMap.get(j.user_id), j.job_date)");
    expect(readFileSync("supabase/functions/classify_week/index.ts", "utf8")).toContain("profile: targetProfile");
  });
});
