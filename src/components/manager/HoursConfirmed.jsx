import React from "react";
import dayjs from "dayjs";
import { Check } from "lucide-react";
import { useT } from "@/lib/use-t";

// Who confirmed the unusual hours of a sheet and when (migration 0196), with a cancel button while the sheet waits for approval.
export default function HoursConfirmed({ job, busy = false, onCancel = null }) {
  const t = useT();
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-success">
      <span className="inline-flex items-center gap-1">
        <Check className="h-3 w-3 shrink-0" />
        {t("hoursConfirm.by", {
          depart: String(job.depart || "").slice(0, 5), fin: String(job.fin || "").slice(0, 5),
          name: job.hours_confirmed_by_name || "—", date: dayjs(job.hours_confirmed_at).format("D MMM HH:mm"),
        })}
      </span>
      {onCancel && <button type="button" className="underline disabled:opacity-50" disabled={busy} onClick={() => onCancel(job)}>{t("hoursConfirm.cancel")}</button>}
    </div>
  );
}
