// @vitest-environment jsdom
// Équipe › Absences: « Tous les employés » adds one absence to every active (not paused) employee in one insert.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { dictionaries } from "@/lib/i18n";
import { createFakeSupabase } from "@/test/fake-supabase";

const state = vi.hoisted(() => ({ fake: null }));
vi.mock("@/supabaseClient", () => ({ get supabase() { return state.fake.client; } }));
vi.mock("@/components/ConfirmDialog", () => ({ useConfirmDialog: () => [async () => true, null] }));
vi.mock("@/lib/company-holidays", () => ({ useHolidayDates: () => new Set() }));
vi.mock("@/lib/time-off-notes", () => ({ fetchFollowUps: async () => new Map(), saveFollowUp: vi.fn(async () => ({})), FOLLOW_UP_MAX: 2000 }));

const { default: CongesManager } = await import("./CongesManager");

const fr = (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, v), dictionaries.fr[key]);
const profiles = [
  { id: "u1", full_name: "Personne Exemple", role: "employee", is_paused: false },
  { id: "u2", full_name: "Autre Exemple", role: "foreman", is_paused: false },
  { id: "u3", full_name: "Compte Pause", role: "employee", is_paused: true },
];
const inserts = () => state.fake.calls.filter((call) => call.table === "employee_time_off" && call.op === "insert");

afterEach(cleanup);

describe("CongesManager — Tous les employés", () => {
  it("adds the same days to every active employee, paused accounts left out", async () => {
    state.fake = createFakeSupabase({
      tables: {
        profiles: () => profiles,
        employee_time_off: (call) => (call.op === "insert" ? call.payload.map((_, i) => ({ id: `t${i}` })) : []),
      },
    });
    const { container } = render(<CongesManager />);
    const select = await waitFor(() => {
      const el = container.querySelector("select");
      expect(el.querySelectorAll("option").length).toBeGreaterThan(2);
      return el;
    });
    expect(screen.getByRole("option", { name: fr("conges.allActiveEmployees", { count: 2 }), hidden: true })).toBeTruthy();
    fireEvent.change(select, { target: { value: "__all__" } });
    const [from, to] = container.querySelectorAll('input[type="date"]');
    fireEvent.change(from, { target: { value: "2026-12-17" } });
    fireEvent.change(to, { target: { value: "2026-12-18" } });
    fireEvent.click(screen.getByRole("button", { name: fr("timeOff.add"), hidden: true }));
    await waitFor(() => expect(inserts()).toHaveLength(1));
    expect(inserts()[0].payload).toEqual([
      { user_id: "u1", category: "conge", kind: "range", start_date: "2026-12-17", end_date: "2026-12-18" },
      { user_id: "u2", category: "conge", kind: "range", start_date: "2026-12-17", end_date: "2026-12-18" },
    ]);
  });
});
