// Travail de soir et de nuit (V2.4.471, moteur 2.14.0) : convention ICI 2025-2029, 20.06, 20.07 2), 21.01, 22.01, 22.02, 22.04.
// Personne inventée ; taux = relevés publics de la CCQ (C3 50,79 ; R 47,85).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../supabaseClient", () => ({ supabase: {} }));
import { calculatePayrollEntries, calculatePayrollEntriesFor } from "../../supabase/functions/_shared/payroll_engine.js";
import { setCcqWageSnapshots } from "./ccq-wages.js";
import { computeEmployeeWeekTalon, SHIFT_REVIEW, weekCongesIndemnity } from "./employee-week.js";
import { SHIFT_PREMIUM_RATES, shiftHoursOf, shiftPremium } from "./earnings.js";
import { calculWeekEarnings } from "@/lib/calcul-sectors";
import { buildStubModel } from "@/lib/paystub";
import { buildCalculTalon } from "@/lib/calcul-talon";
import { buildClosing } from "@/lib/payroll-closing";

const PROFILE = { id: "u1", role: "employee", apprentice_level: "compagnon", wage_schedule: "C3", union_association: "FTQ" };
const SUN = "2026-12-06", MON = "2026-12-07", TUE = "2026-12-08", WED = "2026-12-09", THU = "2026-12-10", FRI = "2026-12-11", SAT = "2026-12-12";
const WEEK = [MON, TUE, WED, THU, FRI];
let seq = 0;
const job = (job_date, depart, fin, shift, extra = {}) => ({ id: `s${String((seq += 1)).padStart(4, "0")}`, user_id: "u1", job_date, depart, arrivee: depart, fin, km_total: 0, return_time_minutes: 0, status: "approved", sector: "IC", shift, ...extra });
const split = (jobs, options) => {
  const out = { regular: 0, ot50: 0, ot100: 0, premium: 0 };
  for (const e of calculatePayrollEntries(jobs, options).values()) {
    out.regular += e.regularWorkMinutes; out.ot50 += e.overtime50Minutes; out.ot100 += e.overtime100Minutes; out.premium += e.shiftPremiumMinutes;
  }
  return out;
};
const talon = (jobs, profile = PROFILE) => computeEmployeeWeekTalon({ profile, jobs, weekDate: SUN });
const gross = (t) => t.result.gross.total;

beforeEach(() => setCcqWageSnapshots([
  { date: "2026-06-19", sector: "C", skill: "6", rates: { C3: 50.79 } },
  { date: "2026-06-19", sector: "D", skill: "6", rates: { R: 47.85, R1: 50.2 } },
]));
afterEach(() => setCcqWageSnapshots([]));

describe("heures", () => {
  it("fiche non marquée : 16 h à 24 h reste payé comme le jour, sans prime", () => {
    expect(split([job(MON, "16:00", "00:00", undefined)])).toEqual({ regular: 480, ot50: 0, ot100: 0, premium: 0 });
  });
  it("2e équipe, 5 × 8 h : 40 h normales, prime sur 40 h", () => {
    expect(split(WEEK.map((d) => job(d, "16:00", "00:00", "EQ2")))).toEqual({ regular: 2400, ot50: 0, ot100: 0, premium: 2400 });
  });
  it("le quart du vendredi qui finit le samedi reste normal", () => {
    expect(split([job(FRI, "20:00", "04:00", "EQ2")])).toMatchObject({ regular: 480, ot50: 0, ot100: 0 });
    expect(split([job(FRI, "20:00", "04:00", "DEPL")])).toMatchObject({ regular: 480, ot50: 0, ot100: 0 });
  });
  it("le même quart en deux fiches partage la même journée de 8 h", () => {
    expect(split([job(FRI, "18:00", "23:30", "EQ2"), job(SAT, "00:00", "03:30", "EQ2")])).toMatchObject({ regular: 480, ot50: 60, ot100: 0 });
  });
  it("3e équipe du mardi au samedi : 40 h normales ; la 2e équipe du samedi est en temps sup.", () => {
    expect(split([TUE, WED, THU, FRI, SAT].map((d) => job(d, "00:01", "08:01", "EQ3")))).toMatchObject({ regular: 2400, ot50: 0, ot100: 0 });
    expect(split([job(SAT, "16:00", "00:00", "EQ2")])).toMatchObject({ regular: 0, ot50: 60, ot100: 420, premium: 480 });
  });
  it("6 quarts de 8 h : au-delà de 40 h, temps sup.", () => {
    expect(split([MON, TUE, WED, THU, FRI, SAT].map((d) => job(d, "00:01", "08:01", "EQ3")))).toMatchObject({ regular: 2400, ot50: 60, ot100: 420 });
  });
  it("dimanche et férié : les heures après minuit à 2×, celles d'avant au taux simple", () => {
    expect(split([job(SUN, "22:00", "06:00", "EQ3")])).toMatchObject({ regular: 360, ot50: 0, ot100: 120 });
    expect(split([job(THU, "20:00", "04:00", "EQ2")], { holidayDates: [FRI] })).toMatchObject({ regular: 240, ot50: 0, ot100: 240 });
  });
  it("hors horaire : toute la fiche en temps sup., sans prime ni effet sur les 8 h du jour", () => {
    expect(split([job(MON, "19:00", "22:00", "HORS")])).toEqual({ regular: 0, ot50: 60, ot100: 120, premium: 0 });
    expect(split([job(MON, "02:00", "04:00", "HORS"), job(MON, "13:00", "21:00", "JOUR")])).toMatchObject({ regular: 480, ot50: 60, ot100: 60 });
  });
  it("moins de 8 h de repos après du temps sup. : le temps sup. continue", () => {
    const night = [job(MON, "07:00", "15:00", "JOUR"), job(MON, "22:00", "01:00", "HORS")];
    expect(split([...night, job(TUE, "07:00", "15:00", "JOUR")])).toMatchObject({ regular: 480, ot50: 60, ot100: 600 });
    expect(split([...night, job(TUE, "09:00", "17:00", "JOUR")])).toMatchObject({ regular: 960 }); // 8 h de repos
    const rested = [job(MON, "07:00", "15:00", "JOUR"), job(MON, "23:30", "01:00", "HORS")]; // 8 h 30 de repos avant l'appel
    expect(split([...rested, job(TUE, "07:00", "15:00", "JOUR")])).toMatchObject({ regular: 960 });
  });
  it("retour : payé comme avant, sans prime", () => {
    expect(split([job(MON, "16:00", "00:00", "EQ2", { return_time_minutes: 60 })])).toMatchObject({ regular: 420, premium: 420 });
  });
  it("sous-traitant : l'horaire est sans effet", () => {
    const [entry] = calculatePayrollEntriesFor([job(MON, "19:00", "22:00", "HORS")], { role: "subcontractor_1" }).values();
    expect(entry).toMatchObject({ regularWorkMinutes: 180, shift: "JOUR", shiftPremiumMinutes: 0 });
  });
});

describe("prime", () => {
  it("taux de l'électricien lus dans les 4 conventions", () => {
    expect(SHIFT_PREMIUM_RATES).toEqual({
      IC: { EQ2: 0.12, EQ3: 0.12, DEPL: 0.1 }, IND: { EQ2: 0.15, EQ3: 0.15, DEPL: 0.1 },
      RES: { EQ2: 0.04, EQ3: 0.04, DEPL: 0.04 }, RESL: { EQ2: 0.04, EQ3: 0.04, DEPL: 0.04 }, GCV: { EQ2: 0.1, EQ3: 0.1, DEPL: 0.1 },
    });
  });
  it("2e équipe : 40 h × 6,09 $ (12 % de 50,79 $) de plus, aussi dans le 13 %", () => {
    const day = talon(WEEK.map((d) => job(d, "07:00", "15:00", "JOUR")));
    const jobs = WEEK.map((d) => job(d, "16:00", "00:00", "EQ2"));
    const evening = talon(jobs);
    expect(gross(evening) - gross(day)).toBeCloseTo(243.6, 2);
    expect(evening.ccqAmounts.vacation).toBeCloseTo((2031.6 + 243.6) * 0.13, 2);
    expect(weekCongesIndemnity({ profile: PROFILE, jobs }).total).toBeCloseTo(evening.ccqAmounts.vacation, 2);
    expect(evening.result.reviewReasons).toContain(SHIFT_REVIEW);
    expect(day.result.reviewReasons || []).not.toContain(SHIFT_REVIEW);
  });
  it("horaire déplacé : 5,08 $ ; la prime des heures sup. n'est pas majorée", () => {
    const pay = talon([job(MON, "17:00", "03:00", "DEPL")]).pay;
    expect(pay).toMatchObject({ regularHours: 8, ot150Hours: 1, ot200Hours: 1 });
    expect(shiftPremium(pay)).toMatchObject({ pay: 50.8, lines: [{ hours: 10, rate: 5.08, amount: 50.8 }] });
  });
  it("autre secteur : la prime suit le taux du secteur de la fiche", () => {
    const { pay } = talon([job(MON, "16:00", "00:00", "EQ2", { sector: "RES" }), job(TUE, "16:00", "00:00", "EQ2")]);
    expect(shiftPremium(pay).lines.map((l) => [l.sector, l.rate])).toEqual([["RES", 1.91], ["IC", 6.09]]);
  });
  it("aucune prime pour un rôle hors CCQ", () => {
    expect(talon([job(MON, "16:00", "00:00", "EQ2")], { ...PROFILE, role: "admin", hourly_rate: 40 }).pay.shifts).toBeUndefined();
  });
  it("Calcul donne le même brut que le talon", () => {
    const jobs = [job(MON, "16:00", "01:30", "EQ2"), job(TUE, "16:00", "00:00", "EQ2"), job(WED, "07:00", "15:00", "JOUR")];
    const t = talon(jobs);
    const calcul = calculWeekEarnings({ ...t.pay, shifts: shiftHoursOf(calculatePayrollEntriesFor(jobs, PROFILE)) });
    expect(calcul.regular + calcul.overtime + calcul.returnNoBenefit).toBeCloseTo(gross(t), 2);
  });
  it("le talon imprimé et celui de Calcul portent la ligne de prime", () => {
    const t = talon(WEEK.map((d) => job(d, "16:00", "00:00", "EQ2")));
    const label = "Prime d'équipe (2e équipe) 12 %";
    const stub = buildStubModel({ employee: PROFILE, result: t.result, ccq: t.ccqAmounts, reimb: t.reimb, pay: t.pay, ytd: {} });
    expect(stub.gains.find((l) => l.label === label)?.montant).toBeCloseTo(243.6, 2);
    const closing = buildClosing({ opening: {}, result: t.result, ccq: t.ccqAmounts, reimb: t.reimb, pay: t.pay });
    const calcul = buildCalculTalon({ closing, result: t.result, ccq: t.ccqAmounts, reimb: t.reimb, pay: t.pay });
    expect(calcul.transactions.find((l) => l.description === label)?.montant).toBe(243.6);
  });
});
