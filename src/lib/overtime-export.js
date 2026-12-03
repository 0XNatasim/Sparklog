// « Télécharger le temps supplémentaire »: the overtime of one CCQ week only, ONE LINE PER EMPLOYEE, DAY AND OT — the hours paid at 1,5x and
// at 2x (the same payroll engine as every other screen: Talons, DAS, Rapport) and the return time of the job(s) that carry overtime (never overtime
// itself: it is paid without benefits, but it is shown beside the overtime). Pure functions here; the loader and the buttons live in
// components/manager/OvertimeDownload.jsx. Nothing is invented: a column without hours is an empty cell, never 0.
import dayjs from "dayjs";
import { calculatePayrollEntriesFor } from "@/lib/payroll-calculations";

// Drafts ('saved') are not work yet: the same statuses as the printed weekly report.
export const OVERTIME_JOB_STATUSES = ["submitted", "updated", "approved"];
export const OVERTIME_PROFILE_COLUMNS = "id, full_name, email, role, is_paused, overtime_first_hour_double, return_with_benefits_to_8h, first_trip_unpaid, ten_hour_days, foreman_from";

const n = (value) => Number(value) || 0;
const round2 = (value) => Math.round(value * 100) / 100;
const hours = (minutes) => round2(n(minutes) / 60);

// `people` = profiles, `jobs` = the week's jobs (OVERTIME_JOB_STATUSES), `days` = the 7 dates. Returns the lines, sorted by employee name, then day (Monday → Friday, then Saturday and Sunday),
// then OT: { name, date, ot, ot50, ot100, ret, total } in minutes (`total` = 1,5x + 2x; the return is not overtime). A job without overtime gives no
// line; two jobs of the same day on the same OT are one line; `ret` is the return paid without benefits (the engine's returnNoBenefitMinutes) of the
// jobs that carry overtime.
// Monday → Friday first, then Saturday and Sunday (only there when somebody has overtime that day).
const weekdayRank = (date) => (dayjs(date).day() + 6) % 7;

export function overtimeLines({ people, jobs, days, holidayDates = [] }) {
  const byUser = new Map();
  for (const job of jobs || []) {
    if (!byUser.has(job.user_id)) byUser.set(job.user_id, []);
    byUser.get(job.user_id).push(job);
  }
  const lines = [];
  for (const person of people || []) {
    const list = byUser.get(person.id);
    if (!list?.length) continue;
    const entries = calculatePayrollEntriesFor(list, person, { holidayDates });
    const name = (person.full_name || person.email || "").trim();
    const slots = new Map(); // `${date}|${ot}` -> line
    for (const job of [...list].sort((a, b) => `${a.job_date}${a.depart || ""}`.localeCompare(`${b.job_date}${b.depart || ""}`))) {
      const entry = entries.get(job.id);
      if (!entry || !days.includes(job.job_date) || n(entry.overtime50Minutes) + n(entry.overtime100Minutes) <= 0) continue;
      const ot = String(job.ot ?? "").trim();
      const key = `${job.job_date}|${ot}`;
      if (!slots.has(key)) slots.set(key, { name, date: job.job_date, ot, ot50: 0, ot100: 0, ret: 0, total: 0 });
      const slot = slots.get(key);
      slot.ot50 += n(entry.overtime50Minutes);
      slot.ot100 += n(entry.overtime100Minutes);
      slot.ret += n(entry.returnNoBenefitMinutes);
      slot.total = slot.ot50 + slot.ot100;
    }
    lines.push(...slots.values());
  }
  return lines.sort((a, b) => a.name.localeCompare(b.name, "fr-CA") || weekdayRank(a.date) - weekdayRank(b.date) || a.ot.localeCompare(b.ot));
}

export function overtimeTotals(lines) {
  const sum = (key) => lines.reduce((total, line) => total + line[key], 0);
  return { ot50: sum("ot50"), ot100: sum("ot100"), ret: sum("ret"), total: sum("total") };
}

const dayLabel = (date) => dayjs(date).format("ddd D MMM");

// The rows of the spreadsheet: one header line (Employé · Jour · OT · 1,5x · 2x · Retour · Total temps supp.), one line per employee / day / OT
// (decimal hours, an empty cell when nothing) and a last line with the totals.
export function overtimeTable(lines, t) {
  const cell = (minutes) => (minutes > 0 ? hours(minutes) : "");
  const header = [t("live.week.employee"), t("overtimeExport.day"), t("overtimeExport.ot"), t("overtimeExport.x15"), t("overtimeExport.x20"), t("overtimeExport.return"), t("overtimeExport.all")];
  const body = lines.map((line) => [line.name, dayLabel(line.date), line.ot || t("overtimeExport.noOt"), cell(line.ot50), cell(line.ot100), cell(line.ret), cell(line.total)]);
  if (lines.length) {
    const totals = overtimeTotals(lines);
    body.push([t("overtimeExport.totals"), "", "", cell(totals.ot50), cell(totals.ot100), cell(totals.ret), cell(totals.total)]);
  }
  return { headers: [header], rows: body };
}

export const OVERTIME_WIDTHS = [26, 14, 16, 9, 9, 9, 14];

export function overtimeFileName(weekStart, weekEnd, extension) {
  return `temps supp ${weekStart} au ${weekEnd}.${extension}`;
}

// ── Printable page (PDF through the browser's « Save as PDF », like the other printed reports) ──
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (minutes) => {
  const m = Math.round(n(minutes));
  return m > 0 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : "";
};

export function overtimeHtml({ lines, weekStart, weekEnd, t }) {
  const totals = overtimeTotals(lines);
  const row = (line) => `<tr><td class="name">${esc(line.name)}</td><td class="txt">${esc(dayLabel(line.date))}</td><td class="txt">${esc(line.ot || t("overtimeExport.noOt"))}</td><td>${fmt(line.ot50)}</td><td>${fmt(line.ot100)}</td><td class="ret">${fmt(line.ret)}</td><td class="sum">${fmt(line.total)}</td></tr>`;
  const body = lines.length
    ? lines.map(row).join("") + `<tr class="total"><td class="name">${esc(t("overtimeExport.totals"))}</td><td></td><td></td><td>${fmt(totals.ot50)}</td><td>${fmt(totals.ot100)}</td><td class="ret">${fmt(totals.ret)}</td><td class="sum">${fmt(totals.total)}</td></tr>`
    : `<tr><td colspan="7" class="empty">${esc(t("overtimeExport.empty"))}</td></tr>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(t("overtimeExport.title"))} ${esc(weekStart)} – ${esc(weekEnd)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #111; padding: 14px; }
  h1 { font-size: 16px; margin: 0 0 2px; }
  .sub { font-size: 11px; color: #555; margin-bottom: 10px; }
  table { border-collapse: collapse; width: 100%; font-size: 11px; }
  th, td { border: 1px solid #bbb; padding: 3px 6px; text-align: right; white-space: nowrap; }
  th { background: #f3f4f6; text-align: center; }
  td.name { text-align: left; font-weight: 600; }
  td.txt { text-align: left; }
  th.ret, td.ret { background: #eef6ff; }
  td.sum { font-weight: 700; background: #fafafa; }
  tr.total td { font-weight: 700; background: #f3f4f6; border-top: 2px solid #888; }
  td.empty { text-align: center; padding: 16px; color: #555; }
  .foot { margin-top: 10px; font-size: 9px; color: #666; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @page { size: portrait; margin: 10mm; }
  @media print { body { padding: 0; } }
</style></head><body>
<h1>${esc(t("overtimeExport.title"))}</h1>
<div class="sub">${esc(weekStart)} → ${esc(weekEnd)}</div>
<table><thead><tr><th>${esc(t("live.week.employee"))}</th><th>${esc(t("overtimeExport.day"))}</th><th>${esc(t("overtimeExport.ot"))}</th><th>${esc(t("overtimeExport.x15"))}</th><th>${esc(t("overtimeExport.x20"))}</th><th class="ret">${esc(t("overtimeExport.return"))}</th><th>${esc(t("overtimeExport.all"))}</th></tr></thead>
<tbody>${body}</tbody></table>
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
