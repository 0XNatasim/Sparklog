import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { adjustmentFromRow, fetchWeekAdjustments, formatAdjustKm, formatAdjustMinutes, hasAdjustment, parseAdjustHours, parseAdjustKm, saveAdjustment } from "./payroll-adjustments";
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
    expect(adj).toEqual({ regularMinutes: 75, ot15Minutes: 0, ot20Minutes: -15, returnMinutes: 0, km: 0, reason: "x" });
    expect(adjustmentFromRow({ regular_minutes: 0, ot15_minutes: 0, ot20_minutes: 0, return_minutes: 60, reason: "x" }).returnMinutes).toBe(60);
    expect(hasAdjustment({ regularMinutes: 0, ot15Minutes: 0, ot20Minutes: 0, returnMinutes: 60 })).toBe(true);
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
  it("reads the three rates alone while migration 0172 is not applied (the return column is missing)", async () => {
    const asked = [];
    const q = () => { const o = { select: (c) => { asked.push(c); return o; }, eq: () => o, order: () => o, range: async () => (asked[asked.length - 1].includes("return_minutes") ? { data: null, error: { message: "column return_minutes does not exist" } } : { data: [{ user_id: "u1", regular_minutes: 30, ot15_minutes: 0, ot20_minutes: 0, reason: "r" }], error: null }) }; return o; };
    const map = await fetchWeekAdjustments({ from: () => q() }, "2026-10-24");
    expect(map.get("u1").regularMinutes).toBe(30);
    expect(asked).toHaveLength(3);
  });
  it("sends the return minutes only when they are used", async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    await saveAdjustment({ rpc }, { userId: "u1", weekEnd: "2026-10-24", returnMinutes: 60, reason: "r" });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_return: 60, p_regular: 0 });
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

describe("return time paid without benefits (migration 0172)", () => {
  const profile = { hourly_rate: 50, km_rate: 0, apprentice_level: "compagnon", union_association: "FTQ" };
  const jobs = [{ id: "j1", user_id: "u1", job_date: "2026-10-20", depart: "07:00", arrivee: "07:00", fin: "15:00", km_total: 0, status: "approved" }];
  const week = (hourAdjustment) => computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-10-18", hourAdjustment });

  it("adds paid return hours at the plain rate, and no benefit hour", () => {
    const base = week(null);
    const adjusted = week({ regularMinutes: 0, ot15Minutes: 0, ot20Minutes: 0, returnMinutes: 60 });
    expect(adjusted.hours.returnNbHours).toBe(1);
    expect(adjusted.hours.regularHours).toBe(base.hours.regularHours); // the benefit hours do not change
    expect(adjusted.result.gross.total).toBeGreaterThan(base.result.gross.total);
    expect(adjusted.result.gross.total - base.result.gross.total).toBeLessThan(60); // about one hour at the plain rate, not at benefit rates
  });
  it("removes return hours but never goes below zero", () => {
    expect(week({ returnMinutes: -600 }).hours.returnNbHours).toBe(0);
  });
  it("the migration extends the owner function without a direct write grant", () => {
    const sql = readFileSync("supabase/migrations/20261205120000_0172_adjust_return_minutes.sql", "utf8").replace(/^--.*$/gm, "");
    expect(sql).toContain("return_minutes integer not null default 0");
    expect(sql).toContain("p_return integer default 0");
    expect(sql).toContain("drop function if exists public.set_payroll_hour_adjustment(uuid, date, integer, integer, integer, text)");
    expect(sql).toContain("public.is_privileged()");
    expect(sql).toContain("week_already_posted");
    expect(sql).not.toMatch(/grant (insert|update|delete)/i);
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

describe("kilometres (migration 0193)", () => {
  const profile = { hourly_rate: 50, km_rate: 0.7, apprentice_level: "compagnon", union_association: "FTQ" };
  const jobs = [{ id: "j1", user_id: "u1", job_date: "2026-10-20", depart: "07:00", arrivee: "07:00", fin: "15:00", km_total: 20, km_aller: 20, km_retour: 0, status: "approved" }];
  const week = (hourAdjustment) => computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-10-18", hourAdjustment });

  it("reads and formats signed kilometres", () => {
    expect([parseAdjustKm("107"), parseAdjustKm("107,5 km"), parseAdjustKm("-20"), parseAdjustKm("")]).toEqual([107, 107.5, -20, 0]);
    expect([parseAdjustKm("abc"), parseAdjustKm("6000"), parseAdjustKm("1:30")]).toEqual([null, null, null]);
    expect([formatAdjustKm(107), formatAdjustKm(-20.5), formatAdjustKm(0)]).toEqual(["+107 km", "−20,5 km", "0 km"]);
  });
  it("pays them at the employee's rate without touching the gross or the taxes", () => {
    const base = week(null);
    const adjusted = week({ km: 107 });
    expect(adjusted.hours.totalKm).toBe(127);
    expect(adjusted.reimb.km - base.reimb.km).toBeCloseTo(74.9, 6);
    for (const part of ["gross", "employee", "das"]) expect(adjusted.result[part]).toEqual(base.result[part]);
    expect(week({ km: -500 }).reimb.km).toBe(0);
  });
  it("a km-only adjustment counts, and is sent only when used", async () => {
    expect(hasAdjustment({ regularMinutes: 0, km: 80 })).toBe(true);
    const rpc = vi.fn(async () => ({ error: null }));
    await saveAdjustment({ rpc }, { userId: "u1", weekEnd: "2026-10-24", km: 80, reason: "r" });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_km: 80, p_regular: 0 });
  });
  it("the migration keeps the owner-only audited function, with no direct write grant", () => {
    const sql = readFileSync("supabase/migrations/20261222150000_0193_adjust_km.sql", "utf8").replace(/^--.*$/gm, "");
    expect(sql).toContain("p_km numeric default 0");
    expect(sql).toContain("drop function if exists public.set_payroll_hour_adjustment(uuid, date, integer, integer, integer, text, integer);");
    expect(sql).toContain("public.is_privileged()");
    expect(sql).toContain("week_already_posted");
    expect(sql).toContain("and ret = 0 and kms = 0 then");
    expect(sql).not.toMatch(/grant (insert|update|delete)/i);
  });
});
