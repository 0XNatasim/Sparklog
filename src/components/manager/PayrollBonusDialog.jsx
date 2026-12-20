import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/use-t";
import { parseBonusAmount, saveBonus } from "@/lib/payroll-bonuses";
import { supabase } from "../../supabaseClient";

// « Ajouter un boni » of one employee for one payroll week (before « Comptabiliser »): a dollar amount (taxable, no 13 %) and a
// written reason. An empty / zero amount removes the bonus.
export default function PayrollBonusDialog({ open, onOpenChange, person, weekEnd, current, onSaved, client = supabase }) {
  const t = useT();
  const [text, setText] = useState(current?.amount ? String(current.amount).replace(".", ",") : "");
  const [reason, setReason] = useState(current?.reason || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const amount = parseBonusAmount(text);
  const invalid = amount === null;
  const zero = amount === 0;
  const reasonOk = reason.trim().length >= 3;

  async function save() {
    setBusy(true);
    setError("");
    try {
      await saveBonus(client, { userId: person.id, weekEnd, amount, reason: reason.trim() });
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      setError(e?.message === "week_already_posted" ? t("payBonus.errors.posted") : (e?.message || t("payBonus.errors.failed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("payBonus.title", { name: person?.full_name || "" })}</DialogTitle>
          <DialogDescription>{t("payBonus.description")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="grid gap-1 text-sm font-semibold">
            {t("payBonus.amount")}
            <Input className="h-10 w-40 text-right font-mono" inputMode="decimal" placeholder="0,00" value={text}
              aria-label={t("payBonus.amount")} onChange={(e) => setText(e.target.value)} />
            {invalid && <span className="text-xs font-normal text-destructive">{t("payBonus.unreadable")}</span>}
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            {t("payBonus.reason")}
            <Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} aria-label={t("payBonus.reason")} />
          </label>
          {error && <div className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-sm text-destructive">{error}</div>}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t("common.cancel")}</Button>
          <Button type="button" onClick={save} disabled={busy || invalid || (!zero && !reasonOk) || (zero && !current)}>
            {busy ? t("common.working") : zero ? t("payBonus.remove") : t("payBonus.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
