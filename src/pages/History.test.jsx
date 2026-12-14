// @vitest-environment jsdom
// « Vue en tant que… » (lecture seule): a manager sees the buttons the employee sees on the history, greyed out.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { dictionaries } from "@/lib/i18n";
import { createFakeSupabase } from "@/test/fake-supabase";

const fr = (key) => dictionaries.fr[key];
const state = vi.hoisted(() => ({ fake: null, auth: null, view: null }));
vi.mock("@/supabaseClient", () => ({ get supabase() { return state.fake.client; } }));
vi.mock("../supabaseClient", () => ({ get supabase() { return state.fake.client; } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => state.auth }));
vi.mock("../contexts/AuthContext", () => ({ useAuth: () => state.auth }));
vi.mock("@/contexts/ViewModeContext", () => ({ useViewMode: () => state.view }));
vi.mock("@/components/AppShell", () => ({ default: ({ children }) => <div>{children}</div> }));

const { default: History } = await import("./History");

const job = { id: "j1", user_id: "emp-9", job_date: "2026-11-10", ot: "267929", depart: "06:30:00", arrivee: "07:34:00", fin: "10:44:00", km_total: 30, km_aller: 30, km_retour: 0, return_time_minutes: 0, status: "saved", locked: false, updated_at: "2026-11-10T20:00:00Z" };

function setup({ viewing }) {
  state.auth = { user: { id: viewing ? "mgr-1" : "emp-9" }, role: viewing ? "manager" : "employee" };
  state.view = viewing ? { isViewMode: true, viewedEmployee: { id: "emp-9" } } : { isViewMode: false, viewedEmployee: null };
  state.fake = createFakeSupabase({ tables: { jobs: [job], profiles: [{ role: "employee" }], inventory_screenshots: [], meal_claims: [] } });
  return render(<MemoryRouter><History /></MemoryRouter>);
}

afterEach(cleanup);

describe("History buttons", () => {
  it("are active for the employee", async () => {
    setup({ viewing: false });
    const button = await screen.findByRole("button", { name: fr("history.delete") });
    expect(button.disabled).toBe(false);
  });

  it("are shown but disabled to a manager viewing as the employee", async () => {
    setup({ viewing: true });
    for (const key of ["history.delete", "history.submit", "history.submitDay"]) {
      const button = await screen.findByRole("button", { name: fr(key) });
      await waitFor(() => expect(button.disabled).toBe(true));
    }
  });
});

function FormSpy() {
  const location = useLocation();
  return <div data-testid="form-route">{location.pathname}{location.search}</div>;
}

// V2.4.400: the list screenshot alone is not enough; the « Produits défectueux ? » question must be answered.
describe("History submit and the defective-products question", () => {
  afterEach(() => window.localStorage.clear());

  function setupInventory() {
    state.auth = { user: { id: "emp-9" }, role: "employee" };
    state.view = { isViewMode: false, viewedEmployee: null };
    state.fake = createFakeSupabase({ tables: {
      jobs: [job],
      profiles: [{ id: "emp-9", role: "employee", inventory_screenshots_enabled: true }],
      inventory_screenshots: [{ user_id: "emp-9", job_date: job.job_date, slot: 1, storage_path: "emp-9/2026-11-10/inventory-1-x.jpg" }],
      meal_claims: [],
    } });
    return render(
      <MemoryRouter initialEntries={["/history"]}>
        <Routes>
          <Route path="/history" element={<History />} />
          <Route path="/form" element={<FormSpy />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it("sends the employee back to the form when the question was not answered", async () => {
    setupInventory();
    fireEvent.click(await screen.findByRole("button", { name: fr("history.submit") }));
    fireEvent.click(await screen.findByRole("button", { name: fr("common.yes") }));
    const route = await screen.findByTestId("form-route");
    expect(route.textContent).toBe("/form?edit=j1&submit=1");
  });

  it("does not send the employee back when « Non » was answered on this device", async () => {
    window.localStorage.setItem("sparklog.inventoryDefective", JSON.stringify({ "emp-9|2026-11-10": { answer: "no", at: Date.now() } }));
    setupInventory();
    fireEvent.click(await screen.findByRole("button", { name: fr("history.submit") }));
    fireEvent.click(await screen.findByRole("button", { name: fr("common.yes") }));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.queryByTestId("form-route")).toBe(null);
  });
});
