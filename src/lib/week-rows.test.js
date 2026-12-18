// The week overview lists everyone who worked that week, even an account paused since (departure during the week).
import { describe, expect, it, vi } from "vitest";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
const { buildWeekRows } = await import("./week-rows");

const days = ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"];
const person = (id, extra = {}) => ({
  id, full_name: `Personne ${id}`, email: `${id}@test.invalid`, role: "employee", is_paused: false,
  show_on_boards: true, start_date: "2026-01-05", first_trip_unpaid: false, ...extra,
});
const job = (user_id, job_date) => ({
  id: `${user_id}-${job_date}`, user_id, job_date, depart: "08:00", arrivee: "08:30", fin: "16:00", status: "submitted",
  km_total: 10, km_aller: 10, km_retour: 0,
});
const build = (people, jobs) => buildWeekRows({ people, jobs, timeOff: [], days, holidays: new Set(), rounding: new Map(), weekStart: days[0] });

describe("buildWeekRows", () => {
  it("lists a paused account that worked during the week, and marks the days after its last day of work", () => {
    const rows = build(
      [person("a"), person("b", { is_paused: true, last_work_date: "2026-12-09" })],
      [job("a", "2026-12-08"), job("b", "2026-12-08"), job("b", "2026-12-09")],
    );
    const left = rows.find((row) => row.employee.id === "b");
    expect(left).toBeTruthy();
    expect(left.total).toBe(16);
    expect(left.cells.find((c) => c.date === "2026-12-09").left).toBe(false);
    expect(left.cells.find((c) => c.date === "2026-12-10").left).toBe(true);
  });

  it("still leaves out a paused account with no job that week", () => {
    const rows = build([person("a"), person("b", { is_paused: true })], [job("a", "2026-12-08")]);
    expect(rows.map((row) => row.employee.id)).toEqual(["a"]);
  });
});
