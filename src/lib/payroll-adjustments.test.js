import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { adjustmentFromRow, fetchWeekAdjustments, formatAdjustMinutes, hasAdjustment, parseAdjustHours, saveAdjustment } from "./payroll-adjustments";
import { computeEmployeeWeekTalon } from "@/payroll/employee-week";

describe("parseAdjustHours", () => {
  it("reads the usual ways to type hours", () => {
    expect(parseAdjustHours("1:15")).toBe(75);
    expect(parseAdjustHours("1h15")).toBe(75);
    expect(parseAdjustHours("1,25")).toBe(75);
    expect(parseAdjustHours("1.25")).toBe(75);
    expect(parseAdjustHours("-0:30")).toBe(-30);
    expect(parseAdjustHours("+2")).toBe(120);
    expect(parseAdjustHours("45m")).toBe(45);
    expect(parseAdjustHours("")).toBe(0);
  });
  it("refuses what it cannot read or that is too large", () => {
    expect(parseAdjustHours("abc")).toBeNull();
    expect(parseAdjustHours("1:75")).toBeNull();
    expect(parseAdjustHours("41")).toBeNull();
  });
  it("formats signed minutes", () => {
    expect(formatAdjustMinutes(75)).toBe("+1 h 15");
    expect(formatAdjustMinutes(-30)).toBe("−0 h 30");
    expect(formatAdjustMinutes(0)).toBe("0 h 00");
  });
});

describe("adjustments reading and writing", () => {
  it("maps a row and detects an adjustment", () => {
    const adj = adjustmentFromRow({ regular_minutes: 75, ot15_minutes: 0, ot20_minutes: -15, reason: "x" });
    expect(adj).toEqual({ regularMinutes: 75, ot15Minutes: 0, ot20Minutes: -15, reason: "x" });
    expect(hasAdjustment(adj)).toBe(true);
    expect(hasAdjustment({ regularMinutes: 0, ot15Minutes: 0, ot20Minutes: 0 })).toBe(false);
  });
  it("reads the week as a map, and nothing when the table is missing", async () => {
    const q = { select: () => q, eq: () => q, order: () => q, range: async () => ({ data: [{ user_id: "u1", regular_minutes: 75, ot15_minutes: 0, ot20_minutes: 0, reason: "r" }], error: null }) };
    const map = await fetchWeekAdjustments({ from: () => q }, "2026-10-24");
    expect(map.get("u1").regularMinutes).toBe(75);
    const bad = { select: () => bad, eq: () => bad, order: () => bad, range: async () => ({ data: null, error: { message: "missing" } }) };
    expect((await fetchWeekAdjustments({ from: () => bad }, "2026-10-24")).size).toBe(0);
  });
  it("calls the RPC with the signed minutes", async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    await saveAdjustment({ rpc }, { userId: "u1", weekEnd: "2026-10-24", regularMinutes: 75, ot15Minutes: 0, ot20Minutes: 0, reason: "r" });
    expect(rpc).toHaveBeenCalledWith("set_payroll_hour_adjustment", { p_user_id: "u1", p_week_end: "2026-10-24", p_regular: 75, p_ot15: 0, p_ot20: 0, p_reason: "r" });
    await expect(saveAdjustment({ rpc: async () => ({ error: new Error("week_already_posted") }) }, { userId: "u1", weekEnd: "2026-10-24" })).rejects.toThrow("week_already_posted");
  });
});

describe("computeEmployeeWeekTalon with an hour adjustment", () => {
  const profile = { hourly_rate: 50, km_rate: 0, apprentice_level: "compagnon", union_association: "FTQ" };
  const jobs = [{ id: "j1", user_id: "u1", job_date: "2026-10-20", depart: "07:00", arrivee: "07:00", fin: "15:00", km_total: 0, status: "approved" }];
  const week = (hourAdjustment) => computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-10-18", hourAdjustment });

  it("adds hours at each rate and changes the pay", () => {
    const base = week(null);
    expect(base.hours.regularHours).toBe(8);
    const adjusted = week({ regularMinutes: 75, ot15Minutes: 30, ot20Minutes: 0 });
    expect(adjusted.hours.regularHours).toBeCloseTo(9.25, 6);
    expect(adjusted.hours.ot150Hours).toBeCloseTo(0.5, 6);
    expect(adjusted.result.gross.total).toBeGreaterThan(base.result.gross.total);
  });
  it("removes hours but never goes below zero", () => {
    expect(week({ regularMinutes: -60, ot15Minutes: 0, ot20Minutes: 0 }).hours.regularHours).toBe(7);
    expect(week({ regularMinutes: -9999, ot15Minutes: -30, ot20Minutes: 0 }).hours.regularHours).toBe(0);
    expect(week({ regularMinutes: -9999, ot15Minutes: -30, ot20Minutes: 0 }).hours.ot150Hours).toBe(0);
  });
});

describe("migration 0167", () => {
  const sql = readFileSync("supabase/migrations/20261128120000_0167_payroll_hour_adjustments.sql", "utf8");
  it("has no direct write grant, only the audited owner function", () => {
    expect(sql).toContain("grant select on public.payroll_hour_adjustments to authenticated");
    expect(sql).not.toMatch(/grant (insert|update|delete)/i);
    expect(sql).toContain("public.is_privileged()");
    expect(sql).toContain("week_already_posted");
    expect(sql).toContain("payroll_hours_adjusted");
  });
});
