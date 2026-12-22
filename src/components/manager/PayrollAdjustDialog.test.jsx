// @vitest-environment jsdom
// « Ajuster les heures »: what is typed is ADDED to the calculated hours; typing the week's total again must be caught.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
const save = vi.hoisted(() => vi.fn());
vi.mock("@/lib/payroll-adjustments", async (orig) => ({ ...(await orig()), saveAdjustment: save }));

const { default: PayrollAdjustDialog } = await import("./PayrollAdjustDialog");

const BASE = 40 * 60 + 15; // 40 h 15 calculated
function setup() {
  render(<PayrollAdjustDialog open onOpenChange={() => {}} person={{ id: "u1", full_name: "Test" }} weekEnd="2026-11-14" current={null} baseMinutes={BASE} onSaved={() => {}} client={{}} />);
}
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("PayrollAdjustDialog", () => {
  it("shows the calculated hours and the result after the adjustment", () => {
    setup();
    type("Taux simple (1x)", "0:30");
    type("Raison (obligatoire)", "oubli");
    expect(screen.getByTestId("adjust-summary").textContent).toContain("40 h 15");
    expect(screen.getByTestId("adjust-summary").textContent).toContain("40 h 45");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("catches the week's total typed again (80 h 30) and asks for a confirmation before saving", () => {
    setup();
    type("Taux simple (1x)", "32:00");
    type("Temps double (2x)", "8:15");
    type("Raison (obligatoire)", "test");
    expect(screen.getByTestId("adjust-summary").textContent).toContain("80 h 30");
    expect(screen.getByRole("alert").textContent).toContain("AJOUTENT");
    expect(screen.getByRole("alert").textContent).toContain("Tu ajoutes 40 h 15 aux 40 h 15");
    const saveButton = screen.getByRole("button", { name: "Enregistrer" });
    expect(saveButton.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(saveButton.disabled).toBe(false);
  });

  it("offers the return paid without benefits as a fourth line, added to the result", () => {
    setup();
    type("Retour sans avantages", "1:00");
    type("Raison (obligatoire)", "aligné sur le talon");
    expect(screen.getByTestId("adjust-summary").textContent).toContain("41 h 15");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a negative adjustment never triggers the warning", () => {
    setup();
    type("Taux simple (1x)", "-1:00");
    type("Raison (obligatoire)", "erreur");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("adjust-summary").textContent).toContain("39 h 15");
  });

  it("saves kilometres alone, without changing the hours", async () => {
    setup();
    type("Kilomètres", "107");
    type("Raison (obligatoire)", "journée payée au retour");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(save.mock.calls[0][1]).toMatchObject({ km: 107, regularMinutes: 0, ot20Minutes: 0 });
  });
});
