import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/use-t";
import { ADJUSTMENT_RATES, formatAdjustMinutes, parseAdjustHours, saveAdjustment } from "@/lib/payroll-adjustments";
import { supabase } from "../../supabaseClient";

const asText = (minutes) => {
  const value = Number(minutes) || 0;
  if (!value) return "";
  const abs = Math.abs(value);
  return `${value < 0 ? "-" : ""}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
};

// « Ajuster les heures » of one employee for one payroll week (before « Comptabiliser »): signed hours at the simple, 1.5x and
// double rate, with a written reason. Everything empty = the adjustment is removed.
export default function PayrollAdjustDialog({ open, onOpenChange, person, weekEnd, current, onSaved, client = supabase }) {
  const t = useT();
  const [values, setValues] = useState(() => Object.fromEntries(ADJUSTMENT_RATES.map((rate) => [rate.key, asText(current?.[rate.field])])));
  const [reason, setReason] = useState(current?.reason || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const parsed = Object.fromEntries(ADJUSTMENT_RATES.map((rate) => [rate.key, parseAdjustHours(values[rate.key])]));
  const invalid = ADJUSTMENT_RATES.some((rate) => parsed[rate.key] === null);
  const allZero = !invalid && ADJUSTMENT_RATES.every((rate) => parsed[rate.key] === 0);
  const reasonOk = reason.trim().length >= 3;

  async function save() {
    setBusy(true);
    setError("");
    try {
      await saveAdjustment(client, {
        userId: person.id, weekEnd,
        regularMinutes: parsed.regular, ot15Minutes: parsed.ot15, ot20Minutes: parsed.ot20, reason: reason.trim(),
      });
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      setError(e?.message === "week_already_posted" ? t("payAdjust.errors.posted") : (e?.message || t("payAdjust.errors.failed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("payAdjust.title", { name: person?.full_name || "" })}</DialogTitle>
          <DialogDescription>{t("payAdjust.description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {ADJUSTMENT_RATES.map((rate) => (
            <label key={rate.key} className="flex items-center justify-between gap-3 text-sm font-semibold">
              <span>{t(rate.labelKey)}</span>
              <span className="flex items-center gap-2">
                <Input
                  className="h-10 w-28 text-right font-mono"
                  inputMode="text"
                  placeholder="0:00"
                  aria-label={t(rate.labelKey)}
                  value={values[rate.key]}
                  onChange={(e) => setValues((prev) => ({ ...prev, [rate.key]: e.target.value }))}
                />
                <span className="w-16 text-xs font-normal text-muted-foreground">
                  {parsed[rate.key] === null ? t("payAdjust.unreadable") : formatAdjustMinutes(parsed[rate.key])}
                </span>
              </span>
            </label>
          ))}
          <p className="text-xs text-muted-foreground">{t("payAdjust.format")}</p>
          <label className="grid gap-1 text-sm font-semibold">
            {t("payAdjust.reason")}
            <Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} aria-label={t("payAdjust.reason")} />
          </label>
          {error && <div className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-sm text-destructive">{error}</div>}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t("common.cancel")}</Button>
          <Button type="button" onClick={save} disabled={busy || invalid || (!allZero && !reasonOk) || (allZero && !current)}>
            {busy ? t("common.working") : allZero ? t("payAdjust.remove") : t("payAdjust.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
