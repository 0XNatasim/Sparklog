import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { dictionaries } from "./i18n";
import { isOtherShift, saveJobShift, SHIFT_CODES, shiftOf } from "./work-shifts";

const sql = readFileSync(new URL("../../supabase/migrations/20261227160000_0195_work_shift.sql", import.meta.url), "utf8");

describe("work schedule of a sheet", () => {
  it("is the day schedule unless a known value is stored", () => {
    expect([undefined, null, "", "X"].map(shiftOf)).toEqual(["JOUR", "JOUR", "JOUR", "JOUR"]);
    expect(SHIFT_CODES.map(isOtherShift)).toEqual([false, true, true, true, true]);
  });

  it("has a name and an explanation in both languages", () => {
    for (const lang of ["fr", "en"]) for (const code of SHIFT_CODES) {
      expect(dictionaries[lang][`shifts.${code}`]).toBeTruthy();
      expect(dictionaries[lang][`shifts.def.${code}`]).toBeTruthy();
    }
  });

  it("refuses an unknown value without calling the database", async () => {
    const from = vi.fn();
    await expect(saveJobShift({ from }, "j1", "NUIT")).rejects.toThrow("invalid_shift");
    expect(from).not.toHaveBeenCalled();
  });

  it("migration 0195: same codes as the engine, day by default, only a manager sets another", () => {
    expect(sql).toContain(`check (shift in (${SHIFT_CODES.map((c) => `'${c}'`).join(", ")}))`);
    expect(sql).toMatch(/add column if not exists shift text not null default 'JOUR'/);
    expect(sql).toMatch(/get_my_role\(\), ''\) = 'manager' then\s+return new;/);
    expect(sql).toMatch(/tg_op = 'INSERT' then\s+new\.shift := 'JOUR';\s+else\s+new\.shift := old\.shift;/);
  });
});
