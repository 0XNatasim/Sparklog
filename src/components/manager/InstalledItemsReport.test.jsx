// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
vi.mock("@/lib/installed-items-report", async () => {
  const actual = await vi.importActual("@/lib/installed-items-report");
  return {
    ...actual,
    loadInstalledWeek: async (_client, { from }) => ({
      items: [
        { id: "i1", job_id: "j1", user_id: "u1", job_date: from, position: 1, code: "EQ000016", name: "Thermostat plinthe et convecteur 4000W", done: 7, planned: 7 },
        { id: "i2", job_id: "j2", user_id: "u2", job_date: from, position: 1, code: null, name: "Passerelle Hilo", done: 1, planned: 1 },
      ],
      jobs: [{ id: "j1", user_id: "u1", job_date: from, ot: "123456", status: "saved" }, { id: "j2", user_id: "u2", job_date: from, ot: "654321", status: "approved" }],
      people: [{ id: "u1", full_name: "Personne Exemple" }, { id: "u2", full_name: "Autre Personne" }],
    }),
  };
});

import InstalledItemsReport from "./InstalledItemsReport";

describe("InstalledItemsReport", () => {
  it("shows the week by employee, by product and by job, and filters on a name", async () => {
    render(<InstalledItemsReport />);
    expect(await screen.findByText("123456")).toBeTruthy();
    expect(screen.getAllByText("Thermostat plinthe et convecteur 4000W").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Personne Exemple" }));
    expect(screen.queryByText("654321")).toBeNull();
  });
});
