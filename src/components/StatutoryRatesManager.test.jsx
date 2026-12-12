// @vitest-environment jsdom
// Configuration › Barèmes annuels: « Remplir avec les chiffres publiés » fills the 2027 fields, the owner saves.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { dictionaries } from "@/lib/i18n";
import { publishedScale } from "@/payroll/rules/published";

const state = vi.hoisted(() => ({ role: "owner", saved: [] }));
vi.mock("@/supabaseClient", () => ({ supabase: {} }));
vi.mock("@/components/ConfirmDialog", () => ({ useConfirmDialog: () => [async () => true, null] }));
vi.mock("../contexts/AuthContext", () => ({ useAuth: () => ({ role: state.role }) }));
vi.mock("@/lib/company-time", async (orig) => ({ ...(await orig()), companyDate: () => "2026-12-12" }));
vi.mock("@/lib/payroll-rates", () => ({
  PAYROLL_RATES_EVENT: "test-rates",
  loadPayrollRates: async () => {},
  saveStatutorySet: async (args) => { state.saved.push(args); },
  deleteStatutorySet: async () => {},
  useMissingScaleAlert: () => null,
}));

const { default: StatutoryRatesManager } = await import("./StatutoryRatesManager");
const fr = (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, v), dictionaries.fr[key]);
const pickYear = (year) => fireEvent.change(screen.getByLabelText(fr("statutory.year")), { target: { value: String(year) } });

afterEach(() => { cleanup(); state.saved = []; state.role = "owner"; });

describe("StatutoryRatesManager — published figures", () => {
  it("fills 2027 with the published figures and saves exactly that scale", async () => {
    render(<StatutoryRatesManager />);
    pickYear(2027);
    fireEvent.click(screen.getByRole("button", { name: fr("statutory.fillPublished") }));
    await screen.findByText(fr("statutory.changes", { count: 35 }));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: fr("statutory.save", { year: 2027 }) }));
    await waitFor(() => expect(state.saved).toHaveLength(1));
    expect(state.saved[0].taxYear).toBe(2027);
    expect(state.saved[0].data).toEqual(publishedScale(2027));
  });

  it("offers no button for a year without published figures, nor to a non-owner", () => {
    render(<StatutoryRatesManager />);
    expect(screen.queryByRole("button", { name: fr("statutory.fillPublished") })).toBeNull();
    cleanup();
    state.role = "manager";
    render(<StatutoryRatesManager />);
    pickYear(2027);
    expect(screen.queryByRole("button", { name: fr("statutory.fillPublished") })).toBeNull();
  });
});
