import React, { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAuth } from "../contexts/AuthContext";
import { useT } from "@/lib/use-t";
import { withTimeout } from "@/lib/utils";

// Employee's bank account for the direct-deposit file. Like the NAS (NasField), the account is a Supabase Vault
// secret reachable only through audited owner-only RPCs (migration 0192): bank_account_masked shows
// « institution-transit-•••123 », set_bank_account replaces it after the owner re-enters their password.
// The full number is never shown again.
export default function BankAccountField({ employeeId, privileged }) {
  const t = useT();
  const { user } = useAuth();
  const [masked, setMasked] = useState(null);
  const [mode, setMode] = useState("hidden"); // hidden | password | editing
  const [password, setPassword] = useState("");
  const [form, setForm] = useState({ institution: "", transit: "", account: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!privileged || !employeeId) return undefined;
    let alive = true;
    supabase.rpc("bank_account_masked", { target: employeeId }).then(({ data }) => { if (alive) setMasked(data || null); });
    return () => { alive = false; };
  }, [employeeId, privileged]);

  if (!privileged) {
    return <span className="text-sm text-muted-foreground">{t("employees.bank.ownerOnly")}</span>;
  }

  async function confirmPassword() {
    setBusy(true); setErr("");
    try {
      const { error } = await withTimeout(supabase.auth.signInWithPassword({ email: user.email, password }), 12000);
      if (error) throw new Error(t("employees.nasBadPassword"));
      setMode("editing");
      setPassword("");
    } catch (e) {
      setErr(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const institution = form.institution.replace(/\D/g, "");
    const transit = form.transit.replace(/\D/g, "");
    const account = form.account.replace(/\D/g, "");
    const clearing = !institution && !transit && !account;
    if (!clearing && !(/^\d{3}$/.test(institution) && /^\d{5}$/.test(transit) && /^\d{1,12}$/.test(account))) {
      setErr(t("employees.bank.invalid"));
      return;
    }
    setBusy(true); setErr("");
    try {
      const { error } = await withTimeout(
        supabase.rpc("set_bank_account", { target: employeeId, p_institution: institution || null, p_transit: transit || null, p_account: account || null }),
        12000
      );
      if (error) throw error.message === "invalid_bank_account" ? new Error(t("employees.bank.invalid")) : error;
      setMasked(clearing ? null : `${institution}-${transit}-•••${account.slice(-3)}`);
      setMode("hidden");
      setForm({ institution: "", transit: "", account: "" });
    } catch (e) {
      setErr(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  function cancel() {
    setMode("hidden"); setPassword(""); setForm({ institution: "", transit: "", account: "" }); setErr("");
  }

  const digits = (key, max) => (e) => setForm((f) => ({ ...f, [key]: e.target.value.replace(/\D/g, "").slice(0, max) }));

  if (mode === "password") {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("employees.nasPasswordPrompt")} className="h-9" autoFocus onKeyDown={(e) => { if (e.key === "Enter") confirmPassword(); }} />
          <Button type="button" size="sm" onClick={confirmPassword} disabled={busy || !password}>{t("common.save")}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={cancel} disabled={busy}>{t("common.cancel")}</Button>
        </div>
        {err && <span className="text-xs text-destructive">{err}</span>}
      </div>
    );
  }

  if (mode === "editing") {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Input value={form.institution} inputMode="numeric" onChange={digits("institution", 3)} placeholder={t("employees.bank.institution")} aria-label={t("employees.bank.institution")} className="h-9 w-24" autoFocus />
          <Input value={form.transit} inputMode="numeric" onChange={digits("transit", 5)} placeholder={t("employees.bank.transit")} aria-label={t("employees.bank.transit")} className="h-9 w-28" />
          <Input value={form.account} inputMode="numeric" onChange={digits("account", 12)} placeholder={t("employees.bank.account")} aria-label={t("employees.bank.account")} className="h-9 w-40" />
          <Button type="button" size="sm" onClick={save} disabled={busy}>{t("common.save")}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={cancel} disabled={busy}>{t("common.cancel")}</Button>
        </div>
        {err && <span className="text-xs text-destructive">{err}</span>}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-sm text-muted-foreground">{masked || t("employees.bank.notSet")}</span>
      <Button type="button" size="sm" variant="outline" onClick={() => setMode("password")}>{t("employees.bank.edit")}</Button>
    </div>
  );
}
