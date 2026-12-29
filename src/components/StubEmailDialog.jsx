import React, { useCallback, useEffect, useState } from "react";
import dayjs from "dayjs";
import { FileText, Mail, Send } from "lucide-react";
import { supabase } from "../supabaseClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { useT } from "@/lib/use-t";
import { withTimeout } from "@/lib/utils";
import { canResend, isToSend, sendStubEmails, sendTestStub, stubEmailState } from "@/lib/stub-email";

const APP_PASSWORD_URL = "https://myaccount.google.com/apppasswords";
const TONE = { sent: "success", failed: "destructive", unknown: "warning", changed: "warning", noEmail: "warning" };
const KNOWN_ERRORS = ["auth", "connection", "quota", "address", "refused", "pdf", "time", "network", "forbidden", "not_connected", "test_required",
  "no_email", "no_talon", "in_progress", "already_sent", "invalid_email", "invalid_app_password"];

// The week's talons by email, each employee their own PDF (owner only, migration 0197). One place for everything: the
// company's Gmail address, the test email, who received theirs, and « Renvoyer ».
export default function StubEmailDialog({ week, employer, onClose }) {
  const t = useT();
  const [confirm, confirmDialog] = useConfirmDialog();
  const [account, setAccount] = useState(null); // { address, tested_at } | null = not connected
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [off, setOff] = useState(() => new Set()); // unchecked people
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ address: "", password: "" });
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState(null); // { text, bad }

  const errorText = useCallback((code) => (KNOWN_ERRORS.includes(code) ? t(`stubEmail.error.${code}`) : t("stubEmail.error.other", { error: code })), [t]);

  const load = useCallback(async () => {
    const [acc, list] = await withTimeout(Promise.all([
      supabase.rpc("stub_email_account"),
      supabase.rpc("stub_email_week", { p_period_end: week.key }),
    ]), 20000);
    if (acc.error) throw acc.error;
    if (list.error) throw list.error;
    return { account: acc.data?.[0] || null, rows: list.data || [] };
  }, [week.key]);

  const show = useCallback((next) => { setAccount(next.account); setRows(next.rows); }, []);

  useEffect(() => {
    let alive = true;
    load()
      .then((next) => { if (alive) show(next); })
      .catch((e) => { if (alive) setMessage({ text: e?.code === "PGRST202" ? t("stubEmail.error.migration") : e?.message || String(e), bad: true }); })
      .finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, [load, show, t]);

  // One action at a time; the list is always read again afterwards, whatever happened.
  async function run(name, action) {
    setBusy(name);
    setMessage(null);
    try {
      setMessage(await action());
    } catch (e) {
      setMessage({ text: errorText(e?.message || String(e)), bad: true });
    }
    try { show(await load()); } catch { /* the message above stays */ }
    setBusy("");
  }

  const saveAccount = () => run("account", async () => {
    const { error } = await withTimeout(supabase.rpc("set_stub_email_account", { p_address: form.address.trim(), p_password: form.password }), 15000);
    if (error) throw error;
    setEditing(false);
    setForm({ address: "", password: "" });
    return { text: t("stubEmail.connected") };
  });

  async function disconnect() {
    if (!(await confirm(t("stubEmail.disconnectConfirm")))) return;
    run("account", async () => {
      const { error } = await withTimeout(supabase.rpc("set_stub_email_account", { p_address: null, p_password: null }), 15000);
      if (error) throw error;
      setEditing(false);
      return { text: t("stubEmail.disconnected") };
    });
  }

  const sendTest = () => run("test", async () => {
    const { sent_to: to } = await sendTestStub(supabase);
    return { text: t("stubEmail.testSent", { email: to }) };
  });

  async function send(people, resend) {
    const text = resend
      ? t("stubEmail.resendConfirm", { name: people[0].full_name || "", email: people[0].email })
      : t("stubEmail.sendConfirm", { count: people.length, week: week.weekNo, address: account.address });
    if (!(await confirm(text))) return;
    run("send", async () => {
      const { results, stopped } = await sendStubEmails(supabase, {
        periodEnd: week.key, userIds: people.map((p) => p.user_id), resend,
        onProgress: (done) => setMessage({ text: t("stubEmail.progress", { done, total: people.length }) }),
      });
      const sent = results.filter((r) => r.status === "sent").length;
      const summary = t("stubEmail.result", { sent, total: people.length });
      if (stopped) return { text: `${summary} ${errorText(stopped)}`, bad: true };
      return { text: summary, bad: sent < people.length };
    });
  }

  // The same file the employee receives.
  async function openPdf(row) {
    const tab = window.open("", "_blank");
    try {
      const [PDFLib, { buildStubPdf }] = await Promise.all([import("pdf-lib"), import("../../supabase/functions/_shared/stub_pdf.js")]);
      const bytes = await buildStubPdf(PDFLib, row.talon, employer);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      if (tab) tab.location.href = url;
      else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      tab?.close();
      setMessage({ text: errorText(e?.message || String(e)), bad: true });
    }
  }

  const toggle = (id) => setOff((prev) => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });
  const toSend = rows.filter((r) => isToSend(r) && !off.has(r.user_id));
  const ready = Boolean(account?.tested_at);
  const formShown = loaded && (editing || !account);

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        {confirmDialog}
        <DialogHeader>
          <DialogTitle>{t("stubEmail.title", { week: week.weekNo })}</DialogTitle>
          <DialogDescription>{t("stubEmail.intro", { from: week.start.format("YYYY-MM-DD"), to: week.key })}</DialogDescription>
        </DialogHeader>

        {!loaded && <p className="py-4 text-center text-sm text-muted-foreground">{t("common.working")}</p>}

        {account && !editing && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
            <Mail className="h-4 w-4 shrink-0" />
            <span className="min-w-0 break-all">{t("stubEmail.from")} <b>{account.address}</b></span>
            <span className="ml-auto flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="ghost" disabled={!!busy} onClick={() => { setForm({ address: account.address, password: "" }); setEditing(true); }}>{t("stubEmail.change")}</Button>
              <Button type="button" size="sm" variant={ready ? "outline" : "default"} disabled={!!busy} onClick={sendTest}>{busy === "test" ? t("common.working") : t("stubEmail.test")}</Button>
            </span>
            {!ready && <p className="w-full text-xs text-warning">{t("stubEmail.testFirst")}</p>}
          </div>
        )}

        {formShown && (
          <form className="space-y-3 rounded-lg border p-3 text-sm" onSubmit={(e) => { e.preventDefault(); saveAccount(); }}>
            <div className="font-semibold">{t("stubEmail.connectTitle")}</div>
            <ol className="list-decimal space-y-1 ps-5 text-xs text-muted-foreground">
              <li>{t("stubEmail.step1")}</li>
              <li>{t("stubEmail.step2")} <a className="text-primary underline" href={APP_PASSWORD_URL} target="_blank" rel="noreferrer">myaccount.google.com/apppasswords</a></li>
              <li>{t("stubEmail.step3")}</li>
            </ol>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("stubEmail.address")}</span>
                <Input type="email" autoComplete="off" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("stubEmail.password")}</span>
                <Input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={!!busy || !form.address.trim() || !form.password.trim()}>{busy === "account" ? t("common.working") : t("stubEmail.connect")}</Button>
              {account && <Button type="button" size="sm" variant="ghost" disabled={!!busy} onClick={() => setEditing(false)}>{t("common.cancel")}</Button>}
              {account && <Button type="button" size="sm" variant="outline" className="ml-auto" disabled={!!busy} onClick={disconnect}>{t("stubEmail.disconnect")}</Button>}
            </div>
          </form>
        )}

        {message && <div role="status" className={`rounded-md border px-3 py-2 text-sm ${message.bad ? "border-destructive/40 text-destructive" : "bg-muted"}`}>{message.text}</div>}

        {loaded && rows.length === 0 && !message && <p className="py-4 text-center text-sm text-muted-foreground">{t("stubEmail.none")}</p>}
        {rows.length > 0 && (
          <>
            <ul className="divide-y rounded-lg border">
              {rows.map((row) => {
                const state = stubEmailState(row);
                const when = state === "sent" || state === "changed" ? row.last_sent_at : null;
                return (
                  <li key={row.user_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                    <input
                      type="checkbox" className="h-4 w-4" aria-label={row.full_name || ""} disabled={!isToSend(row) || !!busy}
                      checked={isToSend(row) && !off.has(row.user_id)} onChange={() => toggle(row.user_id)}
                    />
                    <div className="min-w-0 flex-1 basis-40">
                      <div className="font-medium">{row.full_name || row.user_id}</div>
                      <div className="break-all text-xs text-muted-foreground">{row.email || "—"}</div>
                      {state === "failed" && row.error && <div className="text-xs text-destructive">{errorText(row.error)}</div>}
                      {(state === "unknown" || state === "changed") && <div className="text-xs text-warning">{t(`stubEmail.hint.${state}`)}</div>}
                    </div>
                    <Badge variant={TONE[state] || "outline"}>
                      {t(`stubEmail.state.${state}`)}{when ? ` · ${dayjs(when).format("DD MMM HH:mm")}` : ""}
                    </Badge>
                    <span className="flex gap-1">
                      <Button type="button" size="sm" variant="ghost" onClick={() => openPdf(row)}><FileText className="mr-1 h-4 w-4" />PDF</Button>
                      {canResend(row) && <Button type="button" size="sm" variant="outline" disabled={!!busy || !ready} onClick={() => send([row], true)}>{t("stubEmail.resend")}</Button>}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" disabled={!!busy || !ready || !toSend.length} onClick={() => send(toSend, false)}>
                <Send className="mr-1.5 h-4 w-4" />{busy === "send" ? t("common.working") : t("stubEmail.send", { count: toSend.length })}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t("stubEmail.note")}</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
