import { displayName } from "@/lib/display-name";
import React, { useEffect, useState, useMemo } from "react";
import dayjs from "dayjs";
import { Card, CardContent } from "@/components/ui/card";
import { formatHM } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useHolidayDates } from "@/lib/company-holidays";
import { useT } from "@/lib/use-t";
import { addCalendarDays, companyDate } from "@/lib/company-time";
import { ccqWeekNumber, weekStartSundayD } from "@/lib/ccq-week";
import { buildWeekRows, loadWeekData, FOREMAN_MIN_HOURS } from "@/lib/week-rows";
import { ChevronLeft, ChevronRight, LockOpen } from "lucide-react";
import { supabase } from "@/supabaseClient";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  fetchWeekUnlocks, removeEmployeeDayUnlock, returnJobsForCorrection, submittedJobsOn, unlockEmployeeDay,
} from "@/lib/day-unlock";
import { lazyPanel } from "@/components/lazy-panel";
import { Button } from "@/components/ui/button";
import WeekDownload from "@/components/manager/WeekDownload";
import OvertimeDownload from "@/components/manager/OvertimeDownload";
import ApproveWeek from "@/components/manager/ApproveWeek";

// The employee card, loaded only when a name is clicked.
const EmployeesPanel = lazyPanel(() => import("@/components/EmployeesPanel"));

// Compact current-week (Sunday → Saturday) overview: per employee and per day, the total
// time, the number of ORs and a colour for saved (orange) / submitted (green) / missing (red).
// +7 / −7 (minutes; the unit is in the legend and the tooltip).
const signed = (minutes) => `${minutes > 0 ? "+" : minutes < 0 ? "−" : ""}${Math.abs(Math.round(minutes))}`;

// Weeks offered by the week filter, counting the current one (about three months back).
export const SNAPSHOT_WEEKS = 13;
// Weeks after this one in the picker (e.g. a dated fixed pay to check ahead).
export const SNAPSHOT_FUTURE_WEEKS = 2;

// weekOffset: the week shown first (0 = this week, -1 = last week); the filter at the top moves to any other.
export default function WeekSnapshot({ onSelectEmployee, weekOffset = 0 }) {
  const t = useT();
  const [offset, setOffset] = useState(weekOffset);
  const [people, setPeople] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [timeOff, setTimeOff] = useState([]);
  const [rounding, setRounding] = useState(new Map());
  const [fixedPay, setFixedPay] = useState([]); // employee_tax_profiles rows with a fixed weekly pay
  const [loadedWeek, setLoadedWeek] = useState(null); // week the rows shown belong to
  const [error, setError] = useState("");
  const [ficheId, setFicheId] = useState(null); // employee whose card is open in place of the table
  const [reloadKey, setReloadKey] = useState(0); // bumped when coming back, so a change made in the card shows
  const [unlocks, setUnlocks] = useState(new Map()); // days already reopened this week (« user_id|job_date »)
  // Red or orange square clicked: { employee, cell } — « voir les fiches » or « ouvrir la journée ».
  const [dayChoice, setDayChoice] = useState(null);
  const [dayBusy, setDayBusy] = useState(false);
  const [dayMessage, setDayMessage] = useState("");
  const [daySubmitted, setDaySubmitted] = useState([]); // jobs already submitted on the reopened day

  const today = companyDate();
  // CCQ non-worked days (jours fériés chômés, construction vacation): nobody is expected to work.
  const holidayDates = useHolidayDates();
  const holidays = useMemo(() => new Set(holidayDates), [holidayDates]);
  // offset: 0 = current week, -1 = last week, +1 = next week, … (Sunday → Saturday).
  const thisWeekStart = weekStartSundayD(today).format("YYYY-MM-DD");
  const weekStart = addCalendarDays(thisWeekStart, offset * 7);
  const weekChoices = useMemo(() => {
    const offsets = Array.from({ length: SNAPSHOT_WEEKS + SNAPSHOT_FUTURE_WEEKS }, (_, i) => SNAPSHOT_FUTURE_WEEKS - i);
    if (!offsets.includes(offset)) offsets.push(offset);
    return offsets.sort((a, b) => b - a).map((value) => {
      const start = addCalendarDays(thisWeekStart, value * 7);
      const end = addCalendarDays(start, 6);
      const tag = value === 0 ? ` · ${t("live.week.current")}` : value === -1 ? ` · ${t("live.week.previous")}` : value === 1 ? ` · ${t("live.week.next")}` : "";
      return { value, label: `${t("manager.weekShort")} ${ccqWeekNumber(dayjs(end))} · ${dayjs(start).format("D MMM")} → ${dayjs(end).format("D MMM")}${tag}` };
    });
  }, [thisWeekStart, offset, t]);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addCalendarDays(weekStart, i)), [weekStart]);
  const loading = loadedWeek !== weekStart;

  useEffect(() => {
    let alive = true;
    const weekEnd = days[6];
    fetchWeekUnlocks(supabase, { from: weekStart, to: weekEnd }).then((map) => { if (alive) setUnlocks(map); });
    loadWeekData(weekStart, weekEnd).then(([p, j, o, r, f]) => {
      if (!alive) return;
      setError(p.error || j.error ? (p.error || j.error).message : "");
      setPeople(p.data || []);
      setJobs(j.data || []);
      setTimeOff(o.data || []);
      setRounding(r);
      setFixedPay(f || []);
      setLoadedWeek(weekStart);
    });
    return () => { alive = false; };
  }, [days, weekStart, reloadKey]);

  const rows = useMemo(
    () => buildWeekRows({ people, jobs, timeOff, days, holidays, rounding, weekStart, fixedPay }),
    [people, jobs, timeOff, days, holidays, rounding, weekStart, fixedPay],
  );

  // Saturday and Sunday only when somebody has a day on them (a quiet weekend takes no room).
  const visibleDays = useMemo(() => days.filter((date) => {
    const weekday = dayjs(date).day();
    return (weekday >= 1 && weekday <= 5) || rows.some((row) => row.cells.some((cell) => cell.date === date && cell.count > 0));
  }), [days, rows]);

  // Nothing entered on a past weekday (red square).
  function isMissing(cell) {
    if (cell.status === "submitted" || cell.status === "saved" || cell.off || cell.notStarted || cell.left || cell.holiday) return false;
    const weekday = dayjs(cell.date).day();
    return cell.date < today && weekday >= 1 && weekday <= 5;
  }

  const unlockFor = (userId, date) => unlocks.get(`${userId}|${date}`) || null;

  function clickCell(employee, cell) {
    // Red (nothing entered) or orange (not submitted): ask what to do. Any other square opens the timesheets.
    if (cell.status === "saved" || isMissing(cell)) {
      setDayMessage("");
      setDaySubmitted([]);
      setDayChoice({ employee, cell });
      return;
    }
    onSelectEmployee?.(employee.id, cell.date);
  }

  function viewTimesheets() {
    const choice = dayChoice;
    setDayChoice(null);
    onSelectEmployee?.(choice.employee.id, choice.cell.date);
  }

  async function openDay() {
    const { employee, cell } = dayChoice;
    setDayBusy(true);
    try {
      await unlockEmployeeDay(supabase, employee.id, cell.date);
      setUnlocks((current) => new Map(current).set(`${employee.id}|${cell.date}`, { user_id: employee.id, job_date: cell.date, unlocked_until: null }));
      // A day with some work orders already submitted: those stay locked until they are returned.
      const submitted = await submittedJobsOn(supabase, employee.id, cell.date);
      setDaySubmitted(submitted);
      setDayMessage(t("live.week.day.opened"));
    } catch (e) {
      setDayMessage(e?.message || String(e));
    } finally {
      setDayBusy(false);
    }
  }

  async function closeDay() {
    const { employee, cell } = dayChoice;
    setDayBusy(true);
    try {
      await removeEmployeeDayUnlock(supabase, employee.id, cell.date);
      setUnlocks((current) => {
        const next = new Map(current);
        next.delete(`${employee.id}|${cell.date}`);
        return next;
      });
      setDaySubmitted([]);
      setDayMessage(t("live.week.day.closed"));
    } catch (e) {
      setDayMessage(e?.message || String(e));
    } finally {
      setDayBusy(false);
    }
  }

  async function returnSubmitted() {
    setDayBusy(true);
    try {
      const { done, failed } = await returnJobsForCorrection(supabase, daySubmitted);
      setDaySubmitted([]);
      setDayMessage(failed
        ? t("timeRules.reopenSubmittedPartial.plain", { done, failed })
        : t("timeRules.reopenSubmittedDone.plain", { count: done }));
      setReloadKey((value) => value + 1);
    } finally {
      setDayBusy(false);
    }
  }

  function cellClass(cell) {
    if (cell.status === "submitted") return "border-success/40 bg-success/15 text-success";
    if (cell.status === "saved") return "border-warning/40 bg-warning/15 text-warning";
    if (cell.off || cell.fixedHours > 0) return "border-info/30 bg-info/10 text-info";
    if (cell.notStarted) return "border-transparent bg-muted/30 text-muted-foreground";
    // A holiday is shown like a weekend: never « Rien d'entré ».
    if (cell.holiday) return "border-transparent bg-muted/30 text-muted-foreground";
    const weekday = dayjs(cell.date).day();
    if (cell.date < today && weekday >= 1 && weekday <= 5) return "border-destructive/40 bg-destructive/10 text-destructive";
    return "border-transparent bg-muted/30 text-muted-foreground";
  }

  // An employee's card, in place of the table; « Retour » brings the table back on the same week.
  if (ficheId) {
    const fiche = people.find((p) => p.id === ficheId);
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={() => { setFicheId(null); setReloadKey((k) => k + 1); }}>
            <ChevronLeft className="mr-1 h-4 w-4" />{t("live.week.backToSnapshot")}
          </Button>
          <span className="text-sm text-muted-foreground">{displayName(fiche)}</span>
        </div>
        <EmployeesPanel tabbed onlyId={ficheId} />
      </div>
    );
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-semibold">
              {t("live.week.title")} · {dayjs(weekStart).format("DD MMM")} → {dayjs(days[6]).format("DD MMM YYYY")}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{t("live.week.description")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-warning/15 px-2 py-0.5 text-warning">{t("live.week.legendSaved")}</span>
            <span className="rounded-full bg-success/15 px-2 py-0.5 text-success">{t("live.week.legendSubmitted")}</span>
            <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-destructive">{t("live.week.legendMissing")}</span>
            <span className="rounded-full bg-info/10 px-2 py-0.5 text-info">{t("live.week.legendOff")}</span>
            <span className="rounded-full px-2 py-0.5 text-red-600 ring-2 ring-inset ring-red-600" title={t("live.week.proofMissingTitle")}>{t("live.week.legendProofMissing")}</span>
            <span className="rounded-full px-2 py-0.5 text-muted-foreground"><span className="underline decoration-dotted underline-offset-2">8h00</span> {t("live.week.legendFirstTrip")}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="icon" aria-label={t("live.week.earlier")} disabled={offset <= -(SNAPSHOT_WEEKS - 1)} onClick={() => setOffset((value) => value - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <select
            aria-label={t("live.week.pick")}
            value={offset}
            onChange={(event) => setOffset(Number(event.target.value))}
            className="min-h-9 min-w-[16rem] flex-1 rounded-md border border-input bg-background px-2 text-sm sm:flex-none"
          >
            {weekChoices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select>
          <Button type="button" variant="outline" size="icon" aria-label={t("live.week.later")} disabled={offset >= SNAPSHOT_FUTURE_WEEKS} onClick={() => setOffset((value) => value + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <WeekDownload weekOffset={offset} />
          <OvertimeDownload weekOffset={offset} />
          <ApproveWeek weekStart={weekStart} weekEnd={days[6]} label={weekChoices.find((choice) => choice.value === offset)?.label || weekStart} onDone={() => setReloadKey((value) => value + 1)} />
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {rows.some((row) => row.round.days > 0) && <p className="text-xs text-muted-foreground">{t("rounding.week.note")}</p>}
        {loading && rows.length === 0 && <p className="text-sm text-muted-foreground">{t("common.working")}</p>}

        <div className={cn("overflow-x-auto", loading && rows.length > 0 && "pointer-events-none opacity-50")}>
          <table className="w-full min-w-[560px] border-separate border-spacing-1 text-xs">
            <thead>
              <tr className="text-muted-foreground">
                <th className="px-1 text-left font-medium">{t("live.week.employee")}</th>
                {visibleDays.map((date) => (
                  <th key={date} className={cn("px-1 font-medium capitalize", date === today && "text-foreground")}>
                    {dayjs(date).format("ddd D")}
                    {holidays.has(date) && <div className="text-xs font-normal normal-case">{t("live.week.holiday")}</div>}
                  </th>
                ))}
                <th className="px-1 text-right font-medium">{t("live.week.total")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ employee, cells, total, totalKm, round, hasDraft, foremanPaid, fixedPaid }) => (
                <tr key={employee.id}>
                  <td className="max-w-[180px] truncate px-1 text-sm font-semibold">
                    <button
                      type="button"
                      onClick={() => setFicheId(employee.id)}
                      title={t("live.week.openCard")}
                      className="max-w-full truncate text-left underline decoration-dotted underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {displayName(employee)}
                    </button>
                  </td>
                  {cells.filter((cell) => visibleDays.includes(cell.date)).map((cell) => (
                    <td key={cell.date} className="p-0">
                      <button
                        type="button"
                        onClick={() => clickCell(employee, cell)}
                        className={cn("relative flex min-h-8 w-full flex-wrap items-center justify-center gap-x-1.5 rounded-md border px-1 py-0.5 leading-tight hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", cellClass(cell), cell.proofMissing && "ring-2 ring-inset ring-red-600")}
                        title={cell.proofMissing ? t("live.week.proofMissingTitle") : undefined}
                      >
                        {unlockFor(employee.id, cell.date) && (
                          <span className="absolute right-0.5 top-0.5" title={t("live.week.day.openMark")}>
                            <LockOpen className="h-3 w-3" aria-hidden="true" /><span className="sr-only">{t("live.week.day.openMark")}</span>
                          </span>
                        )}
                        {cell.fixedHours > 0 && (
                          <span className="w-full text-[11px] font-semibold text-info" title={t("live.week.fixedTitle")}>{t("live.week.fixedDay", { time: formatHM(cell.fixedHours) })}</span>
                        )}
                        {cell.count > 0 ? (
                          <>
                            <span
                              className={cn("font-mono text-sm font-semibold", cell.unpaidTripMinutes > 0 && "underline decoration-dotted underline-offset-2")}
                              title={cell.unpaidTripMinutes > 0 ? t("live.week.firstTripTitle", { gross: formatHM(cell.grossHours), minutes: Math.round(cell.unpaidTripMinutes) }) : undefined}
                            >
                              {formatHM(cell.hours)}
                            </span>
                            <span className="text-[11px] opacity-80">{Math.round(cell.km)} km</span>
                            {cell.foremanTopUp && <span className="w-full text-[11px] font-semibold" title={t("live.week.foremanMinTitle")}>{t("live.week.foremanMin")}</span>}
                          </>
                        ) : (
                          cell.fixedHours > 0 ? null : <span className="text-sm">{cell.off ? t("live.week.off") : cell.holiday ? t("live.week.holiday") : cell.firstDay ? t("live.week.firstDay") : "—"}</span>
                        )}
                      </button>
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-1 text-right">
                    <span className="font-mono text-sm font-bold">{formatHM(total)}</span>
                    <span className="ms-1 text-[11px] text-muted-foreground">{Math.round(totalKm)} km</span>
                    {fixedPaid !== null && (
                      <div className="text-[11px] font-semibold leading-tight text-info" title={t("live.week.fixedTitle")}>
                        {t("live.week.fixedPaid", { time: formatHM(fixedPaid) })}
                      </div>
                    )}
                    {foremanPaid !== null && fixedPaid === null && (
                      <div className="text-[11px] leading-tight text-muted-foreground" title={t("live.week.foremanMinTitle")}>
                        {t("live.week.foremanPaid", { time: formatHM(foremanPaid) })}
                      </div>
                    )}
                    {round.days > 0 && (
                      <div className="text-[11px] leading-tight text-muted-foreground" title={t("rounding.help")}>
                        {t("rounding.week.paid", { time: formatHM(round.paid / 60) })}{hasDraft ? "*" : ""} · {t("rounding.week.line", { delta: signed(round.delta), counter: signed(round.counter) })}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Dialog open={Boolean(dayChoice)} onOpenChange={(open) => { if (!open && !dayBusy) setDayChoice(null); }}>
          {dayChoice && (() => {
            const { employee, cell } = dayChoice;
            const isOpen = Boolean(unlockFor(employee.id, cell.date));
            return (
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>{displayName(employee)} · <span className="capitalize">{dayjs(cell.date).format("dddd D MMMM")}</span></DialogTitle>
                  <DialogDescription>
                    {cell.status === "saved" ? t("live.week.day.notSubmitted", { count: cell.count }) : t("live.week.day.missing")}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 text-sm">
                  {isOpen && <p className="rounded-md border border-info/30 bg-info/10 px-3 py-2 text-info">{t("live.week.day.alreadyOpen")}</p>}
                  {dayMessage && <p className="rounded-md border bg-muted px-3 py-2 text-xs" role="status">{dayMessage}</p>}
                  {daySubmitted.length > 0 && (
                    <div className="space-y-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
                      <p>{t("live.week.day.submittedLocked", { count: daySubmitted.length })}</p>
                      <Button type="button" size="sm" variant="outline" disabled={dayBusy} onClick={returnSubmitted}>
                        {t("live.week.day.returnSubmitted", { count: daySubmitted.length })}
                      </Button>
                    </div>
                  )}
                  <div className="flex flex-col gap-2">
                    <Button type="button" variant="outline" disabled={dayBusy} onClick={viewTimesheets}>{t("live.week.day.view")}</Button>
                    {isOpen ? (
                      <Button type="button" variant="outline" className="text-destructive" disabled={dayBusy} onClick={closeDay}>
                        {dayBusy ? t("common.working") : t("live.week.day.close")}
                      </Button>
                    ) : (
                      <Button type="button" disabled={dayBusy} onClick={openDay}>
                        {dayBusy ? t("common.working") : t("live.week.day.open")}
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{t("live.week.day.help")}</p>
                </div>
              </DialogContent>
            );
          })()}
        </Dialog>
      </CardContent>
    </Card>
  );
}
