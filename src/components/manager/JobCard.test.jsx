// @vitest-environment jsdom
// The foreman's note shows as a clickable icon on the work sheet the manager reviews (0136).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { dictionaries } from "@/lib/i18n";
vi.mock("@/supabaseClient", () => ({ supabase: {} }));

const { default: JobCard } = await import("./JobCard");

const fr = (key) => dictionaries.fr[key];
const job = { id: "j1", user_id: "f1", job_date: "2026-11-10", ot: "CONTREMAÎTRE", depart: "06:30:00", arrivee: "06:30:00", fin: "15:00:00", km_total: 0, km_aller: 0, km_retour: 0, status: "submitted", updated_at: "2026-11-10T21:00:00Z" };
const employee = { id: "f1", full_name: "Éric Foreman" };
const props = { job, employee, shaded: false, dayOvertimeNoEvidence: false, overtimeCaptured: false, mealCaptured: false, manualEntry: false, focused: false, focusedEvidence: null, busy: false, onApprove: () => {}, onUnlock: () => {} };

afterEach(cleanup);

describe("JobCard foreman note", () => {
  it("shows no icon without a note", () => {
    render(<JobCard {...props} />);
    expect(screen.queryByRole("button", { name: fr("foremanNotes.cardIcon") })).toBeNull();
  });

  it("opens the note from the icon", () => {
    render(<JobCard {...props} foremanNote={{ audited_name: "Personne Gamma", body: "Casque oublié" }} />);
    fireEvent.click(screen.getByRole("button", { name: fr("foremanNotes.cardIcon") }));
    expect(screen.getByText("Casque oublié")).toBeTruthy();
    expect(screen.getByText("Personne Gamma")).toBeTruthy();
  });

  it("tells the managers a returned sheet was returned, until it is submitted again", () => {
    const returned = { audited_name: null, body: "x", returned_at: "2026-11-11T15:00:00Z", returned_by_name: "Marie", return_reason: "Date à vérifier" };
    render(<JobCard {...props} job={{ ...job, status: "updated" }} foremanNote={returned} />);
    expect(screen.getByText(fr("foremanNotes.returnedBadge"))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: fr("foremanNotes.cardIcon") }));
    expect(screen.getByText(/Retournée par Marie/)).toBeTruthy();
    expect(screen.getByText(/Date à vérifier/)).toBeTruthy();
    cleanup();
    render(<JobCard {...props} job={{ ...job, status: "submitted" }} foremanNote={returned} />);
    expect(screen.queryByText(fr("foremanNotes.returnedBadge"))).toBeNull();
  });
});

describe("JobCard CCQ sector", () => {
  it("has no sector menu without the manager handler", () => {
    render(<JobCard {...props} />);
    expect(screen.queryByRole("combobox", { name: fr("sectors.label") })).toBeNull();
  });

  it("shows IC by default and sends the sector a manager picks", () => {
    const onSectorChange = vi.fn();
    render(<JobCard {...props} onSectorChange={onSectorChange} />);
    const menu = screen.getByRole("combobox", { name: fr("sectors.label") });
    expect(menu.value).toBe("IC");
    fireEvent.change(menu, { target: { value: "GCV" } });
    expect(onSectorChange).toHaveBeenCalledWith("j1", "GCV");
  });
});

describe("JobCard work schedule", () => {
  it("shows the day schedule by default and sends the one a manager picks", () => {
    const onShiftChange = vi.fn();
    render(<JobCard {...props} onShiftChange={onShiftChange} />);
    const menu = screen.getByRole("combobox", { name: fr("shifts.label") });
    expect(menu.value).toBe("JOUR");
    fireEvent.change(menu, { target: { value: "EQ2" } });
    expect(onShiftChange).toHaveBeenCalledWith("j1", "EQ2");
  });
});
