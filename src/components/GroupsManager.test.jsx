// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, cleanup } from "@testing-library/react";

const people = [
  { id: "p1", full_name: "Personne Exemple", role: "employee", is_paused: false, zone_id: "z1", warehouse_group_id: "w1" },
  { id: "p2", full_name: "Autre Exemple", role: "employee", is_paused: false, zone_id: null, warehouse_group_id: "w1" },
];
vi.mock("@/supabaseClient", () => ({
  supabase: { from: () => ({ select: () => ({ order: () => Promise.resolve({ data: people, error: null }) }) }) },
}));
const setEmployeeLocation = vi.fn(() => Promise.resolve());
vi.mock("@/lib/work-zones", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchZones: () => Promise.resolve([{ id: "z1", name: "Zone Exemple", note: "" }]),
  setEmployeeLocation: (...args) => setEmployeeLocation(...args),
}));
// One stable function: the component reloads whenever `t` changes.
const tStable = (key, vars) => (vars ? `${key} ${JSON.stringify(vars)}` : key);
vi.mock("@/lib/use-t", () => ({ useT: () => tStable }));

import GroupsManager from "./GroupsManager";

describe("GroupsManager — zones", () => {
  beforeEach(() => setEmployeeLocation.mockClear());
  afterEach(cleanup);

  it("lists a zone with its people and the people with no zone", async () => {
    render(<GroupsManager kind="zones" />);
    expect((await screen.findAllByText("Zone Exemple")).length).toBeGreaterThan(0);
    expect(screen.getByText("Personne Exemple")).toBeTruthy();
    expect(screen.getByText(/zones\.ungrouped\.title/)).toBeTruthy();
    expect(screen.getByText("Autre Exemple")).toBeTruthy();
  });

  it("gives a person a zone while keeping their warehouse", async () => {
    render(<GroupsManager kind="zones" />);
    await screen.findAllByText("Zone Exemple");
    fireEvent.change(screen.getByLabelText(/groups\.ungrouped\.addTo/), { target: { value: "z1" } });
    await waitFor(() => expect(setEmployeeLocation).toHaveBeenCalledWith("p2", "z1", "w1"));
  });
});
