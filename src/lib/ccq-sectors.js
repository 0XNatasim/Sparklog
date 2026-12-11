// The four CCQ sectors (conventions collectives 2025-2029). Migration 0180: jobs.sector, IC by default, changed only by a
// manager on the sheet (another sector is rare). Phase 1 only: the payroll engine, the CCQ rates, the
// benefits and the monthly CCQ report still apply the institutionnel-commercial rules to every sheet.
export const DEFAULT_SECTOR = "IC";

export const CCQ_SECTORS = [
  { code: "IC", labelKey: "sectors.IC", shortKey: "sectors.short.IC" },
  { code: "IND", labelKey: "sectors.IND", shortKey: "sectors.short.IND" },
  { code: "RES", labelKey: "sectors.RES", shortKey: "sectors.short.RES" },
  { code: "GCV", labelKey: "sectors.GCV", shortKey: "sectors.short.GCV" },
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
