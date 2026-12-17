// CCQ hourly wage of a pay week (décision du propriétaire 2026-12-11, « CCQ seulement ») :
// for a CCQ employee (employee, foreman) the payroll takes the CCQ regular rate of the week — level
// (apprentice_level), annex (wage_schedule, default of the sector) and the rates in force that day —
// and never the profile's hourly_rate, not even as a negotiated override. Office staff, the owner and
// subcontractors (isNonCcqRole) keep the rate of their profile.
//
// Where the rates come from: ccq_rate_snapshots (daily sync of the CCQ rate service, ~4 h Montréal).
// Each row = the rates the CCQ publishes FOR its rates_to_date, so the rate of a week = the latest
// snapshot whose rates_to_date ≤ the week's date (src/lib/ccq-wages-load.js installs them).
// Without a snapshot on or before that date (before 2026-06-19, or the read failed), the coded C3 grid
// (CCQ_ELECTRICIAN_IC_C3, same values) applies for the IC C3 annex; anything else falls back to the
// profile's rate and the talon is marked for review (never a silent guess).
import { CCQ_ELECTRICIAN_IC_C3 } from "./ccq-benefits.js";
import { isNonCcqRole } from "../lib/roles.js";

// apprentice_level (profiles) → CCQ skillId / the level key of the coded grid.
export const LEVEL_TO_CCQ_SKILL = Object.freeze({ compagnon: "6", apprenti_4: "4", apprenti_3: "3", apprenti_2: "2", apprenti_1: "1" });
const LEVEL_TO_CODED = Object.freeze({ compagnon: "journeyman", apprenti_4: "apprentice4", apprenti_3: "apprentice3", apprenti_2: "apprentice2", apprenti_1: "apprentice1" });

// The payroll is IC (sector C of the rate service) until the multi-sector engine (phase 3).
export const PAYROLL_RATE_SECTOR = "C";
export const PAYROLL_DEFAULT_ANNEX = "C3";

let snapshots = new Map(); // `${sector}:${skill}` → [{ date, rates: { C3: 50.79, … } }] sorted by date

// rows: [{ date: "YYYY-MM-DD", sector: "C", skill: "6", rates: { C3: 50.79, C6: 53.2 } }]. Replaces the registry.
export function setCcqWageSnapshots(rows = []) {
  const next = new Map();
  for (const row of rows) {
    if (!row?.date || !row?.sector || !row?.skill || !row?.rates) continue;
    const key = `${row.sector}:${row.skill}`;
    if (!next.has(key)) next.set(key, []);
    next.get(key).push({ date: String(row.date).slice(0, 10), rates: row.rates, benefits: row.benefits || {} });
  }
  for (const list of next.values()) list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  snapshots = next;
}

export function getCcqWageSnapshots() {
  return snapshots;
}

const normLevel = (level) => (LEVEL_TO_CCQ_SKILL[level] ? level : "compagnon");
const normAnnex = (annex) => {
  const code = String(annex || "").trim().toUpperCase();
  return code || PAYROLL_DEFAULT_ANNEX;
};

// { rate, source: "snapshot" | "coded" | null, asOf, annex, level }. rate null = no CCQ rate known.
export function ccqWageOn({ level, annex, date, sector = PAYROLL_RATE_SECTOR } = {}) {
  const lvl = normLevel(level);
  const code = normAnnex(annex);
  const day = date ? String(date).slice(0, 10) : null;
  const list = snapshots.get(`${sector}:${LEVEL_TO_CCQ_SKILL[lvl]}`) || [];
  let found = null;
  for (const snap of list) {
    if (day && snap.date > day) break;
    found = snap;
  }
  const rate = found ? Number(found.rates?.[code]) : NaN;
  if (Number.isFinite(rate) && rate > 0) return { rate, source: "snapshot", asOf: found.date, annex: code, level: lvl };
  if (sector === PAYROLL_RATE_SECTOR && code === PAYROLL_DEFAULT_ANNEX) {
    const coded = CCQ_ELECTRICIAN_IC_C3.levels[LEVEL_TO_CODED[lvl]]?.hourlyWage;
    if (coded) return { rate: coded, source: "coded", asOf: null, annex: code, level: lvl };
  }
  return { rate: null, source: null, asOf: null, annex: code, level: lvl };
}

// Hourly benefit amounts the CCQ publishes for one annex of a sector on a date (« Avantages sociaux » and « Équipement de
// sécurité » of the rate service, V2.4.422): { pensionPerHour, employerPerHour, medicPerHour, taxablePerHour, safetyPerHour,
// asOf, annex, level }, or null when no snapshot on or before that date has them (never a coded guess).
export function ccqBenefitsOn({ level, annex, date, sector = PAYROLL_RATE_SECTOR } = {}) {
  const lvl = normLevel(level);
  const code = normAnnex(annex);
  const day = date ? String(date).slice(0, 10) : null;
  const list = snapshots.get(`${sector}:${LEVEL_TO_CCQ_SKILL[lvl]}`) || [];
  let found = null;
  for (const snap of list) {
    if (day && snap.date > day) break;
    found = snap;
  }
  const b = found?.benefits?.[code];
  const keys = ["pensionPerHour", "employerPerHour", "medicPerHour", "taxablePerHour", "safetyPerHour"];
  if (!b || !keys.every((k) => Number.isFinite(b[k]))) return null;
  return { ...Object.fromEntries(keys.map((k) => [k, b[k]])), asOf: found.date, annex: code, level: lvl };
}

// The base rate the payroll uses for a profile on a date.
// { rate, source: "profile" | "snapshot" | "coded" | "profileFallback", asOf, annex, reviewReason }
export function payrollBaseRate(profile, date) {
  const own = Number(profile?.hourly_rate) || 0;
  if (!profile || isNonCcqRole(profile.role)) return { rate: own, source: "profile", asOf: null, annex: null, reviewReason: null };
  const ccq = ccqWageOn({ level: profile.apprentice_level, annex: profile.wage_schedule, date });
  if (ccq.rate != null) return { rate: ccq.rate, source: ccq.source, asOf: ccq.asOf, annex: ccq.annex, reviewReason: null };
  return {
    rate: own, source: "profileFallback", asOf: null, annex: ccq.annex,
    reviewReason: `Taux CCQ introuvable (annexe ${ccq.annex}, ${date || "date inconnue"}) : le taux de la fiche est utilisé.`,
  };
}
