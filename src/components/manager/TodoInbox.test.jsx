// @vitest-environment jsdom
// À traiter: compact lines, quick filters and the bottom bar. The bulk approval sends only what the filter shows.
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { dictionaries } from "@/lib/i18n";
import { createFakeSupabase } from "@/test/fake-supabase";

const state = vi.hoisted(() => ({ fake: null, sent: [] }));
vi.mock("@/supabaseClient", () => ({ get supabase() { return state.fake.client; } }));
vi.mock("../../supabaseClient", () => ({ get supabase() { return state.fake.client; } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "manager", user: { id: "me" } }) }));
vi.mock("@/components/ConfirmDialog", () => ({ useConfirmDialog: () => [async () => true, null] }));
vi.mock("@/components/manager/EvidenceAlertBanner", () => ({ default: () => null }));
vi.mock("@/lib/approve-week", () => ({
  approveJobs: async (_client, ids) => { state.sent.push(ids); return { approved: ids.length, approvedIds: ids, stale: 0 }; },
}));

const { default: TodoInbox } = await import("./TodoInbox");

const fr = (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, v), dictionaries.fr[key]);
const job = (id, user_id, job_date) => ({ id, user_id, job_date, depart: "07:00:00", arrivee: "07:30:00", fin: "15:00:00", status: "submitted", ot: `OT-${id}`, km_total: 5, km_aller: 5, km_retour: 0, return_time_minutes: 0 });

beforeEach(() => {
  window.localStorage.clear();
  state.sent = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T16:00:00Z")); // Wednesday; the previous CCQ week is 18–24 October
  const jobs = [job("p1", "e1", "2026-10-20"), job("c1", "e2", "2026-10-26")];
  state.fake = createFakeSupabase({
    tables: {
      profiles: [{ id: "e1", full_name: "Employé Test", role: "employee" }, { id: "e2", full_name: "Personne Exemple", role: "employee" }],
      jobs: (call) => (call.filters.some(([op, , value]) => op === "eq" && value === "submitted") ? jobs : []),
    },
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const filterButton = (key) => screen.getByRole("button", { name: new RegExp(`^${fr(`todo.filter.${key}`)}`) });

describe("TodoInbox", () => {
  it("folds each employee-week to one line and opens its days", async () => {
    render(<MemoryRouter><TodoInbox /></MemoryRouter>);
    const line = await screen.findByRole("button", { name: /^Employé Test/ });
    expect(screen.queryByText("OT OT-p1")).toBeNull();
    fireEvent.click(line);
    expect(screen.getByText("OT OT-p1")).toBeTruthy();
    for (const [key, time] of [["depart", "07:00"], ["arrivee", "07:30"], ["fin", "15:00"]]) {
      expect(screen.getByText(time).parentElement.textContent).toBe(`${fr(`todo.time.${key}`)} ${time}`);
    }
  });

  it("selects and approves only the weeks the filter shows", async () => {
    render(<MemoryRouter><TodoInbox /></MemoryRouter>);
    await screen.findByRole("button", { name: /^Employé Test/ });
    fireEvent.click(filterButton("previous"));
    expect(screen.queryByRole("button", { name: /^Personne Exemple/ })).toBeNull();
    expect(screen.queryByRole("region", { name: fr("todo.selectionBar") })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: fr("todo.pickAll", { count: 1 }) }));
    const bar = screen.getByRole("region", { name: fr("todo.selectionBar") });
    fireEvent.click(within(bar).getByRole("button", { name: fr("todo.approvePicked", { count: 1 }) }));
    await waitFor(() => expect(state.sent).toEqual([["p1"]]));
  });

  it("drops the selection when the filter changes and remembers the detailed view", async () => {
    render(<MemoryRouter><TodoInbox /></MemoryRouter>);
    await screen.findByRole("button", { name: /^Employé Test/ });
    fireEvent.click(screen.getByRole("button", { name: fr("todo.pickAll", { count: 2 }) }));
    fireEvent.click(filterButton("current"));
    expect(screen.queryByRole("region", { name: fr("todo.selectionBar") })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: fr("todo.showDetailed") }));
    expect(screen.getByText("OT OT-c1")).toBeTruthy();
    expect(window.localStorage.getItem("sparklog.todoDetailed")).toBe("1");
  });

  describe("« Heures correctes, payer normalement »", () => {
    const early = { ...job("n1", "e1", "2026-10-26"), depart: "01:00:00", arrivee: "01:30:00", fin: "08:00:00" };
    const setup = (rpc) => {
      const rows = [early];
      state.fake = createFakeSupabase({
        tables: {
          profiles: [{ id: "e1", full_name: "Employé Test", role: "employee" }],
          jobs: (call) => (call.filters.some(([op, , value]) => op === "eq" && value === "submitted") ? [...rows] : []),
        },
        rpcs: { confirm_job_hours: (call) => rpc(call, rows) },
      });
    };

    it("confirms the hours, keeps the day to approve, and can be cancelled", async () => {
      setup(({ args }, rows) => {
        rows[0] = args.p_confirm ? { ...early, hours_confirmed_at: "2026-10-28T16:00:00Z", hours_confirmed_by_name: "Personne Exemple" } : early;
        return [rows[0]];
      });
      render(<MemoryRouter><TodoInbox /></MemoryRouter>);
      fireEvent.click(await screen.findByRole("button", { name: fr("hoursConfirm.button") }));
      await waitFor(() => expect(screen.queryByRole("button", { name: fr("hoursConfirm.button") })).toBeNull());
      expect(state.fake.calls.find((c) => c.rpc === "confirm_job_hours").args).toEqual({ p_job_id: "n1", p_depart: "01:00:00", p_fin: "08:00:00", p_confirm: true });
      expect(state.sent).toEqual([]);
      fireEvent.click(await screen.findByRole("button", { name: /^Employé Test/ }));
      expect(screen.getByText(/01:00–08:00 confirmées par Personne Exemple/)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: fr("hoursConfirm.cancel") }));
      expect((await screen.findAllByRole("button", { name: fr("hoursConfirm.button") })).length).toBeGreaterThan(0);
    });

    it("keeps the alert and says so when the sheet changed meanwhile", async () => {
      setup(() => ({ data: null, error: new Error("job_state_changed") }));
      render(<MemoryRouter><TodoInbox /></MemoryRouter>);
      fireEvent.click(await screen.findByRole("button", { name: fr("hoursConfirm.button") }));
      expect(await screen.findByText(fr("hoursConfirm.changed"))).toBeTruthy();
      await waitFor(() => expect(screen.getByRole("button", { name: fr("hoursConfirm.button") }).disabled).toBe(false));
      expect(screen.getByText(fr("hoursConfirm.changed"))).toBeTruthy();
    });
  });
});
