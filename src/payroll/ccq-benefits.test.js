import { describe, it, expect } from "vitest";
import { computeCcqBenefits, computeUnionDuesAsPrinted, computeUnionDues, unionDuesRuleFor, computeCcqLevies, employerSocialBenefitRateFor, CCQ_ELECTRICIAN_IC_C3, medicRatesOn, medicTaxRateOn, MEDIC_TAX_RATES } from "./ccq-benefits.js";
import { calculatePayroll } from "./engine/calculatePayroll.js";

const c = (d) => Math.round(d * 100);

describe("computeCcqBenefits", () => {
  it("computes the 13% indemnity on the base wage, excluding the premium", () => {
    // 40h at a $50.79 base rate (a $4.06 premium is NOT part of the indemnity base).
    const b = computeCcqBenefits({ hours: 40, hourlyWage: 50.79, employeePensionRate: 0.09 });
    // Rounded to the cent, as the employer prints each line: 40 × 50,79 × 13 % = 264,11.
    expect(b.vacation).toBe(264.11);
    expect(b.taxableBenefit).toBe(135.08); // 40 × 3,377
  });

  it("computes the pension deduction from the wage (never a hardcoded per-hour amount)", () => {
    // Compagnon C3 2026: pensionable hourly base 50,79 × 1,13 = 57,3927 → rounded 57,39,
    // then × 9 % × 40 h = 206,60 $ (matches the stub's printed retraite line).
    const j = computeCcqBenefits({ hours: 40, hourlyWage: 50.79, employeePensionRate: 0.09 });
    expect(j.pensionDeduction).toBe(206.6);
    // Apprentices contribute at 4,5% on the same (wage + indemnity) base: 25,40 × 1,13
    // = 28,702 → 28,70, then × 4,5 % × 40 h = 51,66 $.
    const a1 = computeCcqBenefits({ hours: 40, hourlyWage: 25.40, employeePensionRate: 0.045 });
    expect(a1.pensionDeduction).toBe(51.66);
  });

  it("computes MÉDIC + provincial tax as a net withholding, separate from the pension", () => {
    const b = computeCcqBenefits({ hours: 40, hourlyWage: 50.79, employeePensionRate: 0.09, date: "2026-10-11" });
    expect(b.medicWithholding).toBe(29.65); // premium 27,20 + tax 2,45 (2,448 → 2,45), each printed to the cent
    // Take-home withholding = pension + MÉDIC + union dues; none of MÉDIC is a tax deduction.
    expect(b.netWithholdings).toBeCloseTo(b.pensionDeduction + b.medicWithholding + b.unionDues, 6);
  });

  it("pays the safety-equipment allowance on safetyEquipmentHours (return time included)", () => {
    // Base benefit hours 35.18h, plus 2.75h of carved-out return time still gets the
    // équipement de sécurité (indemnity, not a social benefit).
    const withReturn = computeCcqBenefits({ hours: 35.18, hourlyWage: 50.79, employeePensionRate: 0.09, safetyEquipmentHours: 35.18 + 2.75 });
    const baseOnly = computeCcqBenefits({ hours: 35.18, hourlyWage: 50.79, employeePensionRate: 0.09 });
    expect(withReturn.safetyEquipment).toBe(30.34); // (35,18 + 2,75) × 0,80 = 30,344 → 30,34
    // Pension/MÉDIC still key off the base hours only (avantages sociaux excluded on return).
    expect(withReturn.pensionDeduction).toBe(baseOnly.pensionDeduction);
    expect(withReturn.medicWithholding).toBe(baseOnly.medicWithholding);
  });

  it("auto-computes the FTQ-FIPOE union dues (federal U1 deduction) by default", () => {
    // 55 % of one hour's wage per week + 0,05 $/h → 0,55 × 50,79 + 0,05 × 40 = 29,93.
    const b = computeCcqBenefits({ hours: 40, hourlyWage: 50.79, employeePensionRate: 0.09 });
    expect(b.unionDues).toBeCloseTo(29.93, 2);
    expect(b.federalDeduction).toBe(b.unionDues); // U1: federal only, Québec is a credit
  });

  it("assembles the complete stub gross-up and net (REF-A)", () => {
    const hours = 40, base = 50.79, prem = 4.06;
    const wages = hours * (base + prem); // 2194.00 cash earnings (salaire + prime)
    const b = computeCcqBenefits({ hours, hourlyWage: base, employeePensionRate: 0.09, union: "ftq_fipoe", level: "journeyman", prelevementCcq: 17.22, caisseEducationSyndicale: 0.80, date: "2026-10-11" });
    // Gross-up = cash + vacation + MÉDIC benefit + employer social benefit + safety equip.
    const grossUp = wages + b.vacation + b.taxableBenefit + b.employerSocialBenefit + b.safetyEquipment;
    expect(grossUp).toBeCloseTo(2980.19, 1); // matches the stub's printed "Gains"
    expect(b.safetyEquipment).toBeCloseTo(32.00, 2); // 0,80 $/h × 40
    expect(b.employerSocialBenefit).toBeCloseTo(355.00, 2); // 8,875 $/h × 40
    // Net = cash + safety allowance − statutory − CCQ withholdings. Uses the stub's
    // table-rounded federal (259,95, option B) for the statutory total.
    const statutory = 259.95 + 352.25 + 159.13 + 31.96 + 10.57;
    const net = wages + b.safetyEquipment - statutory - b.netWithholdings;
    expect(net).toBeCloseTo(1127.94, 1); // matches the stub's printed "Paie nette"
  });

  it("uses the employer avantages-sociaux rate of the level (ACQ grid, 26 avril 2026)", () => {
    // Électricien, colonne (8) : compagnon 8,875 $/h, apprentis (périodes 1 à 4) 7,955 $/h.
    expect(employerSocialBenefitRateFor("journeyman")).toBe(8.875);
    for (const level of ["apprentice1", "apprentice2", "apprentice3", "apprentice4"]) {
      expect(employerSocialBenefitRateFor(level)).toBe(7.955);
    }
    expect(employerSocialBenefitRateFor("unknown")).toBe(8.875); // repli : compagnon
    const apprentice = computeCcqBenefits({ hours: 40, hourlyWage: 25.40, employeePensionRate: 0.045, level: "apprentice1" });
    expect(apprentice.employerSocialBenefit).toBe(318.2); // 7,955 × 40
    // An explicit rate (bench test rates) still wins over the level's rate.
    const forced = computeCcqBenefits({ hours: 40, hourlyWage: 25.40, level: "apprentice1", employerSocialBenefitPerHour: 8.32 });
    expect(forced.employerSocialBenefit).toBe(332.8);
  });

  it("maps benefits onto the right statutory bases (MÉDIC is not a tax deduction)", () => {
    const { vacation, taxableBenefit, pensionDeduction, baseAdjustments } = computeCcqBenefits({ hours: 40, hourlyWage: 50.79, employeePensionRate: 0.09 });
    expect(baseAdjustments.insurableEI).toBeCloseTo(vacation, 6);
    expect(baseAdjustments.insurableRQAP).toBeCloseTo(vacation, 6);
    expect(baseAdjustments.pensionable).toBeCloseTo(vacation + taxableBenefit, 6);
    // Only the pension (not MÉDIC) lowers Québec taxable income.
    expect(baseAdjustments.taxableQuebec).toBeCloseTo(vacation + taxableBenefit - pensionDeduction, 6);
    // Federal source base EXCLUDES the MÉDIC taxable benefit (Québec taxes it; the CRA
    // does not withhold on it at source → T4A) = Québec base − avantage imposable.
    expect(baseAdjustments.taxableFederal).toBeCloseTo(baseAdjustments.taxableQuebec - taxableBenefit, 6);
    expect(baseAdjustments.taxableFederal).toBeCloseTo(vacation - pensionDeduction, 6);
  });
});

describe("engine baseAdjustments", () => {
  it("adds each adjustment to its base only, without changing cash paid", () => {
    const base = { taxYear: 2026, provinceOfEmployment: "QC", payPeriod: { frequency: "weekly" }, employee: {}, employer: { annualPayrollEstimate: 750000, fssCategory: "general", cnesstRate: 0.02 }, earnings: [{ type: "regular", amount: 1000 }] };
    const plain = calculatePayroll(base);
    const adjusted = calculatePayroll({ ...base, baseAdjustments: { pensionable: 100, insurableEI: 50, insurableRQAP: 50, taxableQuebec: 80, taxableFederal: 0 } });
    expect(adjusted.gross.total).toBe(plain.gross.total);
    expect(adjusted.employee.rrq.total).toBeGreaterThan(plain.employee.rrq.total);
    expect(adjusted.employee.ei).toBeGreaterThan(plain.employee.ei);
    expect(adjusted.employee.rqap).toBeGreaterThan(plain.employee.rqap);
  });

  it("reproduces the REF-A stub with sourced CCQ rates", () => {
    // 40h, compagnon C3 base 50,79 $ + prime chef d'équipe 4,06 $, YTD au 2026-08-29.
    const hours = 40, baseRate = 50.79, premium = 4.06;
    const wages = hours * (baseRate + premium);
    // The federal U1 deduction is the full set of union/professional withholdings the
    // employer treats as source-deductible: cotisation syndicale (FTQ-FIPOE, auto-
    // computed 55 % × wage + 0,05 $/h = 29,93 $) + prélèvement CCQ (17,22 $) + caisse
    // d'éducation syndicale (0,80 $) = 47,95 $/semaine (stub REF-A retenues).
    const ccq = computeCcqBenefits({
      hours, hourlyWage: baseRate, employeePensionRate: 0.09,
      union: "ftq_fipoe", level: "journeyman", prelevementCcq: 17.22, caisseEducationSyndicale: 0.80,
    });
    expect(ccq.federalDeduction).toBeCloseTo(47.95, 2);
    const r = calculatePayroll({
      taxYear: 2026, provinceOfEmployment: "QC", payPeriod: { frequency: "weekly" },
      employee: { federalTaxProfile: { annualDeductions: ccq.federalDeduction * 52 }, quebecTaxProfile: {} },
      employer: { annualPayrollEstimate: 750000, fssCategory: "general", cnesstRate: 0.02 },
      earnings: [{ type: "regular", amount: wages }],
      baseAdjustments: ccq.baseAdjustments,
      ytd: {
        grossIncome: c(42210.99), rrqEmployee: c(2574.49), rrqEmployer: c(2574.49),
        eiEmployee: c(518.60), eiEmployer: c(518.60), rqapEmployee: c(171.52), rqapEmployer: c(171.52),
        federalTax: c(3743.97), quebecTax: c(5120.30),
        pensionableIncomeRRQ: c(42210.99), insurableIncomeEI: c(39891.29), insurableIncomeRQAP: c(39891.29),
      },
    });
    // RRQ / EI / RQAP reproduce to the cent with the sourced indemnity + benefit.
    expect(r.employee.rrq.total).toBeCloseTo(159.13, 2);
    expect(r.employee.ei).toBeCloseTo(31.96, 2);
    expect(r.employee.rqap).toBeCloseTo(10.57, 2);
    // Québec tax reproduces the stub to the cent once the RRQ enhancement ("première
    // cotisation supplémentaire", 1,0 %) is deducted from taxable income alongside
    // the CCQ pension contribution.
    expect(r.employee.quebecTax).toBeCloseTo(352.25, 2);
    // The Québec period taxable BASE composes to the stub's printed "gains imposables
    // provinciaux" (2 386,59 $) within rounding: salaire + vacances + avantage
    // imposable − retraite. This confirms the CCQ composition against primary data.
    const qcBase = wages + ccq.baseAdjustments.taxableQuebec;
    expect(qcBase).toBeCloseTo(2386.59, 1);

    // The federal source base EXCLUDES the MÉDIC taxable benefit (3,377 $/h, CCQ
    // Avantages imposables table) — a Québec-only taxable benefit not withheld
    // federally at source (T4A) — so the pre-deduction base = salaire + indemnité −
    // retraite = 2 251,49 $; then the U1 deductions (union 29,93 + prélèvement 17,22 +
    // caisse 0,80 = 47,95 $) and the RRQ 1re cotisation supplémentaire (25,26 $) are
    // deducted, giving the period taxable 2 178,30 $ — the value PDOC (CRA) reports.
    const fedBase = wages + ccq.baseAdjustments.taxableFederal;
    expect(fedBase).toBeCloseTo(2251.49, 1);
    // Federal tax now reproduces the stub AND PDOC to the cent (259,95 $). Two sourced
    // corrections land it exactly, with NO net-delta fudge:
    //   1. the K2 QPP credit is capped at the base-plan maximum (5,30 % × 71 100 =
    //      3 768,30 $), not the base+enhancement maximum — CRA T4127 factor K2; and
    //   2. the full CCQ U1 deduction set (union + prélèvement + caisse) is deducted
    //      federally, matching the taxable base PDOC computes (2 178,30 $).
    expect(r.employee.federalTax).toBeCloseTo(259.95, 2);
  });

  // A second, structural scenario (an apprentice at different hours) guards the base
  // COMPOSITION formulas so the model can't be silently overfit to one stub.
  it("composes the CCQ bases consistently for an apprentice (no stub-specific numbers)", () => {
    const hours = 32, wage = 30.47; // apprenti 2 C3
    const b = computeCcqBenefits({ hours, hourlyWage: wage, employeePensionRate: 0.045 });
    const round2 = (x) => Math.round(x * 100) / 100; // components are rounded to the cent
    const vac = round2(hours * wage * 0.13);
    const imp = round2(hours * 3.377);
    const pension = round2(round2(wage * 1.13) * 0.045 * hours);
    expect(b.baseAdjustments.insurableEI).toBeCloseTo(vac, 6);
    expect(b.baseAdjustments.pensionable).toBeCloseTo(vac + imp, 6);
    expect(b.baseAdjustments.taxableQuebec).toBeCloseTo(vac + imp - pension, 6);
    // Federal base = Québec base − MÉDIC taxable benefit (structural, same shape).
    expect(b.baseAdjustments.taxableFederal).toBeCloseTo(b.baseAdjustments.taxableQuebec - imp, 6);
  });

  // Rounding policy: the CCQ layer rounds each component to the cent, and rounds the
  // pensionable hourly base to the cent BEFORE applying the pension rate, matching how
  // the employer's payroll prints each line. This reproduces the stub's printed base
  // exactly (2 386,59 $) rather than landing 1¢ low from full-precision arithmetic.
  it("rounds each CCQ component to the cent, reproducing the printed provincial base", () => {
    const round2 = (x) => Math.round(x * 100) / 100;
    const hours = 40, base = 50.79;
    const wages = 2194.0;
    const b = computeCcqBenefits({ hours, hourlyWage: base, employeePensionRate: 0.09 });

    expect(b.vacation).toBe(264.11);       // 40 × 50,79 × 13 %
    expect(b.taxableBenefit).toBe(135.08); // 40 × 3,377
    // Pensionable hourly base 50,79 × 1,13 = 57,3927 → 57,39, then × 9 % × 40 h = 206,60
    // (NOT the full-precision 206,61 that would shift the printed base 1¢).
    expect(b.pensionDeduction).toBe(206.6);

    // The per-component-rounded base reproduces the printed provincial base 2 386,59 $.
    const qcBase = wages + b.baseAdjustments.taxableQuebec;
    expect(round2(qcBase)).toBe(2386.59);
  });
});

describe("computeUnionDues (per union)", () => {
  const wage = 50.79, hours = 40;
  it("FTQ-FIPOE: 55 % + 0,05 $/h", () => {
    expect(computeUnionDues({ union: "ftq_fipoe", level: "journeyman", hourlyWage: wage, hours })).toBeCloseTo(0.55 * wage + 0.05 * hours, 2);
  });
  it("International (FIPOE 568): 65 % compagnon, 50 % apprenti, + 0,05 $/h", () => {
    expect(computeUnionDues({ union: "international_568", level: "journeyman", hourlyWage: wage, hours })).toBeCloseTo(33.01 + 0.05 * hours, 6);
  });
  it("International 568, montants publiés par la CCQ (lus le 2026-12-27) : 25,40 $ par semaine pour les apprentis 1 à 4, jamais 50 % de leur propre taux", () => {
    for (const [level, own] of [["apprentice1", 25.40], ["apprentice2", 30.47], ["apprentice3", 35.55], ["apprentice4", 43.17]]) {
      expect(computeUnionDues({ union: "international_568", level, hourlyWage: own, hours: 0 })).toBe(25.40);
      expect(computeUnionDues({ union: "international_568", level, hourlyWage: own, hours })).toBeCloseTo(27.40, 6);
    }
    // the compagnon's industriel rate of the week wins over the member's own rate (annexe C6 : 53,20 $/h, CCQ : 33,01 $)
    expect(computeUnionDues({ union: "international_568", level: "journeyman", hourlyWage: 53.20, hours: 0, journeymanHourlyWage: 50.79 })).toBe(33.01);
    expect(computeUnionDues({ union: "international_568", level: "apprentice1", hourlyWage: 26, hours: 0, journeymanHourlyWage: 52 })).toBe(26);
  });
  it("CSD: 50 % + 0,035 $/h", () => {
    expect(computeUnionDues({ union: "csd", level: "journeyman", hourlyWage: wage, hours })).toBeCloseTo(0.50 * wage + 0.035 * hours, 6);
  });
  it("CSN: 50 % compagnon; flat weekly apprentices", () => {
    expect(computeUnionDues({ union: "csn", level: "journeyman", hourlyWage: wage, hours })).toBeCloseTo(0.50 * wage, 6);
    expect(computeUnionDues({ union: "csn", level: "apprentice1", hourlyWage: 25.40, hours })).toBe(9.90);
  });
  it("SQC: flat weekly by level (independent of hours/rate)", () => {
    expect(computeUnionDues({ union: "sqc", level: "journeyman", hourlyWage: wage, hours })).toBe(15.60);
    expect(computeUnionDues({ union: "sqc", level: "apprentice2", hourlyWage: 30.47, hours: 12 })).toBe(11.10);
  });
  it("unknown union → 0 (no dues assumed)", () => {
    expect(computeUnionDues({ union: "nope", hourlyWage: wage, hours })).toBe(0);
  });
});

describe("computeUnionDues — dated rule selection (28 June 2026 change)", () => {
  const wage = 50.79, hours = 40;
  it("no date → the CURRENT rule (post-28-June for CSN/SQC)", () => {
    expect(computeUnionDues({ union: "csn", level: "journeyman", hourlyWage: wage, hours })).toBeCloseTo(0.50 * wage, 6);
    expect(computeUnionDues({ union: "sqc", level: "journeyman", hourlyWage: wage, hours })).toBe(15.60);
    expect(computeUnionDues({ union: "sqc", level: "apprentice2", hourlyWage: 30.47, hours })).toBe(11.10);
  });
  it("SQC 27 déc. 2026 : 26 déc. = ancien montant, 27 déc. = nouveau (15,60 / 9,95 / 11,10 / 12,30)", () => {
    const at = (level, date) => computeUnionDues({ union: "sqc", level, hourlyWage: wage, hours, date });
    expect(at("journeyman", "2026-12-26")).toBe(15.25);
    expect(at("apprentice2", "2026-12-26")).toBe(10.75);
    expect(at("journeyman", "2026-12-27")).toBe(15.60);
    expect(at("apprentice1", "2026-12-27")).toBe(9.95);
    expect(at("apprentice2", "2026-12-27")).toBe(11.10);
    expect(at("apprentice3", "2026-12-27")).toBe(12.30);
    expect(at("apprentice4", "2027-01-03")).toBe(12.30);
  });
  it("CSN before 28 June 2026 → prior flat rule (journeyman 19,95 $; apprentices 9,90 $)", () => {
    expect(computeUnionDues({ union: "csn", level: "journeyman", hourlyWage: wage, hours, date: "2026-06-27" })).toBe(19.95);
    expect(computeUnionDues({ union: "csn", level: "apprentice2", hourlyWage: wage, hours, date: "2026-05-01" })).toBe(9.90);
  });
  it("CSN on/after 28 June 2026 → new rule (50 % compagnon; apprentice2 10,45 $)", () => {
    expect(computeUnionDues({ union: "csn", level: "journeyman", hourlyWage: wage, hours, date: "2026-06-28" })).toBeCloseTo(0.50 * wage, 6);
    expect(computeUnionDues({ union: "csn", level: "apprentice2", hourlyWage: wage, hours, date: "2026-07-04" })).toBe(10.45);
  });
  it("SQC before/after 28 June 2026 → prior vs new flat amounts", () => {
    expect(computeUnionDues({ union: "sqc", level: "journeyman", hourlyWage: wage, hours, date: "2026-06-27" })).toBe(14.90);
    expect(computeUnionDues({ union: "sqc", level: "apprentice2", hourlyWage: wage, hours, date: "2026-06-27" })).toBe(10.50);
    expect(computeUnionDues({ union: "sqc", level: "journeyman", hourlyWage: wage, hours, date: "2026-06-28" })).toBe(15.25);
  });
  it("date-agnostic unions (CSD/FTQ) are unaffected by the 28 June boundary", () => {
    expect(computeUnionDues({ union: "csd", level: "journeyman", hourlyWage: wage, hours, date: "2026-06-27" })).toBeCloseTo(0.50 * wage + 0.035 * hours, 6);
    expect(computeUnionDues({ union: "csd", level: "journeyman", hourlyWage: wage, hours, date: "2026-07-01" })).toBeCloseTo(0.50 * wage + 0.035 * hours, 6);
    expect(computeUnionDues({ union: "ftq_fipoe", level: "journeyman", hourlyWage: wage, hours, date: "2026-06-27" })).toBeCloseTo(0.55 * wage + 0.05 * hours, 2);
  });
  it("unionDuesRuleFor selects the window; unknown union → null", () => {
    expect(unionDuesRuleFor("csn", "2026-06-27").effectiveFrom).toBe("2025-12-28");
    expect(unionDuesRuleFor("csn", "2026-06-28").effectiveFrom).toBe("2026-06-28");
    expect(unionDuesRuleFor("csn").effectiveFrom).toBe("2026-06-28"); // no date → current
    expect(unionDuesRuleFor("nope", "2026-06-28")).toBe(null);
  });
});

describe("computeCcqLevies (prélèvement + caisse d'éducation)", () => {
  it("reproduces the REF-A levies: prélèvement 17,22 $ + caisse 0,80 $", () => {
    const l = computeCcqLevies({ hours: 40, hourlyWage: 50.79, vacationHolidaySickRate: 0.13, union: "ftq_fipoe" });
    // 0,75 % × (40 × 50,79 + 264,11 vacances) = 0,0075 × 2 295,71 = 17,22
    expect(l.prelevementCcq).toBe(17.22);
    // Caisse d'éducation 0,02 $/h × 40 = 0,80
    expect(l.caisseEducationSyndicale).toBe(0.80);
  });
  it("caisse d'éducation is SECTORAL (0,02 $/h), the same for every union", () => {
    const ftq = computeCcqLevies({ hours: 40, hourlyWage: 50.79, union: "ftq_fipoe" });
    const csd = computeCcqLevies({ hours: 40, hourlyWage: 50.79, union: "csd" });
    expect(csd.caisseEducationSyndicale).toBe(0.80);       // not per-union: 0,02 × 40
    expect(csd.caisseEducationSyndicale).toBe(ftq.caisseEducationSyndicale);
    expect(csd.prelevementCcq).toBeGreaterThan(0);         // prélèvement applies to all
  });
});

describe("13% indemnity base includes overtime at its multiplier (talon method)", () => {
  // D0034-0008 (week 38): 31 h régulier + 2 h temps double, base 50,79.
  // Vacationable wage = (31 + 2×2) × 50,79 = 35 × 50,79 = 1 777,65 → 13 % = 231,09.
  it("vacation on 31h + 2h double = 231,09 (not the straight 33h × base)", () => {
    const b = computeCcqBenefits({ hours: 33, hourlyWage: 50.79, employeePensionRate: 0.09, overtime200Hours: 2 });
    expect(b.vacation).toBe(231.09);
    // Pension stays on total worked hours at the base rate (OT at straight): 57,39 × 9 % × 33.
    expect(b.pensionDeduction).toBe(170.45);
  });
  it("prélèvement follows the same OT-weighted base: 15,07", () => {
    const l = computeCcqLevies({ hours: 33, hourlyWage: 50.79, overtime200Hours: 2, union: "ftq_fipoe" });
    // 0,75 % × (1 777,65 + 231,09) = 0,0075 × 2 008,74 = 15,07
    expect(l.prelevementCcq).toBe(15.07);
  });
  it("temps et demi (1,5×) is weighted too", () => {
    // 30 h régulier + 2 h temps et demi = (30 + 2×1,5) × 50,79 = 33 × 50,79 = 1 676,07 → 217,89.
    const b = computeCcqBenefits({ hours: 32, hourlyWage: 50.79, employeePensionRate: 0.09, overtime150Hours: 2 });
    expect(b.vacation).toBe(217.89);
  });
  it("no overtime → unchanged (33 h × base × 13 %)", () => {
    const b = computeCcqBenefits({ hours: 33, hourlyWage: 50.79, employeePensionRate: 0.09 });
    expect(b.vacation).toBe(217.89);
  });
});

describe("test-only stub overrides (talon D0009-0009, week of 2026-04-05, 29 h)", () => {
  // Rates of the previous agreement, read off the real stub: the sourced lines still reproduce it.
  const stubWeek = {
    hours: 29, hourlyWage: 45.36, date: "2026-04-05", union: "ftq_fipoe", level: "journeyman",
    taxableBenefitPerHour: 3.111, medicEmployeePerHour: 0.68, medicProvincialTaxRate: 0.09,
    safetyEquipmentPerHour: 0.65, employerSocialBenefitPerHour: 8.32, vacationHolidaySickRate: 0.13,
  };

  it("matches the stub's vacation, taxable benefit, safety, social benefit and MÉDIC lines", () => {
    const b = computeCcqBenefits(stubWeek);
    expect(b.vacation).toBe(171.01);
    expect(b.taxableBenefit).toBe(90.22);
    expect(b.safetyEquipment).toBeCloseTo(18.85, 2);
    expect(b.employerSocialBenefit).toBeCloseTo(241.28, 2);
    expect(b.medicWithholding).toBeCloseTo(21.49, 2);
  });

  it("applies a stated pension deduction per hour and union dues, otherwise keeps the formula", () => {
    const sourced = computeCcqBenefits(stubWeek);
    const stated = computeCcqBenefits({ ...stubWeek, pensionDeductionPerHour: 4.338, unionDuesOverride: 28.05 });
    expect(stated.pensionDeduction).toBe(125.8);
    expect(stated.unionDues).toBe(28.05);
    expect(stated.federalDeduction).toBeCloseTo(28.05, 2);
    expect(sourced.pensionDeduction).not.toBe(125.8);
  });
});

describe("computeUnionDuesAsPrinted (previous-agreement stubs)", () => {
  const stub = { union: "ftq_fipoe", level: "journeyman", declaredHourlyWage: 45.36 + 3, date: "2026-04-05" };
  it("reproduces both real stubs to the cent (rate part rounded first)", () => {
    expect(computeUnionDuesAsPrinted({ ...stub, hours: 29 })).toBe(28.05); // D0009-0009
    expect(computeUnionDuesAsPrinted({ ...stub, hours: 31.5 })).toBe(28.18); // D0008-0009
  });
});

describe("FTQ-FIPOE union dues vs 23 real stubs (S3–S25 2026)", () => {
  // [hours, scale rate, printed dues]; S3–S14 TMC 48,37; S15–S18 Messier 48,36; S19–S25 50,79.
  const stubs = [
    [37.75, 48.37, 28.49], [38.5, 48.37, 28.53], [39.5, 48.37, 28.58], [42.5, 48.37, 28.73], [38.75, 48.37, 28.54],
    [39, 48.37, 28.55], [41, 48.37, 28.65], [37.5, 48.37, 28.48], [37.25, 48.37, 28.46], [39.25, 48.37, 28.56],
    [38.75, 48.37, 28.54], [36.5, 48.37, 28.43], [31.5, 48.36, 28.18], [29, 48.36, 28.05], [37.5, 48.36, 28.48],
    [36, 48.36, 28.4], [38, 50.79, 29.83], [34.25, 50.79, 29.64], [38.25, 50.79, 29.84], [31, 50.79, 29.48],
    [36, 50.79, 29.73], [29.5, 50.79, 29.41], [35.75, 50.79, 29.72],
  ];
  it.each(stubs)("%s h at %s $/h → %s $", (hours, rate, printed) => {
    expect(computeUnionDues({ union: "ftq_fipoe", level: "journeyman", hourlyWage: rate, hours })).toBe(printed);
  });
});

describe("per-line cent rounding (stub D0010-0006, 37,5 h, week of 2026-04-12)", () => {
  const b = computeCcqBenefits({
    hours: 37.5, hourlyWage: 45.36, date: "2026-04-12", union: "ftq_fipoe", level: "journeyman",
    taxableBenefitPerHour: 3.111, medicEmployeePerHour: 0.68, medicProvincialTaxRate: 0.09,
    safetyEquipmentPerHour: 0.65, employerSocialBenefitPerHour: 8.32, vacationHolidaySickRate: 0.13,
    pensionDeductionPerHour: 4.338,
  });
  it("prints MÉDIC 25,50 + taxe 2,30 = 27,80 and safety 24,38", () => {
    expect(b.medicWithholding).toBe(27.8);
    expect(b.safetyEquipment).toBe(24.38);
    expect(b.employerSocialBenefit).toBe(312);
    expect(b.vacation).toBe(221.13);
    expect(b.taxableBenefit).toBe(116.66);
  });
  it("keeps the earlier stubs unchanged (S16 29 h: 19,72 + 1,77; S15 31,5 h: 21,42 + 1,93)", () => {
    const med = (hours) => computeCcqBenefits({ hours, hourlyWage: 45.36, medicEmployeePerHour: 0.68, medicProvincialTaxRate: 0.09 }).medicWithholding;
    expect(med(29)).toBe(21.49);
    expect(med(31.5)).toBe(23.35);
  });
});

describe("pension printed per hour to the mill (stubs S19–S25 + REF-A)", () => {
  // scale 50,79 $/h: 57,39 × 9 % = 5,1651 → 5,165 $/h, times the hours, to the cent.
  const stubs = [[38, 196.27], [34.25, 176.9], [38.25, 197.56], [31, 160.12], [36, 185.94], [29.5, 152.37], [35.75, 184.65], [40, 206.6]];
  it.each(stubs)("%s h → %s $", (hours, printed) => {
    expect(computeCcqBenefits({ hours, hourlyWage: 50.79, employeePensionRate: 0.09 }).pensionDeduction).toBe(printed);
  });
  it("a stated per-hour pension is rounded to the mill too (4,338 × 31,5 h = 136,65)", () => {
    expect(computeCcqBenefits({ hours: 31.5, hourlyWage: 45.36, pensionDeductionPerHour: 4.338 }).pensionDeduction).toBe(136.65);
  });
});

describe("MÉDIC rate by pay week (CASIC freeze, then the agreement on 2027-04-25)", () => {
  it("is 0,68 $ salarié / 2,93 $ patronal until 2027-04-24", () => {
    expect(medicRatesOn("2026-10-11")).toMatchObject({ employeePerHour: 0.68, employerPerHour: 2.93 });
    expect(medicRatesOn("2027-04-24")).toMatchObject({ employeePerHour: 0.68, employerPerHour: 2.93 });
  });
  it("becomes 1,06 $ / 3,31 $ from the week of 2027-04-25", () => {
    expect(medicRatesOn("2027-04-25")).toMatchObject({ employeePerHour: 1.06, employerPerHour: 3.31 });
    expect(medicRatesOn("2028-01-02").employeePerHour).toBe(1.06);
  });
  it("the withholding follows the pay week unless a rate is given", () => {
    const med = (date, extra = {}) => computeCcqBenefits({ hours: 40, hourlyWage: 50.79, date, ...extra }).medicWithholding;
    // From 2026-12-27 the insurance tax is 9,975 % (it was 9 %).
    expect(med("2027-04-18")).toBe(29.91); // 40 × 0,68 = 27,20 + 9,975 % 2,71
    expect(med("2027-04-25")).toBe(46.63); // 40 × 1,06 = 42,40 + 9,975 % 4,23
    expect(med("2027-04-25", { medicEmployeePerHour: 0.68 })).toBe(29.91);
    expect(med("2026-12-26")).toBe(29.65); // 40 × 0,68 = 27,20 + 9 % 2,45 (last week at 9 %)
  });
});

describe("MÉDIC insurance tax (9 % → 9,975 % on 2026-12-27, CCQ rate service)", () => {
  it("is dated by pay week", () => {
    expect(medicTaxRateOn("2026-10-11")).toBe(0.09);
    expect(medicTaxRateOn("2026-12-26")).toBe(0.09);
    expect(medicTaxRateOn("2026-12-27")).toBe(0.09975);
    expect(medicTaxRateOn("2027-04-25")).toBe(0.09975);
    expect(MEDIC_TAX_RATES.at(-1).effectiveTo).toBeNull();
  });

  it("keeps the printed amounts before 2026-12-27 and applies 9,975 % from the first pay week of 2027", () => {
    // 37,5 h × 0,68 = 25,50 ; tax 9 % = 2,295 → 2,30 (the printed rounding) ; 9,975 % = 2,5436 → 2,54.
    const before = computeCcqBenefits({ hours: 37.5, hourlyWage: 45.36, date: "2026-10-11" });
    const after = computeCcqBenefits({ hours: 37.5, hourlyWage: 45.36, date: "2026-12-27" });
    expect(before.medicWithholding).toBeCloseTo(27.8, 2);
    expect(after.medicWithholding).toBeCloseTo(28.04, 2);
  });

  it("still honours an explicit rate (bench and old stubs)", () => {
    expect(computeCcqBenefits({ hours: 37.5, hourlyWage: 45.36, medicEmployeePerHour: 0.68, medicProvincialTaxRate: 0.09, date: "2027-02-01" }).medicWithholding).toBeCloseTo(27.8, 2);
  });
});
