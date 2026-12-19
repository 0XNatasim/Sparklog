// Figures published for a tax year, offered by Configuration › Barèmes annuels as « Remplir avec les chiffres
// publiés ». Nothing here is applied by itself: the owner fills the screen, reads the list of changes and saves
// (set_statutory_rate_set, audited). Same serialized shape as serializeRules() (last bracket upTo = null).
//
// 2027 sources:
//   Federal, RRQ, EI, RQAP — ARC T4127 (janvier 2027), sources/t4127-01-27f.pdf : Tableau 8.1 (paliers, K),
//     8.2 (CCE 1 540 $, abattement 16,5 %), MPBF p. 8 (16 879 $), 8.3-8.6 (RRQ : MGA 76 700 $, exemption
//     3 500 $, 6,30 % / base 5,30 %, MSGA 87 400 $, 2e cotisation 4 %), 8.7 (AE Québec), 8.8 (RQAP).
//   Québec tax, FSS, CNT, FDRCMO — Revenu Québec TP-1015.F / TP-1015.G (2027-01), figures relayed by the owner
//     on 2026-12-12: paliers 56 055 / 112 105 / 136 410 $ at 14 / 19 / 24 / 25,75 %, montant personnel de base
//     19 549 $, déduction pour travailleur 1 495 $; FSS, CNT rate and FDRCMO unchanged. CNT ceiling: Loi sur les normes du
//     travail art. 39.0.1 (7°) = maximum annuel assurable of LATMP art. 66, published by the CNESST
//     (« Salaire maximum annuel assurable » : 106 000 $ in 2027, 103 000 $ in 2026, read 2026-12-12).
// Federal K constants are bracketConstants() rounded to the dollar (they match the T4127 table). Québec K constants
// are read in sources/TP-1015.F(2027-01).pdf p. 5 (2 802 / 8 408 / 10 795 $): Revenu Québec drops the cents (2 802,75 → 2 802).
export const PUBLISHED_SCALES = Object.freeze({
  2027: {
    rrq: {
      ympe: 76700, basicExemption: 3500,
      tier1: { employeeRate: 0.063, employerRate: 0.063, baseRate: 0.053, employeeMaximum: 4611.6, employerMaximum: 4611.6, baseMaximum: 3879.6 },
      tier2: { lowerLimit: 76700, upperLimit: 87400, employeeRate: 0.04, employerRate: 0.04, employeeMaximum: 428, employerMaximum: 428 },
    },
    ei: { maxInsurableEarnings: 70800, employeeRate: 0.0129, employerRate: 0.01806, employeeMaximum: 913.32, employerMaximum: 1278.65 },
    rqap: { maxInsurableEarnings: 106000, employeeRate: 0.0043, employerRate: 0.00602, employeeMaximum: 455.8, employerMaximum: 638.12 },
    federalTax: {
      brackets: [
        { upTo: 60044, rate: 0.14, K: 0 },
        { upTo: 120088, rate: 0.205, K: 3903 },
        { upTo: 186157, rate: 0.26, K: 10508 },
        { upTo: 265203, rate: 0.29, K: 16092 },
        { upTo: null, rate: 0.33, K: 26701 },
      ],
      lowestRate: 0.14, basicPersonalAmount: 16879, canadaEmploymentAmount: 1540, quebecAbatement: 0.165,
    },
    quebecTax: {
      brackets: [
        { upTo: 56055, rate: 0.14, K: 0 },
        { upTo: 112105, rate: 0.19, K: 2802 },
        { upTo: 136410, rate: 0.24, K: 8408 },
        { upTo: null, rate: 0.2575, K: 10795 },
      ],
      lowestRate: 0.14, basicPersonalAmount: 19549, workerDeduction: 1495,
    },
    fss: {
      general: { lowPayrollThreshold: 1000000, highPayrollThreshold: 7800000, lowRate: 0.0165, highRate: 0.0426, slideBase: 1.2662, slideFactor: 0.3838 },
      primary_manufacturing: { lowPayrollThreshold: 1000000, highPayrollThreshold: 7800000, lowRate: 0.0125, highRate: 0.0426, slideBase: 0.8074, slideFactor: 0.4426 },
      public: { flatRate: 0.0426 },
    },
    labourStandards: { rate: 0.0006, maxAssessablePerEmployee: 106000 },
    workforceFund: { payrollThreshold: 2000000, rate: 0.01 },
  },
});

export const publishedScale = (year) => PUBLISHED_SCALES[Number(year)] ?? null;
