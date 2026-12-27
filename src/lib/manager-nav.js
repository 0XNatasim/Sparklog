import { canAccessSection, isManagerRole, isOwnerRole } from "./roles";

// Gestion pages and their access rules.
//   grant — the GRANTABLE_ADMIN_SECTIONS id that also opens the page for an office admin;
//           null means manager/owner only (payroll, reports, settings, audit are never grantable).
//   ownerOnly — the page is reserved to the owner role (emergency timesheet).
// `path` is relative to #/manager. Keep ids in step with authorization-matrix.js.
//
// MANAGER_PAGES are the pages of the former menu (V2, removed in V2.4.186). Some are menu entries
// as they are (live, inventory, messages, journal, service status, emergency timesheet); the others
// are now tabs of a page and lend it their rule (`from`). Their old paths redirect (OLD_PATHS).
export const MANAGER_PAGES = Object.freeze([
  { id: "live", path: "live", grant: "live", labelKey: "mgr.nav.live" },
  { id: "timesheets", path: "timesheets", grant: "timesheet", labelKey: "mgr.nav.timesheets" },
  { id: "receipts", path: "receipts", grant: "notifications", labelKey: "mgr.nav.receipts" },
  { id: "unlock-day", path: "unlock-day", grant: "employees", labelKey: "mgr.nav.unlockDay" },
  { id: "employees", path: "employees", grant: "employees", labelKey: "mgr.nav.employees" },
  { id: "absences", path: "absences", grant: null, labelKey: "mgr.nav.absences" },
  // Inventaire: the screenshots of the employees' lists, and « Appareils installés » (Items captures, 0181). Manager / owner only.
  { id: "inventory", path: "inventory", grant: null, labelKey: "mgr.nav.inventory", tabs: [
    Object.freeze({ key: "stock", grant: null, labelKey: "mgr.nav3.tab.inventoryStock" }),
    Object.freeze({ key: "installed", grant: null, labelKey: "mgr.nav3.tab.installedItems" }),
    Object.freeze({ key: "compare", grant: null, labelKey: "mgr.nav3.tab.stockCompare" }),
  ] },
  { id: "payroll-calcul", path: "payroll/calcul", grant: null, labelKey: "mgr.nav.calcul" },
  { id: "payroll-stubs", path: "payroll/stubs", grant: null, labelKey: "mgr.nav.stubs" },
  { id: "payroll-das", path: "payroll/das", grant: null, labelKey: "mgr.nav.das" },
  { id: "payroll-roe", path: "payroll/roe", grant: null, labelKey: "mgr.nav.roe" },
  { id: "reports-costs", path: "reports/costs", grant: null, labelKey: "mgr.nav.costs" },
  { id: "reports-period", path: "reports/period", grant: null, labelKey: "mgr.nav.period" },
  { id: "reports-ccq", path: "reports/ccq", grant: null, labelKey: "mgr.nav.ccq" },
  { id: "reports-downloads", path: "reports/downloads", grant: null, labelKey: "mgr.nav.downloads" },
  { id: "messages", path: "messages", grant: "notifications", labelKey: "mgr.nav.messages" },
  { id: "config-settings", path: "config/settings", grant: null, labelKey: "mgr.nav.settings" },
  { id: "forms", path: "forms", grant: "forms", labelKey: "mgr.nav.forms" },
  { id: "references", path: "config/references", grant: null, labelKey: "mgr.nav.references" },
  { id: "advanced-audit", path: "advanced/audit", grant: null, labelKey: "mgr.nav.audit" },
  { id: "advanced-health", path: "advanced/health", grant: null, labelKey: "mgr.nav.health" },
  { id: "advanced-pay-rules", path: "advanced/pay-rules", grant: null, labelKey: "mgr.nav.payRules" },
  { id: "advanced-emergency", path: "advanced/emergency", grant: null, ownerOnly: true, labelKey: "mgr.nav.emergency" },
].map((item) => Object.freeze({ ...item, ...(item.tabs ? { tabs: Object.freeze(item.tabs) } : {}) })));

// ── Menu entries ────────────────────────────────────────────────────────────
// Related pages are grouped into pages with tabs (paths v3/… kept from Gestion V3, so links stay
// valid). A tab keeps the access rule of the page it comes from: `from` = that page's id, or an
// inline { grant, ownerOnly } rule. An entry with tabs opens when at least one of its tabs does.
const tab = (key, from, labelKey) => Object.freeze({ key, from, labelKey });
// A tab that gathers several pages (V2.4.463, fewer tabs): its `sections` show as a second row inside the tab
// (?sub=), each keeping its own rule. The tab opens when one of its sections does; an old ?tab=<section> link
// still opens that section (tabAlias).
const group = (key, labelKey, sections) => Object.freeze({ key, labelKey, sections: Object.freeze(sections) });

const MENU_ONLY_ITEMS = Object.freeze([
  { id: "todo", path: "todo", grant: null, labelKey: "mgr.nav.todo", tabs: [
    Object.freeze({ key: "todo", grant: null, labelKey: "mgr.nav3.tab.toApprove" }),
    tab("receipts", "receipts", "mgr.nav.receipts"),
    // OCR: what the reader found on each overtime proof, next to the work order (same rule as Justificatifs).
    tab("ocr", "receipts", "mgr.nav.ocr"),
    tab("expenses", "receipts", "mgr.nav.expenses"),
  ] },
  { id: "payroll-week", path: "payroll/week", grant: null, labelKey: "mgr.nav.payrollWeek" },
  // V2 (V2.4.466): the same payroll in a new layout, next to the original while the owner compares them.
  { id: "payroll-week-v2", path: "payroll/week-v2", grant: null, labelKey: "mgr.nav.payrollWeekV2" },
  // My own notes and reminders (0111): private to each manager / owner.
  // Notes › Contremaître (0134): the short reports of the foremen, read by the managers.
  { id: "notes", path: "notes", grant: null, labelKey: "mgr.nav3.notes", tabs: [
    Object.freeze({ key: "mine", grant: null, labelKey: "mgr.nav3.tab.myNotes" }),
    Object.freeze({ key: "foreman", grant: null, labelKey: "mgr.nav3.tab.foreman" }),
  ] },
  // Trajets, km et frais: one setting per employee and per line (NOOB.md étape 6). Manager / owner only.
  // Registre d'accidents (0120): managers / owner only; a badge counts the open files.
  { id: "accidents", path: "accidents", grant: null, labelKey: "mgr.nav3.accidents" },
  // Statistiques (V2.4.400): the Stats tab of the Google Sheet, computed in the app from the jobs. Manager / owner only.
  { id: "stats", path: "stats", grant: null, labelKey: "mgr.nav3.stats" },
  // Téléchargements (V2.4.386): the week summary, the overtime and the Justificatifs of one week, alone or in one ZIP.
  // Manager / owner only (it holds the pictures and the hours of everyone).
  { id: "downloads", path: "downloads", grant: null, labelKey: "mgr.nav.downloads" },
  { id: "v3-time", path: "v3/time", grant: null, labelKey: "mgr.nav.timesheets", tabs: [
    tab("timesheets", "timesheets", "mgr.nav.timesheets"),
    tab("unlock", "unlock-day", "mgr.nav3.tab.unlockDay"),
    // Jours sans saisie: the count of Avancé › Journal › Employés, with the dates (same rule).
    tab("missing", "advanced-audit", "mgr.nav3.tab.missingDays"),
  ] },
  { id: "v3-pay-history", path: "v3/pay-history", grant: null, labelKey: "mgr.nav3.payHistory", tabs: [
    tab("stubs", "payroll-stubs", "mgr.nav.stubs"),
    tab("das", "payroll-das", "mgr.nav.das"),
    tab("roe", "payroll-roe", "mgr.nav.roe"),
    tab("calcul", "payroll-calcul", "mgr.nav3.tab.calcul"),
  ] },
  { id: "v3-team", path: "v3/team", grant: null, labelKey: "mgr.nav.employees", tabs: [
    tab("employees", "employees", "mgr.nav.employees"),
    tab("absences", "absences", "mgr.nav.absences"),
    // Entrepôts (0177), zones de travail (0175) et groupes d'employés (0114), one tab since V2.4.463: same rule as Employés.
    group("groupings", "mgr.nav3.tab.groupings", [
      tab("warehouses", "employees", "mgr.nav3.tab.warehouses"),
      tab("zones", "employees", "mgr.nav3.tab.zones"),
      tab("groups", "employees", "mgr.nav3.tab.employeeGroups"),
    ]),
  ] },
  { id: "v3-reports", path: "v3/reports", grant: null, labelKey: "mgr.nav3.reports", tabs: [
    tab("costs", "reports-costs", "mgr.nav.costs"),
    // Statistiques (V2.4.400): its own menu entry in Équipe before V2.4.463.
    tab("stats", "stats", "mgr.nav3.stats"),
    group("period", "mgr.nav3.tab.totals", [
      tab("period", "reports-period", "mgr.nav3.tab.period"),
      tab("grid", "reports-period", "mgr.nav3.tab.grid"),
    ]),
    // Téléchargements (its own menu group before V2.4.463), the CCQ export and the Google Sheet re-send.
    group("exports", "mgr.nav3.tab.exports", [
      tab("downloads", "downloads", "mgr.nav.downloads"),
      tab("ccq", "reports-downloads", "mgr.nav3.tab.ccqExport"),
      tab("sheet-resend", "config-settings", "mgr.nav3.tab.sheetResend"),
    ]),
  ],
  // Semaine and Mois were two tabs before V2.4.191: their links open « Semaine / Mois » on that view.
  aliases: { week: { tab: "period" }, month: { tab: "period", view: "month" } } },
  // Configuration: 3 tabs since V2.4.463 (there were 11).
  { id: "v3-config", path: "v3/config", grant: null, labelKey: "mgr.nav3.config", tabs: [
    group("pay", "mgr.nav3.tab.payGroup", [
      // Conditions de paie: one table of the per-employee pay options and the Trajets et frais lines. Same access as Paramètres.
      tab("pay-conditions", "config-settings", "mgr.nav3.tab.payConditions"),
      // Taux et barèmes (0130): everyone with Paramètres reads, the owner edits.
      tab("payroll-rates", "config-settings", "mgr.nav3.tab.payrollRates"),
      // Barèmes annuels (0131): RRQ, AE, RQAP, impôts, FSS… one set per tax year; the owner enters next year's.
      tab("statutory-rates", "config-settings", "mgr.nav3.tab.statutoryRates"),
      tab("ccq-rates", "reports-ccq", "mgr.nav.ccq"),
      tab("pay-rules", "advanced-pay-rules", "mgr.nav.payRules"),
    ]),
    group("entry", "mgr.nav3.tab.entryGroup", [
      tab("settings", "config-settings", "mgr.nav.settings"),
      // OT prédéfinis (0124): the drop-down of the time entry. Manager / owner only, like Paramètres.
      tab("ot-presets", "config-settings", "mgr.nav3.tab.otPresets"),
      tab("forms", "forms", "mgr.nav.forms"),
    ]),
    group("refs", "mgr.nav3.tab.refsGroup", [
      tab("references", "references", "mgr.nav.references"),
      tab("contacts", "references", "mgr.nav3.tab.contacts"),
    ]),
  ] },
].map((item) => Object.freeze({ ...item, ...(item.tabs ? { tabs: Object.freeze(item.tabs) } : {}) })));

// Every page and menu entry (rules for the route guard and authorization-matrix.js).
export const MANAGER_NAV_ITEMS = Object.freeze([...MANAGER_PAGES, ...MENU_ONLY_ITEMS]);

const byId = new Map(MANAGER_NAV_ITEMS.map((item) => [item.id, item]));
const entry = (id) => byId.get(id);

// The menu: the day's work first (« Aujourd'hui »), the weekly payroll next; the rest closed.
// `open` = group expanded by default (a one-entry group always shows its entry).
export const MANAGER_NAV = Object.freeze([
  // « Semaine de l'équipe » (live) shows the week snapshot since V2.4.463; Feuilles de temps joined this group (the
  // « Temps » group held only it).
  { id: "today", labelKey: "mgr.group.today", open: true, items: [entry("todo"), entry("live"), entry("v3-time"), entry("notes")] },
  { id: "payroll", labelKey: "mgr.group.payroll", open: true, items: [entry("payroll-week"), entry("payroll-week-v2"), entry("v3-pay-history")] },
  { id: "team", labelKey: "mgr.group.team", open: false, items: [entry("v3-team"), entry("inventory"), entry("accidents"), entry("messages")] },
  { id: "reports", labelKey: "mgr.group.reports", open: false, items: [entry("v3-reports")] },
  { id: "config", labelKey: "mgr.group.config", open: false, items: [entry("v3-config")] },
  { id: "advanced", labelKey: "mgr.nav3.group.admin", open: false, items: [
    entry("advanced-audit"), entry("advanced-health"), entry("advanced-emergency"),
  ] },
]);

// Pages opened from a button of another page, not listed in the menu: title and access rule only
// (Inventaire › Minimums par entrepôt and Inventaire fin de mois, from the Inventaire page).
// Trajets et frais (V2.4.463: out of the menu, opened from Configuration › Paie › Conditions de paie).
export const MANAGER_SUBPAGES = Object.freeze([
  Object.freeze({ id: "advanced-travel-rules", path: "advanced/travel-rules", grant: null, labelKey: "mgr.nav3.travelRules", parent: "v3-config" }),
  Object.freeze({ id: "inventory-minimums", path: "inventory/minimums", grant: null, labelKey: "mgr.inventory.ratios.pageTitle", parent: "inventory" }),
  Object.freeze({ id: "inventory-month-end", path: "inventory/month-end", grant: null, labelKey: "monthEnd.manager.pageTitle", parent: "inventory" }),
]);

// The access rule a tab carries: its source page, its inline rule, or (a group) any of its sections.
function tabRule(t) {
  if (t.sections) return { tabs: t.sections };
  return t.from ? byId.get(t.from) : t;
}

// Sections of a group tab this user may open, in order ([] for a plain tab).
export function visibleSections(tabItem, role, adminSections) {
  return (tabItem?.sections || []).filter((s) => canOpenNavItem(role, adminSections, tabRule(s)));
}

// The section to show for `requested` (?sub=): it when allowed, else the first allowed one; null for a plain tab.
export function resolveSection(tabItem, role, adminSections, requested) {
  const allowed = visibleSections(tabItem, role, adminSections);
  return (allowed.find((s) => s.key === requested) || allowed[0] || null)?.key ?? null;
}

// Every page an entry shows, a group's sections in place of the group (authorization matrix, links).
export const leafTabs = (item) => (item?.tabs || []).flatMap((t) => t.sections || [t]);

// Leaf pages of an entry this user may open.
export function visibleLeafTabs(item, role, adminSections) {
  return leafTabs(item).filter((t) => canOpenNavItem(role, adminSections, tabRule(t)));
}

// A page with this many tabs or more shows them nested under its entry in the sidebar instead of a
// row of horizontal tabs (Rapports, Configuration, Historique paie); fewer keep the horizontal tabs.
export const NESTED_TABS_MIN = 4;
// Équipe keeps its row of tabs on top (Employés, Absences, Entrepôts, Zones, Groupes) whatever their number (V2.4.379);
// so does À traiter (À approuver, Justificatifs, OCR, Dépenses: V2.4.394).
// Rapports too since V2.4.463 (Coûts, Statistiques, Totaux, Exports: each a short row).
export const HORIZONTAL_TABS_PAGES = new Set(["v3-team", "todo", "v3-reports"]);
export const hasNestedTabs = (item) => !HORIZONTAL_TABS_PAGES.has(item?.id) && (item?.tabs?.length || 0) >= NESTED_TABS_MIN;

// Sidebar children of an entry for this user: its allowed tabs when it nests them, else none.
export function nestedTabs(item, role, adminSections) {
  return hasNestedTabs(item) ? visibleTabs(item, role, adminSections) : [];
}

// Route of a tab (the ?tab= the page itself reads).
export const tabPath = (item, key) => `/manager/${item.path}?tab=${encodeURIComponent(key)}`;

// Tabs of a menu entry this user may open, in order.
export function visibleTabs(item, role, adminSections) {
  return (item?.tabs || []).filter((t) => canOpenNavItem(role, adminSections, tabRule(t)));
}

// The tab to show for `requested` (?tab=): it when allowed, else the first allowed one, else null.
export function resolveTab(item, role, adminSections, requested) {
  const allowed = visibleTabs(item, role, adminSections);
  const key = tabAlias(item, requested)?.tab ?? requested;
  return (allowed.find((t) => t.key === key) || allowed[0] || null)?.key ?? null;
}

// A former tab key of this entry (old link or bookmark) → { tab, view? } it opens now; null otherwise.
export function tabAlias(item, requested) {
  if (!requested) return null;
  if (item?.aliases?.[requested]) return item.aliases[requested];
  if ((item?.tabs || []).some((t) => t.key === requested)) return null;
  // A former tab that is now a section of a group tab.
  const holder = (item?.tabs || []).find((t) => t.sections?.some((s) => s.key === requested));
  return holder ? { tab: holder.key, sub: requested } : null;
}

// Same rule as canAccessSection: the menu and the route guard cannot disagree.
export function canOpenNavItem(role, adminSections, item) {
  if (item.tabs) return item.tabs.some((t) => canOpenNavItem(role, adminSections, tabRule(t)));
  if (item.ownerOnly) return isOwnerRole(role);
  return item.grant ? canAccessSection(role, adminSections, item.grant) : isManagerRole(role);
}

export function visibleManagerNav(role, adminSections) {
  return MANAGER_NAV
    .map((group) => ({ ...group, items: group.items.filter((item) => canOpenNavItem(role, adminSections, item)) }))
    .filter((group) => group.items.length > 0);
}

const cleanPath = (path) => String(path || "").replace(/^\/+|\/+$/g, "");
const withQuery = (path, params) => {
  const query = params.toString();
  return query ? `${path}?${query}` : path;
};

// The menu entry at `path` (for the header title and the route guard).
export function findNavItem(path) {
  const clean = cleanPath(path);
  return MANAGER_NAV.flatMap((group) => group.items).find((item) => item.path === clean)
    || MANAGER_SUBPAGES.find((item) => item.path === clean) || null;
}

// First page the user may open — the landing page for #/manager (À traiter for managers).
export function firstAllowedPath(role, adminSections) {
  return visibleManagerNav(role, adminSections)[0]?.items[0]?.path || null;
}

// ── Old paths (the V2 menu, removed in V2.4.186) ────────────────────────────
// Bookmarks and old links open the page and tab that hold them now. Paths the menu still uses
// (live, inventory, messages, journal, service status, emergency timesheet) are not listed.
export const OLD_PATHS = Object.freeze({
  timesheets: { path: "v3/time", tab: "timesheets" },
  "unlock-day": { path: "v3/time", tab: "unlock" },
  receipts: { path: "todo", tab: "receipts" },
  employees: { path: "v3/team", tab: "employees" },
  absences: { path: "v3/team", tab: "absences" },
  payroll: { path: "v3/pay-history", tab: "stubs" },
  reports: { path: "v3/reports", tab: "costs" },
  config: { path: "v3/config", tab: "settings" },
  "payroll/stubs": { path: "v3/pay-history", tab: "stubs" },
  "payroll/das": { path: "v3/pay-history", tab: "das" },
  "payroll/roe": { path: "v3/pay-history", tab: "roe" },
  "payroll/calcul": { path: "v3/pay-history", tab: "calcul" },
  "reports/costs": { path: "v3/reports", tab: "costs" },
  "reports/period": { path: "v3/reports", tab: "period" }, // ?view=grid → Sommaire; ?view=month kept
  "reports/downloads": { path: "v3/reports", tab: "ccq" },
  "config/settings": { path: "v3/config", tab: "settings" },
  "config/rules": { path: "v3/team", tab: "employees" }, // Règles de temps: in each employee's card
  "reports/ccq": { path: "v3/config", tab: "ccq-rates" },
  "advanced/pay-rules": { path: "v3/config", tab: "pay-rules" },
  forms: { path: "v3/config", tab: "forms" },
  "config/references": { path: "v3/config", tab: "references" },
  // Téléchargements: a section of Rapports › Exports since V2.4.463.
  downloads: { path: "v3/reports", tab: "downloads" },
  stats: { path: "v3/reports", tab: "stats" },
});

// Where an old path + query lands now, keeping the other parameters (employee, day, filter, job,
// method…); null when `path` is not an old path.
export function oldPathTarget(path, search = "") {
  const clean = cleanPath(path);
  const eq = OLD_PATHS[clean];
  if (!eq) return null;
  const params = new URLSearchParams(search);
  let tabKey = eq.tab;
  if (clean === "reports/period") {
    // Semaine / mois's ?view=: « grid » is the Sommaire tab now, « month » the month view of Semaine / Mois.
    if (params.get("view") === "grid") tabKey = "grid";
    if (params.get("view") !== "month") params.delete("view");
  }
  params.set("tab", tabKey);
  return withQuery(eq.path, params);
}

// Old `/manager?section=…` links (bell notifications, bookmarks) → new route + query string.
const LEGACY_SECTIONS = {
  live: "live",
  timesheet: "timesheets",
  notifications: "receipts",
  overtime: "receipts",
  meals: "receipts",
  parking: "receipts",
  employees: "employees",
  conges: "absences",
  forms: "forms",
  settings: "config/settings",
  testing: "reports/costs",
};

export function legacySectionTarget(search) {
  const params = new URLSearchParams(search);
  const section = params.get("section");
  const path = section ? LEGACY_SECTIONS[section] : null;
  if (!path) return null;
  params.delete("section");
  if (["overtime", "meals", "parking"].includes(section)) params.set("filter", section);
  return oldPathTarget(path, params.toString()) || withQuery(path, params);
}
