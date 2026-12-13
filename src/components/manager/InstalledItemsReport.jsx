import React, { useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { useT } from "@/lib/use-t";
import { companyDate } from "@/lib/company-time";
import { weekStartSundayD } from "@/lib/ccq-week";
import { downloadWeeks, weekDays } from "@/lib/downloads-hub";
import { buildInstalledReport, loadInstalledWeek, reportEmployees } from "@/lib/installed-items-report";
import { friendlyErrorMessage } from "@/lib/error-messages";
import { supabase } from "@/supabaseClient";

const TH = "px-2 py-1 text-left font-medium text-muted-foreground";
const TD = "px-2 py-1 align-top";
const NUM = "px-2 py-1 text-right tabular-nums";

// Inventaire › Appareils installés: what the Items captures say was installed, for one week, by employee,
// by day, by product and by job. A click on an employee's name keeps only that employee.
export default function InstalledItemsReport() {
  const t = useT();
  const weeks = useMemo(() => downloadWeeks(weekStartSundayD(companyDate()).format("YYYY-MM-DD")), []);
  const [weekStart, setWeekStart] = useState(weeks[0].start);
  const week = weeks.find((item) => item.start === weekStart) || weeks[0];
  const days = useMemo(() => weekDays(week.start), [week.start]);
  const [userId, setUserId] = useState("");
  const [day, setDay] = useState("");
  const [state, setState] = useState(null);

  useEffect(() => {
    let cancelled = false;
    loadInstalledWeek(supabase, { from: week.start, to: week.end })
      .then((loaded) => { if (!cancelled) setState({ week: week.start, ...loaded }); })
      .catch((e) => { if (!cancelled) setState({ week: week.start, error: friendlyErrorMessage(e, t, "installedReport.loadFailed") }); });
    return () => { cancelled = true; };
  }, [week.start, week.end, t]);

  const current = state?.week === week.start ? state : null;
  const loaded = current && !current.error ? current : null;
  const employees = useMemo(() => (loaded ? reportEmployees(loaded.items, loaded.people) : []), [loaded]);
  const report = useMemo(() => (loaded ? buildInstalledReport({ ...loaded, days, userId, day }) : null), [loaded, days, userId, day]);

  const weekLabel = (item) => {
    const tag = item.offset === 0 ? ` · ${t("live.week.current")}` : item.offset === -1 ? ` · ${t("live.week.previous")}` : "";
    return `${t("manager.weekShort")} ${item.number} · ${dayjs(item.start).format("D MMM")} → ${dayjs(item.end).format("D MMM")}${tag}`;
  };
  const dayLabel = (d) => dayjs(d).format("ddd D MMM");
  const shownDays = day ? days.map((d, i) => [d, i]).filter(([d]) => d === day) : days.map((d, i) => [d, i]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("installedReport.title")}</CardTitle>
          <CardDescription>{t("installedReport.description")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("installedReport.week")}</span>
            <Select value={week.start} onChange={(e) => { setWeekStart(e.target.value); setDay(""); }}>
              {weeks.map((item) => <option key={item.start} value={item.start}>{weekLabel(item)}</option>)}
            </Select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("installedReport.employee")}</span>
            <Select value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="">{t("installedReport.allEmployees")}</option>
              {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name}</option>)}
            </Select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("installedReport.day")}</span>
            <Select value={day} onChange={(e) => setDay(e.target.value)}>
              <option value="">{t("installedReport.wholeWeek")}</option>
              {days.map((d) => <option key={d} value={d}>{dayLabel(d)}</option>)}
            </Select>
          </label>
        </CardContent>
      </Card>

      {current?.error && <p className="text-sm text-destructive">{current.error}</p>}
      {!current && <p className="text-sm text-muted-foreground">{t("installedReport.loading")}</p>}
      {report && report.fiches.length === 0 && <p className="text-sm text-muted-foreground">{t("installedReport.empty")}</p>}

      {report && report.fiches.length > 0 && (
        <>
          <Card>
            <CardHeader><CardTitle className="text-base">{t("installedReport.byEmployee")}</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className={TH}>{t("installedReport.employee")}</th>
                    {shownDays.map(([d]) => <th key={d} className={`${TH} text-right`}>{dayjs(d).format("ddd D")}</th>)}
                    <th className={`${TH} text-right`}>{t("installedReport.jobs")}</th>
                    <th className={`${TH} text-right`}>{t("installedReport.installed")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.employees.map((emp) => (
                    <tr key={emp.userId} className="border-b last:border-0">
                      <td className={TD}>
                        <button type="button" className="text-left font-medium text-primary hover:underline" onClick={() => setUserId(userId === emp.userId ? "" : emp.userId)}>{emp.name}</button>
                      </td>
                      {shownDays.map(([d, i]) => <td key={d} className={NUM}>{emp.byDay[i] || ""}</td>)}
                      <td className={NUM}>{emp.jobCount}</td>
                      <td className={`${NUM} font-semibold`}>{emp.done}</td>
                    </tr>
                  ))}
                  <tr className="border-t font-semibold">
                    <td className={TD}>{t("installedReport.total")}</td>
                    {shownDays.map(([d, i]) => <td key={d} className={NUM}>{report.totals.byDay[i] || ""}</td>)}
                    <td className={NUM}>{report.fiches.length}</td>
                    <td className={NUM}>{report.totals.done}</td>
                  </tr>
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">{t("installedReport.byProduct")}</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className={TH}>{t("installedReport.code")}</th>
                    <th className={TH}>{t("installedReport.product")}</th>
                    <th className={`${TH} text-right`}>{t("installedReport.installed")}</th>
                    <th className={`${TH} text-right`}>{t("installedReport.planned")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.products.map((p) => (
                    <tr key={p.key} className="border-b last:border-0">
                      <td className={`${TD} text-muted-foreground`}>{p.code || "—"}</td>
                      <td className={TD}>{p.name}</td>
                      <td className={`${NUM} font-semibold`}>{p.done}</td>
                      <td className={NUM}>{p.planned}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">{t("installedReport.byJob")}</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className={TH}>{t("installedReport.date")}</th>
                    <th className={TH}>{t("installedReport.employee")}</th>
                    <th className={TH}>OT</th>
                    <th className={TH}>{t("installedReport.products")}</th>
                    <th className={`${TH} text-right`}>{t("installedReport.installed")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.fiches.map((f) => (
                    <tr key={f.jobId} className="border-b last:border-0">
                      <td className={`${TD} whitespace-nowrap`}>{dayLabel(f.date)}</td>
                      <td className={TD}>{f.name}</td>
                      <td className={`${TD} whitespace-nowrap`}>
                        {f.ot || "—"}
                        {f.status && f.status !== "approved" && <span className="ml-1 text-xs text-muted-foreground">({t(`status.${f.status}`)})</span>}
                      </td>
                      <td className={TD}>
                        <ul className="space-y-0.5">
                          {f.items.map((item) => (
                            <li key={item.position} className={item.done === 0 ? "text-muted-foreground" : undefined}>
                              <span className="tabular-nums">{item.done}/{item.planned}</span> {item.name}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className={`${NUM} font-semibold`}>{f.done}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
