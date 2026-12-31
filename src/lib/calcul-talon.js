// A week validated through « Comptabiliser » in Calcul, rebuilt in the employer's stub layout
// ({ header, transactions[], sommaire[] }, the same shape as an imported talon) so the Talons tab can
// show exactly what Calcul computed instead of recalculating from the approved jobs. Pure.
import { fixedPremiumOf, printedPayLines, residentialPremium, sectorBaseLines, shiftPremium, SECTOR_LINE_LABEL } from "../payroll/earnings";
import { printedBaseGains } from "../payroll/base-gains";
import { getRules } from "../payroll/rules/index";
import { payYearForWeek, resolveTaxYear } from "../payroll/rules/rule-overrides";
import { buildClosing, payTotals } from "./payroll-closing";
import { EMPLOYER_CCQ_NUMBER, payDateFor } from "./paystub";

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const fmt = (v) => round2(v).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// [ledger key, printed label, isHours]. Same labels as an imported talon's Sommaire.
const SOMMAIRE = [
  ["regularEarnings", "Salaire régulier"],
  ["doubleTime", "Temps double"],
  ["vacationPay", "Vacances"],
  ["unionDues", "Cotisation syndicale"],
  ["ccqLevy", "Prélèvement CCQ"],
  ["vacancesCcq", "Vacances CCQ"],
  ["ccqBenefitsDeduction", "Avantages sociaux CCQ (Déduction)"],
  ["ccqBenefitsAdvantage", "Avantages sociaux CCQ (Avantage)"],
  ["safetyEquipment", "Équipement de sécurité"],
  ["hoursYtd", "Heures"],
  ["quebecTax", "Impôt Québec"],
  ["federalTax", "Impôt Fédéral"],
  ["eiEmployee", "Contr. à AE"],
  ["rrqEmployee", "Contr. au RRQ"],
  ["insurableIncomeEI", "Gains AE"],
  ["pensionableIncomeRRQ", "Gains RRQ"],
  ["hoursAe", "Heures AE"],
  ["otherIncome", "Autre Revenu 1"],
  ["unionEducationFund", "Caisse d'éducation syndicale"],
  ["insurableIncomeRQAP", "Gains RQAP"],
  ["rqapEmployee", "Contr. au RQAP"],
  ["ccqTaxableBenefit", "Avantage imposable additionnel CCQ"],
  ["insuranceSalesTax", "Taxe de vente assurance"],
  ["medicInsurance", "Assurance MÉDIC"],
  ["kmIndemnity", "Indemnité KM (utilisation véhicule personnel)"],
];

// Rule set of the year a pay week starting on `weekStart` (YYYY-MM-DD) is paid in (the scale in force, else the
// latest earlier one — the same choice the pay run makes).
export function rulesForPayWeek(weekStart) {
  const { taxYear } = resolveTaxYear(payYearForWeek(weekStart));
  const found = getRules(taxYear, "QC");
  return found.ok ? found.rules : null;
}

// Version of the printed Sommaire: 2 prints the 2e contribution and the ceilings on the bases (V2.4.365).
export const CALCUL_SOMMAIRE_VERSION = 2;

// The employer's stub prints « Gains AE » / « Gains RRQ » stopped at their ceilings and the part above the
// MGA on « Gains supplémentaires RRQ2 », and the 2e contribution on its own line once it has moved. Returns
// the Sommaire rows with those lines (same row shape as the rest).
function withCeilingLines(sommaire, { opening, closing, rules }) {
  if (!rules) return sommaire;
  const gains = printedBaseGains(opening, closing, rules);
  const rrq2Moved = Math.abs(round2(n2(closing.rrq2Employee) - n2(opening.rrq2Employee))) > 0;
  const out = [];
  for (const row of sommaire) {
    if (row.key === "insurableIncomeEI") out.push({ ...row, ...gains.ei });
    else if (row.key === "pensionableIncomeRRQ") {
      out.push({ ...row, ...gains.rrq });
    } else out.push(row);
    if (row.key === "rrqEmployee" && (rrq2Moved || n2(closing.rrq2Employee) > 0)) {
      out.push({ key: "rrq2Employee", description: "2e Contr. Au RRQ", periode: round2(n2(closing.rrq2Employee) - n2(opening.rrq2Employee)), cumulatif: round2(closing.rrq2Employee) });
    }
    if (row.key === "pensionableIncomeRRQ" && gains.rrq2.cumulatif > 0) {
      out.push({ key: null, description: "Gains supplémentaires RRQ2", periode: gains.rrq2.periode, cumulatif: gains.rrq2.cumulatif });
    }
  }
  return out;
}
const n2 = (v) => Number(v) || 0;

// A Calcul talon kept before V2.4.365 has no 2e-contribution line and prints the raw bases. Rebuild those
// lines from the ledger snapshots (opening = the week before, closing = this week); anything else is returned
// as is. Pure and idempotent.
export function upgradeCalculTalon(talon, { opening, closing, rules }) {
  if (!talon || talon.header?.source !== "calcul" || (talon.header.sommaireVersion || 1) >= CALCUL_SOMMAIRE_VERSION) return talon;
  if (!closing || !rules) return talon;
  return { ...talon, header: { ...talon.header, sommaireVersion: CALCUL_SOMMAIRE_VERSION }, sommaire: withCeilingLines(talon.sommaire || [], { opening: opening || {}, closing, rules }) };
}

export function buildCalculTalon({ opening = {}, closing, result, ccq = null, reimb = {}, pay = {}, employee = {}, week = {}, reference = "", payDate = "" }) {
  const n = (v) => Number(v) || 0;
  const base = n(pay.baseRate);
  // Residential hours of a team leader: 5 % / 7 % of the sector's rate on its own line, not the $/h premium. The base-rate
  // lines of such a week come from sectorBaseLines below, so only the premium lines use these reduced hours.
  const residential = residentialPremium(pay);
  const premiumHours = residential.hours;
  const lines = printedPayLines({
    ...premiumHours,
    returnNbHours: n(pay.returnNbHours), baseOnlyHours: n(pay.baseOnlyHours), baseRate: base, premium: n(pay.premium),
    ccqPremium: n(pay.ccqPremium), premiumOnOvertime: Boolean(pay.premiumOnOvertime), fixedPremium: fixedPremiumOf(pay),
  });
  const phone = n(reimb.phone);
  const phoneUnits = phone > 0 && Math.abs(phone / 7 - Math.round(phone / 7)) < 1e-9 ? Math.round(phone / 7) : 1;
  const tx = (description, unite, taux, montant) => ({ description, unite, taux, montant: round2(montant) });
  // A week split by sector (pay.sectors): the base-rate lines once per sector, at the rate of that sector.
  // Majored rate printed in whole cents, half a cent up (same as printedPayLines).
  const rateCents = (x) => Math.round(Math.round(x * 1e6) / 1e4) / 100;
  const bySector = pay.fixedPay ? [] : sectorBaseLines(pay.sectors);
  const baseLines = bySector.length
    ? bySector.flatMap((l) => {
      const tag = ` — ${SECTOR_LINE_LABEL[l.sector] || l.sector}`;
      return [
        l.regularHours ? tx(`Salaire régulier fixe${tag}`, l.regularHours, l.rate, l.regularBase) : null,
        l.ot150Hours ? tx(`Temps et demi${tag}`, l.ot150Hours, rateCents(l.rate * 1.5), l.ot150) : null,
        l.ot200Hours ? tx(`Temps double${tag}`, l.ot200Hours, rateCents(l.rate * 2), l.ot200) : null,
        l.returnNbHours ? tx(`Temps de retour (sans avantages)${tag}`, l.returnNbHours, l.rate, l.returnNoBenefit) : null,
      ];
    })
    : [
      // Fixed weekly pay prints its hours on a single « Régulier à taux horaire » line (stub REF-B).
      pay.fixedPay ? null : tx("Salaire régulier fixe", n(pay.regularHours), base, lines.regularBase),
      pay.fixedPay ? null : tx("Temps et demi", n(pay.ot150Hours) || null, round2(base * 1.5), lines.ot150),
      pay.fixedPay ? null : tx("Temps double", n(pay.ot200Hours) || null, round2(base * 2), lines.ot200),
      n(pay.returnNbHours) ? tx("Temps de retour (sans avantages)", n(pay.returnNbHours), base, lines.returnNoBenefit) : null,
    ];
  const transactions = [
    ...baseLines,
    n(pay.bonus) ? tx("Boni", 1, n(pay.bonus), pay.bonus) : null,
    ccq && n(ccq.safetyEquipment) ? tx("Équipement de sécurité", null, 0.8, ccq.safetyEquipment) : null,
    n(reimb.km) ? tx("Indemnité utilisation véhicule", n(pay.km), n(pay.kmRate), reimb.km) : null,
    n(reimb.meals) ? tx("Repas (souper)", Number.isInteger(n(reimb.meals) / 30) ? n(reimb.meals) / 30 : 1, Number.isInteger(n(reimb.meals) / 30) ? 30 : n(reimb.meals), reimb.meals) : null,
    n(reimb.other) ? tx("Autre revenu non imposable (à verser)", 1, n(reimb.other), reimb.other) : null,
    n(pay.premium) && (premiumHours.regularHours || !residential.lines.length) ? tx("Régulier à taux horaire", premiumHours.regularHours, n(pay.premium), lines.regularPremium) : null,
    lines.ot150Premium ? tx("Prime négociée à l'embauche — temps et demi", premiumHours.ot150Hours, round2(n(pay.premium) * 1.5), lines.ot150Premium) : null,
    lines.ot200Premium ? tx("Prime négociée à l'embauche — temps double", premiumHours.ot200Hours, round2(n(pay.premium) * 2), lines.ot200Premium) : null,
    lines.regularCcqPremium ? tx("Prime chef d'équipe CCQ", premiumHours.regularHours, n(pay.ccqPremium), lines.regularCcqPremium) : null,
    lines.ot150CcqPremium ? tx("Prime chef d'équipe CCQ — temps et demi", premiumHours.ot150Hours, round2(n(pay.ccqPremium) * 1.5), lines.ot150CcqPremium) : null,
    lines.ot200CcqPremium ? tx("Prime chef d'équipe CCQ — temps double", premiumHours.ot200Hours, round2(n(pay.ccqPremium) * 2), lines.ot200CcqPremium) : null,
    ...residential.lines.map((l) => tx(`Prime chef d'équipe${l.ccq ? " CCQ" : ""} — ${SECTOR_LINE_LABEL[l.sector]}`, l.hours, l.rate, l.amount)),
    ...shiftPremium(pay).lines.map((l) => tx(l.label, l.hours, l.rate, l.amount)),
    phone ? tx("Remboursement données cellulaire", phoneUnits, phoneUnits === 1 ? phone : 7, phone) : null,
    n(reimb.storage) ? tx("Entreposage", 1, n(reimb.storage), reimb.storage) : null,
    n(reimb.expense) ? tx("Remboursement de dépenses", 1, n(reimb.expense), reimb.expense) : null,
    n(pay.baseOnlyHours) ? tx("Régulier à taux horaire", n(pay.baseOnlyHours), base, lines.baseOnly) : null,
    // Fixed weekly pay of a team leader: the premium on the fixed hours (40,00 × 4,06 = 162,40).
    lines.fixedPremiumLine ? tx("Régulier à taux horaire", n(pay.baseOnlyHours), fixedPremiumOf(pay), lines.fixedPremiumLine) : null,
  ].filter(Boolean);

  const delta = (key) => round2(n(closing[key]) - n(opening[key]));
  const sommaire = [];
  for (const [key, description] of SOMMAIRE) {
    const stateKey = key === "hoursAe" ? "hoursYtd" : key;
    const periode = delta(stateKey);
    // The employer prints the optional lines (vacation line, other income, caisse…) only when they move.
    if (!periode && ["vacationPay", "otherIncome", "unionEducationFund", "doubleTime", "kmIndemnity"].includes(key)) continue;
    // Fixed pay (no CCQ layer): only the lines that ever moved, and no « Heures AE » when not insurable.
    if (pay.fixedPay && !periode && !n(closing[stateKey])) continue;
    if (pay.fixedPay && key === "hoursAe" && !n(closing.insurableIncomeEI)) continue;
    sommaire.push({ key: key === "hoursAe" ? null : key, description, periode, cumulatif: round2(closing[stateKey]) });
  }

  const totals = result?.employee ? payTotals(result, ccq, reimb) : null;
  const rules = rulesForPayWeek(week.periodStart || week.periodEnd);
  const printed = rules ? withCeilingLines(sommaire, { opening, closing, rules }) : sommaire;
  const header = {
    source: "calcul",
    sommaireVersion: rules ? CALCUL_SOMMAIRE_VERSION : 1,
    employeeNumber: employee.employee_number || "",
    name: employee.full_name || "",
    ccqNumber: EMPLOYER_CCQ_NUMBER, // the employer's, like Dynacom's stubs
    ref: reference,
    date: payDate,
    periodStart: week.periodStart || "",
    periodEnd: week.periodEnd || "",
    week: week.weekNo ? String(week.weekNo) : "",
    gains: totals ? fmt(totals.gains) : "",
    retenues: totals ? fmt(totals.totalRetenues) : "",
    paieNette: totals ? fmt(totals.netPlusReimb) : "",
    ...printedTaxable(result, ccq),
  };
  return { header, transactions, sommaire: printed };
}

// « Gains imposables - Fédéral / Provincial » of the employer's stub. Read on stub D0046 (a CCQ week): the federal
// figure is the federal tax base less the union dues, CCQ levy and education fund (T4127 U1); the provincial one is
// the Québec tax base (Québec gives a credit for them instead). Empty when the engine gave no bases.
export function printedTaxable(result, ccq) {
  const taxable = result?.taxable;
  if (!taxable) return {};
  return {
    imposableFederal: fmt(n2(taxable.federal) - n2(ccq?.federalDeduction)),
    imposableProvincial: fmt(taxable.quebec),
  };
}

// A talon computed live (aperçu, not comptabilisé yet) in the same employer layout as a kept one. `talon` =
// computeEmployeeWeekTalon's result; `week` = { start, end, weekNo } (dayjs dates).
export function liveCalculTalon({ talon, opening = {}, employee = {}, week = {}, reference = "" }) {
  if (!talon?.result?.employee) return null;
  const { result, ccqAmounts: ccq, reimb, pay } = talon;
  const closing = buildClosing({ opening, result, ccq, reimb, pay });
  const data = buildCalculTalon({
    opening, closing, result, ccq, reimb, pay, employee, reference,
    week: { periodStart: week.start ? week.start.format("YYYY-MM-DD") : "", periodEnd: week.end ? week.end.format("YYYY-MM-DD") : "", weekNo: week.weekNo },
    payDate: payDateFor(week.end),
  });
  return { ...data, header: { ...data.header, preview: true } };
}
