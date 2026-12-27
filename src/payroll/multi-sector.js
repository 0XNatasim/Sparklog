// Pay of a week worked in more than one CCQ sector (phase 3 of the multi-sector plan; spec: PR #520,
// docs/rules/ccq-electricien-4-secteurs.md). The hours come from the shared engine (2.12.0: overtime rule of each sheet's
// sector, day / week counters cumulative across sectors); each sector's hours are paid at the CCQ rate of THAT sector
// (annex of the sector's general rule, level of the employee, rates in force on the date).
//
// Wired to the talon (V2.4.421: rates; V2.4.422: benefits of each sector, talonSectorSplit), Coûts (same talon) and the
// CCQ report (V2.4.440: one line per sector). Calcul keeps one base rate (warning only); push_approved_batch sends the
// sector to the Sheet. Not coded: the résidentiel reserve of hours (optional, 19.04). Every result is « à réviser » (ADR 0001) and
// lists the points of the spec still to confirm with the CCQ.
import { calculatePayrollEntriesFor, jobSector } from "../../supabase/functions/_shared/payroll_engine.js";
import { ccqRateSectorOf, sectorDefaultAnnex } from "../lib/ccq-sectors.js";
import { ccqWageOn, ccqBenefitsOn, PAYROLL_DEFAULT_ANNEX } from "./ccq-wages.js";
import { printedPayLines, residentialPremium } from "./earnings.js";

export const SECTOR_ORDER = ["IC", "IND", "RES", "RESL", "GCV"];

// Open points of the spec (§9) that the result depends on. Never resolved by guessing: the result stays « à réviser ».
export const MULTI_SECTOR_REVIEW = Object.freeze({
  draft: "Moteur multi-secteurs en brouillon : règles à faire valider par un spécialiste (ADR 0001).",
  cumul: "Heures cumulées d'un secteur à l'autre (règle écrite en génie civil, 1.01 17.1 ; à confirmer pour l'IC et l'industriel).",
  saturdayInd: "Samedi en industriel payé comme en IC (21.02 b) : à confirmer.",
  residential: "Résidentiel : léger = journée de 10 h au plus et temps supp. à 1,5× ; lourd = journée de 8 h et temps supp. à 2× ; 40 h par semaine (18.02, 19.02). Réserve d'heures (19.04, facultative) non codée.",
});

const r2 = (x) => Math.round(x * 100) / 100;

// The CCQ rate of a sector for a profile on a date. IC keeps the employee's annex (wage_schedule); another sector takes the
// annex of its general rule (B3, R, R1, D3). { rate, source, asOf, annex } — rate null = no rate known for that sector.
export function sectorRateOn(profile, sector, date) {
  const code = SECTOR_ORDER.includes(sector) ? sector : "IC";
  const annex = code === "IC" ? profile?.wage_schedule || PAYROLL_DEFAULT_ANNEX : sectorDefaultAnnex(code);
  return ccqWageOn({ level: profile?.apprentice_level, annex, date, sector: ccqRateSectorOf(code) });
}

// Compagnon's rate in the industriel sector on a date (annexe B), the base of local 568's union dues; null when unknown.
export function industrialJourneymanRateOn(date) {
  return sectorRateOn({ apprentice_level: "compagnon" }, "IND", date).rate;
}

// Hourly benefits the CCQ publishes for a sector (same annex as sectorRateOn), or null when unknown (V2.4.422).
export function sectorBenefitsOn(profile, sector, date) {
  const code = SECTOR_ORDER.includes(sector) ? sector : "IC";
  const annex = code === "IC" ? profile?.wage_schedule || PAYROLL_DEFAULT_ANNEX : sectorDefaultAnnex(code);
  return ccqBenefitsOn({ level: profile?.apprentice_level, annex, date, sector: ccqRateSectorOf(code) });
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
  if (minutes.RES || minutes.RESL) reviewReasons.push(MULTI_SECTOR_REVIEW.residential);

  const premium = Number(profile?.team_leader_premium) || 0;
  const ccqPremium = Number(profile?.team_leader_premium_ccq) || 0;
  const premiumOnOvertime = Boolean(profile?.team_leader_premium_overtime);
  let regular = 0, overtime = 0, returnNoBenefit = 0;
  const sectors = worked.map((sector) => {
    const m = minutes[sector];
    const rateInfo = sectorRateOn(profile, sector, day);
    if (rateInfo.rate == null) reviewReasons.push(`Taux CCQ introuvable pour le secteur ${sector} (annexe ${rateInfo.annex}, ${day || "date inconnue"}).`);
    const hours = { regularHours: m.regular / 60, ot150Hours: m.ot50 / 60, ot200Hours: m.ot100 / 60, returnNbHours: m.returnNoBenefit / 60 };
    // Résidentiel: overtime already at 1.5× (léger) or 2× (lourd) in the engine hours; its own team-leader premium.
    const residential = residentialPremium({ sectors: [{ sector, rate: rateInfo.rate || 0, ...hours }], premium, ccqPremium, ...hours });
    const base = printedPayLines({ ...hours, baseRate: rateInfo.rate || 0 });
    const prime = printedPayLines({ ...residential.hours, premium, ccqPremium, premiumOnOvertime });
    const lines = {
      ...prime, regularBase: base.regularBase, ot150: base.ot150, ot200: base.ot200, returnNoBenefit: base.returnNoBenefit,
      regular: r2(base.regular + prime.regular + residential.pay), overtime: r2(base.overtime + prime.overtime), residentialPremium: residential.lines,
    };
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

// ── Talon wiring (V2.4.421) ──────────────────────────────────────────────────────────────────────────
// The week of a talon split by sector, from the engine entries (each carries its sheet's `sector`).
// null when every sheet is IC: the talon then keeps its usual single-rate path, unchanged to the cent.
// `icRate` = the IC base rate the talon already resolved (payrollBaseRate). Another sector takes the CCQ rate of
// that sector (sectorRateOn); a rate not found falls back to the IC rate and says so (never a guessed amount).
// `adjustment` (payroll_hour_adjustments, signed minutes) is applied to the IC part, never below 0, and flagged.
// Returns { sectors: [{ sector, rate, rateSource, rateAsOf, annex, regularHours, ot150Hours, ot200Hours, returnNbHours }],
//           minutes: { regular, ot50, ot100, returnNoBenefit } (week totals), reviewReasons }.
export function talonSectorSplit({ entries, profile, date, icRate, adjustment = null, jobs = [] }) {
  const minutes = sectorMinutes(entries);
  if (!Object.keys(minutes).some((s) => s !== "IC")) return null;
  const reviewReasons = [MULTI_SECTOR_REVIEW.draft, MULTI_SECTOR_REVIEW_TALON];
  if (Object.keys(minutes).length > 1) reviewReasons.push(MULTI_SECTOR_REVIEW.cumul);
  if (jobs.some((j) => jobSector(j) === "IND" && new Date(`${j.job_date}T12:00:00Z`).getUTCDay() === 6)) reviewReasons.push(MULTI_SECTOR_REVIEW.saturdayInd);
  if (minutes.RES || minutes.RESL) reviewReasons.push(MULTI_SECTOR_REVIEW.residential);
  if (adjustment && ["regularMinutes", "ot15Minutes", "ot20Minutes", "returnMinutes"].some((k) => Number(adjustment[k]))) {
    const ic = minutes.IC || (minutes.IC = { regular: 0, ot50: 0, ot100: 0, returnNoBenefit: 0 });
    ic.regular = Math.max(0, ic.regular + (Number(adjustment.regularMinutes) || 0));
    ic.ot50 = Math.max(0, ic.ot50 + (Number(adjustment.ot15Minutes) || 0));
    ic.ot100 = Math.max(0, ic.ot100 + (Number(adjustment.ot20Minutes) || 0));
    ic.returnNoBenefit = Math.max(0, ic.returnNoBenefit + (Number(adjustment.returnMinutes) || 0));
    reviewReasons.push("Ajustement des heures appliqué à la part institutionnel-commercial de la semaine.");
  }
  const firstJob = [...jobs].filter(Boolean).sort((a, b) => `${a.job_date}${a.depart || ""}`.localeCompare(`${b.job_date}${b.depart || ""}`))[0];
  const firstSector = firstJob ? jobSector(firstJob) : null; // the CSN / CSD dues are taken on the week's first hour
  const totals = { regular: 0, ot50: 0, ot100: 0, returnNoBenefit: 0 };
  const sectors = SECTOR_ORDER.filter((s) => minutes[s]).map((sector) => {
    const m = minutes[sector];
    for (const k of Object.keys(totals)) totals[k] += m[k];
    let info = { rate: icRate, source: "ic", asOf: null, annex: null };
    let benefits = null;
    if (sector !== "IC") {
      benefits = sectorBenefitsOn(profile, sector, date);
      if (!benefits) reviewReasons.push(`Avantages CCQ introuvables pour le secteur ${sector} (${date || "date inconnue"}) : avantages de l'institutionnel-commercial utilisés pour ces heures.`);
      const found = sectorRateOn(profile, sector, date);
      if (found.rate == null) reviewReasons.push(`Taux CCQ introuvable pour le secteur ${sector} (annexe ${found.annex}, ${date || "date inconnue"}) : taux de l'institutionnel-commercial utilisé.`);
      else info = found;
      if (found.rate == null) info = { ...info, annex: found.annex };
    }
    return {
      sector, rate: info.rate, rateSource: info.source, rateAsOf: info.asOf, annex: info.annex, benefits, ...(sector === firstSector ? { firstOfWeek: true } : {}),
      regularHours: m.regular / 60, ot150Hours: m.ot50 / 60, ot200Hours: m.ot100 / 60, returnNbHours: m.returnNoBenefit / 60,
    };
  });
  return { sectors, minutes: totals, reviewReasons };
}

export const MULTI_SECTOR_REVIEW_TALON = "Semaine avec un secteur autre que l'institutionnel-commercial : chaque fiche est payée au taux CCQ de son secteur, avec l'avantage imposable, la retraite, les avantages sociaux de l'employeur et l'équipement de sécurité publiés par la CCQ pour ce secteur ; MÉDIC (0,68 $/h partout) ne change pas. Cotisation syndicale : sur le taux institutionnel-commercial / industriel (FTQ, International) ou sur celui de la première heure de la semaine (CSD, CSN), jamais sur un taux moyen.";
