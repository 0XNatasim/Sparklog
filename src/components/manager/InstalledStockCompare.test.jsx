// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
vi.mock("@/lib/installed-stock-compare", async () => {
  const actual = await vi.importActual("@/lib/installed-stock-compare");
  return {
    ...actual,
    loadStockComparison: async (_client, { from }) => ({
      items: [{ id: "i1", user_id: "u1", job_date: from, code: "EQ000016", name: "Thermostat", done: 2 }],
      people: [{ id: "u1", full_name: "Personne Exemple" }],
      shots: [],
      invRows: [],
    }),
  };
});

import InstalledStockCompare from "./InstalledStockCompare";

describe("InstalledStockCompare", () => {
  it("shows each employee's products and says when no inventory list was sent", async () => {
    render(<InstalledStockCompare />);
    expect(await screen.findByText("EQ000016")).toBeTruthy();
    expect(screen.getAllByText("Personne Exemple").length).toBeGreaterThan(0);
    expect(screen.getByRole("status").textContent).toMatch(/inventory|inventaire/i);
  });
});
