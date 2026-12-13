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
import { efficiencyText, fieldEfficiency } from "@/lib/field-efficiency";
import { ChevronLeft, ChevronRight } from "lucide-react";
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

// weekOffset: the week shown first (0 = this week, -1 = last week); the filter at the top moves to any other.
export default function WeekSnapshot({ onSelectEmployee, weekOffset = 0 }) {
  const t = useT();
  const [offset, setOffset] = useState(weekOffset);
  const [people, setPeople] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [timeOff, setTimeOff] = useState([]);
  const [rounding, setRounding] = useState(new Map());
  const [loadedWeek, setLoadedWeek] = useState(null); // week the rows shown belong to
  const [error, setError] = useState("");
  const [ficheId, setFicheId] = useState(null); // employee whose card is open in place of the table
  const [reloadKey, setReloadKey] = useState(0); // bumped when coming back, so a change made in the card shows

  const today = companyDate();
  // CCQ non-worked days (jours fériés chômés, construction vacation): nobody is expected to work.
  const holidayDates = useHolidayDates();
  const holidays = useMemo(() => new Set(holidayDates), [holidayDates]);
  // offset: 0 = current week, -1 = last week, … (Sunday → Saturday).
  const thisWeekStart = weekStartSundayD(today).format("YYYY-MM-DD");
  const weekStart = addCalendarDays(thisWeekStart, offset * 7);
  const weekChoices = useMemo(() => {
    const offsets = Array.from({ length: SNAPSHOT_WEEKS }, (_, i) => -i);
    if (!offsets.includes(offset)) offsets.push(offset);
    return offsets.sort((a, b) => b - a).map((value) => {
      const start = addCalendarDays(thisWeekStart, value * 7);
      const end = addCalendarDays(start, 6);
      const tag = value === 0 ? ` · ${t("live.week.current")}` : value === -1 ? ` · ${t("live.week.previous")}` : "";
      return { value, label: `${t("manager.weekShort")} ${ccqWeekNumber(dayjs(end))} · ${dayjs(start).format("D MMM")} → ${dayjs(end).format("D MMM")}${tag}` };
    });
  }, [thisWeekStart, offset, t]);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addCalendarDays(weekStart, i)), [weekStart]);
  const loading = loadedWeek !== weekStart;

  useEffect(() => {
    let alive = true;
    const weekEnd = days[6];
    loadWeekData(weekStart, weekEnd).then(([p, j, o, r]) => {
      if (!alive) return;
      setError(p.error || j.error ? (p.error || j.error).message : "");
      setPeople(p.data || []);
      setJobs(j.data || []);
      setTimeOff(o.data || []);
      setRounding(r);
      setLoadedWeek(weekStart);
    });
    return () => { alive = false; };
  }, [days, weekStart, reloadKey]);

  const rows = useMemo(
    () => buildWeekRows({ people, jobs, timeOff, days, holidays, rounding, weekStart }),
    [people, jobs, timeOff, days, holidays, rounding, weekStart],
  );
  // Team « Efficacité terrain »: the listed employees' jobs of the week together (not an average of percentages).
  const teamEfficiency = useMemo(() => {
    const listed = new Set(rows.map((row) => row.employee.id));
    return fieldEfficiency(jobs.filter((job) => listed.has(job.user_id)));
  }, [rows, jobs]);

  // Saturday and Sunday only when somebody has a day on them (a quiet weekend takes no room).
  const visibleDays = useMemo(() => days.filter((date) => {
    const weekday = dayjs(date).day();
    return (weekday >= 1 && weekday <= 5) || rows.some((row) => row.cells.some((cell) => cell.date === date && cell.count > 0));
  }), [days, rows]);

  function cellClass(cell) {
    if (cell.status === "submitted") return "border-success/40 bg-success/15 text-success";
    if (cell.status === "saved") return "border-warning/40 bg-warning/15 text-warning";
    if (cell.off) return "border-info/30 bg-info/10 text-info";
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
          <Button type="button" variant="outline" size="icon" aria-label={t("live.week.later")} disabled={offset >= 0} onClick={() => setOffset((value) => value + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <WeekDownload weekOffset={offset} />
          <OvertimeDownload weekOffset={offset} />
          <ApproveWeek weekStart={weekStart} weekEnd={days[6]} label={weekChoices.find((choice) => choice.value === offset)?.label || weekStart} onDone={() => setReloadKey((value) => value + 1)} />
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {teamEfficiency.ratio !== null && (
          <p className="text-sm" title={t("live.week.efficiencyHelp")}>
            {t("live.week.teamEfficiency")} <span className="font-semibold text-success">{efficiencyText(teamEfficiency.ratio)}</span>
            <span className="ms-1 text-xs text-muted-foreground">{t("live.week.efficiencyJobs", { count: teamEfficiency.jobs })}</span>
          </p>
        )}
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
              {rows.map(({ employee, cells, total, totalKm, round, hasDraft, foremanPaid, efficiency }) => (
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
                        onClick={() => onSelectEmployee?.(employee.id, cell.date)}
                        className={cn("flex min-h-8 w-full flex-wrap items-center justify-center gap-x-1.5 rounded-md border px-1 py-0.5 leading-tight hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", cellClass(cell), cell.proofMissing && "ring-2 ring-inset ring-red-600")}
                        title={cell.proofMissing ? t("live.week.proofMissingTitle") : undefined}
                      >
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
                          <span className="text-sm">{cell.off ? t("live.week.off") : cell.holiday ? t("live.week.holiday") : cell.firstDay ? t("live.week.firstDay") : "—"}</span>
                        )}
                      </button>
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-1 text-right">
                    <span className="font-mono text-sm font-bold">{formatHM(total)}</span>
                    <span className="ms-1 text-[11px] text-muted-foreground">{Math.round(totalKm)} km</span>
                    {efficiency.ratio !== null && (
                      <div className="text-[11px] leading-tight text-success" title={t("live.week.efficiencyHelp")}>
                        {t("live.week.efficiency", { pct: efficiencyText(efficiency.ratio) })}
                      </div>
                    )}
                    {foremanPaid !== null && (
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
      </CardContent>
    </Card>
  );
}
