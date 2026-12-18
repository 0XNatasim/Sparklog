import { describe, expect, it } from "vitest";
import { PUBLISHED_SCALES, publishedScale } from "./published.js";
import { RULE_SECTIONS, bracketConstants, serializeRules, validateRuleData } from "./rule-overrides.js";
import { dataToTexts, textsToData } from "@/lib/statutory-fields";

describe("published scales", () => {
  it("every published scale passes the app's own validation", () => {
    for (const data of Object.values(PUBLISHED_SCALES)) expect(validateRuleData(data)).toEqual([]);
  });

  it("2027 has every section of the screen, in the coded shape", () => {
    const data = publishedScale(2027);
    expect(Object.keys(data).sort()).toEqual([...RULE_SECTIONS].sort());
    const base = serializeRules();
    expect(textsToData(dataToTexts(data), base)).toEqual(data);
  });

  it("2027 figures read from T4127 (janvier 2027) and TP-1015.F (2027-01)", () => {
    const d = publishedScale(2027);
    expect(d.quebecTax.brackets.map((b) => b.upTo)).toEqual([56055, 112105, 136410, null]);
    expect(d.quebecTax.brackets.map((b) => b.rate)).toEqual([0.14, 0.19, 0.24, 0.2575]);
    expect(d.quebecTax.basicPersonalAmount).toBe(19549);
    expect(d.quebecTax.workerDeduction).toBe(1495);
    expect(d.federalTax.brackets.map((b) => b.K)).toEqual([0, 3903, 10508, 16092, 26701]);
    expect(d.rrq.ympe).toBe(76700);
    expect(d.rrq.tier2.upperLimit).toBe(87400);
    expect(d.ei.employeeMaximum).toBe(913.32);
    expect(d.rqap.employeeMaximum).toBe(455.8);
  });

  it("K constants: federal rounded to the dollar (T4127), Québec cents dropped (TP-1015.F 2027-01 p. 5)", () => {
    const ksOf = (name) => {
      const list = publishedScale(2027)[name].brackets;
      return [list, bracketConstants(list.map((b, i) => ({ ...b, upTo: i === list.length - 1 ? 0 : b.upTo })))];
    };
    const [fed, fedK] = ksOf("federalTax");
    expect(fed.map((b) => b.K)).toEqual(fedK.map(Math.round));
    const [qc, qcK] = ksOf("quebecTax");
    qc.forEach((b, i) => expect(Math.abs(b.K - qcK[i])).toBeLessThan(1));
    expect(qc.map((b) => b.K)).toEqual([0, 2802, 8408, 10795]);
  });

  it("a year without published figures has none", () => {
    expect(publishedScale(2031)).toBeNull();
  });
});
