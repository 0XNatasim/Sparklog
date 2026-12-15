import React, { useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/use-t";
import { friendlyErrorMessage } from "@/lib/error-messages";
import { supabase } from "@/supabaseClient";
import { formatMinutes } from "@/lib/field-stats";
import {
  DEVICE_JOBS_SHOWN, buildDeviceTime, loadDeviceItems, parseDeviceMinutes, readDeviceMinutes, saveDeviceMinutes,
} from "@/lib/device-time";

const TH = "px-2 py-1 text-left font-medium text-muted-foreground whitespace-nowrap";
const TD = "px-2 py-1 align-top";
const NUM = "px-2 py-1 text-right tabular-nums whitespace-nowrap";
const minutesOrDash = (n) => (n === null || n === undefined ? "—" : formatMinutes(n));
const perMin = (n) => (n === null || n === undefined ? "—" : n < 60 ? `${Math.round(n)} min` : formatMinutes(n));
const pace = (ratio) => (ratio === null ? "—" : `${Math.round(ratio * 100)} %`);

// Statistiques › 06: client time against the devices installed (Items capture), with reference minutes per device.
export default function DeviceTimeSection({ jobs, names, from, to }) {
  const t = useT();
  const [state, setState] = useState(null);
  const [refs, setRefs] = useState(() => readDeviceMinutes());
  const [texts, setTexts] = useState(() => Object.fromEntries(Object.entries(readDeviceMinutes()).map(([c, v]) => [c, String(v).replace(".", ",")])));
  const key = `${from}|${to}`;

  useEffect(() => {
    let cancelled = false;
    loadDeviceItems(supabase, { from, to })
      .then((items) => { if (!cancelled) setState({ key, items }); })
      .catch((e) => { if (!cancelled) setState({ key, error: friendlyErrorMessage(e, t, "stats.loadFailed") }); });
    return () => { cancelled = true; };
  }, [key, from, to, t]);

  const loading = state?.key !== key;
  const report = useMemo(() => buildDeviceTime({ jobs, items: state?.items || [], names, refs }), [jobs, state, names, refs]);

  const setRef = (code, text) => {
    setTexts((prev) => ({ ...prev, [code]: text }));
    const value = parseDeviceMinutes(text);
    setRefs((prev) => {
      const next = { ...prev };
      if (value === null) delete next[code]; else next[code] = value;
      saveDeviceMinutes(next);
      return next;
    });
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base"><span className="me-2 text-muted-foreground">03</span>{t("stats.devices.title")}</CardTitle>
        <CardDescription>{t("stats.devices.hint")}</CardDescription>
      </CardHeader>
      <CardContent className={cn("space-y-4", loading && state && "opacity-50")}>
        {!loading && state?.error && <p className="text-sm text-destructive">{state.error}</p>}
        {loading && !state && <p className="text-sm text-muted-foreground">{t("stats.loading")}</p>}
        {!loading && !state?.error && report.rows.length === 0 && <p className="text-sm text-muted-foreground">{t("stats.devices.empty")}</p>}

        {report.rows.length > 0 && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-md border border-t-4 border-t-teal-600 bg-muted/30 p-3 text-center">
                <div className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{t("stats.devices.perThermostat")}</div>
                <div className="mt-1 text-2xl font-bold tabular-nums">{perMin(report.perThermostat)}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{t("stats.devices.thermostatOnly")}</div>
              </div>
              <div className="rounded-md border border-t-4 border-t-blue-600 bg-muted/30 p-3 text-center">
                <div className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{t("stats.devices.jobs")}</div>
                <div className="mt-1 text-2xl font-bold tabular-nums">{report.rows.length}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{t("stats.devices.withList")}</div>
              </div>
            </div>

            <div className="space-y-1">
              <h3 className="text-xs font-bold uppercase text-muted-foreground">{t("stats.devices.byDevice")}</h3>
              <p className="text-xs text-muted-foreground">{t("stats.devices.refHint")}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className={TH}>{t("stats.devices.col.device")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.installed")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.jobs")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.alone")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.measured")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.reference")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.devices.map((d) => (
                      <tr key={d.key} className="border-b last:border-0">
                        <td className={TD}>{d.name}{d.code && <span className="ms-1 text-xs text-muted-foreground">{d.code}</span>}</td>
                        <td className={NUM}>{d.done}</td>
                        <td className={NUM}>{d.jobs}</td>
                        <td className={NUM}>{d.aloneJobs || ""}</td>
                        <td className={NUM}>{perMin(d.perDevice)}</td>
                        <td className={cn(NUM, "w-24")}>
                          {d.code ? (
                            <Input className="h-7 w-20 text-right" inputMode="decimal" aria-label={t("stats.devices.refLabel", { name: d.name })}
                              value={texts[d.code] ?? ""} placeholder="—" onChange={(e) => setRef(d.code, e.target.value)} />
                          ) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-1">
              <h3 className="text-xs font-bold uppercase text-muted-foreground">{t("stats.devices.byEmployee")}</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className={TH}>{t("stats.col.employee")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.jobs")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.client")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.devices")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.thermostats")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.perThermostat")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.pace")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.employees.map((e) => (
                      <tr key={e.userId} className="border-b last:border-0">
                        <td className={cn(TD, "font-medium")}>{e.name}</td>
                        <td className={NUM}>{e.jobs}</td>
                        <td className={NUM}>{formatMinutes(e.client)}</td>
                        <td className={NUM}>{e.devices}</td>
                        <td className={NUM}>{e.thermostats}</td>
                        <td className={cn(NUM, "font-semibold")}>{perMin(e.perThermostat)}</td>
                        <td className={cn(NUM, e.pace > 1.2 && "text-destructive", e.pace !== null && e.pace <= 1 && "text-emerald-700 dark:text-emerald-400")}>{pace(e.pace)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted-foreground">{t("stats.devices.paceHint")}</p>
            </div>

            <div className="space-y-1">
              <h3 className="text-xs font-bold uppercase text-muted-foreground">{t("stats.devices.byJob")}</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className={TH}>{t("stats.col.date")}</th>
                      <th className={TH}>{t("stats.col.employee")}</th>
                      <th className={TH}>{t("stats.col.ot")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.client")}</th>
                      <th className={TH}>{t("stats.devices.col.devices")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.perThermostat")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.expected")}</th>
                      <th className={cn(TH, "text-right")}>{t("stats.devices.col.gap")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.slice(0, DEVICE_JOBS_SHOWN).map((r) => (
                      <tr key={r.id} className="border-b last:border-0">
                        <td className={cn(TD, "whitespace-nowrap")}>{dayjs(r.date).format("ddd D MMM")}</td>
                        <td className={TD}>{r.name}</td>
                        <td className={TD}>{r.ot || "—"}</td>
                        <td className={NUM}>{minutesOrDash(r.client)}</td>
                        <td className={cn(TD, "text-xs")}>{r.installed.length ? r.installed.map((d) => `${d.done} × ${d.name}`).join(", ") : t("stats.devices.none")}</td>
                        <td className={NUM}>{perMin(r.perThermostat)}</td>
                        <td className={NUM}>{minutesOrDash(r.expected)}</td>
                        <td className={cn(NUM, r.gap > 0 && "text-destructive", r.gap !== null && r.gap <= 0 && "text-emerald-700 dark:text-emerald-400")}>
                          {r.gap === null ? "—" : `${r.gap > 0 ? "+" : "−"}${formatMinutes(Math.abs(r.gap))}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {report.rows.length > DEVICE_JOBS_SHOWN && <p className="text-xs text-muted-foreground">{t("stats.devices.cut", { count: DEVICE_JOBS_SHOWN })}</p>}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
