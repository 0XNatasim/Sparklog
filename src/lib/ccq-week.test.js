import { describe, it, expect } from "vitest";
import { ccqWeekInfo, ccqWeekNumber, weekEndingSaturdayD, weekStartSundayD } from "./ccq-week";

describe("CCQ pay week (Sunday → Saturday)", () => {
  it("ends the week on the containing Saturday", () => {
    expect(weekEndingSaturdayD("2026-08-30").format("YYYY-MM-DD")).toBe("2026-09-05"); // Sunday → its Saturday
    expect(weekEndingSaturdayD("2026-09-05").format("YYYY-MM-DD")).toBe("2026-09-05"); // Saturday → itself
    expect(weekEndingSaturdayD("2026-09-02").format("YYYY-MM-DD")).toBe("2026-09-05"); // mid-week
  });
  it("starts the week on the containing Sunday", () => {
    expect(weekStartSundayD("2026-09-05").format("YYYY-MM-DD")).toBe("2026-08-30");
    expect(weekStartSundayD("2026-08-30").format("YYYY-MM-DD")).toBe("2026-08-30");
  });
});

describe("week numbering (week 1 = the week paid on the first Thursday of the year)", () => {
  it("reproduces the D0033-0007 stub: 2026-08-30 → 09-05 is week 37", () => {
    expect(ccqWeekNumber("2026-08-30")).toBe(37);
    expect(ccqWeekNumber("2026-09-05")).toBe(37);
    expect(ccqWeekInfo("2026-09-05")).toEqual({ weekNo: 37, ccqYear: 2026 });
  });
  it("puts week 1 of 2026 on Sun 2025-12-21 → Sat 2025-12-27", () => {
    expect(ccqWeekInfo("2025-12-27")).toEqual({ weekNo: 1, ccqYear: 2026 });
    expect(ccqWeekInfo("2025-12-21")).toEqual({ weekNo: 1, ccqYear: 2026 });
  });
  it("numbers the following weeks consecutively", () => {
    expect(ccqWeekInfo("2026-01-03")).toEqual({ weekNo: 2, ccqYear: 2026 });
    expect(ccqWeekNumber("2026-01-10")).toBe(3);
  });
  it("follows the pay date across the new year (owner's decision 2026-12-20)", () => {
    // Paid Thu 2026-12-31: still 2026, its 53rd pay.
    expect(ccqWeekInfo("2026-12-26")).toEqual({ weekNo: 53, ccqYear: 2026 });
    // Paid Thu 2027-01-07, the first Thursday of 2027: week 1.
    expect(ccqWeekInfo("2027-01-02")).toEqual({ weekNo: 1, ccqYear: 2027 });
    expect(ccqWeekInfo("2026-12-27")).toEqual({ weekNo: 1, ccqYear: 2027 });
    expect(ccqWeekNumber("2027-01-09")).toBe(2);
    expect(ccqWeekInfo("2027-12-25")).toEqual({ weekNo: 52, ccqYear: 2027 });
    expect(ccqWeekInfo("2028-01-01")).toEqual({ weekNo: 1, ccqYear: 2028 });
  });
});
