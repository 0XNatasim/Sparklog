import { describe, expect, it } from "vitest";
import { extractHourlyRates, extractRegularHourlyRate, parseCcqAmount } from "./ccq-rates";
import { CCQ_SECTORS, ccqRateSectorOf, sectorDefaultAnnex } from "./ccq-sectors";
// Électricien (220), answers of www.ccq.org/api/wagerates/Rates read on 2026-12-11 (public rates), trimmed.
import snapshots from "./ccq-rates-2026-12-11.fixture.json";

const snap = (sector, skill) => snapshots[`${ccqRateSectorOf(sector)}:${skill}`];

describe("parseCcqAmount", () => {
  it("reads a French decimal and refuses N/A", () => {
    expect(parseCcqAmount("50,79")).toBe(50.79);
    expect(parseCcqAmount("N/A")).toBeNull();
    expect(parseCcqAmount(null)).toBeNull();
  });
});

describe("CCQ rate sectors", () => {
  it("maps each Sparklog sector to the sector of the CCQ service", () => {
    expect(CCQ_SECTORS.map((s) => [s.code, s.rateSector, s.defaultAnnex])).toEqual([
      ["IC", "C", "C3"], ["IND", "B", "B3"], ["RES", "D", "R"], ["RESL", "D", "R1"], ["GCV", "A", "D3"],
    ]);
    expect(ccqRateSectorOf("")).toBe("C");
    expect(sectorDefaultAnnex("nope")).toBe("C3");
  });

  it("each fixture is the sector it claims", () => {
    expect(snap("IC", "6").Sector).toBe("INSTITUTIONNEL ET COMMERCIAL");
    expect(snap("IND", "6").Sector).toBe("INDUSTRIEL");
    expect(snap("RES", "6").Sector).toBe("RESIDENTIEL");
    expect(snap("GCV", "6").Sector).toBe("GENIE CIVIL ET VOIRIE");
  });
});

describe("extractHourlyRates", () => {
  it("institutionnel-commercial compagnon on C3 (same as ccq-benefits.js)", () => {
    const rates = extractHourlyRates(snap("IC", "6"), "C3");
    expect(rates).toMatchObject({ annexCode: "C3", regular: 50.79, halfTime: 76.19, double: 101.58, taxableBenefit: 3.377, safetyEquipment: 0.8 });
    expect(extractRegularHourlyRate(snap("IC", "6"), "C3")).toBe(50.79);
  });

  it("industrial uses B3 and pays the same as C3", () => {
    expect(extractHourlyRates(snap("IND", "6"), sectorDefaultAnnex("IND"))).toMatchObject({ annexCode: "B3", regular: 50.79, halfTime: 76.19, double: 101.58 });
    expect(extractHourlyRates(snap("IND", "1"), "B3").regular).toBe(25.4);
  });

  it("residential R: no double time published, lower safety equipment", () => {
    const rates = extractHourlyRates(snap("RES", "6"), sectorDefaultAnnex("RES"));
    expect(rates).toMatchObject({ annexCode: "R", regular: 47.85, halfTime: 71.78, double: null, taxableBenefit: 3.146, safetyEquipment: 0.65 });
    expect(extractHourlyRates(snap("RES", "6"), "R1")).toMatchObject({ regular: 50.2, halfTime: null, double: 100.4 });
  });

  it("civil engineering D3: no time-and-a-half published", () => {
    const rates = extractHourlyRates(snap("GCV", "6"), sectorDefaultAnnex("GCV"));
    expect(rates).toMatchObject({ annexCode: "D3", regular: 50.87, halfTime: null, double: 101.74 });
    expect(extractHourlyRates(snap("GCV", "4"), "D3").regular).toBe(43.24);
  });

  it("an unpublished annex falls back to the sector annex, then the first one", () => {
    expect(extractHourlyRates(snap("RES", "6"), "C3", "R").annexCode).toBe("R");
    expect(extractHourlyRates(snap("GCV", "6"), "ZZ").annexCode).toBe("D3");
    expect(extractHourlyRates(null, "C3")).toBeNull();
  });
});
