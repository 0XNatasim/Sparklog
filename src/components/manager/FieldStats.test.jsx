// @vitest-environment jsdom
// Gestion › Équipe › Statistiques: the Sheet's Stats tab rebuilt from the jobs (invented people only, Loi 25).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { dictionaries } from "@/lib/i18n";
import { companyDate } from "@/lib/company-time";
import { createFakeSupabase } from "@/test/fake-supabase";

const state = vi.hoisted(() => ({ fake: null }));
vi.mock("@/supabaseClient", () => ({ get supabase() { return state.fake.client; } }));

const { default: FieldStats } = await import("./FieldStats");
const fr = dictionaries.fr;

afterEach(cleanup);

describe("FieldStats", () => {
  it("shows the key figures, the ranking and the alerts of the period", async () => {
    const day = companyDate();
    state.fake = createFakeSupabase({
      tables: {
        jobs: [
          { id: "j1", user_id: "u1", job_date: day, status: "approved", ot: "270825", depart: "07:00", arrivee: "07:30", fin: "09:00", km_aller: 20, km_retour: 0, return_time_minutes: 0 },
          { id: "j2", user_id: "u2", job_date: day, status: "approved", ot: "270826", depart: "08:00", arrivee: null, fin: null, km_aller: 0, km_retour: 0, return_time_minutes: 0 },
        ],
        profiles: [{ id: "u1", full_name: "Personne Exemple" }, { id: "u2", full_name: "Autre Exemple" }],
        employee_location_history: [],
        work_zones: [{ id: "z1", name: "Zone Nord" }],
        employee_groups: [],
      },
    });
    render(<FieldStats />);
    await waitFor(() => expect(screen.getAllByText("Personne Exemple").length).toBeGreaterThan(0));
    expect(screen.getByText(fr["stats.kpi.efficiency"])).toBeTruthy();
    expect(screen.getAllByText("75,0 %").length).toBeGreaterThan(0);
    expect(screen.getAllByText(new RegExp(fr["stats.alert.missingHours"])).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: /Personne Exemple/ })[0]);
    await waitFor(() => expect(screen.queryAllByText(new RegExp(fr["stats.alert.missingHours"]))).toHaveLength(0));
  });
});
