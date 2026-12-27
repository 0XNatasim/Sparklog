// Talon d'une semaine avec une fiche hors de l'institutionnel-commercial (V2.4.421) : chaque secteur au taux CCQ de son
// secteur. Employé compagnon inventé ; taux = relevés publics de la CCQ (C3 50,79, R 47,85, D3 50,87).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../supabaseClient", () => ({ supabase: {} }));
import { setCcqWageSnapshots } from "./ccq-wages.js";
import { computeEmployeeWeekTalon, weekCongesIndemnity } from "./employee-week.js";
import { MULTI_SECTOR_REVIEW_TALON, talonSectorSplit } from "./multi-sector.js";
import { buildClosing } from "@/lib/payroll-closing";
import { buildStubModel } from "@/lib/paystub";
import { buildCalculTalon } from "@/lib/calcul-talon";

const PROFILE = { role: "employee", apprentice_level: "compagnon", wage_schedule: "C3", hourly_rate: 99, union_association: "FTQ" };
const SNAPS = [
  { date: "2026-06-19", sector: "C", skill: "6", rates: { C3: 50.79 } },
  { date: "2026-06-19", sector: "D", skill: "6", rates: { R: 47.85 } },
  { date: "2026-06-19", sector: "A", skill: "6", rates: { D3: 50.87 } },
];
const SUN = "2026-12-06";
const WEEK = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
let seq = 0;
const job = (job_date, fin, sector) => ({ id: `t${(seq += 1)}`, user_id: "u1", job_date, depart: "07:00", arrivee: "07:00", fin, km_total: 0, return_time_minutes: 0, status: "approved", sector });
const talon = (jobs, extra = {}) => computeEmployeeWeekTalon({ profile: PROFILE, jobs, weekDate: SUN, ...extra });

beforeEach(() => setCcqWageSnapshots(SNAPS));
afterEach(() => setCcqWageSnapshots([]));

describe("talon d'une semaine tout en IC : inchangé", () => {
  it("sans secteur ou en IC, le même talon au cent près, sans découpage par secteur", () => {
    const plain = talon(WEEK.map((d) => job(d, "16:00")));
    const ic = talon(WEEK.map((d) => job(d, "16:00", "IC")));
    expect(ic.pay.sectors).toBeUndefined();
    const stable = (t) => JSON.stringify({ ...t, result: { ...t.result, meta: { ...t.result.meta, generatedAt: null } } });
    expect(stable(ic)).toBe(stable(plain));
    expect(talonSectorSplit({ entries: new Map(), profile: PROFILE, date: SUN, icRate: 50.79 })).toBeNull();
  });
});

describe("talon d'une semaine IC + résidentiel", () => {
  // Lundi-jeudi 8 h IC, vendredi 8 h résidentiel : 32 × 50,79 + 8 × 47,85 = 1 625,28 + 382,80 = 2 008,08.
  const jobs = () => [...WEEK.slice(0, 4).map((d) => job(d, "15:00", "IC")), job(WEEK[4], "15:00", "RES")];

  it("chaque secteur au taux de son secteur", () => {
    const t = talon(jobs());
    expect(t.pay.sectors).toEqual([
      expect.objectContaining({ sector: "IC", rate: 50.79, regularHours: 32, ot150Hours: 0, ot200Hours: 0 }),
      expect.objectContaining({ sector: "RES", rate: 47.85, annex: "R", rateSource: "snapshot", regularHours: 8 }),
    ]);
    expect(t.result.gross.total).toBeCloseTo(2008.08, 6);
    expect(t.hours.totalHours).toBe(40);
  });

  it("le 13 % et le prélèvement sur le salaire réellement gagné dans chaque secteur", () => {
    const t = talon(jobs());
    expect(t.ccqAmounts.vacation).toBe(261.05); // 2 008,08 × 13 %
    expect(weekCongesIndemnity({ profile: PROFILE, jobs: jobs() }).total).toBe(261.05);
  });

  it("toujours à réviser, avec la raison", () => {
    const t = talon(jobs());
    expect(t.result.requiresReview).toBe(true);
    expect(t.result.reviewReasons).toContain(MULTI_SECTOR_REVIEW_TALON);
  });

  it("talon imprimé et Calcul : une ligne par secteur ; cumul « temps double » au taux de chaque secteur", () => {
    const t = talon([...WEEK.slice(0, 4).map((d) => job(d, "15:00", "IC")), job("2026-12-12", "11:00", "GCV")]);
    // samedi 4 h en génie civil : tout à 2× (22.02 1) au taux D3
    expect(t.pay.sectors.find((s) => s.sector === "GCV")).toMatchObject({ rate: 50.87, ot200Hours: 4 });
    const model = buildStubModel({ result: t.result, pay: t.pay, reimb: t.reimb, ccq: t.ccqAmounts });
    const labels = model.gains.map((g) => g.label);
    expect(labels).toContain("Salaire régulier fixe — IC");
    expect(model.gains.find((g) => g.label === "Temps double — génie civil")).toMatchObject({ unit: 4, montant: 406.96 });
    const closing = buildClosing({ opening: {}, result: t.result, ccq: t.ccqAmounts, reimb: t.reimb, pay: t.pay });
    expect(closing.doubleTime).toBe(406.96); // 4 × 101,74
    const calc = buildCalculTalon({ opening: {}, closing, result: t.result, ccq: t.ccqAmounts, reimb: t.reimb, pay: t.pay });
    expect(calc.transactions.find((x) => x.description === "Temps double — génie civil")).toMatchObject({ unite: 4, taux: 101.74, montant: 406.96 });
    expect(calc.transactions.find((x) => x.description === "Salaire régulier fixe — IC")).toMatchObject({ unite: 32, taux: 50.79, montant: 1625.28 });
  });

  it("taux introuvable pour le secteur : taux de l'IC, et le talon le dit", () => {
    setCcqWageSnapshots(SNAPS.filter((s) => s.sector !== "D"));
    const t = talon(jobs());
    expect(t.pay.sectors.find((s) => s.sector === "RES")).toMatchObject({ rate: 50.79 });
    expect(t.result.reviewReasons.some((r) => r.startsWith("Taux CCQ introuvable pour le secteur RES"))).toBe(true);
  });

  it("ajustement des heures : sur la part IC", () => {
    const t = talon(jobs(), { hourAdjustment: { regularMinutes: 60 } });
    expect(t.pay.sectors.find((s) => s.sector === "IC").regularHours).toBe(33);
    expect(t.pay.sectors.find((s) => s.sector === "RES").regularHours).toBe(8);
    expect(t.hours.regularHours).toBe(41);
  });
});

// Avantages publiés par la CCQ pour chaque secteur (V2.4.422) : relevés publics du 2026-12-11 (ccq-rates-2026-12-11.fixture.json).
describe("avantages par secteur (étape 3)", () => {
  let fixture;
  beforeEach(async () => {
    const { readFileSync } = await import("node:fs");
    fixture = JSON.parse(readFileSync(new URL("../lib/ccq-rates-2026-12-11.fixture.json", import.meta.url), "utf8"));
    const { regularRatesByAnnex, benefitsByAnnex } = await import("../lib/ccq-wages-load.js");
    setCcqWageSnapshots(Object.entries(fixture).map(([key, raw]) => {
      const [sector, skill] = key.split(":");
      return { date: "2026-06-19", sector, skill, rates: regularRatesByAnnex(raw), benefits: benefitsByAnnex(raw) };
    }));
  });

  it("lecture des avantages d'un relevé de la CCQ", async () => {
    const { benefitsByAnnex } = await import("../lib/ccq-wages-load.js");
    expect(benefitsByAnnex(fixture["D:6"]).R).toEqual({ pensionPerHour: 4.594, employerPerHour: 8.608, medicPerHour: 0.68, taxablePerHour: 3.146, safetyPerHour: 0.65 });
    expect(benefitsByAnnex(fixture["C:6"]).C3).toEqual({ pensionPerHour: 5.165, employerPerHour: 8.875, medicPerHour: 0.68, taxablePerHour: 3.377, safetyPerHour: 0.8 });
    expect(benefitsByAnnex(fixture["A:1"]).D3).toMatchObject({ pensionPerHour: 0.956, employerPerHour: 7.956 });
    expect(benefitsByAnnex(null)).toEqual({});
  });

  it("les montants codés de l'IC sont ceux que la CCQ publie (C3, compagnon et apprentis 2 à 4)", async () => {
    const { ccqBenefitsOn } = await import("./ccq-wages.js");
    const c3 = ccqBenefitsOn({ level: "compagnon", annex: "C3", date: SUN });
    expect(c3).toMatchObject({ pensionPerHour: 5.165, employerPerHour: 8.875, taxablePerHour: 3.377, safetyPerHour: 0.8 });
    expect(ccqBenefitsOn({ level: "apprenti_4", annex: "C3", date: SUN }).employerPerHour).toBe(7.955);
    expect(ccqBenefitsOn({ level: "compagnon", annex: "C3", date: "2026-01-01" })).toBeNull(); // avant tout relevé : jamais deviné
  });

  it("local 568 : l'apprenti cotise sur le taux du compagnon industriel (25,40 $ + 0,05 $/h, CCQ)", () => {
    const dues = (apprentice_level) => computeEmployeeWeekTalon({ profile: { role: "employee", apprentice_level, wage_schedule: "C3", union_association: "CPQMCI" }, jobs: WEEK.map((d) => job(d, "15:00")), opening: {}, weekDate: SUN }).ccqAmounts.unionDues;
    expect(dues("apprenti_1")).toBeCloseTo(27.4, 6);
    expect(dues("apprenti_4")).toBeCloseTo(27.4, 6);
    expect(dues("compagnon")).toBeCloseTo(35.01, 6);
  });

  // Relevés publics de la CCQ lus le 2026-12-26 et le 2026-12-27 (secteur C, annexe C3).
  it("27 décembre 2026 : retraite de l'apprenti 1 à 0,962 $/h dès cette semaine, 0,947 $/h avant", () => {
    const at = (date, pensionPerHour, taxablePerHour) => ({ date, sector: "C", skill: "1", rates: { C3: 25.4 }, benefits: { C3: { pensionPerHour, employerPerHour: 7.955, medicPerHour: 0.68, taxablePerHour, safetyPerHour: 0.8 } } });
    setCcqWageSnapshots([at("2026-12-26", 0.947, 3.377), at("2026-12-27", 0.962, 3.407)]);
    const pension = (weekDate, days) => computeEmployeeWeekTalon({ profile: { role: "employee", apprentice_level: "apprenti_1", wage_schedule: "C3", union_association: "FTQ" }, jobs: days.map((d) => job(d, "15:00")), opening: {}, weekDate }).ccqAmounts.pensionDeduction;
    expect(pension("2026-12-26", WEEK)).toBe(37.88); // 40 × 0,947
    expect(pension("2026-12-27", ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-04"])).toBe(38.48); // 40 × 0,962
    expect(pension("2027-01-03", ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08"])).toBe(38.48);
  });

  it("semaine tout en IC : avantages inchangés", () => {
    const t = talon(WEEK.map((d) => job(d, "15:00")));
    expect(t.ccqAmounts).toMatchObject({ taxableBenefit: 135.08, pensionDeduction: 206.6, employerSocialBenefit: 355, safetyEquipment: 32 });
  });

  it("IC + résidentiel : chaque heure avec les avantages de son secteur", () => {
    // 32 h IC + 8 h R (compagnon).
    const t = talon([...WEEK.slice(0, 4).map((d) => job(d, "15:00", "IC")), job(WEEK[4], "15:00", "RES")]);
    expect(t.ccqAmounts.taxableBenefit).toBe(133.23); // 32 × 3,377 + 8 × 3,146
    expect(t.ccqAmounts.pensionDeduction).toBe(202.03); // 32 × 5,165 + 8 × 4,594
    expect(t.ccqAmounts.employerSocialBenefit).toBe(352.86); // 32 × 8,875 + 8 × 8,608
    expect(t.ccqAmounts.safetyEquipment).toBe(30.8); // 32 × 0,80 + 8 × 0,65
    expect(t.ccqAmounts.vacation).toBe(261.05); // inchangé : 13 % du salaire de chaque secteur
    expect(t.ccqAmounts.medicWithholding).toBe(29.65); // 40 × 0,68 + taxe 9 % : pareil dans tous les secteurs
    expect(t.result.reviewReasons.some((r) => r.startsWith("Avantages CCQ introuvables"))).toBe(false);
  });

  it("apprenti 1 en génie civil le samedi : montants D3 de l'apprenti", () => {
    const profile = { ...PROFILE, apprentice_level: "apprenti_1" };
    const t = computeEmployeeWeekTalon({ profile, jobs: [...WEEK.slice(0, 4).map((d) => job(d, "15:00", "IC")), job("2026-12-12", "11:00", "GCV")], weekDate: SUN });
    // IC 32 h : 32 × 0,947 $/h publié (27.05 3), V2.4.423) = 30,304 ; GCV 4 h : 4 × 0,956 $/h publié = 3,824
    expect(t.ccqAmounts.pensionDeduction).toBe(34.12);
    expect(t.ccqAmounts.employerSocialBenefit).toBe(286.38); // 32 × 7,955 + 4 × 7,956
    expect(t.ccqAmounts.taxableBenefit).toBe(121.58); // 32 × 3,377 + 4 × 3,378
  });

  it("retraite de l'IC = part du salarié publiée par la CCQ, pour chaque niveau (V2.4.423)", () => {
    const week = WEEK.map((d) => job(d, "15:00"));
    const pension = (level) => computeEmployeeWeekTalon({ profile: { ...PROFILE, apprentice_level: level }, jobs: week, weekDate: SUN }).ccqAmounts.pensionDeduction;
    expect(pension("apprenti_1")).toBe(37.88); // 40 × 0,947 (plafond de 18 %, art. 27.05 3) ; 4,5 % donnait 51,66)
    expect(pension("apprenti_2")).toBe(61.96); // 40 × 1,549
    expect(pension("apprenti_3")).toBe(72.32); // 40 × 1,808
    expect(pension("apprenti_4")).toBe(87.8); // 40 × 2,195
    expect(pension("compagnon")).toBe(206.6); // 40 × 5,165 (inchangé)
  });

  it("sans relevé de la CCQ : la formule 9 % / 4,5 % reste", () => {
    setCcqWageSnapshots([{ date: "2026-06-19", sector: "C", skill: "1", rates: { C3: 25.4 } }]);
    const t = computeEmployeeWeekTalon({ profile: { ...PROFILE, apprentice_level: "apprenti_1" }, jobs: WEEK.map((d) => job(d, "15:00")), weekDate: SUN });
    expect(t.ccqAmounts.pensionDeduction).toBe(51.66); // 28,70 × 4,5 % × 40
  });

  it("avantages introuvables pour un secteur : ceux de l'IC, et le talon le dit", () => {
    setCcqWageSnapshots([
      { date: "2026-06-19", sector: "C", skill: "6", rates: { C3: 50.79 } },
      { date: "2026-06-19", sector: "D", skill: "6", rates: { R: 47.85 } },
    ]);
    const t = talon([...WEEK.slice(0, 4).map((d) => job(d, "15:00", "IC")), job(WEEK[4], "15:00", "RES")]);
    expect(t.ccqAmounts).toMatchObject({ taxableBenefit: 135.08, pensionDeduction: 206.6, safetyEquipment: 32 });
    expect(t.result.reviewReasons.some((r) => r.startsWith("Avantages CCQ introuvables pour le secteur RES"))).toBe(true);
  });
});
