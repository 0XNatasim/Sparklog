// The PDF of the Téléchargements page: read back by pdf.js (the library the app already uses to read pay stubs).
import { describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildPdfTable, formatHm, pdfText } from "./pdf-table";

async function readPdf(bytes) {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useWorkerFetch: false, isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const content = await (await doc.getPage(i)).getTextContent();
    pages.push(content.items.map((item) => item.str).join(" "));
  }
  return pages;
}

describe("buildPdfTable", () => {
  it("writes a PDF that pdf.js opens, with the title, the headers and French accents", async () => {
    const bytes = buildPdfTable({
      title: "Sommaire de la semaine · Semaine 49",
      headers: [["Employé", "lun. 30 nov.", ""], ["", "Heures", "Km"]],
      merges: ["A1:A2", "B1:C1"],
      rows: [["Personne Exemple", 7.5, 42], ["Autre Personne Élevée", { v: 8, style: "red" }, ""]],
      widths: [26, 9, 9],
      formatNumber: (n) => new Intl.NumberFormat("fr-CA", { maximumFractionDigits: 2 }).format(n),
    });
    expect(new TextDecoder("latin1").decode(bytes.slice(0, 8))).toBe("%PDF-1.4");
    const [page] = await readPdf(bytes);
    for (const text of ["Sommaire de la semaine", "Employé", "lun. 30 nov.", "Heures", "Personne Exemple", "Autre Personne Élevée", "7,5", "42"]) expect(page).toContain(text);
  });

  it("prints duration cells (minutes) as hours and minutes, 3h45 and not 3,75", async () => {
    expect(formatHm(225)).toBe("3h45");
    expect(formatHm(15)).toBe("0h15");
    expect(formatHm(-15)).toBe("-0h15");
    const bytes = buildPdfTable({ headers: [["Employé", "Payé", "Compteur (min)"]], rows: [["Personne Exemple", { v: 225, style: "duration" }, -7]], widths: [26, 9, 9] });
    const [page] = await readPdf(bytes);
    expect(page).toContain("3h45");
    expect(page).not.toContain("3,75");
    expect(page).toContain("-7");
  });

  it("repeats the headers on every page and numbers the pages", async () => {
    const rows = Array.from({ length: 120 }, (_, i) => [`Ligne ${i + 1}`, i]);
    const pages = await readPdf(buildPdfTable({ title: "Long", headers: [["Nom", "N"]], rows, widths: [20, 5], orientation: "portrait" }));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.every((page) => page.includes("Nom"))).toBe(true);
    expect(pages[0]).toContain(`1 / ${pages.length}`);
    expect(pages.join(" ")).toContain("Ligne 120");
  });

  it("escapes PDF syntax and replaces what Windows-1252 cannot print", () => {
    expect(pdfText("a(b)c\\")).toBe("a\\(b\\)c\\\\");
    expect(pdfText("1 234")).toBe("1 234");
    expect(pdfText("€ … ’")).toBe("\x80 \x85 \x92");
    expect(pdfText("日")).toBe("?");
    expect(pdfText("29 nov. → 5 déc.")).toBe("29 nov. - 5 d\xe9c.");
  });
});
