import { describe, expect, it } from "vitest";
import { lastCompletedWeekEnd, ledgerRowFor, payYearOfWeek, payYearStart, planPayrollWeek, postPayrollWeek, rowTone, weekBounds, weekEndOf } from "./payroll-week";
import { computeEmployeeWeekTalon } from "@/payroll/employee-week";

const compagnon = (id, full_name) => ({ id, full_name, role: "employee", hourly_rate: 50.79, km_rate: 0.65, apprentice_level: "compagnon", union_association: "FTQ" });
const job = (id, user_id, job_date, status = "approved") => ({ id, user_id, job_date, status, depart: "07:00", arrivee: "07:00", fin: "15:00", km_total: 20 });
const compute = (profile, jobs, opening) => computeEmployeeWeekTalon({ profile, jobs, opening, frequency: "weekly", weekDate: jobs[0].job_date });

describe("week helpers", () => {
  it("finds the CCQ week (Sunday → Saturday) and the last week that is over", () => {
    expect(weekEndOf("2026-10-14")).toBe("2026-10-17");
    expect(weekEndOf("2026-10-17")).toBe("2026-10-17");
    expect(lastCompletedWeekEnd("2026-10-14")).toBe("2026-10-10");
    expect(lastCompletedWeekEnd("2026-10-17")).toBe("2026-10-10"); // Saturday: its week is not over
    expect(lastCompletedWeekEnd("2026-10-18")).toBe("2026-10-17"); // Sunday
    expect(weekBounds("2026-10-10")).toEqual({ start: "2026-10-04", end: "2026-10-10", payDate: "2026-10-15" });
  });
});

describe("planPayrollWeek", () => {
  const profiles = [compagnon("a", "Alice"), compagnon("b", "Bruno"), compagnon("c", "Chloé"), compagnon("d", "Dan"), { id: "o", full_name: "Office", role: "admin" }];
  const jobs = [
    job("a1", "a", "2026-10-14"), job("a2", "a", "2026-10-13"),
    job("b1", "b", "2026-10-14"), job("b2", "b", "2026-10-13", "submitted"),
    job("c0", "c", "2026-10-06"), job("c1", "c", "2026-10-14"),
    job("d1", "d", "2026-10-14"),
    job("o1", "o", "2026-10-14"),
  ];
  const ledgerByUser = new Map([
    ["a", [{ user_id: "a", period_end: "2026-10-10", gross_income: 1000 }]],
    ["d", [{ user_id: "d", period_end: "2026-10-17", talon_seq: 7 }]],
  ]);
  const plan = planPayrollWeek({ weekEnd: "2026-10-17", profiles, jobs, ledgerByUser, compute });
  const state = Object.fromEntries(plan.rows.map((row) => [row.profile.id, row.state]));

  it("classifies every CCQ employee of the week; non-CCQ roles are left out (as on the DAS screen)", () => {
    expect(state).toEqual({ a: "ready", b: "pending", c: "blockedEarlier", d: "posted" });
    expect(plan.rows.find((row) => row.profile.id === "c").earlierUnposted).toEqual(["2026-10-10"]);
    expect(plan.ready.map((row) => row.profile.id)).toEqual(["a"]);
  });

  it("opens from the last posted week before this one", () => {
    expect(plan.rows.find((row) => row.profile.id === "a").opening.grossIncome).toBe(1000);
    expect(plan.rows.find((row) => row.profile.id === "a").noOpening).toBe(false);
    expect(plan.rows.find((row) => row.profile.id === "c").noOpening).toBe(true);
  });

  it("totals only posted and ready employees, from the Talon calculation", () => {
    const a = plan.rows.find((row) => row.profile.id === "a");
    const d = plan.rows.find((row) => row.profile.id === "d");
    expect(a.das).toBeCloseTo(a.talon.result.das.total, 6);
    expect(plan.totals.das).toBeCloseTo(a.das + d.das, 6);
    expect(plan.counts).toEqual({ employees: 4, posted: 1, ready: 1, stale: 1, pending: 1, blocked: 1 });
  });

  it("refuses to post behind an already posted later week", () => {
    const later = planPayrollWeek({ weekEnd: "2026-10-17", profiles: [compagnon("a", "Alice")], jobs: [job("a1", "a", "2026-10-14")], ledgerByUser: new Map([["a", [{ user_id: "a", period_end: "2026-10-24" }]]]), compute });
    expect(later.rows[0].state).toBe("blockedLater");
  });
});

describe("planPayrollWeek — re-post one employee", () => {
  const person = compagnon("a", "Personne Exemple");
  const jobs = [job("a1", "a", "2026-10-14"), job("a2", "a", "2026-10-13")];
  const opening = [{ user_id: "a", period_end: "2026-10-10", gross_income: 1000 }];
  const fresh = planPayrollWeek({ weekEnd: "2026-10-17", profiles: [person], jobs, ledgerByUser: new Map([["a", opening]]), compute });
  const postedRow = ledgerRowFor({ row: fresh.rows[0], weekEnd: "2026-10-17", weekNo: 42, talonSeq: 5 });
  const plan = (ledger, list = jobs) => planPayrollWeek({ weekEnd: "2026-10-17", profiles: [person], jobs: list, ledgerByUser: new Map([["a", ledger]]), compute }).rows[0];

  it("offers it on the last posted week, and flags nothing when the figures are unchanged", () => {
    const row = plan([...opening, postedRow]);
    expect(row.state).toBe("posted");
    expect(row.canRepost).toBe(true);
    expect(row.stale).toBe(false);
  });

  it("flags a week whose approved jobs changed since posting", () => {
    const row = plan([...opening, postedRow], [...jobs, job("a3", "a", "2026-10-15")]);
    expect(row.canRepost).toBe(true);
    expect(row.stale).toBe(true);
  });

  it("refuses it when a later week is posted (its cumulatives would be left on the old figures)", () => {
    const row = plan([...opening, postedRow, { user_id: "a", period_end: "2026-10-24" }]);
    expect(row.canRepost).toBe(false);
    expect(row.laterPosted).toBe(true);
  });

  it("never replaces a real imported stub", () => {
    const row = plan([...opening, { ...postedRow, imported_talon: { header: { source: "import" } } }]);
    expect(row.canRepost).toBe(false);
    expect(row.realStub).toBe(true);
  });
});

describe("planPayrollWeek — fixed weekly pay (owner)", () => {
  const owner = { id: "k", full_name: "Personne Alpha", role: "owner", hourly_rate: 51 };
  const taxProfiles = new Map([["k", { fixedWeeklyHours: 40, fixedPayStart: "2026-10-04", eiExempt: true }]]);
  const fixedCompute = (profile, jobs, opening) => computeEmployeeWeekTalon({ profile, jobs, opening, frequency: "weekly", weekDate: "2026-10-11", taxProfile: taxProfiles.get(profile.id) });
  const plan = (ledger = [], weekEnd = "2026-10-17", seed = null) => planPayrollWeek({
    weekEnd, profiles: [owner], jobs: [], taxProfiles, compute: fixedCompute,
    ledgerByUser: new Map([["k", ledger]]), seedByUser: seed ? new Map([["k", seed]]) : new Map(),
  });

  it("is ready without any job once the earlier fixed-pay weeks are posted, and pays 2 040 $ without EI", () => {
    const row = plan([{ user_id: "k", period_end: "2026-10-10" }]).rows[0];
    expect(row.state).toBe("ready");
    expect(row.gross).toBe(2040);
    expect(row.talon.result.employee.ei).toBe(0);
    expect(row.hours).toBe(40);
  });

  it("asks to post the earlier fixed-pay weeks first (from the start date or the opening)", () => {
    expect(plan().rows[0]).toMatchObject({ state: "blockedEarlier", earlierUnposted: ["2026-10-10"] });
    expect(plan([], "2026-10-17", { as_of_date: "2026-10-10" }).rows[0].state).toBe("ready");
  });

  it("leaves out the weeks before the start date, and an owner without fixed pay", () => {
    expect(plan([], "2026-10-03").rows).toEqual([]);
    expect(planPayrollWeek({ weekEnd: "2026-10-17", profiles: [owner], jobs: [job("k1", "k", "2026-10-14")], compute }).rows).toEqual([]);
  });
});

describe("posting", () => {
  const plan = planPayrollWeek({ weekEnd: "2026-10-17", profiles: [compagnon("a", "Alice")], jobs: [job("a1", "a", "2026-10-14")], compute });
  const row = plan.ready[0];

  it("writes Calcul's closing snapshot, talon number and kept talon", () => {
    const record = ledgerRowFor({ row, weekEnd: "2026-10-17", weekNo: 43, talonSeq: 12 });
    expect(record).toMatchObject({ user_id: "a", tax_year: 2026, period_end: "2026-10-17", period_start: "2026-10-11", talon_seq: 12 });
    expect(record.gross_income).toBeCloseTo(row.talon.result.ytdAfter.grossIncome / 100, 2);
    expect(record.imported_talon.header.source).toBe("calcul");
    expect(record.imported_talon.header.ref).toBe("D0034-0012");
    expect(ledgerRowFor({ row, weekEnd: "2026-10-17", weekNo: 43, talonSeq: 12, keepsRealStub: true }).imported_talon).toBeUndefined();
  });

  it("numbers talons in posting order and keeps a real stub already kept", async () => {
    const writes = [];
    const fake = {
      from: () => {
        const q = { filters: {} };
        const api = {
          select: () => api, eq: (k, v) => { q.filters[k] = v; return api; }, not: () => api, order: () => api, limit: () => api,
          maybeSingle: async () => (q.filters.user_id ? { data: { talon_seq: null, imported_talon: { header: { source: "import" } } } } : { data: { talon_seq: 41 } }),
          upsert: async (record) => { writes.push(record); return { error: null }; },
        };
        return api;
      },
    };
    const result = await postPayrollWeek(fake, [row], { weekEnd: "2026-10-17", weekNo: 43 });
    expect(result).toEqual({ posted: ["a"], failed: [] });
    expect(writes[0].talon_seq).toBe(42);
    expect(writes[0].imported_talon).toBeUndefined(); // the imported stub stays
  });
});

describe("week 42 and before are closed by the Dynacom cumulative", () => {
  it("never offers to post them, even with approved work and no ledger row", () => {
    const plan = planPayrollWeek({ weekEnd: "2026-10-10", profiles: [compagnon("a", "Alice")], jobs: [job("a1", "a", "2026-10-05")], compute });
    expect(plan.rows[0].state).toBe("closed");
    expect(plan.ready).toEqual([]);
    expect(planPayrollWeek({ weekEnd: "2026-10-17", profiles: [compagnon("a", "Alice")], jobs: [job("a1", "a", "2026-10-13")], compute }).rows[0].state).toBe("ready");
  });
});

describe("pay year (cumulatives restart in January)", () => {
  it("follows the pay date, the Thursday after the week", () => {
    expect(payYearOfWeek("2026-12-26")).toBe(2026); // paid Dec 31 2026
    expect(payYearOfWeek("2027-01-02")).toBe(2027); // week of Dec 27 2026, paid Jan 7 2027
    expect(payYearStart(2027)).toBe("2026-12-27");
    expect(payYearStart(2028)).toBe("2027-12-26"); // week ending Jan 1 2028, paid Jan 6
    expect(payYearOfWeek("2027-12-25")).toBe(2027); // paid Dec 30 2027
  });

  const alice = compagnon("a", "Alice");
  const ledger2026 = [{ user_id: "a", tax_year: 2026, period_end: "2026-12-26", gross_income: 90000, talon_seq: 40 }];

  it("opens the first 2027 week at zero, not on the 2026 cumulatives", () => {
    const plan = planPayrollWeek({
      weekEnd: "2027-01-02", profiles: [alice],
      jobs: [job("d1", "a", "2026-12-21"), job("j1", "a", "2026-12-29")],
      ledgerByUser: new Map([["a", ledger2026]]), compute,
    });
    const row = plan.rows[0];
    expect(row.state).toBe("ready");
    expect(row.opening.grossIncome || 0).toBe(0);
    expect(row.noOpening).toBe(false); // a new pay year legitimately starts empty
    expect(ledgerRowFor({ row, weekEnd: "2027-01-02", weekNo: 1, talonSeq: 41 }).tax_year).toBe(2027);
  });

  it("chains 2027 weeks to the 2027 ledger only", () => {
    const plan = planPayrollWeek({
      weekEnd: "2027-01-09", profiles: [alice],
      jobs: [job("j1", "a", "2026-12-29"), job("j2", "a", "2027-01-05")],
      ledgerByUser: new Map([["a", [...ledger2026, { user_id: "a", tax_year: 2027, period_end: "2027-01-02", gross_income: 1500 }]]]), compute,
    });
    expect(plan.rows[0].state).toBe("ready");
    expect(plan.rows[0].opening.grossIncome).toBe(1500);
  });

  it("asks for the first 2027 week before the second", () => {
    const plan = planPayrollWeek({
      weekEnd: "2027-01-09", profiles: [alice],
      jobs: [job("d1", "a", "2026-12-21"), job("j1", "a", "2026-12-29"), job("j2", "a", "2027-01-05")],
      ledgerByUser: new Map([["a", ledger2026]]), compute,
    });
    expect(plan.rows[0].state).toBe("blockedEarlier");
    expect(plan.rows[0].earlierUnposted).toEqual(["2027-01-02"]); // not the December 2026 week
  });
});

describe("rowTone", () => {
  it("gives each row the colour of what it asks", () => {
    const tone = (state, extra = {}) => rowTone({ state, notSubmitted: 0, stale: false, ...extra });
    expect(tone("error")).toBe("blocked");
    expect(tone("pending", { notSubmitted: 1 })).toBe("blocked");
    expect(tone("pending", { toApprove: 2 })).toBe("check");
    expect(tone("blockedEarlier")).toBe("check");
    expect(tone("blockedLater")).toBe("check");
    expect(tone("posted", { stale: true })).toBe("check");
    expect(tone("posted")).toBe("posted");
    expect(tone("ready")).toBe("ready");
    expect(tone("empty")).toBe("none");
    expect(tone("closed")).toBe("none");
  });
});
