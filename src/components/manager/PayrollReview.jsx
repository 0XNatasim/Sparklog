import React, { useMemo } from "react";
import dayjs from "dayjs";
import { AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/use-t";
import { cn } from "@/lib/utils";
import { formatHM } from "@/lib/time";
import { getKilometreBreakdown, minutesBetween } from "@/lib/payroll-calculations";
import { formatTalonRef } from "@/payroll/employee-week";
import { talonsDocument } from "@/lib/talon-print";

const clock = (value) => String(value || "").slice(0, 5) || "—";
const STATUS_STYLE = {
  approved: "bg-success/15 text-success", submitted: "bg-warning/15 text-warning", updated: "bg-warning/15 text-warning", saved: "bg-destructive/15 text-destructive",
};

// Paie de la semaine V2 › one employee at a time: the days of the week on the left, the talon (same layout as the printed
// one) on the right, the actions in a bar that stays at the bottom. It computes nothing: PayrollWeek gives the row, the
// talon and the actions (null = not allowed for this employee or this role).
export default function PayrollReview({ row, jobs, bounds, talon, employer, badge, position, busy, onMove, onClose, onAdjust, onBonus, onPost, onRepost }) {
  const t = useT();
  const days = useMemo(() => {
    const list = [];
    for (let i = 0; i < 7; i += 1) {
      const date = dayjs(bounds.start).add(i, "day").format("YYYY-MM-DD");
      const dayJobs = jobs.filter((job) => job.job_date === date).sort((a, b) => String(a.depart || "").localeCompare(String(b.depart || "")));
      const weekend = i === 0 || i === 6;
      if (dayJobs.length || !weekend) list.push({ date, jobs: dayJobs });
    }
    return list;
  }, [jobs, bounds.start]);
  const html = useMemo(() => (talon ? talonsDocument([talon], row.profile.full_name || "", employer) : ""), [talon, employer, row.profile.full_name]);
  const blocked = row.toApprove + row.notSubmitted;

  return (
    <section aria-label={t("payReview.title")} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="ghost" onClick={onClose}><ArrowLeft className="mr-1.5 h-4 w-4" />{t("payReview.back")}</Button>
        <span className="text-sm text-muted-foreground">{t("payReview.position", { index: position.index + 1, total: position.total })}</span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-xl font-bold">{row.profile.full_name}</h3>
        {badge}
        {row.posted?.talon_seq && <span className="font-mono text-xs text-muted-foreground">{formatTalonRef(row.posted.talon_seq, bounds.end)}</span>}
      </div>
      {(row.stale || row.error || blocked > 0) && (
        <div className={cn("space-y-1 rounded-md border p-3 text-sm font-semibold", row.error || row.notSubmitted ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-warning/30 bg-warning/10 text-warning")}>
          {row.stale && <div className="flex items-center gap-1.5"><AlertTriangle className="h-4 w-4 shrink-0" />{t("payWeek.stale")}</div>}
          {row.toApprove > 0 && <div>{t("payWeek.toApprove", { count: row.toApprove })}</div>}
          {row.notSubmitted > 0 && <div>{t("payWeek.notSubmitted", { count: row.notSubmitted })}</div>}
          {row.error && <div>{row.error}</div>}
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card><CardContent className="p-4">
          <h4 className="mb-1 font-semibold">{t("payReview.days")}</h4>
          <ol>
            {days.map((day) => (
              <li key={day.date} className="border-t py-2 first:border-t-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link to={`/manager/v3/time?tab=timesheets&emp=${row.profile.id}&date=${day.date}`} className="text-sm font-semibold text-primary hover:underline">{dayjs(day.date).format("ddd D MMM")}</Link>
                  {day.jobs.length === 0 && <span className="text-xs text-muted-foreground">{t("payReview.noJob")}</span>}
                </div>
                {day.jobs.map((job) => (
                  <div key={job.id} className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
                    <span className="font-semibold text-foreground">OT {job.ot || "—"}</span>
                    {["depart", "arrivee", "fin"].map((key) => (
                      <span key={key}>{t(`todo.time.${key}`)} <span className="font-mono text-foreground">{clock(job[key])}</span></span>
                    ))}
                    {job.depart && job.fin && <span className="font-mono font-semibold text-foreground">{formatHM(minutesBetween(job.depart, job.fin) / 60)}</span>}
                    <span>{Math.round(getKilometreBreakdown(job).totalKm)} km</span>
                    {Number(job.return_time_minutes) > 0 && <span>{t("payReview.return", { time: formatHM(job.return_time_minutes / 60) })}</span>}
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", STATUS_STYLE[job.status] || "bg-muted")}>{t(`status.${job.status}`)}</span>
                  </div>
                ))}
              </li>
            ))}
          </ol>
        </CardContent></Card>

        <Card><CardContent className="p-4">
          <h4 className="mb-2 font-semibold">{t("payReview.talon")}</h4>
          {html
            // The printed talon is a page of its own: an isolated frame (no script) keeps its styles out of the app.
            ? <iframe title={t("payReview.talon")} sandbox="" srcDoc={html} className="h-[70vh] w-full rounded-md border bg-white" />
            : <p className="text-sm text-muted-foreground">{t("payReview.noTalon")}</p>}
        </CardContent></Card>
      </div>

      <div role="region" aria-label={t("payReview.actions")} className="sticky bottom-2 z-20 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-lg">
        <Button type="button" variant="outline" className="min-h-11" disabled={busy || position.index === 0} onClick={() => onMove(-1)}><ChevronLeft className="mr-1 h-4 w-4" />{t("payReview.previous")}</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={busy || position.index >= position.total - 1} onClick={() => onMove(1)}>{t("common.next")}<ChevronRight className="ml-1 h-4 w-4" /></Button>
        <div className="flex flex-1 flex-wrap justify-end gap-2">
          {onAdjust && <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={onAdjust}>{t("payAdjust.button")}</Button>}
          {onBonus && <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={onBonus}>{t("payBonus.edit")}</Button>}
          {row.toApprove > 0 && <Button asChild variant="outline" className="min-h-11"><Link to="/manager/todo">{t("payWeek.openTodo")}</Link></Button>}
          {onRepost && <Button type="button" variant={row.stale ? "default" : "outline"} className="min-h-11" disabled={busy} onClick={onRepost}>{busy ? t("common.working") : t("payWeek.repost")}</Button>}
          {onPost && <Button type="button" className="min-h-11" disabled={busy} onClick={onPost}>{busy ? t("common.working") : t("payReview.post")}</Button>}
        </div>
      </div>
    </section>
  );
}
