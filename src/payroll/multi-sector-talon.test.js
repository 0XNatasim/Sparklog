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
