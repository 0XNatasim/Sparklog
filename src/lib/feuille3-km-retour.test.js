import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The Stats script (pasted by hand in Google) cannot run here: lock the « KM retour » wiring in its source.
const src = readFileSync(new URL("../../supabase/functions/push_approved_batch/apps-script-feuille3.js", import.meta.url), "utf8");

describe("Stats script — KM retour column (section 05)", () => {
  it("reads the Data column « KM retour » by its title (absent = 0)", () => {
    expect(src).toContain("kmRetour: ['km retour']");
    expect(src).toContain("kmRetour: -1");
    expect(src).toContain("kmRet: c.kmRetour >= 0");
  });
  it("adds it as the LAST column of the job tables, so every other column keeps its index", () => {
    expect(src).toMatch(/'Approuvé par', 'JobID', 'KM retour'\];/);
    expect(src).toContain("j.id, j.kmRet || 0]");
    expect(src).toContain("const F3_JOB_COLS = F3_DATA_HEADERS.length;");
  });
  it("sizes the explorer block, the section 05 rows and the column widths for it", () => {
    expect(src).toContain("F3.DATA_COL + F3_JOB_COLS - 1");
    expect(src).toContain("F3_bodyRows_(sh, row, n, F3_JOB_COLS)");
    expect(src).toMatch(/WIDTHS: \[[^\]]*105, 62\]/);
  });
  it("leaves the speed alert on the outbound km only (KM = km_aller)", () => {
    expect(src).toContain("const speed = j.route > 0 ? j.km / (j.route / 60) : 0;");
  });
});
