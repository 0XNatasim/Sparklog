// « Télécharger le temps supplémentaire »: the overtime of one CCQ week only — per employee and per day, the hours paid at 1,5x and at 2x
// (the same payroll engine as every other screen: Talons, DAS, Rapport) and, in a third column, the return time of those days
// (never overtime itself: it is paid without benefits, but it is shown beside the overtime). Pure functions here; the loader and the buttons live in
// components/manager/OvertimeDownload.jsx. Nothing is invented: a day without overtime is an empty cell, never 0.
import dayjs from "dayjs";
import { calculatePayrollEntriesFor } from "@/lib/payroll-calculations";
import { columnName } from "@/lib/xlsx-write";

// Drafts ('saved') are not work yet: the same statuses as the printed weekly report.
export const OVERTIME_JOB_STATUSES = ["submitted", "updated", "approved"];
export const OVERTIME_PROFILE_COLUMNS = "id, full_name, email, role, is_paused, overtime_first_hour_double, return_with_benefits_to_8h, first_trip_unpaid, ten_hour_days, foreman_from";

const n = (value) => Number(value) || 0;
const round2 = (value) => Math.round(value * 100) / 100;
const hours = (minutes) => round2(n(minutes) / 60);

// `people` = profiles, `jobs` = the week's jobs (OVERTIME_JOB_STATUSES), `days` = the 7 dates (Sunday → Saturday).
// One row per employee who has overtime that week: { name, ots, days: [{ ot50, ot100, ret, ots }] (minutes), ot50, ot100, ret, total }.
// `days[i].ots` = the OT numbers (as written on the job) of the jobs that carry overtime THAT DAY, each once, joined by « , » (so the owner
// sees which OT is on which day); `ots` = the same for the whole week, in date order.
// `byOt` = the same hours per OT: [{ ot, ot50, ot100, ret, total, dates }] (an OT carried by several days is one line; the return is the one of the jobs that carry overtime).
// `ret` = the return time paid without benefits (the engine's returnNoBenefitMinutes) of a day that HAS overtime; a day without overtime shows none.
export function overtimeWeekRows({ people, jobs, days, holidayDates = [] }) {
  const byUser = new Map();
  for (const job of jobs || []) {
    if (!byUser.has(job.user_id)) byUser.set(job.user_id, []);
    byUser.get(job.user_id).push(job);
  }
  const rows = [];
  for (const person of people || []) {
    const list = byUser.get(person.id);
    if (!list?.length) continue;
    const entries = calculatePayrollEntriesFor(list, person, { holidayDates });
    const perDay = new Map(days.map((date) => [date, { ot50: 0, ot100: 0, ret: 0, list: [] }]));
    const ots = [];
    const perOt = new Map(); // OT (as written) -> { date, entries: [{ ot50, ot100, ret }] } : the amount per OT
    for (const job of [...list].sort((a, b) => `${a.job_date}${a.depart || ""}`.localeCompare(`${b.job_date}${b.depart || ""}`))) {
      const entry = entries.get(job.id);
      const day = perDay.get(job.job_date);
      if (!entry || !day) continue;
      day.ot50 += n(entry.overtime50Minutes);
      day.ot100 += n(entry.overtime100Minutes);
      day.ret += n(entry.returnNoBenefitMinutes);
      const ot = String(job.ot ?? "").trim();
      if (n(entry.overtime50Minutes) + n(entry.overtime100Minutes) > 0) {
        const key = ot || "";
        if (!perOt.has(key)) perOt.set(key, { ot, ot50: 0, ot100: 0, ret: 0, dates: [] });
        const slot = perOt.get(key);
        slot.ot50 += n(entry.overtime50Minutes);
        slot.ot100 += n(entry.overtime100Minutes);
        slot.ret += n(entry.returnNoBenefitMinutes); // the return of the jobs that carry overtime
        if (!slot.dates.includes(job.job_date)) slot.dates.push(job.job_date);
      }
      if (ot && n(entry.overtime50Minutes) + n(entry.overtime100Minutes) > 0) {
        if (!ots.includes(ot)) ots.push(ot);
        if (!day.list.includes(ot)) day.list.push(ot);
      }
    }
    // The return only counts on a day that has overtime.
    const cells = days.map((date) => {
      const { list, ...day } = perDay.get(date);
      return { ...(day.ot50 + day.ot100 > 0 ? day : { ...day, ret: 0 }), ots: list.join(", ") };
    });
    const ot50 = cells.reduce((sum, cell) => sum + cell.ot50, 0);
    const ot100 = cells.reduce((sum, cell) => sum + cell.ot100, 0);
    if (ot50 + ot100 <= 0) continue;
    const ret = cells.reduce((sum, cell) => sum + cell.ret, 0);
    const byOt = [...perOt.values()].map((slot) => ({ ...slot, total: slot.ot50 + slot.ot100 }));
    rows.push({ name: (person.full_name || person.email || "").trim(), ots: ots.join(", "), days: cells, ot50, ot100, ret, total: ot50 + ot100, byOt });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "fr-CA"));
}

// The totals line: one sum per day and per column.
export function overtimeTotals(rows, days) {
  const cells = days.map((_, index) => ({
    ot50: rows.reduce((sum, row) => sum + row.days[index].ot50, 0),
    ot100: rows.reduce((sum, row) => sum + row.days[index].ot100, 0),
    ret: rows.reduce((sum, row) => sum + row.days[index].ret, 0),
  }));
  return { days: cells, ot50: rows.reduce((sum, row) => sum + row.ot50, 0), ot100: rows.reduce((sum, row) => sum + row.ot100, 0), ret: rows.reduce((sum, row) => sum + row.ret, 0), total: rows.reduce((sum, row) => sum + row.total, 0) };
}

// Saturday and Sunday are left out unless somebody has overtime that day (a normal week shows Monday → Friday). Returns the indexes of
// `days` to show, in order. The totals still add every day: a hidden day has nothing in it.
export function shownDayIndexes(rows, days) {
  return days.map((_, index) => index).filter((index) => {
    const weekday = dayjs(days[index]).day();
    if (weekday !== 0 && weekday !== 6) return true;
    return (rows || []).some((row) => row.days[index].ot50 + row.days[index].ot100 > 0);
  });
}

// The rows of the spreadsheet: line 1 = the day (merged over its three columns), line 2 = 1,5x · 2x · Retour; then the totals block
// (1,5x · 2x · Retour · Total overtime = 1,5x + 2x, the return is not overtime).
// Hours are decimal numbers; a day without overtime is an empty cell. A last line adds the totals.
export function overtimeTable(rows, days, t) {
  const shown = shownDayIndexes(rows, days);
  const top = [t("live.week.employee")];
  const bottom = [""];
  const merges = ["A1:A2"];
  shown.forEach((dayIndex, index) => {
    const first = 1 + index * 4;
    top.push(dayjs(days[dayIndex]).format("ddd D MMM"), "", "", "");
    bottom.push(t("overtimeExport.x15"), t("overtimeExport.x20"), t("overtimeExport.return"), t("overtimeExport.ot"));
    merges.push(`${columnName(first)}1:${columnName(first + 3)}1`);
  });
  const totalAt = 1 + shown.length * 4;
  top.push(t("live.week.total"), "", "", "");
  bottom.push(t("overtimeExport.x15"), t("overtimeExport.x20"), t("overtimeExport.return"), t("overtimeExport.all"));
  merges.push(`${columnName(totalAt)}1:${columnName(totalAt + 3)}1`);
  const cell = (minutes) => (minutes > 0 ? hours(minutes) : "");
  const line = (label, source) => [label, ...shown.map((dayIndex) => source.days[dayIndex]).flatMap((day) => [cell(day.ot50), cell(day.ot100), cell(day.ret), day.ots ?? ""]), cell(source.ot50), cell(source.ot100), cell(source.ret), cell(source.total)];
  const body = rows.map((row) => line(row.name, row));
  if (rows.length) body.push(line(t("overtimeExport.totals"), overtimeTotals(rows, days)));
  // « Par OT »: written below the weekly table (the caller appends `byOtRows`): one line per employee and per OT with its own hours.
  const byOtRows = [];
  const withOt = rows.filter((row) => row.byOt?.length);
  if (withOt.length) {
    byOtRows.push([], [t("overtimeExport.byOt"), t("overtimeExport.ot"), t("overtimeExport.x15"), t("overtimeExport.x20"), t("overtimeExport.return"), t("overtimeExport.all")]);
    for (const row of withOt) {
      row.byOt.forEach((slot) => byOtRows.push([row.name, slot.ot || t("overtimeExport.noOt"), cell(slot.ot50), cell(slot.ot100), cell(slot.ret), cell(slot.total)]));
    }
  }
  return { headers: [top, bottom], merges, rows: body, byOtRows };
}

export const overtimeWidths = (rows, days) => [26, ...shownDayIndexes(rows, days).flatMap(() => [8, 8, 8, 16]), 10, 10, 10, 10];

export function overtimeFileName(weekStart, weekEnd, extension) {
  return `temps supp ${weekStart} au ${weekEnd}.${extension}`;
}

// ── Printable page (PDF through the browser's « Save as PDF », like the other printed reports) ──
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (minutes) => {
  const m = Math.round(n(minutes));
  return m > 0 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : "";
};

function byOtHtml(rows, t) {
  const withOt = rows.filter((row) => row.byOt?.length);
  if (!withOt.length) return "";
  const lines = withOt.flatMap((row) => row.byOt.map((slot) => `<tr><td class="name">${esc(row.name)}</td><td class="ots">${esc(slot.ot || t("overtimeExport.noOt"))}</td><td>${fmt(slot.ot50)}</td><td>${fmt(slot.ot100)}</td><td class="ret">${fmt(slot.ret)}</td><td class="sum">${fmt(slot.total)}</td></tr>`)).join("");
  return `<h2 style="font-size:13px;margin:14px 0 4px">${esc(t("overtimeExport.byOt"))}</h2><table style="width:auto"><thead><tr><th>${esc(t("live.week.employee"))}</th><th>${esc(t("overtimeExport.ot"))}</th><th>${esc(t("overtimeExport.x15"))}</th><th>${esc(t("overtimeExport.x20"))}</th><th class="ret">${esc(t("overtimeExport.return"))}</th><th>${esc(t("overtimeExport.all"))}</th></tr></thead><tbody>${lines}</tbody></table>`;
}

export function overtimeHtml({ rows, days, weekStart, weekEnd, t }) {
  const totals = overtimeTotals(rows, days);
  const shown = shownDayIndexes(rows, days);
  const head1 = shown.map((index) => `<th colspan="4">${esc(dayjs(days[index]).format("ddd D MMM"))}</th>`).join("");
  const head2 = shown.map(() => `<th>${esc(t("overtimeExport.x15"))}</th><th>${esc(t("overtimeExport.x20"))}</th><th class="ret">${esc(t("overtimeExport.return"))}</th><th>${esc(t("overtimeExport.ot"))}</th>`).join("");
  const line = (label, source, cls = "") => `<tr class="${cls}"><td class="name">${esc(label)}</td>${shown.map((index) => source.days[index]).map((day) => `<td>${fmt(day.ot50)}</td><td>${fmt(day.ot100)}</td><td class="ret">${fmt(day.ret)}</td><td class="ots">${esc(day.ots ?? "")}</td>`).join("")}<td class="sum">${fmt(source.ot50)}</td><td class="sum">${fmt(source.ot100)}</td><td class="sum ret">${fmt(source.ret)}</td><td class="sum">${fmt(source.total)}</td></tr>`;
  const body = rows.length
    ? rows.map((row) => line(row.name, row)).join("") + line(t("overtimeExport.totals"), totals, "total")
    : `<tr><td colspan="${shown.length * 4 + 5}" class="empty">${esc(t("overtimeExport.empty"))}</td></tr>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(t("overtimeExport.title"))} ${esc(weekStart)} – ${esc(weekEnd)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #111; padding: 14px; }
  h1 { font-size: 16px; margin: 0 0 2px; }
  .sub { font-size: 11px; color: #555; margin-bottom: 10px; }
  table { border-collapse: collapse; width: 100%; font-size: 10px; }
  th, td { border: 1px solid #bbb; padding: 3px 4px; text-align: right; white-space: nowrap; }
  th { background: #f3f4f6; text-align: center; }
  td.name { text-align: left; font-weight: 600; }
  td.ots { text-align: left; white-space: normal; max-width: 90px; font-size: 9px; }
  th.ret, td.ret { background: #eef6ff; }
  td.sum { font-weight: 700; background: #fafafa; }
  tr.total td { font-weight: 700; background: #f3f4f6; border-top: 2px solid #888; }
  td.empty { text-align: center; padding: 16px; color: #555; }
  .foot { margin-top: 10px; font-size: 9px; color: #666; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @page { size: landscape; margin: 10mm; }
  @media print { body { padding: 0; } }
</style></head><body>
<h1>${esc(t("overtimeExport.title"))}</h1>
<div class="sub">${esc(weekStart)} → ${esc(weekEnd)}</div>
<table><thead><tr><th rowspan="2">${esc(t("live.week.employee"))}</th>${head1}<th colspan="4">${esc(t("live.week.total"))}</th></tr>
<tr>${head2}<th>${esc(t("overtimeExport.x15"))}</th><th>${esc(t("overtimeExport.x20"))}</th><th class="ret">${esc(t("overtimeExport.return"))}</th><th>${esc(t("overtimeExport.all"))}</th></tr></thead>
<tbody>${body}</tbody></table>
${byOtHtml(rows, t)}
<div class="foot">${esc(t("overtimeExport.note"))}</div>
</body></html>`;
}

// Writes the page into a window opened beforehand (in the click, so the popup is not blocked) and opens the print dialog.
export function printOvertime(win, html) {
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  let printed = false;
  const print = () => {
    if (printed) return;
    printed = true;
    try { win.focus(); win.print(); } catch { /* window closed */ }
  };
  win.onload = print;
  setTimeout(print, 500);
  return true;
}
