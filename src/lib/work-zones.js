// Zones de travail (migration 0175): a zone is NOT an entrepôt. The Rive-Sud de Montréal has 3 zones and 2 entrepôts,
// so ratios and stats by entrepôt mix zones that are nothing alike. A field employee has ONE zone (a list the
// managers keep) and ONE principal entrepôt (a group of employee_groups); the two are independent, chosen when the
// account is activated and changed whenever a person moves (« set_employee_location », audited).
import { supabase } from "@/supabaseClient";
import { withTimeout } from "@/lib/utils";

export const MAX_ZONE_NAME = 60;
const FIELD_ROLES = new Set(["employee", "foreman", "subcontractor_1"]);

export function cleanZoneName(name) {
  const text = String(name ?? "").replace(/\s+/g, " ").trim();
  return text && text.length <= MAX_ZONE_NAME ? text : null;
}

export function zoneNameTaken(zones, name, exceptId = null) {
  const key = String(name ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase("fr-CA");
  return (zones || []).some((zone) => zone.id !== exceptId && zone.name.trim().toLocaleLowerCase("fr-CA") === key);
}

// Field people (crew, foremen, subcontractors) need a zone and an entrepôt; office staff, managers and the owner do not.
export function needsLocation(profile) {
  return FIELD_ROLES.has(profile?.role || "employee");
}

// What is missing to activate this person: [] when complete (or not a field role).
export function missingLocation(profile) {
  if (!needsLocation(profile)) return [];
  const out = [];
  if (!profile?.warehouse_group_id) out.push("warehouse");
  if (!profile?.zone_id) out.push("zone");
  return out;
}

export async function fetchZones(client = supabase) {
  const { data, error } = await withTimeout(client.from("work_zones").select("id, name, note").order("name"), 12000);
  if (error) throw error;
  return (data || []).sort((a, b) => a.name.localeCompare(b.name, "fr-CA", { sensitivity: "base" }));
}

export async function fetchWarehouses(client = supabase) {
  const { data, error } = await withTimeout(client.from("employee_groups").select("id, name").eq("is_warehouse", true).order("name"), 12000);
  if (error) throw error;
  return (data || []).sort((a, b) => a.name.localeCompare(b.name, "fr-CA", { sensitivity: "base" }));
}

export async function createZone(name, client = supabase) {
  const clean = cleanZoneName(name);
  if (!clean) throw new Error("invalid_zone_name");
  const { data, error } = await withTimeout(client.from("work_zones").insert({ name: clean }).select("id, name, note").single(), 12000);
  if (error) throw error;
  return data;
}

export async function renameZone(id, name, client = supabase) {
  const clean = cleanZoneName(name);
  if (!clean) throw new Error("invalid_zone_name");
  const { error } = await withTimeout(client.from("work_zones").update({ name: clean }).eq("id", id), 12000);
  if (error) throw error;
}

export async function deleteZone(id, client = supabase) {
  const { error } = await withTimeout(client.from("work_zones").delete().eq("id", id), 12000);
  if (error) throw error;
}

// Sets both at once (null clears one) from `effectiveFrom` (YYYY-MM-DD, empty = today). The history keeps the earlier days on the
// earlier zone / entrepôt (0176); a future date is applied by the database that day. It keeps the group membership in step and audits.
export async function setEmployeeLocation(userId, zoneId, groupId, effectiveFrom = null, client = supabase) {
  const args = { p_user_id: userId, p_zone_id: zoneId || null, p_group_id: groupId || null };
  if (effectiveFrom) args.p_effective_from = effectiveFrom;
  const { error } = await withTimeout(client.rpc("set_employee_location", args), 12000);
  if (error) throw error;
}

// Changes already recorded for a later day, one list per person: { [userId]: [{ zone_id, warehouse_group_id, effective_from }] }.
export async function fetchUpcomingLocations(today, client = supabase) {
  const { data, error } = await withTimeout(client.from("employee_location_history").select("user_id, zone_id, warehouse_group_id, effective_from").gt("effective_from", today).order("effective_from").limit(500), 12000);
  if (error) throw error;
  const out = {};
  for (const row of data || []) (out[row.user_id] = out[row.user_id] || []).push(row);
  return out;
}

// Head-counts per zone (active and paused accounts alike): { [zoneId]: n }.
export async function fetchZoneCounts(client = supabase) {
  const { data, error } = await withTimeout(client.from("profiles").select("zone_id").not("zone_id", "is", null).limit(2000), 12000);
  if (error) throw error;
  const counts = {};
  for (const row of data || []) counts[row.zone_id] = (counts[row.zone_id] || 0) + 1;
  return counts;
}
