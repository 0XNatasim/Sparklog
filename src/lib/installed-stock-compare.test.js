import { describe, expect, it, vi } from "vitest";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));

import { buildStockComparison, employeeLists, loadStockComparison, stockComparisonTable } from "./installed-stock-compare";

const days = ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"];
const people = [
  { id: "u1", full_name: "Personne Exemple" },
  { id: "u2", full_name: "Autre Personne" },
];
let n = 0;
const inst = (user_id, job_date, code, name, done) => { n += 1; return { id: `i${n}`, user_id, job_date, code, name, done }; };
// One end-of-day list: { code: quantity }, complete when `total` = number of lines.
const list = (user_id, job_date, quantities, total = Object.keys(quantities).length) => ({
  shot: { id: `s-${user_id}-${job_date}`, user_id, job_date, slot: 1, ocr_status: "processed", list_total: total, defective_total: null, created_at: `${job_date}T22:00:00Z` },
  rows: Object.entries(quantities).map(([code, quantity]) => ({ id: `r-${user_id}-${job_date}-${code}`, user_id, job_date, slot: 1, section: "inventory", code, name: code, quantity })),
});
const lists = (...all) => ({ shots: all.map((l) => l.shot), invRows: all.flatMap((l) => l.rows) });

describe("buildStockComparison", () => {
  it("compares installs with the drop between consecutive lists", () => {
    const items = [
      inst("u1", "2026-12-07", "EQ000016", "Thermostat", 7),
      inst("u1", "2026-12-08", "EQ000016", "Thermostat", 3),
      inst("u1", "2026-12-08", "EQ000040", "Plancher", 0),
      inst("u1", "2026-12-08", null, "Passerelle Hilo", 1),
      inst("u2", "2026-12-08", "EQ000016", "Thermostat", 2),
    ];
    const r = buildStockComparison({
      items, people, days,
      ...lists(
        list("u1", "2026-12-05", { EQ000016: 20, EQ000040: 5 }),
        list("u1", "2026-12-07", { EQ000016: 13, EQ000040: 5 }),
        list("u1", "2026-12-08", { EQ000016: 9, EQ000040: 5 }),
      ),
    });
    expect(r.anyList).toBe(true);
    const u1 = r.employees.find((e) => e.userId === "u1");
    expect(u1.lists).toBe(2);
    expect(u1.intervals).toEqual([{ from: "2026-12-05", to: "2026-12-07" }, { from: "2026-12-07", to: "2026-12-08" }]);
    expect(u1.rows.find((x) => x.code === "EQ000016")).toMatchObject({ installed: 10, compared: 10, drop: 11, gap: 1, status: "gap" });
    expect(u1.rows.find((x) => x.code === "EQ000040")).toMatchObject({ installed: 0, drop: 0, gap: 0, status: "ok" });
    expect(u1.noCode).toEqual([{ name: "Passerelle Hilo", installed: 1 }]);
    // Employees with a gap first.
    expect(r.employees[0].userId).toBe("u1");
    const u2 = r.employees.find((e) => e.userId === "u2");
    expect(u2.rows[0]).toMatchObject({ code: "EQ000016", installed: 2, drop: null, gap: null, status: "noList" });
  });

  it("never compares a stock that went up, nor a quantity it cannot know", () => {
    const items = [
      inst("u1", "2026-12-08", "EQ000016", "Thermostat", 2),
      inst("u1", "2026-12-10", "EQ000040", "Plancher", 1),
    ];
    const r = buildStockComparison({
      items, people, days,
      ...lists(
        list("u1", "2026-12-07", { EQ000016: 5, EQ000040: 4 }),
        list("u1", "2026-12-08", { EQ000016: 12, EQ000040: 4 }), // restocked
        list("u1", "2026-12-10", { EQ000016: 12 }, 2), // incomplete: EQ000040 not read
      ),
    });
    const rows = r.employees[0].rows;
    expect(rows.find((x) => x.code === "EQ000016")).toMatchObject({ status: "up", gap: null });
    expect(rows.find((x) => x.code === "EQ000040")).toMatchObject({ status: "unknown", gap: null });
  });

  it("shows a drop without any install as a gap, and installs without a list after them", () => {
    const items = [
      inst("u1", "2026-12-08", "EQ000016", "Thermostat", 2),
      inst("u1", "2026-12-11", "EQ000016", "Thermostat", 4),
    ];
    const r = buildStockComparison({
      items, people, days,
      ...lists(
        list("u1", "2026-12-07", { EQ000016: 10, EQ000040: 4 }),
        list("u1", "2026-12-08", { EQ000016: 8, EQ000040: 3 }),
      ),
    });
    const rows = r.employees[0].rows;
    expect(rows.find((x) => x.code === "EQ000016")).toMatchObject({ installed: 6, compared: 2, drop: 2, gap: 0, status: "ok", uncovered: 4 });
    expect(rows.find((x) => x.code === "EQ000040")).toMatchObject({ installed: 0, drop: 1, gap: 1, status: "gap" });
  });

  it("filters one employee and says when nobody sent a list", () => {
    const items = [inst("u1", "2026-12-08", "EQ000016", "Thermostat", 2), inst("u2", "2026-12-08", "EQ000016", "Thermostat", 1)];
    const r = buildStockComparison({ items, people, days, shots: [], invRows: [], userId: "u2" });
    expect(r.employees.map((e) => e.userId)).toEqual(["u2"]);
    expect(r.anyList).toBe(false);
  });
});

describe("employeeLists", () => {
  it("skips a day still being read or with nothing read", () => {
    const a = list("u1", "2026-12-07", { EQ000016: 5 });
    const b = list("u1", "2026-12-08", {});
    const c = { ...list("u1", "2026-12-09", { EQ000016: 4 }), shot: { ...list("u1", "2026-12-09", {}).shot, ocr_status: "pending" } };
    const map = employeeLists([a.shot, b.shot, c.shot], [...a.rows, ...c.rows]);
    expect(map.get("u1").map((l) => [l.date, l.complete])).toEqual([["2026-12-07", true]]);
  });
});

describe("stockComparisonTable", () => {
  it("writes one line per employee and product", () => {
    const t = (k) => k;
    const r = buildStockComparison({ items: [inst("u1", "2026-12-08", null, "Sonde", 1)], people, days, shots: [], invRows: [] });
    const rows = stockComparisonTable(r.employees, t);
    expect(rows[0][0]).toBe("installedReport.employee");
    expect(rows[1]).toEqual(["Personne Exemple", "", "Sonde", 1, "", "", "", "stockCompare.state.noCode"]);
  });
});

describe("loadStockComparison", () => {
  const chain = (rows) => {
    const q = { select: () => q, gte: () => q, lte: () => q, in: () => q, order: () => q, range: () => Promise.resolve({ data: rows, error: null }) };
    q.then = (res) => Promise.resolve({ data: rows, error: null }).then(res);
    return q;
  };
  it("reads nothing more when no product was installed", async () => {
    const from = vi.fn(() => chain([]));
    expect(await loadStockComparison({ from }, { from: "2026-12-06", to: "2026-12-12" })).toEqual({ items: [], people: [], shots: [], invRows: [] });
    expect(from).toHaveBeenCalledTimes(1);
  });
  it("reads the lists of the same employees from two weeks before", async () => {
    const calls = [];
    const from = vi.fn((table) => {
      const rows = table === "job_installed_items" ? [inst("u1", "2026-12-08", "EQ000016", "T", 1)] : [];
      const q = chain(rows);
      const gte = q.gte;
      q.gte = (col, v) => { calls.push([table, v]); return gte(col, v); };
      return q;
    });
    await loadStockComparison({ from }, { from: "2026-12-06", to: "2026-12-12" });
    expect(calls).toContainEqual(["inventory_items", "2026-11-22"]);
    expect(calls).toContainEqual(["inventory_screenshots", "2026-11-22"]);
  });
});
