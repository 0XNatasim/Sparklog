// @vitest-environment jsdom
// Paie de la semaine: a column shows each employee's rounding of the week (difference and counter at the end of
// the week), next to the hours, which are already rounded.
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { dictionaries } from "@/lib/i18n";
import { createFakeSupabase } from "@/test/fake-supabase";

const state = vi.hoisted(() => ({ fake: null }));
vi.mock("@/supabaseClient", () => ({ get supabase() { return state.fake.client; } }));
vi.mock("../../supabaseClient", () => ({ get supabase() { return state.fake.client; } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "manager" }) }));
vi.mock("../../contexts/AuthProvider", () => ({ useAuth: () => ({ role: "manager" }) }));
vi.mock("@/components/ConfirmDialog", () => ({ useConfirmDialog: () => [async () => true, null] }));
vi.mock("@/components/WeeklyReportButton", () => ({ default: () => null }));

const { default: PayrollWeek } = await import("./PayrollWeek");

const fr = (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, v), dictionaries.fr[key]);
const job = (id, job_date, depart, fin) => ({ id, user_id: "e1", job_date, depart, arrivee: depart, fin, status: "approved", km_total: 0, km_aller: 0, km_retour: 0, return_time_minutes: 0 });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-29T16:00:00Z")); // the last completed week ends Saturday 24 October
  state.fake = createFakeSupabase({
    tables: {
      profiles: [{ id: "e1", full_name: "Employé Test", role: "employee", hourly_rate: 40, apprentice_level: "compagnon", union_association: "FTQ", first_trip_unpaid: false }],
      jobs: [job("a", "2026-10-19", "07:00", "15:07"), job("b", "2026-10-20", "07:00", "15:07")],
    },
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("PayrollWeek rounding column", () => {
  it("shows the week's difference and the counter at the end of the week", async () => {
    render(<MemoryRouter><PayrollWeek /></MemoryRouter>);
    await screen.findByText("Employé Test");
    expect(screen.getAllByText(fr("payWeek.col.rounding")).length).toBeGreaterThan(0);
    // Mon 8h07 → 8h00 (−7), Tue 8h07 → 8h15 (+8): +1 for the week, counter +1.
    expect(await screen.findByText("+1 min")).toBeTruthy();
    expect(screen.getByText("compteur +1 min")).toBeTruthy();
  });
});

describe("PayrollWeek V2", () => {
  beforeEach(() => {
    state.fake = createFakeSupabase({
      tables: {
        profiles: [
          { id: "e1", full_name: "Employé Test", role: "employee", hourly_rate: 40, apprentice_level: "compagnon", union_association: "FTQ" },
          { id: "e2", full_name: "Personne Exemple", role: "employee", hourly_rate: 40, apprentice_level: "compagnon", union_association: "FTQ" },
        ],
        jobs: [job("a", "2026-10-19", "07:00", "15:00"), { ...job("b", "2026-10-20", "07:00", "15:00"), user_id: "e2", status: "saved" }],
      },
    });
  });

  it("shows the progress, filters by colour and keeps the posting button in the bottom bar", async () => {
    render(<MemoryRouter><PayrollWeek v2 /></MemoryRouter>);
    const table = await screen.findByRole("table");
    expect(screen.getByText(fr("payWeek.overview.progress", { posted: 0, total: 2 }))).toBeTruthy();
    expect(within(table).getByText("Personne Exemple")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${fr("payWeek.filter.ready")}`) }));
    expect(within(table).queryByText("Personne Exemple")).toBeNull();
    expect(within(table).getByText("Employé Test")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${fr("payWeek.filter.blocked")}`) }));
    expect(within(table).queryByText("Employé Test")).toBeNull();
    expect(screen.getAllByRole("button", { name: fr("payWeek.postReady", { count: 1 }) })).toHaveLength(1);
  });

  it("reviews one employee at a time: days, talon, actions, next and back", async () => {
    render(<MemoryRouter><PayrollWeek v2 /></MemoryRouter>);
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: fr("payReview.start") }));
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("heading", { name: "Employé Test" })).toBeTruthy();
    expect(screen.getByText(fr("payReview.position", { index: 1, total: 2 }))).toBeTruthy();
    expect(screen.getAllByText(fr("todo.time.arrivee")).length).toBe(1);
    expect(screen.getByTitle(fr("payReview.talon")).getAttribute("srcdoc")).toContain("class=\"page kept\"");
    expect(screen.getByRole("button", { name: fr("payReview.post") })).toBeTruthy();
    // A manager who is not the owner cannot correct the pay.
    expect(screen.queryByRole("button", { name: fr("payAdjust.button") })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: fr("common.next") }));
    expect(screen.getByRole("heading", { name: "Personne Exemple" })).toBeTruthy();
    expect(screen.getByText(fr("payReview.noTalon"))).toBeTruthy();
    expect(screen.queryByRole("button", { name: fr("payReview.post") })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: fr("payReview.back") }));
    expect(screen.getByRole("table")).toBeTruthy();
  });

  it("posts only the employee under review", async () => {
    render(<MemoryRouter><PayrollWeek v2 /></MemoryRouter>);
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: fr("payReview.start") }));
    fireEvent.click(screen.getByRole("button", { name: fr("payReview.post") }));
    await screen.findByText(fr("payWeek.posted", { count: 1 }));
    const writes = state.fake.writes("payroll_period_ledger");
    expect(writes).toHaveLength(1);
    expect(writes[0].payload.user_id ?? writes[0].payload[0]?.user_id).toBe("e1");
  });
});

describe("PayrollWeek (original page)", () => {
  it("keeps its layout: no overview, filters, review or bottom bar", async () => {
    render(<MemoryRouter><PayrollWeek /></MemoryRouter>);
    await screen.findByRole("table");
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("button", { name: fr("payReview.start") })).toBeNull();
    expect(screen.queryByRole("group", { name: fr("payWeek.filter.label") })).toBeNull();
    expect(screen.getAllByRole("button", { name: fr("payWeek.postReady", { count: 1 }) })).toHaveLength(1);
  });
});
