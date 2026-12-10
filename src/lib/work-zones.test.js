import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
import { cleanZoneName, missingLocation, needsLocation, setEmployeeLocation, zoneNameTaken } from "./work-zones";

describe("work zones", () => {
  it("cleans a zone name and refuses an empty or too long one", () => {
    expect(cleanZoneName("  Rive-Sud   1 ")).toBe("Rive-Sud 1");
    expect(cleanZoneName("   ")).toBeNull();
    expect(cleanZoneName("x".repeat(61))).toBeNull();
  });

  it("sees a taken name whatever the case and the spaces", () => {
    const zones = [{ id: "z1", name: "Rive-Sud 1" }];
    expect(zoneNameTaken(zones, " rive-sud  1")).toBe(true);
    expect(zoneNameTaken(zones, "Rive-Sud 1", "z1")).toBe(false);
    expect(zoneNameTaken(zones, "Rive-Sud 2")).toBe(false);
  });

  it("asks a zone and an entrepôt of field people only", () => {
    expect(needsLocation({ role: "employee" })).toBe(true);
    expect(needsLocation({ role: "foreman" })).toBe(true);
    expect(needsLocation({ role: "subcontractor_1" })).toBe(true);
    expect(needsLocation({ role: "admin" })).toBe(false);
    expect(needsLocation({ role: "owner" })).toBe(false);
    expect(missingLocation({ role: "employee" })).toEqual(["warehouse", "zone"]);
    expect(missingLocation({ role: "employee", zone_id: "z", warehouse_group_id: "g" })).toEqual([]);
    expect(missingLocation({ role: "employee", zone_id: "z" })).toEqual(["warehouse"]);
    expect(missingLocation({ role: "admin" })).toEqual([]);
  });

  it("changes the zone and the entrepôt in one call", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    await setEmployeeLocation("u1", "z2", "g1", null, { rpc });
    expect(rpc).toHaveBeenCalledWith("set_employee_location", { p_user_id: "u1", p_zone_id: "z2", p_group_id: "g1" });
    await setEmployeeLocation("u1", "", undefined, null, { rpc });
    expect(rpc).toHaveBeenLastCalledWith("set_employee_location", { p_user_id: "u1", p_zone_id: null, p_group_id: null });
    await expect(setEmployeeLocation("u1", "z", "g", null, { rpc: vi.fn().mockResolvedValue({ error: new Error("manager_role_required") }) })).rejects.toThrow("manager_role_required");
  });

  it("migration 0175: managers only, one audited call, group membership kept in step", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20261210120000_0175_work_zones.sql", import.meta.url), "utf8");
    expect(sql).toContain("public.get_my_role() = 'manager'");
    expect(sql).toContain("revoke all on public.work_zones from anon, public, authenticated");
    expect(sql).toContain("add column if not exists zone_id");
    expect(sql).toContain("add column if not exists warehouse_group_id");
    expect(sql).toContain("delete from public.employee_group_members where group_id = old_group");
    expect(sql).toContain("'employee_location_changed'");
    expect(sql).toContain("create or replace function public.set_employee_location(");
  });

  it("migration 0177 marks the entrepôts, keeping the other groups as they are", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20261210180000_0177_warehouse_flag.sql", import.meta.url), "utf8");
    expect(sql).toContain("add column if not exists is_warehouse boolean not null default false");
    expect(sql).toContain("inventory_min_ratios");
    expect(sql).toContain("^entrep");
  });
});
