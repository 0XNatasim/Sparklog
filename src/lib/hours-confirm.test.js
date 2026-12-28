import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { unseenAnomalies, seenId } from "./anomaly-seen";
import { confirmAlertHours, confirmJobHours, hoursErrorKey } from "./hours-confirm";
import { dictionaries } from "./i18n";
import { detectJobAnomalies } from "./job-anomalies";
import { calculatePayrollEntries } from "./payroll-calculations";

const sql = readFileSync(new URL("../../supabase/migrations/20261228150000_0196_confirm_hours_and_sheet_marks.sql", import.meta.url), "utf8");
const job = (id, depart, fin, extra = {}) => ({ id, user_id: "u1", job_date: "2026-12-29", status: "submitted", ot: `OT-${id}`, depart, fin, km_total: 5, ...extra });
const CONFIRMED = { hours_confirmed_at: "2026-12-29T14:00:00Z", hours_confirmed_by_name: "Personne Exemple" };
const outside = (jobs) => detectJobAnomalies(jobs).filter((a) => a.type === "out_of_hours");

describe("« Heures correctes, payer normalement »", () => {
  it("removes only this alert, only for the confirmed sheet", () => {
    expect(outside([job("a", "05:00:00", "09:00:00", CONFIRMED)])).toEqual([]);
    expect(outside([job("a", "05:00:00", "09:00:00", CONFIRMED), job("b", "17:00:00", "19:00:00")])[0].jobIds).toEqual(["b"]);
    const others = detectJobAnomalies([job("a", "05:00:00", "19:00:00", CONFIRMED)]).map((a) => a.type).sort();
    expect(others).toEqual(["long_day", "long_job", "overtime_no_evidence"]);
  });

  it("changes no paid minute", () => {
    const minutes = (extra) => { const { job: _job, ...entry } = calculatePayrollEntries([job("a", "15:00:00", "23:00:00", extra)]).get("a"); return entry; };
    expect(minutes(CONFIRMED)).toEqual(minutes({}));
  });

  it("sends the hours the manager saw, for the submitted sheets only", async () => {
    const rpc = vi.fn((_name, args) => ({ single: async () => ({ data: { id: args.p_job_id }, error: null }) }));
    const [alert] = outside([job("a", "05:00:00", "09:00:00"), job("b", "17:00:00", "19:00:00", { status: "approved" })]);
    await expect(confirmAlertHours({ rpc }, alert)).resolves.toEqual([{ id: "a" }]);
    expect(rpc.mock.calls).toEqual([["confirm_job_hours", { p_job_id: "a", p_depart: "05:00:00", p_fin: "09:00:00", p_confirm: true }]]);
  });

  it("tells a changed sheet from another failure", async () => {
    const rpc = () => ({ single: async () => ({ data: null, error: new Error("job_state_changed") }) });
    const error = await confirmJobHours({ rpc }, job("a", "05:00:00", "09:00:00")).catch((e) => e);
    expect(hoursErrorKey(error)).toBe("hoursConfirm.changed");
    expect(hoursErrorKey(new Error("x"))).toBe("hoursConfirm.failed");
  });

  it("an alert marked « J'ai vu » comes back when the hours change", () => {
    const [before] = outside([job("a", "05:00:00", "09:00:00")]);
    const after = outside([job("a", "04:00:00", "09:00:00")]);
    expect(unseenAnomalies([before], { [seenId(before)]: 1 })).toEqual([]);
    expect(unseenAnomalies(after, { [seenId(before)]: 1 })).toEqual(after);
  });

  it("has its words in both languages", () => {
    for (const lang of ["fr", "en"]) for (const key of ["button", "hint", "by", "cancel", "saved", "cancelled", "changed", "failed"]) {
      expect(dictionaries[lang][`hoursConfirm.${key}`]).toBeTruthy();
    }
  });

  it("migration 0196: managers only, cleared when the hours change, both actions logged", () => {
    expect(sql.match(/get_my_role\(\), ''\) <> 'manager' then\s+raise exception/g)).toHaveLength(2);
    expect(sql).toMatch(/\(new\.job_date, new\.depart, new\.fin\) is distinct from \(old\.job_date, old\.depart, old\.fin\)/);
    expect(sql).toMatch(/'job_hours_confirmed' else 'job_hours_unconfirmed'/);
    expect(sql).toMatch(/revoke all on function public\.confirm_job_hours\(uuid, time, time, boolean\) from public, anon/);
    expect(sql).toMatch(/revoke all on function public\.set_job_mark\(uuid, text, text\) from public, anon/);
  });
});
