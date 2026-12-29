import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CCQ_SECTORS, DEFAULT_SECTOR, SECTOR_CODES, saveJobSector, sectorLabelKey, sectorOf, CCQ_RATE_TABLES, ccqRateSectorOf, isOtherSector, sectorDefaultAnnex, sectorHintKey } from "./ccq-sectors";
import { dictionaries } from "./i18n";

const sql = readFileSync(new URL("../../supabase/migrations/20261211030000_0180_ccq_sectors.sql", import.meta.url), "utf8");

describe("CCQ sectors", () => {
  it("offers the four conventions (résidentiel léger and lourd), institutionnel-commercial first and by default", () => {
    expect(SECTOR_CODES).toEqual(["IC", "IND", "RES", "RESL", "GCV"]);
    expect(DEFAULT_SECTOR).toBe("IC");
  });

  it("reads an empty, unknown or old value as institutionnel-commercial", () => {
    expect(sectorOf(null)).toBe("IC");
    expect(sectorOf("I")).toBe("IC");
    expect(sectorOf("GCV")).toBe("GCV");
    expect(sectorLabelKey("IND")).toBe("sectors.IND");
  });

  it("explains the sector of a sheet outside the IC, with the legal definition for the residential ones", () => {
    expect(isOtherSector("IC")).toBe(false);
    expect(isOtherSector(undefined)).toBe(false);
    expect(isOtherSector("RESL")).toBe(true);
    expect(sectorHintKey("IC")).toBeNull();
    expect(sectorHintKey("IND")).toBe("sectors.paidWithRules");
    expect(sectorHintKey("RESL")).toBe("sectors.def.RESL");
  });

  it("résidentiel léger and lourd: same rate service sector, annexes R and R1, one button in the rates panel", () => {
    expect([ccqRateSectorOf("RES"), sectorDefaultAnnex("RES")]).toEqual(["D", "R"]);
    expect([ccqRateSectorOf("RESL"), sectorDefaultAnnex("RESL")]).toEqual(["D", "R1"]);
    expect(CCQ_RATE_TABLES.map((s) => s.code)).toEqual(["IC", "IND", "RES", "GCV"]);
  });

  it("has a French and an English label for each sector", () => {
    for (const lang of ["fr", "en"]) {
      for (const sector of CCQ_SECTORS) {
        expect(dictionaries[lang][sector.labelKey]).toBeTruthy();
        expect(dictionaries[lang][sector.shortKey]).toBeTruthy();
      }
      for (const key of ["paidWithRules", "def.RES", "def.RESL", "residentialBoth"]) expect(dictionaries[lang][`sectors.${key}`]).toBeTruthy();
    }
  });

  it("saves the sector of one sheet and refuses an unknown code", async () => {
    const calls = [];
    const client = { rpc: (name, args) => { calls.push([name, args]); return { single: async () => ({ data: { id: "j1", sector: "IND", updated_at: "t" }, error: null }) }; } };
    await expect(saveJobSector(client, "j1", "IND")).resolves.toEqual({ id: "j1", sector: "IND", updated_at: "t" });
    expect(calls).toEqual([["set_job_mark", { p_job_id: "j1", p_sector: "IND" }]]);
    await expect(saveJobSector(client, "j1", "X")).rejects.toThrow("invalid_sector");
  });

  it("migration 0194: same codes as the app", () => {
    const residential = readFileSync(new URL("../../supabase/migrations/20261227030000_0194_residential_rules.sql", import.meta.url), "utf8");
    expect(residential).toContain(`check (sector in (${SECTOR_CODES.map((c) => `'${c}'`).join(", ")}))`);
  });

  it("migration 0180: IC by default, only a manager sets another sector", () => {
    expect(sql).toMatch(/jobs_sector_check check \(sector in \('IC', 'IND', 'RES', 'GCV'\)\)/);
    expect(sql).toMatch(/add column if not exists sector text not null default 'IC'/);
    expect(sql).toMatch(/get_my_role\(\), ''\) = 'manager' then\s+return new;/);
    expect(sql).toMatch(/tg_op = 'INSERT' then\s+new\.sector := 'IC';\s+else\s+new\.sector := old\.sector;/);
    expect(sql).not.toMatch(/alter table public\.profiles/);
  });
});
