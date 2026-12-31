// Règles du résidentiel (étape 5, V2.4.467) : convention 2025-2029, art. 18.02, 18.05 3), 19.02, 22.08.
// Personnes inventées ; taux = relevés publics de la CCQ du 2026-12-11 (C3 50,79 ; R 47,85 ; R1 50,20).
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../supabaseClient", () => ({ supabase: {} }));
import { calculatePayrollEntries, isMealEligible } from "../../supabase/functions/_shared/payroll_engine.js";
import { setCcqWageSnapshots } from "./ccq-wages.js";
import { computeEmployeeWeekTalon, weekCongesIndemnity } from "./employee-week.js";
import { computeSectorPay, sectorMinutes, sectorRateOn } from "./multi-sector.js";
import { residentialPremium } from "./earnings.js";
import { unionDuesWageOf } from "./ccq-benefits.js";
import { calculWeekEarnings } from "@/lib/calcul-sectors";
import { buildCcqWeeklyRecords } from "@/lib/ccq-export";
import { buildClosing } from "@/lib/payroll-closing";
import { buildStubModel } from "@/lib/paystub";
import { buildCalculTalon } from "@/lib/calcul-talon";
import { mealAmountFor, mealDecision, mealThresholdKey } from "@/lib/meal-eligibility";

const PROFILE = { id: "u1", role: "employee", apprentice_level: "compagnon", wage_schedule: "C3", hourly_rate: 99, union_association: "FTQ" };
const SUN = "2026-12-06", MON = "2026-12-07", TUE = "2026-12-08", WED = "2026-12-09", THU = "2026-12-10", FRI = "2026-12-11", SAT = "2026-12-12";
const WEEK = [MON, TUE, WED, THU, FRI];
let seq = 0;
const job = (job_date, depart, fin, sector, extra = {}) => ({ id: `r${String((seq += 1)).padStart(4, "0")}`, user_id: "u1", job_date, depart, arrivee: depart, fin, km_total: 0, return_time_minutes: 0, status: "approved", sector, ...extra });
const minutes = (jobs, options) => sectorMinutes(calculatePayrollEntries(jobs, options));
const talon = (jobs, profile = PROFILE) => computeEmployeeWeekTalon({ profile, jobs, weekDate: SUN });

beforeEach(() => setCcqWageSnapshots([
  { date: "2026-06-19", sector: "C", skill: "6", rates: { C3: 50.79 } },
  { date: "2026-06-19", sector: "D", skill: "6", rates: { R: 47.85, R1: 50.2 } },
  { date: "2026-06-19", sector: "C", skill: "2", rates: { C3: 30.47 } },
  { date: "2026-06-19", sector: "D", skill: "2", rates: { R: 28.72, R1: 30.12 } },
]));
afterEach(() => setCcqWageSnapshots([]));

describe("résidentiel léger : journée de 10 h au plus, semaine de 40 h, temps sup. à 1,5×", () => {
  it("4 jours de 10 h : 40 h au taux simple", () => {
    expect(minutes(WEEK.slice(0, 4).map((d) => job(d, "07:00", "17:00", "RES"))).RES).toEqual({ regular: 2400, ot50: 0, ot100: 0, returnNoBenefit: 0 });
  });
  it("5 jours de 10 h : les 10 h au-delà de 40 h à 1,5×", () => {
    expect(minutes(WEEK.map((d) => job(d, "07:00", "17:00", "RES"))).RES).toMatchObject({ regular: 2400, ot50: 600, ot100: 0 });
  });
  it("une journée de 11 h : la 11e heure à 1,5×", () => {
    expect(minutes([job(MON, "07:00", "18:00", "RES")]).RES).toMatchObject({ regular: 600, ot50: 60, ot100: 0 });
  });
  it("samedi et dimanche tout à 1,5×", () => {
    expect(minutes([job(SAT, "07:00", "11:00", "RES"), job(SUN, "07:00", "11:00", "RES")]).RES).toMatchObject({ regular: 0, ot50: 480, ot100: 0 });
  });
});

describe("résidentiel lourd : journée de 8 h, temps sup. à 2×, taux R1", () => {
  it("9 h par jour : 40 h simples et 5 h à 2×, sans 1re heure à 1,5×", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: WEEK.map((d) => job(d, "07:00", "16:00", "RESL")) });
    expect(pay.sectors[0]).toMatchObject({ sector: "RESL", rate: 50.2, annex: "R1", regularHours: 40, ot150Hours: 0, ot200Hours: 5 });
    expect(pay.regular).toBe(2008);
    expect(pay.overtime).toBe(502); // 5 × 100,40, le taux « Double » publié
  });
  it("samedi à 2×", () => expect(minutes([job(SAT, "07:00", "11:00", "RESL")]).RESL).toMatchObject({ regular: 0, ot50: 0, ot100: 240 }));
  it("taux R1 de l'apprenti", () => expect(sectorRateOn({ ...PROFILE, apprentice_level: "apprenti_2" }, "RESL", MON).rate).toBe(30.12));
});

describe("semaines mixtes : chaque fiche suit la limite de son secteur, 40 h pour toute la semaine", () => {
  it("lundi-jeudi 10 h léger + vendredi 8 h IC : vendredi tout en temps sup. IC", () => {
    const m = minutes([...WEEK.slice(0, 4).map((d) => job(d, "07:00", "17:00", "RES")), job(FRI, "07:00", "15:00", "IC")]);
    expect(m.RES).toMatchObject({ regular: 2400, ot50: 0 });
    expect(m.IC).toMatchObject({ regular: 0, ot50: 60, ot100: 420 });
  });
  it("même jour : 6 h IC puis 4 h léger = 10 h simples ; 6 h léger puis 4 h IC = 2 h sup. IC", () => {
    expect(minutes([job(MON, "07:00", "13:00", "IC"), job(MON, "13:00", "17:00", "RES")])).toMatchObject({ IC: { regular: 360 }, RES: { regular: 240, ot50: 0 } });
    expect(minutes([job(MON, "07:00", "13:00", "RES"), job(MON, "13:00", "17:00", "IC")])).toMatchObject({ RES: { regular: 360 }, IC: { regular: 120, ot50: 60, ot100: 60 } });
  });
  it("le retour (façon Messier) ne dépasse jamais 40 h de régulier avec le travail", () => {
    const m = minutes(WEEK.slice(0, 4).map((d) => job(d, "07:00", "17:00", "RES", { return_time_minutes: 30 })), { messierMethod: true });
    expect(m.RES).toEqual({ regular: 2400, ot50: 0, ot100: 0, returnNoBenefit: 0 }); // 38 h de travail + 2 h de retour
    const full = minutes([...WEEK.slice(0, 4).map((d) => job(d, "07:00", "17:00", "RES")), job(FRI, "07:00", "08:00", "RES", { return_time_minutes: 60 })], { messierMethod: true });
    expect(full.RES).toEqual({ regular: 2400, ot50: 0, ot100: 0, returnNoBenefit: 60 });
  });
  it("aucune semaine sans fiche résidentielle ne change : 5 jours de 10 h restent 50 h pour l'option « 4 jours de 10 h »", () => {
    expect(minutes(WEEK.map((d) => job(d, "07:00", "17:00", "IC")), { dailyRegularMinutes: 600 }).IC).toMatchObject({ regular: 3000, ot50: 0 });
  });
});

describe("prime de chef d'équipe : 5 % (léger) ou 7 % (lourd) du taux, sur chaque heure, jamais majorée", () => {
  const LEADER = { ...PROFILE, team_leader_premium: 4.06, team_leader_premium_overtime: true };
  const jobs = () => [...WEEK.slice(0, 4).map((d) => job(d, "07:00", "15:00", "IC")), job(FRI, "07:00", "18:00", "RES")];

  it("talon : 4,06 $ sur les heures IC, 2,39 $ sur les 11 h du léger", () => {
    // Travail cumulé : 32 h IC + 8 h simples + 3 h à 1,5× (plafond de 40 h).
    const t = talon(jobs(), LEADER);
    expect(t.pay.sectors.find((s) => s.sector === "RES")).toMatchObject({ regularHours: 8, ot150Hours: 3 });
    const r = residentialPremium(t.pay);
    expect(r.hours).toEqual({ regularHours: 32, ot150Hours: 0, ot200Hours: 0 });
    expect(r.lines).toEqual([{ sector: "RES", hours: 11, rate: 2.39, amount: 26.29, ccq: false }]);
    // 32×50,79 + 8×47,85 + 3×71,78 + 32×4,06 + 26,29
    expect(t.result.gross.total).toBeCloseTo(1625.28 + 382.8 + 215.34 + 129.92 + 26.29, 2);
  });

  it("lourd : 7 % de 50,20 $ = 3,51 $", () => {
    expect(residentialPremium({ premium: 4.06, regularHours: 8, sectors: [{ sector: "RESL", rate: 50.2, regularHours: 8 }] }).lines[0]).toMatchObject({ rate: 3.51, amount: 28.08 });
  });

  it("le talon imprimé, Calcul et le cumul montrent la même prime", () => {
    const t = talon(jobs(), LEADER);
    const model = buildStubModel({ result: t.result, pay: t.pay, reimb: t.reimb, ccq: t.ccqAmounts });
    expect(model.gains.find((g) => g.label === "Prime négociée à l'embauche")).toMatchObject({ unit: 32, taux: 4.06 });
    expect(model.gains.find((g) => g.label === "Prime chef d'équipe — résidentiel léger")).toMatchObject({ unit: 11, taux: 2.39, montant: 26.29 });
    const closing = buildClosing({ opening: {}, result: t.result, ccq: t.ccqAmounts, reimb: t.reimb, pay: t.pay });
    expect(closing.vacationPay).toBe(6.25); // 4 % : 129,92 → 5,20 et 26,29 → 1,05
    const calc = buildCalculTalon({ opening: {}, closing, result: t.result, ccq: t.ccqAmounts, reimb: t.reimb, pay: t.pay });
    const wage = calc.transactions.filter((x) => /Salaire|Temps et demi|Temps double|taux horaire|Prime/.test(x.description)).reduce((sum, x) => sum + x.montant, 0);
    expect(wage).toBeCloseTo(t.result.gross.total, 2);
    const w = calculWeekEarnings(t.pay);
    expect(w.regular + w.overtime).toBeCloseTo(t.result.gross.total, 2);
  });

  it("prime CCQ : comprise dans le 13 %, comme en IC", () => {
    const leader = { ...PROFILE, team_leader_premium_ccq: 4.06 };
    const list = [job(MON, "07:00", "15:00", "RES")];
    const t = talon(list, leader);
    expect(t.ccqAmounts.vacation).toBe(52.25); // (382,80 + 8 × 2,39) × 13 %
    expect(weekCongesIndemnity({ profile: leader, jobs: list }).total).toBe(52.25);
    expect(computeSectorPay({ profile: leader, jobs: list }).total).toBe(401.92);
  });

  it("personne sans prime, ou semaine sans résidentiel : aucune ligne", () => {
    expect(residentialPremium({ regularHours: 8, sectors: [{ sector: "RES", rate: 47.85, regularHours: 8 }] }).lines).toEqual([]);
    expect(residentialPremium({ premium: 4.06, regularHours: 40 })).toMatchObject({ hours: { regularHours: 40 }, lines: [], pay: 0 });
  });
});

describe("cotisation syndicale : jamais sur le taux moyen de la semaine", () => {
  const jobs = () => [job(MON, "07:00", "15:00", "RES"), job(TUE, "07:00", "15:00", "IC")];
  it("FTQ : 55 % du taux IC, même pour une semaine toute en résidentiel", () => {
    expect(talon(jobs()).ccqAmounts.unionDues).toBe(28.73); // 27,93 + 16 × 0,05
    expect(talon([job(MON, "07:00", "15:00", "RES")]).ccqAmounts.unionDues).toBe(28.33);
  });
  it("CSN et CSD : la première heure de la semaine, au taux de son secteur", () => {
    const sectors = talon(jobs()).pay.sectors;
    expect(unionDuesWageOf({ union: "csn", date: MON, icRate: 50.79, sectors })).toBe(47.85);
    expect(unionDuesWageOf({ union: "csd", date: MON, icRate: 50.79, sectors: talon([job(MON, "07:00", "15:00", "IC"), job(TUE, "07:00", "15:00", "RES")]).pay.sectors })).toBe(50.79);
    expect(unionDuesWageOf({ union: "ftq_fipoe", date: MON, icRate: 50.79, sectors })).toBe(50.79);
  });
});

describe("repas : 17 $ sur reçu à plus de 10 h de travail", () => {
  it("dû dès 10 h 05, la fin de semaine aussi ; la règle de l'IC ne change pas", () => {
    expect(isMealEligible({ jobDate: MON, dailyWorkMinutes: 600, residential: true })).toBe(false);
    expect(isMealEligible({ jobDate: MON, dailyWorkMinutes: 605, residential: true })).toBe(true);
    expect(isMealEligible({ jobDate: SAT, dailyWorkMinutes: 605, residential: true })).toBe(true);
    expect(isMealEligible({ jobDate: MON, dailyWorkMinutes: 605 })).toBe(false);
  });
  it("la dernière fiche de la journée décide", () => {
    const day = [job(MON, "13:00", "18:00", "RESL"), job(MON, "07:00", "13:00", "IC")];
    expect(mealAmountFor(day)).toBe(17);
    expect(mealDecision(day, MON, { role: "employee", ten_hour_days: true })).toEqual({ dailyWorkMinutes: 660, eligible: true });
    expect(mealThresholdKey(day)).toBe("meal.check.thresholdResidential");
    expect(mealAmountFor([job(MON, "07:00", "13:00", "RES"), job(MON, "13:00", "18:00", "IC")])).toBe(30);
  });
  it("migration 0194 : mêmes montants et mêmes seuils que l'app", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20261227030000_0194_residential_rules.sql", import.meta.url), "utf8");
    expect(sql).toMatch(/check \(amount in \(30, 17\)\)/);
    expect(sql).toMatch(/meal_eligible := daily_work_minutes > 600;/);
    expect(sql).toMatch(/daily_work_minutes >= 615;/);
  });
});

describe("rapport mensuel CCQ", () => {
  it("léger et lourd : même secteur, deux lignes (annexes R et R-1)", () => {
    const records = buildCcqWeeklyRecords([job(MON, "07:00", "17:00", "RES"), job(TUE, "07:00", "16:00", "RESL")], new Map([["u1", PROFILE]]));
    expect(records.map((r) => [r.secteurActivite, r.secteurNom, r.annexe, r.tauxHoraire, r.heuresRegulieres, r.heuresSup50, r.heuresSup100])).toEqual([
      ["D", "Résidentiel", "R", 47.85, 10, 0, 0],
      ["D", "Résidentiel", "R-1", 50.2, 8, 0, 1],
    ]);
  });
});
