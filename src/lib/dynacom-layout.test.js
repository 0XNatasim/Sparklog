import { describe, expect, it } from "vitest";
import { chequeDate, legacyTalonSheet } from "./legacy-talon-render";
import { printedTaxable } from "./calcul-talon";
import { stubEmployerFromSettings } from "./paystub";

// The talon in the employer's layout (Dynacom « chèque avec deux talons »). Invented amounts and names only.
const talon = {
  header: { source: "calcul", employeeNumber: "07", name: "Personne Exemple", ref: "D0001-0003", date: "2027-01-07", periodStart: "2026-12-27", periodEnd: "2027-01-02", week: "1", gains: "1,000.00", retenues: "300.00", paieNette: "700.00", imposableFederal: "947.62", imposableProvincial: "1,100.00" },
  transactions: [{ description: "Salaire régulier fixe", unite: 20, taux: 50, montant: 1000 }],
  sommaire: [
    { key: "regularEarnings", description: "Salaire régulier", periode: 1000, cumulatif: 1000 },
    { key: "vacationPay", description: "Vacances", periode: 40, cumulatif: 40 },
    { key: "hoursYtd", description: "Heures", periode: 20, cumulatif: 20 },
  ],
};
const employer = stubEmployerFromSettings({ stub_address: "1, rue Exemple,\nVille, Québec A1A 1A1\n\nCanada", stub_phone: "555 555-5555", rbq_number: "0000-0000-00" });

describe("talon in the employer's layout", () => {
  it("prints the cheque date the way the employer does", () => {
    expect(chequeDate("2026-12-10")).toBe("10-déc-2026");
    expect(chequeDate("2027-01-07")).toBe("7-janv-2027");
    expect(chequeDate("")).toBe("");
  });

  it("prints the stub twice around the deposit advice", () => {
    const html = legacyTalonSheet(talon, employer);
    expect(html.match(/class="stub"/g)).toHaveLength(2);
    expect(html).toContain("NON-NÉGOCIABLE DOLLARS");
    expect(html).toContain("7-janv-2027");
    expect(html).toContain("1, rue Exemple,<br>Ville, Québec A1A 1A1<br>Canada<br>Tél.: 555 555-5555");
    expect(html.match(/D0001-0003/g).length).toBeGreaterThanOrEqual(5);
    expect(html).not.toContain("Aperçu");
  });

  it("prints the taxable gains and the RBQ licence in the header", () => {
    const html = legacyTalonSheet(talon, employer);
    expect(html).toContain("Gains imposables - Fédéral</span><span>$947.62");
    expect(html).toContain("Gains imposables - Provincial</span><span>$1,100.00");
    expect(html).toContain("RBQ #</span><span>0000-0000-00");
  });

  it("reads the Sommaire across two pairs of columns, without $", () => {
    const html = legacyTalonSheet(talon, employer);
    const firstRow = html.split("<tbody>")[2].split("</tr>")[0];
    expect(firstRow).toContain("Salaire régulier");
    expect(firstRow).toContain("Vacances");
    expect(firstRow).toContain("1,000.00");
    expect(firstRow).not.toContain("$");
    expect(html).toContain("20h00");
  });

  it("marks an aperçu", () => {
    expect(legacyTalonSheet({ ...talon, header: { ...talon.header, preview: true } }, employer)).toContain("Aperçu — semaine pas encore comptabilisée.");
  });
});

describe("printedTaxable", () => {
  it("federal = federal tax base less union dues, levy and fund; provincial = Québec tax base", () => {
    expect(printedTaxable({ taxable: { federal: 1000, quebec: 1100 } }, { federalDeduction: 52.38 })).toEqual({ imposableFederal: "947.62", imposableProvincial: "1,100.00" });
    expect(printedTaxable({ taxable: { federal: 2194, quebec: 2194 } }, null)).toEqual({ imposableFederal: "2,194.00", imposableProvincial: "2,194.00" });
    expect(printedTaxable({}, null)).toEqual({});
  });
});
