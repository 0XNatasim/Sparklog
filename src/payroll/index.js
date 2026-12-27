// Public entry point for the payroll engine. Callers (Testing bench today; real
// pay runs, pay stubs, batch, DAS reports later) import from here only.
export { calculatePayroll } from "./engine/calculatePayroll.js";
export { getRules, QUEBEC_2026 } from "./rules/index.js";
export { RULE_VERSION, PAY_PERIODS_PER_YEAR } from "./rules/2026.js";
export { EARNING_TYPES, EARNING_TREATMENT, printedLineAmount, printedPayLines } from "./earnings.js";
export { computeCcqBenefits, taxableBenefitPerHourOn, medicRatesOn, MEDIC_RATES, medicTaxRateOn, MEDIC_TAX_RATES, computeUnionDues, computeUnionDuesAsPrinted, unionDuesRuleFor, unionDuesWageOf, computeCcqLevies, employerSocialBenefitRateFor, employeePensionRateFor, setPayrollRateOverrides, getPayrollRateOverrides, payrollRateOn, PAYROLL_RATE_KEYS, CCQ_ELECTRICIAN_IC_C3, CCQ_LEVELS, CCQ_UNIONS, CCQ_UNION_KEYS, CCQ_PRELEVEMENT_RATE, CCQ_UNION_DUES_SOURCE } from "./ccq-benefits.js";
export { engineYtdFromOpening } from "./ytd.js";
export { setCcqWageSnapshots, getCcqWageSnapshots, ccqWageOn, ccqBenefitsOn, payrollBaseRate, LEVEL_TO_CCQ_SKILL, PAYROLL_RATE_SECTOR, PAYROLL_DEFAULT_ANNEX } from "./ccq-wages.js";
export { industrialJourneymanRateOn } from "./multi-sector.js";
export { computeEmployeeWeekTalon, openingFromRow, snapshotFromRow, levelToStatus, DEFAULT_EMPLOYER, TALON_REF_PREFIX, TALON_RUN_START, talonRun, formatTalonRef } from "./employee-week.js";

export { RULE_SECTIONS, serializeRules, validateRuleData, bracketConstants, setRuleSetOverrides, availableRuleYears, resolveTaxYear, payYearForWeek } from "./rules/rule-overrides.js";
