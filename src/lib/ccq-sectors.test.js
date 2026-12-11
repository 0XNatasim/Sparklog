import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CCQ_SECTORS, DEFAULT_SECTOR, SECTOR_CODES, sectorLabelKey, sectorOf, sectorPaidAsCommercial } from "./ccq-sectors";
import { dictionaries } from "./i18n";

const sql = readFileSync(new URL("../../supabase/migrations/20261211030000_0180_ccq_sectors.sql", import.meta.url), "utf8");

describe("CCQ sectors", () => {
  it("offers the four conventions, institutionnel-commercial first and by default", () => {
    expect(SECTOR_CODES).toEqual(["IC", "IND", "RES", "GCV"]);
    expect(DEFAULT_SECTOR).toBe("IC");
  });

  it("reads an empty, unknown or old value as institutionnel-commercial", () => {
    expect(sectorOf(null)).toBe("IC");
    expect(sectorOf("I")).toBe("IC");
    expect(sectorOf("GCV")).toBe("GCV");
    expect(sectorLabelKey("IND")).toBe("sectors.IND");
  });

  it("warns that every sector other than IC is still paid with the IC rules", () => {
    expect(sectorPaidAsCommercial("IC")).toBe(false);
    expect(sectorPaidAsCommercial(undefined)).toBe(false);
    expect(sectorPaidAsCommercial("RES")).toBe(true);
  });

  it("has a French and an English label for each sector", () => {
    for (const lang of ["fr", "en"]) {
      for (const sector of CCQ_SECTORS) expect(dictionaries[lang][sector.labelKey]).toBeTruthy();
      expect(dictionaries[lang]["sectors.paidAsCommercial"]).toBeTruthy();
    }
  });

  it("migration 0180: same codes as the app, IC by default, sheet sector set by the server", () => {
    expect(sql).toMatch(/profiles_ccq_sector_code check \(sector in \('IC', 'IND', 'RES', 'GCV'\)\)/);
    expect(sql).toMatch(/jobs_sector_check check \(sector in \('IC', 'IND', 'RES', 'GCV'\)\)/);
    expect(sql).toMatch(/alter column sector set default 'IC'/);
    expect(sql).toMatch(/new\.sector := coalesce\(\(select p\.sector from public\.profiles p where p\.id = new\.user_id\), 'IC'\)/);
    expect(sql).toMatch(/get_my_role\(\), ''\) <> 'manager' then\s+new\.sector := old\.sector/);
  });
});
