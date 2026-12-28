import React from "react";
import { SHIFT_PREMIUM_RATES } from "@/payroll/earnings";

// Calcul: hours of the week that earn an evening / night premium. They are part of the regular and overtime hours typed
// below; the premium is added on top. EQ2 and EQ3 have the same rate: hours typed here go to EQ2.
const GROUPS = [
  { shift: "EQ2", codes: ["EQ2", "EQ3"], labelKey: "payroll.shifts.team" },
  { shift: "DEPL", codes: ["DEPL"], labelKey: "payroll.shifts.moved" },
];

export default function CalculShiftFields({ pay, setPay, disabled, t }) {
  const rows = Array.isArray(pay.shifts) ? pay.shifts : [];
  if (disabled && !rows.length) return null;
  // Hours of another sector come from its sheets (their own rate): shown on the talon, not typed here.
  const inGroup = (row, codes) => row.sector === "IC" && codes.includes(row.shift);
  const edit = (group) => (e) => {
    const rest = rows.filter((row) => !inGroup(row, group.codes));
    const hours = e.target.value;
    setPay((s) => ({ ...s, shifts: hours === "" ? rest : [...rest, { sector: "IC", shift: group.shift, hours }] }));
  };
  return (
    <div className="mb-3 space-y-2 rounded-md border bg-muted/20 p-3">
      <span className="text-xs font-semibold">{t("payroll.shifts.title")}</span>
      <p className="text-xs text-muted-foreground">{t("payroll.shifts.hint")}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {GROUPS.map((group) => {
          const own = rows.filter((row) => inGroup(row, group.codes));
          const value = own.length > 1 ? own.reduce((sum, row) => sum + (Number(row.hours) || 0), 0) : own[0]?.hours ?? "";
          return (
            <label key={group.shift} className="block text-xs">
              <span className="text-muted-foreground">{t(group.labelKey)} ({Math.round(SHIFT_PREMIUM_RATES.IC[group.shift] * 100)} %)</span>
              <input type="number" step="0.25" min="0" value={value} disabled={disabled} onChange={edit(group)}
                className="mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60" />
            </label>
          );
        })}
      </div>
    </div>
  );
}
