// @vitest-environment jsdom
// Configuration › Google Sheet: the owner sends the approved jobs to the sheet again.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createFakeSupabase } from "@/test/fake-supabase";

const h = vi.hoisted(() => ({ fake: null, role: "owner" }));
vi.mock("@/supabaseClient", () => ({ get supabase() { return h.fake.client; } }));
vi.mock("../contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me" }, role: h.role }), SESSION_RESUMED_EVENT: "x" }));

const { default: SheetResend } = await import("./SheetResend");

function setup({ role = "owner", jobs = [{ id: "j1", job_date: "2026-10-20" }, { id: "j2", job_date: "2026-10-21" }], functions } = {}) {
  h.role = role;
  h.fake = createFakeSupabase({ tables: { jobs }, functions: functions || { push_approved_batch: { ok: true, exported: jobs.length, sheet_written: jobs.length, sheet_skipped: 0 } } });
  render(<SheetResend />);
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("SheetResend", () => {
  it("asks first, then sends the approved jobs with resend and tells how many rows were added", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer les fiches approuvées" }));
    fireEvent.click(await screen.findByRole("button", { name: "Oui" }));
    await screen.findByText(/Terminé : 2 fiches envoyées, 2 lignes ajoutées à la feuille, 0 déjà présentes/);
    const call = h.fake.calls.find((c) => c.fn === "push_approved_batch");
    expect(call.options.body).toEqual({ job_ids: ["j1", "j2"], resend: true });
  });

  it("tells when there is nothing to send", async () => {
    setup({ jobs: [] });
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer les fiches approuvées" }));
    await screen.findByText("Aucune fiche approuvée dans cette période.");
    expect(h.fake.calls.some((c) => c.fn === "push_approved_batch")).toBe(false);
  });

  it("is closed to anyone but the owner", () => {
    setup({ role: "manager" });
    expect(screen.getByRole("button", { name: "Renvoyer les fiches approuvées" }).disabled).toBe(true);
    expect(screen.getByText("Seul le propriétaire peut renvoyer à la feuille.")).toBeTruthy();
  });

  it("shows the reason when the function refuses", async () => {
    setup({ functions: { push_approved_batch: { ok: false, error: "AppsScript failed" } } });
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer les fiches approuvées" }));
    fireEvent.click(await screen.findByRole("button", { name: "Oui" }));
    await screen.findByRole("alert");
  });
});
