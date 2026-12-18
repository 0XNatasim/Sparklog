import React from "react";
import { X } from "lucide-react";
import { SECTOR_ORDER } from "@/payroll/multi-sector";
import { hasOtherSector, newSectorRow, sectorHourTotals, sortSectorRows } from "@/lib/calcul-sectors";

const HOURS = [
  ["regularHours", "payroll.regularHours"],
  ["ot150Hours", "payroll.ot150Hours"],
  ["ot200Hours", "payroll.ot200Hours"],
  ["returnNbHours", "payroll.returnNbHours"],
];
const cell = "w-full rounded-md border border-input bg-background px-1.5 py-1 text-right text-xs tabular-nums disabled:opacity-60";

// Calcul: a week split by CCQ sector (V2.4.425). The rows are the source of the week's hours; the IC row takes
// the typed base rate. Adding a sector to a single-rate week starts an IC row with the current hours.
export default function CalculSectorRows({ pay, setPay, profile, date, disabled, t }) {
  const rows = Array.isArray(pay.sectors) ? pay.sectors : [];
  const split = hasOtherSector(rows);
  const missing = SECTOR_ORDER.filter((s) => s !== "IC" && !rows.some((r) => r.sector === s));

  function commit(next) {
    if (!hasOtherSector(next)) {
      // Back to a single rate: the hours left are those of the remaining (IC) row.
      setPay((s) => ({ ...s, sectors: null, ...(next.length ? sectorHourTotals(next) : {}) }));
      return;
    }
    const sorted = sortSectorRows(next);
    setPay((s) => ({ ...s, sectors: sorted, ...sectorHourTotals(sorted) }));
  }
  function add(sector) {
    if (!sector) return;
    const base = rows.length ? rows : [{
      sector: "IC", rate: pay.baseRate, benefits: null,
      regularHours: Number(pay.regularHours) || 0, ot150Hours: Number(pay.ot150Hours) || 0,
      ot200Hours: Number(pay.ot200Hours) || 0, returnNbHours: Number(pay.returnNbHours) || 0,
    }];
    commit([...base, newSectorRow(profile, sector, date)]);
  }
  const edit = (i, key) => (e) => commit(rows.map((r, j) => (j === i ? { ...r, [key]: e.target.value } : r)));

  if (!split && disabled) return null;
  return (
    <div className="mb-3 space-y-2 rounded-md border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold">{t("payroll.sectors.title")}</span>
        {!disabled && missing.length > 0 && (
          <select aria-label={t("payroll.sectors.add")} value="" onChange={(e) => add(e.target.value)} className="rounded-md border border-input bg-background px-2 py-1 text-xs">
            <option value="">{t("payroll.sectors.add")}</option>
            {missing.map((s) => <option key={s} value={s}>{t(`sectors.short.${s}`)}</option>)}
          </select>
        )}
      </div>
      {split && (
        <>
          <p className="text-xs text-muted-foreground">{t("payroll.sectors.hint")}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-xs">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="px-1 text-left font-medium">{t("payroll.sectors.colSector")}</th>
                  {HOURS.map(([k, label]) => <th key={k} className="px-1 text-right font-medium">{t(label)}</th>)}
                  <th className="px-1 text-right font-medium">{t("payroll.sectors.colRate")}</th>
                  <th className="w-6" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.sector} className="align-top">
                    <td className="px-1 py-1 font-medium">{t(`sectors.short.${r.sector}`)}</td>
                    {HOURS.map(([k, label]) => (
                      <td key={k} className="px-1 py-1">
                        <input type="number" step="0.25" min="0" aria-label={`${t(`sectors.short.${r.sector}`)} — ${t(label)}`} value={r[k]} onChange={edit(i, k)} disabled={disabled} className={cell} />
                      </td>
                    ))}
                    <td className="px-1 py-1">
                      {r.sector === "IC"
                        ? <div className="px-1.5 py-1 text-right tabular-nums">{Number(pay.baseRate || 0).toFixed(2)}</div>
                        : <input type="number" step="0.01" min="0" aria-label={`${t(`sectors.short.${r.sector}`)} — ${t("payroll.sectors.colRate")}`} value={r.rate} onChange={edit(i, "rate")} disabled={disabled} className={cell} />}
                      {r.sector !== "IC" && (r.rate === "" || r.rate == null) && <p className="mt-0.5 text-[11px] text-destructive">{t("payroll.sectors.rateMissing")}</p>}
                      {r.sector !== "IC" && !r.benefits && <p className="mt-0.5 text-[11px] text-warning-foreground">{t("payroll.sectors.benefitsMissing")}</p>}
                    </td>
                    <td className="py-1">
                      {r.sector !== "IC" && !disabled && (
                        <button type="button" aria-label={t("payroll.sectors.remove")} title={t("payroll.sectors.remove")} onClick={() => commit(rows.filter((_, j) => j !== i))} className="rounded p-1 text-muted-foreground hover:text-destructive">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
