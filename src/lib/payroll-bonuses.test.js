import { describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fetchWeekBonuses, parseBonusAmount, saveBonus } from "./payroll-bonuses";

describe("parseBonusAmount", () => {
  it("reads French and English amounts", () => {
    expect(parseBonusAmount("250")).toBe(250);
    expect(parseBonusAmount("250,5")).toBe(250.5);
    expect(parseBonusAmount("1 250.75 $")).toBe(1250.75);
    expect(parseBonusAmount("")).toBe(0);
  });
  it("refuses unreadable or out-of-bounds amounts", () => {
    expect(parseBonusAmount("abc")).toBeNull();
    expect(parseBonusAmount("-5")).toBeNull();
    expect(parseBonusAmount("10,999")).toBeNull();
    expect(parseBonusAmount("50000,01")).toBeNull();
  });
});

describe("fetchWeekBonuses / saveBonus", () => {
  it("maps rows by employee, and a missing table to none", async () => {
    const query = (result) => ({ select: () => ({ eq: () => ({ order: () => ({ range: () => Promise.resolve(result) }) }) }) });
    const ok = { from: () => query({ data: [{ user_id: "u1", amount: "250.00", reason: "Prime de Noël" }], error: null }) };
    const map = await fetchWeekBonuses(ok, "2026-12-19");
    expect(map.get("u1")).toEqual({ amount: 250, reason: "Prime de Noël" });
    const missing = { from: () => query({ data: null, error: { message: "relation does not exist" } }) };
    expect((await fetchWeekBonuses(missing, "2026-12-19")).size).toBe(0);
  });
  it("calls the RPC and throws its error", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    await saveBonus({ rpc }, { userId: "u1", weekEnd: "2026-12-19", amount: 100, reason: "Boni" });
    expect(rpc).toHaveBeenCalledWith("set_payroll_bonus", { p_user_id: "u1", p_week_end: "2026-12-19", p_amount: 100, p_reason: "Boni" });
    await expect(saveBonus({ rpc: vi.fn().mockResolvedValue({ error: new Error("week_already_posted") }) }, { userId: "u1", weekEnd: "2026-12-19" })).rejects.toThrow("week_already_posted");
  });
});

describe("migration 0190", () => {
  const dir = "supabase/migrations";
  const sql = readFileSync(`${dir}/${readdirSync(dir).find((name) => name.includes("_0190_"))}`, "utf8");
  it("is read-only for the browser and written by the owner only, never on a posted week", () => {
    expect(sql).toContain("revoke all on public.payroll_bonuses from public, anon, authenticated");
    expect(sql).toContain("grant select on public.payroll_bonuses to authenticated");
    expect(sql).toContain("not public.is_privileged()");
    expect(sql).toContain("week_already_posted");
    expect(sql).toContain("'payroll_bonus_set'");
  });
});
