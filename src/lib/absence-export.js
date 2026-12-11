// Download of the absence register (Équipe › Absences): a spreadsheet (Excel, opens in Google Sheets too) or a printable
// page (PDF through the browser's « Save as PDF »). Pure: it only shapes the lines `absenceRegister` already built.
import { categoryLabel } from "@/lib/timeoff";

const comma = (hours) => (hours ? String(hours).replace(".", ",") : "");
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hm = (value) => (value ? String(value).slice(0, 5) : "");

// One flat row per entry, sorted by employee name then date: { name, category, start, end, times, days, hours, note }.
export function absenceRows(lines, nameOf, t) {
  const rows = [];
  for (const line of [...lines].sort((a, b) => String(nameOf(a.userId)).localeCompare(String(nameOf(b.userId)), "fr"))) {
    for (const entry of line.entries) {
      rows.push({
        name: nameOf(line.userId),
        category: categoryLabel(entry.category, t),
        start: entry.start,
        end: entry.end,
        times: entry.startTime && entry.endTime ? `${hm(entry.startTime)}–${hm(entry.endTime)}` : "",
        days: entry.days || 0,
        hours: entry.hours || 0,
        note: entry.note || "",
      });
    }
  }
  return rows;
}

export function absenceTotals(rows) {
  return { entries: rows.length, days: rows.reduce((sum, row) => sum + row.days, 0), hours: Math.round(rows.reduce((sum, row) => sum + row.hours, 0) * 100) / 100 };
}

export const ABSENCE_WIDTHS = [26, 16, 12, 12, 13, 12, 9, 40];

// The spreadsheet rows: one header line and one line per entry (numbers stay numbers, an empty cell when 0), then the totals.
export function absenceTable(rows, t) {
  const header = [t("conges.sickEmployee"), t("conges.absType"), t("conges.absFrom"), t("conges.absTo"), t("conges.absTimes"), t("conges.sickDays"), t("conges.sickHours"), t("conges.sickNote")];
  const body = rows.map((row) => [row.name, row.category, row.start, row.end, row.times, row.days || "", row.hours || "", row.note]);
  if (rows.length) {
    const totals = absenceTotals(rows);
    body.push([t("conges.sickTotal"), `${totals.entries}`, "", "", "", totals.days || "", totals.hours || "", ""]);
  }
  return { headers: [header], rows: body };
}

export const absenceFileName = (year, extension) => `registre d'absences ${year}.${extension}`;

export function absenceHtml({ rows, year, typeLabel, t }) {
  const totals = absenceTotals(rows);
  const line = (row) => `<tr><td class="name">${esc(row.name)}</td><td class="txt">${esc(row.category)}</td><td class="txt">${esc(row.start)}</td><td class="txt">${esc(row.end)}</td><td class="txt">${esc(row.times)}</td><td>${row.days || ""}</td><td>${esc(comma(row.hours))}</td><td class="txt note">${esc(row.note)}</td></tr>`;
  const body = rows.length
    ? rows.map(line).join("") + `<tr class="total"><td class="name">${esc(t("conges.sickTotal"))}</td><td class="txt">${totals.entries}</td><td></td><td></td><td></td><td>${totals.days || ""}</td><td>${esc(comma(totals.hours))}</td><td></td></tr>`
    : `<tr><td colspan="8" class="empty">${esc(t("conges.sickEmpty", { year }))}</td></tr>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(t("conges.sickTitle"))} ${esc(year)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #111; padding: 14px; }
  h1 { font-size: 16px; margin: 0 0 2px; }
  .sub { font-size: 11px; color: #555; margin-bottom: 10px; }
  table { border-collapse: collapse; width: 100%; font-size: 11px; }
  th, td { border: 1px solid #bbb; padding: 3px 6px; text-align: right; }
  th { background: #f3f4f6; text-align: center; }
  td.name { text-align: left; font-weight: 600; white-space: nowrap; }
  td.txt { text-align: left; white-space: nowrap; }
  td.note { white-space: normal; }
  tr.total td { font-weight: 700; background: #f3f4f6; border-top: 2px solid #888; }
  td.empty { text-align: center; padding: 16px; color: #555; }
  .foot { margin-top: 10px; font-size: 9px; color: #666; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @page { size: landscape; margin: 10mm; }
  @media print { body { padding: 0; } }
</style></head><body>
<h1>${esc(t("conges.sickTitle"))} ${esc(year)}</h1>
<div class="sub">${esc(typeLabel)}</div>
<table><thead><tr><th>${esc(t("conges.sickEmployee"))}</th><th>${esc(t("conges.absType"))}</th><th>${esc(t("conges.absFrom"))}</th><th>${esc(t("conges.absTo"))}</th><th>${esc(t("conges.absTimes"))}</th><th>${esc(t("conges.sickDays"))}</th><th>${esc(t("conges.sickHours"))}</th><th>${esc(t("conges.sickNote"))}</th></tr></thead>
<tbody>${body}</tbody></table>
<div class="foot">${esc(t("conges.sickHint"))}</div>
</body></html>`;
}
