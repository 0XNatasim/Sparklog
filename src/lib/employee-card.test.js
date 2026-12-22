import { describe, expect, it, vi } from "vitest";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
import { canOpenPayConditions, employeeCardTabs, matchesEmployeeSearch, payConditionsPath } from "./employees-panel";
import { parsePayAmount, payRuleToggles, reimbursements } from "./pay-options";
import { taxFormRow, taxProfileUpsert } from "./tax-profile";

// Gestion V3 employee card (V2.4.180): which tabs, the search box, and the rules it shares with
// Règles de temps and Paramètres › TD1.
describe("employeeCardTabs", () => {
  it("has three tabs at most (V2.4.458): Fiche, Impôts to a manager-tier viewer only, Accès", () => {
    expect(employeeCardTabs({ role: "employee" }, "owner")).toEqual(["identity", "tax", "access"]);
    expect(employeeCardTabs({ role: "admin" }, "manager")).toEqual(["identity", "tax", "access"]);
    expect(employeeCardTabs({ role: "subcontractor_1" }, "owner")).toEqual(["identity", "access"]);
    expect(employeeCardTabs({ role: "employee" }, "admin")).toEqual(["identity", "access"]);
  });
});

describe("payConditionsPath / canOpenPayConditions", () => {
  it("links the card to Conditions de paie for that person, for whoever may open Paramètres", () => {
    expect(payConditionsPath({ id: "u1" })).toBe("/manager/v3/config?tab=pay&sub=pay-conditions&emp=u1");
    expect(canOpenPayConditions("owner", [])).toBe(true);
    expect(canOpenPayConditions("admin", [])).toBe(false);
    expect(canOpenPayConditions("employee", [])).toBe(false);
  });
});

describe("matchesEmployeeSearch", () => {
  const p = { full_name: "Zélie Exemple", email: "zelie@test.ca", phone: "(514) 555-0101", employee_number: "09", ccq_number: "123456" };
  it("matches every word on name, e-mail, numbers or phone digits, without accents", () => {
    expect(matchesEmployeeSearch(p, "")).toBe(true);
    expect(matchesEmployeeSearch(p, "ZELIE exem")).toBe(true);
    expect(matchesEmployeeSearch(p, "test.ca")).toBe(true);
    expect(matchesEmployeeSearch(p, "5550101")).toBe(true);
    expect(matchesEmployeeSearch(p, "09")).toBe(true);
    // No CCQ number in the card since V2.4.192: it is not searched either.
    expect(matchesEmployeeSearch(p, "123456")).toBe(false);
    expect(matchesEmployeeSearch(p, "zélie bob")).toBe(false);
  });
});

describe("pay options (same list as Règles de temps)", () => {
  it("locks the subcontractor boxes and adds the premium box for a team leader only", () => {
    expect(payRuleToggles({ role: "employee" }).map((r) => r.field)).toEqual(["first_trip_unpaid", "return_with_benefits_to_8h", "overtime_first_hour_double", "ten_hour_days"]);
    const sub = payRuleToggles({ role: "subcontractor_1", team_leader_premium: 1 });
    expect(sub.map((r) => [r.field, r.locked])).toEqual([["first_trip_unpaid", false], ["return_with_benefits_to_8h", true], ["overtime_first_hour_double", true], ["ten_hour_days", true], ["team_leader_premium_overtime", true]]);
    expect(reimbursements("admin")).toEqual({ km: false, storage: false });
    expect(reimbursements("employee")).toEqual({ km: true, storage: true });
    expect(reimbursements("subcontractor_1")).toEqual({ km: true, storage: false });
  });

  it("reads an amount: empty = none, comma accepted, negative refused", () => {
    expect(parsePayAmount("km_rate", "")).toBeNull();
    expect(parsePayAmount("phone_data_reimbursement", "")).toBe(0);
    expect(parsePayAmount("km_rate", "0,7")).toBe(0.7);
    expect(parsePayAmount("km_rate", "-1")).toBeNaN();
  });
});

describe("tax profile (same row as Paramètres › TD1)", () => {
  const profile = { id: "u1", full_name: "Zélie", hourly_rate: 40 };
  it("turns the row into fields and back, refusing bad amounts and fixed pay without a start", () => {
    const row = taxFormRow(profile, { td1_claim_amount: 16452, federal_additional_tax: 0, ei_exempt: true });
    expect(row).toMatchObject({ td1_claim_amount: "16452", federal_additional_tax: "", ei_exempt: true, rrq_exempt: false, hourly_rate: 40 });
    const { payload } = taxProfileUpsert({ ...row, td1_claim_amount: "17 000,50" }, "me", new Date("2026-10-25T12:00:00Z"));
    expect(payload).toMatchObject({ user_id: "u1", td1_claim_amount: 17000.5, federal_additional_tax: 0, tp1015_3_credits: null, fixed_weekly_hours: null, fixed_pay_start: null, ei_exempt: true, updated_by: "me" });
    expect(taxProfileUpsert({ ...row, td1_claim_amount: "abc" }).error).toBe("payrollSettings.invalid");
    expect(taxProfileUpsert({ ...row, fixed_weekly_hours: "90", fixed_pay_start: "2026-10-04" }).error).toBe("payrollSettings.invalid");
    expect(taxProfileUpsert({ ...row, fixed_weekly_hours: "40" }).error).toBe("payrollSettings.fixedStartRequired");
  });

  it("keeps an optional end for the fixed pay, never before its start, and omits it when none was ever set", () => {
    const row = taxFormRow(profile, {});
    expect(row.fixed_pay_end).toBe("");
    expect(taxProfileUpsert({ ...row, fixed_weekly_hours: "40", fixed_pay_start: "2026-12-20" }).payload).not.toHaveProperty("fixed_pay_end");
    expect(taxProfileUpsert({ ...row, fixed_weekly_hours: "40", fixed_pay_start: "2026-12-20", fixed_pay_end: "2027-01-02" }).payload.fixed_pay_end).toBe("2027-01-02");
    expect(taxProfileUpsert({ ...row, fixed_weekly_hours: "40", fixed_pay_start: "2026-12-20", fixed_pay_end: "2026-12-19" }).error).toBe("payrollSettings.fixedEndBeforeStart");
    // An end already saved and now cleared is sent as null (no end).
    const saved = taxFormRow(profile, { fixed_weekly_hours: 40, fixed_pay_start: "2026-12-20", fixed_pay_end: "2027-01-02" });
    expect(taxProfileUpsert({ ...saved, fixed_pay_end: "" }).payload.fixed_pay_end).toBeNull();
  });
});
