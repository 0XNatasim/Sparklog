import React, { useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import { AlertTriangle, BookOpen, Calculator, ChevronDown, Pencil, Printer, Save, Upload } from "lucide-react";
import { supabase } from "../supabaseClient";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { buildClosing, payTotals } from "@/lib/payroll-closing";
import { BEFORE_PRESET, afterPreset, presetKindForWeekStart } from "@/lib/rate-presets";
import TalonCompare from "@/components/TalonCompare";
import { printedPayLines, unionDuesWageOf, computeUnionDuesAsPrinted, calculatePayroll, RULE_VERSION, computeCcqBenefits, computeCcqLevies, medicRatesOn, medicTaxRateOn, taxableBenefitPerHourOn, industrialJourneymanRateOn, levelToStatus, employerSocialBenefitRateFor, CCQ_ELECTRICIAN_IC_C3, CCQ_LEVELS, CCQ_UNIONS, CCQ_UNION_KEYS, PAY_PERIODS_PER_YEAR, formatTalonRef, talonRun, engineYtdFromOpening, payrollBaseRate } from "@/payroll";
import { calculatePayrollEntriesFor } from "@/lib/payroll-calculations";
import { loadDayRounding, roundingFor } from "@/lib/day-rounding";
import { formatHM } from "@/lib/time";
import { ccqWeekNumber } from "@/lib/ccq-week";
import { withHoursCumulative } from "@/lib/talon-import-core";
import { buildCalculTalon } from "@/lib/calcul-talon";
import { payDateFor } from "@/lib/paystub";
import PayStubPrint from "@/components/PayStubPrint";
import { useT } from "@/lib/use-t";
import { isClosedBeforeSparklog } from "@/lib/payroll-opening";
import { payYearOfWeek, weekEndOf } from "@/lib/payroll-week";
import { payYearForWeek, resolveTaxYear } from "@/payroll/rules/rule-overrides";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { isSubcontractorRole } from "@/lib/roles";
import { weeklyPhoneAmount, weeklyStorageAmount } from "@/lib/weekly-allowances";
import { loadHolidayDates } from "@/lib/company-holidays";
import { usePayrollSettings } from "@/lib/payroll-settings";
import { fixedWeeklyHours, isFixedPayWeek } from "@/lib/fixed-pay";
import { talonSectorSplit } from "@/payroll/multi-sector";
import { withoutR20LabourStandards } from "@/payroll/employer/labour-standards";
import { calculIcPensionPerHour, calculSectorRows, calculWeekEarnings, hasOtherSector } from "@/lib/calcul-sectors";
import { residentialPremium, sectorBaseLines, shiftHoursOf, shiftPremium } from "@/payroll/earnings";
import CalculSectorRows from "@/components/CalculSectorRows";
import CalculShiftFields from "@/components/CalculShiftFields";
import { isNonCcqRole } from "@/lib/roles";

const TAX_YEAR = 2026; // year of the opening seed (payroll_ytd); weeks follow their own pay year

// CCQ week (Sunday → Saturday) keyed by the ending Saturday.
function ccqWeek(dateStr) {
  const d = dayjs(dateStr);
  const end = d.add((6 - d.day() + 7) % 7, "day");
  return { key: end.format("YYYY-MM-DD"), start: end.subtract(6, "day"), end };
}

// CCQ cumulative (Sommaire) figures — record-only opening balances from the stub.
// [stateKey, dbColumn, label]. They do NOT feed the DAS calc; they're stored so the
// app holds a complete YTD picture per employee.
const CCQ_CUMUL = [
  ["vacancesCcq", "vacances_ccq", "Vacances CCQ (13%)"],
  ["regularEarnings", "regular_earnings", "Salaire régulier"],
  ["doubleTime", "double_time", "Temps double"],
  ["vacationPay", "vacation_pay", "Vacances"],
  ["ccqLevy", "ccq_levy", "Prélèvement CCQ"],
  ["ccqBenefitsDeduction", "ccq_benefits_deduction", "Av. sociaux CCQ (déd.)"],
  ["ccqBenefitsAdvantage", "ccq_benefits_advantage", "Av. sociaux CCQ (avantage)"],
  ["ccqTaxableBenefit", "ccq_taxable_benefit", "Avantage imposable add. CCQ"],
  ["medicInsurance", "medic_insurance", "Assurance MÉDIC"],
  ["unionDues", "union_dues", "Cotisation syndicale"],
  ["unionEducationFund", "union_education_fund", "Caisse d'éducation syndicale"],
  ["insuranceSalesTax", "insurance_sales_tax", "Taxe de vente assurance"],
  ["safetyEquipment", "safety_equipment", "Équipement de sécurité"],
  ["kmIndemnity", "km_indemnity", "Indemnité KM"],
  ["otherIncome", "other_income", "Autre revenu"],
  ["hoursYtd", "hours_ytd", "Heures"],
];

// Statutory cumulative fields: [stateKey, dbColumn].
const YTD_STATUTORY = [
  ["grossIncome", "gross_income"], ["rrqEmployee", "rrq_employee"], ["rrq2Employee", "rrq2_employee"],
  ["eiEmployee", "ei_employee"], ["rqapEmployee", "rqap_employee"], ["federalTax", "federal_tax"],
  ["quebecTax", "quebec_tax"], ["pensionableIncomeRRQ", "pensionable_income_rrq"],
  ["insurableIncomeEI", "insurable_income_ei"], ["insurableIncomeRQAP", "insurable_income_rqap"],
  ["labourStandardsIncome", "labour_standards_income"],
];
// Every cumulative field (statutory + CCQ record-only) as [stateKey, dbColumn].
const YTD_ALL = [...YTD_STATUTORY, ...CCQ_CUMUL.map(([k, col]) => [k, col])];

const EMPTY_YTD = {
  grossIncome: 0, rrqEmployee: 0, rrq2Employee: 0, eiEmployee: 0, rqapEmployee: 0, federalTax: 0, quebecTax: 0, pensionableIncomeRRQ: 0, insurableIncomeEI: 0, insurableIncomeRQAP: 0, labourStandardsIncome: 0,
  ...Object.fromEntries(CCQ_CUMUL.map(([k]) => [k, 0])),
};

// Map a ledger DB row → a YTD snapshot object (stateKeys, dollars).
function ledgerRowToSnapshot(row) {
  const snap = { ...EMPTY_YTD };
  for (const [k, col] of YTD_ALL) snap[k] = Number(row[col]) || 0;
  return snap;
}

const money = (n) => (n == null ? "—" : `$${Number(n).toFixed(2)}`);

// Primary sources behind the 2026 rule set + the REF-A reconciliation, shown in
// the "Sources" modal. `draft: true` marks a figure still to confirm.
const SOURCES = [
  {
    group: "Fédéral (ARC)",
    items: [
      { name: "T4127 — Formules pour le calcul des retenues sur la paie (123ᵉ édition, en vigueur le 1ᵉʳ juillet 2026)", note: "Impôt fédéral (Option 1), AE (taux QC), crédit K2, abattement Québec 16,5 %." },
      { name: "PDOC — Calculateur en ligne des retenues sur la paie (ARC)", note: "Validation : impôt fédéral 259,95 $ + AE 31,96 $ (talon REF-A), à la cent." },
    ],
  },
  {
    group: "Québec (Revenu Québec)",
    items: [
      { name: "TP-1015.F — Formules pour le calcul des retenues à la source et des cotisations", note: "Impôt du Québec, déduction pour travailleur, crédits personnels." },
      { name: "WebRAS — Calculateur officiel des retenues à la source", note: "Validation : impôt QC 352,25 $, RRQ 159,13 $, RQAP 10,57 $ (talon REF-A)." },
      { name: "RRQ 2026 (revenuquebec.ca)", note: "MGA 74 600 $, exemption 3 500 $, base 5,30 % + 1ʳᵉ suppl. 1 %, MSGA 85 000 $ (2ᵉ suppl. 4 %)." },
      { name: "RQAP 2026 (revenuquebec.ca)", note: "Max assurable 103 000 $, 0,430 % (employé) / 0,602 % (employeur). Avantage en nature non assujetti." },
    ],
  },
  {
    group: "CCQ — convention & tables",
    items: [
      { name: "Convention collective — secteur institutionnel-commercial, électricien (métier 220), annexe C3, du 2026-04-26 au 2027-04-24", note: "Salaires, indemnité de congés 13 %, cotisation retraite (9 % compagnon / 4,5 % apprenti)." },
      { name: "CCQ — « Avantages sociaux MÉDIC Construction — Avantages imposables »", note: "Avantage imposable 3,377 $/h (C3) ; prime MÉDIC 0,68 $/h × 1,09." },
      { name: "CCQ — « Cotisations redistribuées aux associations syndicales » (ccq.org)", note: "Cotisation syndicale par syndicat (FTQ-FIPOE 55 % + 0,05 $/h, etc.)." },
      { name: "CCQ — prélèvement 0,75 % et caisse d'éducation syndicale par syndicat", note: "Dérivés du talon ; base et taux à confirmer.", draft: true },
    ],
  },
  {
    group: "Terrain & registre",
    items: [
      { name: "Talon de paie réel, semaine 37 (2026-08-30 → 09-05)", note: "Compagnon C3, FTQ-FIPOE, 40 h. Reproduit à la cent des deux côtés." },
      { name: "docs/rules/2026-das-payroll.md (dépôt)", note: "Registre des règles + notes de réconciliation." },
    ],
  },
];

// Employee-profile union_association code → CCQ_UNIONS key (used to auto-select the
// union from the profile, so nothing is picked by hand in the CCQ section).
const UNION_CODE_TO_KEY = {
  FTQ: "ftq_fipoe",
  CPQMCI: "international_568",
  CSD: "csd",
  CSN: "csn",
  SQC: "sqc",
};

// ── Small controlled inputs ──────────────────────────────────────────────────
function Field({ label, value, onChange, type = "number", step = "0.01", suffix, disabled = false }) {
  return (
    <label className="block text-xs">
      <span className="text-muted-foreground">{label}</span>
      <div className="mt-1 flex items-center gap-1">
        <input
          type={type}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full rounded-md border border-input px-2 py-1.5 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${disabled ? "cursor-not-allowed bg-muted/40 text-muted-foreground" : "bg-background"}`}
        />
        {suffix && <span className="text-xs text-muted-foreground">{suffix}</span>}
      </div>
    </label>
  );
}

function Section({ title, children }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{children}</div>
      </CardContent>
    </Card>
  );
}

// A collapsible card section. Collapsed by default (native <details>, no `open`).
function Collapsible({ title, children }) {
  return (
    <Card>
      <CardContent className="p-0">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground select-none [&::-webkit-details-marker]:hidden">
            <span>{title}</span>
            <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <div className="border-t p-4">{children}</div>
        </details>
      </CardContent>
    </Card>
  );
}

// tone: "add" = a gain/addition (green), "ded" = a deduction (red), undefined = neutral.
function Row({ label, value, strong, tone }) {
  const toneClass = tone === "add" ? "text-success" : tone === "ded" ? "text-destructive" : "";
  return (
    <div className={`flex items-baseline justify-between gap-2 ${strong ? "border-t pt-2 font-semibold" : ""}`}>
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span className={`font-mono ${toneClass}`}>{value}</span>
    </div>
  );
}

// The Testing → Payroll bench. It contains NO tax logic — it only gathers input,
// calls calculatePayroll(input), and renders the result (spec steps 21-23 + the
// golden rule). Everything shown is a test-bench estimate, never finalized pay.
export default function PayrollEngineTester({ messier = false }) {
  const t = useT();
  const [confirm, confirmDialog] = useConfirmDialog();
  const [frequency, setFrequency] = useState("weekly");
  const [pay, setPay] = useState({ regularHours: 40, baseRate: 45.36, premium: 0, ccqPremium: 0, ot150Hours: 0, ot200Hours: 0, returnNbHours: 0, baseOnlyHours: 0, km: 0, kmRate: 0, taxableBenefit: 0, phone: 0, storage: 0, otherReimb: 0 });
  // What the talon, the closing and the printout read: a week split by sector carries its rows, the IC row at the typed
  // base rate (calcul-sectors.js); a single-sector week carries none, as before.
  const payOut = { ...pay, sectors: calculSectorRows(pay) };
  const [emp, setEmp] = useState({ td1ClaimAmount: "", personalTaxCredits: "", additionalFederal: 0, additionalQuebec: 0, eiExempt: false, rrqExempt: false });
  const [ytd, setYtd] = useState({ ...EMPTY_YTD }); // ACTIVE opening balance for the selected week
  const [seed, setSeed] = useState({ ...EMPTY_YTD }); // pre-SparkLog opening (payroll_ytd), fallback opening
  const [seedDate, setSeedDate] = useState(""); // as-of date of the seed
  const [seedLocked, setSeedLocked] = useState(false); // opening entered once → read-only afterwards
  const [ledger, setLedger] = useState([]); // per-week closing snapshots: [{ periodEnd, periodStart, snapshot }]
  const [asOfDate, setAsOfDate] = useState("");
  // Employer inputs start from Paramètres › Paie (payroll_employer_settings); still editable here.
  // cnesstRate is in $ per 100 $ (as on the CNESST notice); empty = requires_review.
  const [employer, setEmployer] = useState({ annualPayrollEstimate: 0, fssCategory: "general", cnesstRate: "", workforceSkillsFundApplicable: false });
  const payrollSettings = usePayrollSettings();
  // Filled once the settings arrive (adjusted while rendering, as React recommends for state that
  // follows another value); edits made here afterwards are kept.
  const [employerFrom, setEmployerFrom] = useState(null);
  if (payrollSettings.loaded && employerFrom !== payrollSettings.employer) {
    const e = payrollSettings.employer;
    setEmployerFrom(e);
    setEmployer({
      annualPayrollEstimate: e.annualPayrollEstimate || 0,
      fssCategory: e.fssCategory || "general",
      cnesstRate: e.cnesstRate == null ? "" : Math.round(e.cnesstRate * 100 * 10000) / 10000,
      workforceSkillsFundApplicable: Boolean(e.workforceSkillsFundApplicable),
    });
  }
  const [result, setResult] = useState(null);
  const [reimb, setReimb] = useState({ km: 0, phone: 0, storage: 0, other: 0, total: 0 });
  // CCQ benefit modelling (folded into the DAS bases via baseAdjustments). Rates
  // seed from the sourced électricien-C3 config but stay editable per métier. The
  // pension rate follows the level (compagnon 9 % / apprenti 4,5 %); the deductible
  // pension amount is computed from the wage (never hardcoded).
  const [ccq, setCcq] = useState({
    enabled: true,
    status: "journeyman",
    union: "ftq_fipoe",
    vacationRatePct: CCQ_ELECTRICIAN_IC_C3.vacationHolidaySickRate * 100,
    imposablePerHour: CCQ_ELECTRICIAN_IC_C3.taxableBenefitPerHour,
    medicPerHour: CCQ_ELECTRICIAN_IC_C3.medicEmployeePerHour,
    medicTaxPct: CCQ_ELECTRICIAN_IC_C3.medicProvincialTaxRate * 100,
    prelevementCcq: 0,        // CCQ remittance withholding (federal U1 deduction)
    caisseEducation: 0,       // union education fund (federal U1 deduction)
  });
  // Test mode only (a start week is chosen): hand-typed rates to reproduce a stub issued under
  // another agreement. Blank pension/union = keep the sourced formula.
  const [testRates, setTestRates] = useState({ enabled: false, safety: "", social: "", pensionPerHour: "", unionDues: "" });
  const [presetKind, setPresetKind] = useState(""); // "before" | "after" the 2026-04-26 agreement (test mode)
  const [weekEndOverride, setWeekEndOverride] = useState(""); // test mode: Saturday of the week to calculate when weeks without pay (vacation) are skipped
  // { talon, exact, fileName } from the talon comparison card, for the calculation it compared:
  // a new calculation (calcCtx) drops it.
  const [cmpFor, setCmpFor] = useState({ ctx: undefined, value: null });
  const [keeping, setKeeping] = useState(false);
  const [ccqAmounts, setCcqAmounts] = useState(null);
  const [openExplain, setOpenExplain] = useState(false);
  const [showStub, setShowStub] = useState(false);
  const [advanceOnPrint, setAdvanceOnPrint] = useState(false); // advance cumulatives when printing/saving the stub
  const [sourcesOpen, setSourcesOpen] = useState(false); // "Sources" modal
  const [payEditable, setPayEditable] = useState(false); // unlock the auto-filled Paie fields of a selected week
  // Snapshot captured at "Calculer" time: the YTD baseline + period-ending date the
  // result was computed against, plus whether it has already been posted. Posting
  // reads from this snapshot (never the live YTD) so it is idempotent — comptabiliser
  // the same calculation twice never double-counts.
  const [calcCtx, setCalcCtx] = useState(null);
  const cmp = cmpFor.ctx === calcCtx ? cmpFor.value : null;

  const [employees, setEmployees] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [weekOptions, setWeekOptions] = useState([]); // [{key, label, start, end, weekNo, regularHours, ot150Hours, ot200Hours, km}]
  const [selectedWeek, setSelectedWeek] = useState(""); // "" = manual
  const [startFromEnd, setStartFromEnd] = useState(""); // manual mode: period_end of the ledger week whose closing cumulatives are the opening ("" = initial opening)
  const [saveState, setSaveState] = useState({ status: "idle", message: "" }); // idle|loading|saving|saved|error
  const [seqByEnd, setSeqByEnd] = useState({}); // period_end → talon_seq (from the ledger)
  const [talonRef, setTalonRef] = useState(""); // cumulative talon reference for the selected week
  const [stubParse, setStubParse] = useState({ status: "idle", message: "" }); // last-stub PDF → YTD prefill
  const stubInputRef = useRef(null);

  // Upload an employee's last pay stub (PDF, page 2/2) → extract the "Cumulatif" YTD values
  // client-side (pdf.js text layer) and PRE-FILL the opening-balance fields for review.
  async function handleStubUpload(e) {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file) return;
    setStubParse({ status: "loading", message: "" });
    try {
      // Dynamic import keeps pdf.js out of the initial bundle (loaded only on upload).
      const { parsePayStubPdf } = await import("@/lib/paystub-parse");
      const { ytd: detected, matched, asOf } = await parsePayStubPdf(file);
      if (!matched.length) { setStubParse({ status: "error", message: t("payroll.stub.none") }); return; }
      setYtd((s) => ({ ...s, ...detected }));
      if (asOf) setAsOfDate(asOf);
      setStubParse({ status: "done", message: t("payroll.stub.detected", { count: matched.length }) });
    } catch (err) {
      const message = err?.code === "no_text_layer" ? t("payroll.stub.noText") : (err?.message || t("payroll.stub.failed"));
      setStubParse({ status: "error", message });
    }
  }

  // Load the roster once. Errors are non-fatal — the bench still works manually.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id, full_name, role, hourly_rate, km_rate, team_leader_premium, team_leader_premium_ccq, team_leader_premium_overtime, apprentice_level, union_association, employee_number, ccq_number, phone_data_reimbursement, storage_compensation, storage_compensation_amount, overtime_first_hour_double, return_with_benefits_to_8h, first_trip_unpaid, ten_hour_days, foreman_from")
        .order("full_name", { ascending: true });
      // Subcontractors record time but are never part of the company's DAS payroll run.
      if (!cancelled) setEmployees((data || []).filter((employee) => !isSubcontractorRole(employee.role)));
    })();
    return () => { cancelled = true; };
  }, []);

  // On employee change: prefill the hourly rate and load any saved YTD balances.
  async function handleSelectEmployee(id) {
    setSelectedId(id);
    setSaveState({ status: "idle", message: "" });
    setWeekOptions([]); setSelectedWeek(""); setStartFromEnd(""); setWeekEndOverride("");
    if (!id) return;
    const profile = employees.find((e) => e.id === id);
    // TD1 / TP-1015.3 amounts saved in Paramètres › Paie (empty = basic personal amount).
    const tax = payrollSettings.taxProfiles.get(id);
    setEmp({
      td1ClaimAmount: tax?.td1ClaimAmount ?? "",
      personalTaxCredits: tax?.personalTaxCredits ?? "",
      additionalFederal: tax?.federalAdditionalTax || 0,
      additionalQuebec: tax?.quebecAdditionalTax || 0,
      eiExempt: Boolean(tax?.eiExempt), // not insurable for EI (Paramètres › Paie)
      rrqExempt: Boolean(tax?.rrqExempt), // not contributing to the RRQ (Paramètres › Paie)
    });
    // Fixed weekly pay (Paramètres › Paie): the weeks pay these hours on one « Régulier à taux horaire »
    // line, with no CCQ layer.
    const fixedHours = fixedWeeklyHours(tax);
    // pay.eiExempt drives the stub's « Gains AE »; pay.fixedPay is set per week (handleSelectWeek).
    setPay((s) => ({ ...s, eiExempt: Boolean(tax?.eiExempt), rrqExempt: Boolean(tax?.rrqExempt), fixedPay: false, sectors: null, shifts: [] }));
    if (profile?.hourly_rate != null) {
      // Base wage + team-leader premium kept separate: regular is paid at base +
      // premium; overtime is on the BASE rate only (per the CCQ stub) unless the employee
      // has the « prime majorée en temps sup. » option.
      setPay((s) => ({
        ...s,
        baseRate: payrollBaseRate(profile, dayjs().format("YYYY-MM-DD")).rate, // CCQ employee: CCQ rate (« CCQ seulement »)
        premium: Number(profile.team_leader_premium) || 0,
        ccqPremium: Number(profile.team_leader_premium_ccq) || 0,
        premiumOnOvertime: Boolean(profile.team_leader_premium_overtime),
        kmRate: Number(profile.km_rate) || 0,
        phone: weeklyPhoneAmount(profile),
        storage: weeklyStorageAmount(profile),
      }));
    }
    // CCQ level + union come from the employee's profile (no manual selection):
    //   apprentice_level (apprenti_1 … apprenti_4) → apprenticeN, else compagnon (journeyman);
    //   union_association code → the CCQ_UNIONS key.
    setCcq((s) => ({
      ...s,
      enabled: !fixedHours,
      status: levelToStatus(profile?.apprentice_level),
      union: UNION_CODE_TO_KEY[profile?.union_association] || "ftq_fipoe",
    }));

    // Build a week picker from the employee's recent jobs (last ~16 weeks).
    const since = dayjs().subtract(16, "week").format("YYYY-MM-DD");
    const holidayDates = await loadHolidayDates();
    const [{ data: jobRows }, counters] = await Promise.all([
      supabase
        .from("jobs")
        .select("id, job_date, depart, arrivee, fin, km_total, km_aller, km_retour, return_time_minutes, sector, shift")
        .eq("user_id", id).gte("job_date", since).order("job_date", { ascending: false }),
      // Each day paid to the nearest 15 minutes, with the employee's running counter.
      loadDayRounding({ userIds: [id], profiles: [{ id, first_trip_unpaid: Boolean(profile?.first_trip_unpaid) }] }),
    ]);
    const rounding = roundingFor(counters, id);
    const byWeek = new Map();
    (jobRows || []).forEach((j) => {
      const w = ccqWeek(j.job_date);
      if (!byWeek.has(w.key)) byWeek.set(w.key, { ...w, jobs: [] });
      byWeek.get(w.key).jobs.push(j);
    });
    const opts = [...byWeek.values()].map((w) => {
      let regMin = 0, ot50 = 0, ot100 = 0, retMin = 0, retNbMin = 0, km = 0;
      const entries = calculatePayrollEntriesFor(w.jobs, profile, { messierMethod: messier, holidayDates, rounding });
      entries.forEach((e) => {
        regMin += e.regularWorkMinutes; ot50 += e.overtime50Minutes; ot100 += e.overtime100Minutes;
        retMin += e.returnRegularMinutes; retNbMin += e.returnNoBenefitMinutes; km += e.totalKm;
      });
      if (fixedHours && isFixedPayWeek(tax, w.key)) {
        return { key: w.key, start: w.start, end: w.end, weekNo: ccqWeekNumber(w.end), regularHours: 0, ot150Hours: 0, ot200Hours: 0, returnNbHours: 0, baseOnlyHours: fixedHours, km, fixedPay: true };
      }
      return {
        key: w.key, start: w.start, end: w.end, weekNo: ccqWeekNumber(w.end),
        // A sheet in another CCQ sector: each sector's hours, rate and CCQ benefits, as the talon (V2.4.441). null = all IC.
        sectors: talonSectorSplit({ entries, profile, date: w.start.format("YYYY-MM-DD"), icRate: payrollBaseRate(profile, w.start.format("YYYY-MM-DD")).rate, jobs: w.jobs })?.sectors || null,
        shifts: isNonCcqRole(profile?.role) ? [] : shiftHoursOf(entries), // evening / night premium, like the talon
        regularHours: (regMin + retMin) / 60, ot150Hours: ot50 / 60, ot200Hours: ot100 / 60, returnNbHours: retNbMin / 60, km,
      };
    });
    // Fixed-pay weeks without any job (every week from the start date up to the last one that is over).
    if (fixedHours) {
      const lastEnd = ccqWeek(dayjs().format("YYYY-MM-DD")).end.subtract(7, "day");
      for (let end = lastEnd; !end.isBefore(dayjs(since)); end = end.subtract(7, "day")) {
        const key = end.format("YYYY-MM-DD");
        if (!isFixedPayWeek(tax, key) || opts.some((o) => o.key === key)) continue;
        opts.push({ key, start: end.subtract(6, "day"), end, weekNo: ccqWeekNumber(end), regularHours: 0, ot150Hours: 0, ot200Hours: 0, returnNbHours: 0, baseOnlyHours: fixedHours, km: 0, fixedPay: true });
      }
    }
    opts.sort((a, b) => (a.key < b.key ? 1 : -1));
    setWeekOptions(opts);
    setResult(null); setCalcCtx(null); setSelectedWeek(""); // stale for the new employee

    setSaveState({ status: "loading", message: "" });
    // Opening seed (pre-SparkLog balances) + the per-week ledger (snapshots).
    const [{ data, error }, { data: ledgerRows, error: ledgerErr }] = await Promise.all([
      supabase.from("payroll_ytd").select("*").eq("user_id", id).eq("tax_year", TAX_YEAR).maybeSingle(),
      supabase.from("payroll_period_ledger").select("*").eq("user_id", id).order("period_end", { ascending: true }),
    ]);
    if (error) { setSaveState({ status: "error", message: error.message }); setYtd({ ...EMPTY_YTD }); setSeed({ ...EMPTY_YTD }); setAsOfDate(""); return; }
    const seedSnap = data ? ledgerRowToSnapshot(data) : { ...EMPTY_YTD };
    const seedAsOf = data?.as_of_date || "";
    setSeed(seedSnap); setSeedDate(seedAsOf); setSeedLocked(!!data); // a saved seed is locked
    setYtd(seedSnap); setAsOfDate(seedAsOf);
    setLedger(ledgerErr ? [] : (ledgerRows || []).map((r) => ({
      periodEnd: r.period_end, periodStart: r.period_start, taxYear: Number(r.tax_year) || payYearOfWeek(r.period_end), snapshot: ledgerRowToSnapshot(r),
    })));
    setSeqByEnd(ledgerErr ? {} : Object.fromEntries((ledgerRows || []).filter((r) => r.talon_seq != null).map((r) => [r.period_end, r.talon_seq])));
    setTalonRef("");
    setSaveState(data || (ledgerRows && ledgerRows.length)
      ? { status: "saved", message: t("payroll.loaded") }
      : { status: "idle", message: t("payroll.noSaved") });
  }

  // Opening balance for a week = the latest ledger snapshot ending BEFORE the week
  // starts, else the seed. Returns { snapshot, date }.
  // Cumulatives restart with each pay year (pay date = week end + 5 days): a 2027 week never opens on 2026.
  function openingForWeekStart(weekStart) {
    const payYear = payYearOfWeek(weekEndOf(dayjs(weekStart).format("YYYY-MM-DD")));
    const before = ledger
      .filter((r) => !r.virtual && r.periodEnd && dayjs(r.periodEnd).isBefore(weekStart) && (r.taxYear || payYearOfWeek(r.periodEnd)) === payYear)
      .sort((a, b) => (a.periodEnd < b.periodEnd ? 1 : -1));
    if (before.length) return { snapshot: before[0].snapshot, date: before[0].periodEnd };
    if (payYear !== TAX_YEAR) return { snapshot: { ...EMPTY_YTD }, date: "" };
    return { snapshot: seed, date: seedDate };
  }

  // Persist a YTD row (dollars) for the selected employee. Returns a Supabase error or null.
  async function saveYtdRow(y, asOf) {
    const num = (v) => Number(v) || 0;
    const { error } = await supabase.from("payroll_ytd").upsert({
      user_id: selectedId, tax_year: TAX_YEAR, as_of_date: asOf || null,
      gross_income: num(y.grossIncome), rrq_employee: num(y.rrqEmployee), rrq2_employee: num(y.rrq2Employee),
      ei_employee: num(y.eiEmployee), rqap_employee: num(y.rqapEmployee), federal_tax: num(y.federalTax),
      quebec_tax: num(y.quebecTax), pensionable_income_rrq: num(y.pensionableIncomeRRQ),
      insurable_income_ei: num(y.insurableIncomeEI), insurable_income_rqap: num(y.insurableIncomeRQAP),
      labour_standards_income: num(y.labourStandardsIncome),
      ...Object.fromEntries(CCQ_CUMUL.map(([k, col]) => [col, num(y[k])])),
    }, { onConflict: "user_id,tax_year" });
    return error;
  }

  // Save the opening seed (pre-SparkLog balances) to payroll_ytd. Only meaningful with
  // no week selected — the per-week ledger owns balances once weeks are posted.
  async function handleSaveYtd() {
    if (!selectedId) return;
    setSaveState({ status: "saving", message: "" });
    const error = await saveYtdRow(ytd, asOfDate);
    if (error) { setSaveState({ status: "error", message: error.message }); return; }
    setSeed(ytd); setSeedDate(asOfDate); setSeedLocked(true); // entered once → now locked
    setSaveState({ status: "saved", message: t("payroll.saved") });
  }

  // The Saturday that ends the current period (from the selected week, else derived).
  function currentPeriodEnd() {
    const w = weekOptions.find((o) => o.key === selectedWeek);
    if (w?.end) return w.end.format("YYYY-MM-DD");
    if (startFromEnd && weekEndOverride) return weekEndOverride;
    const days = { weekly: 7, biweekly: 14, semimonthly: 15, monthly: 30 }[frequency] || 7;
    if (asOfDate) return dayjs(asOfDate).add(days, "day").format("YYYY-MM-DD");
    return dayjs().add((6 - dayjs().day() + 7) % 7, "day").format("YYYY-MM-DD");
  }

  // Persist one week's CLOSING snapshot to the ledger (upsert by period_end → idempotent).
  async function saveLedgerRow(closing, periodEnd, periodStart, talonSeq, importedTalon) {
    const num = (v) => Number(v) || 0;
    const { error } = await supabase.from("payroll_period_ledger").upsert({
      user_id: selectedId, tax_year: payYearOfWeek(periodEnd), period_end: periodEnd, period_start: periodStart || null,
      talon_seq: talonSeq ?? null,
      ...(importedTalon ? { imported_talon: importedTalon } : {}),
      ...Object.fromEntries(YTD_ALL.map(([k, col]) => [col, num(closing[k])])),
    }, { onConflict: "user_id,period_end" });
    return error;
  }

  // Cumulative talon reference: keep an already-assigned one (idempotent re-post), else the
  // next global sequence number (D0034-#### rendered via formatTalonRef). Comptabilisation
  // order = numbering order; the first ever is 1.
  async function nextTalonSeq(periodEnd) {
    const { data: mine } = await supabase.from("payroll_period_ledger")
      .select("talon_seq").eq("user_id", selectedId).eq("period_end", periodEnd).maybeSingle();
    if (mine?.talon_seq) return mine.talon_seq;
    // From week 1 of 2027 the number is the rank in the week (formatTalonRef), before it is global.
    let query = supabase.from("payroll_period_ledger").select("talon_seq").not("talon_seq", "is", null);
    if (talonRun(periodEnd)) query = query.eq("period_end", periodEnd);
    const { data: top } = await query.order("talon_seq", { ascending: false }).limit(1).maybeSingle();
    return (top?.talon_seq || 0) + 1;
  }

  // Comptabiliser: record this week's CLOSING snapshot in the ledger. Idempotent —
  // it always recomputes from the week's opening (the prior period's snapshot, which
  // never includes this week), so re-posting the same week replaces its row instead of
  // compounding. Requires a selected week (the ledger is keyed by the period-ending
  // Saturday). `silent` skips messages (used by the print hook).
  // The « Comptabiliser » button asks first; the print hook (opt-in) stays silent.
  async function confirmPostPayroll() {
    const name = employees.find((e) => e.id === selectedId)?.full_name || "";
    const week = weekOptions.find((o) => o.key === selectedWeek)?.end?.format("YYYY-MM-DD") || "";
    if (!(await confirm(t("confirm.postPayroll", { name, week })))) return;
    await postPayroll();
  }

  async function postPayroll({ silent = false } = {}) {
    if (!selectedId || !result || !result.employee || !calcCtx) {
      if (!silent) setSaveState({ status: "error", message: t("payroll.postNoResult") });
      return false;
    }
    const w = weekOptions.find((o) => o.key === selectedWeek);
    if (!w?.end) {
      if (!silent) setSaveState({ status: "error", message: t("payroll.postNeedsWeek") });
      return false;
    }
    const periodEnd = w.end.format("YYYY-MM-DD");
    const periodStart = w.start.format("YYYY-MM-DD");
    // Week 42 and before: its closing is the Dynacom cumulative row — never replaced by a calculation.
    if (isClosedBeforeSparklog(periodEnd)) {
      if (!silent) setSaveState({ status: "error", message: t("payroll.postClosedWeek") });
      return false;
    }
    setSaveState({ status: "saving", message: "" });
    const closing = buildClosing({ opening: calcCtx.ytdSnapshot, result, ccq: ccqAmounts, reimb, pay: payOut });
    const talonSeq = await nextTalonSeq(periodEnd);
    // Keep what Calcul computed as the week's talon (the Talons tab otherwise recomputes from the approved
    // jobs only). A real stub already kept for this week (« Valider et garder » / import) is never replaced.
    const { data: existing } = await supabase.from("payroll_period_ledger")
      .select("imported_talon").eq("user_id", selectedId).eq("period_end", periodEnd).maybeSingle();
    const keepsRealStub = !!existing?.imported_talon && existing.imported_talon.header?.source !== "calcul";
    const importedTalon = keepsRealStub ? undefined : buildCalculTalon({
      opening: calcCtx.ytdSnapshot, closing, result, ccq: ccqAmounts, reimb, pay: payOut,
      employee: employees.find((e) => e.id === selectedId) || {},
      week: { periodStart, periodEnd, weekNo: ccqWeekNumber(w.end) },
      reference: formatTalonRef(talonSeq, periodEnd), payDate: payDateFor(w.end),
    });
    const error = await saveLedgerRow(closing, periodEnd, periodStart, talonSeq, importedTalon);
    if (error) { setSaveState({ status: "error", message: error.message }); return false; }
    // Replace/insert the row in local ledger state, keep sorted by period end.
    setLedger((rows) => {
      const others = rows.filter((r) => r.periodEnd !== periodEnd);
      return [...others, { periodEnd, periodStart, taxYear: payYearOfWeek(periodEnd), snapshot: closing }].sort((x, y) => (x.periodEnd < y.periodEnd ? -1 : 1));
    });
    setSeqByEnd((m) => ({ ...m, [periodEnd]: talonSeq }));
    setTalonRef(formatTalonRef(talonSeq, periodEnd));
    setYtd(closing);
    setAsOfDate(periodEnd);
    setCalcCtx((s) => (s ? { ...s, posted: true } : s));
    setSaveState({ status: "saved", message: t("payroll.postedRef", { date: periodEnd, ref: formatTalonRef(talonSeq, periodEnd) }) });
    return true;
  }

  // Selecting a week fills the hours + km from that week's jobs AND loads the opening
  // balance for that week from the ledger (snapshot of the prior period's close, else
  // the seed). "" = manual → fall back to the seed opening.
  function handleSelectWeek(key) {
    setSelectedWeek(key);
    setResult(null); setCalcCtx(null); setPayEditable(false); // re-lock Paie on the new week
    setStartFromEnd(""); setWeekEndOverride("");
    setTalonRef(formatTalonRef(seqByEnd[key], key)); // existing ref if this week is comptabilisé
    if (!key) { setPay((s) => ({ ...s, sectors: null, shifts: [] })); setYtd(seed); setAsOfDate(seedDate); return; }
    const w = weekOptions.find((o) => o.key === key);
    if (!w) return;
    const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
    setFrequency("weekly");
    // The base rate of the week: a CCQ employee takes the CCQ rate in force that week, like the talons.
    const weekProfile = employees.find((e) => e.id === selectedId);
    const weekRate = weekProfile ? { baseRate: payrollBaseRate(weekProfile, w.start).rate } : {};
    setPay((s) => ({ ...s, ...weekRate, regularHours: r2(w.regularHours), ot150Hours: r2(w.ot150Hours), ot200Hours: r2(w.ot200Hours), returnNbHours: r2(w.returnNbHours), baseOnlyHours: r2(w.baseOnlyHours), km: r2(w.km), fixedPay: Boolean(w.fixedPay), shifts: (w.shifts || []).map((l) => ({ ...l, hours: r2(l.hours) })), sectors: w.sectors ? w.sectors.map((l) => ({ ...l, regularHours: r2(l.regularHours), ot150Hours: r2(l.ot150Hours), ot200Hours: r2(l.ot200Hours), returnNbHours: r2(l.returnNbHours) })) : null }));
    const opening = openingForWeekStart(w.start);
    setYtd(opening.snapshot);
    setAsOfDate(opening.date);
  }

  // Manual mode only: begin from the closing cumulatives of a specific ledger week (e.g. an
  // imported talon) so hours typed by hand can be checked against the NEXT real talon.
  // Nothing is written: Comptabiliser stays tied to a real week.
  function handleStartFrom(periodEnd) {
    setStartFromEnd(periodEnd);
    setWeekEndOverride("");
    setResult(null); setCalcCtx(null);
    if (!periodEnd) { setYtd(seed); setAsOfDate(seedDate); return; }
    const row = ledger.find((r) => r.periodEnd === periodEnd);
    if (!row) return;
    setYtd(row.snapshot);
    setAsOfDate(row.periodEnd);
    setFrequency("weekly");
    presetForNextWeek(row.periodEnd);
  }

  // Enchaîner (test): keep this calculation's closing cumulatives in memory as a virtual ledger
  // week and start the next one from it. Nothing is written to the database; virtual weeks are
  // ignored when a real week is selected.
  function chainNextWeek() {
    if (!result || !result.employee || !calcCtx) return;
    const periodEnd = calcCtx.periodEnd;
    const closing = buildClosing({ opening: calcCtx.ytdSnapshot, result, ccq: ccqAmounts, reimb, pay: payOut });
    const periodStart = dayjs(periodEnd).subtract(6, "day").format("YYYY-MM-DD");
    setLedger((rows) => [...rows.filter((r) => r.periodEnd !== periodEnd), { periodEnd, periodStart, snapshot: closing, virtual: true }]
      .sort((x, y) => (x.periodEnd < y.periodEnd ? -1 : 1)));
    setStartFromEnd(periodEnd);
    setWeekEndOverride("");
    setYtd(closing);
    setAsOfDate(periodEnd);
    setResult(null); setCalcCtx(null);
    presetForNextWeek(periodEnd);
  }

  // Valider et garder: the hand-typed week reproduced the real stub to the cent, so write its
  // closing cumulatives to the ledger (with the real stub as the printable talon) and move on to
  // the next week. Same upsert key as an import, so keeping a week twice replaces it.
  async function keepValidatedWeek() {
    if (!cmp?.acceptable || !result?.employee || !calcCtx || !selectedId) return;
    // Never file a stub under another week: the stub's own period must be the one calculated.
    if (stubWeekMismatch) return;
    const name = employees.find((e) => e.id === selectedId)?.full_name || "";
    if (!(await confirm(t("confirm.keepWeek", { name, week: calcCtx.periodEnd })))) return;
    setKeeping(true);
    try {
      const periodEnd = calcCtx.periodEnd;
      const periodStart = dayjs(periodEnd).subtract(6, "day").format("YYYY-MM-DD");
      const closing = buildClosing({ opening: calcCtx.ytdSnapshot, result, ccq: ccqAmounts, reimb, pay: payOut });
      // One-cent tolerance on the Québec tax: the register follows the employer's printed amount.
      if (cmp.qcAdjustment) closing.quebecTax = Math.round((closing.quebecTax + cmp.qcAdjustment) * 100) / 100;
      const importedTalon = {
        header: { ...cmp.talon.header, periodStart, periodEnd },
        transactions: cmp.talon.transactions || [],
        // « Heures » / « Heures AE » cumulative = the register's real hours, not the employer's inflated one.
        sommaire: withHoursCumulative(cmp.talon.sommaire, closing.hoursYtd),
      };
      const error = await saveLedgerRow(closing, periodEnd, periodStart, null, importedTalon);
      if (error) { setSaveState({ status: "error", message: error.message }); return; }
      setLedger((rows) => [...rows.filter((r) => r.periodEnd !== periodEnd), { periodEnd, periodStart, snapshot: closing }]
        .sort((x, y) => (x.periodEnd < y.periodEnd ? -1 : 1)));
      setStartFromEnd(periodEnd);
      setWeekEndOverride("");
      setYtd(closing);
      setAsOfDate(periodEnd);
      setResult(null); setCalcCtx(null); setCmpFor({ ctx: undefined, value: null });
      presetForNextWeek(periodEnd);
      setSaveState({ status: "saved", message: t("payroll.keep.done", { week: ccqWeekNumber(dayjs(periodEnd)), date: periodEnd }) });
    } finally {
      setKeeping(false);
    }
  }

  // Test-mode rate sets for the weeks before / after the 2026-04-26 agreement (see rate-presets.js).
  // Picked automatically from the week being calculated; the buttons force one.
  function applyPresetKind(kind) {
    setResult(null); setCalcCtx(null);
    setPresetKind(kind);
    if (kind === "before") {
      const p = BEFORE_PRESET;
      setPay((s) => ({ ...s, baseRate: p.baseRate, premium: p.premium }));
      setCcq((s) => ({ ...s, vacationRatePct: p.vacationPct, imposablePerHour: p.imposablePerHour, medicPerHour: p.medicPerHour, medicTaxPct: p.medicTaxPct, caisseEducation: 0 }));
      setTestRates((s) => ({ ...s, enabled: true, safety: String(p.safety), social: String(p.social), pensionPerHour: String(p.pensionPerHour), unionDues: "" }));
    } else {
      const profile = employees.find((e) => e.id === selectedId);
      const p = afterPreset({ baseRate: (profile && payrollBaseRate(profile, dayjs().format("YYYY-MM-DD")).rate) || 50.79 });
      setPay((s) => ({ ...s, baseRate: p.baseRate, premium: p.premium }));
      setCcq((s) => ({
        ...s, vacationRatePct: p.vacationPct, medicTaxPct: p.medicTaxPct,
        imposablePerHour: CCQ_ELECTRICIAN_IC_C3.taxableBenefitPerHour, medicPerHour: CCQ_ELECTRICIAN_IC_C3.medicEmployeePerHour,
      }));
      setTestRates({ enabled: false, safety: "", social: "", pensionPerHour: "", unionDues: "" });
    }
  }
  const presetForNextWeek = (openingPeriodEnd) => applyPresetKind(presetKindForWeekStart(dayjs(openingPeriodEnd).add(1, "day")));

  const setP = (k) => (v) => setPay((s) => ({ ...s, [k]: v }));
  const setE = (k) => (v) => setEmp((s) => ({ ...s, [k]: v }));
  const setY = (k) => (v) => setYtd((s) => ({ ...s, [k]: v }));
  const setEr = (k) => (v) => setEmployer((s) => ({ ...s, [k]: v }));
  const setC = (k) => (v) => setCcq((s) => ({ ...s, [k]: v }));
  const testRatesOn = !!startFromEnd && testRates.enabled;
  // Week whose dated CCQ rates are shown (and used by runCalculate outside the test mode).
  const calcRateDate = weekOptions.find((o) => o.key === selectedWeek)?.start?.format("YYYY-MM-DD") || asOfDate || undefined;
  // Week being calculated in test mode (default: the week after the start week; vacation weeks can be skipped).
  const defaultWeekEnd = startFromEnd ? dayjs(startFromEnd).add(7, "day").format("YYYY-MM-DD") : "";
  const calcWeekEnd = weekEndOverride || defaultWeekEnd;
  const calcWeekStart = calcWeekEnd ? dayjs(calcWeekEnd).subtract(6, "day").format("YYYY-MM-DD") : "";
  // The comparison card read a stub for another week than the one calculated.
  const stubEnd = cmp?.talon?.header?.periodEnd || "";
  const stubWeekMismatch = !!(startFromEnd && calcCtx && stubEnd && stubEnd !== calcCtx.periodEnd);
  function setCalcWeekEnd(value) {
    setWeekEndOverride(value && value !== defaultWeekEnd ? value : "");
    setResult(null); setCalcCtx(null);
    if (value) applyPresetKind(presetKindForWeekStart(dayjs(value).subtract(6, "day")));
  }
  // Union dues as the previous stubs print them: the rule applied to the DECLARED hourly rate
  // (base + team-leader premium), not the base alone. Shown as a suggestion only.
  const unionSuggestion = testRatesOn && ccq.enabled
    ? computeUnionDuesAsPrinted({
      union: ccq.union, level: ccq.status,
      declaredHourlyWage: (Number(pay.baseRate) || 0) + (Number(pay.premium) || 0),
      hours: (Number(pay.regularHours) || 0) + (Number(pay.ot150Hours) || 0) + (Number(pay.ot200Hours) || 0),
      date: calcWeekStart || undefined,
    })
    : null;
  const setTR = (k) => (v) => setTestRates((s) => ({ ...s, [k]: v }));
  function toggleTestRates(on) {
    setResult(null); setCalcCtx(null);
    if (on) setCcq((s) => ({ ...s, caisseEducation: 0 })); // no caisse line on the previous agreement's stubs
    setTestRates((s) => ({
      ...s,
      enabled: on,
      // Start from the current sourced values so only the differing ones need typing.
      safety: on && s.safety === "" ? String(CCQ_ELECTRICIAN_IC_C3.safetyEquipmentPerHour) : s.safety,
      social: on && s.social === "" ? String(employerSocialBenefitRateFor(ccq.status)) : s.social,
    }));
  }
  // Test rates belong to a chosen start week: clearing it turns them off.
  if (!startFromEnd && testRates.enabled) setTestRates((s) => ({ ...s, enabled: false }));

  // Auto-fill the CCQ levies (prélèvement + caisse d'éducation) from hours/wage/union,
  // the same way the union dues are auto-computed. They stay editable (a manual entry
  // is overwritten only when hours/wage/union/vacation change). Adjusted while rendering.
  const leviesKey = ccq.enabled ? JSON.stringify([pay, ccq.vacationRatePct, ccq.union, testRatesOn]) : null;
  const [leviesFor, setLeviesFor] = useState(null);
  if (leviesKey !== leviesFor) {
    setLeviesFor(leviesKey);
    if (leviesKey) {
      const hours = (Number(pay.regularHours) || 0) + (Number(pay.ot150Hours) || 0) + (Number(pay.ot200Hours) || 0);
      const weekPay = calculWeekEarnings(pay); // split week: average wage actually earned across the sectors
      const ccqPremiumPay = weekPay.printed.ccqPremiumPay;
      const levies = computeCcqLevies({
        ccqPremiumPay,
        hours,
        hourlyWage: weekPay.levyWage,
        overtime150Hours: Number(pay.ot150Hours) || 0,
        overtime200Hours: Number(pay.ot200Hours) || 0,
        vacationHolidaySickRate: (Number(ccq.vacationRatePct) || 0) / 100,
        union: ccq.union,
      });
      // Test rates: the prélèvement formula (0,75 % of wage + indemnity) still holds; the caisse is typed by hand.
      setCcq((s) => (testRatesOn
        ? { ...s, prelevementCcq: levies.prelevementCcq }
        : { ...s, prelevementCcq: levies.prelevementCcq, caisseEducation: levies.caisseEducationSyndicale }));
    }
  }

  // Run the calculation (phone-data / other reimbursements come from typed fields).
  function runCalculate() {
    const earnings = [];
    const base = Number(pay.baseRate);
    // Regular is paid at base + premium; overtime is on the base rate only (CCQ), plus the
    // premium majorée when pay.premiumOnOvertime is set.
    // Each stub line (units × rate) is rounded to the cent before adding — see printedPayLines.
    // A week split by sector (pay.sectors): each sector's hours at its own rate, like the talon (calcul-sectors.js).
    const weekPay = calculWeekEarnings(pay);
    const printed = weekPay.printed;
    const regular = weekPay.regular;
    const overtime = weekPay.overtime;
    // Return time carved out beyond 8h: paid at base rate (no premium). It is taxable
    // income (so it stays a DAS-subject earning) but is EXCLUDED from the CCQ social
    // benefits below (not added to `totalHours`), i.e. paid without social benefits.
    const returnNoBenefit = weekPay.returnNoBenefit;
    // Hours at the base rate only: taxable/insurable/pensionable pay, outside every CCQ benefit base.
    const baseOnlyPay = weekPay.baseOnly;
    if (regular) earnings.push({ type: "regular", amount: regular });
    if (overtime) earnings.push({ type: "overtime", amount: overtime });
    if (returnNoBenefit) earnings.push({ type: "regular", amount: returnNoBenefit });
    if (baseOnlyPay) earnings.push({ type: "regular", amount: baseOnlyPay });
    if (Number(pay.taxableBenefit)) earnings.push({ type: "taxableBenefit", amount: Number(pay.taxableBenefit) });

    // Non-taxable reimbursements/allowances (outside the DAS calc): KM + weekly
    // phone/data + CCQ safety-equipment allowance (added once CCQ is computed).
    const kmReimb = Number(pay.km) * Number(pay.kmRate);
    // Phone-data, storage and other non-taxable reimbursements are typed amounts (phone and storage
    // are prefilled from the employee's Règles de temps settings).
    const phoneReimb = Number(pay.phone) || 0;
    const storageReimb = Number(pay.storage) || 0;
    const otherReimb = Number(pay.otherReimb) || 0;

    // CCQ benefits (upstream of the tax engine): fold the collective-agreement
    // indemnity / taxable benefit / social-benefits deduction into the DAS bases.
    const totalHours = Number(pay.regularHours) + Number(pay.ot150Hours) + Number(pay.ot200Hours);
    let baseAdjustments;
    let unionDuesFederalAnnual = 0; // U1 federal deduction, annualized
    let safetyEquip = 0;
    if (ccq.enabled) {
      const pensionRate = CCQ_ELECTRICIAN_IC_C3.levels[ccq.status]?.employeePensionRate
        ?? CCQ_ELECTRICIAN_IC_C3.levels.journeyman.employeePensionRate;
      // Pay-week date for the dated union-dues rule: the selected week's start, else the
      // opening as-of date, else today (current rule).
      const selWeek = weekOptions.find((o) => o.key === selectedWeek);
      const unionDate = selWeek?.start ? selWeek.start.format("YYYY-MM-DD") : (asOfDate || undefined);
      // IC employee pension: the amount the CCQ publishes (capped by art. 27.05 3)), like the talon (V2.4.442),
      // when the base rate is the CCQ rate of that week; otherwise the 9 % / 4,5 % formula. A test rate still wins.
      const icPension = calculIcPensionPerHour({
        profile: employees.find((e) => e.id === selectedId) || null,
        status: ccq.status,
        date: selWeek?.start ? selWeek.start.format("YYYY-MM-DD") : dayjs().format("YYYY-MM-DD"),
        baseRate: base,
      });
      const benefits = computeCcqBenefits({
        hours: totalHours,
        ccqPremiumPay: printed.ccqPremiumPay,
        date: unionDate,
        // Équipement de sécurité is a per-hour indemnity (not a social benefit), so it
        // is still paid on the return time carved out of the avantages-sociaux base.
        safetyEquipmentHours: totalHours, // worked hours only (return time without benefits gets none, 2026-11-28)
        hourlyWage: weekPay.levyWage,
        overtime150Hours: Number(pay.ot150Hours) || 0,
        overtime200Hours: Number(pay.ot200Hours) || 0,
        employeePensionRate: pensionRate,
        ...(icPension != null ? { pensionDeductionPerHour: icPension } : {}),
        // Hours of another sector: the benefits the CCQ publishes for that sector; the IC pension on the IC rate.
        sectorParts: weekPay.sectorParts,
        ...(weekPay.split ? { pensionHourlyWage: base, unionHourlyWage: unionDuesWageOf({ union: ccq.union, date: unionDate, icRate: base, sectors: calculSectorRows(pay) }) } : {}),
        journeymanHourlyWage: industrialJourneymanRateOn(unionDate),
        // Test rates: the typed amounts; otherwise the dated rates in force that week, like the talon.
        taxableBenefitPerHour: testRatesOn ? (Number(ccq.imposablePerHour) || 0) : null,
        vacationHolidaySickRate: (Number(ccq.vacationRatePct) || 0) / 100,
        // Test rates: the stated MÉDIC rate; otherwise the dated rate in force that week.
        medicEmployeePerHour: testRatesOn ? (Number(ccq.medicPerHour) || 0) : null,
        medicProvincialTaxRate: testRatesOn ? (Number(ccq.medicTaxPct) || 0) / 100 : null,
        union: ccq.union,
        level: ccq.status,
        prelevementCcq: Number(ccq.prelevementCcq) || 0,
        caisseEducationSyndicale: Number(ccq.caisseEducation) || 0,
        ...(testRatesOn ? {
          ...(testRates.safety !== "" && { safetyEquipmentPerHour: Number(testRates.safety) || 0 }),
          ...(testRates.social !== "" && { employerSocialBenefitPerHour: Number(testRates.social) || 0 }),
          ...(testRates.pensionPerHour !== "" && { pensionDeductionPerHour: Number(testRates.pensionPerHour) || 0 }),
          ...(testRates.unionDues !== ""
            ? { unionDuesOverride: Number(testRates.unionDues) || 0 }
            : (unionSuggestion != null && { unionDuesOverride: unionSuggestion })),
        } : {}),
      });
      // CCQ wages carry no CNT, like the talon; hours at the base rate only are outside the CCQ and keep it.
      baseAdjustments = withoutR20LabourStandards(benefits.baseAdjustments, regular + overtime + returnNoBenefit);
      // Union dues + prélèvement + caisse are federal-only deductions (U1), computed
      // per week and annualized. Québec treats them as credits, so they never touch QC.
      unionDuesFederalAnnual = (benefits.federalDeduction || 0) * (PAY_PERIODS_PER_YEAR[frequency] || 52);
      safetyEquip = benefits.safetyEquipment || 0;
      setCcqAmounts(benefits);
    } else {
      setCcqAmounts(null);
    }
    setReimb({ km: kmReimb, phone: phoneReimb, storage: storageReimb, other: otherReimb, safety: safetyEquip, total: kmReimb + phoneReimb + storageReimb + otherReimb + safetyEquip });

    setResult(calculatePayroll({
      // Tax tables of the week's pay year (last published year when that year's scale is not entered yet).
      taxYear: resolveTaxYear(payYearForWeek(dayjs(currentPeriodEnd()).subtract(6, "day").format("YYYY-MM-DD"))).taxYear,
      provinceOfEmployment: "QC",
      payPeriod: { frequency },
      employee: {
        federalTaxProfile: {
          td1ClaimAmount: emp.td1ClaimAmount === "" ? undefined : Number(emp.td1ClaimAmount),
          additionalTax: Number(emp.additionalFederal) || 0,
          // Union dues reduce the FEDERAL base only (T4127 U1), auto-computed above.
          // Québec treats them as a credit, not a base deduction — so no Québec entry.
          annualDeductions: unionDuesFederalAnnual,
        },
        quebecTaxProfile: {
          personalTaxCredits: emp.personalTaxCredits === "" ? undefined : Number(emp.personalTaxCredits),
          additionalTax: Number(emp.additionalQuebec) || 0,
        },
        eiExempt: Boolean(emp.eiExempt),
        rrqExempt: Boolean(emp.rrqExempt),
      },
      employer: {
        annualPayrollEstimate: Number(employer.annualPayrollEstimate) || 0,
        fssCategory: employer.fssCategory,
        cnesstRate: employer.cnesstRate === "" ? undefined : Number(employer.cnesstRate) / 100,
        workforceSkillsFundApplicable: employer.workforceSkillsFundApplicable,
      },
      earnings,
      baseAdjustments,
      ytd: engineYtdFromOpening(ytd),
    }));
    // Snapshot the baseline this result was computed against, so posting is idempotent.
    setCalcCtx({ ytdSnapshot: { ...ytd }, periodEnd: currentPeriodEnd(), posted: false });
    setOpenExplain(false);
  }

  function handleCalculate() {
    runCalculate();
  }

  // Opening balances are read-only once entered (seedLocked) or when a week is
  // selected (the opening is then derived from the ledger, not typed).
  const openingLocked = seedLocked || !!selectedWeek || !!startFromEnd;

  // Paie fields are read-only when a week is selected (they mirror the week's real
  // jobs) until the user clicks "Éditer"; always editable in manual mode.
  const payLocked = !!selectedWeek && !payEditable;
  const sectorSplit = hasOtherSector(pay.sectors); // the hours of a split week are the sum of its sector rows

  // CCQ section title reflects the profile's level: "Électricien" (compagnon) or the
  // apprentice label ("Apprenti N").
  const ccqLevelLabel = ccq.status === "journeyman"
    ? t("payroll.ccqTradeElectrician")
    : (CCQ_ELECTRICIAN_IC_C3.levels[ccq.status]?.label || t("payroll.ccqTradeElectrician"));
  const ccqTitle = t("payroll.ccqBenefitsTitle", { level: ccqLevelLabel });

  return (
    <div className="space-y-3">
      {confirmDialog}
      {/* ── Boundary banner (ADR 0001 / payroll-rule gate) ── */}
      <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <b>{t("payroll.banner.title")}</b> {t("payroll.banner.body", { quebec: RULE_VERSION.quebec, federal: RULE_VERSION.federal })}
            <div className="mt-2">
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setSourcesOpen(true)}>
                <BookOpen className="mr-1.5 h-3.5 w-3.5" /> {t("payroll.sourcesBtn")}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* ── Always-visible picker: employee + week ── */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="text-muted-foreground">{t("payroll.employee")}</span>
              <select value={selectedId} onChange={(e) => handleSelectEmployee(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm">
                <option value="">{t("payroll.manual")}</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name || e.id}{e.role && e.role !== "employee" ? ` · ${e.role}` : ""}</option>)}
              </select>
            </label>
            {selectedId && (
              <label className="block text-xs">
                <span className="text-muted-foreground">{t("payroll.weekSelect")}</span>
                <select value={selectedWeek} onChange={(e) => handleSelectWeek(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm">
                  <option value="">{t("payroll.weekManual")}</option>
                  {weekOptions.map((w) => (
                    <option key={w.key} value={w.key}>
                      {t("manager.weekShort")} {w.weekNo} · {w.start.format("DD MMM")}–{w.end.format("DD MMM")} · {formatHM(w.regularHours + w.ot150Hours + w.ot200Hours)} · {w.km.toFixed(0)}km
                    </option>
                  ))}
                  {weekOptions.length === 0 && <option value="" disabled>{t("payroll.weekNone")}</option>}
                </select>
              </label>
            )}
            {selectedId && !selectedWeek && ledger.length > 0 && (
              <label className="block text-xs sm:col-span-2">
                <span className="text-muted-foreground">{t("payroll.startFrom")}</span>
                <select value={startFromEnd} onChange={(e) => handleStartFrom(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm">
                  <option value="">{t("payroll.startFromSeed")}</option>
                  {[...ledger].sort((a, b) => (a.periodEnd < b.periodEnd ? 1 : -1)).map((r) => (
                    <option key={r.periodEnd} value={r.periodEnd}>
                      {r.periodStart ? `${dayjs(r.periodStart).format("DD MMM")} – ` : ""}{dayjs(r.periodEnd).format("DD MMM YYYY")}
                      {seqByEnd[r.periodEnd] ? ` · ${formatTalonRef(seqByEnd[r.periodEnd], r.periodEnd)}` : ""}
                      {r.virtual ? ` · ${t("payroll.chain.virtual")}` : ""}
                    </option>
                  ))}
                </select>
                {startFromEnd && <span className="mt-1 block text-muted-foreground">{t("payroll.startFromHint", { date: dayjs(calcWeekEnd).format("DD MMM YYYY") })}</span>}
              </label>
            )}
            {selectedId && !selectedWeek && startFromEnd && (
              <label className="block text-xs sm:col-span-2">
                <span className="text-muted-foreground">{t("payroll.weekEnd.label")}</span>
                <input
                  type="date"
                  value={calcWeekEnd}
                  onChange={(e) => setCalcWeekEnd(e.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-sm sm:max-w-xs"
                />
                <span className="mt-1 block text-muted-foreground">
                  {dayjs(calcWeekEnd).day() !== 6 ? t("payroll.weekEnd.notSaturday") : t("payroll.weekEnd.hint")}
                </span>
              </label>
            )}
          </div>
          {saveState.message && (
            <div className={`mt-3 text-xs ${saveState.status === "error" ? "text-destructive" : "text-muted-foreground"}`}>
              {saveState.status === "error" ? t("payroll.saveUnavailable", { message: saveState.message }) : saveState.message}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Solde d'ouverture — foldable, at the top ── */}
      <Collapsible title={t("payroll.ytdTitle", { year: TAX_YEAR })}>
        {selectedId && selectedWeek && (
          <div className="mb-3 rounded-md border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            {t("payroll.openingHint", { date: asOfDate || "—" })}
          </div>
        )}
        {selectedId && seedLocked && !selectedWeek && (
          <div className="mb-3 rounded-md border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            {t("payroll.seedLocked")}
          </div>
        )}

        <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label={t("payroll.asOf")} value={asOfDate} onChange={setAsOfDate} type="date" step={undefined} disabled={openingLocked} />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label={t("payroll.grossYtd")} value={ytd.grossIncome} onChange={setY("grossIncome")} disabled={openingLocked} />
          <Field label={t("payroll.rrqYtd")} value={ytd.rrqEmployee} onChange={setY("rrqEmployee")} disabled={openingLocked} />
          <Field label={t("payroll.rrq2Ytd")} value={ytd.rrq2Employee} onChange={setY("rrq2Employee")} disabled={openingLocked} />
          <Field label={t("payroll.eiYtd")} value={ytd.eiEmployee} onChange={setY("eiEmployee")} disabled={openingLocked} />
          <Field label={t("payroll.rqapYtd")} value={ytd.rqapEmployee} onChange={setY("rqapEmployee")} disabled={openingLocked} />
          <Field label={t("payroll.federalTaxYtd")} value={ytd.federalTax} onChange={setY("federalTax")} disabled={openingLocked} />
          <Field label={t("payroll.quebecTaxYtd")} value={ytd.quebecTax} onChange={setY("quebecTax")} disabled={openingLocked} />
          <Field label={t("payroll.pensionableYtd")} value={ytd.pensionableIncomeRRQ} onChange={setY("pensionableIncomeRRQ")} disabled={openingLocked} />
          <Field label={t("payroll.insurableEiYtd")} value={ytd.insurableIncomeEI} onChange={setY("insurableIncomeEI")} disabled={openingLocked} />
          <Field label={t("payroll.insurableRqapYtd")} value={ytd.insurableIncomeRQAP} onChange={setY("insurableIncomeRQAP")} disabled={openingLocked} />
        </div>

        {selectedId && !selectedWeek && !seedLocked && !startFromEnd && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input ref={stubInputRef} type="file" accept="application/pdf" className="hidden" onChange={handleStubUpload} />
            <Button size="sm" variant="outline" onClick={() => stubInputRef.current?.click()} disabled={stubParse.status === "loading"} className="text-xs">
              <Upload className="mr-1.5 h-3.5 w-3.5" /> {stubParse.status === "loading" ? t("payroll.stub.reading") : t("payroll.stub.upload")}
            </Button>
            <Button size="sm" variant="outline" onClick={handleSaveYtd} disabled={saveState.status === "saving"} className="text-xs border-warning bg-warning/10 font-semibold text-warning hover:bg-warning/20">
              <Save className="mr-1.5 h-3.5 w-3.5" /> {saveState.status === "saving" ? t("payroll.saving") : t("payroll.save")}
            </Button>
            {stubParse.message && (
              <span className={`text-xs ${stubParse.status === "error" ? "text-destructive" : "text-muted-foreground"}`}>{stubParse.message}</span>
            )}
          </div>
        )}

        <details className="mt-3 group rounded-lg border">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground select-none [&::-webkit-details-marker]:hidden">
            <span>{t("payroll.ccqCumulTitle")}</span>
            <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <div className="border-t p-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {CCQ_CUMUL.map(([k, , label]) => (
                <Field key={k} label={label} value={ytd[k]} onChange={setY(k)} disabled={openingLocked} />
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{t("payroll.ccqCumulNote")}</p>
          </div>
        </details>
      </Collapsible>

      {/* ── Employé — foldable ── */}
      <Collapsible title={t("payroll.employee")}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <label className="block text-xs">
            <span className="text-muted-foreground">{t("payroll.province")}</span>
            <input value="Québec" disabled className="mt-1 w-full rounded-md border border-input bg-muted/40 px-2 py-1.5 text-sm" />
          </label>
          <label className="block text-xs">
            <span className="text-muted-foreground">{t("payroll.frequency")}</span>
            <select value={frequency} onChange={(e) => setFrequency(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm">
              <option value="weekly">{t("payroll.freq.weekly")}</option>
              <option value="biweekly">{t("payroll.freq.biweekly")}</option>
              <option value="semimonthly">{t("payroll.freq.semimonthly")}</option>
              <option value="monthly">{t("payroll.freq.monthly")}</option>
            </select>
          </label>
          <Field label={t("payroll.td1")} value={emp.td1ClaimAmount} onChange={setE("td1ClaimAmount")} step="1" />
          <Field label={t("payroll.qcCredits")} value={emp.personalTaxCredits} onChange={setE("personalTaxCredits")} step="1" />
          <Field label={t("payroll.extraFederal")} value={emp.additionalFederal} onChange={setE("additionalFederal")} />
          <Field label={t("payroll.extraQuebec")} value={emp.additionalQuebec} onChange={setE("additionalQuebec")} />
          <label title={t("payrollSettings.eiExemptHelp")} className="flex items-center gap-2 self-end text-xs">
            <input type="checkbox" checked={Boolean(emp.eiExempt)} onChange={(e) => { const on = e.target.checked; setEmp((s) => ({ ...s, eiExempt: on })); setPay((s) => ({ ...s, eiExempt: on })); setResult(null); setCalcCtx(null); }} />
            <span>{t("payrollSettings.eiExempt")}</span>
          </label>
          <label title={t("payrollSettings.rrqExemptHelp")} className="flex items-center gap-2 self-end text-xs">
            <input type="checkbox" checked={Boolean(emp.rrqExempt)} onChange={(e) => { const on = e.target.checked; setEmp((s) => ({ ...s, rrqExempt: on })); setPay((s) => ({ ...s, rrqExempt: on })); setResult(null); setCalcCtx(null); }} />
            <span>{t("payrollSettings.rrqExempt")}</span>
          </label>
        </div>
      </Collapsible>

      {/* ── Paie (cette période) — foldable ── */}
      <Collapsible title={t("payroll.paySection")}>
        {selectedWeek && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-md border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <span>{payEditable ? t("payroll.payEditingHint") : t("payroll.payLockedHint")}</span>
            <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" onClick={() => setPayEditable((v) => !v)}>
              <Pencil className="mr-1.5 h-3.5 w-3.5" /> {payEditable ? t("payroll.payDone") : t("payroll.payEdit")}
            </Button>
          </div>
        )}
        {!pay.fixedPay && (
          <CalculSectorRows
            pay={pay} setPay={setPay} disabled={payLocked} t={t}
            profile={employees.find((e) => e.id === selectedId) || null}
            date={calcWeekStart || dayjs().format("YYYY-MM-DD")}
          />
        )}
        {!pay.fixedPay && <CalculShiftFields pay={pay} setPay={setPay} disabled={payLocked} t={t} />}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label={t("payroll.regularHours")} value={pay.regularHours} onChange={setP("regularHours")} step="0.25" disabled={payLocked || sectorSplit} />
          <Field label={t("payroll.baseRate")} value={pay.baseRate} onChange={setP("baseRate")} disabled={payLocked} />
          <Field label={t("payroll.premium")} value={pay.premium} onChange={setP("premium")} disabled={payLocked} />
          <Field label={t("payroll.ccqPremium")} value={pay.ccqPremium} onChange={setP("ccqPremium")} disabled={payLocked} />
          <Field label={t("payroll.ot150Hours")} value={pay.ot150Hours} onChange={setP("ot150Hours")} step="0.25" disabled={payLocked || sectorSplit} />
          <Field label={t("payroll.ot200Hours")} value={pay.ot200Hours} onChange={setP("ot200Hours")} step="0.25" disabled={payLocked || sectorSplit} />
          <Field label={t("payroll.returnNbHours")} value={pay.returnNbHours} onChange={setP("returnNbHours")} step="0.25" disabled={payLocked || sectorSplit} />
          <Field label={t("payroll.baseOnlyHours")} value={pay.baseOnlyHours} onChange={setP("baseOnlyHours")} step="0.25" disabled={payLocked} />
          <Field label={t("payroll.km")} value={pay.km} onChange={setP("km")} step="1" disabled={payLocked} />
          <Field label={t("payroll.kmRate")} value={pay.kmRate} onChange={setP("kmRate")} step="0.01" disabled={payLocked} />
          <Field label={t("payroll.taxableBenefits")} value={pay.taxableBenefit} onChange={setP("taxableBenefit")} disabled={payLocked} />
          <Field label={t("payroll.reimbPhone")} value={pay.phone} onChange={setP("phone")} step="0.01" disabled={payLocked} />
          <Field label={t("payroll.reimbStorage")} value={pay.storage} onChange={setP("storage")} step="0.01" disabled={payLocked} />
          <Field label={t("payroll.otherReimb")} value={pay.otherReimb} onChange={setP("otherReimb")} step="0.01" disabled={payLocked} />
        </div>
      </Collapsible>

      {/* ── Avantages CCQ — foldable; level/union from profile, rates auto-filled + locked ── */}
      <Collapsible title={ccqTitle}>
            {startFromEnd && (
              <div className="mb-3 space-y-2 rounded-md border border-dashed border-warning/60 bg-warning/5 p-3">
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input type="checkbox" checked={testRates.enabled} onChange={(e) => toggleTestRates(e.target.checked)} />
                  {t("payroll.testRates.toggle")}
                </label>
                <p className="text-xs text-muted-foreground">{t("payroll.testRates.hint")}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" variant={presetKind === "before" ? "default" : "outline"} onClick={() => applyPresetKind("before")}>{t("payroll.testRates.preset")}</Button>
                  <Button type="button" size="sm" variant={presetKind === "after" ? "default" : "outline"} onClick={() => applyPresetKind("after")}>{t("payroll.testRates.presetAfter")}</Button>
                  {presetKind && <span className="text-xs text-muted-foreground">{t("payroll.testRates.presetAuto")}</span>}
                </div>
                {testRates.enabled && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Field label={t("payroll.testRates.safety")} value={testRates.safety} onChange={setTR("safety")} step="0.01" />
                    <Field label={t("payroll.testRates.social")} value={testRates.social} onChange={setTR("social")} step="0.001" />
                    <Field label={t("payroll.testRates.pension")} value={testRates.pensionPerHour} onChange={setTR("pensionPerHour")} step="0.001" />
                    <Field label={t("payroll.testRates.union")} value={testRates.unionDues} onChange={setTR("unionDues")} step="0.01" />
                  </div>
                )}
                {testRates.enabled && unionSuggestion != null && (
                  <p className="text-xs text-muted-foreground">{t("payroll.testRates.unionSuggest", { amount: unionSuggestion.toFixed(2) })}</p>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label className="block text-xs">
                <span className="text-muted-foreground">{t("payroll.ccqStatus")}</span>
                <select value={ccq.status} onChange={(e) => setC("status")(e.target.value)} disabled={!!selectedId} className={`mt-1 w-full rounded-md border border-input px-2 py-1.5 text-sm ${selectedId ? "cursor-not-allowed bg-muted/40 text-muted-foreground" : "bg-background"}`}>
                  {CCQ_LEVELS.map((k) => (
                    <option key={k} value={k}>
                      {CCQ_ELECTRICIAN_IC_C3.levels[k].label} · {(CCQ_ELECTRICIAN_IC_C3.levels[k].employeePensionRate * 100).toFixed(1)}%
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs">
                <span className="text-muted-foreground">{t("payroll.ccqUnion")}</span>
                <select value={ccq.union} onChange={(e) => setC("union")(e.target.value)} disabled={!!selectedId} className={`mt-1 w-full rounded-md border border-input px-2 py-1.5 text-sm ${selectedId ? "cursor-not-allowed bg-muted/40 text-muted-foreground" : "bg-background"}`}>
                  {CCQ_UNION_KEYS.map((k) => (
                    <option key={k} value={k}>{CCQ_UNIONS[k].label}</option>
                  ))}
                </select>
              </label>
              <Field label={t("payroll.ccqVacationRate")} value={ccq.vacationRatePct} onChange={setC("vacationRatePct")} suffix="%" disabled={!testRatesOn} />
              <Field label={t("payroll.ccqImposable")} value={testRatesOn ? ccq.imposablePerHour : taxableBenefitPerHourOn(calcRateDate)} onChange={setC("imposablePerHour")} step="0.001" disabled={!testRatesOn} />
              <Field label={t("payroll.ccqMedic")} value={testRatesOn ? ccq.medicPerHour : medicRatesOn(calcRateDate).employeePerHour} onChange={setC("medicPerHour")} step="0.01" disabled={!testRatesOn} />
              <Field label={t("payroll.ccqMedicTax")} value={testRatesOn ? ccq.medicTaxPct : Math.round(medicTaxRateOn(calcRateDate) * 1e5) / 1e3} onChange={setC("medicTaxPct")} suffix="%" disabled={!testRatesOn} />
              <Field label={t("payroll.ccqPrelevement")} value={ccq.prelevementCcq} onChange={setC("prelevementCcq")} step="0.01" disabled={!testRatesOn} />
              <Field label={t("payroll.ccqCaisse")} value={ccq.caisseEducation} onChange={setC("caisseEducation")} step="0.01" disabled={!testRatesOn} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{t("payroll.ccqAutoNote")}</p>
      </Collapsible>

      <Card>
        <CardContent className="p-4">
          <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("payroll.employer")}</div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label={t("payroll.annualPayroll")} value={employer.annualPayrollEstimate} onChange={setEr("annualPayrollEstimate")} step="1000" />
            <label className="block text-xs">
              <span className="text-muted-foreground">{t("payroll.fssCategory")}</span>
              <select value={employer.fssCategory} onChange={(e) => setEr("fssCategory")(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm">
                <option value="general">{t("payroll.fss.general")}</option>
                <option value="primary_manufacturing">{t("payroll.fss.primary")}</option>
                <option value="public">{t("payroll.fss.public")}</option>
              </select>
            </label>
            <Field label={t("payroll.cnesstRate")} value={employer.cnesstRate} onChange={setEr("cnesstRate")} />
            <label className="col-span-2 flex items-center gap-2 self-end text-xs sm:col-span-3">
              <input type="checkbox" checked={employer.workforceSkillsFundApplicable} onChange={(e) => setEr("workforceSkillsFundApplicable")(e.target.checked)} />
              <span className="text-muted-foreground">{t("payroll.fdrcmo")}</span>
            </label>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={handleCalculate} className="w-full sm:w-auto">
          <Calculator className="mr-2 h-4 w-4" /> {t("payroll.calculate")}
        </Button>
        {result && result.gross && (
          <>
            <Button variant="outline" onClick={() => setShowStub(true)} className="w-full sm:w-auto">
              <Printer className="mr-2 h-4 w-4" /> {t("payroll.printStub")}
            </Button>
            {selectedId && (
              <Button variant="outline" onClick={confirmPostPayroll} disabled={saveState.status === "saving"} className="w-full border-warning bg-warning/10 font-semibold text-warning hover:bg-warning/20 sm:w-auto">
                <Save className="mr-2 h-4 w-4" /> {t("payroll.post")}
              </Button>
            )}
          </>
        )}
      </div>

      {result && result.gross && selectedId && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={advanceOnPrint} onChange={(e) => setAdvanceOnPrint(e.target.checked)} />
          {t("payroll.advanceOnPrint")}
        </label>
      )}

      {result && <Results result={result} reimb={reimb} ccq={ccqAmounts} pay={payOut} open={openExplain} setOpen={setOpenExplain} t={t} />}

      {result && result.employee && calcCtx && (
        <TalonCompare
          opening={calcCtx.ytdSnapshot}
          closing={buildClosing({ opening: calcCtx.ytdSnapshot, result, ccq: ccqAmounts, reimb, pay: payOut })}
          totals={payTotals(result, ccqAmounts, reimb)}
          onComparison={(value) => setCmpFor({ ctx: calcCtx, value })}
        />
      )}

      {result && result.employee && calcCtx && startFromEnd && !selectedWeek && (
        <div className="space-y-2 rounded-lg border border-dashed p-3">
          {cmp?.acceptable && stubWeekMismatch && (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-warning/50 bg-warning/10 p-2 text-xs text-warning">
              <span>{t("payroll.keep.weekMismatch", { stub: dayjs(stubEnd).format("DD MMM YYYY"), calc: dayjs(calcCtx.periodEnd).format("DD MMM YYYY") })}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => setCalcWeekEnd(stubEnd)}>{t("payroll.keep.useStubWeek")}</Button>
            </div>
          )}
          {cmp?.acceptable && !stubWeekMismatch && (
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="success" disabled={keeping} onClick={keepValidatedWeek}>
                {keeping ? t("common.saving") : t("payroll.keep.button", { week: ccqWeekNumber(dayjs(calcCtx.periodEnd)) })}
              </Button>
              <span className="text-xs text-muted-foreground">{t("payroll.keep.hint")}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={chainNextWeek}>{t("payroll.chain.button")}</Button>
            <span className="text-xs text-muted-foreground">{t("payroll.chain.hint", { date: dayjs(calcCtx.periodEnd).add(7, "day").format("DD MMM YYYY") })}</span>
          </div>
        </div>
      )}

      <PayStubPrint
        open={showStub}
        onOpenChange={setShowStub}
        result={result}
        ytd={ytd}
        pay={payOut}
        reimb={reimb}
        ccq={ccqAmounts}
        employee={employees.find((e) => e.id === selectedId) || null}
        frequency={frequency}
        week={weekOptions.find((w) => w.key === selectedWeek) || null}
        reference={talonRef}
        onOutput={advanceOnPrint && selectedId ? () => postPayroll({ silent: true }) : undefined}
      />

      {/* Sources modal — every primary reference behind the rule set */}
      <Dialog open={sourcesOpen} onOpenChange={setSourcesOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("payroll.sourcesTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">{t("payroll.sourcesIntro")}</p>
          <div className="mt-2 space-y-4">
            {SOURCES.map((sec) => (
              <div key={sec.group}>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{sec.group}</div>
                <ul className="space-y-1.5">
                  {sec.items.map((it, i) => (
                    <li key={i} className="rounded-md border bg-muted/20 p-2 text-xs">
                      <div className="font-medium">
                        {it.name}
                        {it.draft && <span className="ml-2 rounded bg-warning/20 px-1 py-0.5 text-xs font-semibold uppercase text-warning">draft</span>}
                      </div>
                      {it.note && <div className="mt-0.5 text-muted-foreground">{it.note}</div>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// One readable line: bold label, muted formula, right-aligned amount.
function DetailRow({ label, formula, value, tone }) {
  const toneClass = tone === "add" ? "text-success" : tone === "ded" ? "text-destructive" : "";
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5">
      <span className="text-muted-foreground">
        <span className="text-foreground">{label}</span>
        {formula ? <span className="ml-1 text-xs">— {formula}</span> : null}
      </span>
      <span className={`shrink-0 font-mono ${toneClass}`}>{value}</span>
    </div>
  );
}

function Results({ result, reimb, ccq, pay, open, setOpen, t }) {
  if (!result.gross) {
    return (
      <Card>
        <CardContent className="p-4 text-sm">
          <div className="font-semibold text-warning">{t("payroll.requiresReview")}</div>
          <ul className="mt-2 list-disc pl-5 text-muted-foreground">{result.reviewReasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </CardContent>
      </Card>
    );
  }
  const { employee, employer, das } = result;
  return (
    <div className="space-y-3">
      {result.requiresReview && (
        <div className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          <b>{result.label}.</b> {result.reviewReasons.join(" ")}
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-3">
        <Card><CardContent className="space-y-1.5 p-4 text-sm">
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("payroll.employee")}</div>
          {(() => {
            // Gross-up presentation (matches the CCQ stub): see payTotals.
            const { grossUp, totalRetenues, net, extraReimb } = payTotals(result, ccq, reimb);
            return (
              <>
                <Row label={t("payroll.grossTotal")} value={money(grossUp)} strong />
                {ccq && (
                  <>
                    <Row label={t("payroll.ccqVacation")} value={money(ccq.vacation)} tone="add" />
                    <Row label={t("payroll.ccqImposableRow")} value={money(ccq.taxableBenefit)} tone="add" />
                    <Row label={t("payroll.ccqEmployerSocial")} value={money(ccq.employerSocialBenefit)} tone="add" />
                    <Row label={t("payroll.ccqSafety")} value={money(ccq.safetyEquipment)} tone="add" />
                  </>
                )}
                <Row label={t("payroll.federalTax")} value={money(employee.federalTax)} tone="ded" />
                <Row label={t("payroll.quebecTax")} value={money(employee.quebecTax)} tone="ded" />
                <Row label="RRQ" value={money(employee.rrq.total)} tone="ded" />
                <Row label={t("payroll.ei")} value={money(employee.ei)} tone="ded" />
                <Row label="RQAP" value={money(employee.rqap)} tone="ded" />
                {ccq && (
                  <>
                    <Row label={t("payroll.ccqPensionRow")} value={money(ccq.pensionDeduction)} tone="ded" />
                    <Row label={t("payroll.ccqMedicRow")} value={money(ccq.medicWithholding)} tone="ded" />
                    <Row label={t("payroll.ccqUnionRow")} value={money(ccq.unionDues)} tone="ded" />
                    <Row label={t("payroll.ccqPrelevementRow")} value={money(ccq.prelevementCcq)} tone="ded" />
                    <Row label={t("payroll.ccqCaisseRow")} value={money(ccq.caisseEducationSyndicale)} tone="ded" />
                  </>
                )}
                <Row label={t("payroll.totalDeductions")} value={money(totalRetenues)} tone="ded" />
                <Row label={t("payroll.netPay")} value={money(net)} strong />
                {extraReimb > 0 && (
                  <>
                    {reimb.km > 0 && <Row label={t("payroll.reimbKm")} value={money(reimb.km)} tone="add" />}
                    {reimb.phone > 0 && <Row label={t("payroll.reimbPhone")} value={money(reimb.phone)} tone="add" />}
                    {reimb.storage > 0 && <Row label={t("payroll.reimbStorage")} value={money(reimb.storage)} tone="add" />}
                    {reimb.other > 0 && <Row label={t("payroll.otherReimb")} value={money(reimb.other)} tone="add" />}
                    <Row label={t("payroll.netPlusReimb")} value={money(net + extraReimb)} strong />
                  </>
                )}
              </>
            );
          })()}
        </CardContent></Card>

        <Card><CardContent className="space-y-1.5 p-4 text-sm">
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("payroll.employer")}</div>
          <Row label="RRQ" value={money(employer.rrq)} />
          <Row label={t("payroll.ei")} value={money(employer.ei)} />
          <Row label="RQAP" value={money(employer.rqap)} />
          <Row label="FSS" value={money(employer.fss)} />
          <Row label={t("payroll.labourStandards")} value={money(employer.labourStandards)} />
          <Row label="FDRCMO" value={money(employer.workforceFund)} />
          <Row label="CNESST" value={money(employer.cnesst)} />
          <Row label={t("payroll.totalContributions")} value={money(employer.totalContributions)} />
          <Row label={t("payroll.totalPayrollCost")} value={money(employer.totalPayrollCost)} strong />
        </CardContent></Card>

        <Card><CardContent className="space-y-1.5 p-4 text-sm">
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("payroll.dasTitle")}</div>
          <Row label="Revenu Québec" value={money(das.quebec)} />
          <Row label={t("payroll.arcFederal")} value={money(das.arc)} />
          <Row label={t("payroll.totalDas")} value={money(das.total)} strong />
          <div className="pt-2 text-xs text-muted-foreground">
            {t("payroll.dasFooter")}
          </div>
        </CardContent></Card>
      </div>

      {/* Per-line calculation explanations (spec step 20) */}
      <Card>
        <CardContent className="p-0">
          <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold">
            <span>{t("payroll.calcDetails")}</span>
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
          {open && (() => {
            const e = result.explanation || {};
            const pct = (r) => `${(Number(r) * 100).toFixed(2).replace(/\.?0+$/, "")} %`;
            const base = Number(pay?.baseRate) || 0;
            const prem = Number(pay?.premium) || 0;
            const otPrem = pay?.premiumOnOvertime ? prem : 0;
            // Residential hours of a team leader carry their own premium lines (5 % / 7 %), not the $/h one.
            const residential = residentialPremium(pay);
            const { regularHours: reg, ot150Hours: ot15, ot200Hours: ot20 } = residential.hours;
            const retNb = Number(pay?.returnNbHours) || 0;
            const baseOnlyH = Number(pay?.baseOnlyHours) || 0;
            const tb = Number(pay?.taxableBenefit) || 0;
            const bySector = sectorBaseLines(pay?.sectors); // a week split by sector: each sector at its rate
            const rrqTotal = e.rrq ? (e.rrq.tier1?.contribution || 0) + (e.rrq.tier2?.contribution || 0) : 0;
            return (
              <div className="space-y-4 border-t p-4 text-sm">
                {/* Gains */}
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("payroll.detailEarnings")}</div>
                  {bySector.length ? <>
                    {bySector.map((l) => {
                      const tag = ` — ${t(`sectors.short.${l.sector}`)}`;
                      return (
                        <React.Fragment key={l.sector}>
                          {l.regularHours > 0 && <DetailRow label={`${t("payroll.regularHours")}${tag}`} formula={`${l.regularHours} h × ${money(l.rate)}`} value={money(l.regularBase)} tone="add" />}
                          {l.ot150Hours > 0 && <DetailRow label={`${t("payroll.ot150Hours")}${tag}`} formula={`${l.ot150Hours} h × ${money(l.rate * 1.5)}`} value={money(l.ot150)} tone="add" />}
                          {l.ot200Hours > 0 && <DetailRow label={`${t("payroll.ot200Hours")}${tag}`} formula={`${l.ot200Hours} h × ${money(l.rate * 2)}`} value={money(l.ot200)} tone="add" />}
                          {l.returnNbHours > 0 && <DetailRow label={`${t("payroll.returnNbHours")}${tag}`} formula={`${l.returnNbHours} h × ${money(l.rate)}`} value={money(l.returnNoBenefit)} tone="add" />}
                        </React.Fragment>
                      );
                    })}
                    {prem > 0 && reg > 0 && <DetailRow label={t("payroll.premium")} formula={`${reg} h × ${money(prem)}`} value={money(reg * prem)} tone="add" />}
                    {otPrem > 0 && ot15 > 0 && <DetailRow label={`${t("payroll.premium")} — ${t("payroll.ot150Hours")}`} formula={`${ot15} h × ${money(otPrem * 1.5)}`} value={money(ot15 * otPrem * 1.5)} tone="add" />}
                    {otPrem > 0 && ot20 > 0 && <DetailRow label={`${t("payroll.premium")} — ${t("payroll.ot200Hours")}`} formula={`${ot20} h × ${money(otPrem * 2)}`} value={money(ot20 * otPrem * 2)} tone="add" />}
                    {residential.lines.map((l) => <DetailRow key={`premium-${l.sector}`} label={`${t("payroll.premium")} — ${t(`sectors.short.${l.sector}`)}`} formula={`${l.hours} h × ${money(l.rate)}`} value={money(l.amount)} tone="add" />)}
                  </> : <>
                  {reg > 0 && <DetailRow label={t("payroll.regularHours")} formula={`${reg} h × ${money(base + prem)}`} value={money(reg * (base + prem))} tone="add" />}
                  {ot15 > 0 && <DetailRow label={t("payroll.ot150Hours")} formula={`${ot15} h × ${money((base + otPrem) * 1.5)}`} value={money(ot15 * (base + otPrem) * 1.5)} tone="add" />}
                  {ot20 > 0 && <DetailRow label={t("payroll.ot200Hours")} formula={`${ot20} h × ${money((base + otPrem) * 2)}`} value={money(ot20 * (base + otPrem) * 2)} tone="add" />}
                  {retNb > 0 && <DetailRow label={t("payroll.returnNbHours")} formula={`${retNb} h × ${money(base)}`} value={money(retNb * base)} tone="add" />}
                  </>}
                  {shiftPremium(pay).lines.map((l) => <DetailRow key={`shift-${l.sector}-${l.shift}`} label={l.label} formula={`${l.hours} h × ${money(l.rate)}`} value={money(l.amount)} tone="add" />)}
                  {baseOnlyH > 0 && <DetailRow label={t("payroll.baseOnlyHours")} formula={`${baseOnlyH} h × ${money(base)}`} value={money(printedPayLines({ baseOnlyHours: baseOnlyH, baseRate: base }).baseOnly)} tone="add" />}
                  {tb > 0 && <DetailRow label={t("payroll.taxableBenefits")} value={money(tb)} tone="add" />}
                  {ccq && <>
                    <DetailRow label={t("payroll.ccqVacation")} formula="13 %" value={money(ccq.vacation)} tone="add" />
                    <DetailRow label={t("payroll.ccqImposableRow")} value={money(ccq.taxableBenefit)} tone="add" />
                    <DetailRow label={t("payroll.ccqSafety")} value={money(ccq.safetyEquipment)} tone="add" />
                  </>}
                </div>

                {/* Retenues du salarié — formules */}
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("payroll.detailWithheld")}</div>
                  {e.federalTax && <DetailRow label={t("payroll.federalTax")} formula={`${money(e.federalTax.annualTaxable)}/an → ${money(e.federalTax.annualTax)} ÷ ${e.federalTax.periodsPerYear}`} value={money(e.federalTax.tax)} tone="ded" />}
                  {e.quebecTax && <DetailRow label={t("payroll.quebecTax")} formula={`${money(e.quebecTax.annualTaxable)}/an → ${money(e.quebecTax.annualTax)} ÷ ${e.quebecTax.periodsPerYear}`} value={money(e.quebecTax.tax)} tone="ded" />}
                  {e.rrq && <DetailRow label="RRQ" formula={`(${money(e.rrq.tier1.contributory)} × ${pct(e.rrq.tier1.rate)})${e.rrq.tier2?.contribution ? ` + ${money(e.rrq.tier2.contribution)}` : ""}`} value={money(rrqTotal)} tone="ded" />}
                  {e.ei && <DetailRow label={t("payroll.ei")} formula={`${money(e.ei.insurableThisPeriod)} × ${pct(e.ei.employeeRate)}`} value={money(e.ei.employee)} tone="ded" />}
                  {e.rqap && <DetailRow label="RQAP" formula={`${money(e.rqap.insurableThisPeriod)} × ${pct(e.rqap.employeeRate)}`} value={money(e.rqap.employee)} tone="ded" />}
                  {ccq && <>
                    <DetailRow label={t("payroll.ccqPensionRow")} value={money(ccq.pensionDeduction)} tone="ded" />
                    <DetailRow label={t("payroll.ccqMedicRow")} value={money(ccq.medicWithholding)} tone="ded" />
                    <DetailRow label={t("payroll.ccqUnionRow")} value={money(ccq.unionDues)} tone="ded" />
                    <DetailRow label={t("payroll.ccqPrelevementRow")} value={money(ccq.prelevementCcq)} tone="ded" />
                    <DetailRow label={t("payroll.ccqCaisseRow")} value={money(ccq.caisseEducationSyndicale)} tone="ded" />
                  </>}
                </div>

                {/* Charges de l'employeur */}
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("payroll.detailEmployer")}</div>
                  {e.fss && <DetailRow label="FSS" formula={`${money(e.fss.base)} × ${pct(e.fss.rate)}`} value={money(e.fss.contribution)} />}
                  {e.labourStandards && <DetailRow label={t("payroll.labourStandards")} formula={`${money(e.labourStandards.assessableThisPeriod)} × ${pct(e.labourStandards.rate)}`} value={money(e.labourStandards.contribution)} />}
                  {e.workforceFund?.applicable && <DetailRow label="FDRCMO" formula={`${money(e.workforceFund.base)} × ${pct(e.workforceFund.rate)}`} value={money(e.workforceFund.contribution)} />}
                  {e.cnesst && <DetailRow label="CNESST" formula={`${money(e.cnesst.base)} × ${pct(e.cnesst.rate)}`} value={money(e.cnesst.contribution)} />}
                </div>

                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer select-none">{t("payroll.detailRawJson")}</summary>
                  <pre className="mt-2 max-h-64 overflow-auto rounded bg-muted/30 p-2">{JSON.stringify(result.explanation, null, 2)}</pre>
                </details>
              </div>
            );
          })()}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        {t("payroll.ruleSetLine", { quebec: result.meta.rulesVersion.quebec, federal: result.meta.rulesVersion.federal, status: result.meta.rulesVersion.status })}
      </p>
    </div>
  );
}
