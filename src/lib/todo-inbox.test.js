import { describe, expect, it } from "vitest";
import { approvalOutcome, buildInbox, filterCounts, filterInbox, pickedWeeks, previousWeekBounds, previousWeekUnsubmitted, previousWorkday, weekSummary } from "./todo-inbox";

const job = (id, user_id, job_date, depart, fin, extra = {}) => ({ id, user_id, job_date, depart, fin, status: "submitted", ot: id, km_total: 10, ...extra });
const profiles = new Map([["a", { id: "a", full_name: "Alice" }], ["b", { id: "b", full_name: "Bruno" }]]);

describe("buildInbox", () => {
  const submittedJobs = [
    job("a1", "a", "2026-10-06", "07:00", "12:00"),
    job("a2", "a", "2026-10-06", "12:30", "17:00"),
    job("a3", "a", "2026-10-07", "07:00", "15:00"),
    job("b1", "b", "2026-10-06", "07:00", "20:30"),
    job("x", "b", "2026-10-07", "07:00", "15:00", { status: "approved" }),
  ];
  const anomalies = [{ key: "long_day:b1", type: "long_day", userId: "b", jobDate: "2026-10-06", jobIds: ["b1"], minutes: 810 }];
  const inbox = buildInbox({
    submittedJobs, profiles, anomalies,
    evidenceRows: [{ job_id: "a2", storage_path: "p.jpg" }],
    meals: [{ id: "m1", user_id: "a", job_date: "2026-10-06", amount: 30 }, { id: "m2", user_id: "b", job_date: "2026-09-29", amount: 30 }],
    parking: [{ job_id: "a3", user_id: "a", job_date: "2026-10-07", amount: 14 }],
  });

  it("groups submitted jobs into days per employee, anomalies apart", () => {
    expect(inbox.anomalyDays.map((d) => d.key)).toEqual(["b|2026-10-06"]);
    expect(inbox.employees.map((e) => e.name)).toEqual(["Alice", "Bruno"]);
    expect(inbox.employees[1].days).toEqual([]);
    expect(inbox.employees[0].days.map((d) => d.date)).toEqual(["2026-10-06", "2026-10-07"]);
    expect(inbox.employees[0].days[0].minutes).toBe(5 * 60 + 4.5 * 60);
  });

  it("attaches proof, supper and parking to their day; others are listed apart", () => {
    const [mon, tue] = inbox.employees[0].days;
    expect(mon.evidence.map((r) => r.job_id)).toEqual(["a2"]);
    expect(mon.meals.map((m) => m.id)).toEqual(["m1"]);
    expect(tue.parking.map((p) => p.job_id)).toEqual(["a3"]);
    expect(inbox.orphanClaims.map((c) => `${c.kind}:${c.id || c.job_id}`)).toEqual(["meal:m2"]);
  });

  it("groups every submitted day of an employee by CCQ week, anomaly days included", () => {
    const weekly = buildInbox({
      submittedJobs: [
        job("a1", "a", "2026-10-03", "07:00", "15:00"), // Saturday: week ending 10-03
        job("a2", "a", "2026-10-04", "07:00", "15:00"), // Sunday: next week
        job("a3", "a", "2026-10-06", "07:00", "21:00"),
        job("a4", "a", "2026-10-06", "21:30", "22:00", { status: "approved" }),
      ],
      profiles,
      anomalies: [{ key: "long_day:a3", type: "long_day", userId: "a", jobDate: "2026-10-06", jobIds: ["a3"] }],
    });
    const [alice] = weekly.employees;
    expect(alice.weeks.map((w) => [w.start, w.end, w.jobIds, w.anomalyDays])).toEqual([
      ["2026-09-27", "2026-10-03", ["a1"], 0],
      ["2026-10-04", "2026-10-10", ["a2", "a3"], 1],
    ]);
    expect(alice.weeks[1].number).toBe(42); // week 42 ends 2026-10-10
    expect(alice.days.map((d) => d.date)).toEqual(["2026-10-03", "2026-10-04"]);
  });

  it("bulk approval covers only days without anomaly, and never approved jobs", () => {
    expect(inbox.cleanJobIds.sort()).toEqual(["a1", "a2", "a3"]);
    expect(inbox.stats).toEqual({ days: 3, cleanDays: 2, anomalyDays: 1, pendingClaims: 3 });
  });
});

describe("previousWorkday", () => {
  it("skips the weekend", () => {
    expect(previousWorkday("2026-10-13")).toBe("2026-10-12"); // Tuesday → Monday
    expect(previousWorkday("2026-10-12")).toBe("2026-10-09"); // Monday → Friday
    expect(previousWorkday("2026-10-11")).toBe("2026-10-09"); // Sunday → Friday
  });

  it("skips a CCQ holiday like a weekend", () => {
    // Thanksgiving 2026-10-12 (convention ICI 19.04): Tuesday looks back to the Friday before.
    expect(previousWorkday("2026-10-13", ["2026-10-12"])).toBe("2026-10-09");
    // Construction vacation and Christmas: the first day back looks past the whole shutdown.
    const winter = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"];
    expect(previousWorkday("2027-01-04", winter)).toBe("2026-12-18");
  });
});

describe("approvalOutcome", () => {
  it("trusts the per-job results: exported or already exported are approved", () => {
    const data = { ok: true, results: [{ job_id: "a", outcome: "exported" }, { job_id: "b", outcome: "already_exported" }, { job_id: "c", outcome: "state_changed" }] };
    expect(approvalOutcome(data, ["a", "b", "c", "d"])).toEqual({ approved: ["a", "b"], stale: ["c", "d"] });
  });

  it("falls back to counts for older deployments", () => {
    expect(approvalOutcome({ ok: true, exported: 2 }, ["a", "b"])).toEqual({ approved: ["a", "b"], stale: [] });
    expect(approvalOutcome({ ok: true, exported: 1 }, ["a", "b"])).toEqual({ approved: [], stale: ["a", "b"] });
  });
});

describe("pickedWeeks", () => {
  const employees = [
    { id: "u1", name: "Personne Exemple", weeks: [{ key: "u1|2026-12-06", jobIds: ["a", "b"] }, { key: "u1|2026-12-13", jobIds: ["c"] }] },
    { id: "u2", name: "Autre Exemple", weeks: [{ key: "u2|2026-12-13", jobIds: ["d"] }] },
  ];
  it("gathers the jobs of the checked weeks only, and counts the people", () => {
    const out = pickedWeeks(employees, new Set(["u1|2026-12-13", "u2|2026-12-13"]));
    expect(out.weeks.map((w) => w.key)).toEqual(["u1|2026-12-13", "u2|2026-12-13"]);
    expect(out.jobIds).toEqual(["c", "d"]);
    expect(out.people).toBe(2);
  });
  it("drops keys that are no longer in the list", () => {
    const out = pickedWeeks(employees, new Set(["u3|2026-12-13", "u1|2026-12-06"]));
    expect(out.jobIds).toEqual(["a", "b"]);
    expect(out.people).toBe(1);
    expect(pickedWeeks(undefined, new Set(["x"])).jobIds).toEqual([]);
  });
});

describe("previousWeekUnsubmitted", () => {
  const today = "2026-12-22";
  const person = (id, full_name, extra = {}) => ({ id, full_name, role: "employee", is_paused: false, show_on_boards: true, start_date: "2026-01-05", ...extra });
  const holidays = new Set(["2026-12-20", "2026-12-21", "2026-12-22"]);
  const week = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
  const jobsOf = (user_id, dates, status = "approved") => dates.map((job_date) => ({ user_id, job_date, status }));
  const vacation = (user_id) => ({ user_id, kind: "range", start_date: "2026-12-17", end_date: "2027-01-03", start_time: null });

  it("covers the CCQ week before today's", () => {
    expect(previousWeekBounds(today)).toMatchObject({ start: "2026-12-13", end: "2026-12-19" });
    expect(previousWeekBounds("2026-12-20")).toMatchObject({ start: "2026-12-13", end: "2026-12-19" });
    expect(previousWeekBounds("2026-12-19")).toMatchObject({ start: "2026-12-06", end: "2026-12-12" });
  });

  it("lists drafts and returned jobs even when the crew was off on the last work days", () => {
    const rows = previousWeekUnsubmitted({
      today, holidays,
      people: [person("a", "Alice Exemple"), person("b", "Bruno Exemple"), person("p", "Paul Exemple", { is_paused: true })],
      jobs: [
        ...jobsOf("a", week.slice(0, 2)), ...jobsOf("a", ["2026-12-16", "2026-12-16"], "saved"), ...jobsOf("a", ["2026-12-16"], "submitted"),
        ...jobsOf("b", week.slice(0, 3)),
        ...jobsOf("p", ["2026-12-14"], "updated"),
      ],
      timeOff: [vacation("a"), vacation("b")],
    });
    expect(rows.map((r) => [r.id, r.date, r.hasJobs, r.count])).toEqual([["a", "2026-12-16", true, 2], ["p", "2026-12-14", true, 1]]);
  });

  it("lists a work day with no job, never a weekend, a day off or a day before the start date", () => {
    const rows = previousWeekUnsubmitted({
      today, holidays,
      people: [person("a", "Alice Exemple"), person("n", "Nadia Exemple", { start_date: "2026-12-16" })],
      jobs: [...jobsOf("a", ["2026-12-14", "2026-12-15"]), ...jobsOf("n", ["2026-12-16"], "submitted")],
      timeOff: [vacation("a"), vacation("n")],
    });
    expect(rows.map((r) => [r.id, r.date, r.hasJobs])).toEqual([["a", "2026-12-16", false]]);
  });
});

describe("filterInbox", () => {
  // Today: Wednesday 2026-10-21. Weeks start on Sundays 10-18 (current), 10-11 (previous), 10-04 (older).
  const today = "2026-10-21";
  const inbox = buildInbox({
    profiles,
    submittedJobs: [
      job("a1", "a", "2026-10-19", "07:00", "15:00"),
      job("a2", "a", "2026-10-13", "07:00", "15:00"),
      job("a3", "a", "2026-10-14", "07:00", "21:00"),
      job("b1", "b", "2026-10-06", "07:00", "15:00"),
    ],
    anomalies: [{ key: "x", type: "long_day", jobIds: ["a3"] }],
    meals: [{ id: "m", user_id: "b", job_date: "2026-10-06", amount: 30 }, { id: "o", user_id: "b", job_date: "2026-10-12", amount: 30 }],
  });

  it("counts the employee-weeks of each filter", () => {
    expect(filterCounts(inbox, today)).toEqual({ all: 3, current: 1, previous: 1, older: 1, alerts: 1, claims: 1 });
  });

  it("keeps whole weeks, so approving one never covers a hidden day", () => {
    const alerts = filterInbox(inbox, "alerts", today);
    expect(alerts.employees.map((e) => e.weeks.map((w) => w.jobIds))).toEqual([[["a2", "a3"]]]);
    expect(alerts.employees[0].days.map((d) => d.date)).toEqual(["2026-10-13"]);
    expect(alerts.anomalyDays.map((d) => d.date)).toEqual(["2026-10-14"]);
    expect(alerts.orphanClaims).toEqual([]);
  });

  it("limits the bulk approval to what is shown", () => {
    expect(filterInbox(inbox, "current", today).cleanJobIds).toEqual(["a1"]);
    const previous = filterInbox(inbox, "previous", today);
    expect(previous.cleanJobIds).toEqual(["a2"]);
    expect(previous.stats.cleanDays).toBe(1);
    expect(previous.orphanClaims.map((c) => c.id)).toEqual(["o"]);
    expect(filterInbox(inbox, "all", today)).toBe(inbox);
  });

  it("sums an employee-week for its line", () => {
    const week = inbox.employees[0].weeks[0];
    expect(weekSummary(week)).toEqual({ days: 2, minutes: 22 * 60, km: 20, claims: 0, alerts: 1 });
  });
});
