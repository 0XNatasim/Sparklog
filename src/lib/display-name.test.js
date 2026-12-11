import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
import { MAX_DISPLAY_NAME, cleanDisplayName, displayName } from "./display-name";
import { matchesEmployeeSearch } from "./employees-panel";

describe("display name (0178)", () => {
  it("shows the display name, else the real name, else the e-mail", () => {
    expect(displayName({ display_name: "Personne Exemple", full_name: "PERSONNE EXEMPLE" })).toBe("Personne Exemple");
    expect(displayName({ display_name: "  ", full_name: "PERSONNE EXEMPLE" })).toBe("PERSONNE EXEMPLE");
    expect(displayName({ full_name: "", email: "a@x.test" })).toBe("a@x.test");
    expect(displayName(null, "?")).toBe("?");
  });
  it("cleans a typed name and clears it when empty or too long", () => {
    expect(cleanDisplayName("  Personne   Exemple ")).toBe("Personne Exemple");
    expect(cleanDisplayName("   ")).toBeNull();
    expect(cleanDisplayName("x".repeat(MAX_DISPLAY_NAME + 1))).toBeNull();
  });
  it("finds a person by the display name or the real name", () => {
    const person = { display_name: "Personne Exemple", full_name: "PERSONNE MODELE-ESSAI", email: "x@x.test" };
    expect(matchesEmployeeSearch(person, "exemple")).toBe(true);
    expect(matchesEmployeeSearch(person, "modele")).toBe(true);
    expect(matchesEmployeeSearch(person, "zzz")).toBe(false);
  });
  it("migration 0178 adds a nullable, bounded column", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20261210200000_0178_display_name.sql", import.meta.url), "utf8");
    expect(sql).toContain("add column if not exists display_name text");
    expect(sql).toContain("between 1 and 80");
  });
});

// The alias is a manager-screen label: nothing that leaves the app or is an official document may read it.
describe("the real name stays in downloads, exports and official documents", () => {
  const files = [
    "src/lib/week-export.js", "src/lib/overtime-export.js", "src/lib/weekly-report.js", "src/lib/ccq-export.js", "src/lib/paystub.js",
    "src/lib/calcul-talon.js", "src/lib/payroll-week.js", "src/lib/employer-cost.js", "src/lib/evidence-download.js",
    "src/components/PayStubPrint.jsx", "src/components/RecordOfEmploymentTab.jsx", "src/components/DasTab.jsx", "src/components/TalonTab.jsx",
    "src/components/CcqJsonExport.jsx", "src/components/manager/OcrDownload.jsx", "src/lib/ot-compare-export.js", "src/lib/ocr-sheet.js", "src/components/manager/PayrollWeek.jsx", "supabase/functions/push_approved_batch/index.ts",
  ];
  for (const file of files) {
    it(`${file} does not use the display name`, () => {
      const src = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
      expect(src).not.toContain("display_name");
      expect(src).not.toContain("display-name");
    });
  }
});
