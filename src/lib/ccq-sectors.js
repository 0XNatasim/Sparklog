// The four CCQ sectors (conventions collectives 2025-2029). Migration 0180: profiles.sector (default of the employee) and
// jobs.sector (copied from the employee when the sheet is created). Phase 1 only: the payroll engine, the CCQ rates, the
// benefits and the monthly CCQ report still apply the institutionnel-commercial rules to every sheet.
export const DEFAULT_SECTOR = "IC";

export const CCQ_SECTORS = [
  { code: "IC", labelKey: "sectors.IC" },
  { code: "IND", labelKey: "sectors.IND" },
  { code: "RES", labelKey: "sectors.RES" },
  { code: "GCV", labelKey: "sectors.GCV" },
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
