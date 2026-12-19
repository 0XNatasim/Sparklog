// The four CCQ sectors (conventions collectives 2025-2029). Migration 0180: jobs.sector, IC by default, changed only by a
// manager on the sheet (another sector is rare). Phase 1 only: the payroll engine, the CCQ rates, the
// benefits and the monthly CCQ report still apply the institutionnel-commercial rules to every sheet.
export const DEFAULT_SECTOR = "IC";

// `rateSector` = the sectorId of the CCQ wage-rate service (www.ccq.org/api/wagerates/Rates), read on 2026-12-11
// for the electrician (occupation 220): C = institutionnel et commercial, B = industriel, D = résidentiel,
// A = génie civil et voirie. `defaultAnnex` = the general-rule annex of the sector (day work).
export const CCQ_SECTORS = [
  { code: "IC", labelKey: "sectors.IC", shortKey: "sectors.short.IC", rateSector: "C", defaultAnnex: "C3" },
  { code: "IND", labelKey: "sectors.IND", shortKey: "sectors.short.IND", rateSector: "B", defaultAnnex: "B3" },
  { code: "RES", labelKey: "sectors.RES", shortKey: "sectors.short.RES", rateSector: "D", defaultAnnex: "R" },
  { code: "GCV", labelKey: "sectors.GCV", shortKey: "sectors.short.GCV", rateSector: "A", defaultAnnex: "D3" },
];

export const SECTOR_CODES = CCQ_SECTORS.map((sector) => sector.code);

// A stored value, or the default when it is empty / unknown (old 'I' = institutionnel-commercial).
export function sectorOf(value) {
  return SECTOR_CODES.includes(value) ? value : DEFAULT_SECTOR;
}

export function sectorLabelKey(value) {
  return `sectors.${sectorOf(value)}`;
}

// True while the pay of this sector is still computed with the institutionnel-commercial rules.
export function sectorPaidAsCommercial(value) {
  return sectorOf(value) !== DEFAULT_SECTOR;
}

// A manager marks the sector of one sheet (migration 0180: only a manager can change jobs.sector). Returns the saved row.
export async function saveJobSector(client, jobId, sector) {
  if (!SECTOR_CODES.includes(sector)) throw new Error("invalid_sector");
  const { data, error } = await client.from("jobs").update({ sector }).eq("id", jobId).select("id, sector, updated_at").single();
  if (error) throw error;
  return data;
}

function sectorEntry(value) {
  const code = sectorOf(value);
  return CCQ_SECTORS.find((sector) => sector.code === code);
}

// The sectorId to send to the CCQ wage-rate service for a Sparklog sector (empty / unknown = IC = "C").
export function ccqRateSectorOf(value) {
  return sectorEntry(value).rateSector;
}

// The general-rule annex of a sector (C3, B3, R, D3).
export function sectorDefaultAnnex(value) {
  return sectorEntry(value).defaultAnnex;
}
