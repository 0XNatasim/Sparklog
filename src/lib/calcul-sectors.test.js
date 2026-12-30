// Calcul par secteur (V2.4.441) : mêmes montants que le talon. Employé compagnon inventé ; taux = relevés publics
// de la CCQ (C3 50,79, R 47,85, D3 50,87).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../supabaseClient", () => ({ supabase: {} }));
import { setCcqWageSnapshots } from "../payroll/ccq-wages.js";
import { computeEmployeeWeekTalon } from "../payroll/employee-week.js";
import { printedPayLines } from "../payroll/earnings.js";
import { calculIcPensionPerHour, calculSectorRows, calculWeekEarnings, hasOtherSector, newSectorRow, sectorHourTotals, sortSectorRows } from "./calcul-sectors.js";
import { computeCcqBenefits } from "../payroll/ccq-benefits.js";

const PROFILE = { role: "employee", apprentice_level: "compagnon", wage_schedule: "C3", hourly_rate: 99, union_association: "FTQ" };
const SNAPS = [
  { date: "2026-06-19", sector: "C", skill: "6", rates: { C3: 50.79 } },
  { date: "2026-06-19", sector: "D", skill: "6", rates: { R: 47.85 } },
  { date: "2026-06-19", sector: "A", skill: "6", rates: { D3: 50.87 } },
];
const SUN = "2026-12-06";
const WEEK = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
let seq = 0;
const job = (job_date, fin, sector) => ({ id: `c${(seq += 1)}`, user_id: "u1", job_date, depart: "07:00", arrivee: "07:00", fin, km_total: 0, return_time_minutes: 0, status: "approved", sector });

beforeEach(() => setCcqWageSnapshots(SNAPS));
afterEach(() => setCcqWageSnapshots([]));

describe("semaine à un seul taux : Calcul inchangé", () => {
  it("sans secteur (ou tout en IC), exactement printedPayLines", () => {
    const pay = { regularHours: 40, ot150Hours: 1, ot200Hours: 2.5, returnNbHours: 0.75, baseOnlyHours: 1, baseRate: 50.79, premium: 2, ccqPremium: 0 };
    const printed = printedPayLines(pay);
    for (const p of [pay, { ...pay, sectors: null }, { ...pay, sectors: [{ sector: "IC", regularHours: 40 }] }]) {
      const w = calculWeekEarnings(p);
      expect(w.split).toBe(false);
      expect([w.regular, w.overtime, w.returnNoBenefit, w.baseOnly, w.levyWage]).toEqual([printed.regular, printed.overtime, printed.returnNoBenefit, printed.baseOnly, 50.79]);
      expect(calculSectorRows(p)).toEqual([]);
    }
  });
});

describe("semaine IC + autre secteur : même brut et mêmes avantages que le talon", () => {
  const cases = [
    ["IC + résidentiel", [...WEEK.slice(0, 4).map((d) => job(d, "15:00", "IC")), job(WEEK[4], "15:00", "RES")]],
    ["IC + samedi en génie civil (2×)", [...WEEK.map((d) => job(d, "15:00", "IC")), job("2026-12-12", "11:00", "GCV")]],
    ["IC avec temps supp. + résidentiel", [...WEEK.slice(0, 4).map((d) => job(d, "17:00", "IC")), job(WEEK[4], "17:00", "RES")]],
  ];
  for (const [name, jobs] of cases) {
    it(name, () => {
      const talon = computeEmployeeWeekTalon({ profile: { ...PROFILE, team_leader_premium: 2 }, jobs, weekDate: SUN });
      const pay = { baseRate: talon.pay.baseRate, premium: 2, ccqPremium: 0, ...sectorHourTotals(talon.pay.sectors), sectors: talon.pay.sectors };
      const w = calculWeekEarnings(pay);
      expect(w.split).toBe(true);
      expect(w.regular + w.overtime + w.returnNoBenefit).toBeCloseTo(talon.result.gross.total, 6);
      expect(w.sectorParts.length).toBe(talon.pay.sectors.filter((l) => l.sector !== "IC" && l.benefits).length);
    });
  }

  it("le 13 % sur le salaire réellement gagné (taux moyen)", () => {
    // 32 h IC à 50,79 + 8 h RES à 47,85 = 2 008,08 ; taux moyen 50,202
    const pay = { baseRate: 50.79, regularHours: 40, sectors: [{ sector: "IC", regularHours: 32 }, { sector: "RES", rate: 47.85, regularHours: 8 }] };
    const w = calculWeekEarnings(pay);
    expect(w.regular).toBeCloseTo(2008.08, 6);
    expect(w.levyWage * 40).toBeCloseTo(2008.08, 6);
  });
});

describe("avantages du secteur", () => {
  it("les heures d'un autre secteur portent les avantages publiés pour ce secteur", () => {
    const benefits = { pensionPerHour: 4.3, employerPerHour: 8.1, taxablePerHour: 3.174, safetyPerHour: 0.65 };
    const w = calculWeekEarnings({ baseRate: 50.79, sectors: [{ sector: "IC", regularHours: 32 }, { sector: "RES", rate: 47.85, regularHours: 8, ot150Hours: 1, benefits }] });
    expect(w.sectorParts).toEqual([{ hours: 9, returnHours: 0, ...benefits }]);
  });
});

describe("lignes de secteur", () => {
  it("la ligne IC prend le taux de base tapé ; un taux vide compte 0", () => {
    const rows = calculSectorRows({ baseRate: "51", sectors: [{ sector: "IC", rate: 40, regularHours: "8" }, { sector: "IND", rate: "", regularHours: 4 }] });
    expect(rows.map((r) => [r.sector, r.rate, r.regularHours])).toEqual([["IC", 51, 8], ["IND", 0, 4]]);
  });

  it("nouvelle ligne : taux et avantages de la CCQ, sinon vides (jamais devinés)", () => {
    expect(newSectorRow(PROFILE, "RES", SUN)).toMatchObject({ sector: "RES", rate: 47.85, regularHours: 0 });
    expect(newSectorRow(PROFILE, "IND", SUN)).toMatchObject({ sector: "IND", rate: "", benefits: null });
  });

  it("totaux, ordre et présence d'un autre secteur", () => {
    const rows = [{ sector: "GCV", ot200Hours: 4 }, { sector: "IC", regularHours: 32, ot150Hours: 1 }];
    expect(sectorHourTotals(rows)).toEqual({ regularHours: 32, ot150Hours: 1, ot200Hours: 4, returnNbHours: 0 });
    expect(sortSectorRows(rows).map((r) => r.sector)).toEqual(["IC", "GCV"]);
    expect(hasOtherSector(rows)).toBe(true);
    expect(hasOtherSector([{ sector: "IC" }])).toBe(false);
  });
});

describe("retraite IC de Calcul = montant publié par la CCQ, comme le talon (V2.4.442)", () => {
  beforeEach(async () => {
    const { readFileSync } = await import("node:fs");
    const fixture = JSON.parse(readFileSync(new URL("./ccq-rates-2026-12-11.fixture.json", import.meta.url), "utf8"));
    const { regularRatesByAnnex, benefitsByAnnex } = await import("./ccq-wages-load.js");
    setCcqWageSnapshots(Object.entries(fixture).map(([key, raw]) => {
      const [sector, skill] = key.split(":");
      return { date: "2026-06-19", sector, skill, rates: regularRatesByAnnex(raw), benefits: benefitsByAnnex(raw) };
    }));
  });
  const ic = (d) => job(d, "15:00", "IC");
  const calculPension = (status, level) => {
    const profile = { ...PROFILE, apprentice_level: level };
    const t = computeEmployeeWeekTalon({ profile, jobs: WEEK.map(ic), weekDate: SUN });
    const perHour = calculIcPensionPerHour({ profile, status, date: SUN, baseRate: t.pay.baseRate });
    const b = computeCcqBenefits({ hours: 40, hourlyWage: t.pay.baseRate, level: status, employeePensionRate: 0.045, ...(perHour != null ? { pensionDeductionPerHour: perHour } : {}) });
    return { perHour, calcul: b.pensionDeduction, talon: t.ccqAmounts.pensionDeduction };
  };

  it("apprenti 1 en C3 : 0,947 $/h publié (art. 27.05 3)), même retraite que le talon", () => {
    const r = calculPension("apprentice1", "apprenti_1");
    expect(r.perHour).toBe(0.947);
    expect(r.calcul).toBe(37.88);
    expect(r.calcul).toBe(r.talon);
  });

  it("chaque niveau : même retraite que le talon", () => {
    for (const [status, level] of [["apprentice2", "apprenti_2"], ["apprentice3", "apprenti_3"], ["apprentice4", "apprenti_4"], ["journeyman", "compagnon"]]) {
      const r = calculPension(status, level);
      expect(r.calcul).toBe(r.talon);
    }
  });

  it("taux tapé à la main, rôle hors CCQ ou sans relevé : la formule reste (null)", () => {
    const profile = { ...PROFILE, apprentice_level: "apprenti_1" };
    expect(calculIcPensionPerHour({ profile, status: "apprentice1", date: SUN, baseRate: 30 })).toBeNull();
    expect(calculIcPensionPerHour({ profile: { ...profile, role: "admin" }, status: "apprentice1", date: SUN, baseRate: 25.4 })).toBeNull();
    expect(calculIcPensionPerHour({ profile: null, status: "apprentice1", date: SUN, baseRate: 25.4 })).toBeNull();
    setCcqWageSnapshots([]);
    expect(calculIcPensionPerHour({ profile, status: "apprentice1", date: SUN, baseRate: 25.4 })).toBeNull();
  });
});
