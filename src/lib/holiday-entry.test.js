import { describe, it, expect, vi } from "vitest";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
import { HOLIDAY_ENTRY_REASON, allowedIds, blockDates, holidayBlocks, holidayEntryChanges, saveHolidayEntry } from "./holiday-entry";

const rows = [
  ["2026-12-20", "Vacances"], ["2026-12-21", "Vacances"], ["2026-12-25", "Noël"], ["2026-12-26", "Vacances"], ["2027-01-01", "Jour de l'An"], ["2027-03-01", "Autre"],
].map(([holiday_date, label]) => ({ holiday_date, label }));

describe("holidayBlocks", () => {
  it("regroupe les jours consécutifs, quel que soit le libellé", () => {
    const blocks = holidayBlocks([...rows, { holiday_date: "2026-12-22", label: "Vacances" }, { holiday_date: "2026-12-23", label: "Vacances" }, { holiday_date: "2026-12-24", label: "Vacances" }], "2026-12-10");
    expect(blocks[0]).toMatchObject({ start: "2026-12-20", end: "2026-12-26", days: 7, label: "Vacances · Noël" });
    expect(blocks.at(-1).start).toBe("2027-03-01");
  });
  it("retire les périodes déjà terminées", () => {
    expect(holidayBlocks(rows, "2027-02-01").map((b) => b.start)).toEqual(["2027-03-01"]);
  });
});

describe("allowedIds", () => {
  const block = { start: "2026-12-20", end: "2026-12-22" };
  const row = (user_id, job_date, unlocked_until = null) => ({ user_id, job_date, unlocked_until });
  it("compte seulement ceux qui sont déverrouillés tous les jours", () => {
    const ids = allowedIds(block, [row("a", "2026-12-20"), row("a", "2026-12-21"), row("a", "2026-12-22"), row("b", "2026-12-20")]);
    expect([...ids]).toEqual(["a"]);
  });
  it("ignore un déverrouillage échu", () => {
    const rowsDone = blockDates(block).map((d) => row("a", d, "2026-12-01T00:00:00Z"));
    expect(allowedIds(block, rowsDone, new Date("2026-12-10T00:00:00Z")).size).toBe(0);
  });
});

describe("holidayEntryChanges / saveHolidayEntry", () => {
  const block = { start: "2026-12-20", end: "2026-12-21" };
  it("ajoute une ligne par personne et par jour, marquée", () => {
    const { upserts, removeIds } = holidayEntryChanges(block, ["a"], ["a", "b"]);
    expect(upserts).toEqual([
      { user_id: "b", job_date: "2026-12-20", unlocked_until: null, reason: HOLIDAY_ENTRY_REASON },
      { user_id: "b", job_date: "2026-12-21", unlocked_until: null, reason: HOLIDAY_ENTRY_REASON },
    ]);
    expect(removeIds).toEqual([]);
  });
  it("ne retire que les lignes marquées de ceux qu'on décoche", async () => {
    const calls = [];
    const chain = { in: (...a) => { calls.push(["in", ...a]); return chain; }, eq: (...a) => { calls.push(["eq", ...a]); return Promise.resolve({ error: null }); } };
    const client = { from: () => ({ upsert: () => Promise.resolve({ error: null }), delete: () => chain }) };
    await saveHolidayEntry(block, ["a", "b"], ["b"], client);
    expect(calls).toEqual([["in", "user_id", ["a"]], ["in", "job_date", ["2026-12-20", "2026-12-21"]], ["eq", "reason", HOLIDAY_ENTRY_REASON]]);
  });
});
