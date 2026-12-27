// @vitest-environment jsdom
// « Semaine de l'équipe » (V2.4.463): the week snapshot for a manager / owner; an office admin with only the
// « Équipe en direct » grant keeps the board of the day (the snapshot reads pay data managers only may read).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const state = vi.hoisted(() => ({ auth: { role: "owner", adminSections: [] } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => state.auth }));
vi.mock("@/supabaseClient", () => ({ supabase: {} }));
vi.mock("@/components/lazy-panel", () => ({
  lazyPanel: (load) => function Panel() { return <div data-testid="panel">{String(load).includes("WeekSnapshot") ? "snapshot" : String(load).includes("LiveCrew") ? "live" : "other"}</div>; },
}));

const { LivePage } = await import("./ManagerPages");

afterEach(cleanup);

describe("LivePage", () => {
  it("shows the week snapshot to a manager or the owner", () => {
    for (const role of ["owner", "manager"]) {
      state.auth = { role, adminSections: [] };
      render(<MemoryRouter><LivePage /></MemoryRouter>);
      expect(screen.getByTestId("panel").textContent, role).toBe("snapshot");
      cleanup();
    }
  });

  it("keeps the board of the day for an office admin with the live grant", () => {
    state.auth = { role: "admin", adminSections: ["live"] };
    render(<MemoryRouter><LivePage /></MemoryRouter>);
    expect(screen.getByTestId("panel").textContent).toBe("live");
  });
});
