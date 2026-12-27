import { describe, expect, it } from "vitest";
import { APPLICATION_ROLES, authorizationFor } from "./authorization-matrix";
import {
  MANAGER_NAV, MANAGER_NAV_ITEMS, MANAGER_PAGES, OLD_PATHS, canOpenNavItem, findNavItem, firstAllowedPath,
  hasNestedTabs, leafTabs, legacySectionTarget, nestedTabs, oldPathTarget, resolveSection, resolveTab, tabAlias, tabPath, visibleLeafTabs,
  visibleManagerNav, visibleSections, visibleTabs,
} from "./manager-nav";
import { GRANTABLE_ADMIN_SECTIONS } from "./roles";

const ids = (role, adminSections) => visibleManagerNav(role, adminSections).flatMap((g) => g.items.map((i) => i.id));
const entries = MANAGER_NAV.flatMap((group) => group.items);
const byId = (id) => MANAGER_NAV_ITEMS.find((item) => item.id === id);
const sourceOf = (t) => (t.from ? byId(t.from) : t);
const ROLES = ["employee", "foreman", "subcontractor_1", "manager", "owner"];
const ADMIN_GRANTS = [[], ...GRANTABLE_ADMIN_SECTIONS.map((s) => [s]), [...GRANTABLE_ADMIN_SECTIONS]];
const personas = [...ROLES.map((role) => [role, []]), ...ADMIN_GRANTS.map((grants) => ["admin", grants])];

// Pages (and their rules) a person reaches through the menu: entries without tabs + allowed tabs.
const reachable = (role, grants) => visibleManagerNav(role, grants).flatMap((group) => group.items).flatMap((item) => (
  // A page of the former menu with its own tabs (Inventaire › Listes · Appareils installés) counts as that page.
  item.tabs && !MANAGER_PAGES.includes(item) ? visibleLeafTabs(item, role, grants).map((t) => t.from || `inline:${t.key}`)
    : item.tabs ? (visibleTabs(item, role, grants).length ? [item.id] : []) : [item.id]
));

describe("Gestion menu", () => {
  it("has unique ids and paths", () => {
    expect(new Set(MANAGER_NAV_ITEMS.map((i) => i.id)).size).toBe(MANAGER_NAV_ITEMS.length);
    expect(new Set(MANAGER_NAV_ITEMS.map((i) => i.path)).size).toBe(MANAGER_NAV_ITEMS.length);
  });

  it("has 16 entries, each once, the day's work first", () => {
    const entryIds = entries.map((item) => item.id);
    expect(entryIds).toHaveLength(16);
    // V2.4.463: Feuilles de temps is in Aujourd'hui (no « Temps » group), Statistiques is a tab of Rapports.
    expect(MANAGER_NAV.find((group) => group.id === "today").items.map((item) => item.id)).toEqual(["todo", "live", "v3-time", "notes"]);
    expect(MANAGER_NAV.map((group) => group.id)).not.toContain("time");
    expect(entryIds).not.toContain("stats");
    expect(new Set(entryIds).size).toBe(entryIds.length);
    expect(firstAllowedPath("owner", [])).toBe("todo");
    expect(firstAllowedPath("manager", [])).toBe("todo");
  });

  it("Notes has two tabs, My notes and Foreman (0134), for the managers only", () => {
    const notes = byId("notes");
    expect(notes.tabs.map((t) => t.key)).toEqual(["mine", "foreman"]);
    expect(visibleTabs(notes, "manager", []).map((t) => t.key)).toEqual(["mine", "foreman"]);
    for (const role of ["employee", "foreman", "subcontractor_1"]) expect(visibleTabs(notes, role, [])).toEqual([]);
    expect(visibleTabs(notes, "admin", [...GRANTABLE_ADMIN_SECTIONS])).toEqual([]);
  });

  it("opens only Aujourd'hui and Paie by default", () => {
    expect(MANAGER_NAV.filter((group) => group.open).map((group) => group.id)).toEqual(["today", "payroll"]);
    const ids = MANAGER_NAV.map((group) => group.id);
    // Téléchargements is in Rapports › Exports since V2.4.463, not a group of its own.
    expect(ids).not.toContain("downloads");
    expect(ids.indexOf("reports")).toBe(ids.indexOf("team") + 1);
  });

  it("reaches every page, as an entry or as a tab (reports-period, references, employees and the journal as 2)", () => {
    const reached = reachable("owner", []);
    const unique = [...new Set(reached)];
    expect(unique.filter((id) => !id.startsWith("inline:")).sort())
      .toEqual(MANAGER_PAGES.map((item) => item.id).concat("payroll-week", "payroll-week-v2", "accidents", "downloads", "stats").sort());
    expect(reached.filter((id) => id === "reports-period")).toHaveLength(2); // Semaine / Mois · Sommaire
    expect(reached.filter((id) => id === "references")).toHaveLength(2); // Références · Contacts (same rows)
    expect(reached.filter((id) => id === "employees")).toHaveLength(4); // Employés · Entrepôts · Zones · Groupes (same rule)
    expect(reached.filter((id) => id === "advanced-audit")).toHaveLength(2); // Journal · Temps › Jours sans saisie
  });

  it("gives every tab the access rule of the page it comes from, for every role and grant", () => {
    for (const [role, grants] of personas) {
      for (const entry of entries) {
        for (const t of leafTabs(entry)) {
          const expected = canOpenNavItem(role, grants, sourceOf(t));
          expect(visibleLeafTabs(entry, role, grants).some((v) => v.key === t.key), `${role}[${grants}] ${entry.id}:${t.key}`).toBe(expected);
        }
        // A group tab opens when one of its sections does.
        for (const t of (entry.tabs || []).filter((x) => x.sections)) {
          const expected = t.sections.some((x) => canOpenNavItem(role, grants, sourceOf(x)));
          expect(visibleTabs(entry, role, grants).some((v) => v.key === t.key), `${role}[${grants}] ${entry.id}:${t.key}`).toBe(expected);
        }
        const anyTab = entry.tabs ? leafTabs(entry).some((t) => canOpenNavItem(role, grants, sourceOf(t))) : canOpenNavItem(role, grants, byId(entry.id));
        expect(canOpenNavItem(role, grants, entry), `${role}[${grants}] ${entry.id}`).toBe(anyTab);
      }
    }
  });

  it("lets a granted admin reach exactly the pages of their sections, nothing more", () => {
    for (const grants of ADMIN_GRANTS) {
      const expected = MANAGER_PAGES.filter((page) => canOpenNavItem("admin", grants, page)).map((page) => page.id).sort();
      expect([...new Set(reachable("admin", grants))].sort(), String(grants)).toEqual(expected);
    }
    expect([...new Set(reachable("admin", ["employees"]))].sort()).toEqual(["employees", "unlock-day"]);
    expect([...new Set(reachable("admin", ["notifications"]))].sort()).toEqual(["messages", "receipts"]);
    expect(firstAllowedPath("admin", ["live"])).toBe("live");
    expect(firstAllowedPath("admin", ["notifications"])).toBe("todo"); // its Justificatifs tab
    expect(firstAllowedPath("admin", [])).toBeNull();
  });

  it.each(["employee", "subcontractor_1", "admin"])("shows nothing to %s without a grant", (role) => {
    expect(ids(role, [])).toEqual([]);
    expect(firstAllowedPath(role, [])).toBeNull();
  });

  it("keeps the emergency timesheet owner-only and payroll, reports, settings and audit manager-only", () => {
    const all = [...GRANTABLE_ADMIN_SECTIONS];
    for (const role of ["employee", "subcontractor_1", "admin", "manager"]) expect(ids(role, all), role).not.toContain("advanced-emergency");
    expect(ids("owner", [])).toContain("advanced-emergency");
    for (const id of ["payroll-week", "payroll-week-v2", "v3-pay-history", "v3-reports", "advanced-audit", "advanced-health", "inventory", "notes", "accidents", "downloads"]) {
      expect(ids("admin", all), id).not.toContain(id);
    }
    expect(visibleLeafTabs(byId("v3-config"), "admin", all).map((t) => t.key)).toEqual(["forms"]);
    expect(visibleTabs(byId("v3-config"), "admin", all).map((t) => t.key)).toEqual(["entry"]);
  });

  it("agrees with the authorization matrix for every role and grant", () => {
    for (const role of APPLICATION_ROLES) {
      for (const section of GRANTABLE_ADMIN_SECTIONS) {
        const permissions = authorizationFor({ role, adminSections: [section] });
        for (const item of MANAGER_NAV_ITEMS.filter((i) => i.grant === section)) {
          expect(canOpenNavItem(role, [section], item), `${role}:${item.id}`).toBe(permissions.managementSections[section]);
        }
      }
    }
  });

  it("falls back from a forbidden or unknown ?tab= to the first allowed tab, and to none without access", () => {
    const config = byId("v3-config");
    expect(resolveTab(config, "manager", [], "references")).toBe("refs");
    expect(resolveTab(config, "manager", [], "nope")).toBe("pay");
    expect(resolveTab(config, "admin", ["forms"], "settings")).toBe("entry");
    const entry = config.tabs.find((t) => t.key === "entry");
    expect(resolveSection(entry, "admin", ["forms"], "settings")).toBe("forms");
    expect(resolveSection(entry, "manager", [], "ot-presets")).toBe("ot-presets");
    expect(resolveSection(entry, "manager", [], null)).toBe("settings");
    expect(resolveTab(config, "admin", ["live"], "forms")).toBeNull();
    const todo = byId("todo");
    expect(resolveTab(todo, "admin", ["notifications"], "todo")).toBe("receipts");
    expect(resolveTab(todo, "employee", [], null)).toBeNull();
  });

  it("opens Semaine / Mois for the former Semaine and Mois tabs (bookmarks, old links)", () => {
    const reports = byId("v3-reports");
    expect(resolveTab(reports, "manager", [], "week")).toBe("period");
    expect(resolveTab(reports, "manager", [], "month")).toBe("period");
    expect(tabAlias(reports, "month")).toEqual({ tab: "period", view: "month" });
    expect(tabAlias(reports, "costs")).toBeNull();
    expect(tabAlias(byId("v3-config"), "week")).toBeNull();
  });

  it("opens the section of a former tab now gathered in a group (V2.4.463)", () => {
    expect(tabAlias(byId("v3-config"), "pay-conditions")).toEqual({ tab: "pay", sub: "pay-conditions" });
    expect(tabAlias(byId("v3-config"), "pay")).toBeNull();
    expect(tabAlias(byId("v3-reports"), "grid")).toEqual({ tab: "period", sub: "grid" });
    expect(tabAlias(byId("v3-reports"), "period")).toBeNull();
    expect(tabAlias(byId("v3-reports"), "downloads")).toEqual({ tab: "exports", sub: "downloads" });
    expect(tabAlias(byId("v3-team"), "zones")).toEqual({ tab: "groupings", sub: "zones" });
    expect(resolveTab(byId("v3-team"), "manager", [], "groups")).toBe("groupings");
  });

  it("finds menu entries by path", () => {
    expect(findNavItem("/v3/pay-history/")?.id).toBe("v3-pay-history");
    expect(findNavItem("payroll/week")?.id).toBe("payroll-week");
    expect(findNavItem("payroll/das")).toBeNull(); // an old path: redirected, not a menu entry
    expect(findNavItem("nope")).toBeNull();
  });
});

describe("old paths (the V2 menu, removed in V2.4.186)", () => {
  const menuPaths = new Set(entries.map((item) => item.path));

  it("sends every former page to a menu entry, on a tab with the same access rule", () => {
    for (const page of MANAGER_PAGES) {
      if (menuPaths.has(page.path)) {
        expect(OLD_PATHS[page.path], page.path).toBeUndefined();
        continue;
      }
      const eq = OLD_PATHS[page.path];
      expect(eq, page.path).toBeTruthy();
      const entry = entries.find((item) => item.path === eq.path);
      const target = leafTabs(entry).find((t) => t.key === eq.tab);
      expect(target, page.path).toBeTruthy();
      expect(sourceOf(target).grant ?? null, page.path).toBe(page.grant ?? null);
    }
    for (const [path, eq] of Object.entries(OLD_PATHS)) {
      const entry = entries.find((item) => item.path === eq.path);
      expect(leafTabs(entry).some((t) => t.key === eq.tab), path).toBe(true);
    }
  });

  it("keeps the query of an old link", () => {
    expect(oldPathTarget("timesheets", "?emp=abc&date=2026-10-14")).toBe("v3/time?emp=abc&date=2026-10-14&tab=timesheets");
    expect(oldPathTarget("/payroll/stubs/", "")).toBe("v3/pay-history?tab=stubs");
    expect(oldPathTarget("config/references", "")).toBe("v3/config?tab=references");
    expect(oldPathTarget("config/rules", "")).toBe("v3/team?tab=employees");
    expect(oldPathTarget("receipts", "?filter=meals&job=9")).toBe("todo?filter=meals&job=9&tab=receipts");
    expect(oldPathTarget("reports/period", "?view=month")).toBe("v3/reports?view=month&tab=period");
    expect(oldPathTarget("reports/period", "?view=grid&week=2026-10-11")).toBe("v3/reports?week=2026-10-11&tab=grid");
    expect(oldPathTarget("reports/period", "")).toBe("v3/reports?tab=period");
    expect(oldPathTarget("reports/period", "?view=week")).toBe("v3/reports?tab=period");
    expect(oldPathTarget("payroll/das", "?method=book")).toBe("v3/pay-history?method=book&tab=das");
  });

  it("leaves current paths alone", () => {
    expect(oldPathTarget("live", "")).toBeNull();
    expect(oldPathTarget("v3/time", "?tab=timesheets")).toBeNull();
    expect(oldPathTarget("nope", "")).toBeNull();
  });
});

describe("legacy ?section= links", () => {
  it.each([
    ["?section=timesheet", "v3/time?tab=timesheets"],
    ["?section=employees", "v3/team?tab=employees"],
    ["?section=conges", "v3/team?tab=absences"],
    ["?section=settings", "v3/config?tab=settings"],
    ["?section=testing", "v3/reports?tab=costs"],
    ["?section=live", "live"],
    ["?section=meals&job=abc", "todo?job=abc&filter=meals&tab=receipts"],
    ["?section=overtime&job=1", "todo?job=1&filter=overtime&tab=receipts"],
    ["?section=parking", "todo?filter=parking&tab=receipts"],
    ["?section=timesheet&job=9", "v3/time?job=9&tab=timesheets"],
  ])("%s → %s", (search, target) => {
    expect(legacySectionTarget(search)).toBe(target);
  });

  it("ignores unknown or missing sections", () => {
    expect(legacySectionTarget("")).toBeNull();
    expect(legacySectionTarget("?section=bogus")).toBeNull();
  });
});

describe("tabs nested in the sidebar (4 tabs or more)", () => {
  it("nests only Historique paie (Rapports and Configuration have 3 tabs since V2.4.463)", () => {
    expect(entries.filter(hasNestedTabs).map((i) => i.id)).toEqual(["v3-pay-history"]);
  });

  it("lists, for a nested entry, the tabs the person may open, in order", () => {
    expect(nestedTabs(byId("v3-pay-history"), "manager", []).map((t) => t.key)).toEqual(["stubs", "das", "roe", "calcul"]);
    expect(nestedTabs(byId("v3-pay-history"), "employee", [])).toEqual([]);
  });

  it("gives Rapports 4 short tabs and Configuration 3, each holding its former tabs as sections", () => {
    const keys = (id) => byId(id).tabs.map((t) => [t.key, (t.sections || []).map((x) => x.key)]);
    expect(keys("v3-reports")).toEqual([["costs", []], ["stats", []], ["period", ["period", "grid"]], ["exports", ["downloads", "ccq", "sheet-resend"]]]);
    expect(keys("v3-config")).toEqual([
      ["pay", ["pay-conditions", "payroll-rates", "statutory-rates", "ccq-rates", "pay-rules"]],
      ["entry", ["settings", "ot-presets", "forms"]],
      ["refs", ["references", "contacts"]],
    ]);
    expect(visibleSections(byId("v3-config").tabs[0], "employee", [])).toEqual([]);
  });

  it("keeps horizontal tabs (no children) for pages of 3 tabs or fewer", () => {
    expect(nestedTabs(byId("v3-time"), "manager", [])).toEqual([]);
    expect(nestedTabs(byId("v3-team"), "manager", [])).toEqual([]);
  });

  it("links each child to its ?tab= and resolves it back", () => {
    for (const item of entries.filter(hasNestedTabs)) {
      for (const child of nestedTabs(item, "owner", [])) {
        const url = new URL(tabPath(item, child.key), "http://x");
        expect(url.pathname).toBe(`/manager/${item.path}`);
        expect(resolveTab(item, "owner", [], url.searchParams.get("tab"))).toBe(child.key);
      }
    }
  });
});

describe("sub-pages opened from a button", () => {
  it("resolves Inventaire › Minimums for the title and the guard, manager / owner only, and keeps it out of the menu", () => {
    const page = findNavItem("inventory/minimums");
    expect(page).toMatchObject({ id: "inventory-minimums", parent: "inventory" });
    expect(MANAGER_NAV.flatMap((group) => group.items).some((item) => item.path === "inventory/minimums")).toBe(false);
    expect(canOpenNavItem("manager", [], page)).toBe(true);
    expect(canOpenNavItem("owner", [], page)).toBe(true);
    for (const role of ["employee", "subcontractor_1", "admin"]) expect(canOpenNavItem(role, [...GRANTABLE_ADMIN_SECTIONS], page), role).toBe(false);
  });

  it("resolves Trajets et frais (out of the menu since V2.4.463) for the guard, manager / owner only", () => {
    const page = findNavItem("advanced/travel-rules");
    expect(page).toMatchObject({ id: "advanced-travel-rules", parent: "v3-config" });
    expect(entries.some((item) => item.path === "advanced/travel-rules")).toBe(false);
    expect(canOpenNavItem("owner", [], page)).toBe(true);
    for (const role of ["employee", "admin"]) expect(canOpenNavItem(role, [...GRANTABLE_ADMIN_SECTIONS], page), role).toBe(false);
  });

  it("resolves Inventaire › Inventaire fin de mois the same way (managers only, out of the menu)", () => {
    const page = findNavItem("inventory/month-end");
    expect(page).toMatchObject({ id: "inventory-month-end", parent: "inventory" });
    expect(MANAGER_NAV.flatMap((group) => group.items).some((item) => item.path === "inventory/month-end")).toBe(false);
    expect(canOpenNavItem("manager", [], page)).toBe(true);
    expect(canOpenNavItem("owner", [], page)).toBe(true);
    for (const role of ["employee", "subcontractor_1", "admin"]) expect(canOpenNavItem(role, [...GRANTABLE_ADMIN_SECTIONS], page), role).toBe(false);
  });
});

describe("Configuration › OT prédéfinis", () => {
  it("is a tab for the manager and the owner, never for an office admin", () => {
    for (const role of ["manager", "owner"]) expect(visibleLeafTabs(byId("v3-config"), role, []).map((tab) => tab.key), role).toContain("ot-presets");
    expect(visibleLeafTabs(byId("v3-config"), "admin", [...GRANTABLE_ADMIN_SECTIONS]).map((tab) => tab.key)).not.toContain("ot-presets");
  });
});

describe("Équipe tabs (V2.4.379)", () => {
  it("shows Employés, Absences and Groupes (Entrepôts, Zones, Groupes d'employés) as a row of tabs on top (V2.4.463)", () => {
    const team = byId("v3-team");
    expect(team.tabs.map((x) => x.key)).toEqual(["employees", "absences", "groupings"]);
    expect(team.tabs[2].sections.map((x) => x.key)).toEqual(["warehouses", "zones", "groups"]);
    expect(hasNestedTabs(team)).toBe(false);
    expect(nestedTabs(team, "manager", [])).toEqual([]);
  });
});

describe("Inventaire tabs", () => {
  it("shows Listes and Appareils installés to managers only", () => {
    const inventory = MANAGER_PAGES.find((item) => item.id === "inventory");
    expect(visibleTabs(inventory, "owner", []).map((t) => t.key)).toEqual(["stock", "installed", "compare"]);
    expect(visibleTabs(inventory, "manager", []).map((t) => t.key)).toEqual(["stock", "installed", "compare"]);
    for (const role of ["employee", "foreman", "subcontractor_1"]) expect(visibleTabs(inventory, role, [])).toEqual([]);
  });
});
