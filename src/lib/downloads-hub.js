// Téléchargements (V2.4.386): every download of one week in one place. The week summary (the snapshot's table) and
// the overtime « par OT » are built here once, so the buttons of the snapshot and the Téléchargements page give the
// same file. The Justificatifs come from evidence-download.js.
import dayjs from "dayjs";
import { addCalendarDays } from "@/lib/company-time";
import { ccqWeekNumber } from "@/lib/ccq-week";
import { fetchAllRows } from "@/lib/fetch-all";
import { buildWeekRows, loadWeekData } from "@/lib/week-rows";
import { weekTable, weekFileName, WEEK_WIDTHS } from "@/lib/week-export";
import { OVERTIME_JOB_STATUSES, OVERTIME_PROFILE_COLUMNS, overtimeFileName, OVERTIME_WIDTHS, overtimeLines, overtimeTable } from "@/lib/overtime-export";
import { buildXlsx } from "@/lib/xlsx-write";
import { buildPdfTable } from "@/lib/pdf-table";

// Formats of the two tables (the pictures stay pictures).
export const TABLE_FORMATS = Object.freeze(["xlsx", "pdf"]);
export const PDF_TYPE = "application/pdf";
const withExtension = (name, format) => (format === "pdf" ? name.replace(/\.xlsx$/, ".pdf") : name);
// Hours in a PDF: 7,5 in French, 7.5 in English.
const pdfNumber = (locale) => (value) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);

// The sections of the page, in the order of the ZIP.
export const DOWNLOAD_SECTIONS = Object.freeze(["summary", "overtime", "evidence"]);
// Weeks offered: this one and the twelve before it (like the snapshot).
export const DOWNLOAD_WEEKS = 13;

export const weekDays = (weekStart) => Array.from({ length: 7 }, (_, i) => addCalendarDays(weekStart, i));

// Weeks of the menu, newest first. `thisWeekStart` = Sunday of the current week. Each: { start, end, number, offset }.
export function downloadWeeks(thisWeekStart, count = DOWNLOAD_WEEKS) {
  return Array.from({ length: count }, (_, i) => {
    const start = addCalendarDays(thisWeekStart, -7 * i);
    const end = addCalendarDays(start, 6);
    return { start, end, number: ccqWeekNumber(dayjs(end)), offset: i === 0 ? 0 : -i };
  });
}

// What one click gives: a single spreadsheet when only one spreadsheet is asked, else one ZIP.
export function downloadKind(sections) {
  const picked = DOWNLOAD_SECTIONS.filter((key) => sections.includes(key));
  if (picked.length === 1 && picked[0] !== "evidence") return picked[0];
  return picked.length ? "zip" : null;
}

// « téléchargements Sem43.zip » for a mix; « justificatifs Sem43.zip » for the pictures alone.
export function downloadZipName(weekNumber, sections, t) {
  const onlyEvidence = sections.length === 1 && sections[0] === "evidence";
  return `${t(onlyEvidence ? "evidence.download.zipFile" : "downloads.zipFile", { week: weekNumber })}.zip`;
}

// The week summary as .xlsx (default) or .pdf bytes. Returns { bytes, name }. `title` heads the PDF.
export async function weekSummaryWorkbook({ weekStart, holidayDates = [], t, format = "xlsx", title = "", locale = "fr-CA" }) {
  const days = weekDays(weekStart);
  const [people, jobs, timeOff, rounding, fixedPay] = await loadWeekData(weekStart, days[6]);
  if (people.error || jobs.error) throw new Error((people.error || jobs.error).message);
  const rows = buildWeekRows({ people: people.data || [], jobs: jobs.data || [], timeOff: timeOff.data || [], days, holidays: new Set(holidayDates), rounding, weekStart, fixedPay });
  const { headers, merges, rows: body } = weekTable(rows, days, t);
  const name = withExtension(weekFileName(weekStart, days[6]), format);
  if (format === "pdf") return { bytes: buildPdfTable({ title, headers, merges, rows: body, widths: WEEK_WIDTHS, formatNumber: pdfNumber(locale) }), name };
  return { bytes: buildXlsx({ rows: [...headers, ...body], headerRows: 2, merges, widths: WEEK_WIDTHS, sheetName: t("week.export.sheet") }), name };
}

// The overtime lines of the week (one per employee × day × OT), read from the database.
export async function loadOvertimeLines(client, { weekStart, holidayDates = [] }) {
  const days = weekDays(weekStart);
  const [people, jobs] = await Promise.all([
    client.from("profiles").select(OVERTIME_PROFILE_COLUMNS),
    fetchAllRows(() => client.from("jobs").select("id, user_id, job_date, ot, depart, arrivee, fin, return_time_minutes, km_total, km_aller, km_retour, status").in("status", OVERTIME_JOB_STATUSES).gte("job_date", weekStart).lte("job_date", days[6]).order("id")),
  ]);
  if (people.error) throw people.error;
  if (jobs.error) throw jobs.error;
  return { weekStart, weekEnd: days[6], days, lines: overtimeLines({ people: people.data || [], jobs: jobs.data || [], days, holidayDates }) };
}

// The overtime « par OT » as .xlsx (default) or .pdf bytes. Returns { bytes, name }.
export function overtimeWorkbook({ lines, weekStart, weekEnd, t, format = "xlsx", title = "", locale = "fr-CA" }) {
  const { headers, rows: body } = overtimeTable(lines, t);
  if (format === "pdf") {
    return { bytes: buildPdfTable({ title, headers, rows: body, widths: OVERTIME_WIDTHS, orientation: "portrait", formatNumber: pdfNumber(locale) }), name: overtimeFileName(weekStart, weekEnd, "pdf") };
  }
  return {
    bytes: buildXlsx({ rows: [...headers, ...body], headerRows: 1, widths: OVERTIME_WIDTHS, sheetName: t("overtimeExport.sheet") }),
    name: overtimeFileName(weekStart, weekEnd, "xlsx"),
  };
}
