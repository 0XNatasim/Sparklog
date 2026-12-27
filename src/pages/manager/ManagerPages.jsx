import React, { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Info, Save } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useT } from "@/lib/use-t";
import { cn } from "@/lib/utils";
import { MANAGER_NAV_ITEMS, firstAllowedPath, hasNestedTabs, legacySectionTarget, oldPathTarget, resolveSection, resolveTab, tabAlias, visibleSections, visibleTabs } from "@/lib/manager-nav";
import { useSidebarTabs } from "@/components/manager/nav-context";
import { lazyPanel } from "@/components/lazy-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { isManagerRole } from "@/lib/roles";
import { useConfigTabBadges } from "@/lib/payroll-rates";

// Each page loads on first visit, so employees never download manager code and a
// manager only fetches the pages they open (each shows its own fallback meanwhile).
const LiveCrew = lazyPanel(() => import("@/components/LiveCrew"));
const WeekSnapshot = lazyPanel(() => import("@/components/WeekSnapshot"));
const TodoInbox = lazyPanel(() => import("@/components/manager/TodoInbox"));
const PayrollWeek = lazyPanel(() => import("@/components/manager/PayrollWeek"));
const EmployeesPanel = lazyPanel(() => import("@/components/EmployeesPanel"));
const CongesManager = lazyPanel(() => import("@/components/CongesManager"));
const HolidayEntryManager = lazyPanel(() => import("@/components/HolidayEntryManager"));
const FormsManager = lazyPanel(() => import("@/components/FormsManager"));
const ReferencesManager = lazyPanel(() => import("@/components/ReferencesManager"));
const PresetWorkOrdersManager = lazyPanel(() => import("@/components/PresetWorkOrdersManager"));
const PayrollRatesManager = lazyPanel(() => import("@/components/PayrollRatesManager"));
const SheetResend = lazyPanel(() => import("@/components/SheetResend"));
const PayConditionsManager = lazyPanel(() => import("@/components/manager/PayConditionsManager"));
const StatutoryRatesManager = lazyPanel(() => import("@/components/StatutoryRatesManager"));
const ContactsManager = lazyPanel(() => import("@/components/ContactsManager"));
const MissingDaysPanel = lazyPanel(() => import("@/components/manager/MissingDaysPanel"));
const GroupsManager = lazyPanel(() => import("@/components/GroupsManager"));
const BroadcastManager = lazyPanel(() => import("@/components/BroadcastManager"));
const UnlockDayManager = lazyPanel(() => import("@/components/UnlockDayManager"));
const SettingsPanel = lazyPanel(() => import("@/components/SettingsPanel"));
const PayrollEngineTester = lazyPanel(() => import("@/components/PayrollEngineTester"));
const TalonTab = lazyPanel(() => import("@/components/TalonTab"));
const DasTab = lazyPanel(() => import("@/components/DasTab"));
const RecordOfEmploymentTab = lazyPanel(() => import("@/components/RecordOfEmploymentTab"));
const CostingDashboard = lazyPanel(() => import("@/components/CostingDashboard"));
const PeriodSummary = lazyPanel(() => import("@/components/PeriodSummary"));
const WeekViewTab = lazyPanel(() => import("@/components/WeekViewTab"));
const CcqRatesPanel = lazyPanel(() => import("@/components/CcqRatesPanel"));
const AuditLog = lazyPanel(() => import("@/components/AuditLog"));
const PageViewsLog = lazyPanel(() => import("@/components/PageViewsLog"));
const EmployeeActivityLog = lazyPanel(() => import("@/components/EmployeeActivityLog"));
const InfraHealthCard = lazyPanel(() => import("@/components/InfraHealthCard"));
const InventoryMinimums = lazyPanel(() => import("@/components/InventoryMinimums"));
const MonthEndInventory = lazyPanel(() => import("@/components/MonthEndInventory"));
const InventoryScreenshotsPanel = lazyPanel(() => import("@/components/InventoryScreenshotsPanel"));
const InstalledItemsReport = lazyPanel(() => import("@/components/manager/InstalledItemsReport"));
const InstalledStockCompare = lazyPanel(() => import("@/components/manager/InstalledStockCompare"));
const EmergencyTimesheet = lazyPanel(() => import("@/components/EmergencyTimesheet"));
const PayRulesReference = lazyPanel(() => import("@/components/PayRulesReference"));
const TravelRulesManager = lazyPanel(() => import("@/components/manager/TravelRulesManager"));
const AccidentRegister = lazyPanel(() => import("@/components/manager/AccidentRegister"));
const FieldStats = lazyPanel(() => import("@/components/manager/FieldStats"));
const DownloadsHub = lazyPanel(() => import("@/components/manager/DownloadsHub"));
const NotesPanel = lazyPanel(() => import("@/components/manager/NotesPanel"));
const ForemanReportsPanel = lazyPanel(() => import("@/components/manager/ForemanReportsPanel"));
const OcrReadings = lazyPanel(() => import("@/components/manager/OcrReadings"));
const ExpenseClaims = lazyPanel(() => import("@/components/manager/ExpenseClaims"));
const ManagerDashboard = lazyPanel(() => import("@/pages/ManagerDashboard"));
const CcqJsonExport = lazyPanel(() => import("@/components/CcqJsonExport"));

// #/manager → first page the user may open; old `?section=` links keep working.
export function ManagerIndex() {
  const { role, adminSections } = useAuth();
  const { search } = useLocation();
  const legacy = legacySectionTarget(search);
  if (legacy) return <Navigate to={`/manager/${legacy}`} replace />;
  const first = firstAllowedPath(role, adminSections);
  return <Navigate to={first ? `/manager/${first}` : "/"} replace />;
}

// An old path (the V2 menu, removed in V2.4.186: a bookmark, an old link) → the page and tab that
// hold it now, keeping the query (employee, day, filter, job…).
export function OldPathRedirect() {
  const { pathname, search } = useLocation();
  const target = oldPathTarget(pathname.replace(/^\/manager\/?/, ""), search);
  return <Navigate to={target ? `/manager/${target}` : "/manager"} replace />;
}

// Setting forms stay readable; tables use the full width.
function Narrow({ children }) {
  return <div className="max-w-3xl">{children}</div>;
}

// « Semaine de l'équipe » (V2.4.463): the week snapshot as a page (it was « Équipe en direct », the board of the day,
// which the snapshot covers). An office admin with only the « Équipe en direct » grant keeps that board: the snapshot
// reads pay data (fixed pay, rounding) that only managers may read.
// Picking an employee opens their timesheet for that day (filters travel in the URL).
export function LivePage() {
  const navigate = useNavigate();
  const { role } = useAuth();
  if (isManagerRole(role)) {
    return (
      <WeekSnapshot
        onSelectEmployee={(userId, date) => {
          const params = new URLSearchParams({ emp: userId });
          if (date) params.set("date", date);
          params.set("tab", "timesheets");
          navigate(`/manager/v3/time?${params}`);
        }}
      />
    );
  }
  return (
    <LiveCrew
      onSelectEmployee={(userId, date) => {
        const params = new URLSearchParams({ emp: userId });
        if (date) params.set("date", date);
        params.set("tab", "timesheets");
        navigate(`/manager/v3/time?${params}`);
      }}
    />
  );
}

export const TodoPage = () => <TodoInbox />;
export const PayrollWeekPage = () => <PayrollPage Component={PayrollWeek} writes />;
const PayrollWeekV2 = (props) => <PayrollWeek {...props} v2 />;
export const PayrollWeekReviewPage = () => <PayrollPage Component={PayrollWeekV2} writes />;

// Inventaire: two tabs on top, the lists (as before) and « Appareils installés ».
const INVENTORY_TABS = { stock: () => <InventoryScreenshotsPanel />, installed: () => <InstalledItemsReport />, compare: () => <InstalledStockCompare /> };
export const InventoryPage = () => <TabbedPage itemId="inventory" content={INVENTORY_TABS} />;
export const InventoryMinimumsPage = () => <InventoryMinimums />;
export const MonthEndInventoryPage = () => <MonthEndInventory />;
export const AbsencesPage = () => <><CongesManager /><HolidayEntryManager /></>;
export const FormsPage = () => <FormsManager collapsible={false} />;
export const ReferencesPage = () => <ReferencesManager />;
export const MessagesPage = () => <Narrow><BroadcastManager /></Narrow>;
export const CostsPage = () => <CostingDashboard />;
export const CcqPage = () => <CcqRatesPanel />;
export const HealthPage = () => <InfraHealthCard />;
export const EmergencyPage = () => <EmergencyTimesheet />;
export const PayRulesPage = () => <PayRulesReference />;
export const TravelRulesPage = () => <TravelRulesManager />;
export const NotesPage = () => <NotesPanel />;
export const AccidentsPage = () => <AccidentRegister />;

// ── Paie: Méthode (Messier / Référence) is a page-level choice kept in the URL ──
const METHODS = ["messier", "book"];

function MethodNote({ method }) {
  const t = useT();
  return method === "messier" ? (
    <div className="rounded-lg border border-primary/40 bg-primary/10 p-3 text-xs">
      <div className="font-semibold">{t("payroll.messierNote.title")}</div>
      <p className="mt-1 text-muted-foreground">{t("payroll.messierNote.body")}</p>
    </div>
  ) : (
    <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
      <div className="font-semibold">{t("payroll.bookNote.title")}</div>
      <p className="mt-1">{t("payroll.bookNote.body")}</p>
    </div>
  );
}

// Méthode as a small control; its explanation opens from an « i » button. Closes on Escape or a
// click outside.
function CompactMethodBar({ method, onChange }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === "Escape") setOpen(false); };
    const onDown = (event) => { if (box.current && !box.current.contains(event.target)) setOpen(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);
  return (
    <div ref={box} className="relative flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-muted-foreground">{t("mgr.payroll.method")}</span>
      <div role="radiogroup" aria-label={t("mgr.payroll.method")} className="inline-flex rounded-md border bg-muted p-0.5">
        {METHODS.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={method === value}
            onClick={() => onChange(value)}
            className={cn(
              "min-h-8 rounded px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              method === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t(value === "messier" ? "mgr.payroll.messier" : "mgr.payroll.book")}
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-expanded={open}
        aria-label={t("mgr.nav3.methodInfo")}
        title={t("mgr.nav3.methodInfo")}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Info className="h-4 w-4" />
      </button>
      {open && (
        <div role="dialog" aria-label={t("mgr.nav3.methodInfo")} className="absolute left-0 top-full z-20 mt-1 w-[min(28rem,calc(100vw-2rem))] rounded-lg bg-popover shadow-lg">
          <MethodNote method={method} />
        </div>
      )}
    </div>
  );
}

// writes: the page records in the payroll ledger (Paie de la semaine, Calcul détaillé).
function PayrollPage({ Component, writes = false }) {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const method = METHODS.includes(params.get("method")) ? params.get("method") : "messier";
  const messier = method === "messier";
  function setMethod(value) {
    const next = new URLSearchParams(params);
    if (value === "messier") next.delete("method"); else next.set("method", value);
    setParams(next, { replace: true });
  }
  return (
    <div className="space-y-3">
      <CompactMethodBar method={method} onChange={setMethod} />
      {writes && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/50 bg-warning/10 p-3 text-xs text-warning">
          <Save className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t("mgr.payroll.writesNote")}</span>
        </div>
      )}
      <Component messier={messier} />
    </div>
  );
}

export function PayrollRoePage() {
  const t = useT();
  return (
    <div className="space-y-3">
      <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">{t("mgr.roe.note")}</div>
      <RecordOfEmploymentTab />
    </div>
  );
}

// ── Avancé › Journal: manager actions · employee activity ───────────────────
export function AuditPage() {
  const t = useT();
  const { role } = useAuth();
  const [params, setParams] = useSearchParams();
  const requestedView = params.get("view");
  const view = requestedView === "employees" || requestedView === "pages" ? requestedView : "managers";
  function setView(value) {
    const next = new URLSearchParams(params);
    if (value === "managers") next.delete("view"); else next.set("view", value);
    setParams(next, { replace: true });
  }
  return (
    <Tabs value={view} onValueChange={setView} className="w-full">
      <TabsList>
        <TabsTrigger value="managers">{t("audit.tabs.managers")}</TabsTrigger>
        <TabsTrigger value="employees">{t("audit.tabs.employees")}</TabsTrigger>
        {role === "owner" && <TabsTrigger value="pages">{t("audit.tabs.pages")}</TabsTrigger>}
      </TabsList>
      <TabsContent value="managers" className="mt-3"><AuditLog /></TabsContent>
      <TabsContent value="employees" className="mt-3"><EmployeeActivityLog /></TabsContent>
      {role === "owner" && <TabsContent value="pages" className="mt-3"><PageViewsLog /></TabsContent>}
    </Tabs>
  );
}

// ── Pages with tabs ─────────────────────────────────────────────────────────
// The active tab lives in the URL (?tab=); a tab this user may not open — or none at all — falls
// back to the first allowed one, and a page with no allowed tab sends back to #/manager. Only the
// active tab is mounted, so a tab loads its data only when it is opened. A page with many tabs
// (hasNestedTabs) also lists them in the sidebar; its horizontal row is hidden only where that sidebar
// is on screen (desktop, menu shown). A phone keeps the row: its menu is a closed drawer.
const navItem = (id) => MANAGER_NAV_ITEMS.find((item) => item.id === id);

function TabbedPage({ itemId, content }) {
  const t = useT();
  const { role, adminSections } = useAuth();
  const [params, setParams] = useSearchParams();
  const item = navItem(itemId);
  const tabs = visibleTabs(item, role, adminSections);
  const requested = params.get("tab");
  const active = resolveTab(item, role, adminSections, requested);
  const activeTab = tabs.find((tabItem) => tabItem.key === active) || null;
  // A group tab (Configuration › Paie…): its sections in a second row, the open one in ?sub=.
  const sections = visibleSections(activeTab, role, adminSections);
  const sub = resolveSection(activeTab, role, adminSections, params.get("sub"));
  const nested = hasNestedTabs(item);
  const menuShown = useSidebarTabs();
  // Configuration: the tab that holds a rate reminder shows the same badge as the menu entry.
  const configTabs = useConfigTabBadges();
  const sectionBadge = (key) => (itemId === "v3-config" && isManagerRole(role) ? configTabs[key] || 0 : 0);
  const tabBadge = (key) => {
    const tabItem = tabs.find((x) => x.key === key);
    return tabItem?.sections ? visibleSections(tabItem, role, adminSections).reduce((sum, s) => sum + sectionBadge(s.key), 0) : sectionBadge(key);
  };

  // Put the tab actually shown in the URL (replace: Back does not step through the correction).
  useEffect(() => {
    if (!active || requested === active) return;
    const next = new URLSearchParams(params);
    next.set("tab", active);
    // A former tab (« month ») may also choose the view of the tab that replaced it.
    const alias = tabAlias(item, requested);
    if (alias?.tab === active && alias.view) next.set("view", alias.view);
    if (alias?.tab === active && alias.sub) next.set("sub", alias.sub);
    setParams(next, { replace: true });
  }, [active, requested, params, setParams, item]);

  if (!active) return <Navigate to="/manager" replace />;

  function select(key) {
    const next = new URLSearchParams(params);
    next.set("tab", key);
    next.delete("sub");
    setParams(next);
  }

  function selectSection(key) {
    const next = new URLSearchParams(params);
    next.set("sub", key);
    setParams(next);
  }

  const Content = content[sub || active];
  return (
    <Tabs value={active} onValueChange={select} className="w-full">
      {tabs.length > 1 && (
        <TabsList className={cn("h-auto max-w-full flex-wrap justify-start", nested && menuShown && "md:hidden")}>
          {tabs.map((tabItem) => {
            // A real link: right-click / middle-click / Ctrl-click opens the tab in a separate browser tab.
            const search = new URLSearchParams(params);
            search.set("tab", tabItem.key);
            search.delete("snapshot");
            search.delete("sub");
            return (
              <TabsTrigger key={tabItem.key} value={tabItem.key} asChild>
                <Link
                  to={{ search: `?${search.toString()}` }}
                  onClick={(event) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0) event.preventDefault(); }}
                >
                  {t(tabItem.labelKey)}
                  {tabBadge(tabItem.key) > 0 && <Badge variant="destructive" className="ms-1.5 px-1.5">{tabBadge(tabItem.key)}</Badge>}
                </Link>
              </TabsTrigger>
            );
          })}
        </TabsList>
      )}
      <div className={tabs.length > 1 ? cn("mt-3", nested && menuShown && "md:mt-0") : undefined}>
        {sections.length > 1 && (
          <div role="group" aria-label={t(activeTab.labelKey)} className="mb-3 flex flex-wrap gap-1.5">
            {sections.map((section) => (
              <button
                key={section.key}
                type="button"
                aria-pressed={sub === section.key}
                onClick={() => selectSection(section.key)}
                className={cn(
                  "inline-flex min-h-8 items-center rounded-full border px-3 text-sm font-medium",
                  sub === section.key ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {t(section.labelKey)}
                {sectionBadge(section.key) > 0 && <Badge variant="destructive" className="ms-1.5 px-1.5">{sectionBadge(section.key)}</Badge>}
              </button>
            ))}
          </div>
        )}
        {Content ? <Content /> : null}
      </div>
    </Tabs>
  );
}

const TODO_TABS = { todo: TodoPage, receipts: () => <ManagerDashboard view="receipts" reviewFilters />, ocr: () => <OcrReadings />, expenses: () => <ExpenseClaims /> };
// Timesheets: cards with the employee's name first, the « Entrées à la main » filter, plain words.
const TIME_TABS = { timesheets: () => <ManagerDashboard view="timesheet" nameFirst manualFilter plainWords />, unlock: () => <Narrow><UnlockDayManager plainWords /></Narrow>, missing: () => <Narrow><MissingDaysPanel /></Narrow> };
// Calcul détaillé keeps the « writes » warning.
const PAY_HISTORY_TABS = {
  stubs: () => <PayrollPage Component={TalonTab} />,
  das: () => <PayrollPage Component={DasTab} />,
  roe: PayrollRoePage,
  calcul: () => <PayrollPage Component={PayrollEngineTester} writes />,
};
// Employés: one card per employee with tabs (it also holds Règles de temps and the TD1 forms).
// ?emp=<id> (global search): that person's card alone, already open, until « Voir tous les employés ».
function EmployeesTab() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const onlyId = params.get("emp");
  function showAll() {
    const next = new URLSearchParams(params);
    next.delete("emp");
    setParams(next);
  }
  return (
    <div className="space-y-3">
      {onlyId && <Button type="button" size="sm" variant="outline" onClick={showAll}>{t("search.showAllEmployees")}</Button>}
      <EmployeesPanel key={onlyId || "all"} tabbed onlyId={onlyId} />
    </div>
  );
}
const TEAM_TABS = { employees: () => <EmployeesTab />, absences: AbsencesPage, warehouses: () => <GroupsManager kind="warehouses" />, zones: () => <GroupsManager kind="zones" />, groups: () => <GroupsManager kind="groups" /> };
// One line under each report says what it shows (Coûts, Semaine / Mois and Sommaire are easy to confuse).
function ReportHint({ which, children }) {
  const t = useT();
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{t(`mgr.reports.hint.${which}`)}</p>
      {children}
    </div>
  );
}

// Semaine / Mois: the team's totals by CCQ week or by monthly CCQ period, the view in the URL (?view=month).
function PeriodReport() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "month" ? "month" : "week";
  function choose(next) {
    const p = new URLSearchParams(params);
    if (next === "month") p.set("view", "month"); else p.delete("view");
    setParams(p, { replace: true });
  }
  return (
    <ReportHint which="period">
      <div role="radiogroup" aria-label={t("mgr.reports.periodView")} className="inline-flex rounded-md border bg-background p-0.5">
        {["week", "month"].map((key) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={view === key}
            onClick={() => choose(key)}
            className={cn(
              "min-h-9 rounded px-4 text-sm font-semibold",
              view === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t(`mgr.nav3.tab.${key}`)}
          </button>
        ))}
      </div>
      <PeriodSummary mode={view} />
    </ReportHint>
  );
}

const REPORTS_TABS = {
  costs: () => <ReportHint which="costs"><CostsPage /></ReportHint>,
  stats: () => <FieldStats />,
  period: PeriodReport,
  grid: () => <ReportHint which="grid"><WeekViewTab /></ReportHint>,
  // CCQ export only: the DAS (already in Historique paie) and the « bientôt » bank card are left out.
  ccq: () => <CcqJsonExport lastFinishedMonth />,
  downloads: () => <DownloadsHub />,
  "sheet-resend": () => <Narrow><SheetResend /></Narrow>,
};
// No « Règles de temps » and no TD1 forms here: both are in each employee's card (Équipe › Employés).
const CONFIG_TABS = {
  settings: () => <Narrow><SettingsPanel taxForms={false} /></Narrow>, "ccq-rates": CcqPage, "pay-rules": PayRulesPage,
  forms: FormsPage, references: ReferencesPage, contacts: () => <ContactsManager />, "ot-presets": () => <Narrow><PresetWorkOrdersManager /></Narrow>, "payroll-rates": () => <Narrow><PayrollRatesManager /></Narrow>, "pay-conditions": () => <PayConditionsManager />, "statutory-rates": () => <Narrow><StatutoryRatesManager /></Narrow>,
};

const NOTES_TABS = { mine: NotesPage, foreman: () => <ForemanReportsPanel /> };
export const NotesTabsPage = () => <TabbedPage itemId="notes" content={NOTES_TABS} />;
export const TodoTabsPage = () => <TabbedPage itemId="todo" content={TODO_TABS} />;
export const TimeHubPage = () => <TabbedPage itemId="v3-time" content={TIME_TABS} />;
export const PayHistoryPage = () => <TabbedPage itemId="v3-pay-history" content={PAY_HISTORY_TABS} />;
export const TeamHubPage = () => <TabbedPage itemId="v3-team" content={TEAM_TABS} />;
export const ReportsHubPage = () => <TabbedPage itemId="v3-reports" content={REPORTS_TABS} />;
export const ConfigHubPage = () => <TabbedPage itemId="v3-config" content={CONFIG_TABS} />;
