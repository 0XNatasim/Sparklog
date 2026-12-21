import { describe, expect, it } from "vitest";
import { asciiText, buildDepositFile, cpaDate, DEPOSIT_BANKS, depositSettingsProblems, institutionId } from "./direct-deposit";

// Payments Canada Standard 005 file. Invented accounts, names and amounts only.
const settings = { bank: "bnc", originatorId: "1234567890", dataCentre: "00610", shortName: "EMPLOYEUR", returnInstitution: "006", returnTransit: "12345", returnAccount: "1111111" };
const person = (i, amount) => ({ name: `Personne Exemple ${i}`, reference: `EMP${i}`, amount, institution: "815", transit: "30001", account: `99${i}` });
const at = (record, from, to) => record.slice(from - 1, to); // 1-based positions, as in the standard

describe("Standard 005 helpers", () => {
  it("writes the date as 0yyddd", () => {
    expect(cpaDate("2027-01-07")).toBe("027007");
    expect(cpaDate("2026-12-31")).toBe("026365");
    expect(cpaDate("2028-12-31")).toBe("028366");
  });
  it("writes the institution as 0 + institution + transit", () => {
    expect(institutionId("815", "30001")).toBe("081530001");
    expect(institutionId("6", "1")).toBe("000600001");
  });
  it("removes accents", () => {
    expect(asciiText("Électricité Québec")).toBe("Electricite Quebec");
  });
  it("lists what the settings miss", () => {
    expect(depositSettingsProblems(settings)).toEqual([]);
    expect(depositSettingsProblems({})).toEqual(["bank", "originator", "dataCentre", "shortName", "returnAccount"]);
  });
  it("knows the five banks", () => {
    expect(Object.keys(DEPOSIT_BANKS)).toEqual(["desjardins", "bnc", "rbc", "td", "bmo"]);
    expect(DEPOSIT_BANKS.desjardins.dataCentre).toBe("81510");
  });
});

describe("buildDepositFile", () => {
  const file = buildDepositFile({ settings, fileNumber: 7, creationDate: "2027-01-05", payDate: "2027-01-07", longName: "Employeur inc.", items: [person(1, 1472.41), person(2, 0), person(3, 951.44)] });
  const [a, c, z] = file.lines;

  it("has records of 1 464 characters, CRLF between them", () => {
    expect(file.lines).toHaveLength(3);
    for (const r of file.lines) expect(r).toHaveLength(1464);
    expect(file.text.split("\r\n")).toHaveLength(4);
  });
  it("header A", () => {
    expect(at(a, 1, 1)).toBe("A");
    expect(at(a, 2, 10)).toBe("000000001");
    expect(at(a, 11, 20)).toBe("1234567890");
    expect(at(a, 21, 24)).toBe("0007");
    expect(at(a, 25, 30)).toBe("027005");
    expect(at(a, 31, 35)).toBe("00610");
    expect(at(a, 56, 58)).toBe("CAD");
  });
  it("credit C: payroll code, cents, funds date, institution, account; zero amounts left out", () => {
    expect(at(c, 1, 1)).toBe("C");
    expect(at(c, 2, 10)).toBe("000000002");
    expect(at(c, 11, 24)).toBe("12345678900007");
    expect(at(c, 25, 27)).toBe("200");
    expect(at(c, 28, 37)).toBe("0000147241");
    expect(at(c, 38, 43)).toBe("027007");
    expect(at(c, 44, 52)).toBe("081530001");
    expect(at(c, 53, 64)).toBe("991         ");
    expect(at(c, 65, 89)).toBe("0".repeat(25));
    expect(at(c, 105, 134).trim()).toBe("Personne Exemple 1");
    expect(at(c, 165, 174)).toBe("1234567890");
    expect(at(c, 175, 193).trim()).toBe("EMP1");
    expect(at(c, 194, 202)).toBe("000612345");
    // 2nd segment = the 3rd person (the 2nd is 0 $); the 3rd segment onwards is blank.
    expect(at(c, 265 + 3, 265 + 12)).toBe("0000095144");
    expect(at(c, 505, 1464).trim()).toBe("");
  });
  it("trailer Z: credit total and count", () => {
    expect(at(z, 1, 1)).toBe("Z");
    expect(at(z, 2, 10)).toBe("000000003");
    expect(at(z, 25, 46)).toBe("0".repeat(22));
    expect(at(z, 47, 60)).toBe("00000000242385");
    expect(at(z, 61, 68)).toBe("00000002");
    expect(at(z, 113, 1464).trim()).toBe("");
    expect(file.count).toBe(2);
    expect(file.totalCents).toBe(242385);
  });
  it("puts seven credits on two C records", () => {
    const big = buildDepositFile({ settings, fileNumber: 1, creationDate: "2027-01-05", payDate: "2027-01-07", items: Array.from({ length: 7 }, (_, i) => person(i, 10)) });
    expect(big.lines.map((r) => r[0]).join("")).toBe("ACCZ");
  });
  it("adds RBC's routing line and zero-fills its trailer", () => {
    const rbc = buildDepositFile({ settings: { ...settings, bank: "rbc", dataCentre: "00310" }, fileNumber: 1, creationDate: "2027-01-05", payDate: "2027-01-07", items: [person(1, 10)] });
    expect(rbc.lines[0]).toBe("$$AAPDCPA1464[PROD[NL$$");
    expect(at(rbc.lines[3], 113, 1464)).toBe("0".repeat(1352));
  });
  it("refuses incomplete settings and a file without a credit", () => {
    expect(() => buildDepositFile({ settings: { ...settings, dataCentre: "" }, fileNumber: 1, creationDate: "2027-01-05", payDate: "2027-01-07", items: [person(1, 10)] })).toThrow("deposit_settings:dataCentre");
    expect(() => buildDepositFile({ settings, fileNumber: 1, creationDate: "2027-01-05", payDate: "2027-01-07", items: [person(1, 0)] })).toThrow("deposit_no_credit");
  });
});
