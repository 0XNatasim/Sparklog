import { displayName } from "@/lib/display-name";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronDown, Download, History, Pencil, Plus, Stethoscope, X } from "lucide-react";
import { supabase } from "../supabaseClient";
import Fold from "@/components/ui/fold";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/use-t";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { formatTimeOff, categoryLabel, matchesRecurrence, absenceRegister, absenceYears, TIME_OFF_CATEGORIES, TIME_OFF_COLUMNS, WEEKDAY_KEYS, WEEKDAY_PICKER } from "@/lib/timeoff";
import { useHolidayDates } from "@/lib/company-holidays";
import { companyDate } from "@/lib/company-time";
import { fetchFollowUps, saveFollowUp, FOLLOW_UP_MAX } from "@/lib/time-off-notes";
import TimeOffControls from "@/components/TimeOffControls";
import { ABSENCE_WIDTHS, absenceFileName, absenceHtml, absenceRows, absenceTable } from "@/lib/absence-export";
import { printOvertime } from "@/lib/overtime-export";
import { buildXlsx } from "@/lib/xlsx-write";
import { downloadFile, XLSX_TYPE } from "@/lib/download-file";

const ALL_EMPLOYEES = "__all__";
const hm = (value) => (value ? String(value).slice(0, 5) : "");

// Inline editor for one history row. Keeps the row's kind (days / hours / recurring) and
// rewrites its fields; exceptions that no longer fall on the recurrence are dropped.
function TimeOffEditForm({ row, followUp = "", onSaved, onCancel }) {
  const t = useT();
  const isRecurring = row.kind === "recurring_weekly";
  const isHours = !isRecurring && Boolean(row.start_time && row.end_time);
  const [category, setCategory] = useState(row.category);
  const [from, setFrom] = useState(row.start_date || "");
  const [to, setTo] = useState(row.end_date || "");
  const [start, setStart] = useState(hm(row.start_time));
  const [end, setEnd] = useState(hm(row.end_time));
  const [weekdays, setWeekdays] = useState(row.weekdays || []);
  const [noteText, setNoteText] = useState(followUp);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save() {
    let patch;
    if (isRecurring) {
      if (!from) return;
      if (weekdays.length === 0) { setErr(t("timeOff.weekdaysError")); return; }
      if (to && to < from) { setErr(t("timeOff.rangeError")); return; }
      const sorted = [...weekdays].sort((a, b) => a - b);
      const candidate = { ...row, start_date: from, end_date: to || null, weekdays: sorted };
      const kept = (row.exception_dates || []).filter((date) => matchesRecurrence(candidate, date));
      patch = { category, start_date: from, end_date: to || null, weekdays: sorted, exception_dates: kept.length ? kept : null };
    } else if (isHours) {
      if (!from || !start || !end || end <= start) { setErr(t("timeOff.hoursError")); return; }
      patch = { category, start_date: from, end_date: from, start_time: start, end_time: end };
    } else {
      if (!from) return;
      const last = to || from;
      if (last < from) { setErr(t("timeOff.rangeError")); return; }
      patch = { category, start_date: from, end_date: last };
    }
    setErr("");
    setBusy(true);
    const { error } = await supabase.from("employee_time_off").update(patch).eq("id", row.id);
    if (error) { setBusy(false); setErr(error.message); return; }
    if (noteText.trim() !== followUp.trim()) {
      const { error: noteError } = await saveFollowUp(row.id, noteText);
      if (noteError) { setBusy(false); setErr(noteError.message); return; }
    }
    setBusy(false);
    onSaved();
  }

  const toggleDay = (n) => setWeekdays((current) => (current.includes(n) ? current.filter((x) => x !== n) : [...current, n]));
  const field = (label, input) => (
    <label className="text-xs">
      <span className="mb-1 block text-muted-foreground">{label}</span>
      {input}
    </label>
  );

  return (
    <div className="space-y-2 rounded-md border bg-muted/30 p-3">
      <div className="flex flex-wrap items-end gap-2">
        {field(t("timeOff.category"), (
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
            {TIME_OFF_CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(c, t)}</option>)}
          </select>
        ))}
        {isHours
          ? field(t("timeOff.date"), <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9" />)
          : field(t(isRecurring ? "timeOff.effectiveFrom" : "timeOff.from"), <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9" />)}
        {!isHours && field(t(isRecurring ? "timeOff.untilOptional" : "timeOff.to"), <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9" />)}
        {isHours && field(t("timeOff.startTime"), <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="h-9" />)}
        {isHours && field(t("timeOff.endTime"), <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className="h-9" />)}
      </div>
      {isRecurring && (
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAY_PICKER.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => toggleDay(n)}
              aria-pressed={weekdays.includes(n)}
              className={`h-9 w-11 rounded-md border text-xs font-medium transition-colors ${weekdays.includes(n) ? "border-primary bg-primary/10 text-primary" : "bg-background hover:bg-accent"}`}
            >
              {t(`timeOff.weekdaysShort.${WEEKDAY_KEYS[n]}`)}
            </button>
          ))}
        </div>
      )}
      {field(t("timeOff.followUp"), (
        <textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} maxLength={FOLLOW_UP_MAX} rows={2} className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm" />
      ))}
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={save}>{busy ? t("common.saving") : t("common.save")}</Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>{t("common.cancel")}</Button>
      </div>
      {err && <p className="text-xs text-destructive">{err}</p>}
    </div>
  );
}

const fmtHours = (hours) => (hours ? String(hours).replace(".", ",") : "");
const entryDates = (entry) => {
  const dates = entry.start === entry.end ? entry.start : `${entry.start} → ${entry.end}`;
  return entry.startTime && entry.endTime ? `${dates} ${hm(entry.startTime)}–${hm(entry.endTime)}` : dates;
};

// Absence register: per employee and per calendar year (and per type: leave, vacation, absence, sick, part-time),
// how many entries, how many work days they cover and the hours of partial days, with every date. Built from the
// rows the tab already loaded (no extra query); informational, no pay effect. Downloadable as Excel or PDF.
function AbsenceRegister({ rows, nameById }) {
  const t = useT();
  const holidays = useHolidayDates();
  const currentYear = Number(companyDate().slice(0, 4));
  const [type, setType] = useState("all");
  const categories = type === "all" ? null : [type];
  const years = useMemo(() => absenceYears(rows, currentYear, categories), [rows, currentYear, type]); // eslint-disable-line react-hooks/exhaustive-deps
  const [year, setYear] = useState(currentYear);
  const [exportError, setExportError] = useState("");
  const nameOf = useCallback((id) => nameById.get(id) || id, [nameById]);
  const lines = useMemo(
    () => absenceRegister(rows, { year, holidays, categories }).sort((a, b) => String(nameOf(a.userId)).localeCompare(String(nameOf(b.userId)), "fr")),
    [rows, year, holidays, nameOf, type], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const total = lines.reduce((sum, line) => ({
    occurrences: sum.occurrences + line.occurrences,
    days: sum.days + line.days,
    hours: Math.round((sum.hours + line.hours) * 100) / 100,
  }), { occurrences: 0, days: 0, hours: 0 });
  const typeLabel = type === "all" ? t("conges.absAllTypes") : categoryLabel(type, t);

  function download(kind) {
    setExportError("");
    // The print window is opened inside the click so the browser does not block it.
    const win = kind === "pdf" ? window.open("", "_blank", "width=1100,height=800") : null;
    if (kind === "pdf" && !win) { setExportError(t("weeklyReport.popupBlocked")); return; }
    try {
      const flat = absenceRows(lines, nameOf, t);
      if (kind === "pdf") {
        printOvertime(win, absenceHtml({ rows: flat, year, typeLabel, t }));
      } else {
        const { headers, rows: body } = absenceTable(flat, t);
        downloadFile(buildXlsx({ rows: [...headers, ...body], headerRows: 1, widths: ABSENCE_WIDTHS, sheetName: `${t("conges.sickTitle")} ${year}`.slice(0, 31) }), absenceFileName(year, "xlsx"), XLSX_TYPE);
      }
    } catch (e) {
      try { win?.close(); } catch { /* already closed */ }
      setExportError(e?.message || t("conges.absFailed"));
    }
  }

  return (
    <Fold icon={Stethoscope} title={t("conges.sickTitle")}>
      <div className="-m-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">{t("conges.absTypeFilter")}</span>
              <select value={type} onChange={(e) => setType(e.target.value)} className="rounded-md border border-input bg-background px-2 py-1.5 text-sm">
                <option value="all">{t("conges.absAllTypes")}</option>
                {TIME_OFF_CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(c, t)}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">{t("conges.sickYear")}</span>
              <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded-md border border-input bg-background px-2 py-1.5 text-sm">
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline" disabled={lines.length === 0}>
                <Download className="mr-1 h-4 w-4" />{t("conges.sickExport")}<ChevronDown className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => download("xlsx")}>{t("conges.absExcel")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => download("pdf")}>{t("conges.absPdf")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {exportError && <p role="alert" className="border-b px-4 py-2 text-xs text-destructive">{exportError}</p>}
        <p className="border-b px-4 py-2 text-xs text-muted-foreground">{t("conges.sickHint")}</p>
        {lines.length === 0 ? (
          <div className="p-4 text-sm text-muted-foreground">{t("conges.sickEmpty", { year })}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-left font-semibold">{t("conges.sickEmployee")}</th>
                  <th className="px-2 py-2 text-right font-semibold">{t("conges.sickOccurrences")}</th>
                  <th className="px-2 py-2 text-right font-semibold">{t("conges.sickDays")}</th>
                  <th className="px-2 py-2 text-right font-semibold">{t("conges.sickHours")}</th>
                  <th className="px-4 py-2 text-left font-semibold">{t("conges.sickDetail")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {lines.map((line) => (
                  <tr key={line.userId} className="align-top">
                    <td className="px-4 py-2 font-medium">{nameOf(line.userId)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{line.occurrences}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{line.days || ""}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{fmtHours(line.hours)}</td>
                    <td className="px-4 py-2 text-xs text-muted-foreground">
                      {line.entries.map((entry) => (
                        <div key={entry.id}>
                          {type === "all" && <span className="font-semibold">{categoryLabel(entry.category, t)} · </span>}
                          {entryDates(entry)}
                          {entry.note && <span className="italic"> — {entry.note}</span>}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t bg-muted/40 font-semibold">
                <tr>
                  <td className="px-4 py-2">{t("conges.sickTotal")}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{total.occurrences}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{total.days || ""}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{fmtHours(total.hours)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </Fold>
  );
}

// Full Congés tab (manager dashboard): a complete history of everyone's time off first —
// filterable by employee and by category (leave / vacation / absence / sick / part-time) — then an
// add area. Backed by the same employee_time_off table as each employee's profile, so entries
// stay in sync both ways. Categories are informational (no pay effect).
export default function CongesManager() {
  const t = useT();
  const [confirm, confirmDialog] = useConfirmDialog();
  const [employees, setEmployees] = useState([]);
  const [rows, setRows] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [filterEmp, setFilterEmp] = useState("all");
  const [filterCat, setFilterCat] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [followUps, setFollowUps] = useState(() => new Map());

  const loadRows = useCallback(async () => {
    // Full history — past, current, upcoming, and recurring — newest first.
    const { data, error: e } = await supabase
      .from("employee_time_off")
      .select(TIME_OFF_COLUMNS)
      .order("start_date", { ascending: false });
    if (e) { setError(e.message); return; }
    setRows(data || []);
    setFollowUps(await fetchFollowUps());
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const { data: profs, error: pErr } = await supabase
          .from("profiles")
          .select("id, full_name, display_name, role, is_paused")
          .neq("role", "owner")
          .order("full_name", { ascending: true });
        if (pErr) throw pErr;
        if (cancelled) return;
        setEmployees(profs || []);
        await loadRows();
      } catch (e) {
        if (!cancelled) setError(e?.message || String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [loadRows]);

  async function remove(id) {
    if (!(await confirm(t("confirm.deleteTimeOff")))) return;
    const { error: e } = await supabase.from("employee_time_off").delete().eq("id", id);
    if (e) { setError(e.message); return; }
    await loadRows();
  }

  const nameById = useMemo(() => new Map(employees.map((e) => [e.id, displayName(e, e.id)])), [employees]);
  const selectedRows = useMemo(() => rows.filter((r) => r.user_id === selectedId), [rows, selectedId]);
  // « Tous les employés » = every active (not paused) account of the list, e.g. a day nobody worked.
  const activeIds = useMemo(() => employees.filter((e) => !e.is_paused).map((e) => e.id), [employees]);

  const history = useMemo(
    () => rows.filter((r) => (filterEmp === "all" || r.user_id === filterEmp) && (filterCat === "all" || r.category === filterCat)),
    [rows, filterEmp, filterCat],
  );
  // Recurring rules first (they stay in force), then one-off entries, each newest first.
  const recurring = useMemo(() => history.filter((r) => r.kind === "recurring_weekly"), [history]);
  const oneOff = useMemo(() => history.filter((r) => r.kind !== "recurring_weekly"), [history]);

  // Count per category (respecting the employee filter) for the quick summary chips.
  const counts = useMemo(() => {
    const scope = rows.filter((r) => filterEmp === "all" || r.user_id === filterEmp);
    const m = { all: scope.length };
    for (const c of TIME_OFF_CATEGORIES) m[c] = 0;
    for (const r of scope) m[r.category] = (m[r.category] || 0) + 1;
    return m;
  }, [rows, filterEmp]);

  const chip = (value, label) => (
    <button
      type="button"
      onClick={() => setFilterCat(value)}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${filterCat === value ? "border-primary bg-primary/10 text-primary" : "bg-background hover:bg-accent"}`}
    >
      {label} <span className="text-muted-foreground">({counts[value] ?? 0})</span>
    </button>
  );

  return (
    <div className="space-y-3">
      {/* Add / manage for one employee — first. */}
        {confirmDialog}
      <Fold icon={Plus} title={t("conges.addTitle")}>
        <div className="space-y-3">
          <label className="block text-xs sm:max-w-sm">
            <span className="text-muted-foreground">{t("conges.employee")}</span>
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
            >
              <option value="">{t("conges.employeePlaceholder")}</option>
              <option value={ALL_EMPLOYEES}>{t("conges.allActiveEmployees", { count: activeIds.length })}</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{displayName(e, e.id)}{e.is_paused ? ` — ${t("employees.paused")}` : ""}</option>)}
            </select>
          </label>
          {selectedId ? (
            <div className="rounded-lg border p-3">
              {selectedId === ALL_EMPLOYEES
                ? <TimeOffControls employeeIds={activeIds} onChanged={loadRows} />
                : <TimeOffControls employeeId={selectedId} rows={selectedRows} onChanged={loadRows} />}
            </div>
          ) : (
            <p className="flex items-center gap-2 text-xs text-muted-foreground"><CalendarDays className="h-4 w-4" />{t("conges.selectPrompt")}</p>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
      </Fold>

      {/* Sick-leave register (all absence types), per employee, type and year. */}
      {!loading && <AbsenceRegister rows={rows} nameById={nameById} />}

      {/* History of everyone — below the add card. */}
      <Fold icon={History} title={t("conges.historyTitle")}>
        <div className="-m-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
            <label className="text-xs">
              <select value={filterEmp} onChange={(e) => setFilterEmp(e.target.value)} className="rounded-md border border-input bg-background px-2 py-1.5 text-sm">
                <option value="all">{t("conges.allEmployees")}</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{displayName(e, e.id)}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5 border-b px-4 py-3">
            {chip("all", t("conges.allCategories"))}
            {TIME_OFF_CATEGORIES.map((c) => chip(c, categoryLabel(c, t)))}
          </div>
          {!loading && history.length === 0 && (
            <div className="p-4 text-sm text-muted-foreground">{t("conges.empty")}</div>
          )}
          {[["recurring", recurring], ["oneOff", oneOff]].map(([key, list]) => list.length > 0 && (
            <div key={key}>
              {recurring.length > 0 && oneOff.length > 0 && (
                <div className="border-b bg-muted/40 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t(key === "recurring" ? "conges.recurringHeading" : "conges.oneOffHeading")} ({list.length})
                </div>
              )}
              <div className="divide-y">
                {list.map((row) => (
                  <div key={row.id} className="px-4 py-2.5">
                    {editingId === row.id ? (
                      <TimeOffEditForm row={row} followUp={followUps.get(row.id) || ""} onCancel={() => setEditingId(null)} onSaved={async () => { setEditingId(null); await loadRows(); }} />
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{nameById.get(row.user_id) || row.user_id}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold uppercase">{categoryLabel(row.category, t)}</span>
                            {row.kind === "recurring_weekly" && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold uppercase text-primary">{t("timeOff.recurringTag")}</span>}
                            <span>{formatTimeOff(row, t)}</span>
                          </div>
                          {followUps.get(row.id) && (
                            <div className="mt-1 whitespace-pre-wrap rounded-md border-l-2 border-primary/60 bg-muted/40 px-2 py-1 text-xs text-foreground">
                              <span className="font-semibold">{t("timeOff.followUpShort")} : </span>{followUps.get(row.id)}
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center">
                          <button type="button" onClick={() => setEditingId(row.id)} aria-label={t("conges.edit")} title={t("conges.edit")} className="rounded p-1 text-muted-foreground hover:bg-accent"><Pencil className="h-4 w-4" /></button>
                          <button type="button" onClick={() => remove(row.id)} aria-label={t("common.cancel")} className="rounded p-1 text-muted-foreground hover:bg-accent"><X className="h-4 w-4" /></button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {loading && <div className="p-4 text-sm text-muted-foreground">{t("common.working")}</div>}
        </div>
      </Fold>
    </div>
  );
}
