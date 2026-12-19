import React, { useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/use-t";
import { companyDate } from "@/lib/company-time";
import { friendlyErrorMessage } from "@/lib/error-messages";
import { supabase } from "@/supabaseClient";
import DeviceTimeSection from "@/components/manager/DeviceTimeSection";
import { useDeviceData } from "@/lib/use-device-data";
import { HILO_4000_CODE, buildHiloEfficiency } from "@/lib/hilo-efficiency";
import {
  NO_ZONE, STATS_MAX_DAYS, STATS_STATUSES, buildStatsModel, filterStatsJobs, formatClock, formatMinutes, formatPercent,
  loadStatsData, presetRange, rankEmployees, zoneStats,
} from "@/lib/field-stats";

const TH = "px-2 py-1 text-left font-medium text-muted-foreground whitespace-nowrap";
const TD = "px-2 py-1 align-top";
const NUM = "px-2 py-1 text-right tabular-nums whitespace-nowrap";
const PRESETS = ["thisWeek", "lastWeek", "weeks4", "weeks12", "thisMonth", "custom"];


function Kpi({ label, value, caption, tone = "blue" }) {
  const border = { blue: "border-t-blue-600", violet: "border-t-violet-600", amber: "border-t-amber-600", green: "border-t-emerald-600", teal: "border-t-teal-600", red: "border-t-red-600" }[tone];
  return (
    <div className={cn("rounded-md border border-t-4 bg-muted/30 p-3 text-center", border)}>
      <div className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("mt-1 text-2xl font-bold tabular-nums", tone === "red" && "text-destructive")}>{value}</div>
      {caption && <div className="mt-0.5 text-xs text-muted-foreground">{caption}</div>}
    </div>
  );
}

// One horizontal bar: terrain (blue) then route (amber), scaled on `max`.
function SplitBar({ label, total, route, max, value }) {
  const pct = (n) => `${max > 0 ? Math.max(0, (100 * n) / max) : 0}%`;
  return (
    <div className="grid grid-cols-[minmax(6rem,10rem)_1fr_auto] items-center gap-2 text-sm">
      <span className="truncate" title={label}>{label}</span>
      <div className="flex h-3 overflow-hidden rounded bg-muted">
        <div className="bg-blue-600" style={{ width: pct(total - route) }} />
        <div className="bg-amber-500" style={{ width: pct(route) }} />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">{value}</span>
    </div>
  );
}

function Section({ num, title, hint, children }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base"><span className="me-2 text-muted-foreground">{num}</span>{title}</CardTitle>
        {hint && <CardDescription>{hint}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-2">{children}</CardContent>
    </Card>
  );
}

function SortTh({ by, sort, onSort, children, left = false }) {
  return (
    <th className={cn(TH, !left && "text-right")}>
      <button type="button" className={cn("hover:text-foreground", sort.by === by && "text-primary")} onClick={() => onSort(by)}>
        {children}{sort.by === by ? (sort.asc ? " ▲" : " ▼") : ""}
      </button>
    </th>
  );
}

// Gestion › Équipe › Statistiques: the Google Sheet's Stats tab, computed from the jobs in the app.
export default function FieldStats() {
  const t = useT();
  const today = companyDate();
  const [preset, setPreset] = useState("weeks4");
  const [custom, setCustom] = useState(() => presetRange("weeks4", today));
  const [withSubmitted, setWithSubmitted] = useState(false);
  const [zone, setZone] = useState("");
  const [userId, setUserId] = useState("");
  const [sort, setSort] = useState({ by: "total", asc: false });
  const [state, setState] = useState(null);

  const range = preset === "custom" ? custom : presetRange(preset, today);
  const tooLong = !range.from || !range.to || range.from > range.to || dayjs(range.to).diff(dayjs(range.from), "day") > STATS_MAX_DAYS;
  const key = `${range.from}|${range.to}|${withSubmitted}`;

  useEffect(() => {
    if (tooLong) return undefined;
    let cancelled = false;
    loadStatsData(supabase, { from: range.from, to: range.to, statuses: withSubmitted ? STATS_STATUSES.withSubmitted : STATS_STATUSES.approved })
      .then((data) => { if (!cancelled) setState({ key, data }); })
      .catch((e) => { if (!cancelled) setState({ key, error: friendlyErrorMessage(e, t, "stats.loadFailed") }); });
    return () => { cancelled = true; };
  }, [key, range.from, range.to, withSubmitted, tooLong, t]);

  const loading = !tooLong && state?.key !== key;
  const data = state?.data || null;
  const zoneJobs = useMemo(() => filterStatsJobs(data?.jobs, { zone }), [data, zone]);
  const model = useMemo(() => buildStatsModel(zoneJobs, data?.names), [zoneJobs, data]);
  const view = useMemo(
    () => (userId ? buildStatsModel(filterStatsJobs(zoneJobs, { userId }), data?.names) : model),
    [userId, zoneJobs, data, model],
  );
  const zones = useMemo(() => zoneStats(data?.jobs, data?.zones, data?.warehouses), [data]);
  const device = useDeviceData(tooLong ? null : range.from, tooLong ? null : range.to);
  const refMinutes = device.refs[HILO_4000_CODE] || null;
  // « Efficacité » (V2.4.425): Hilo 4000 W-only jobs, thermostats against the time at the client.
  const teamEff = useMemo(() => buildHiloEfficiency({ jobs: model.jobs, items: device.items, refMinutes }), [model, device.items, refMinutes]);
  const viewEff = useMemo(
    () => (userId ? buildHiloEfficiency({ jobs: view.jobs, items: device.items, refMinutes: teamEff.base }) : teamEff),
    [userId, view, device.items, teamEff],
  );
  const rankModel = useMemo(
    () => model.emps.map((e) => ({ ...e, efficiency: teamEff.byUser.get(e.key)?.efficiency ?? null })),
    [model, teamEff],
  );
  const ranked = useMemo(() => rankEmployees(rankModel, sort.by, sort.asc), [rankModel, sort]);
  const people = useMemo(() => [...model.emps].sort((a, b) => a.name.localeCompare(b.name)), [model]);
  const hasNoZone = (data?.jobs || []).some((job) => !job.zoneId);

  const k = view.kpi;
  const viewName = userId ? (data?.names.get(userId) || "—") : t("stats.allEmployees");
  const dayName = (dow) => dayjs().day(dow).format("dddd");
  const sortBy = (by) => setSort((prev) => ({ by, asc: prev.by === by ? !prev.asc : by === "name" }));

  const maxEmp = Math.max(1, ...view.emps.map((e) => e.total));
  const weekdayRows = [1, 2, 3, 4, 5, 6, 0].map((dow) => view.weekdays[dow]).filter((b) => b.total > 0 || (b.dow >= 1 && b.dow <= 5));
  const maxDow = Math.max(1, ...weekdayRows.map((b) => b.total));
  const trendWeeks = view.weeks.slice(-12);
  const maxWeek = Math.max(1, ...trendWeeks.map((w) => w.total));
  const shownWeeks = model.weeks.slice(-12).reverse();
  const alertText = (a) => t(`stats.alert.${a.code}`, { value: a.code === "longDay" || a.code === "longJob" ? formatMinutes(a.value) : a.value });
  const alertIcon = { red: "🔴", orange: "🟠", yellow: "🟡" };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("stats.title")}</CardTitle>
          <CardDescription>{t("stats.description")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("stats.period")}</span>
            <Select value={preset} onChange={(e) => { const next = e.target.value; if (next === "custom") setCustom(range); setPreset(next); }}>
              {PRESETS.map((p) => <option key={p} value={p}>{t(`stats.preset.${p}`)}</option>)}
            </Select>
          </label>
          {preset === "custom" ? (
            <div className="grid grid-cols-2 gap-2 text-sm">
              <label className="space-y-1"><span className="font-medium">{t("stats.from")}</span>
                <Input type="date" value={custom.from} max={today} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} /></label>
              <label className="space-y-1"><span className="font-medium">{t("stats.to")}</span>
                <Input type="date" value={custom.to} max={today} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} /></label>
            </div>
          ) : (
            <div className="self-end pb-2 text-sm text-muted-foreground">{dayjs(range.from).format("D MMM")} → {dayjs(range.to).format("D MMM YYYY")}</div>
          )}
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("stats.zone")}</span>
            <Select value={zone} onChange={(e) => setZone(e.target.value)}>
              <option value="">{t("stats.allZones")}</option>
              {(data?.zones || []).slice().sort((a, b) => a.name.localeCompare(b.name)).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              {hasNoZone && <option value={NO_ZONE}>{t("stats.noZone")}</option>}
            </Select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("stats.view")}</span>
            <Select value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="">{t("stats.allEmployees")}</option>
              {people.map((e) => <option key={e.key} value={e.key}>{e.name}</option>)}
            </Select>
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-4">
            <input type="checkbox" checked={withSubmitted} onChange={(e) => setWithSubmitted(e.target.checked)} />
            {t("stats.withSubmitted")}
          </label>
          {tooLong && <p className="text-sm text-destructive sm:col-span-2 lg:col-span-4">{t("stats.badRange", { days: STATS_MAX_DAYS })}</p>}
        </CardContent>
      </Card>

      {!loading && state?.error && <p className="text-sm text-destructive">{state.error}</p>}
      {!tooLong && !data && !state?.error && <p className="text-sm text-muted-foreground">{t("stats.loading")}</p>}
      {data?.truncated && <p className="text-sm text-destructive">{t("stats.truncated")}</p>}
      {data && model.jobs.length === 0 && <p className="text-sm text-muted-foreground">{t("stats.empty")}</p>}

      {data && model.jobs.length > 0 && (
        <div className={cn("space-y-4", loading && "pointer-events-none opacity-50")}>
          <Section num="01" title={t("stats.kpiTitle", { view: viewName })} hint={t("stats.kpiHint")}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <Kpi label={t("stats.kpi.hours")} value={formatMinutes(k.totalMin)} caption={t("stats.kpi.personDays", { count: k.personDays })} />
              <Kpi label={t("stats.kpi.jobs")} value={k.jobs} caption={k.emps > 1 ? t("stats.kpi.activeEmployees", { count: k.emps }) : t("stats.kpi.single")} />
              <Kpi label={t("stats.kpi.km")} value={Math.round(k.km)} caption={t("stats.kpi.kmPerJob", { km: Math.round(k.kmPerJob) })} />
              <Kpi label={t("stats.kpi.avgJob")} value={formatMinutes(k.avgJob)} caption={t("stats.kpi.departToEnd")} tone="violet" />
              <Kpi label={t("stats.kpi.perDay")} value={formatMinutes(k.avgDay)} caption={k.emps > 1 ? t("stats.kpi.perEmployee") : t("stats.kpi.perWorkedDay")} tone="violet" />
              <Kpi label={t("stats.kpi.period")} value={k.firstDate ? dayjs(k.firstDate).format("D MMM") : "—"} caption={k.lastDate ? t("stats.kpi.until", { date: dayjs(k.lastDate).format("D MMM YYYY") }) : ""} tone="violet" />
              <Kpi label={t("stats.kpi.route")} value={formatPercent(k.routePct)} caption={t("stats.kpi.ofTotal")} tone="amber" />
              <Kpi label={t("stats.kpi.efficiency")} value={formatPercent(viewEff.overall.efficiency)}
                caption={viewEff.overall.jobs
                  ? t(viewEff.baseSource === "ref" ? "stats.kpi.effRef" : "stats.kpi.effAvg", { jobs: viewEff.overall.jobs, count: viewEff.overall.count, min: Math.round(viewEff.base) })
                  : (device.loading ? t("stats.loading") : t("stats.kpi.effNone"))}
                tone="green" />
              <Kpi label={t("stats.kpi.over8")} value={formatMinutes(k.otMin)} caption={t("stats.kpi.estimate")} tone="amber" />
              <Kpi label={t("stats.kpi.jobsPerDay")} value={k.jobsPerDay.toFixed(1).replace(".", ",")} caption={k.emps > 1 ? t("stats.kpi.perEmployee") : t("stats.kpi.perWorkedDay")} tone="teal" />
              <Kpi label={t("stats.kpi.alerts")} value={k.alerts} caption={t("stats.kpi.critical", { count: k.critical })} tone={k.alerts ? "red" : "green"} />
              <Kpi label={t("stats.kpi.quality")} value={formatPercent(k.quality)} caption={t("stats.kpi.noAnomaly")} tone={k.alerts ? "amber" : "green"} />
            </div>
          </Section>

          <Section num="02" title={t("stats.trendsTitle", { view: viewName })} hint={t("stats.trendsHint")}>
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-1.5">
                <h3 className="text-xs font-bold uppercase text-muted-foreground">{userId ? t("stats.byWeekday") : t("stats.byEmployee")}</h3>
                {userId
                  ? weekdayRows.map((b) => <SplitBar key={b.dow} label={dayName(b.dow)} total={b.total} route={b.route} max={maxDow} value={`${formatMinutes(b.total)} · ${b.days} j`} />)
                  : view.emps.slice(0, 15).map((e) => <SplitBar key={e.key} label={e.name} total={e.total} route={e.route} max={maxEmp} value={formatMinutes(e.total)} />)}
              </div>
              <div className="space-y-1.5">
                <h3 className="text-xs font-bold uppercase text-muted-foreground">{t("stats.byWeek")}</h3>
                {trendWeeks.map((w) => (
                  <SplitBar key={w.start} label={`S${w.weekNo} · ${dayjs(w.start).format("D MMM")}`} total={w.total} route={w.route} max={maxWeek}
                    value={`${formatMinutes(w.total)} · ${formatPercent(w.routeBase ? w.route / w.routeBase : null, 0)} ${t("stats.routeShort")}`} />
                ))}
              </div>
            </div>
            {!userId && (
              <div className="space-y-1.5 pt-2">
                <h3 className="text-xs font-bold uppercase text-muted-foreground">{t("stats.byWeekday")}</h3>
                {weekdayRows.map((b) => <SplitBar key={b.dow} label={dayName(b.dow)} total={b.total} route={b.route} max={maxDow} value={`${formatMinutes(b.total)} · ${b.days} j`} />)}
              </div>
            )}
            <p className="flex gap-4 text-xs text-muted-foreground">
              <span><span className="me-1 inline-block h-2 w-3 rounded bg-blue-600" />{t("stats.legendSite")}</span>
              <span><span className="me-1 inline-block h-2 w-3 rounded bg-amber-500" />{t("stats.legendRoute")}</span>
            </p>
          </Section>

          <DeviceTimeSection jobs={view.jobs} names={data.names} device={device} />

          <Section num="04" title={t("stats.rankingTitle")} hint={t("stats.rankingHint")}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className={TH}>#</th>
                    <SortTh sort={sort} onSort={sortBy} by="name" left>{t("stats.col.employee")}</SortTh>
                    <SortTh sort={sort} onSort={sortBy} by="jobs">{t("stats.col.jobs")}</SortTh>
                    <SortTh sort={sort} onSort={sortBy} by="days">{t("stats.col.days")}</SortTh>
                    <SortTh sort={sort} onSort={sortBy} by="total">{t("stats.col.hours")}</SortTh>
                    <SortTh sort={sort} onSort={sortBy} by="perDay">{t("stats.col.perDay")}</SortTh>
                    <SortTh sort={sort} onSort={sortBy} by="perJob">{t("stats.col.perJob")}</SortTh>
                    <SortTh sort={sort} onSort={sortBy} by="km">{t("stats.col.km")}</SortTh>
                    <SortTh sort={sort} onSort={sortBy} by="kmPerJob">{t("stats.col.kmPerJob")}</SortTh>
                    <SortTh sort={sort} onSort={sortBy} by="routePct">{t("stats.col.route")}</SortTh>
                    <SortTh sort={sort} onSort={sortBy} by="efficiency">{t("stats.col.efficiency")}</SortTh>
                    <SortTh sort={sort} onSort={sortBy} by="otMin">{t("stats.col.over8")}</SortTh>
                    <SortTh sort={sort} onSort={sortBy} by="alerts">{t("stats.col.alerts")}</SortTh>
                    <th className={cn(TH, "text-right")}>{t("stats.col.share")}</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((e, i) => (
                    <tr key={e.key} className={cn("border-b last:border-0", userId === e.key && "bg-primary/10")}>
                      <td className={TD}>{["🥇", "🥈", "🥉"][i] || i + 1}</td>
                      <td className={TD}>
                        <button type="button" className="text-left font-medium text-primary hover:underline" onClick={() => setUserId(userId === e.key ? "" : e.key)}>{e.name}</button>
                      </td>
                      <td className={NUM}>{e.jobs}</td>
                      <td className={NUM}>{e.dayCount}</td>
                      <td className={cn(NUM, "font-semibold")}>{formatMinutes(e.total)}</td>
                      <td className={NUM}>{formatMinutes(e.dayCount ? e.total / e.dayCount : 0)}</td>
                      <td className={NUM}>{formatMinutes(e.jobs ? e.total / e.jobs : 0)}</td>
                      <td className={NUM}>{Math.round(e.km)}</td>
                      <td className={NUM}>{Math.round(e.jobs ? e.km / e.jobs : 0)}</td>
                      <td className={NUM}>{formatPercent(e.routePct)}</td>
                      <td className={cn(NUM, "font-semibold text-emerald-700 dark:text-emerald-400")}>{formatPercent(e.efficiency)}</td>
                      <td className={cn(NUM, e.otMin > 0 && "text-amber-700 dark:text-amber-400")}>{formatMinutes(e.otMin)}</td>
                      <td className={cn(NUM, e.alerts > 0 && "text-destructive")}>{e.alerts}</td>
                      <td className={NUM}>{formatPercent(model.kpi.totalMin ? e.total / model.kpi.totalMin : 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section num="05" title={t("stats.weeksTitle")} hint={t("stats.weeksHint")}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className={TH}>{t("stats.col.week")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.jobs")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.teamTotal")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.route")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.efficiency")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.delta")}</th>
                  </tr>
                </thead>
                <tbody>
                  {shownWeeks.map((w) => (
                    <tr key={w.start} className="border-b last:border-0">
                      <td className={TD}>S{w.weekNo} · {dayjs(w.start).format("D MMM")} → {dayjs(w.start).add(6, "day").format("D MMM")}</td>
                      <td className={NUM}>{w.jobs}</td>
                      <td className={cn(NUM, "font-semibold")}>{formatMinutes(w.total)}</td>
                      <td className={NUM}>{formatPercent(w.routeBase ? w.route / w.routeBase : null)}</td>
                      <td className={NUM}>{formatPercent(teamEff.byWeek.get(w.start)?.efficiency ?? null)}</td>
                      <td className={cn(NUM, w.delta > 0 && "text-emerald-700 dark:text-emerald-400", w.delta < 0 && "text-destructive")}>
                        {w.delta === null ? "—" : `${w.delta > 0 ? "+" : ""}${formatPercent(w.delta, 0)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section num="05B" title={t("stats.zonesTitle")} hint={t("stats.zonesHint")}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className={TH}>{t("stats.col.zone")}</th>
                    <th className={TH}>{t("stats.col.warehouses")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.employees")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.jobs")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.hours")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.perJob")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.km")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.kmPerJob")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.route")}</th>
                    <th className={cn(TH, "text-right")}>{t("stats.col.share")}</th>
                  </tr>
                </thead>
                <tbody>
                  {zones.map((z) => (
                    <tr key={z.key} className="border-b last:border-0">
                      <td className={cn(TD, "font-medium")}>{z.name ?? t("stats.noZone")}</td>
                      <td className={cn(TD, "text-xs text-muted-foreground")}>{z.warehouses.join(", ") || "—"}</td>
                      <td className={NUM}>{z.emps}</td>
                      <td className={NUM}>{z.jobs}</td>
                      <td className={cn(NUM, "font-semibold")}>{formatMinutes(z.total)}</td>
                      <td className={NUM}>{formatMinutes(z.perJob)}</td>
                      <td className={NUM}>{Math.round(z.km)}</td>
                      <td className={NUM}>{Math.round(z.kmPerJob)}</td>
                      <td className={NUM}>{formatPercent(z.routePct)}</td>
                      <td className={NUM}>{formatPercent(z.share)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section num="06" title={t("stats.alertsTitle", { view: viewName })} hint={t("stats.alertsHint", { count: view.alertJobs.length })}>
            {view.alertJobs.length === 0 ? <p className="text-sm text-emerald-700">{t("stats.noAlerts")}</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className={TH}>{t("stats.col.date")}</th>
                      <th className={TH}>{t("stats.col.employee")}</th>
                      <th className={TH}>{t("stats.col.ot")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.col.depart")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.col.arrival")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.col.end")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.col.total")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.col.routeTime")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.col.km")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.col.kmReturn")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.col.returnTime")}</th>
                      <th className={TH}>{t("stats.col.alerts")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.alertJobs.slice(0, 150).map((j) => (
                      <tr key={j.id} className="border-b last:border-0">
                        <td className={cn(TD, "whitespace-nowrap")}>{dayjs(j.date).format("ddd D MMM")}</td>
                        <td className={TD}>{data.names.get(j.userId) || "—"}</td>
                        <td className={TD}>{j.ot || "—"}</td>
                        <td className={NUM}>{formatClock(j.dep)}</td>
                        <td className={NUM}>{formatClock(j.arr)}</td>
                        <td className={NUM}>{formatClock(j.fin)}</td>
                        <td className={NUM}>{formatMinutes(j.total)}</td>
                        <td className={NUM}>{j.arrOk ? formatMinutes(j.route) : "—"}</td>
                        <td className={NUM}>{Math.round(j.km)}</td>
                        <td className={NUM}>{j.kmRet ? Math.round(j.kmRet) : ""}</td>
                        <td className={NUM}>{j.retMin ? formatMinutes(j.retMin) : ""}</td>
                        <td className={TD}>{j.alerts.map((a) => <div key={`${a.code}${a.value ?? ""}`} className="whitespace-nowrap">{alertIcon[a.level]} {alertText(a)}</div>)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {view.alertJobs.length > 150 && <p className="pt-2 text-xs text-muted-foreground">{t("stats.alertsCut")}</p>}
              </div>
            )}
          </Section>

        </div>
      )}
    </div>
  );
}
