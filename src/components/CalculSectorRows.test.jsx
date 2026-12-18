// @vitest-environment jsdom
// Calcul : répartir une semaine par secteur CCQ (V2.4.441). Employé inventé, relevés publics de la CCQ.
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
vi.mock("../supabaseClient", () => ({ supabase: {} }));
import { setCcqWageSnapshots } from "@/payroll/ccq-wages";
import CalculSectorRows from "./CalculSectorRows";

const t = (k) => k;
const PROFILE = { role: "employee", apprentice_level: "compagnon", wage_schedule: "C3" };
const seen = { pay: null };
function Harness({ disabled = false, initial }) {
  const [pay, setPay] = useState(initial);
  // Keep the last state the component asked for (read by the assertions).
  const track = (fn) => setPay((s) => { seen.pay = typeof fn === "function" ? fn(s) : fn; return seen.pay; });
  return <CalculSectorRows pay={pay} setPay={track} profile={PROFILE} date="2026-12-06" disabled={disabled} t={t} />;
}

beforeEach(() => setCcqWageSnapshots([{ date: "2026-06-19", sector: "D", skill: "6", rates: { R: 47.85 } }]));
afterEach(() => { cleanup(); setCcqWageSnapshots([]); });

describe("CalculSectorRows", () => {
  it("ajouter un secteur : ligne IC avec les heures actuelles + ligne du secteur à son taux CCQ", () => {
    render(<Harness initial={{ baseRate: 50.79, regularHours: 40, ot150Hours: 1, ot200Hours: 0, returnNbHours: 0 }} />);
    fireEvent.change(screen.getByLabelText("payroll.sectors.add"), { target: { value: "RES" } });
    expect(seen.pay.sectors.map((r) => [r.sector, r.rate])).toEqual([["IC", 50.79], ["RES", 47.85]]);
    fireEvent.change(screen.getByLabelText("sectors.short.IC — payroll.regularHours"), { target: { value: "32" } });
    fireEvent.change(screen.getByLabelText("sectors.short.RES — payroll.regularHours"), { target: { value: "8" } });
    expect([seen.pay.regularHours, seen.pay.ot150Hours]).toEqual([40, 1]);
    fireEvent.click(screen.getByLabelText("payroll.sectors.remove"));
    expect(seen.pay.sectors).toBeNull();
    expect(seen.pay.regularHours).toBe(32);
  });

  it("semaine verrouillée sans autre secteur : rien d'affiché", () => {
    const { container } = render(<Harness disabled initial={{ baseRate: 50.79, regularHours: 40 }} />);
    expect(container.innerHTML).toBe("");
  });
});
