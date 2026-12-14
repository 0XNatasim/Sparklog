// Pay of a week worked in more than one CCQ sector (phase 3 of the multi-sector plan; spec: PR #520,
// docs/rules/ccq-electricien-4-secteurs.md). The hours come from the shared engine (2.12.0: overtime rule of each sheet's
// sector, day / week counters cumulative across sectors); each sector's hours are paid at the CCQ rate of THAT sector
// (annex of the sector's general rule, level of the employee, rates in force on the date).
//
// NOT wired to the talon, DAS or the CCQ report yet: they still pay every sheet as IC. Benefits, levies, union dues,
// meals and the résidentiel reserve of hours are not per sector here. Every result is « à réviser » (ADR 0001) and
// lists the points of the spec still to confirm with the CCQ.
import { calculatePayrollEntriesFor, jobSector } from "../../supabase/functions/_shared/payroll_engine.js";
import { ccqRateSectorOf, sectorDefaultAnnex } from "../lib/ccq-sectors.js";
import { ccqWageOn, PAYROLL_DEFAULT_ANNEX } from "./ccq-wages.js";
import { printedPayLines } from "./earnings.js";

export const SECTOR_ORDER = ["IC", "IND", "RES", "GCV"];

// Open points of the spec (§9) that the result depends on. Never resolved by guessing: the result stays « à réviser ».
export const MULTI_SECTOR_REVIEW = Object.freeze({
  draft: "Moteur multi-secteurs en brouillon : règles à faire valider par un spécialiste (ADR 0001).",
  cumul: "Heures cumulées d'un secteur à l'autre (règle écrite en génie civil, 1.01 17.1 ; à confirmer pour l'IC et l'industriel).",
  saturdayInd: "Samedi en industriel payé comme en IC (21.02 b) : à confirmer.",
  residential: "Résidentiel payé comme le résidentiel léger (temps supp. à 1,5×, 19.02 2a) ; journée de 10 h et réserve d'heures non codées.",
});

const r2 = (x) => Math.round(x * 100) / 100;

// The CCQ rate of a sector for a profile on a date. IC keeps the employee's annex (wage_schedule); another sector takes the
// annex of its general rule (B3, R, D3). { rate, source, asOf, annex } — rate null = no rate known for that sector.
export function sectorRateOn(profile, sector, date) {
  const code = SECTOR_ORDER.includes(sector) ? sector : "IC";
  const annex = code === "IC" ? profile?.wage_schedule || PAYROLL_DEFAULT_ANNEX : sectorDefaultAnnex(code);
  return ccqWageOn({ level: profile?.apprentice_level, annex, date, sector: ccqRateSectorOf(code) });
}

// Minutes of the week per sector: { IC: { regular, ot50, ot100, returnNoBenefit }, … } (only the sectors worked).
export function sectorMinutes(entries) {
  const out = {};
  for (const e of entries.values()) {
    const sector = e.sector || jobSector(e.job);
    const bucket = out[sector] || (out[sector] = { regular: 0, ot50: 0, ot100: 0, returnNoBenefit: 0 });
    bucket.regular += e.regularWorkMinutes;
    bucket.ot50 += e.overtime50Minutes;
    bucket.ot100 += e.overtime100Minutes;
    bucket.returnNoBenefit += e.returnNoBenefitMinutes;
  }
  return out;
}

// Pay of one employee's week, sector by sector. `date` = the pay week date (rates in force), default = first sheet.
// Returns { sectors: [{ sector, rate, rateSource, annex, regularHours, ot150Hours, ot200Hours, returnNbHours, lines }],
//           regular, overtime, returnNoBenefit, total, requiresReview: true, reviewReasons }.
export function computeSectorPay({ profile, jobs, date, holidayDates = [], rounding = null, messierMethod = false }) {
  const list = (jobs || []).filter(Boolean);
  const day = date || list.reduce((min, j) => (j?.job_date && (!min || j.job_date < min) ? j.job_date : min), null);
  const entries = calculatePayrollEntriesFor(list, profile, { holidayDates, rounding, messierMethod });
  const minutes = sectorMinutes(entries);
  const reviewReasons = [MULTI_SECTOR_REVIEW.draft];
  const worked = SECTOR_ORDER.filter((s) => minutes[s]);
  if (worked.length > 1) reviewReasons.push(MULTI_SECTOR_REVIEW.cumul);
  if (list.some((j) => jobSector(j) === "IND" && new Date(`${j.job_date}T12:00:00Z`).getUTCDay() === 6)) reviewReasons.push(MULTI_SECTOR_REVIEW.saturdayInd);
  if (minutes.RES) reviewReasons.push(MULTI_SECTOR_REVIEW.residential);

  const premium = Number(profile?.team_leader_premium) || 0;
  const ccqPremium = Number(profile?.team_leader_premium_ccq) || 0;
  const premiumOnOvertime = Boolean(profile?.team_leader_premium_overtime);
  let regular = 0, overtime = 0, returnNoBenefit = 0;
  const sectors = worked.map((sector) => {
    const m = minutes[sector];
    const rateInfo = sectorRateOn(profile, sector, day);
    if (rateInfo.rate == null) reviewReasons.push(`Taux CCQ introuvable pour le secteur ${sector} (annexe ${rateInfo.annex}, ${day || "date inconnue"}).`);
    const hours = { regularHours: m.regular / 60, ot150Hours: m.ot50 / 60, ot200Hours: m.ot100 / 60, returnNbHours: m.returnNoBenefit / 60 };
    // Résidentiel léger: every overtime hour at 1.5× — already in ot150Hours (engine), so the usual lines apply.
    const lines = printedPayLines({ ...hours, baseRate: rateInfo.rate || 0, premium, ccqPremium, premiumOnOvertime });
    regular += lines.regular; overtime += lines.overtime; returnNoBenefit += lines.returnNoBenefit;
    return { sector, rate: rateInfo.rate, rateSource: rateInfo.source, rateAsOf: rateInfo.asOf, annex: rateInfo.annex, ...hours, lines };
  });
  return {
    sectors,
    regular: r2(regular), overtime: r2(overtime), returnNoBenefit: r2(returnNoBenefit),
    total: r2(regular + overtime + returnNoBenefit),
    requiresReview: true,
    reviewReasons,
  };
}
