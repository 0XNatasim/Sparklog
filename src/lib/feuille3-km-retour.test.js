import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The Stats script is pasted by hand in Google. Its pure parts (Data reading, model, job rows, zone filter)
// run here as-is; the Google calls (SpreadsheetApp…) are only checked in the source.
const src = readFileSync(new URL("../../supabase/functions/push_approved_batch/apps-script-feuille3.js", import.meta.url), "utf8");
const api = new Function(
  `${src}\nreturn { F3, F3_DATA_HEADERS, F3_REG, F3_JOB_COLS, F3_jobRow_, F3_zoneChoices_, F3_zoneModel_, F3_buildModel_, F3_parseRows_, F3_isClientOt_, F3_ZONE_ALL };`,
)();

const HEADER = ["Date", "Employé", "Courriel", "Téléphone", "OT", "Départ", "Arrivée", "Fin", "Heures", "KM", "Approuvé par",
  "Approuvé le", "JobID", "Trajet non payé (min)", "Heures payées", "Minimum 8 h (min)", "KM retour", "Zone", "Entrepôt", "Temps retour (min)"];
const line = (id, { zone = "", kmRet = 0, ret = "", day = "2026-12-08", dep = "08:00" } = {}) =>
  [day, "Personne Exemple", "personne@example.com", "", `OT-26596${id.length}`, dep, "08:30", "11:00", "3h00", 20, "Gestion", "",
    id, 0, "3h00", 0, kmRet, zone, "Entrepôt Exemple", ret];
const modelOf = (lines, header = HEADER) => {
  const grid = [header, ...lines.map((l) => l.slice(0, header.length))];
  const parsed = api.F3_parseRows_(grid, grid.map((r) => r.map(String)), (d) => d);
  return api.F3_buildModel_(parsed.rows, parsed.skipped);
};
const at = (row, title) => row[api.F3_DATA_HEADERS.indexOf(title)];

describe("Stats script — job tables (sections 05 and 06)", () => {
  it("puts KM retour and Temps retour right after KM, before % route", () => {
    const h = api.F3_DATA_HEADERS;
    expect(h.slice(h.indexOf("KM"), h.indexOf("% route") + 1)).toEqual(["KM", "KM retour", "Temps retour", "% route"]);
    expect(api.F3_JOB_COLS).toBe(20);
    expect(api.F3.WIDTHS).toHaveLength(api.F3_JOB_COLS);
    expect(api.F3.WIDTHS[h.indexOf("Alertes")]).toBe(230); // the alert text keeps the wide column
  });
  it("fills each column from Data: return km, return time (minutes → duration), zone", () => {
    const m = modelOf([line("a", { zone: "Rive-Sud 1", kmRet: 15, ret: 30 })]);
    const row = api.F3_jobRow_(m.jobs[0], "Personne Exemple");
    expect(row).toHaveLength(api.F3_JOB_COLS);
    expect(at(row, "KM")).toBe(20);
    expect(at(row, "KM retour")).toBe(15);
    expect(at(row, "Temps retour")).toBeCloseTo(30 / 1440);
    expect(at(row, "Zone")).toBe("Rive-Sud 1");
    expect(at(row, "JobID")).toBe("a");
  });
  it("leaves Temps retour empty when Data has no such column or no billable return", () => {
    const old = modelOf([line("a", { ret: 45 })], HEADER.slice(0, 19));
    expect(at(api.F3_jobRow_(old.jobs[0], "x"), "Temps retour")).toBe("");
    expect(at(api.F3_jobRow_(modelOf([line("b", { ret: 0 })]).jobs[0], "x"), "Temps retour")).toBe("");
  });
  it("points the explorer formulas at the moved columns", () => {
    const h = api.F3_DATA_HEADERS;
    expect(api.F3_REG).toMatchObject({
      date: h.indexOf("Date"), emp: h.indexOf("Employé"), ot: h.indexOf("OT"), route: h.indexOf("Route"),
      total: h.indexOf("Total"), km: h.indexOf("KM"), alerts: h.indexOf("Alertes"), par: h.indexOf("Approuvé par"),
      id: h.indexOf("JobID"), zone: h.indexOf("Zone"),
    });
    expect(src).toContain("col(R.zone)");
    expect(src).toContain("F3.DATA_COL + F3_JOB_COLS - 1");
    // the formula probe cell must sit after the hidden register (AA + 20 columns)
    expect(api.F3.CHART_COL).toBeGreaterThanOrEqual(api.F3.DATA_COL + api.F3_JOB_COLS);
  });
});

describe("Stats script — zone filter at the top (row of the VUE)", () => {
  const m = modelOf([line("a", { zone: "Rive-Sud 1" }), line("bb", { zone: "Laval", dep: "12:00" }), line("ccc", { dep: "15:00" })]);
  it("offers every zone of Data, then « Sans zone » when some jobs have none", () => {
    expect(api.F3_zoneChoices_(m)).toEqual([api.F3_ZONE_ALL, "Laval", "Rive-Sud 1", "Sans zone"]);
  });
  it("limits the model to the chosen zone, « Sans zone » to the jobs without one", () => {
    expect(api.F3_zoneModel_(m, api.F3_ZONE_ALL)).toBe(m);
    const laval = api.F3_zoneModel_(m, "Laval");
    expect(laval.jobs.map((j) => j.id)).toEqual(["bb"]);
    expect(laval.zone).toBe("Laval");
    expect(api.F3_zoneModel_(m, "Sans zone").jobs.map((j) => j.id)).toEqual(["ccc"]);
  });
  it("rebuilds the whole tab on a zone change, and 04B keeps comparing every zone", () => {
    expect(src).toContain("if (isZone) { F3_render_(ss, full); return; }");
    expect(src).toContain("F3_renderZones_(sh, row + 1, full)");
    expect(src).toContain("const model = F3_zoneModel_(full, pos.zone);");
  });
});

describe("Stats script — speed alert skipped on short routes and internal OTs", () => {
  it("checks the speed only from 5 min of route and on a client OT, on the outbound km", () => {
    expect(src).toContain("MIN_SPEED_ROUTE_MIN: 5,");
    expect(src).toContain("j.route >= F3.MIN_SPEED_ROUTE_MIN && F3_isClientOt_(j.ot) ? j.km / (j.route / 60) : 0;");
  });
  it("tells a client OT (3+ digits) from an internal one, like isClientOt of the app", () => {
    expect(api.F3_isClientOt_("265962")).toBe(true);
    expect(api.F3_isClientOt_("OT-265962")).toBe(true);
    for (const ot of ["Entrepôt", "Inventaire entrepot", "FORMATION HILO EMBAUCHE", "MEETING INTERNE MESSIER", "", null]) {
      expect(api.F3_isClientOt_(ot)).toBe(false);
    }
  });
});

describe("Stats script — Data read by column title", () => {
  it("reads KM retour, Temps retour, Zone and Entrepôt by title (absent = 0 / empty)", () => {
    const [job] = modelOf([line("a", { zone: "Laval", kmRet: 7, ret: 20 })]).jobs;
    expect(job).toMatchObject({ kmRet: 7, retMin: 20, zone: "Laval", wh: "Entrepôt Exemple" });
    const [bare] = modelOf([line("a")], HEADER.slice(0, 13)).jobs;
    expect(bare).toMatchObject({ kmRet: 0, retMin: 0, zone: "", wh: "" });
  });
});
