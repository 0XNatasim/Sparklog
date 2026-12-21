// Render a talon in the employer's layout (Dynacom « chèque avec deux talons »: header + Transactions +
// Sommaire Période/Cumulatif, the deposit advice, the stub again), from { header, transactions[], sommaire[] }:
// an imported stub (talon-import-core), a comptabilisé week (calcul-talon) or a live aperçu (liveCalculTalon).
// Standalone HTML (no Tailwind).
import { EMPLOYER, EMPLOYER_CCQ_NUMBER } from "@/lib/paystub";
import { formatHM } from "@/lib/time";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (v) => (v == null || v === "" ? "" : `$${Number(v).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const num2 = (v) => (v == null || v === "" ? "" : Number(v).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const num4 = (v) => (v == null || v === "" ? "" : Number(v).toFixed(4));
// Hours as 8h45, never decimal.
const hm = (v) => (v == null || v === "" ? "" : formatHM(Number(v)));
const isHours = (row) => row.key === "hoursYtd" || /heures/i.test(row.description || "");

export const LEGACY_TALON_STYLES = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; padding: 16px; font-size: 10px; line-height: 1.25; }
  .sheet { max-width: 780px; margin: 0 auto 18px; }
  .stub { min-height: 3.2in; }
  .topref { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 4px; font-size: 11px; }
  .hd .r { display: grid; grid-template-columns: 1.1fr 1.3fr 1.5fr 1fr; gap: 0 10px; }
  .hd .r.r4 { grid-template-columns: 2.4fr 2.5fr 1fr; }
  .hd .f { display: flex; gap: 6px; white-space: nowrap; }
  .hd .k { font-weight: 700; white-space: nowrap; }
  .hd .u { text-decoration: underline; }
  .cols { display: grid; grid-template-columns: 0.95fr 2fr; gap: 0 10px; margin-top: 4px; }
  .sec { font-style: italic; font-weight: 700; text-align: center; margin: 2px 0 0; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; border-bottom: 1px solid #000; padding: 1px 3px; font-size: 9px; font-weight: 400; }
  th.num, td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  td { padding: 0 3px; vertical-align: top; font-size: 9px; }
  .advice { min-height: 3.2in; padding: 0.35in 0.4in 0; font-size: 11px; }
  .advice .line { display: flex; justify-content: space-between; }
  .advice .nn { margin: 6px 0 0 0.5in; }
  .advice .amt { display: flex; justify-content: flex-end; gap: 0.8in; margin: 18px 0.6in 4px 0; }
  .advice .bottomref { text-align: right; margin-top: 0.7in; }
  .note { margin-top: 4px; font-size: 8px; color: #555; }
  .sheet + .sheet { page-break-before: always; }
  @media (max-width: 640px) { .hd .r, .hd .r.r4, .cols { grid-template-columns: 1fr; } .sheet { overflow-x: auto; } }
  @page { size: letter; margin: 10mm; }
`;

// French short month as on the employer's cheque date (« 10-déc-2026 », « 7-janv-2027 »).
const MONTHS_FR = ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"];
export function chequeDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${Number(m[3])}-${MONTHS_FR[Number(m[2]) - 1]}-${m[1]}` : "";
}

// Header in the employer's four lines: Employé · Nom · Date · No. réf. / Occupation · Province · Période · Semaine /
// Gains · Retenues · Paie nette · CCQ # / Gains imposables fédéral · provincial · RBQ #.
function headerHtml(h, employer = {}) {
  const f = (k, v) => `<div class="f"><span class="k u">${esc(k)}</span><span>${esc(v || "—")}</span></div>`;
  const dollars = (v) => (v ? `$${v}` : "");
  return `<div class="hd">
    <div class="r">${f("Employé", h.employeeNumber)}${f("Nom", h.name)}${f("Date", h.date)}${f("No. réf.", h.ref)}</div>
    <div class="r">${f("Occupation", "Électricien")}${f("Province", "Québec")}${f("Période de paie", `${h.periodStart || "—"} au ${h.periodEnd || "—"}`)}${f("Semaine", h.week)}</div>
    <div class="r">${f("Gains", dollars(h.gains))}${f("Retenues", dollars(h.retenues))}${f("Paie nette", dollars(h.paieNette))}${f("CCQ #", h.ccqNumber || EMPLOYER_CCQ_NUMBER)}</div>
    <div class="r r4">${f("Gains imposables - Fédéral", dollars(h.imposableFederal))}${f("Gains imposables - Provincial", dollars(h.imposableProvincial))}${f("RBQ #", h.rbq || employer.rbq)}</div>
  </div>`;
}

// One stub (header + Transactions + Sommaire). The Sommaire is printed in two pairs of columns, read across
// (1st line left, 2nd right, …), like the employer's.
function stubHtml(data, employer) {
  const h = data.header || {};
  const txRows = (data.transactions || []).map((r) => `<tr>
    <td>${esc(r.description)}</td>
    <td class="num">${r.unite == null ? "" : /km|véhicule/i.test(r.description || "") ? num2(r.unite) : hm(r.unite)}</td>
    <td class="num">${r.taux == null ? "" : num4(r.taux)}</td>
    <td class="num">${money(r.montant)}</td></tr>`).join("");
  const cell = (r) => (r
    ? `<td>${esc(r.description)}</td><td class="num">${isHours(r) ? hm(r.periode) : num2(r.periode)}</td><td class="num">${isHours(r) ? hm(r.cumulatif) : num2(r.cumulatif)}</td>`
    : "<td></td><td></td><td></td>");
  const som = data.sommaire || [];
  const somRows = [];
  for (let i = 0; i < som.length; i += 2) somRows.push(`<tr>${cell(som[i])}${cell(som[i + 1])}</tr>`);
  return `<div class="stub">
    <div class="topref"><span>${esc(employer.name || EMPLOYER)}</span><span>${esc(h.ref || "")}</span></div>
    ${headerHtml(h, employer)}
    <div class="cols">
      <div>
        <div class="sec">Transactions</div>
        <table><thead><tr><th>Description</th><th class="num">Unité</th><th class="num">Taux</th><th class="num">Montant</th></tr></thead>
        <tbody>${txRows}</tbody></table>
      </div>
      <div>
        <div class="sec">Sommaire</div>
        <table><thead><tr><th>Description</th><th class="num">Période</th><th class="num">Cumulatif</th><th>Description</th><th class="num">Période</th><th class="num">Cumulatif</th></tr></thead>
        <tbody>${somRows.join("")}</tbody></table>
      </div>
    </div>
  </div>`;
}

// The middle part (deposit advice): employer's address, « NON-NÉGOCIABLE », the date and the employee.
function adviceHtml(h, employer) {
  const lines = [employer.name || EMPLOYER, ...(employer.addressLines || [])];
  if (employer.phone) lines.push(`Tél.: ${employer.phone}`);
  const who = [h.name, ...(h.addressLines || [])].filter(Boolean);
  return `<div class="advice">
    <div class="line"><div>${lines.map(esc).join("<br>")}</div><div>${esc(h.ref || "")}</div></div>
    <div class="nn">${"*".repeat(53)} NON-NÉGOCIABLE DOLLARS</div>
    <div class="amt"><span>${esc(chequeDate(h.date))}</span><span>******** $</span></div>
    <div>${who.map(esc).join("<br>")}</div>
    <div class="bottomref">${esc(h.ref || "")}</div>
  </div>`;
}

// One talon's markup. `data` = { header, transactions[], sommaire[] }; `employer` = { name, addressLines[], phone,
// rbq } (Paramètres › Paie). A talon (calculated, kept or imported) prints like the employer's « chèque avec deux
// talons »: the stub, the deposit advice, the stub again. The Dynacom cumulative is not a talon: stub only, with its note.
export function legacyTalonSheet(data, employer = {}) {
  const h = data.header || {};
  if (h.source === "dynacom-cumulative") {
    return `<div class="sheet">
      <div class="note" style="text-align:right;">Cumulatifs Dynacom — ce n'est pas un talon</div>
      ${stubHtml(data, employer)}
      <div class="note">Cumulatifs de l'année payés par Dynacom jusqu'au ${esc(h.periodEnd || "")} (fin de la semaine ${esc(h.week || "42")}) — ce n'est pas un talon : seule la colonne Cumulatif est connue. Les talons SparkLog partent de ces montants dès la semaine suivante.</div>
    </div>`;
  }
  const note = h.preview
    ? "Aperçu — semaine pas encore comptabilisée."
    : h.source === "calcul" ? "" : "Talon importé (ancien système), reproduit tel qu'importé.";
  return `<div class="sheet">
    ${stubHtml(data, employer)}
    ${adviceHtml(h, employer)}
    ${stubHtml(data, employer)}
    ${note ? `<div class="note">${esc(note)}</div>` : ""}
  </div>`;
}

export function legacyTalonDocument(sheets, title = "Talon de paie") {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>${LEGACY_TALON_STYLES}</style></head><body>${sheets.join("\n")}</body></html>`;
}

export function printLegacyTalon(data, title, employer = {}) {
  const w = window.open("", "_blank", "width=860,height=1100");
  if (!w) return false;
  w.document.open();
  w.document.write(legacyTalonDocument([legacyTalonSheet(data, employer)], title));
  w.document.close();
  w.onload = () => { w.focus(); w.print(); };
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* onload handles it */ } }, 500);
  return true;
}
