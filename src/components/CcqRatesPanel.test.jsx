// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import snapshots from "@/lib/ccq-rates-2026-12-11.fixture.json";

const calls = [];
const fakeClient = {
  auth: { getSession: async () => ({ data: { session: { access_token: "token" } }, error: null }) },
  functions: {
    invoke: async (_name, { body }) => {
      calls.push(body);
      return { data: { ok: true, snapshot: { raw_json: snapshots[`${body.sectorId}:${body.skillId}`] } }, error: null };
    },
  },
};
vi.mock("../supabaseClient", () => ({ get supabase() { return fakeClient; } }));
vi.mock("@/components/ElectricianCostSheet", () => ({ default: () => null }));

import CcqRatesPanel from "./CcqRatesPanel";

describe("CcqRatesPanel", () => {
  beforeEach(() => { calls.length = 0; });

  it("loads institutionnel-commercial first, then the chosen sector with its annex", async () => {
    render(<CcqRatesPanel />);
    await screen.findAllByText("$50.79/h");
    expect(calls.every((body) => body.sectorId === "C")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /sidentiel/ }));
    await screen.findAllByText("$47.85/h");
    expect(calls.slice(5).every((body) => body.sectorId === "D")).toBe(true);
    expect(screen.getByText(/la paie applique encore/)).toBeTruthy();

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "R1" } });
    await waitFor(() => expect(screen.getAllByText("$50.20/h").length).toBeGreaterThan(0));
  });
});
