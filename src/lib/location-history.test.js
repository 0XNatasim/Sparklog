import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
import { locationOn } from "./location-history";
import { fetchUpcomingLocations, setEmployeeLocation } from "./work-zones";

const history = [
  { user_id: "u1", zone_id: "zA", warehouse_group_id: "g1", effective_from: "2000-01-01" },
  { user_id: "u1", zone_id: "zB", warehouse_group_id: "g2", effective_from: "2027-01-03" },
  { user_id: "u2", zone_id: "zC", warehouse_group_id: null, effective_from: "2000-01-01" },
];

describe("zone and entrepôt in force on a day (0176)", () => {
  it("keeps the old zone on the old days and the new one from its first day", () => {
    expect(locationOn(history, "u1", "2026-12-31")).toEqual({ zone_id: "zA", warehouse_group_id: "g1" });
    expect(locationOn(history, "u1", "2027-01-02")).toEqual({ zone_id: "zA", warehouse_group_id: "g1" });
    expect(locationOn(history, "u1", "2027-01-03")).toEqual({ zone_id: "zB", warehouse_group_id: "g2" });
    expect(locationOn(history, "u1", "2027-06-01T10:00:00Z")).toEqual({ zone_id: "zB", warehouse_group_id: "g2" });
  });
  it("is empty for an unclassified person and never mixes people", () => {
    expect(locationOn(history, "u9", "2026-12-01")).toBeNull();
    expect(locationOn(history, "u2", "2026-12-01")).toEqual({ zone_id: "zC", warehouse_group_id: null });
    expect(locationOn([], "u1", "2026-12-01")).toBeNull();
  });
  it("sends the first day to the database only when one is given", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    await setEmployeeLocation("u1", "z", "g", null, { rpc });
    expect(rpc).toHaveBeenLastCalledWith("set_employee_location", { p_user_id: "u1", p_zone_id: "z", p_group_id: "g" });
    await setEmployeeLocation("u1", "z", "g", "2027-01-03", { rpc });
    expect(rpc).toHaveBeenLastCalledWith("set_employee_location", { p_user_id: "u1", p_zone_id: "z", p_group_id: "g", p_effective_from: "2027-01-03" });
  });
  it("lists the changes still to come per person", async () => {
    const chain = { select: () => chain, gt: () => chain, order: () => chain, limit: () => Promise.resolve({ data: [history[1]], error: null }) };
    const out = await fetchUpcomingLocations("2026-12-10", { from: () => chain });
    expect(Object.keys(out)).toEqual(["u1"]);
    expect(out.u1[0].effective_from).toBe("2027-01-03");
  });
});

describe("migration 0176 and the export", () => {
  const sql = readFileSync(new URL("../../supabase/migrations/20261210150000_0176_location_history.sql", import.meta.url), "utf8");
  const fn = readFileSync(new URL("../../supabase/functions/push_approved_batch/index.ts", import.meta.url), "utf8");
  it("keeps a history, managers read only, and replaces the 3-argument function", () => {
    expect(sql).toContain("create table if not exists public.employee_location_history");
    expect(sql).toContain("revoke all on public.employee_location_history from anon, public, authenticated");
    expect(sql).toContain("grant select on public.employee_location_history to authenticated");
    expect(sql).toContain("drop function if exists public.set_employee_location(uuid, uuid, uuid);");
    expect(sql).toContain("p_effective_from date default null");
    expect(sql).toContain("public.get_my_role() <> 'manager'");
    expect(sql).toContain("revoke all on function public.apply_due_locations() from public, anon, authenticated");
    expect(sql).toContain("'apply-due-locations'");
  });
  it("sends each job the zone and entrepôt of ITS day", () => {
    expect(fn).toContain("locationOn(locationHistory, j.user_id, j.job_date)");
    expect(fn).toContain("zone: place?.zone_id");
    expect(fn).toContain("warehouse: place?.warehouse_group_id");
  });
});
