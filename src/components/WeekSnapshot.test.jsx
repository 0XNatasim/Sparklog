// @vitest-environment jsdom
// « Cette semaine » / « Semaine passée »: the squares show the time entered, to the minute, and the km of the
// day; under the weekly total, what is paid after the 15-minute rounding, the week's difference and the counter.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { dictionaries } from "@/lib/i18n";
import { createFakeSupabase } from "@/test/fake-supabase";

const state = vi.hoisted(() => ({ fake: null }));
vi.mock("@/supabaseClient", () => ({ get supabase() { return state.fake.client; } }));
vi.mock("../supabaseClient", () => ({ get supabase() { return state.fake.client; } }));
vi.mock("@/lib/company-holidays", () => ({ useHolidayDates: () => [] }));

// The employee card is the real EmployeesPanel (tested apart): here a stand-in shows what it was given.
vi.mock("@/components/EmployeesPanel", () => ({ default: ({ onlyId, tabbed }) => <div data-testid="fiche">fiche {onlyId} {tabbed ? "tabbed" : ""}</div> }));

const { default: WeekSnapshot } = await import("./WeekSnapshot");

const job = (id, job_date, depart, fin, extra = {}) => ({
  id, user_id: "e1", job_date, depart, arrivee: depart, fin, status: "submitted", km_total: 12, km_aller: 12, km_retour: 0, ...extra,
});

const fr = (key) => dictionaries.fr[key];

function setup(jobs, profileExtra = {}, props = {}, fixed = []) {
  state.fake = createFakeSupabase({
    tables: {
      profiles: [{ id: "e1", full_name: "Employé Test", email: "e@test.invalid", role: "employee", is_paused: false, show_on_boards: true, start_date: "2026-01-05", first_trip_unpaid: false, ...profileExtra }],
      jobs,
      employee_time_off: [],
      employee_tax_profiles: fixed,
    },
  });
  return render(<WeekSnapshot {...props} />);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-21T16:00:00Z")); // Wednesday of the week Sunday 18 → Saturday 24 October
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("WeekSnapshot rounding", () => {
  it("shows what is paid, the week's difference and the counter under the total", async () => {
    // Mon 8h07 → 8h00 (−7, counter −7); Tue 8h07 → 7 min carried over: 487 + 7 = 494 → 8h15 (+8, counter +1).
    setup([job("a", "2026-10-19", "07:00", "15:07"), job("b", "2026-10-20", "07:00", "15:07")]);
    await screen.findByText("Employé Test");
    expect(await screen.findByText("payé 16h15 · arr. +1 · cpt +1")).toBeTruthy();
    // The squares keep the time entered, to the minute: 8h07.
    expect(screen.getAllByText("8h07").length).toBe(2);
    expect(screen.getAllByText("12 km").length).toBeGreaterThanOrEqual(2);
  });

  it("marks the paid line when a draft day is not counted", async () => {
    setup([job("a", "2026-10-19", "07:00", "15:00"), job("b", "2026-10-20", "07:00", "15:07", { status: "saved" })]);
    await screen.findByText("Employé Test");
    expect(await screen.findByText("payé 8h00* · arr. 0 · cpt 0")).toBeTruthy();
  });
});

describe("WeekSnapshot columns", () => {
  const headers = () => screen.getAllByRole("columnheader").map((th) => th.textContent);

  it("leaves Saturday and Sunday out when nobody has a day on them", async () => {
    setup([job("a", "2026-10-19", "07:00", "15:07")]);
    await screen.findByText("Employé Test");
    expect(headers()).toHaveLength(7); // employee + Monday to Friday + total
    expect(headers().join(" ")).not.toMatch(/Sat|Sun/);
  });

  it("shows a weekend day as soon as somebody has a day on it", async () => {
    setup([job("a", "2026-10-19", "07:00", "15:07"), job("b", "2026-10-24", "08:00", "12:00")]); // Saturday
    await screen.findByText("Employé Test");
    expect(headers()).toHaveLength(8);
    expect(headers().join(" ")).toMatch(/Sat 24/);
    expect(headers().join(" ")).not.toMatch(/Sun/);
  });
});

describe("WeekSnapshot week filter", () => {
  it("offers 2 weeks ahead, this week and the 12 before it", async () => {
    setup([job("a", "2026-10-19", "07:00", "15:07")]);
    await screen.findByText("Employé Test");
    const select = screen.getByLabelText(fr("live.week.pick"));
    const options = [...select.querySelectorAll("option")];
    expect(options).toHaveLength(15);
    expect(options[1].textContent).toContain(fr("live.week.next"));
    expect(options[2].textContent).toContain(fr("live.week.current"));
    expect(options[3].textContent).toContain(fr("live.week.previous"));
    expect(select.value).toBe("0");
  });

  it("opens on the week asked for and moves to an earlier one", async () => {
    setup([job("a", "2026-10-12", "07:00", "15:00")], {}, { weekOffset: -1 });
    await screen.findByText(/11 Oct → 17 Oct 2026/);
    expect(screen.getByLabelText(fr("live.week.pick")).value).toBe("-1");
    fireEvent.change(screen.getByLabelText(fr("live.week.pick")), { target: { value: "-2" } });
    await screen.findByText(/04 Oct → 10 Oct 2026/);
    fireEvent.click(screen.getByRole("button", { name: fr("live.week.later") }));
    await screen.findByText(/11 Oct → 17 Oct 2026/);
  });

  it("goes at most two weeks ahead, and can step back with the arrow", async () => {
    setup([job("a", "2026-10-19", "07:00", "15:07")]);
    await screen.findByText("Employé Test");
    expect(screen.getByRole("button", { name: fr("live.week.later") }).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: fr("live.week.later") }));
    await screen.findByText(/25 Oct → 31 Oct 2026/);
    fireEvent.click(screen.getByRole("button", { name: fr("live.week.later") }));
    await screen.findByText(/01 Nov → 07 Nov 2026/);
    expect(screen.getByRole("button", { name: fr("live.week.later") }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(fr("live.week.pick")), { target: { value: "0" } });
    await screen.findByText("Employé Test");
    fireEvent.click(screen.getByRole("button", { name: fr("live.week.earlier") }));
    await screen.findByText(/11 Oct → 17 Oct 2026/);
    expect(screen.getByRole("button", { name: fr("live.week.later") }).disabled).toBe(false);
  });
});

describe("WeekSnapshot foreman minimum", () => {
  it("flags a weekday under 8 h worked and shows the paid total with the minimum", async () => {
    // Mon 2 h, Tue 9 h: Monday is topped up to 8 h, Tuesday is left alone → paid 17 h.
    setup([job("a", "2026-10-19", "07:00", "09:00"), job("b", "2026-10-20", "07:00", "16:00")], { role: "foreman" });
    await screen.findByText("Employé Test");
    expect(screen.getAllByText(fr("live.week.foremanMin")).length).toBe(1);
    expect(screen.getByText(fr("live.week.foremanPaid").replace("{time}", "17h00"))).toBeTruthy();
  });

  it("shows nothing extra for another role", async () => {
    setup([job("a", "2026-10-19", "07:00", "09:00")]);
    await screen.findByText("Employé Test");
    expect(screen.queryByText(fr("live.week.foremanMin"))).toBeNull();
  });
});

describe("WeekSnapshot overtime proof missing", () => {
  it("outlines a saved day over 8 h that has no proof, and not one that has it", async () => {
    // Mon 9 h saved without proof → outlined; Tue 9 h saved with proof → not.
    setup([
      job("a", "2026-10-19", "06:00", "15:00", { status: "saved", overtime_evidence_captured: false }),
      job("b", "2026-10-20", "06:00", "15:00", { status: "saved", overtime_evidence_captured: true }),
    ]);
    await screen.findByText("Employé Test");
    expect(document.querySelectorAll('button[title="' + fr("live.week.proofMissingTitle") + '"]')).toHaveLength(1);
  });

  it("does not outline a submitted day", async () => {
    setup([job("a", "2026-10-19", "06:00", "15:00", { status: "submitted", overtime_evidence_captured: true })]);
    await screen.findByText("Employé Test");
    expect(document.querySelectorAll('button[title="' + fr("live.week.proofMissingTitle") + '"]')).toHaveLength(0);
  });
});

describe("WeekSnapshot overtime proof with the unpaid first trip and 4 days of 10 h", () => {
  const dayJobs = (extra) => [job("a", "2026-10-19", "06:00", "14:30", { status: "saved", arrivee: "06:45", overtime_evidence_captured: false, ...extra })];
  const outlined = () => document.querySelectorAll('button[title="' + fr("live.week.proofMissingTitle") + '"]').length;

  it("counts paid time: 8 h 30 with a 45-minute unpaid first trip is under 8 h, so not outlined", async () => {
    setup(dayJobs(), { first_trip_unpaid: true });
    await screen.findByText("Employé Test");
    expect(outlined()).toBe(0);
  });

  it("outlines the same day without that option (8 h 30 paid)", async () => {
    setup(dayJobs(), { first_trip_unpaid: false });
    await screen.findByText("Employé Test");
    expect(outlined()).toBe(1);
  });

  it("uses 10 h for « 4 jours de 10 h »: 9 h is not outlined, 11 h is", async () => {
    setup([job("a", "2026-10-19", "06:00", "15:00", { status: "saved", overtime_evidence_captured: false })], { ten_hour_days: true });
    await screen.findByText("Employé Test");
    expect(outlined()).toBe(0);
    cleanup();
    setup([job("a", "2026-10-19", "06:00", "17:00", { status: "saved", overtime_evidence_captured: false })], { ten_hour_days: true });
    await screen.findByText("Employé Test");
    expect(outlined()).toBe(1);
  });
});

describe("WeekSnapshot paid hours with the unpaid first trip", () => {
  // Départ 06:00, Arrivée 06:45, Fin 14:30: 8h30 entered, 45 min of first trip.
  const day = (extra = {}) => [job("a", "2026-10-19", "06:00", "14:30", { arrivee: "06:45", ...extra })];

  it("shows the paid hours in the square (first trip removed) with the entered total in the tooltip", async () => {
    setup(day(), { first_trip_unpaid: true });
    await screen.findByText("Employé Test");
    const cell = await screen.findByTitle(dictionaries.fr["live.week.firstTripTitle"].replace("{gross}", "8h30").replace("{minutes}", "45"));
    expect(cell.textContent).toBe("7h45");
    expect(screen.queryByText("8h30")).toBeNull();
  });

  it("keeps the entered hours without the option", async () => {
    setup(day(), { first_trip_unpaid: false });
    await screen.findByText("Employé Test");
    expect((await screen.findAllByText("8h30")).length).toBeGreaterThanOrEqual(1);
  });

  it("keeps the entered hours when the first work order is 65 km or more (first trip paid)", async () => {
    setup(day({ km_total: 70, km_aller: 70 }), { first_trip_unpaid: true });
    await screen.findByText("Employé Test");
    expect((await screen.findAllByText("8h30")).length).toBeGreaterThanOrEqual(1);
  });
});

describe("WeekSnapshot employee card", () => {
  it("opens the employee's card when the name is clicked, and « Retour » brings the table back on the same week", async () => {
    setup([job("j1", "2026-10-20", "07:00", "15:00")]);
    await screen.findAllByText("8h00");
    fireEvent.click(screen.getByRole("button", { name: "Employé Test" }));
    const card = await screen.findByTestId("fiche");
    expect(card.textContent).toContain("fiche e1 tabbed");
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: fr("live.week.backToSnapshot") }));
    await waitFor(() => expect(screen.getByRole("table")).toBeTruthy());
    expect(screen.queryByTestId("fiche")).toBeNull();
    expect(screen.getAllByText("8h00").length).toBeGreaterThan(0);
  });

  it("keeps the week chosen when coming back from a card", async () => {
    setup([job("j1", "2026-10-13", "07:00", "13:00")]);
    await screen.findByText("Employé Test");
    fireEvent.click(screen.getByLabelText(fr("live.week.earlier")));
    await waitFor(() => expect(screen.getAllByText("6h00").length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: "Employé Test" }));
    fireEvent.click(await screen.findByRole("button", { name: fr("live.week.backToSnapshot") }));
    await waitFor(() => expect(screen.getAllByText("6h00").length).toBeGreaterThan(0));
  });
});

describe("WeekSnapshot loading", () => {
  it("reads the week's jobs by pages: a week holds more than the 1000 rows one request returns", async () => {
    setup([job("a", "2026-10-19", "07:00", "15:07")]);
    await screen.findByText("Employé Test");
    const read = state.fake.calls.find((call) => call.table === "jobs" && call.op === "select");
    expect(read.filters.some(([name]) => name === "range")).toBe(true);
    expect(read.filters.some(([name]) => name === "order")).toBe(true);
  });
});

describe("WeekSnapshot reopen a day", () => {
  // Same profile as setup(); job_entry_unlocks added (the fake returns the whole table, without filters).
  function setupDay(jobs, unlocks = [], props = {}) {
    state.fake = createFakeSupabase({
      tables: {
        profiles: [{ id: "e1", full_name: "Employé Test", email: "e@test.invalid", role: "employee", is_paused: false, show_on_boards: true, start_date: "2026-01-05", first_trip_unpaid: false }],
        jobs,
        employee_time_off: [],
        job_entry_unlocks: unlocks,
      },
    });
    return render(<WeekSnapshot {...props} />);
  }
  // Monday 19 October: nothing entered, before today (Wednesday 21) → red square « — ».
  const mondaySquare = () => screen.getAllByRole("button").find((button) => button.textContent.endsWith("—"));

  it("asks what to do on a red square, and « Voir les fiches » opens the timesheets", async () => {
    const onSelectEmployee = vi.fn();
    setupDay([], [], { onSelectEmployee });
    await screen.findByText("Employé Test");
    fireEvent.click(mondaySquare());
    expect(await screen.findByText(fr("live.week.day.missing"))).toBeTruthy();
    expect(onSelectEmployee).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: fr("live.week.day.view") }));
    expect(onSelectEmployee).toHaveBeenCalledWith("e1", "2026-10-19");
  });

  it("reopens the day for the employee (one job_entry_unlocks row, no end)", async () => {
    setupDay([]);
    await screen.findByText("Employé Test");
    fireEvent.click(mondaySquare());
    fireEvent.click(await screen.findByRole("button", { name: fr("live.week.day.open") }));
    expect(await screen.findByText(fr("live.week.day.opened"))).toBeTruthy();
    const [write] = state.fake.writes("job_entry_unlocks");
    expect(write.op).toBe("upsert");
    expect(write.payload).toEqual({ user_id: "e1", job_date: "2026-10-19", unlocked_until: null });
    expect(screen.getByText(fr("live.week.day.alreadyOpen"))).toBeTruthy();
    expect(screen.getByRole("button", { name: fr("live.week.day.close") })).toBeTruthy();
  });

  it("asks on an orange square too and offers to return the jobs already submitted that day", async () => {
    setupDay([
      job("s", "2026-10-19", "07:00", "11:00", { status: "saved" }),
      job("t", "2026-10-19", "11:30", "15:00", { status: "submitted", updated_at: "2026-10-19T20:00:00Z" }),
    ]);
    await screen.findByText("Employé Test");
    fireEvent.click(screen.getAllByText("7h30")[0].closest("button"));
    expect(await screen.findByText(fr("live.week.day.notSubmitted").replace("{count}", "2"))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: fr("live.week.day.open") }));
    const returnButton = await screen.findByRole("button", { name: /Retourner les/ });
    fireEvent.click(returnButton);
    await waitFor(() => expect(state.fake.rpcCalls("return_job_for_correction").length).toBeGreaterThan(0));
    expect(state.fake.rpcCalls("return_job_for_correction").some((call) => call.args.p_job_id === "t")).toBe(true);
  });

  it("marks a day already reopened and closes it again", async () => {
    setupDay([], [{ id: "u1", user_id: "e1", job_date: "2026-10-19", unlocked_until: null }]);
    await screen.findByText("Employé Test");
    await waitFor(() => expect(screen.getAllByText(fr("live.week.day.openMark")).length).toBe(1));
    fireEvent.click(mondaySquare());
    expect(await screen.findByText(fr("live.week.day.alreadyOpen"))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: fr("live.week.day.close") }));
    expect(await screen.findByText(fr("live.week.day.closed"))).toBeTruthy();
    expect(state.fake.writes("job_entry_unlocks")[0].op).toBe("delete");
    expect(screen.queryByText(fr("live.week.day.openMark"))).toBeNull();
  });

  it("opens the timesheets straight away on a green square", async () => {
    const onSelectEmployee = vi.fn();
    setupDay([job("a", "2026-10-19", "07:00", "15:00")], [], { onSelectEmployee });
    await screen.findByText("Employé Test");
    fireEvent.click(screen.getAllByRole("button").find((button) => button.textContent.startsWith("8h00")));
    expect(onSelectEmployee).toHaveBeenCalledWith("e1", "2026-10-19");
    expect(screen.queryByText(fr("live.week.day.view"))).toBeNull();
  });
});

describe("WeekSnapshot fixed pay (hors CCQ)", () => {
  it("shows the fixed hours on Monday → Friday and under the total, even without a job", async () => {
    setup([], { role: "foreman" }, {}, [{ user_id: "e1", fixed_weekly_hours: 40, fixed_pay_start: "2026-10-18", fixed_pay_end: "2026-10-24" }]);
    await screen.findByText("Employé Test");
    expect(await screen.findAllByText("Admin 8h00")).toHaveLength(5);
    expect(screen.getByText(fr("live.week.fixedPaid").replace("{time}", "40h00"))).toBeTruthy();
  });

  it("shows nothing outside the fixed-pay period", async () => {
    setup([job("a", "2026-10-19", "07:00", "15:00")], {}, {}, [{ user_id: "e1", fixed_weekly_hours: 40, fixed_pay_start: "2026-12-20", fixed_pay_end: "2027-01-02" }]);
    await screen.findByText("Employé Test");
    expect(screen.queryByText("Admin 8h00")).toBeNull();
  });
});
