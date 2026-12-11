import { describe, it, expect } from "vitest";
import { absenceHtml, absenceRows, absenceTable, absenceTotals, absenceFileName } from "./absence-export";

const t = (key, vars) => (vars ? `${key} ${JSON.stringify(vars)}` : key);
const lines = [
  { userId: "b", entries: [{ id: 2, category: "maladie", start: "2026-04-06", end: "2026-04-06", days: 0, hours: 3.5, startTime: "08:00:00", endTime: "11:30:00", note: "a < b" }] },
  { userId: "a", entries: [{ id: 1, category: "absence", start: "2026-03-02", end: "2026-03-03", days: 2, hours: 0, startTime: null, endTime: null, note: "" }] },
];
const nameOf = (id) => ({ a: "Personne Alpha", b: "Personne Beta" }[id]);

describe("absence export", () => {
  it("flattens to one row per entry, sorted by name, with the type label and the times", () => {
    const rows = absenceRows(lines, nameOf, t);
    expect(rows.map((r) => r.name)).toEqual(["Personne Alpha", "Personne Beta"]);
    expect(rows[0]).toMatchObject({ category: "timeOff.categories.absence", start: "2026-03-02", end: "2026-03-03", days: 2 });
    expect(rows[1]).toMatchObject({ times: "08:00–11:30", hours: 3.5 });
  });
  it("totals the entries, days and hours", () => {
    expect(absenceTotals(absenceRows(lines, nameOf, t))).toEqual({ entries: 2, days: 2, hours: 3.5 });
  });
  it("builds the spreadsheet with a header, the entries and a totals line (empty cell instead of 0)", () => {
    const { headers, rows } = absenceTable(absenceRows(lines, nameOf, t), t);
    expect(headers[0]).toHaveLength(8);
    expect(rows).toHaveLength(3);
    expect(rows[0].slice(5, 7)).toEqual([2, ""]);
    expect(rows[2][0]).toBe("conges.sickTotal");
  });
  it("escapes the printable page and names the file by year", () => {
    const html = absenceHtml({ rows: absenceRows(lines, nameOf, t), year: 2026, typeLabel: "Tous", t });
    expect(html).toContain("a &lt; b");
    expect(html).not.toContain("a < b");
    expect(absenceFileName(2026, "xlsx")).toBe("registre d'absences 2026.xlsx");
  });
  it("says so on an empty year", () => {
    expect(absenceHtml({ rows: [], year: 2027, typeLabel: "", t })).toContain("conges.sickEmpty");
  });
});
