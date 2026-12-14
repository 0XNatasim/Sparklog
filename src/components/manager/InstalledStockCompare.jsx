import React, { useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { useT } from "@/lib/use-t";
import { companyDate } from "@/lib/company-time";
import { weekStartSundayD } from "@/lib/ccq-week";
import { downloadWeeks, weekDays } from "@/lib/downloads-hub";
import { reportEmployees } from "@/lib/installed-items-report";
import {
  STOCK_COMPARE_WIDTHS, buildStockComparison, loadStockComparison, stockCompareFileName, stockComparisonTable,
} from "@/lib/installed-stock-compare";
import { buildXlsx } from "@/lib/xlsx-write";
import { XLSX_TYPE, downloadFile } from "@/lib/download-file";
import { friendlyErrorMessage } from "@/lib/error-messages";
import { supabase } from "@/supabaseClient";

const TH = "px-2 py-1 text-left font-medium text-muted-foreground";
const TD = "px-2 py-1 align-top";
const NUM = "px-2 py-1 text-right tabular-nums";
const STATE_CLASS = {
  ok: "text-primary",
  gap: "font-semibold text-destructive",
  up: "text-amber-700 dark:text-amber-400",
  unknown: "text-muted-foreground",
  noList: "text-muted-foreground",
};
const signed = (value) => (value === null || value === undefined ? "—" : value > 0 ? `+${value}` : String(value));

// Inventaire › Comparaison: installed products (Items captures) next to the drop of each employee's own inventory.
export default function InstalledStockCompare() {
  const t = useT();
  const weeks = useMemo(() => downloadWeeks(weekStartSundayD(companyDate()).format("YYYY-MM-DD")), []);
  const [weekStart, setWeekStart] = useState(weeks[0].start);
  const week = weeks.find((item) => item.start === weekStart) || weeks[0];
  const days = useMemo(() => weekDays(week.start), [week.start]);
  const [userId, setUserId] = useState("");
  const [state, setState] = useState(null);

  useEffect(() => {
    let cancelled = false;
    loadStockComparison(supabase, { from: week.start, to: week.end })
      .then((loaded) => { if (!cancelled) setState({ week: week.start, ...loaded }); })
      .catch((e) => { if (!cancelled) setState({ week: week.start, error: friendlyErrorMessage(e, t, "installedReport.loadFailed") }); });
    return () => { cancelled = true; };
  }, [week.start, week.end, t]);

  const current = state?.week === week.start ? state : null;
  const loaded = current && !current.error ? current : null;
  const employees = useMemo(() => (loaded ? reportEmployees(loaded.items, loaded.people) : []), [loaded]);
  const report = useMemo(() => (loaded ? buildStockComparison({ ...loaded, days, userId }) : null), [loaded, days, userId]);

  const weekLabel = (item) => {
    const tag = item.offset === 0 ? ` · ${t("live.week.current")}` : item.offset === -1 ? ` · ${t("live.week.previous")}` : "";
    return `${t("manager.weekShort")} ${item.number} · ${dayjs(item.start).format("D MMM")} → ${dayjs(item.end).format("D MMM")}${tag}`;
  };
  const download = () => {
    const rows = stockComparisonTable(report.employees, t);
    downloadFile(buildXlsx({ rows, widths: STOCK_COMPARE_WIDTHS }), stockCompareFileName(week.start, week.end), XLSX_TYPE);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("stockCompare.title")}</CardTitle>
          <CardDescription>{t("stockCompare.description")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3 sm:items-end">
          <label className="space-y-1 text-sm">
            <span className="font-medium">{t("installedReport.week")}</span>
            <Select value={week.start} onChange={(e) => setWeekStart(e.target.value)}>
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
          <div>
            <Button type="button" variant="outline" disabled={!report?.employees.length} onClick={download}>
              <Download className="mr-1 h-4 w-4" aria-hidden="true" />{t("stockCompare.download")}
            </Button>
          </div>
        </CardContent>
      </Card>

      {current?.error && <p className="text-sm text-destructive">{current.error}</p>}
      {!current && <p className="text-sm text-muted-foreground">{t("installedReport.loading")}</p>}
      {report && report.employees.length === 0 && <p className="text-sm text-muted-foreground">{t("installedReport.empty")}</p>}
      {report && report.employees.length > 0 && !report.anyList && (
        <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">{t("stockCompare.noLists")}</p>
      )}
      {report && report.employees.length > 0 && <p className="text-xs text-muted-foreground">{t("stockCompare.legend")}</p>}

      {report?.employees.map((emp) => (
        <Card key={emp.userId}>
          <CardHeader>
            <CardTitle className="text-base">{emp.name}</CardTitle>
            <CardDescription>{t("stockCompare.lists", { n: emp.lists })}</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className={TH}>{t("installedReport.code")}</th>
                  <th className={TH}>{t("installedReport.product")}</th>
                  <th className={`${TH} text-right`}>{t("stockCompare.installed")}</th>
                  <th className={`${TH} text-right`}>{t("stockCompare.compared")}</th>
                  <th className={`${TH} text-right`}>{t("stockCompare.drop")}</th>
                  <th className={`${TH} text-right`}>{t("stockCompare.gap")}</th>
                  <th className={TH}>{t("stockCompare.status")}</th>
                </tr>
              </thead>
              <tbody>
                {emp.rows.map((row) => (
                  <tr key={row.code} className="border-b last:border-0">
                    <td className={`${TD} font-mono text-xs`}>{row.code}</td>
                    <td className={TD}>{row.name}</td>
                    <td className={NUM}>{row.installed}</td>
                    <td className={NUM}>{row.compared ?? "—"}</td>
                    <td className={NUM}>{row.drop ?? "—"}</td>
                    <td className={`${NUM} ${row.status === "gap" ? "font-semibold text-destructive" : ""}`}>{signed(row.gap)}</td>
                    <td className={`${TD} ${STATE_CLASS[row.status] || ""}`}>
                      {t(`stockCompare.state.${row.status}`)}
                      {row.uncovered > 0 && row.status !== "noList" && (
                        <span className="block text-xs text-muted-foreground">{t("stockCompare.uncovered", { n: row.uncovered })}</span>
                      )}
                    </td>
                  </tr>
                ))}
                {emp.noCode.map((row) => (
                  <tr key={`nc-${row.name}`} className="border-b last:border-0 text-muted-foreground">
                    <td className={TD}>—</td>
                    <td className={TD}>{row.name}</td>
                    <td className={NUM}>{row.installed}</td>
                    <td className={NUM}>—</td>
                    <td className={NUM}>—</td>
                    <td className={NUM}>—</td>
                    <td className={TD}>{t("stockCompare.state.noCode")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
