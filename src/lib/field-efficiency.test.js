import { describe, expect, it } from "vitest";
import { efficiencyText, fieldEfficiency, jobRouteSplit } from "./field-efficiency";

describe("field efficiency (Sheet's « Efficacité terrain »)", () => {
  it("splits a job into route and total", () => {
    expect(jobRouteSplit({ depart: "07:00", arrivee: "07:30", fin: "09:00" })).toEqual({ total: 120, route: 30 });
    expect(jobRouteSplit({ depart: "07:00:00", arrivee: "07:00:00", fin: "08:00:00" })).toEqual({ total: 60, route: 0 });
  });

  it("handles a job past midnight", () => {
    expect(jobRouteSplit({ depart: "23:00", arrivee: "23:30", fin: "01:00" })).toEqual({ total: 120, route: 30 });
    expect(jobRouteSplit({ depart: "23:00", arrivee: "00:30", fin: "01:00" })).toEqual({ total: 120, route: 90 });
  });

  it("skips a job without a usable Arrivée", () => {
    expect(jobRouteSplit({ depart: "07:00", arrivee: null, fin: "09:00" })).toBeNull();
    expect(jobRouteSplit({ depart: "07:00", arrivee: "10:00", fin: "09:00" })).toBeNull();
    expect(jobRouteSplit({ depart: "", arrivee: "07:30", fin: "09:00" })).toBeNull();
  });

  it("is 1 − route ÷ total over the counted jobs, drafts left out", () => {
    const result = fieldEfficiency([
      { status: "approved", depart: "07:00", arrivee: "07:30", fin: "09:00" }, // 120 / 30
      { status: "submitted", depart: "09:00", arrivee: "09:30", fin: "11:00" }, // 120 / 30
      { status: "saved", depart: "12:00", arrivee: "13:00", fin: "13:30" }, // draft: ignored
      { status: "approved", depart: "14:00", arrivee: "16:00", fin: "15:00" }, // Arrivée after Fin: ignored
    ]);
    expect(result).toEqual({ total: 240, route: 60, onSite: 180, jobs: 2, ratio: 0.75 });
    expect(efficiencyText(result.ratio)).toBe("75 %");
  });

  it("has no ratio without a counted job", () => {
    expect(fieldEfficiency([]).ratio).toBeNull();
    expect(efficiencyText(null)).toBe("—");
  });
});
