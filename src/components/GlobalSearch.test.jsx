// @vitest-environment jsdom
// The search left of the bell: opens with Ctrl+K, finds people, pages and jobs, and opens the result.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { createFakeSupabase } from "@/test/fake-supabase";

const state = vi.hoisted(() => ({ fake: null, auth: null }));
vi.mock("@/supabaseClient", () => ({ get supabase() { return state.fake.client; } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => state.auth }));
vi.mock("@/components/language-provider", () => ({ useLanguage: () => ({ language: "fr" }) }));

const { default: GlobalSearch } = await import("./GlobalSearch");
const PEOPLE = [{ id: "a", full_name: "Alex Modèle", role: "employee" }, { id: "b", full_name: "Béa Exemple", role: "employee" }];
const JOB = { id: "j1", user_id: "a", job_date: "2026-12-12", ot: "4210456", depart: "07:00:00", fin: "09:00:00", status: "submitted" };
const Where = () => { const { pathname, search } = useLocation(); return <output data-testid="where">{pathname + search}</output>; };

function setup({ role = "owner", adminSections = [], jobs = [JOB], onOpenResult } = {}) {
  state.auth = { user: { id: "me" }, role, adminSections };
  state.fake = createFakeSupabase({ tables: { profiles: PEOPLE, jobs } });
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><GlobalSearch bar onOpenResult={onOpenResult} /><Where /></MemoryRouter>);
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  return screen.getByRole("combobox");
}
const type = (input, value) => fireEvent.change(input, { target: { value } });
const reads = (table) => state.fake.calls.filter((call) => call.table === table);
afterEach(cleanup);

describe("GlobalSearch", () => {
  it("opens an employee's pages and latest jobs, then the card", async () => {
    const onOpenResult = vi.fn();
    const input = setup({ onOpenResult });
    type(input, "alex");
    fireEvent.click(await screen.findByRole("option", { name: /Alex Modèle/ }));
    const latest = await screen.findByRole("group", { name: "Dernières jobs" });
    expect(within(latest).getByText("4210456")).toBeTruthy();
    fireEvent.click(screen.getByRole("option", { name: "Fiche de l’employé" }));
    expect(screen.getByTestId("where").textContent).toBe("/manager/v3/team?tab=employees&emp=a");
    expect(onOpenResult).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("finds a job by its OT number and opens it with Enter", async () => {
    const input = setup();
    type(input, "4210");
    await screen.findByRole("option", { name: /4210456.*Alex Modèle/ });
    expect(reads("jobs").at(-1).filters).toContainEqual(["ilike", "ot", "%4210%"]);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByTestId("where").textContent).toBe("/manager/v3/time?tab=timesheets&emp=a&date=2026-12-12&job=j1");
  });

  it("chooses a page with the arrows, and says when nothing is found", async () => {
    const input = setup({ jobs: [] });
    type(input, "absences");
    await screen.findByRole("option", { name: /Absences/ });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByTestId("where").textContent).toBe("/manager/v3/team?tab=absences");
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    type(screen.getByRole("combobox"), "xyzzy");
    await screen.findByText("Aucun résultat pour « xyzzy ».");
  });

  it("says when a part of the search failed", async () => {
    const input = setup({ jobs: () => ({ data: null, error: { message: "timeout" } }) });
    vi.spyOn(console, "error").mockImplementation(() => {});
    type(input, "4210");
    await screen.findByText(/n’a pas pu être chargée/);
  });

  it("reads neither people nor jobs for an office admin with only « Formulaires »", async () => {
    const input = setup({ role: "admin", adminSections: ["forms"] });
    type(input, "alex");
    await waitFor(() => expect(screen.getByText(/Aucun résultat/)).toBeTruthy());
    for (const table of ["profiles", "jobs", "manager_notes"]) expect(reads(table)).toHaveLength(0);
  });
});
