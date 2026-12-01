import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "../contexts/AuthContext";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { companyDate } from "@/lib/company-time";
import { friendlyErrorMessage } from "@/lib/error-messages";
import { isOwnerRole } from "@/lib/roles";
import { fetchResendCandidates, resendAll } from "@/lib/sheet-resend";
import { useT } from "@/lib/use-t";
import { supabase } from "@/supabaseClient";

// Gestion › Configuration › Google Sheet: sends the approved jobs of a period to the sheet again (owner only). Nothing changes in
// Sparklog: the jobs stay approved; the sheet only receives the rows it does not have.
export default function SheetResend() {
  const t = useT();
  const { role } = useAuth();
  const isOwner = isOwnerRole(role);
  const [from, setFrom] = useState("2026-10-17");
  const [to, setTo] = useState(companyDate());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [confirm, confirmDialog] = useConfirmDialog();

  async function run() {
    if (busy || !isOwner) return;
    setError("");
    setResult(null);
    setBusy(true);
    try {
      const jobs = await fetchResendCandidates(supabase, { from, to });
      if (jobs.length === 0) { setResult({ none: true }); return; }
      if (!(await confirm(t("sheetResend.confirm", { count: jobs.length, from, to })))) return;
      const total = await resendAll(supabase, jobs.map((job) => job.id), { onProgress: (done, count) => setProgress(t("sheetResend.progress", { done, total: count })) });
      setResult(total);
    } catch (failure) {
      setError(friendlyErrorMessage(failure, t, "sheetResend.failed"));
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div>
          <h2 className="font-semibold">{t("sheetResend.title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("sheetResend.description")}</p>
        </div>
        {!isOwner && <p className="text-sm text-muted-foreground" role="status">{t("sheetResend.ownerOnly")}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">
            <span className="text-muted-foreground">{t("sheetResend.from")}</span>
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label={t("sheetResend.from")} />
          </label>
          <label className="text-sm">
            <span className="text-muted-foreground">{t("sheetResend.to")}</span>
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label={t("sheetResend.to")} />
          </label>
        </div>
        <Button type="button" disabled={busy || !isOwner || !from || !to || from > to} onClick={run}>
          {busy ? (progress || t("common.working")) : t("sheetResend.button")}
        </Button>
        {result?.none && <p className="text-sm text-muted-foreground" role="status">{t("sheetResend.none")}</p>}
        {result && !result.none && <p className="text-sm" role="status">{t("sheetResend.done", { sent: result.sent, written: result.written, skipped: result.skipped })}</p>}
        {error && <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
        {confirmDialog}
      </CardContent>
    </Card>
  );
}
