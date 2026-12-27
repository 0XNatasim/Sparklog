import dayjs from "dayjs";
import { calculatePayrollEntriesFor, roundHours } from "./payroll-calculations";
import { payrollBaseRate } from "../payroll/ccq-wages.js";
import { sectorRateOn } from "../payroll/multi-sector.js";
import { ccqRateSectorOf, sectorDefaultAnnex, sectorOf } from "./ccq-sectors.js";

const ELECTRICIAN_TRADE_CODE = "220";

// Sector names as the CCQ guide lists them (« Guide pour remplir le rapport mensuel », PD5277, Secteur : « Si la
// personne salariée a travaillé dans plus d'un secteur, déclarez séparément chaque secteur travaillé durant la période »).
// The guide gives no letter code: `secteurActivite` keeps the letter Sparklog already used for the IC (« C ») and, for
// the other sectors, the sectorId of the CCQ rate service (B, D, A). To confirm on the CCQ portal before relying on it.
export const CCQ_REPORT_SECTOR_NAMES = Object.freeze({
  IC: "Institutionnel et commercial",
  IND: "Industriel",
  RES: "Résidentiel",
  RESL: "Résidentiel", // same sector, annex R-1: its own line
  GCV: "Génie civil et voirie",
});

// Annex and CCQ rate of a sector for the report: IC = the employee's annex and payrollBaseRate (unchanged); another
// sector = the annex of its general rule (B3, R, R1, D3) and the CCQ rate of that sector (null when unknown, never guessed).
function sectorAnnexAndRate(profile, sector, date) {
  if (sector === "IC") return { annexe: formatAppendixCode(profile.wage_schedule), tauxHoraire: payrollBaseRate(profile, date).rate || null };
  return { annexe: formatAppendixCode(sectorDefaultAnnex(sector)), tauxHoraire: sectorRateOn(profile, sector, date).rate || null };
}

export function weekEndingSaturday(date) {
  const value = dayjs(date);
  if (!value.isValid()) return "";
  return value.add((6 - value.day() + 7) % 7, "day").format("YYYY-MM-DD");
}

// CCQ appendix codes are written with a hyphen on the monthly report (e.g. "C-3").
// Employee records store the compact rate-table code (e.g. "C3"); normalize on export.
export function formatAppendixCode(code) {
  if (code == null) return null;
  const trimmed = String(code).trim();
  if (trimmed === "") return null;
  return trimmed.replace(/^([A-Za-z]+)-?(\d.*)$/, "$1-$2");
}

// `roundingByUser` (src/lib/day-rounding.js): each day's hours rounded to 15 minutes, as on the talon.
export function buildCcqWeeklyRecords(jobs, profilesById, { messierMethod = false, holidayDates = [], roundingByUser = null } = {}) {
  const groups = new Map();
  const sortedJobs = [...jobs].sort((a, b) => `${a.job_date}${a.depart || ""}`.localeCompare(`${b.job_date}${b.depart || ""}`));
  // The overtime split (daily 8h → 1.5x/2x, with a per-week first-hour allowance) is
  // per employee AND depends on each employee's first-hour policy, so compute entries
  // per user — never once across everyone, which would mix the weekly allowance and
  // ignore each person's policy.
  const jobsByUser = new Map();
  for (const job of sortedJobs) {
    if (!jobsByUser.has(job.user_id)) jobsByUser.set(job.user_id, []);
    jobsByUser.get(job.user_id).push(job);
  }
  const payrollEntries = new Map();
  for (const [userId, userJobs] of jobsByUser) {
    const options = { messierMethod, holidayDates, rounding: roundingByUser?.get(userId) || null };
    for (const [jobId, entry] of calculatePayrollEntriesFor(userJobs, profilesById.get(userId), options)) {
      payrollEntries.set(jobId, entry);
    }
  }

  // Regular minutes already counted in the employee's week, all sectors together (the 40 h are per week, not per sector).
  const weekRegular = new Map();
  for (const job of sortedJobs) {
    const profile = profilesById.get(job.user_id) || {};
    const dateSFL = weekEndingSaturday(job.job_date);
    const sector = sectorOf(job.sector);
    const secteur = ccqRateSectorOf(sector);
    const key = [job.user_id, dateSFL, ELECTRICIAN_TRADE_CODE, sector, profile.work_region, profile.wage_schedule].join("|");
    if (!groups.has(key)) {
      const { annexe, tauxHoraire } = sectorAnnexAndRate(profile, sector, job.job_date);
      groups.set(key, {
        nas: profile.nas_employee || null,
        nom: profile.full_name || null,
        semaineFinissantLe: dateSFL,
        codeMetier: ELECTRICIAN_TRADE_CODE,
        secteurActivite: secteur,
        secteurNom: CCQ_REPORT_SECTOR_NAMES[sector],
        region: profile.work_region || null,
        annexe,
        union: profile.union_association || null,
        // CCQ rate of the week and of the sector (« CCQ seulement », src/payroll/ccq-wages.js), like the talons.
        tauxHoraire,
        heuresRegulieres: 0,
        heuresSup50: 0,
        heuresSup100: 0,
        heuresRetourSansAvantages: 0,
        heuresTotal: 0,
        _regularMinutes: 0,
        _sup50Minutes: 0,
        _sup100Minutes: 0,
        _returnNbMinutes: 0,
      });
    }

    const record = groups.get(key);
    const entry = payrollEntries.get(job.id);
    let regularWork = entry.regularWorkMinutes;
    let sup50 = entry.overtime50Minutes;
    let sup100 = entry.overtime100Minutes;

    // Weekly overtime: hours beyond 40 regular/week are overtime. Normally the first
    // hour of the week is 1.5x, but an employee whose policy pays the first hour at
    // double time gets this weekly overflow at 2x as well. The overflow follows the sheet's
    // sector like the engine (SECTOR_OVERTIME): génie civil and résidentiel lourd all at 2x, résidentiel léger all at 1.5x.
    const weekKey = `${job.user_id}|${dateSFL}`;
    const counted = weekRegular.get(weekKey) || 0;
    const weeklyRegularRoom = Math.max(0, 40 * 60 - counted);
    if (regularWork > weeklyRegularRoom) {
      const overflow = regularWork - weeklyRegularRoom;
      const double = sector === "GCV" || sector === "RESL" || (sector !== "RES" && profile.overtime_first_hour_double);
      if (double) sup100 += overflow;
      else sup50 += overflow;
      regularWork = weeklyRegularRoom;
    }
    weekRegular.set(weekKey, counted + regularWork);
    record._regularMinutes += regularWork + entry.returnRegularMinutes;
    record._sup50Minutes += sup50;
    record._sup100Minutes += sup100;
    // Return time carved out beyond 8h: paid at base rate, no social benefits. Kept
    // as its own line so the CCQ report / sheet excludes it from the benefit base.
    record._returnNbMinutes += entry.returnNoBenefitMinutes;
  }

  return [...groups.values()].map((record) => {
    record.heuresRegulieres = roundHours(record._regularMinutes);
    record.heuresSup50 = roundHours(record._sup50Minutes);
    record.heuresSup100 = roundHours(record._sup100Minutes);
    record.heuresRetourSansAvantages = roundHours(record._returnNbMinutes);
    record.heuresTotal = roundHours(record._regularMinutes + record._sup50Minutes + record._sup100Minutes + record._returnNbMinutes);
    delete record._regularMinutes;
    delete record._sup50Minutes;
    delete record._sup100Minutes;
    delete record._returnNbMinutes;
    return record;
  });
}

export function missingCcqFields(record) {
  return ["nas", "nom", "semaineFinissantLe", "codeMetier", "secteurActivite", "region", "annexe", "tauxHoraire"]
    .filter((field) => record[field] == null || record[field] === "");
}
