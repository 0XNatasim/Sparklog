import { describe, expect, it } from "vitest";
import { dictionaries } from "./i18n";
import {
  functionEntries, jobQuery, jobTarget, likePattern, parseQueryDate, personActions, recordEntries, searchFunctions, searchPeople,
  searchPersonActions, searchRecords,
} from "./global-search";
import { MANAGER_NAV, MANAGER_NAV_ITEMS, canOpenNavItem, resolveSection, resolveTab } from "./manager-nav";
import { GRANTABLE_ADMIN_SECTIONS } from "./roles";

const t = (key) => dictionaries.fr[key] ?? key;
const TODAY = "2026-12-27";
const PEOPLE = [
  { id: "a", full_name: "Alex Modèle", employee_number: "101", phone: "514 555-0101", role: "employee", is_paused: false },
  { id: "b", full_name: "Béa Exemple", display_name: "Béa", employee_number: "102", role: "employee", is_paused: false },
  { id: "c", full_name: "Alex Ancien", role: "employee", is_paused: true },
  { id: "d", full_name: "Sous Traitant", role: "subcontractor_1", is_paused: false },
];
const owner = functionEntries("owner", [], t);
const first = (query) => searchFunctions(owner, query)[0]?.id;

describe("functions", () => {
  it("lists every menu entry, with unique ids and labels that exist in both languages", () => {
    expect(new Set(owner.map((e) => e.id)).size).toBe(owner.length);
    for (const item of MANAGER_NAV.flatMap((g) => g.items)) expect(owner.some((e) => e.to.startsWith(`/manager/${item.path}`)), item.id).toBe(true);
    for (const lang of ["fr", "en"]) {
      for (const entry of functionEntries("owner", [], (key) => dictionaries[lang][key] ?? `MISSING ${key}`)) expect(`${entry.label} ${entry.trail}`).not.toContain("MISSING");
    }
  });

  it("opens the tab and section it names", () => {
    for (const entry of owner.filter((e) => e.to.includes("?"))) {
      const [path, search] = entry.to.split("?");
      const params = new URLSearchParams(search);
      const item = MANAGER_NAV_ITEMS.find((i) => `/manager/${i.path}` === path);
      expect(resolveTab(item, "owner", [], params.get("tab")), entry.id).toBe(params.get("tab"));
      if (params.get("sub")) expect(resolveSection(item.tabs.find((x) => x.key === params.get("tab")), "owner", [], params.get("sub"))).toBe(params.get("sub"));
    }
  });

  it("finds a page by its name, without accents, by the start of a word, or by another word for it", () => {
    expect(first("absences")).toBe("v3-team:absences");
    expect(first("releve emploi")).toBe("v3-pay-history:roe");
    expect(first("feuille de temps")).toContain("v3-time");
    expect(first("vacances")).toBe("v3-team:absences");
    expect(first("conditions paie")).toBe("v3-config:pay:pay-conditions");
    expect(searchFunctions(owner, "xyzzy")).toEqual([]);
  });

  it("never offers a page the person cannot open", () => {
    for (const grants of [[], ...GRANTABLE_ADMIN_SECTIONS.map((s) => [s])]) {
      for (const entry of functionEntries("admin", grants, t).filter((e) => e.to.startsWith("/manager/"))) {
        const item = MANAGER_NAV_ITEMS.find((i) => `/manager/${i.path}` === entry.to.split("?")[0]);
        expect(canOpenNavItem("admin", grants, item), `${grants} ${entry.id}`).toBe(true);
      }
    }
    expect(functionEntries("admin", ["forms"], t).map((e) => e.to).join()).not.toMatch(/payroll|pay-history/);
    expect(functionEntries("employee", [], t).every((e) => !e.to.startsWith("/manager"))).toBe(true);
    // The emergency timesheet is owner-only.
    expect(functionEntries("manager", [], t).some((e) => e.id === "advanced-emergency")).toBe(false);
  });
});

describe("people", () => {
  it("matches on the name (no accents), the number or the phone, active people first", () => {
    expect(searchPeople(PEOPLE, "alex").map((p) => p.id)).toEqual(["a", "c"]);
    expect(searchPeople(PEOPLE, "bea").map((p) => p.id)).toEqual(["b"]);
    expect(searchPeople(PEOPLE, "102").map((p) => p.id)).toEqual(["b"]);
    expect(searchPeople(PEOPLE, "(514) 555-0101").map((p) => p.id)).toEqual(["a"]);
  });

  it("lists the pages of a person, no pay page for a subcontractor and only the granted ones for an office admin", () => {
    expect(personActions(PEOPLE[0], "owner", []).map((a) => a.id)).toEqual(["card", "timesheets", "week", "history", "stubs", "pay-conditions", "view-as"]);
    expect(personActions(PEOPLE[3], "owner", []).map((a) => a.id)).not.toContain("stubs");
    expect(personActions(PEOPLE[0], "admin", ["timesheet"]).map((a) => a.id)).toEqual(["timesheets"]);
    for (const action of personActions(PEOPLE[0], "owner", [])) expect(dictionaries.fr[action.labelKey] && dictionaries.en[action.labelKey], action.id).toBeTruthy();
  });

  it("understands a name with a page: « alex modele talon »", () => {
    expect(searchPersonActions(PEOPLE, "talon alex modele", "owner", [], t).map((a) => a.id)).toEqual(["a:stubs"]);
    expect(searchPersonActions(PEOPLE, "alex modele", "owner", [], t)).toEqual([]);
  });
});

describe("jobs", () => {
  it("reads a day in the query", () => {
    expect(parseQueryDate("2026-12-03", TODAY)).toEqual({ date: "2026-12-03", rest: "" });
    expect(parseQueryDate("Alex 12 décembre", TODAY)).toEqual({ date: "2026-12-12", rest: "alex" });
    expect(parseQueryDate("1er août 2025", TODAY).date).toBe("2025-08-01");
    expect(parseQueryDate("December 12", TODAY).date).toBe("2026-12-12");
    expect(parseQueryDate("hier", "2027-01-01").date).toBe("2026-12-31");
    // Without a year: the latest one that is not to come.
    expect(parseQueryDate("30 décembre", TODAY).date).toBe("2025-12-30");
    for (const text of ["31 février", "12 marteau", "4210456", "JOB 12"]) expect(parseQueryDate(text, TODAY).date, text).toBeNull();
  });

  it("asks for a day, a person's day, or an OT number", () => {
    expect(jobQuery("12 décembre", PEOPLE, TODAY)).toEqual({ date: "2026-12-12", userIds: null, ot: null });
    expect(jobQuery("béa 12 déc", PEOPLE, TODAY)).toEqual({ date: "2026-12-12", userIds: ["b"], ot: null });
    expect(jobQuery("inconnu 12 déc", PEOPLE, TODAY)).toBeNull();
    expect(jobQuery(" 4210456 ", PEOPLE, TODAY)).toEqual({ date: null, userIds: null, ot: "4210456" });
    expect(jobQuery("42", PEOPLE, TODAY)).toBeNull();
  });

  it("searches the typed text as is, and opens the job in its employee's day", () => {
    expect(likePattern("50%_a*\\")).toBe("%50\\%\\_a\\\\%");
    expect(jobTarget({ id: "j1", user_id: "a", job_date: "2026-12-12" })).toBe("/manager/v3/time?tab=timesheets&emp=a&date=2026-12-12&job=j1");
  });
});

describe("records", () => {
  it("finds a contact, a form, an entrepôt and a pay rule", () => {
    const entries = recordEntries({
      references: [{ id: "r", section: "contacts", title: "Fournisseur", blocks: [{ type: "contact", name: "Personne Exemple", phone: "514 555-0199" }] }, { id: "g", section: "guide", title: "Guide thermostat" }],
      forms: [{ form_id: "f", name_fr: "Demande de vacances", name_en: "Vacation request" }],
      warehouses: [{ id: "w", name: "Laval" }],
      payRules: [{ id: "meals", rows: [{ id: "supper", label: "Souper", value: "10 h 15" }] }],
    }, t, true);
    const ids = (query) => searchRecords(entries, query).map((e) => e.id);
    expect(ids("personne")).toEqual(["contact:r:0"]);
    expect(ids("5145550199")).toEqual(["contact:r:0"]);
    expect(ids("thermostat")).toEqual(["reference:g"]);
    expect(ids("vacation")).toEqual(["form:f"]);
    expect(ids("laval")).toEqual(["warehouse:w"]);
    expect(ids("souper")).toEqual(["rule:meals:supper"]);
  });
});
