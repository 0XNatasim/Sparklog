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
  it("adds it after JobID in the job tables, so every other column keeps its index", () => {
    expect(src).toMatch(/'Approuvé par', 'JobID', 'KM retour'/);
    expect(src).toContain("j.id, j.kmRet || 0");
    expect(src).toContain("const F3_JOB_COLS = F3_DATA_HEADERS.length;");
  });
  it("sizes the explorer block, the section 05 rows and the column widths for it", () => {
    expect(src).toContain("F3.DATA_COL + F3_JOB_COLS - 1");
    expect(src).toContain("F3_bodyRows_(sh, row, n, F3_JOB_COLS)");
    expect(src).toMatch(/WIDTHS: \[[^\]]*105, 62/);
  });
  it("leaves the speed alert on the outbound km only (KM = km_aller)", () => {
    expect(src).toContain("? j.km / (j.route / 60) : 0;");
  });
});

describe("Stats script — speed alert skipped on short routes and internal OTs", () => {
  it("checks the speed only from 5 min of route and on a client OT", () => {
    expect(src).toContain("MIN_SPEED_ROUTE_MIN: 5,");
    expect(src).toContain("j.route >= F3.MIN_SPEED_ROUTE_MIN && F3_isClientOt_(j.ot)");
  });
  it("tells a client OT (3+ digits) from an internal one, like isClientOt of the app", () => {
    const body = /function F3_isClientOt_\(ot\) \{([\s\S]*?)\n\}/.exec(src)[1];
    const isClient = new Function("ot", body);
    expect(isClient("265962")).toBe(true);
    expect(isClient("OT-265962")).toBe(true);
    for (const ot of ["Entrepôt", "Inventaire entrepot", "FORMATION HILO EMBAUCHE", "MEETING INTERNE MESSIER", "", null]) {
      expect(isClient(ot)).toBe(false);
    }
  });
});

describe("Stats script — Zone and Entrepôt (V2.4.378)", () => {
  it("reads the Data columns by title (absent = empty)", () => {
    expect(src).toContain("zone: ['zone'], entrepot: ['entrepot']");
    expect(src).toContain("zone: c.zone >= 0");
    expect(src).toContain("wh: c.entrepot >= 0");
  });
  it("adds both after KM retour in the job tables, the explorer block and the margins", () => {
    expect(src).toMatch(/'JobID', 'KM retour', 'Zone', 'Entrepôt'\];/);
    expect(src).toContain("j.kmRet || 0, j.zone || '', j.wh || '']");
    expect(src).toContain("sh.hideColumns(F3_JOB_COLS + 2");
  });
  it("filters the explorer by zone and totals each zone in its own section", () => {
    expect(src).toContain("label(18, 'ZONE')");
    expect(src).toContain("col(17)");
    expect(src).toContain("function F3_renderZones_(sh, row, model)");
    expect(src).toContain("F3_renderZones_(sh, row + 1, model)");
  });
});
