import React, { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Paperclip, Trash2, X } from "lucide-react";
import { supabase } from "@/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { companyDate } from "@/lib/company-time";
import { friendlyErrorMessage } from "@/lib/error-messages";
import {
  EXPENSE_FILE_ACCEPT, MAX_EXPENSE_RECEIPTS, addPickedExpenseFiles, expenseState, fetchMyExpenses, formatMoney, isPdfPath,
  signedReceiptUrls, submitExpense, validateExpense, withdrawExpense,
} from "@/lib/expenses";
import { useT } from "@/lib/use-t";

export const STATE_VARIANTS = Object.freeze({ pending: "warning", approved: "default", refused: "destructive", paid: "success" });

// « Mes dépenses » (Profil): the form to enter an expense with its receipts, then the person's own claims.
export default function ExpensesPanel({ userId }) {
  const t = useT();
  const today = companyDate();
  const input = useRef(null);
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: "", error: false });
  const [claims, setClaims] = useState([]);
  const [urls, setUrls] = useState(new Map());
  const { confirm, dialog } = useConfirmDialog();

  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let active = true;
    if (!userId) return undefined;
    fetchMyExpenses(supabase, userId)
      .then((rows) => { if (active) setClaims(rows); })
      .catch((error) => { if (active) setMessage({ text: friendlyErrorMessage(error, t, "expenses.errors.load"), error: true }); });
    return () => { active = false; };
  }, [userId, t, reloadKey]);

  function pick(event) {
    const { files: kept, skipped } = addPickedExpenseFiles(files, [...(event.target.files || [])]);
    setFiles(kept);
    setMessage(skipped ? { text: t("expenses.filesSkipped", { count: skipped, max: MAX_EXPENSE_RECEIPTS }), error: true } : { text: "", error: false });
    event.target.value = "";
  }

  async function send(event) {
    event.preventDefault();
    const problems = validateExpense({ date, amount, description, files }, today);
    if (problems.length) { setMessage({ text: problems.map((key) => t(key)).join(" "), error: true }); return; }
    setBusy(true);
    setMessage({ text: "", error: false });
    try {
      await submitExpense(supabase, { userId, date, amount, description, files });
      setAmount("");
      setDescription("");
      setFiles([]);
      setDate(today);
      setMessage({ text: t("expenses.sent"), error: false });
      load();
    } catch (error) {
      setMessage({ text: friendlyErrorMessage(error, t, "expenses.errors.send"), error: true });
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(claim) {
    if (!(await confirm(t("expenses.withdrawConfirm", { amount: formatMoney(claim.amount) })))) return;
    try {
      await withdrawExpense(supabase, claim.id);
      load();
    } catch (error) {
      setMessage({ text: friendlyErrorMessage(error, t, "expenses.errors.send"), error: true });
    }
  }

  async function open(path) {
    try {
      let map = urls;
      if (!map.has(path)) {
        map = new Map([...urls, ...(await signedReceiptUrls(supabase, [path]))]);
        setUrls(map);
      }
      const url = map.get(path);
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    } catch (error) {
      setMessage({ text: friendlyErrorMessage(error, t, "expenses.errors.load"), error: true });
    }
  }

  return (
    <div className="space-y-4">
      {dialog}
      <form onSubmit={send} className="space-y-3 rounded-lg border p-3">
        <p className="text-sm text-muted-foreground">{t("expenses.intro")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="expense-date">{t("expenses.date")}</Label>
            <Input id="expense-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="expense-amount">{t("expenses.amount")}</Label>
            <Input id="expense-amount" inputMode="decimal" placeholder="35,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="expense-description">{t("expenses.description")}</Label>
          <textarea
            id="expense-description"
            className="min-h-[70px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            maxLength={500}
            placeholder={t("expenses.descriptionPlaceholder")}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <input ref={input} type="file" accept={EXPENSE_FILE_ACCEPT} multiple className="hidden" onChange={pick} data-testid="expense-files" />
          <Button type="button" variant="outline" onClick={() => input.current?.click()} disabled={busy || files.length >= MAX_EXPENSE_RECEIPTS}>
            <Paperclip className="mr-2 h-4 w-4" />{t("expenses.addReceipt")}
          </Button>
          <p className="text-xs text-muted-foreground">{t("expenses.receiptHint", { max: MAX_EXPENSE_RECEIPTS })}</p>
          {files.length > 0 && (
            <ul className="space-y-1 text-sm">
              {files.map((file, i) => (
                <li key={`${file.name}-${i}`} className="flex items-center justify-between gap-2 rounded border px-2 py-1">
                  <span className="truncate">{file.name}</span>
                  <button type="button" aria-label={t("expenses.removeFile")} onClick={() => setFiles(files.filter((_, j) => j !== i))}><X className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {message.text && <p className={`text-sm ${message.error ? "text-destructive" : "text-primary"}`} role="status">{message.text}</p>}
        <Button type="submit" disabled={busy}>{busy ? t("expenses.sending") : t("expenses.send")}</Button>
      </form>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">{t("expenses.mine")}</h3>
        {claims.length === 0 && <p className="text-sm text-muted-foreground">{t("expenses.none")}</p>}
        {claims.map((claim) => {
          const state = expenseState(claim);
          return (
            <div key={claim.id} className="space-y-1 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{formatMoney(claim.amount)} · {claim.expense_date}</span>
                <Badge variant={STATE_VARIANTS[state]}>{t(`expenses.state.${state}`)}</Badge>
              </div>
              <p className="whitespace-pre-line">{claim.description}</p>
              {claim.status === "approved" && !claim.paid_period_end && <p className="text-xs text-muted-foreground">{t("expenses.nextTalon")}</p>}
              {claim.paid_period_end && <p className="text-xs text-muted-foreground">{t("expenses.paidOn", { date: claim.paid_period_end })}</p>}
              {claim.review_note && <p className="text-xs text-muted-foreground">{t("expenses.reviewNote")} : {claim.review_note}</p>}
              <div className="flex flex-wrap items-center gap-2">
                {(claim.receipt_paths || []).map((path, i) => (
                  <Button key={path} type="button" size="sm" variant="outline" onClick={() => open(path)}>
                    {isPdfPath(path) ? <FileText className="mr-1 h-4 w-4" /> : <Paperclip className="mr-1 h-4 w-4" />}{t("expenses.receiptN", { n: i + 1 })}
                  </Button>
                ))}
                {claim.status === "pending" && (
                  <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => withdraw(claim)}>
                    <Trash2 className="mr-1 h-4 w-4" />{t("expenses.withdraw")}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
