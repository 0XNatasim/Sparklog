import React, { useEffect, useMemo, useState } from "react";
import { Building2, FileText } from "lucide-react";
import { supabase } from "../supabaseClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import Fold from "@/components/ui/fold";
import { useT } from "@/lib/use-t";
import { useLanguage } from "@/components/language-provider";
import { isSubcontractorRole } from "@/lib/roles";
import { WORKFORCE_FUND, FSS } from "@/payroll/rules/2026.js";
import { fssRate } from "@/payroll/employer/fss.js";
import { parseAmount, taxFormRow, taxProfileUpsert } from "@/lib/tax-profile";
import { DEPOSIT_BANKS } from "@/lib/direct-deposit";
import { FixedPayFields, TaxAmountFields } from "@/components/employees/TaxProfileFields";

// Paramètres › Paie: employer parameters (payroll_employer_settings) and each employee's
// TD1 / TP-1015.3 amounts (employee_tax_profiles). Manager tier only (RLS, migration 0083).
const asText = (value) => (value == null ? "" : String(value));

// `taxForms={false}` (Gestion V3): the employees' forms are in each employee's card instead.
export default function PayrollSettings({ taxForms = true }) {
  const t = useT();
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <EmployerSection t={t} />
        {taxForms && <TaxFormsSection t={t} />}
      </CardContent>
    </Card>
  );
}

function EmployerSection({ t }) {
  const { language } = useLanguage();
  const [form, setForm] = useState({ payroll: "", fss: "general", cnesst: "", cnesstYear: "", stubAddress: "", stubPhone: "", rbq: "",
    depBank: "", depOriginator: "", depCentre: "", depShort: "", depRetInst: "", depRetTransit: "", depRetAccount: "" });
  // Direct deposit (0192): saved only once the migration has added its columns.
  const [hasDepositColumns, setHasDepositColumns] = useState(false);
  // The talon's employer block (0191): saved only once the migration has added its columns.
  const [hasStubColumns, setHasStubColumns] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from("payroll_employer_settings").select("*").maybeSingle();
      if (error) { setMessage(error.message); return; }
      if (data) {
        setForm({
          payroll: asText(data.annual_payroll_estimate),
          fss: data.fss_category || "general",
          cnesst: asText(data.cnesst_rate_per_100),
          cnesstYear: asText(data.cnesst_year),
          stubAddress: data.stub_address || "",
          stubPhone: data.stub_phone || "",
          rbq: data.rbq_number || "",
          depBank: data.deposit_bank || "",
          depOriginator: data.deposit_originator_id || "",
          depCentre: data.deposit_data_centre || "",
          depShort: data.deposit_short_name || "",
          depRetInst: data.deposit_return_institution || "",
          depRetTransit: data.deposit_return_transit || "",
          depRetAccount: data.deposit_return_account || "",
        });
        setHasStubColumns("stub_address" in data);
        setHasDepositColumns("deposit_bank" in data);
      }
    })();
  }, []);

  const payroll = parseAmount(form.payroll);
  const fssPreview = useMemo(
    () => fssRate({ fss: FSS }, { annualPayrollEstimate: Number.isFinite(payroll) ? payroll || 0 : 0, fssCategory: form.fss }),
    [payroll, form.fss]
  );

  async function save() {
    const cnesst = parseAmount(form.cnesst);
    const year = form.cnesstYear.trim() === "" ? null : Number(form.cnesstYear);
    if (Number.isNaN(payroll) || Number.isNaN(cnesst) || (cnesst != null && cnesst >= 100)
      || (year != null && (!Number.isInteger(year) || year < 2020 || year > 2100))) {
      setMessage(t("payrollSettings.invalid"));
      return;
    }
    setSaving(true);
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from("payroll_employer_settings").update({
      annual_payroll_estimate: payroll,
      fss_category: form.fss,
      cnesst_rate_per_100: cnesst,
      cnesst_year: year,
      ...(hasStubColumns ? {
        stub_address: form.stubAddress.trim() || null,
        stub_phone: form.stubPhone.trim() || null,
        rbq_number: form.rbq.trim() || null,
      } : {}),
      ...(hasDepositColumns ? {
        deposit_bank: form.depBank || null,
        deposit_originator_id: form.depOriginator.trim() || null,
        deposit_data_centre: form.depCentre.replace(/\D/g, "") || null,
        deposit_short_name: form.depShort.trim().slice(0, 15) || null,
        deposit_return_institution: form.depRetInst.replace(/\D/g, "") || null,
        deposit_return_transit: form.depRetTransit.replace(/\D/g, "") || null,
        deposit_return_account: form.depRetAccount.replace(/\D/g, "") || null,
      } : {}),
      updated_at: new Date().toISOString(),
      updated_by: auth?.user?.id || null,
    }).eq("id", true);
    setMessage(error?.message || t("payrollSettings.saved"));
    setSaving(false);
  }

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  return (
    <Fold icon={Building2} title={t("payrollSettings.employer.title")}>
      <div className="space-y-3 text-sm">
        <p className="text-xs text-muted-foreground">{t("payrollSettings.employer.help")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">{t("payrollSettings.payroll")}</span>
            <Input inputMode="decimal" value={form.payroll} onChange={set("payroll")} placeholder="0" className="h-11 font-mono sm:h-10" />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">{t("payrollSettings.fssCategory")}</span>
            <select value={form.fss} onChange={set("fss")} className="h-11 w-full rounded-md border border-input bg-background px-2 text-sm sm:h-10">
              <option value="general">{t("payrollSettings.fss.general")}</option>
              <option value="primary_manufacturing">{t("payrollSettings.fss.primary")}</option>
              <option value="public">{t("payrollSettings.fss.public")}</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">{t("payrollSettings.cnesst")}</span>
            <Input inputMode="decimal" value={form.cnesst} onChange={set("cnesst")} placeholder={t("payrollSettings.cnesstPlaceholder")} className="h-11 font-mono sm:h-10" />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">{t("payrollSettings.cnesstYear")}</span>
            <Input inputMode="numeric" value={form.cnesstYear} onChange={set("cnesstYear")} placeholder="2026" className="h-11 font-mono sm:h-10" />
          </label>
        </div>
        {hasStubColumns && (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">{t("payrollSettings.stub.help")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 sm:row-span-2">
                <span className="text-xs text-muted-foreground">{t("payrollSettings.stub.address")}</span>
                <textarea rows={4} value={form.stubAddress} onChange={set("stubAddress")} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("payrollSettings.stub.phone")}</span>
                <Input value={form.stubPhone} onChange={set("stubPhone")} className="h-11 sm:h-10" />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("payrollSettings.stub.rbq")}</span>
                <Input value={form.rbq} onChange={set("rbq")} className="h-11 font-mono sm:h-10" />
              </label>
            </div>
          </div>
        )}
        {hasDepositColumns && (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">{t("payrollSettings.deposit.help")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("payrollSettings.deposit.bank")}</span>
                <select
                  value={form.depBank}
                  onChange={(e) => { const bank = e.target.value; setForm((f) => ({ ...f, depBank: bank, depCentre: DEPOSIT_BANKS[bank]?.dataCentre || f.depCentre })); }}
                  className="h-11 w-full rounded-md border border-input bg-background px-2 text-sm sm:h-10"
                >
                  <option value="">{t("payrollSettings.deposit.bankNone")}</option>
                  {Object.values(DEPOSIT_BANKS).map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("payrollSettings.deposit.originator")}</span>
                <Input value={form.depOriginator} maxLength={10} onChange={set("depOriginator")} className="h-11 font-mono sm:h-10" />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("payrollSettings.deposit.dataCentre")}</span>
                <Input value={form.depCentre} maxLength={5} inputMode="numeric" onChange={set("depCentre")} className="h-11 font-mono sm:h-10" />
                <span className="text-xs text-muted-foreground">{t("payrollSettings.deposit.dataCentreHint")}</span>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("payrollSettings.deposit.shortName")}</span>
                <Input value={form.depShort} maxLength={15} onChange={set("depShort")} className="h-11 sm:h-10" />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("payrollSettings.deposit.returnInstitution")}</span>
                <Input value={form.depRetInst} maxLength={3} inputMode="numeric" onChange={set("depRetInst")} className="h-11 font-mono sm:h-10" />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("payrollSettings.deposit.returnTransit")}</span>
                <Input value={form.depRetTransit} maxLength={5} inputMode="numeric" onChange={set("depRetTransit")} className="h-11 font-mono sm:h-10" />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("payrollSettings.deposit.returnAccount")}</span>
                <Input value={form.depRetAccount} maxLength={12} inputMode="numeric" onChange={set("depRetAccount")} className="h-11 font-mono sm:h-10" />
              </label>
            </div>
          </div>
        )}
        <ul className="space-y-0.5 text-xs text-muted-foreground">
          <li>{t("payrollSettings.fssPreview", { rate: (fssPreview * 100).toLocaleString(language === "fr" ? "fr-CA" : "en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}</li>
          <li>{Number.isFinite(payroll) && payroll > WORKFORCE_FUND.payrollThreshold ? t("payrollSettings.fdrcmoYes") : t("payrollSettings.fdrcmoNo")}</li>
          {form.cnesst.trim() === "" && <li className="text-warning">{t("payrollSettings.cnesstMissing")}</li>}
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className="h-11 sm:h-10" disabled={saving} onClick={save}>{saving ? t("common.working") : t("common.save")}</Button>
          {message && <span className="text-xs text-muted-foreground" role="status">{message}</span>}
        </div>
      </div>
    </Fold>
  );
}

function TaxFormsSection({ t }) {
  const [rows, setRows] = useState([]);
  const [message, setMessage] = useState("");
  const [savingId, setSavingId] = useState(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.from("profiles").select("id, full_name, email, role, is_paused, hourly_rate").order("full_name", { ascending: true }),
      supabase.from("employee_tax_profiles").select("*"),
    ]).then(([{ data: people, error: pErr }, { data: forms, error: fErr }]) => {
      if (!alive) return;
      if (pErr || fErr) { setMessage((pErr || fErr).message); return; }
      const byUser = new Map((forms || []).map((row) => [row.user_id, row]));
      setRows((people || [])
        .filter((p) => !isSubcontractorRole(p.role))
        .map((p) => taxFormRow(p, byUser.get(p.id))));
    });
    return () => { alive = false; };
  }, []);

  const setField = (id, key, value) => setRows((list) => list.map((r) => (r.id === id ? { ...r, [key]: value } : r)));

  async function saveRow(row) {
    const { data: auth } = await supabase.auth.getUser();
    const { payload, error: problem } = taxProfileUpsert(row, auth?.user?.id || null);
    if (problem) { setMessage(t(problem)); return; }
    setSavingId(row.id);
    const { error } = await supabase.from("employee_tax_profiles").upsert(payload, { onConflict: "user_id" });
    setMessage(error?.message || t("payrollSettings.taxSaved", { name: row.name }));
    setSavingId(null);
  }

  return (
    <Fold icon={FileText} title={t("payrollSettings.tax.title")}>
      <div className="space-y-3 text-sm">
        <p className="text-xs text-muted-foreground">{t("payrollSettings.tax.help")}</p>
        {message && <p className="text-xs text-muted-foreground" role="status">{message}</p>}
        <div className="max-h-[32rem] space-y-2 overflow-y-auto pr-1">
          {rows.map((row) => (
            <div key={row.id} className="space-y-2 rounded border bg-muted/30 p-3">
              <div className="text-sm font-semibold">{row.name}{row.paused ? <span className="ml-2 text-xs font-normal text-muted-foreground">{t("payrollSettings.paused")}</span> : null}</div>
              <TaxAmountFields t={t} row={row} setField={setField} />
              <FixedPayFields t={t} row={row} setField={setField} />
              <Button type="button" size="sm" className="h-11 sm:h-9" disabled={savingId === row.id} onClick={() => saveRow(row)}>
                {savingId === row.id ? t("common.working") : t("common.save")}
              </Button>
            </div>
          ))}
        </div>
      </div>
    </Fold>
  );
}
