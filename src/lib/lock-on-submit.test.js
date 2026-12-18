import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const sql = readFileSync(
  new URL("../../supabase/migrations/20261218120000_0188_lock_on_submit.sql", import.meta.url),
  "utf8",
);

describe("0188 lock on submit", () => {
  it("locks a row when it becomes submitted, on insert or status change", () => {
    expect(sql).toMatch(/before insert or update of status on public\.jobs/);
    expect(sql).toMatch(/new\.status = 'submitted' and \(tg_op = 'INSERT' or old\.status is distinct from 'submitted'\)/);
    expect(sql).toMatch(/new\.locked := true/);
  });

  it("never unlocks and backfills submitted rows that are not locked", () => {
    expect(sql).not.toMatch(/locked := false/);
    expect(sql).toMatch(/update public\.jobs set locked = true where status = 'submitted' and not locked/);
  });

  it("gives the browser no right on the trigger function", () => {
    expect(sql).toMatch(/revoke all on function public\.jobs_lock_on_submit\(\) from public, anon, authenticated/);
  });
});
