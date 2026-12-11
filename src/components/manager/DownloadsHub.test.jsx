// @vitest-environment jsdom
// Téléchargements: one week, every section in one ZIP, or one section alone.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ downloads: [], marked: [] }));
vi.mock("@/supabaseClient", () => ({ supabase: {} }));
vi.mock("@/lib/download-file", () => ({ downloadFile: (...args) => h.downloads.push(args), XLSX_TYPE: "xlsx", PDF_TYPE: "pdf" }));
vi.mock("@/lib/company-holidays", () => ({ loadHolidayDates: () => Promise.resolve([]) }));
vi.mock("@/lib/downloads-hub", async () => {
  const actual = await vi.importActual("@/lib/downloads-hub");
  return {
    ...actual,
    weekSummaryWorkbook: ({ format = "xlsx" } = {}) => Promise.resolve({ bytes: new Uint8Array([1]), name: `semaine.${format}` }),
    loadOvertimeLines: () => Promise.resolve({ lines: [], weekStart: "a", weekEnd: "b" }),
    overtimeWorkbook: ({ format = "xlsx" } = {}) => ({ bytes: new Uint8Array([2]), name: `temps supp.${format}` }),
  };
});
const file = (path, kind = "overtime") => ({ bucket: kind === "overtime" ? "overtime-evidence" : "parking-receipts", path, kind, date: "2026-11-30", userId: "u1", employee: "Personne Exemple", ot: "190403", index: 1, count: 1 });
vi.mock("@/lib/evidence-download", async () => {
  const actual = await vi.importActual("@/lib/evidence-download");
  return {
    ...actual,
    loadWeekEvidence: () => Promise.resolve({ files: [file("a.jpg"), file("b.jpg", "parking")], done: new Set(["overtime-evidence/a.jpg"]) }),
    fetchEvidenceEntries: (_client, files, { prefix = "" } = {}) => Promise.resolve({ entries: files.map((f) => ({ name: `${prefix}${f.path}`, data: new Uint8Array([3]) })), saved: files, skipped: 0 }),
    markEvidenceDownloaded: (_client, saved) => { h.marked.push(saved.map((f) => f.path)); return Promise.resolve(""); },
  };
});

const { default: DownloadsHub } = await import("./DownloadsHub");

afterEach(() => { cleanup(); h.downloads.length = 0; h.marked.length = 0; });

describe("DownloadsHub", () => {
  it("downloads every section of the week in one ZIP and marks the pictures", async () => {
    render(<DownloadsHub />);
    await screen.findByText(/2 photo\(s\) dans le ZIP \(1 déjà/);
    fireEvent.click(screen.getByRole("button", { name: /Télécharger \(3 section/ }));
    await waitFor(() => expect(h.downloads).toHaveLength(1));
    const [bytes, name, type] = h.downloads[0];
    expect(name).toMatch(/^téléchargements Sem\d+\.zip$/);
    expect(type).toBe("application/zip");
    const text = new TextDecoder().decode(bytes);
    for (const entry of ["semaine.xlsx", "temps supp.xlsx", "Justificatifs/a.jpg", "Justificatifs/b.jpg"]) expect(text).toContain(entry);
    await waitFor(() => expect(h.marked).toEqual([["a.jpg", "b.jpg"]]));
  });

  it("leaves out an unticked section", async () => {
    render(<DownloadsHub />);
    await screen.findByText(/2 photo\(s\)/);
    fireEvent.click(screen.getByRole("checkbox", { name: "Temps supp." }));
    fireEvent.click(screen.getByRole("button", { name: /Télécharger \(2 section/ }));
    await waitFor(() => expect(h.downloads).toHaveLength(1));
    const text = new TextDecoder().decode(h.downloads[0][0]);
    expect(text).toContain("semaine.xlsx");
    expect(text).not.toContain("temps supp.xlsx");
  });

  it("gives one spreadsheet alone as the .xlsx itself", async () => {
    render(<DownloadsHub />);
    fireEvent.click(screen.getByRole("button", { name: "Télécharger seulement : Temps supp." }));
    await waitFor(() => expect(h.downloads).toHaveLength(1));
    expect(h.downloads[0][1]).toBe("temps supp.xlsx");
    expect(h.marked).toEqual([]);
  });

  it("takes only the new pictures when asked", async () => {
    render(<DownloadsHub />);
    await screen.findByText(/2 photo\(s\)/);
    fireEvent.click(screen.getByRole("checkbox", { name: /pas encore téléchargées/ }));
    fireEvent.click(screen.getByRole("button", { name: "Télécharger seulement : Justificatifs" }));
    await waitFor(() => expect(h.marked).toEqual([["b.jpg"]]));
    expect(h.downloads[0][1]).toMatch(/^justificatifs Sem\d+\.zip$/);
    expect(new TextDecoder().decode(h.downloads[0][0])).not.toContain("Justificatifs/");
  });

  it("gives the tables as PDF when PDF is chosen", async () => {
    render(<DownloadsHub />);
    await screen.findByText(/2 photo\(s\)/);
    fireEvent.click(screen.getByRole("radio", { name: "PDF" }));
    fireEvent.click(screen.getByRole("button", { name: "Télécharger seulement : Temps supp." }));
    await waitFor(() => expect(h.downloads).toHaveLength(1));
    expect(h.downloads[0][1]).toBe("temps supp.pdf");
    fireEvent.click(screen.getByRole("button", { name: /Télécharger \(3 section/ }));
    await waitFor(() => expect(h.downloads).toHaveLength(2));
    const text = new TextDecoder().decode(h.downloads[1][0]);
    expect(text).toContain("semaine.pdf");
    expect(text).toContain("temps supp.pdf");
  });
});
