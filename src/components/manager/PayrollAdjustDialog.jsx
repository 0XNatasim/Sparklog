import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/use-t";
import { ADJUSTMENT_RATES, formatAdjustKm, formatAdjustMinutes, parseAdjustHours, parseAdjustKm, saveAdjustment } from "@/lib/payroll-adjustments";
import { supabase } from "../../supabaseClient";

const plain = (minutes) => formatAdjustMinutes(Math.abs(minutes)).replace("+", "");

const asText = (minutes) => {
  const value = Number(minutes) || 0;
  if (!value) return "";
  const abs = Math.abs(value);
  return `${value < 0 ? "-" : ""}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
};

// « Ajuster les heures » of one employee for one payroll week (before « Comptabiliser »): signed hours at the simple, 1.5x and
// double rate and of return paid without benefits, with a written reason. Everything empty = the adjustment is removed.
// `baseMinutes` = the minutes the talon holds WITHOUT any adjustment: the dialog shows it and the result after the adjustment, because the
// numbers typed here are ADDED to it (typing the week's total again doubles the hours).
export default function PayrollAdjustDialog({ open, onOpenChange, person, weekEnd, current, baseMinutes = null, onSaved, client = supabase }) {
  const t = useT();
  const [values, setValues] = useState(() => Object.fromEntries(ADJUSTMENT_RATES.map((rate) => [rate.key, asText(current?.[rate.field])])));
  const [kmText, setKmText] = useState(() => (current?.km ? String(current.km).replace(".", ",") : ""));
  const [reason, setReason] = useState(current?.reason || "");
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState("");

  const parsed = Object.fromEntries(ADJUSTMENT_RATES.map((rate) => [rate.key, parseAdjustHours(values[rate.key])]));
  const km = parseAdjustKm(kmText);
  const hoursInvalid = ADJUSTMENT_RATES.some((rate) => parsed[rate.key] === null);
  const invalid = hoursInvalid || km === null;
  const allZero = !invalid && km === 0 && ADJUSTMENT_RATES.every((rate) => parsed[rate.key] === 0);
  const reasonOk = reason.trim().length >= 3;
  const delta = hoursInvalid ? 0 : ADJUSTMENT_RATES.reduce((sum, rate) => sum + parsed[rate.key], 0);
  const known = Number.isFinite(baseMinutes) && baseMinutes > 0;
  // Adding at least half of what the week already holds is almost always the week's total typed again instead of the difference.
  const looksDoubled = known && delta > 0 && delta * 2 >= baseMinutes;

  async function save() {
    setBusy(true);
    setError("");
    try {
      if (looksDoubled && !sure) return;
      await saveAdjustment(client, {
        userId: person.id, weekEnd,
        regularMinutes: parsed.regular, ot15Minutes: parsed.ot15, ot20Minutes: parsed.ot20, returnMinutes: parsed.return, km, reason: reason.trim(),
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
          <label className="flex items-center justify-between gap-3 text-sm font-semibold">
            <span>{t("payAdjust.km")}</span>
            <span className="flex items-center gap-2">
              <Input className="h-10 w-28 text-right font-mono" inputMode="text" placeholder="0" aria-label={t("payAdjust.km")} value={kmText} onChange={(e) => setKmText(e.target.value)} />
              <span className="w-16 text-xs font-normal text-muted-foreground">{km === null ? t("payAdjust.unreadable") : formatAdjustKm(km)}</span>
            </span>
          </label>
          <p className="text-xs text-muted-foreground">{t("payAdjust.format")} {t("payAdjust.kmHint")}</p>
          {known && (
            <div className="rounded-md border bg-muted/40 p-2 text-sm" data-testid="adjust-summary">
              <div className="flex justify-between"><span>{t("payAdjust.calculated")}</span><span className="font-mono">{plain(baseMinutes)}</span></div>
              <div className="flex justify-between"><span>{t("payAdjust.adjustment")}</span><span className="font-mono">{formatAdjustMinutes(delta)}</span></div>
              <div className="flex justify-between font-semibold"><span>{t("payAdjust.after")}</span><span className="font-mono">{plain(Math.max(0, baseMinutes + delta))}</span></div>
            </div>
          )}
          {looksDoubled && (
            <label className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning/10 p-2 text-sm" role="alert">
              <input type="checkbox" className="mt-1" checked={sure} onChange={(e) => setSure(e.target.checked)} />
              <span>{t("payAdjust.doubleWarning", { added: plain(delta), base: plain(baseMinutes) })}</span>
            </label>
          )}
          <label className="grid gap-1 text-sm font-semibold">
            {t("payAdjust.reason")}
            <Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} aria-label={t("payAdjust.reason")} />
          </label>
          {error && <div className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-sm text-destructive">{error}</div>}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t("common.cancel")}</Button>
          <Button type="button" onClick={save} disabled={busy || invalid || (!allZero && !reasonOk) || (allZero && !current) || (looksDoubled && !sure)}>
            {busy ? t("common.working") : allZero ? t("payAdjust.remove") : t("payAdjust.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
