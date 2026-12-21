import { describe, expect, it } from "vitest";
import { formatTalonRef, talonRun } from "@/payroll/employee-week";
import { byEmployeeNumber } from "./payroll-week";

describe("talon reference Dxxxx-nnnn (owner's decision 2026-12-20)", () => {
  it("starts at D0001 with week 1 of 2027 and adds one per week, no yearly reset", () => {
    expect(talonRun("2027-01-02")).toBe(1);
    expect(talonRun("2027-01-09")).toBe(2);
    expect(talonRun("2028-01-01")).toBe(53);
    expect(formatTalonRef(1, "2027-01-02")).toBe("D0001-0001");
    expect(formatTalonRef(12, "2027-01-09")).toBe("D0002-0012");
  });
  it("keeps the old global numbering before 2027", () => {
    expect(talonRun("2026-12-26")).toBe(0);
    expect(formatTalonRef(142, "2026-12-19")).toBe("D0034-0142");
    expect(formatTalonRef(7)).toBe("D0034-0007");
  });
  it("is empty for an aperçu", () => {
    expect(formatTalonRef(null, "2027-01-02")).toBe("");
  });
  it("ranks the talons by employee number, then by name", () => {
    const rows = [
      { profile: { employee_number: "10", full_name: "B" } },
      { profile: { employee_number: "", full_name: "A" } },
      { profile: { employee_number: "09", full_name: "C" } },
      { profile: { employee_number: null, full_name: "Z" } },
    ];
    expect(rows.sort(byEmployeeNumber).map((r) => r.profile.full_name)).toEqual(["C", "B", "A", "Z"]);
  });
});
