// Phase 3 du plan multi-secteurs : fiches d'essai de la spec (PR #520, docs/rules/ccq-electricien-4-secteurs.md §8).
// Électricien compagnon inventé ; taux = relevés publics de la CCQ du 2026-12-11 (C3 / B3 50,79, R 47,85, D3 50,87).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../supabaseClient", () => ({ supabase: {} }));
import { calculatePayrollEntries, ENGINE_VERSION } from "../../supabase/functions/_shared/payroll_engine.js";
import { setCcqWageSnapshots } from "./ccq-wages.js";
import { computeSectorPay, MULTI_SECTOR_REVIEW, sectorMinutes, sectorRateOn } from "./multi-sector.js";

const PROFILE = { role: "employee", apprentice_level: "compagnon", wage_schedule: "C3", hourly_rate: 99 };
const SNAPS = [
  { date: "2026-06-19", sector: "C", skill: "6", rates: { C3: 50.79 } },
  { date: "2026-06-19", sector: "B", skill: "6", rates: { B3: 50.79 } },
  { date: "2026-06-19", sector: "D", skill: "6", rates: { R: 47.85, R1: 50.2 } },
  { date: "2026-06-19", sector: "A", skill: "6", rates: { D3: 50.87 } },
];
// Semaine CCQ du dimanche 2026-12-06 au samedi 2026-12-12.
const SUN = "2026-12-06", MON = "2026-12-07", TUE = "2026-12-08", WED = "2026-12-09", THU = "2026-12-10", FRI = "2026-12-11", SAT = "2026-12-12";
const WEEKDAYS = [MON, TUE, WED, THU, FRI];
let seq = 0;
const job = (job_date, depart, fin, sector) => ({ id: `j${(seq += 1)}`, job_date, depart, fin, return_time_minutes: 0, sector });
const days = (dates, depart, fin, sector) => dates.map((d) => job(d, depart, fin, sector));
const hours = (pay, sector) => {
  const s = pay.sectors.find((x) => x.sector === sector);
  return s ? { reg: s.regularHours, ot150: s.ot150Hours, ot200: s.ot200Hours } : null;
};

beforeEach(() => setCcqWageSnapshots(SNAPS));
afterEach(() => setCcqWageSnapshots([]));

describe("moteur 2.12.0 et suivants : règle de temps supp. du secteur de chaque fiche", () => {
  it("version du moteur", () => expect(ENGINE_VERSION).toBe("2.14.0"));

  it("une semaine sans secteur, en IC ou avec un secteur inconnu donne exactement le même calcul qu'avant", () => {
    const base = [...days(WEEKDAYS, "07:00", "16:30"), job(SAT, "07:00", "12:00"), job(SUN, "08:00", "10:00")];
    const strip = (m) => [...m.values()].map(({ job: _j, sector: _s, ...rest }) => rest);
    const plain = strip(calculatePayrollEntries(base));
    expect(strip(calculatePayrollEntries(base.map((j) => ({ ...j, sector: "IC" }))))).toEqual(plain);
    expect(strip(calculatePayrollEntries(base.map((j) => ({ ...j, sector: "XYZ" }))))).toEqual(plain);
    expect([...calculatePayrollEntries(base).values()].every((e) => e.sector === "IC")).toBe(true);
  });
});

describe("exemple du propriétaire : dimanche en industriel, la semaine en génie civil", () => {
  it("dimanche 8 h IND à 2× (taux B3) ; lundi-vendredi 40 h GCV au taux simple D3", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: [job(SUN, "07:00", "15:00", "IND"), ...days(WEEKDAYS, "07:00", "15:00", "GCV")] });
    expect(hours(pay, "IND")).toEqual({ reg: 0, ot150: 0, ot200: 8 });
    expect(hours(pay, "GCV")).toEqual({ reg: 40, ot150: 0, ot200: 0 });
    expect(pay.sectors.find((s) => s.sector === "IND")).toMatchObject({ rate: 50.79, annex: "B3", rateSource: "snapshot" });
    expect(pay.sectors.find((s) => s.sector === "GCV")).toMatchObject({ rate: 50.87, annex: "D3" });
    // 8 × 101,58 + 40 × 50,87
    expect(pay.overtime).toBe(812.64);
    expect(pay.regular).toBe(2034.8);
    expect(pay.total).toBe(2847.44);
    expect(pay.requiresReview).toBe(true);
    expect(pay.reviewReasons).toContain(MULTI_SECTOR_REVIEW.cumul);
  });

  it("le même horaire, la semaine en GCV à 9 h : chaque heure de dépassement à 2× (pas de 1re heure à 1,5×)", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: [job(SUN, "07:00", "15:00", "IND"), ...days(WEEKDAYS, "07:00", "16:00", "GCV")] });
    expect(hours(pay, "GCV")).toEqual({ reg: 40, ot150: 0, ot200: 5 });
    expect(hours(pay, "IND")).toEqual({ reg: 0, ot150: 0, ot200: 8 });
  });
});

describe("fiches T1 à T8 de la spec (cumul inter-secteurs actif)", () => {
  it("T1 : lundi-vendredi IC 8 h + dimanche IND 8 h", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: [...days(WEEKDAYS, "07:00", "15:00", "IC"), job(SUN, "07:00", "15:00", "IND")] });
    expect(hours(pay, "IC")).toEqual({ reg: 40, ot150: 0, ot200: 0 });
    expect(hours(pay, "IND")).toEqual({ reg: 0, ot150: 0, ot200: 8 });
  });

  it("T2 : lundi-jeudi IC 8 h + vendredi IND 10 h (9e h à 1,5×, 10e à 2×, au taux B3)", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: [...days([MON, TUE, WED, THU], "07:00", "15:00", "IC"), job(FRI, "07:00", "17:00", "IND")] });
    expect(hours(pay, "IC")).toEqual({ reg: 32, ot150: 0, ot200: 0 });
    expect(hours(pay, "IND")).toEqual({ reg: 8, ot150: 1, ot200: 1 });
  });

  it("T3 : lundi IC 6 h puis IND 4 h le même jour (journée cumulée de 10 h)", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: [job(MON, "07:00", "13:00", "IC"), job(MON, "13:00", "17:00", "IND")] });
    expect(hours(pay, "IC")).toEqual({ reg: 6, ot150: 0, ot200: 0 });
    expect(hours(pay, "IND")).toEqual({ reg: 2, ot150: 1, ot200: 1 });
  });

  it("T4 : lundi-vendredi IC 9 h (1re heure supp. de la semaine à 1,5×, les autres à 2×)", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: days(WEEKDAYS, "07:00", "16:00", "IC") });
    expect(hours(pay, "IC")).toEqual({ reg: 40, ot150: 1, ot200: 4 });
    expect(pay.reviewReasons).not.toContain(MULTI_SECTOR_REVIEW.cumul);
  });

  it("T5 : lundi-vendredi IC 8 h + samedi résidentiel 6 h, tout à 1,5× au taux R", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: [...days(WEEKDAYS, "07:00", "15:00", "IC"), job(SAT, "07:00", "13:00", "RES")] });
    expect(hours(pay, "RES")).toEqual({ reg: 0, ot150: 6, ot200: 0 });
    expect(pay.sectors.find((s) => s.sector === "RES")).toMatchObject({ rate: 47.85, annex: "R" });
    expect(pay.sectors.find((s) => s.sector === "RES").lines.ot150).toBe(430.68); // 6 × 71,78 (taux demi du tableau CCQ)
    expect(pay.reviewReasons).toContain(MULTI_SECTOR_REVIEW.residential);
  });

  it("T6 (variante) : lundi-vendredi GCV 8 h + samedi IC 4 h (1 h à 1,5×, 3 h à 2×)", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: [...days(WEEKDAYS, "07:00", "15:00", "GCV"), job(SAT, "07:00", "11:00", "IC")] });
    expect(hours(pay, "IC")).toEqual({ reg: 0, ot150: 1, ot200: 3 });
  });

  it("T8 : mardi-vendredi IC 8 h + dimanche GCV 8 h à 2× (taux D3)", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: [...days([TUE, WED, THU, FRI], "07:00", "15:00", "IC"), job(SUN, "07:00", "15:00", "GCV")] });
    expect(hours(pay, "GCV")).toEqual({ reg: 0, ot150: 0, ot200: 8 });
    expect(pay.sectors.find((s) => s.sector === "GCV").lines.ot200).toBe(813.92); // 8 × 101,74
  });
});

describe("autres cas", () => {
  it("résidentiel : le dimanche aussi à 1,5× (19.02 2a)", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: [job(SUN, "07:00", "11:00", "RES")] });
    expect(hours(pay, "RES")).toEqual({ reg: 0, ot150: 4, ot200: 0 });
  });

  it("samedi en industriel : réglé comme l'IC, et marqué à confirmer", () => {
    const pay = computeSectorPay({ profile: PROFILE, jobs: [job(SAT, "07:00", "11:00", "IND")] });
    expect(hours(pay, "IND")).toEqual({ reg: 0, ot150: 1, ot200: 3 });
    expect(pay.reviewReasons).toContain(MULTI_SECTOR_REVIEW.saturdayInd);
  });

  it("taux d'un secteur introuvable : jamais deviné, raison de révision", () => {
    setCcqWageSnapshots(SNAPS.filter((s) => s.sector !== "A"));
    const pay = computeSectorPay({ profile: PROFILE, jobs: [job(MON, "07:00", "15:00", "GCV")] });
    expect(pay.sectors[0].rate).toBeNull();
    expect(pay.reviewReasons.some((r) => r.includes("secteur GCV"))).toBe(true);
  });

  it("l'IC garde l'annexe de l'employé ; un autre secteur prend l'annexe de sa règle générale", () => {
    expect(sectorRateOn(PROFILE, "IC", MON)).toMatchObject({ rate: 50.79, annex: "C3" });
    expect(sectorRateOn(PROFILE, "RES", MON)).toMatchObject({ rate: 47.85, annex: "R" });
    expect(sectorRateOn(PROFILE, "GCV", MON)).toMatchObject({ rate: 50.87, annex: "D3" });
  });

  it("sectorMinutes additionne les minutes par secteur", () => {
    const entries = calculatePayrollEntries([job(MON, "07:00", "13:00", "IC"), job(MON, "13:00", "17:00", "GCV")]);
    expect(sectorMinutes(entries)).toEqual({
      IC: { regular: 360, ot50: 0, ot100: 0, returnNoBenefit: 0 },
      GCV: { regular: 120, ot50: 0, ot100: 120, returnNoBenefit: 0 },
    });
  });
});

// Niveaux d'apprentissage : apprenti 1re à 4e période et compagnon (relevés publics de la CCQ du 2026-12-11,
// annexes de la règle générale : C3 pour l'IC, B3 industriel, R résidentiel léger, D3 génie civil).
const LEVEL_RATES = [
  { level: "apprenti_1", skill: "1", C3: 25.4, B3: 25.4, R: 23.93, D3: 25.44, halfR: 35.9, doubleB3: 50.8 },
  { level: "apprenti_2", skill: "2", C3: 30.47, B3: 30.47, R: 28.72, D3: 30.52, halfR: 43.08, doubleB3: 60.94 },
  { level: "apprenti_3", skill: "3", C3: 35.55, B3: 35.55, R: 33.5, D3: 35.61, halfR: 50.25, doubleB3: 71.1 },
  { level: "apprenti_4", skill: "4", C3: 43.17, B3: 43.17, R: 40.68, D3: 43.24, halfR: 61.02, doubleB3: 86.34 },
  { level: "compagnon", skill: "6", C3: 50.79, B3: 50.79, R: 47.85, D3: 50.87, halfR: 71.78, doubleB3: 101.58 },
];
const LEVEL_SNAPS = LEVEL_RATES.flatMap((l) => [
  { date: "2026-06-19", sector: "C", skill: l.skill, rates: { C3: l.C3 } },
  { date: "2026-06-19", sector: "B", skill: l.skill, rates: { B3: l.B3 } },
  { date: "2026-06-19", sector: "D", skill: l.skill, rates: { R: l.R } },
  { date: "2026-06-19", sector: "A", skill: l.skill, rates: { D3: l.D3 } },
]);
const r2t = (x) => Math.round(x * 100) / 100;

describe("niveaux d'apprentissage (1re, 2e, 3e, 4e période et compagnon)", () => {
  beforeEach(() => setCcqWageSnapshots(LEVEL_SNAPS));

  it.each(LEVEL_RATES)("$level : taux de chaque secteur au niveau de l'employé", (l) => {
    const p = { ...PROFILE, apprentice_level: l.level };
    expect(sectorRateOn(p, "IC", MON).rate).toBe(l.C3);
    expect(sectorRateOn(p, "IND", MON).rate).toBe(l.B3);
    expect(sectorRateOn(p, "RES", MON).rate).toBe(l.R);
    expect(sectorRateOn(p, "GCV", MON).rate).toBe(l.D3);
  });

  it.each(LEVEL_RATES)("$level : dimanche 8 h IND à 2× + lundi-vendredi 40 h GCV au taux simple", (l) => {
    const p = { ...PROFILE, apprentice_level: l.level };
    const pay = computeSectorPay({ profile: p, jobs: [job(SUN, "07:00", "15:00", "IND"), ...days(WEEKDAYS, "07:00", "15:00", "GCV")] });
    expect(hours(pay, "IND")).toEqual({ reg: 0, ot150: 0, ot200: 8 });
    expect(hours(pay, "GCV")).toEqual({ reg: 40, ot150: 0, ot200: 0 });
    // Le taux double calculé = le taux « Double » publié par la CCQ pour ce niveau.
    expect(pay.overtime).toBe(r2t(8 * l.doubleB3));
    expect(pay.regular).toBe(r2t(40 * l.D3));
    expect(pay.total).toBe(r2t(8 * l.doubleB3 + 40 * l.D3));
  });

  it.each(LEVEL_RATES)("$level : lundi-vendredi 8 h IC + samedi 6 h RES, tout le samedi à 1,5×", (l) => {
    const p = { ...PROFILE, apprentice_level: l.level };
    const pay = computeSectorPay({ profile: p, jobs: [...days(WEEKDAYS, "07:00", "15:00", "IC"), job(SAT, "07:00", "13:00", "RES")] });
    expect(hours(pay, "RES")).toEqual({ reg: 0, ot150: 6, ot200: 0 });
    // Le taux demi calculé = le taux « Demi » publié par la CCQ pour ce niveau (ex. apprenti 1 : 35,90 $).
    expect(pay.overtime).toBe(r2t(6 * l.halfR));
    expect(pay.regular).toBe(r2t(40 * l.C3));
  });

  it("apprenti 2 avec 9 h par jour en IC : 1 h à 1,5× et 4 h à 2× au taux C3 de son niveau", () => {
    const p = { ...PROFILE, apprentice_level: "apprenti_2" };
    const pay = computeSectorPay({ profile: p, jobs: days(WEEKDAYS, "07:00", "16:00", "IC") });
    expect(hours(pay, "IC")).toEqual({ reg: 40, ot150: 1, ot200: 4 });
    expect(pay.overtime).toBe(r2t(45.71 + 4 * 60.94));
  });
});
