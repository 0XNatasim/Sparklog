// @vitest-environment jsdom
// A page with 4 tabs or more (Historique paie since V2.4.463) also lists its tabs in the desktop
// sidebar, so it hides its own row of tabs there (md:hidden) while that sidebar is shown. A phone always
// keeps the row: its menu is a drawer, closed while the page is read (V2.4.189).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { dictionaries } from "@/lib/i18n";
import { SidebarTabsContext } from "@/components/manager/nav-context";

const state = vi.hoisted(() => ({ auth: { role: "owner", adminSections: [] } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => state.auth }));
vi.mock("@/supabaseClient", () => ({ supabase: {} }));
// The tab contents are not under test: each lazy panel renders a placeholder.
vi.mock("@/components/lazy-panel", () => ({ lazyPanel: () => function Panel() { return <div data-testid="panel" />; } }));

const { ConfigHubPage, PayHistoryPage, ReportsHubPage, TeamHubPage, TimeHubPage } = await import("./ManagerPages");

const fr = (key) => dictionaries.fr[key];

function show(Page, path, sidebarShown) {
  render(
    <SidebarTabsContext.Provider value={sidebarShown}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/manager/*" element={<Page />} /></Routes>
      </MemoryRouter>
    </SidebarTabsContext.Provider>,
  );
  return screen.getByRole("tablist");
}

afterEach(cleanup);

describe("row of tabs of a page with many tabs", () => {
  it("is hidden on desktop only while the sidebar lists the tabs, never on a phone", () => {
    const row = show(PayHistoryPage, "/manager/v3/pay-history?tab=das", true);
    expect(row.className).toContain("md:hidden");
    expect(row.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(row.className).not.toContain("max-md:hidden");
    expect(screen.getByRole("tab", { name: fr("mgr.nav.das") }).getAttribute("aria-selected")).toBe("true");
  });

  it("comes back on desktop when the menu is folded away", () => {
    const row = show(PayHistoryPage, "/manager/v3/pay-history?tab=stubs", false);
    expect(row.className).not.toMatch(/hidden/);
  });

  it("stays for a page of 3 tabs or fewer", () => {
    for (const [Page, path] of [[TimeHubPage, "/manager/v3/time?tab=timesheets"], [ReportsHubPage, "/manager/v3/reports?tab=costs"], [ConfigHubPage, "/manager/v3/config"]]) {
      const row = show(Page, path, true);
      expect(row.className, path).not.toMatch(/hidden/);
      cleanup();
    }
  });
});

describe("Rapports › Semaine / Mois and Sommaire", () => {
  it("names the tabs Coûts, Statistiques, Totaux and Exports (V2.4.463)", () => {
    show(ReportsHubPage, "/manager/v3/reports?tab=costs", true);
    expect(screen.getAllByRole("tab").map((el) => el.textContent))
      .toEqual([fr("mgr.nav.costs"), fr("mgr.nav3.stats"), "Totaux", "Exports"]);
    expect(screen.getByText(fr("mgr.reports.hint.costs"))).toBeTruthy();
  });

  it("switches between the week and the month view, kept in the URL", () => {
    show(ReportsHubPage, "/manager/v3/reports?tab=period", true);
    const week = screen.getByRole("radio", { name: fr("mgr.nav3.tab.week") });
    const month = screen.getByRole("radio", { name: fr("mgr.nav3.tab.month") });
    expect(week.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(month);
    expect(month.getAttribute("aria-checked")).toBe("true");
    expect(week.getAttribute("aria-checked")).toBe("false");
  });

  it("opens the month view for a former « Mois » link", async () => {
    show(ReportsHubPage, "/manager/v3/reports?tab=month", true);
    await waitFor(() => expect(screen.getByRole("radio", { name: fr("mgr.nav3.tab.month") }).getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("tab", { name: "Totaux" }).getAttribute("aria-selected")).toBe("true");
  });
});

describe("tabs that gather several pages (V2.4.463)", () => {
  const sectionNames = () => screen.getAllByRole("button", { pressed: undefined }).filter((el) => el.hasAttribute("aria-pressed")).map((el) => el.textContent);
  const pressed = () => screen.getAllByRole("button").find((el) => el.getAttribute("aria-pressed") === "true")?.textContent;

  it("shows Totaux's two pages as a second row and opens Sommaire for a former ?tab=grid link", async () => {
    show(ReportsHubPage, "/manager/v3/reports?tab=grid", true);
    await waitFor(() => expect(screen.getByRole("tab", { name: "Totaux" }).getAttribute("aria-selected")).toBe("true"));
    expect(sectionNames()).toEqual([fr("mgr.nav3.tab.period"), "Sommaire"]);
    expect(pressed()).toBe("Sommaire");
    fireEvent.click(screen.getByRole("button", { name: fr("mgr.nav3.tab.period") }));
    expect(pressed()).toBe(fr("mgr.nav3.tab.period"));
  });

  it("puts Téléchargements, the CCQ export and Google Sheet under Exports", () => {
    show(ReportsHubPage, "/manager/v3/reports?tab=exports", true);
    expect(sectionNames()).toEqual([fr("mgr.nav.downloads"), fr("mgr.nav3.tab.ccqExport"), fr("mgr.nav3.tab.sheetResend")]);
  });

  it("gives Configuration 3 tabs and opens Conditions de paie for an old ?tab=pay-conditions link", async () => {
    show(ConfigHubPage, "/manager/v3/config?tab=pay-conditions", true);
    // (a rate reminder badge may follow « Paie »: the sum of its sections' badges)
    expect(screen.getAllByRole("tab").map((el) => el.textContent.replace(/\d+$/, ""))).toEqual(["Paie", "Saisie", "Références"]);
    await waitFor(() => expect(pressed()).toBe(fr("mgr.nav3.tab.payConditions")));
  });

  it("shows only Formulaires to an office admin with that grant, without a second row", () => {
    state.auth = { role: "admin", adminSections: ["forms"] };
    try {
      show(ConfigHubPage, "/manager/v3/config", true);
    } catch {
      // one tab only: no tablist row
    }
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryAllByRole("button").filter((el) => el.hasAttribute("aria-pressed"))).toEqual([]);
    state.auth = { role: "owner", adminSections: [] };
  });

  it("gathers Entrepôts, Zones and Groupes d'employés in Équipe › Groupes", () => {
    show(TeamHubPage, "/manager/v3/team?tab=zones", true);
    expect(screen.getAllByRole("tab").map((el) => el.textContent)).toEqual([fr("mgr.nav.employees"), fr("mgr.nav.absences"), "Groupes"]);
    expect(sectionNames()).toEqual(["Entrepôts", "Zones", "Groupes d'employés"]);
  });
});

describe("tabs are real links (open in a separate tab)", () => {
  it("gives every tab an address with its ?tab= and still switches on a plain click", () => {
    show(ReportsHubPage, "/manager/v3/reports?tab=costs", true);
    const tab = screen.getByRole("tab", { name: "Totaux" });
    expect(tab.tagName).toBe("A");
    expect(tab.getAttribute("href")).toContain("tab=period");
    fireEvent.mouseDown(tab, { button: 0 });
    fireEvent.click(tab, { button: 0 });
    expect(screen.getByRole("tab", { name: "Totaux" }).getAttribute("aria-selected")).toBe("true");
  });
});
