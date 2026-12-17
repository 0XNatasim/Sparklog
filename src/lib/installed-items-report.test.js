import { describe, expect, it, vi } from "vitest";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));

import { buildInstalledReport, loadInstalledWeek, reportEmployees } from "./installed-items-report";

const days = ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"];
const people = [
  { id: "u1", full_name: "Personne Exemple" },
  { id: "u2", full_name: "Autre Personne", display_name: "Alpha Test" },
];
const jobs = [
  { id: "j1", user_id: "u1", job_date: "2026-12-07", ot: "123456", depart: "08:00", status: "approved" },
  { id: "j2", user_id: "u1", job_date: "2026-12-08", ot: "123457", depart: "07:30", status: "saved" },
  { id: "j3", user_id: "u2", job_date: "2026-12-07", ot: "223344", depart: "09:00", status: "submitted" },
];
let n = 0;
const item = (job, position, code, name, done, planned) => {
  const j = jobs.find((x) => x.id === job);
  n += 1;
  return { id: `i${n}`, job_id: job, user_id: j.user_id, job_date: j.job_date, position, code, name, done, planned };
};
const items = [
  item("j1", 2, "EQ000016", "Thermostat plinthe et convecteur 4000W", 7, 7),
  item("j1", 1, null, "Passerelle Hilo", 1, 1),
  item("j2", 1, "EQ000016", "Thermostat plinthe et convecteur 4000W", 3, 4),
  item("j2", 2, "EQ000040", "Thermostat plancher chauffant 3600W", 0, 1),
  item("j3", 1, "EQ000016", "Thermostat plinthe et convecteur 4000W", 2, 2),
];

describe("buildInstalledReport", () => {
  it("adds up by employee, by day, by product and by job", () => {
    const r = buildInstalledReport({ items, jobs, people, days });
    expect(r.totals.done).toBe(13);
    expect(r.totals.planned).toBe(15);
    expect(r.totals.byDay).toEqual([0, 10, 3, 0, 0, 0, 0]);
    // Shown names (display name first), sorted.
    expect(r.employees.map((e) => [e.name, e.done, e.jobCount])).toEqual([["Alpha Test", 2, 1], ["Personne Exemple", 11, 2]]);
    expect(r.employees[1].byDay).toEqual([0, 8, 3, 0, 0, 0, 0]);
    expect(r.products[0]).toMatchObject({ code: "EQ000016", done: 12, planned: 13 });
    // 0/1 is kept as a listed product.
    expect(r.products.find((p) => p.code === "EQ000040")).toMatchObject({ done: 0, planned: 1 });
    expect(r.fiches.map((f) => [f.date, f.ot, f.done])).toEqual([["2026-12-07", "223344", 2], ["2026-12-07", "123456", 8], ["2026-12-08", "123457", 3]]);
    expect(r.fiches[1].items.map((i) => i.position)).toEqual([1, 2]);
    expect(r.fiches[2].status).toBe("saved");
  });

  it("keeps one employee and one day", () => {
    const one = buildInstalledReport({ items, jobs, people, days, userId: "u1" });
    expect(one.employees).toHaveLength(1);
    expect(one.totals.done).toBe(11);
    const monday = buildInstalledReport({ items, jobs, people, days, day: "2026-12-07" });
    expect(monday.fiches.map((f) => f.jobId).sort()).toEqual(["j1", "j3"]);
    expect(monday.totals.done).toBe(10);
  });

  it("counts the missing ones of a synchronisation error (owner, 2026-12-17)", () => {
    const withSync = [...items, { id: 99, job_id: "j1", user_id: "u1", job_date: "2026-12-07", position: 9, code: "EQ000016", name: "Thermostat", done: 9, planned: 10, shortfall: "sync", missing: 1 }];
    const r = buildInstalledReport({ items: withSync, jobs, people, days });
    expect(r.totals.done).toBe(13 + 10);
    expect(r.totals.planned).toBe(15 + 10);
  });

  it("lists the employees of the week for the filter", () => {
    expect(reportEmployees(items, people).map((e) => e.name)).toEqual(["Alpha Test", "Personne Exemple"]);
  });
});

describe("loadInstalledWeek", () => {
  const query = (result) => {
    const q = { select: () => q, gte: () => q, lte: () => q, order: () => q, in: () => Promise.resolve(result), range: () => Promise.resolve(result) };
    return q;
  };
  it("returns nothing when the table is missing", async () => {
    const client = { from: () => query({ data: null, error: { code: "42P01", message: "relation job_installed_items does not exist" } }) };
    await expect(loadInstalledWeek(client, { from: days[0], to: days[6] })).resolves.toEqual({ items: [], jobs: [], people: [] });
  });
  it("reads the jobs and profiles of the rows", async () => {
    const client = { from: (table) => query({ data: table === "job_installed_items" ? items : table === "jobs" ? jobs : people, error: null }) };
    const loaded = await loadInstalledWeek(client, { from: days[0], to: days[6] });
    expect(loaded.items).toHaveLength(5);
    expect(loaded.jobs).toHaveLength(3);
    expect(loaded.people).toHaveLength(2);
  });
});
