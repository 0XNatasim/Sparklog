import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { weekEndingSaturday, formatAppendixCode, buildCcqWeeklyRecords, CCQ_REPORT_SECTOR_NAMES } from "./ccq-export";
import { setCcqWageSnapshots } from "../payroll/ccq-wages.js";

describe("weekEndingSaturday", () => {
  it("returns the same date for a Saturday", () => expect(weekEndingSaturday("2026-06-06")).toBe("2026-06-06"));
  it("rolls a Monday forward to the week-ending Saturday", () => expect(weekEndingSaturday("2026-06-01")).toBe("2026-06-06"));
  it("returns empty for an invalid date", () => expect(weekEndingSaturday("nope")).toBe(""));
});

describe("formatAppendixCode", () => {
  it("hyphenates C3 → C-3", () => expect(formatAppendixCode("C3")).toBe("C-3"));
  it("is idempotent", () => expect(formatAppendixCode("C-3")).toBe("C-3"));
  it("trims whitespace", () => expect(formatAppendixCode(" C6 ")).toBe("C-6"));
  it("is null-safe", () => {
    expect(formatAppendixCode("")).toBeNull();
    expect(formatAppendixCode(null)).toBeNull();
  });
});

describe("buildCcqWeeklyRecords", () => {
  const profile = { id: "u1", full_name: "Test E", nas_employee: "111222333", work_region: "08", wage_schedule: "C3", hourly_rate: 50.79, union_association: "FTQ" };
  const profiles = new Map([["u1", profile]]);
  const mkJob = (date, depart, fin) => ({ id: `${date}-${depart}`, user_id: "u1", job_date: date, depart, fin, return_time_minutes: 0, status: "approved" });

  it("pays Saturday as overtime: the week's first hour at 1.5×, the rest at 2× (convention 21.01)", () => {
    // Mon..Sat, all in the week ending 2026-06-06; 8h each = 48h total.
    const days = ["2026-06-01", "2026-06-02", "2026-06-03", "2026-06-04", "2026-06-05", "2026-06-06"];
    const jobs = days.map((d) => mkJob(d, "08:00", "16:00"));
    const [rec] = buildCcqWeeklyRecords(jobs, profiles);
    expect(rec.semaineFinissantLe).toBe("2026-06-06");
    expect(rec.heuresRegulieres).toBe(40);
    expect(rec.heuresSup50).toBe(1);
    expect(rec.heuresSup100).toBe(7);
    expect(rec.heuresTotal).toBe(48);
  });

  it("pays a statutory holiday at 2× from the first hour", () => {
    const [rec] = buildCcqWeeklyRecords([mkJob("2026-06-01", "08:00", "16:00")], profiles, { holidayDates: ["2026-06-01"] });
    expect([rec.heuresRegulieres, rec.heuresSup50, rec.heuresSup100]).toEqual([0, 0, 8]);
  });

  it("emits the corrected CCQ detail-line fields", () => {
    const [rec] = buildCcqWeeklyRecords([mkJob("2026-06-01", "08:00", "12:00")], profiles);
    expect(rec.nas).toBe("111222333");
    expect(rec.nom).toBe("Test E");
    expect(rec.codeMetier).toBe("220");
    expect(rec.secteurActivite).toBe("C");
    expect(rec.region).toBe("08");
    expect(rec.annexe).toBe("C-3");
    expect(rec.union).toBe("FTQ");
    expect(rec.tauxHoraire).toBe(50.79);
  });
});

// V2.4.440 : rapport CCQ par secteur (guide PD5277 : « déclarez séparément chaque secteur travaillé »). Employé inventé ;
// taux = relevés publics de la CCQ (C3 50,79 / apprenti 1 28,70 ; R 47,85 ; D3 50,87).
describe("buildCcqWeeklyRecords par secteur", () => {
  const SNAPS = [
    { date: "2026-06-19", sector: "C", skill: "6", rates: { C3: 50.79 } },
    { date: "2026-06-19", sector: "C", skill: "1", rates: { C3: 28.7 } },
    { date: "2026-06-19", sector: "D", skill: "6", rates: { R: 47.85 } },
    { date: "2026-06-19", sector: "A", skill: "6", rates: { D3: 50.87 } },
  ];
  beforeEach(() => setCcqWageSnapshots(SNAPS));
  afterEach(() => setCcqWageSnapshots([]));
  const profile = { id: "u1", full_name: "Personne Exemple", work_region: "08", wage_schedule: "C3", apprentice_level: "compagnon", union_association: "FTQ" };
  const profiles = new Map([["u1", profile]]);
  const WEEK = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
  const job = (date, sector, fin = "16:00") => ({ id: `${date}-${sector || "x"}`, user_id: "u1", job_date: date, depart: "08:00", fin, return_time_minutes: 0, status: "approved", sector });

  it("une semaine tout en IC (ou sans secteur) : une seule ligne, code C, comme avant", () => {
    const plain = buildCcqWeeklyRecords(WEEK.map((d) => job(d)), profiles);
    const ic = buildCcqWeeklyRecords(WEEK.map((d) => job(d, "IC")), profiles);
    expect(ic).toEqual(plain);
    expect(ic).toHaveLength(1);
    expect(ic[0]).toMatchObject({ secteurActivite: "C", secteurNom: "Institutionnel et commercial", annexe: "C-3", tauxHoraire: 50.79, heuresRegulieres: 40 });
  });

  it("IC + résidentiel : une ligne par secteur, chacune avec son annexe et son taux", () => {
    const recs = buildCcqWeeklyRecords([...WEEK.slice(0, 4).map((d) => job(d, "IC")), job(WEEK[4], "RES")], profiles);
    expect(recs).toHaveLength(2);
    expect(recs[0]).toMatchObject({ secteurActivite: "C", annexe: "C-3", tauxHoraire: 50.79, heuresRegulieres: 32, heuresTotal: 32 });
    expect(recs[1]).toMatchObject({ secteurActivite: "D", secteurNom: "Résidentiel", annexe: "R", tauxHoraire: 47.85, heuresRegulieres: 8, heuresTotal: 8 });
  });

  it("génie civil : temps supp. de la journée tout à 2× (règle du secteur du moteur)", () => {
    const recs = buildCcqWeeklyRecords([job(WEEK[0], "GCV", "18:00")], profiles);
    expect(recs[0]).toMatchObject({ secteurActivite: "A", secteurNom: "Génie civil et voirie", annexe: "D-3", tauxHoraire: 50.87, heuresRegulieres: 8, heuresSup50: 0, heuresSup100: 2 });
  });

  it("secteur sans taux connu : taux vide (jamais deviné), donc ligne incomplète", () => {
    const recs = buildCcqWeeklyRecords([job(WEEK[0], "IND")], profiles);
    expect(recs[0]).toMatchObject({ secteurActivite: "B", secteurNom: "Industriel", annexe: "B-3", tauxHoraire: null });
  });

  it("le taux suit le niveau d'apprentissage de l'employé", () => {
    const apprentice = new Map([["u1", { ...profile, apprentice_level: "apprenti_1" }]]);
    expect(buildCcqWeeklyRecords([job(WEEK[0], "IC")], apprentice)[0].tauxHoraire).toBe(28.7);
  });

  it("les noms de secteur sont ceux du guide de la CCQ", () => {
    expect(Object.values(CCQ_REPORT_SECTOR_NAMES)).toEqual(["Institutionnel et commercial", "Industriel", "Résidentiel", "Résidentiel", "Génie civil et voirie"]);
  });
});
