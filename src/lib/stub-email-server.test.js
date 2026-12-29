// What the Edge Function send_pay_stubs sends (supabase/functions/_shared/stub_email.js and stub_pdf.js).
import * as PDFLib from "pdf-lib";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it, vi } from "vitest";
import { CALL_BUDGET_MS, mailFailure, sampleTalon, sendStubs, stubMessage } from "../../supabase/functions/_shared/stub_email.js";
import { buildStubPdf, headerFields, sommaireCells, transactionCells } from "../../supabase/functions/_shared/stub_pdf.js";
import { legacyTalonSheet } from "./legacy-talon-render";

const talon = {
  header: { ...sampleTalon().header, imposableFederal: "2,345.67", imposableProvincial: "2,456.78" },
  transactions: [
    { description: "Salaire régulier fixe — Résidentiel léger", unite: 40, taux: 50.17, montant: 2006.8 },
    { description: "Équipement de sécurité", unite: null, taux: 0.8, montant: 35.8 },
    { description: "Indemnité utilisation véhicule", unite: 412.5, taux: 0.62, montant: 255.75 },
  ],
  sommaire: [
    { key: "hoursYtd", description: "Heures", periode: 44.75, cumulatif: 1244.75 },
    { key: "medicInsurance", description: "Assurance MÉDIC", periode: 30.4, cumulatif: 912.33 },
    { key: "kmIndemnity", description: "Indemnité KM (utilisation véhicule personnel)", periode: 255.75, cumulatif: 5021.5 },
  ],
};
const employer = { name: "Messier Connexion inc.", addressLines: ["123 rue Exemple"], phone: "514-555-0100", rbq: "0000-0000-00" };

async function pdfText(bytes) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) text += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(" ") + " ";
  return { pages: doc.numPages, text: text.replace(/\s+/g, " ") };
}

describe("the PDF talon", () => {
  it("holds every figure of the printed talon, twice, on one page", async () => {
    const { pages, text } = await pdfText(await buildStubPdf(PDFLib, talon, employer));
    expect(pages).toBe(1);
    const html = legacyTalonSheet(talon, employer);
    const cells = [...headerFields(talon.header, employer).flat(2), ...talon.transactions.flatMap(transactionCells), ...talon.sommaire.flatMap(sommaireCells)].filter(Boolean);
    for (const cell of cells) {
      expect(text.split(cell).length - 1, cell).toBeGreaterThanOrEqual(2);
      expect(html.replace(/&#39;/g, "'"), cell).toContain(cell);
    }
    for (const line of [...employer.addressLines, "NON-NÉGOCIABLE", "7-janv-2027"]) expect(text).toContain(line);
  });

  it("goes on a second page instead of dropping lines, and survives letters the font does not have", async () => {
    const long = {
      header: { ...talon.header, name: "Ștefan Ćosić 李" },
      transactions: Array.from({ length: 40 }, (_, i) => ({ description: `Ligne ${i}`, unite: 1, taux: 1, montant: i })),
      sommaire: talon.sommaire,
    };
    const { pages, text } = await pdfText(await buildStubPdf(PDFLib, long, {}));
    expect(pages).toBeGreaterThan(1);
    expect(text.split("Ligne 39 ").length - 1).toBe(2);
    expect(text).toContain("Stefan Cosic ?");
  });
});

describe("the email", () => {
  it("names the period and holds no amount", () => {
    const m = stubMessage(talon.header, { name: "Personne\r\nBcc: x@x.test", from: "paie@example.com" });
    expect(m.subject).toBe("Talon de paie du 2026-12-27 au 2027-01-02");
    expect(m.text).toContain("Bonjour Personne Bcc: x@x.test,");
    expect(m.text).not.toMatch(/750|1,000|\$/);
  });

  it("tells a refusal (nothing left) from a lost answer (maybe delivered)", () => {
    expect(mailFailure({ code: "EAUTH", responseCode: 535 })).toMatchObject({ status: "failed", code: "auth", stop: true });
    expect(mailFailure({ responseCode: 550, response: "550 5.4.5 Daily user sending limit exceeded" })).toMatchObject({ status: "failed", code: "quota", stop: true });
    expect(mailFailure({ code: "EENVELOPE", responseCode: 553 })).toMatchObject({ status: "failed", code: "address", stop: false });
    expect(mailFailure({ responseCode: 552 })).toMatchObject({ status: "failed", code: "refused", stop: false });
    expect(mailFailure({ code: "ETIMEDOUT" })).toMatchObject({ status: "unknown", stop: true });
  });
});

describe("sendStubs", () => {
  const deps = (over = {}) => ({
    from: "paie@example.com",
    claim: vi.fn(async (id) => ({ id: `row-${id}`, email: `${id}@example.com`, name: id, talon })),
    finish: vi.fn(async () => {}),
    pdf: vi.fn(async () => new Uint8Array([1])),
    mail: vi.fn(async () => {}),
    ...over,
  });

  it("sends each person their own talon and records it", async () => {
    const d = deps();
    expect(await sendStubs(["a", "b"], d)).toEqual([{ user_id: "a", status: "sent", code: null }, { user_id: "b", status: "sent", code: null }]);
    expect(d.mail.mock.calls.map(([m]) => m.to)).toEqual(["a@example.com", "b@example.com"]);
    expect(d.mail.mock.calls[0][0].attachments).toHaveLength(1);
    expect(d.finish).toHaveBeenCalledWith("row-a", "sent", null);
  });

  it("never emails someone the database did not hand out", async () => {
    const d = deps({ claim: vi.fn(async () => ({ skipped: "already_sent" })) });
    expect(await sendStubs(["a"], d)).toEqual([{ user_id: "a", status: "skipped", code: "already_sent" }]);
    expect(d.mail).not.toHaveBeenCalled();
  });

  it("stops after a problem that touches everyone, without reserving the rest", async () => {
    const d = deps({ mail: vi.fn(async () => { throw Object.assign(new Error("x"), { code: "ETIMEDOUT" }); }) });
    expect(await sendStubs(["a", "b"], d)).toEqual([{ user_id: "a", status: "unknown", code: "connection" }, { user_id: "b", status: "not_tried", code: "connection" }]);
    expect(d.claim).toHaveBeenCalledTimes(1);
  });

  it("stops before the browser gives up waiting", async () => {
    let clock = 0;
    const d = deps({ now: () => clock, mail: vi.fn(async () => { clock += CALL_BUDGET_MS + 1; }) });
    expect((await sendStubs(["a", "b"], d)).map((r) => r.status)).toEqual(["sent", "not_tried"]);
  });
});
