import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, FileText, Paperclip, RotateCcw, X } from "lucide-react";
import { supabase } from "@/supabaseClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { STATE_VARIANTS } from "@/components/ExpensesPanel";
import { displayName } from "@/lib/display-name";
import { friendlyErrorMessage } from "@/lib/error-messages";
import {
  EXPENSE_FILTERS, expenseState, expenseTotal, fetchExpenseClaims, filterExpenses, formatMoney, isPdfPath, reviewExpense,
  signedReceiptUrls,
} from "@/lib/expenses";
import { useT } from "@/lib/use-t";

// À traiter › Dépenses: the expense claims of everyone. Approve / refuse (with an optional note); an approved claim is paid back
// on the employee's next talon posted in « Paie de la semaine ».
export default function ExpenseClaims() {
  const t = useT();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("pending");
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState(null);
  const { confirm, dialog } = useConfirmDialog();

  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let active = true;
    fetchExpenseClaims(supabase)
      .then((list) => { if (active) { setRows(list); setError(""); } })
      .catch((failure) => { if (active) setError(friendlyErrorMessage(failure, t, "expenses.errors.load")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t, reloadKey]);

  const shown = useMemo(() => filterExpenses(rows, filter), [rows, filter]);
  const total = expenseTotal(shown);

  async function act(claim, run, question) {
    if (question && !(await confirm(question))) return;
    setBusyId(claim.id);
    try {
      await run();
      load();
    } catch (failure) {
      setError(friendlyErrorMessage(failure, t, "expenses.errors.review"));
    } finally {
      setBusyId(null);
    }
  }

  async function open(path) {
    try {
      const url = (await signedReceiptUrls(supabase, [path])).get(path);
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    } catch (failure) {
      setError(friendlyErrorMessage(failure, t, "expenses.errors.load"));
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {dialog}
      <div>
        <h2 className="text-lg font-semibold">{t("expenses.managerTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("expenses.managerHint")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {EXPENSE_FILTERS.map((key) => (
          <Button key={key} type="button" size="sm" variant={filter === key ? "default" : "outline"} onClick={() => setFilter(key)}>
            {t(`expenses.filter.${key}`)} ({filterExpenses(rows, key).length})
          </Button>
        ))}
      </div>
      {error && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {loading && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
      {!loading && (
        <p className="text-sm font-medium">{t("expenses.total", { count: total.count, amount: formatMoney(total.amount) })}</p>
      )}
      {!loading && shown.length === 0 && <p className="text-sm text-muted-foreground">{t("expenses.noneManager")}</p>}
      {shown.map((claim) => {
        const state = expenseState(claim);
        const busy = busyId === claim.id;
        const name = displayName(claim.person, "—");
        return (
          <Card key={claim.id} className="space-y-2 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{name} · {formatMoney(claim.amount)} · {claim.expense_date}</span>
              <Badge variant={STATE_VARIANTS[state]}>{t(`expenses.state.${state}`)}</Badge>
            </div>
            <p className="whitespace-pre-line">{claim.description}</p>
            {claim.reviewed_by_name && (
              <p className="text-xs text-muted-foreground">
                {t("expenses.reviewedBy", { name: claim.reviewed_by_name })}{claim.review_note ? ` — ${claim.review_note}` : ""}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {(claim.receipt_paths || []).map((path, i) => (
                <Button key={path} type="button" size="sm" variant="outline" onClick={() => open(path)}>
                  {isPdfPath(path) ? <FileText className="mr-1 h-4 w-4" /> : <Paperclip className="mr-1 h-4 w-4" />}{t("expenses.receiptN", { n: i + 1 })}
                </Button>
              ))}
            </div>
            {claim.status === "pending" && (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  className="h-9 max-w-xs"
                  maxLength={500}
                  placeholder={t("expenses.notePlaceholder")}
                  value={notes[claim.id] || ""}
                  onChange={(e) => setNotes({ ...notes, [claim.id]: e.target.value })}
                />
                <Button type="button" size="sm" disabled={busy} onClick={() => act(claim, () => reviewExpense(supabase, claim.id, "approved", notes[claim.id]))}>
                  <Check className="mr-1 h-4 w-4" />{t("expenses.approve")}
                </Button>
                <Button type="button" size="sm" variant="destructive" disabled={busy}
                  onClick={() => act(claim, () => reviewExpense(supabase, claim.id, "refused", notes[claim.id]), t("expenses.refuseConfirm", { name, amount: formatMoney(claim.amount) }))}>
                  <X className="mr-1 h-4 w-4" />{t("expenses.refuse")}
                </Button>
              </div>
            )}
            {claim.status === "approved" && !claim.paid_period_end && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {t("expenses.nextTalon")}
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => act(claim, () => reviewExpense(supabase, claim.id, "pending"))}>
                  <RotateCcw className="mr-1 h-4 w-4" />{t("expenses.backToPending")}
                </Button>
              </div>
            )}
            {claim.status === "refused" && (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => act(claim, () => reviewExpense(supabase, claim.id, "pending"))}>
                <RotateCcw className="mr-1 h-4 w-4" />{t("expenses.backToPending")}
              </Button>
            )}
            {claim.paid_period_end && <p className="text-xs text-muted-foreground">{t("expenses.paidOn", { date: claim.paid_period_end })}</p>}
          </Card>
        );
      })}
    </div>
  );
}
