import React, { useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useT } from "@/lib/use-t";
import { loadHolidayDates } from "@/lib/company-holidays";
import { addCalendarDays, companyDate } from "@/lib/company-time";
import { weekStartSundayD } from "@/lib/ccq-week";
import { fetchAllRows } from "@/lib/fetch-all";
import { OVERTIME_JOB_STATUSES, OVERTIME_PROFILE_COLUMNS, overtimeFileName, overtimeHtml, overtimeTable, overtimeWeekRows, overtimeWidths, printOvertime } from "@/lib/overtime-export";
import { buildXlsx } from "@/lib/xlsx-write";
import { downloadFile, XLSX_TYPE } from "@/lib/download-file";
import { supabase } from "@/supabaseClient";

// « Temps supp. »: the overtime of the week only (hours at 1,5x and at 2x per employee and per day), as a spreadsheet or a PDF
// (the browser's print dialog, « Save as PDF »). `weekOffset` 0 = this week, -1 = last week.
export default function OvertimeDownload({ weekOffset = 0 }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    const weekStart = addCalendarDays(weekStartSundayD(companyDate()).format("YYYY-MM-DD"), weekOffset * 7);
    const days = Array.from({ length: 7 }, (_, i) => addCalendarDays(weekStart, i));
    const weekEnd = days[6];
    const [people, jobs, holidayDates] = await Promise.all([
      supabase.from("profiles").select(OVERTIME_PROFILE_COLUMNS),
      fetchAllRows(() => supabase.from("jobs").select("id, user_id, job_date, ot, depart, arrivee, fin, return_time_minutes, km_total, km_aller, km_retour, status").in("status", OVERTIME_JOB_STATUSES).gte("job_date", weekStart).lte("job_date", weekEnd).order("id")),
      loadHolidayDates(),
    ]);
    if (people.error) throw people.error;
    if (jobs.error) throw jobs.error;
    return { weekStart, weekEnd, days, rows: overtimeWeekRows({ people: people.data || [], jobs: jobs.data || [], days, holidayDates }) };
  }

  async function run(kind) {
    if (busy) return;
    setError("");
    // The print window is opened inside the click, so the browser does not block it while the data loads.
    const win = kind === "pdf" ? window.open("", "_blank", "width=1100,height=800") : null;
    if (kind === "pdf") {
      if (!win) { setError(t("weeklyReport.popupBlocked")); return; }
      win.document.write(`<p style="font-family:sans-serif;padding:16px">${t("common.working")}</p>`);
    }
    setBusy(true);
    try {
      const { weekStart, weekEnd, days, rows } = await load();
      if (kind === "pdf") {
        printOvertime(win, overtimeHtml({ rows, days, weekStart, weekEnd, t }));
      } else {
        const { headers, merges, rows: body, byOtRows } = overtimeTable(rows, days, t);
        downloadFile(buildXlsx({ rows: [...headers, ...body, ...byOtRows], headerRows: 2, merges, widths: overtimeWidths(rows, days), sheetName: t("overtimeExport.sheet") }), overtimeFileName(weekStart, weekEnd, "xlsx"), XLSX_TYPE);
      }
    } catch (e) {
      try { win?.close(); } catch { /* already closed */ }
      setError(e?.message || t("overtimeExport.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" size="sm" variant="outline" disabled={busy}>
            <Download className="mr-1.5 h-4 w-4" />{busy ? t("common.working") : t("overtimeExport.button")}<ChevronDown className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => run("xlsx")}>{t("overtimeExport.excel")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run("pdf")}>{t("overtimeExport.pdf")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    </>
  );
}
