import React, { useState } from "react";
import { CheckCheck } from "lucide-react";
import { supabase } from "../../supabaseClient";
import { Button } from "@/components/ui/button";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { useT } from "@/lib/use-t";
import { approveJobs, fetchSubmittedWeek } from "@/lib/approve-week";

// « Approuver la semaine (tous) »: every submitted job of the selected week, all employees, with one confirmation.
// `weekStart` / `weekEnd` = YYYY-MM-DD (Sunday → Saturday); `label` names the week in the question; `onDone` reloads the table.
export default function ApproveWeek({ weekStart, weekEnd, label, onDone }) {
  const t = useT();
  const [confirm, confirmDialog] = useConfirmDialog();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function run() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const jobs = await fetchSubmittedWeek(supabase, { from: weekStart, to: weekEnd });
      if (!jobs.length) {
        setMessage(t("approveWeek.none"));
        return;
      }
      const people = new Set(jobs.map((job) => job.user_id)).size;
      const ok = await confirm(t("approveWeek.confirm", { label, count: jobs.length, people }));
      if (!ok) return;
      const result = await approveJobs(supabase, jobs.map((job) => job.id), {
        onProgress: (done, total) => setProgress(`${done} / ${total}`),
      });
      setMessage(result.stale
        ? t("approveWeek.doneStale", { count: result.approved, stale: result.stale })
        : t("approveWeek.done", { count: result.approved }));
      if (onDone) onDone();
    } catch (e) {
      setError(e?.message || t("approveWeek.failed"));
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  return (
    <>
      {confirmDialog}
      <Button type="button" size="sm" disabled={busy} onClick={run}>
        <CheckCheck className="mr-1.5 h-4 w-4" />{busy ? `${t("common.working")} ${progress}`.trim() : t("approveWeek.button")}
      </Button>
      {message && <span role="status" className="text-xs text-muted-foreground">{message}</span>}
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    </>
  );
}
