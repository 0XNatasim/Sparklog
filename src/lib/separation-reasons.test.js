import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/supabaseClient", () => ({ supabase: {} }));
import { DEPARTURE_STATUS_VALUES, SEPARATION_REASONS, roeCodeForStatus } from "./separation-reasons";

const { DEPARTURE_STATUSES, employmentChoice, employmentUpdate } = await import("./signups");
const sql = readFileSync(new URL("../../supabase/migrations/20261209120000_0173_departure_reasons.sql", import.meta.url), "utf8");

describe("ROE separation reasons", () => {
  it("covers every Service Canada code of the guide (A B D E F G H J K M N P Z), once each", () => {
    expect(SEPARATION_REASONS.map((r) => r.code).sort()).toEqual(["A", "B", "D", "E", "F", "G", "H", "J", "K", "M", "N", "P", "Z"]);
    expect(new Set(SEPARATION_REASONS.map((r) => r.status)).size).toBe(SEPARATION_REASONS.length);
  });

  it("maps a status to its code; the older generic mark has none", () => {
    expect(roeCodeForStatus("depart_volontaire")).toBe("E");
    expect(roeCodeForStatus("mise_a_pied")).toBe("A");
    expect(roeCodeForStatus("congediement")).toBe("M");
    expect(roeCodeForStatus("depart")).toBeNull();
    expect(roeCodeForStatus(null)).toBeNull();
  });

  it("every status is a former-employee mark of the card picker", () => {
    expect(DEPARTURE_STATUSES).toEqual(DEPARTURE_STATUS_VALUES);
    expect(employmentChoice({ departure_status: "retraite" }, "2026-12-09")).toBe("retraite");
    expect(employmentUpdate("conge_parental", null, "")).toEqual({ departure_status: "conge_parental" });
  });

  it("the migration lets the database accept exactly these values", () => {
    for (const status of DEPARTURE_STATUS_VALUES) expect(sql).toContain(`'${status}'`);
  });
});
