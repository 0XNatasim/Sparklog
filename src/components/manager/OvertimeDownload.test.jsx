// @vitest-environment jsdom
// « Temps supp. »: the overtime of the week as a spreadsheet or a PDF (print), nothing else.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createFakeSupabase } from "@/test/fake-supabase";

const h = vi.hoisted(() => ({ fake: null, downloads: [] }));
vi.mock("@/supabaseClient", () => ({ get supabase() { return h.fake.client; } }));
vi.mock("@/lib/download-file", () => ({ downloadFile: (...args) => h.downloads.push(args), XLSX_TYPE: "xlsx" }));

const { default: OvertimeDownload } = await import("./OvertimeDownload");

const job = (id, user_id, job_date, fin) => ({ id, user_id, job_date, depart: "06:00:00", arrivee: null, fin, return_time_minutes: 0, km_total: 0, km_aller: 0, km_retour: 0, status: "approved" });

function setup({ jobs = [job("1", "u1", "2026-11-23", "16:00:00")] } = {}) {
  h.fake = createFakeSupabase({
    tables: {
      profiles: [{ id: "u1", full_name: "Alex Test", role: "employee" }],
      jobs,
      company_holidays: [],
    },
  });
  h.downloads.length = 0;
  render(<OvertimeDownload />);
}

const openMenu = () => fireEvent.keyDown(screen.getByRole("button", { name: /Temps supp\./ }), { key: "Enter" });

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("OvertimeDownload", () => {
  it("offers the two formats", async () => {
    setup();
    openMenu();
    expect(await screen.findByText("Excel (.xlsx)")).toBeTruthy();
    expect(screen.getByText("PDF (imprimer)")).toBeTruthy();
  });

  it("Excel: reads only the submitted, updated and approved jobs of the week and downloads a .xlsx", async () => {
    setup();
    openMenu();
    fireEvent.click(await screen.findByText("Excel (.xlsx)"));
    await waitFor(() => expect(h.downloads).toHaveLength(1));
    const [bytes, name, type] = h.downloads[0];
    expect(name).toMatch(/^temps supp \d{4}-\d{2}-\d{2} au \d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(type).toBe("xlsx");
    expect(bytes.length).toBeGreaterThan(100);
    const read = h.fake.calls.find((c) => c.table === "jobs");
    expect(read.filters).toContainEqual(["in", "status", ["submitted", "updated", "approved"]]);
  });

  it("PDF: opens the print window inside the click and writes the page into it", async () => {
    const write = vi.fn();
    const win = { document: { write, open: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(win);
    setup();
    openMenu();
    fireEvent.click(await screen.findByText("PDF (imprimer)"));
    await waitFor(() => expect(win.document.close).toHaveBeenCalled());
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(write.mock.calls.map((c) => c[0]).join("")).toContain("Temps supplémentaire de la semaine");
    expect(h.downloads).toHaveLength(0);
  });

  it("PDF: says so when the browser blocks the print window", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    setup();
    openMenu();
    fireEvent.click(await screen.findByText("PDF (imprimer)"));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(h.downloads).toHaveLength(0);
  });
});
