import { roundCents, toDollars } from "./money.js";

// Spec step 16-17. The CCQ / time engine produces GROSS pay lines; this payroll
// engine only receives amounts + a type, and each type declares what it is
// subject to. Keeping this table separate is what lets CCQ stay out of the tax
// engine (spec step 17: TIME → CCQ → GROSS → PAYROLL).

// EarningsTreatment flags: is this amount subject to each statutory calculation?
export const EARNING_TREATMENT = {
  regular:             { federalTax: true,  quebecTax: true,  rrq: true,  ei: true,  rqap: true,  fss: true,  labourStandards: true },
  overtime:            { federalTax: true,  quebecTax: true,  rrq: true,  ei: true,  rqap: true,  fss: true,  labourStandards: true },
  vacation:            { federalTax: true,  quebecTax: true,  rrq: true,  ei: true,  rqap: true,  fss: true,  labourStandards: true },
  statHoliday:         { federalTax: true,  quebecTax: true,  rrq: true,  ei: true,  rqap: true,  fss: true,  labourStandards: true },
  bonus:               { federalTax: true,  quebecTax: true,  rrq: true,  ei: true,  rqap: true,  fss: true,  labourStandards: true },
  commission:          { federalTax: true,  quebecTax: true,  rrq: true,  ei: true,  rqap: true,  fss: true,  labourStandards: true },
  retroactivePay:      { federalTax: true,  quebecTax: true,  rrq: true,  ei: true,  rqap: true,  fss: true,  labourStandards: true },
  // Taxable benefit: taxed and pensionable, but a non-cash benefit is not
  // EI-insurable. _PLACEHOLDER treatment — confirm per benefit type at validation.
  taxableBenefit:      { federalTax: true,  quebecTax: true,  rrq: true,  ei: false, rqap: true,  fss: true,  labourStandards: true },
  // Expense reimbursement: not remuneration — subject to nothing.
  expenseReimbursement:{ federalTax: false, quebecTax: false, rrq: false, ei: false, rqap: false, fss: false, labourStandards: false },
};

export const EARNING_TYPES = Object.keys(EARNING_TREATMENT);

// Sum earnings into per-base gross totals (in cents). Each base only includes the
// earning lines whose treatment marks it subject. `cash` excludes non-cash
// benefits (used for net-pay: a taxable benefit is taxed but not paid out).
export function computeGross(earnings = []) {
  const bases = {
    total: 0, cash: 0,
    federalTax: 0, quebecTax: 0, rrq: 0, ei: 0, rqap: 0, fss: 0, labourStandards: 0,
    workforceFund: 0, // FDRCMO « masse salariale »: every earning, plus the CCQ adjustments
  };
  const unknownTypes = [];

  for (const line of earnings) {
    const cents = roundCents(line.amount);
    if (!cents) continue;
    const treatment = EARNING_TREATMENT[line.type];
    if (!treatment) { unknownTypes.push(line.type); continue; }

    // Expense reimbursement is money paid out but not remuneration — it belongs
    // in no gross/tax base. (Out of scope for this bench: adding it back to the
    // cheque total. It simply doesn't affect any statutory calculation.)
    if (line.type === "expenseReimbursement") continue;

    bases.total += cents;
    bases.workforceFund += cents;
    if (line.type !== "taxableBenefit") bases.cash += cents; // non-cash isn't paid out
    for (const base of ["federalTax", "quebecTax", "rrq", "ei", "rqap", "fss", "labourStandards"]) {
      if (treatment[base]) bases[base] += cents;
    }
  }

  return { bases, unknownTypes };
}

export function centsToDollars(cents) {
  return toDollars(cents);
}

// ── Pay lines as the employer's stub prints them ─────────────────────────────
// Each transaction line (units × rate) is rounded to the cent BEFORE the lines are added:
//   « Salaire régulier fixe » 38,25 h × 50,79 = 1 942,7175 → 1 942,72
//   « Régulier à taux horaire » 38,25 h × 4,06 = 155,295   →   155,30   (stub S36: sum 2 098,02,
//   not 2 098,01 from one multiplication at 54,85). Overtime rates are printed to the cent too
//   (temps et demi 76,185 → 76,19). Computed in hundredths so half-cents stay exact.
export function printedLineAmount(units, rate) {
  const u = Number(units) || 0;
  const r = Number(rate) || 0;
  const hundredths = Math.round(u * 100);
  if (Math.abs(u * 100 - hundredths) > 1e-6) return Math.round(u * r * 100) / 100; // not a 0,01 h unit: plain rounding
  return Math.round((hundredths * Math.round(r * 100)) / 100) / 100;
}

// `premiumOnOvertime` (per-employee option `team_leader_premium_overtime`): the team-leader
// premium is also paid on overtime hours, majorée like the wage (×1,5 / ×2) — convention ICI
// 22.01 excludes the 22.03 premiums from « majoration avant prime ». Off: the premium is paid on
// regular hours only, as Messier's stubs print it.
// `premium` is the non-CCQ premium (team_leader_premium); `ccqPremium` the CCQ team-leader
// premium (team_leader_premium_ccq), printed on its own lines and returned as `ccqPremiumPay`
// so the CCQ layer can put it in the 13 % and prélèvement bases. `premiumOnOvertime` majore both.
export function printedPayLines({ regularHours = 0, ot150Hours = 0, ot200Hours = 0, returnNbHours = 0, baseOnlyHours = 0, baseRate = 0, premium = 0, ccqPremium = 0, premiumOnOvertime = false, fixedPremium = 0 } = {}) {
  // Majored rate rounded in whole cents, half a cent up, like the CCQ's published « Demi » / « Double » rates
  // (résidentiel apprenti 1 : 23,93 × 1,5 = 35,895 → 35,90 ; in floating point 35,895 rounded to 35,89).
  const r2 = (x) => Math.round(Math.round(x * 1e6) / 1e4) / 100;
  const base = Number(baseRate) || 0;
  const prem = Number(premium) || 0;
  const ccq = Number(ccqPremium) || 0;
  const regularCcqPremium = printedLineAmount(regularHours, ccq);
  const ot150CcqPremium = premiumOnOvertime ? printedLineAmount(ot150Hours, r2(ccq * 1.5)) : 0;
  const ot200CcqPremium = premiumOnOvertime ? printedLineAmount(ot200Hours, r2(ccq * 2)) : 0;
  const regularBase = printedLineAmount(regularHours, base);
  const regularPremium = printedLineAmount(regularHours, prem);
  const ot150 = printedLineAmount(ot150Hours, r2(base * 1.5));
  const ot200 = printedLineAmount(ot200Hours, r2(base * 2));
  const ot150Premium = premiumOnOvertime ? printedLineAmount(ot150Hours, r2(prem * 1.5)) : 0;
  const ot200Premium = premiumOnOvertime ? printedLineAmount(ot200Hours, r2(prem * 2)) : 0;
  const returnNoBenefit = printedLineAmount(returnNbHours, base);
  // Hours paid at the base rate only (no premium, no CCQ benefits, no safety equipment): stub S39 prints a
  // « Régulier à taux horaire » line of 0,25 h × 50,79 = 12,70 next to the usual premium line.
  const baseOnly = printedLineAmount(baseOnlyHours, base);
  // Fixed weekly pay of a team leader (computeFixedPayWeek): the premium is paid on the fixed hours too, on its own
  // « Régulier à taux horaire » line (real stubs of December 2026 and January 2027: 40,00 × 50,79 and 40,00 × 4,06).
  const fixedPremiumLine = printedLineAmount(baseOnlyHours, Number(fixedPremium) || 0);
  return {
    regularBase, regularPremium, ot150, ot200, ot150Premium, ot200Premium, returnNoBenefit, baseOnly, fixedPremiumLine,
    regularCcqPremium, ot150CcqPremium, ot200CcqPremium,
    ccqPremiumPay: r2(regularCcqPremium + ot150CcqPremium + ot200CcqPremium),
    // « Salaire régulier fixe » + « Régulier à taux horaire » + prime CCQ
    regular: r2(regularBase + regularPremium + regularCcqPremium),
    overtime: r2(ot150 + ot200 + ot150Premium + ot200Premium + ot150CcqPremium + ot200CcqPremium),
  };
}

// Premium paid on fixed weekly hours (computeFixedPayWeek sets pay.fixedPremium; Calcul keeps the team leader's
// premium in pay.premium with pay.fixedPay, its regular hours being 0). 0 outside a fixed-pay week.
export function fixedPremiumOf(pay) {
  if (Number(pay?.fixedPremium)) return Number(pay.fixedPremium);
  return pay?.fixedPay ? Number(pay?.premium) || 0 : 0;
}

// The base-rate lines of a week split by sector (pay.sectors, V2.4.421): each sector's hours at its own rate, without
// premium (the team-leader premium lines are printed once, on the week's hours). [] when the week has no split.
export function sectorBaseLines(sectors) {
  if (!Array.isArray(sectors) || !sectors.length) return [];
  return sectors.map((s) => ({
    ...s,
    ...printedPayLines({ regularHours: s.regularHours, ot150Hours: s.ot150Hours, ot200Hours: s.ot200Hours, returnNbHours: s.returnNbHours, baseRate: s.rate }),
  }));
}

export const SECTOR_LINE_LABEL = Object.freeze({ IC: "IC", IND: "industriel", RES: "résidentiel léger", RESL: "résidentiel lourd", GCV: "génie civil" });

// Team-leader premium of the residential hours (convention résidentielle 22.08 1)): 5 % of the trade rate in léger, 7 % in
// lourd, for EVERY hour worked as team leader, never majorée. It replaces the employee's $/h premium (8 % of the IC rate) on
// those hours.
export const RESIDENTIAL_TEAM_LEADER_RATES = Object.freeze({ RES: 0.05, RESL: 0.07 });

// Evening / night premiums of the electrician (jobs.shift, engine 2.14.0), as a share of the trade rate, for every hour worked and
// never majorée. Read on ccq.org on 2026-12-27 (conventions 2025-2029):
//   IC 22.02 2) e) and 22.04 4) e) · IND 22.02 2) e) i. and 22.04 4) e) · RES / RESL 22.03 1) and 22.04 1) · GCV 23.02 and 23.04 2).
// Not coded: the 15 % of a shift in heavy industry in civil engineering (23.02).
const RESIDENTIAL_SHIFT_RATES = Object.freeze({ EQ2: 0.04, EQ3: 0.04, DEPL: 0.04 });
export const SHIFT_PREMIUM_RATES = Object.freeze({
  IC: Object.freeze({ EQ2: 0.12, EQ3: 0.12, DEPL: 0.1 }),
  IND: Object.freeze({ EQ2: 0.15, EQ3: 0.15, DEPL: 0.1 }),
  RES: RESIDENTIAL_SHIFT_RATES,
  RESL: RESIDENTIAL_SHIFT_RATES,
  GCV: Object.freeze({ EQ2: 0.1, EQ3: 0.1, DEPL: 0.1 }),
});
export const SHIFT_LINE_LABEL = Object.freeze({ EQ2: "Prime d'équipe (2e équipe)", EQ3: "Prime d'équipe (3e équipe)", DEPL: "Prime d'horaire déplacé" });

// Hours that earn a shift premium, per sector and shift: [{ sector, shift, hours }] ([] on a week of day schedules).
export function shiftHoursOf(entries) {
  const minutes = new Map();
  for (const e of entries.values()) {
    if (!e.shiftPremiumMinutes) continue;
    const key = `${e.sector}|${e.shift}`;
    minutes.set(key, (minutes.get(key) || 0) + e.shiftPremiumMinutes);
  }
  return [...minutes].map(([key, m]) => { const [sector, shift] = key.split("|"); return { sector, shift, hours: m / 60 }; });
}

// Shift premium of a week. `pay` = { shifts: shiftHoursOf(…), baseRate, sectors }. The rate is the one of the sheet's sector.
// Returns { lines: [{ sector, shift, share, label, hours, rate, amount }], pay }. It is a CCQ premium: always in the 13 % and the
// prélèvement (13 % « du salaire gagné », 19.05 1)).
export function shiftPremium(pay) {
  const lines = [];
  for (const { sector, shift, hours } of Array.isArray(pay?.shifts) ? pay.shifts : []) {
    const share = SHIFT_PREMIUM_RATES[sector]?.[shift];
    const worked = Number(hours) || 0;
    if (!share || worked <= 0) continue;
    const own = (Array.isArray(pay.sectors) ? pay.sectors : []).find((s) => s?.sector === sector);
    // Whole cents, half a cent up, like the majored rates of printedPayLines.
    const rate = Math.round(Math.round((Number(own?.rate ?? pay.baseRate) || 0) * share * 1e6) / 1e4) / 100;
    const tag = sector === "IC" ? "" : ` — ${SECTOR_LINE_LABEL[sector]}`;
    lines.push({ sector, shift, share, label: `${SHIFT_LINE_LABEL[shift]} ${Math.round(share * 100)} %${tag}`, hours: worked, rate, amount: printedLineAmount(worked, rate) });
  }
  return { lines, pay: Math.round(lines.reduce((sum, l) => sum + l.amount, 0) * 100) / 100 };
}

// Premium hours of a week. `pay` = { sectors, premium, ccqPremium, regularHours, ot150Hours, ot200Hours }.
// Returns { hours: the hours the usual $/h premium is paid on, lines: [{ sector, hours, rate, amount, ccq }], pay, ccqPay }.
// `ccq` follows the employee's own premium: in the 13 % and the prélèvement only when theirs is the CCQ one.
// No residential sector or no team leader: the week's hours, unchanged, and no line.
export function residentialPremium(pay) {
  const n = (v) => Number(v) || 0;
  const hours = { regularHours: n(pay?.regularHours), ot150Hours: n(pay?.ot150Hours), ot200Hours: n(pay?.ot200Hours) };
  const ccq = n(pay?.ccqPremium) > 0;
  if (!ccq && !(n(pay?.premium) > 0)) return { hours, lines: [], pay: 0, ccqPay: 0 };
  const lines = [];
  for (const s of Array.isArray(pay?.sectors) ? pay.sectors : []) {
    const share = RESIDENTIAL_TEAM_LEADER_RATES[s?.sector];
    if (!share) continue;
    // Whole cents, half a cent up, like the majored rates of printedPayLines.
    const rate = Math.round(Math.round(n(s.rate) * share * 1e6) / 1e4) / 100;
    const worked = n(s.regularHours) + n(s.ot150Hours) + n(s.ot200Hours);
    for (const key of Object.keys(hours)) hours[key] = Math.max(0, hours[key] - n(s[key]));
    if (worked) lines.push({ sector: s.sector, hours: worked, rate, amount: printedLineAmount(worked, rate), ccq });
  }
  const total = Math.round(lines.reduce((sum, l) => sum + l.amount, 0) * 100) / 100;
  return { hours, lines, pay: total, ccqPay: ccq ? total : 0 };
}
