import React, { useCallback, useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, BadgeCheck, CheckCircle2, Download, Printer } from "lucide-react";
import { supabase } from "../../supabaseClient";
import { useAuth } from "../../contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import WeeklyReportButton from "@/components/WeeklyReportButton";
import { useT } from "@/lib/use-t";
import { cn } from "@/lib/utils";
import { fetchAllRows } from "@/lib/fetch-all";
import { loadWeekMeals } from "@/lib/week-meals";
import { companyDate } from "@/lib/company-time";
import { ccqWeekNumber } from "@/lib/ccq-week";
import { isOwnerRole } from "@/lib/roles";
import { loadHolidayDates } from "@/lib/company-holidays";
import { employerFromSettings, loadEmployerSettings, loadTaxProfiles, stubEmployerFromSettings } from "@/lib/payroll-settings";
import { computeEmployeeWeekTalon, formatTalonRef, YTD_COLUMN_TO_KEY, YTD_CCQ_COLUMN_TO_KEY } from "@/payroll/employee-week";
import { liveCalculTalon } from "@/lib/calcul-talon";
import { buildDepositFile, depositAmount, depositSettingsFromRow, depositSettingsProblems } from "@/lib/direct-deposit";
import { openTalonsPrint } from "@/lib/talon-print";
import { formatRoundingMinutes, loadDayRounding, roundingFor, weekRoundingSummary } from "@/lib/day-rounding";
import PayrollAdjustDialog from "@/components/manager/PayrollAdjustDialog";
import PayrollBonusDialog from "@/components/manager/PayrollBonusDialog";
import PayrollReview from "@/components/manager/PayrollReview";
import { fetchWeekBonuses } from "@/lib/payroll-bonuses";
import { fetchWeekAdjustments, formatAdjustKm, formatAdjustMinutes, hasAdjustment, hasHourAdjustment } from "@/lib/payroll-adjustments";
import { fetchWeekExpenses } from "@/lib/expenses";
import { lastCompletedWeekEnd, payYearOfWeek, payYearStart, planPayrollWeek, postPayrollWeek, ROW_TONES, rowTone, weekBounds } from "@/lib/payroll-week";

const PROFILE_COLUMNS = "id, full_name, role, hourly_rate, km_rate, team_leader_premium, team_leader_premium_ccq, team_leader_premium_overtime, apprentice_level, union_association, employee_number, ccq_number, phone_data_reimbursement, storage_compensation, storage_compensation_amount, overtime_first_hour_double, return_with_benefits_to_8h, first_trip_unpaid, ten_hour_days, foreman_from";
const LEDGER_COLUMNS = ["user_id", "period_end", "period_start", "talon_seq", "boss_approved", ...[...YTD_COLUMN_TO_KEY, ...YTD_CCQ_COLUMN_TO_KEY].map(([, col]) => col)].join(", ");
const WEEKS_BACK = 12;

const money = (v) => `${(Number(v) || 0).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
const hours = (v) => {
  const m = Math.round((Number(v) || 0) * 60);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};
const unwrap = (res) => {
  if (res.error) throw res.error;
  return res.data || [];
};

const STATE_STYLE = {
  posted: "bg-info/15 text-info",
  ready: "bg-success/15 text-success",
  pending: "bg-warning/15 text-warning",
  blockedEarlier: "bg-warning/15 text-warning",
  blockedLater: "bg-warning/15 text-warning",
  error: "bg-destructive/15 text-destructive",
  empty: "bg-muted text-muted-foreground",
  closed: "bg-muted text-muted-foreground",
};

// Colours of rowTone(): the bar on the left of a row and the number in its filter chip.
const TONE_BAR = {
  blocked: "border-l-destructive", check: "border-l-warning", ready: "border-l-success", posted: "border-l-info", none: "border-l-transparent",
};
const TONE_CHIP = {
  blocked: "bg-destructive/15 text-destructive", check: "bg-warning/15 text-warning", ready: "bg-success/15 text-success", posted: "bg-info/15 text-info",
};

// Gestion V3 › Paie › Paie de la semaine: the week is picked once, then approvals → calcul and
// comptabilisation for every ready employee → all talons → DAS → summary and CCQ report.
// `v2` (Paie de la semaine V2): same data, same calculation and same actions, with the overview, the coloured rows and
// their filters, the bottom bar and the one-employee-at-a-time review. Without it the page is the original one.
export default function PayrollWeek({ messier = false, v2 = false }) {
  const t = useT();
  const { role } = useAuth();
  const [confirm, confirmDialog] = useConfirmDialog();
  const [params, setParams] = useSearchParams();
  const lastEnd = useMemo(() => lastCompletedWeekEnd(companyDate()), []);
  const weekEnd = /^\d{4}-\d{2}-\d{2}$/.test(params.get("week") || "") ? params.get("week") : lastEnd;
  const weekOptions = useMemo(() => {
    const list = [];
    for (let i = -1; i < WEEKS_BACK; i += 1) list.push(dayjs(lastEnd).subtract(i, "week").format("YYYY-MM-DD"));
    if (!list.includes(weekEnd)) list.push(weekEnd);
    return list.sort().reverse();
  }, [lastEnd, weekEnd]);
  const [data, setData] = useState(null);
  const [adjusting, setAdjusting] = useState(null); // profile whose hours are being adjusted
  const [bonusFor, setBonusFor] = useState(null); // profile whose bonus is being edited
  const [toneFilter, setToneFilter] = useState("all");
  const [review, setReview] = useState(null); // V2 review: { ids, index }, the list as it was when the review opened
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");

  const bounds = weekBounds(weekEnd);
  const weekNo = ccqWeekNumber(dayjs(weekEnd));
  const weekForReport = useMemo(() => ({ start: dayjs(bounds.start), end: dayjs(bounds.end), weekNo }), [bounds.start, bounds.end, weekNo]);

  const load = useCallback(async () => {
    try {
      const { end } = weekBounds(weekEnd);
      const payYear = payYearOfWeek(end); // cumulatives restart with each pay year
      const [profiles, jobs, seeds, ledger, kept, settingsRow, taxProfiles, holidayDates, rounding, adjustments, meals, expenses, bonuses] = await Promise.all([
        supabase.from("profiles").select(PROFILE_COLUMNS).then(unwrap),
        fetchAllRows(() => supabase.from("jobs").select(`id, user_id, job_date, status, depart, arrivee, fin, km_total, km_aller, km_retour, return_time_minutes, sector, shift${v2 ? ", ot" : ""}`).gte("job_date", payYearStart(payYear)).lte("job_date", end).order("id")).then(unwrap),
        supabase.from("payroll_ytd").select("*").eq("tax_year", payYear).then(unwrap),
        fetchAllRows(() => supabase.from("payroll_period_ledger").select(LEDGER_COLUMNS).eq("tax_year", payYear).order("period_end").order("user_id")).then(unwrap),
        supabase.from("payroll_period_ledger").select("user_id, imported_talon").eq("tax_year", payYear).eq("period_end", end).then(unwrap),
        loadEmployerSettings(),
        loadTaxProfiles(),
        loadHolidayDates(),
        loadDayRounding({ untilDate: end }),
        fetchWeekAdjustments(supabase, end),
        loadWeekMeals(supabase, { from: weekBounds(weekEnd).start, to: end }),
        fetchWeekExpenses(supabase, end),
        fetchWeekBonuses(supabase, end),
      ]);
      const ledgerByUser = new Map();
      for (const row of ledger) {
        if (!ledgerByUser.has(row.user_id)) ledgerByUser.set(row.user_id, []);
        ledgerByUser.get(row.user_id).push(row);
      }
      setErr("");
      setData({
        weekEnd: end, profiles, jobs, ledgerByUser, taxProfiles, holidayDates, rounding, adjustments, meals, expenses, bonuses,
        seedByUser: new Map(seeds.map((row) => [row.user_id, row])),
        keptByUser: new Map(kept.filter((row) => row.imported_talon).map((row) => [row.user_id, row.imported_talon])),
        employer: employerFromSettings(settingsRow),
        stubEmployer: stubEmployerFromSettings(settingsRow),
        deposit: depositSettingsFromRow(settingsRow),
        hasDepositColumns: Boolean(settingsRow && "deposit_bank" in settingsRow),
      });
    } catch (e) {
      setErr(e?.message || t("payWeek.failedLoad"));
    } finally {
      setLoading(false);
    }
  }, [weekEnd, t, v2]);

  // load() sets state only after its first await.
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  const plan = useMemo(() => {
    if (!data || data.weekEnd !== weekEnd) return null;
    const { start } = weekBounds(weekEnd);
    return planPayrollWeek({
      weekEnd,
      profiles: data.profiles,
      jobs: data.jobs,
      ledgerByUser: data.ledgerByUser,
      seedByUser: data.seedByUser,
      taxProfiles: data.taxProfiles,
      compute: (profile, approved, opening) => computeEmployeeWeekTalon({
        profile, jobs: approved, opening, frequency: "weekly", includePhone: true, includeStorage: true,
        weekDate: start, messierMethod: messier, holidayDates: data.holidayDates, employer: data.employer,
        taxProfile: data.taxProfiles.get(profile.id), rounding: roundingFor(data.rounding, profile.id),
        hourAdjustment: data.adjustments?.get(profile.id) || null,
        mealsAmount: data.meals?.get(profile.id) || 0,
        expenses: data.expenses?.get(profile.id) || null,
        bonus: data.bonuses?.get(profile.id)?.amount || 0,
      }),
    });
  }, [data, weekEnd, messier]);

  function setWeek(value) {
    const next = new URLSearchParams(params);
    if (value === lastEnd) next.delete("week"); else next.set("week", value);
    setParams(next, { replace: true });
    setToneFilter("all");
    setReview(null);
    setInfo("");
    setLoading(true);
  }

  // Every ready employee, or only the ones given (the V2 review posts one).
  async function postReady(rows = plan?.ready || []) {
    if (!rows.length) return;
    const ok = await confirm(v2 && rows.length === 1
      ? t("payWeek.confirmPostOne", { name: rows[0].profile.full_name || "", week: weekNo })
      : t("payWeek.confirmPost", { count: rows.length, week: weekNo }));
    if (!ok) return;
    setBusy("post"); setErr(""); setInfo("");
    try {
      const { posted, failed } = await postPayrollWeek(supabase, rows, { weekEnd, weekNo });
      if (failed.length) setErr(t("payWeek.postFailed", { names: failed.map((f) => nameOf(f.userId)).join(", "), message: failed[0].message }));
      setInfo(t("payWeek.posted", { count: posted.length }));
    } finally {
      setBusy("");
      await load();
    }
  }

  // Re-post ONE employee's week (their last posted week only): same talon number, cumulatives recomputed from
  // the approved jobs and meals of today (adjustments and bonuses stay locked once posted). An official talon goes back to draft.
  async function repostOne(row) {
    if (!row?.canRepost) return;
    const pending = row.toApprove + row.notSubmitted;
    const ok = await confirm(t(pending ? "payWeek.confirmRepostPending" : "payWeek.confirmRepost", {
      name: row.profile.full_name || "", week: weekNo, ref: formatTalonRef(row.posted?.talon_seq, weekEnd), count: pending,
    }));
    if (!ok) return;
    setBusy(`repost-${row.profile.id}`); setErr(""); setInfo("");
    try {
      const { posted, failed } = await postPayrollWeek(supabase, [row], { weekEnd, weekNo });
      if (failed.length) { setErr(t("payWeek.postFailed", { names: nameOf(row.profile.id), message: failed[0].message })); return; }
      if (posted.length && row.posted?.boss_approved) {
        const { error } = await supabase.rpc("set_talon_boss_approval", { p_user_id: row.profile.id, p_period_end: weekEnd, p_approved: false, p_tax_year: payYearOfWeek(weekEnd) });
        if (error) throw error;
      }
      setInfo(t("payWeek.reposted", { name: row.profile.full_name || "" }));
    } catch (e) {
      setErr(e?.message || String(e));
    } finally {
      setBusy("");
      await load();
    }
  }

  function nameOf(userId) {
    return plan?.rows.find((row) => row.profile.id === userId)?.profile.full_name || userId;
  }

  // The talon of one row: the kept one once comptabilisé, else the live one; null when there is none to show.
  function talonItem(row) {
    const kept = data.keptByUser.get(row.profile.id);
    if (row.state === "posted" && kept) return { kind: "kept", data: kept };
    if (!row.talon || (row.state !== "posted" && row.state !== "ready")) return null;
    const live = liveCalculTalon({ talon: row.talon, opening: row.opening, employee: row.profile, week: weekForReport, reference: formatTalonRef(row.posted?.talon_seq, weekEnd) });
    if (!live) return null;
    return { kind: "kept", data: row.state === "posted" ? { ...live, header: { ...live.header, preview: false } } : live };
  }

  // Every talon of the week in one window.
  function printTalons() {
    const items = plan.rows.map(talonItem).filter(Boolean);
    if (!items.length) { setInfo(t("payWeek.noTalons")); return; }
    const ok = openTalonsPrint(items, `${t("mgr.nav.stubs")} — S${weekNo}`, data.stubEmployer);
    setInfo(ok ? t("payWeek.talonsOpened", { count: items.length }) : t("weeklyReport.popupBlocked"));
  }

  async function approveOfficial() {
    const targets = plan.rows.filter((row) => row.state === "posted" && !row.posted?.boss_approved);
    if (!targets.length) return;
    const ok = await confirm(t("payWeek.confirmOfficial", { count: targets.length }));
    if (!ok) return;
    setBusy("official"); setErr(""); setInfo("");
    try {
      for (const row of targets) {
        const { error } = await supabase.rpc("set_talon_boss_approval", { p_user_id: row.profile.id, p_period_end: weekEnd, p_approved: true, p_tax_year: payYearOfWeek(weekEnd) });
        if (error) throw error;
      }
      setInfo(t("payWeek.officialDone", { count: targets.length }));
    } catch (e) {
      setErr(e?.message || String(e));
    } finally {
      setBusy("");
      await load();
    }
  }

  function exportDasCsv() {
    const rows = plan.rows.filter((row) => row.talon && (row.state === "posted" || row.state === "ready"));
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = [t("payroll.employee"), t("payWeek.col.gross"), t("payWeek.col.deductions"), t("payWeek.col.net"), t("payroll.das.remArc"), t("payroll.das.remQc"), t("payWeek.col.das")];
    const line = (name, r) => [esc(name), ...[r.gross, r.deductions, r.net, r.dasArc, r.dasQuebec, r.das].map((v) => (Number(v) || 0).toFixed(2))].join(",");
    const lines = [head.map(esc).join(","), ...rows.map((r) => line(r.profile.full_name, r)), line(t("payroll.das.total"), plan.totals)];
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DAS_semaine_${weekNo}_${weekEnd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Direct-deposit file (Standard 005) of the comptabilisé talons: owner only, the accounts come from the vault
  // (export_deposit_accounts, audited), the file number from next_deposit_file_number (0192).
  async function depositFile() {
    const posted = plan.rows.filter((row) => row.state === "posted");
    if (!posted.length) return;
    const problems = depositSettingsProblems(data.deposit);
    if (problems.length) { setErr(t("deposit.settingsMissing")); return; }
    setBusy("deposit"); setErr(""); setInfo("");
    try {
      const ids = posted.map((row) => row.profile.id);
      const { data: accounts, error } = await supabase.rpc("export_deposit_accounts", { p_user_ids: ids, p_reason: `Dépôt direct de la paie, semaine ${weekNo} (${weekEnd})` });
      if (error) throw error;
      const byUser = new Map((accounts || []).map((a) => [a.user_id, a]));
      const missing = [];
      const items = [];
      for (const row of posted) {
        const acct = byUser.get(row.profile.id);
        const amount = depositAmount(data.keptByUser.get(row.profile.id), row.net);
        if (!acct) { if (amount > 0) missing.push(row.profile.full_name || ""); continue; }
        items.push({ name: row.profile.full_name || "", reference: formatTalonRef(row.posted?.talon_seq, weekEnd) || row.profile.employee_number || "", amount, institution: acct.institution, transit: acct.transit, account: acct.account });
      }
      if (!items.some((it) => it.amount > 0)) { setErr(t("deposit.noAccount")); return; }
      const { data: fileNumber, error: fcnErr } = await supabase.rpc("next_deposit_file_number");
      if (fcnErr) throw fcnErr;
      const file = buildDepositFile({ settings: data.deposit, fileNumber, creationDate: companyDate(), payDate: bounds.payDate, longName: data.stubEmployer.name, items });
      const blob = new Blob([file.text], { type: "text/plain;charset=us-ascii" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depot_direct_semaine_${weekNo}_${weekEnd}_${String(fileNumber).padStart(4, "0")}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      setInfo(t("deposit.done", { count: file.count, total: (file.totalCents / 100).toFixed(2), file: String(fileNumber).padStart(4, "0") }) + (missing.length ? ` ${t("deposit.missing", { names: missing.join(", ") })}` : ""));
    } catch (e) {
      setErr(e?.message || String(e));
    } finally {
      setBusy("");
    }
  }

  const counts = plan?.counts;
  const pendingRows = plan?.rows.filter((row) => row.state === "pending") || [];
  const postedCount = counts?.posted || 0;
  const unofficial = plan?.rows.filter((row) => row.state === "posted" && !row.posted?.boss_approved).length || 0;
  // Rows of each colour; a chip that has emptied (last one posted) falls back to the whole list.
  const toneCounts = Object.fromEntries(ROW_TONES.map((tone) => [tone, plan?.rows.filter((row) => rowTone(row) === tone).length || 0]));
  const shownTone = v2 && toneCounts[toneFilter] > 0 ? toneFilter : "all";
  const shownRows = plan?.rows.filter((row) => shownTone === "all" || rowTone(row) === shownTone) || [];
  const toPost = ROW_TONES.reduce((sum, tone) => sum + toneCounts[tone], 0);
  const progress = toPost ? Math.round((postedCount / toPost) * 100) : 0;
  // The employee under review; the list drops back in when they left the week meanwhile.
  const reviewRow = (v2 && review && plan?.rows.find((row) => row.profile.id === review.ids[review.index])) || null;
  const canCorrect = (row) => isOwnerRole(role) && row.state !== "posted" && row.state !== "closed";
  const stateLabel = (row) => t(`payWeek.state.${row.state}`, { week: row.earlierUnposted[0] ? ccqWeekNumber(dayjs(row.earlierUnposted[0])) : "" });
  const openReview = (row) => { setInfo(""); setErr(""); setReview({ ids: shownRows.map((r) => r.profile.id), index: shownRows.indexOf(row) }); document.documentElement.scrollTop = 0; };
  const steps = plan ? [
    { n: 1, title: t("payWeek.step.approvals"), state: pendingRows.length ? t("payWeek.step.toApprove", { count: pendingRows.length }) : t("payWeek.step.done"), done: !pendingRows.length },
    { n: 2, title: t("payWeek.step.calc"), state: counts.ready ? t("payWeek.step.ready", { count: counts.ready }) : t("payWeek.step.postedCount", { count: postedCount }), done: !counts.ready && postedCount > 0 },
    { n: 3, title: t("payWeek.step.talons"), state: postedCount ? t("payWeek.step.postedCount", { count: postedCount }) : t("payWeek.step.afterCalc"), done: false },
    { n: 4, title: t("payWeek.step.das"), state: money(plan.totals.das), done: false },
    { n: 5, title: t("payWeek.step.summary"), state: t("payWeek.step.print"), done: false },
  ] : [];

  return (
    <div className="space-y-4">
      {confirmDialog}
      {adjusting && (
        <PayrollAdjustDialog
          key={`${adjusting.id}-${weekEnd}`}
          open
          onOpenChange={(next) => { if (!next) setAdjusting(null); }}
          person={adjusting}
          weekEnd={weekEnd}
          current={data?.adjustments?.get(adjusting.id)}
          baseMinutes={(() => {
            const row = plan?.rows.find((r) => r.profile.id === adjusting.id);
            const adj = data?.adjustments?.get(adjusting.id);
            if (!row?.talon) return null;
            return Math.round(row.hours * 60) - (adj ? adj.regularMinutes + adj.ot15Minutes + adj.ot20Minutes + (adj.returnMinutes || 0) : 0);
          })()}
          onSaved={() => { setInfo(t("payAdjust.saved")); load(); }}
        />
      )}

      {bonusFor && (
        <PayrollBonusDialog
          key={`bonus-${bonusFor.id}-${weekEnd}`}
          open
          onOpenChange={(next) => { if (!next) setBonusFor(null); }}
          person={bonusFor}
          weekEnd={weekEnd}
          current={data?.bonuses?.get(bonusFor.id)}
          onSaved={() => { setInfo(t("payBonus.saved")); load(); }}
        />
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight">{t(v2 ? "mgr.nav.payrollWeekV2" : "mgr.nav.payrollWeek")}</h2>
        <label className="flex w-full flex-col gap-1 text-xs font-semibold text-muted-foreground sm:w-auto">
          {t("payWeek.weekLabel")}
          <select
            value={weekEnd}
            onChange={(e) => setWeek(e.target.value)}
            className="min-h-10 w-full rounded-md border border-input bg-background px-2 text-sm font-medium text-foreground sm:min-w-[18rem]"
          >
            {weekOptions.map((end) => {
              const b = weekBounds(end);
              return (
                <option key={end} value={end}>
                  {t("payWeek.weekOption", { no: ccqWeekNumber(dayjs(end)), start: dayjs(b.start).format("D MMM"), end: dayjs(b.end).format("D MMM"), pay: dayjs(b.payDate).format("ddd D MMM") })}
                </option>
              );
            })}
          </select>
        </label>
      </div>

      {err && <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{err}</div>}
      {info && <div className="rounded-md border border-success/30 bg-success/10 p-3 text-sm text-success">{info}</div>}
      {loading && <div className="text-sm text-muted-foreground">{t("common.working")}</div>}

      {plan && reviewRow && (
        <PayrollReview
          row={reviewRow}
          jobs={data.jobs.filter((job) => job.user_id === reviewRow.profile.id && job.job_date >= bounds.start && job.job_date <= bounds.end)}
          bounds={bounds}
          talon={talonItem(reviewRow)}
          employer={data.stubEmployer}
          badge={<span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", STATE_STYLE[reviewRow.state])}>{stateLabel(reviewRow)}</span>}
          position={{ index: review.index, total: review.ids.length }}
          busy={Boolean(busy)}
          onMove={(step) => { setInfo(""); setErr(""); setReview((current) => ({ ...current, index: current.index + step })); document.documentElement.scrollTop = 0; }}
          onClose={() => setReview(null)}
          onAdjust={canCorrect(reviewRow) ? () => setAdjusting(reviewRow.profile) : null}
          onBonus={reviewRow.talon && canCorrect(reviewRow) ? () => setBonusFor(reviewRow.profile) : null}
          onPost={reviewRow.state === "ready" ? () => postReady([reviewRow]) : null}
          onRepost={reviewRow.canRepost && isOwnerRole(role) ? () => repostOne(reviewRow) : null}
        />
      )}

      {plan && !reviewRow && (
        <>
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" aria-label={t("payWeek.stepsLabel")}>
            {steps.map((step) => (
              <li key={step.n} className={cn("flex items-center gap-2.5 rounded-lg border bg-card px-3 py-2.5", step.done && "border-success/40")}>
                <span className={cn("inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold", step.done ? "bg-success text-success-foreground" : "bg-muted text-foreground")}>
                  {step.done ? <CheckCircle2 className="h-4 w-4" /> : step.n}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{step.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{step.state}</span>
                </span>
              </li>
            ))}
          </ol>

          {/* The week at a glance: how far the posting is, and the totals of the ready and posted employees. */}
          {v2 && <Card><CardContent className="space-y-3 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">{t("payWeek.overview.title", { week: weekNo })}</h3>
              <span className="text-sm text-muted-foreground">{t("payWeek.overview.progress", { posted: postedCount, total: toPost })}</span>
            </div>
            <div role="progressbar" aria-label={t("payWeek.overview.progressLabel")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-success" style={{ width: `${progress}%` }} />
            </div>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[["hours", hours(plan.totals.hours)], ["gross", money(plan.totals.gross)], ["net", money(plan.totals.net)]].map(([key, value]) => (
                <div key={key}>
                  <dt className="text-xs font-semibold text-muted-foreground">{t(`payWeek.col.${key}`)}{key !== "hours" && ` · ${t("payWeek.overview.draft")}`}</dt>
                  <dd className="font-mono text-xl">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-muted-foreground">{t("payWeek.overview.note")}</p>
          </CardContent></Card>}

          {/* 1 — Approvals */}
          <Card><CardContent className="space-y-2 p-4">
            <h3 className="font-semibold">1 · {t("payWeek.step.approvals")}</h3>
            {pendingRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("payWeek.allApproved", { count: counts.employees })}</p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">{t("payWeek.pendingIntro")}</p>
                <ul className="space-y-1 text-sm">
                  {pendingRows.map((row) => (
                    <li key={row.profile.id}>
                      <b>{row.profile.full_name}</b>
                      {row.toApprove > 0 && <> · {t("payWeek.toApprove", { count: row.toApprove })}</>}
                      {row.notSubmitted > 0 && <> · {t("payWeek.notSubmitted", { count: row.notSubmitted })}</>}
                    </li>
                  ))}
                </ul>
                <Button asChild size="sm" variant="outline"><Link to="/manager/todo">{t("payWeek.openTodo")}</Link></Button>
              </>
            )}
          </CardContent></Card>

          {/* 2 — Calcul + comptabilisation */}
          <Card><CardContent className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">2 · {t("payWeek.step.calc")}</h3>
              {v2 ? (
                <div className="flex flex-wrap items-center gap-3">
                  {!counts.ready && <span className="text-sm text-muted-foreground">{t("payWeek.nothingToPost")}</span>}
                  {shownRows.length > 0 && <Button type="button" variant="outline" onClick={() => openReview(shownRows[0])}>{t("payReview.start")}</Button>}
                </div>
              ) : (
                <Button type="button" className="h-auto min-h-10 whitespace-normal py-2" disabled={!counts.ready || Boolean(busy)} onClick={() => postReady()}>
                  {busy === "post" ? t("common.working") : counts.ready ? t("payWeek.postReady", { count: counts.ready }) : t("payWeek.nothingToPost")}
                </Button>
              )}
            </div>
            {v2 && <div role="group" aria-label={t("payWeek.filter.label")} className="flex flex-wrap gap-1.5">
              {["all", ...ROW_TONES].filter((tone) => tone === "all" || toneCounts[tone] > 0).map((tone) => (
                <button key={tone} type="button" aria-pressed={shownTone === tone} onClick={() => setToneFilter(tone)}
                  className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9",
                    shownTone === tone ? "border-primary bg-primary/10 text-primary" : "bg-background hover:bg-accent")}>
                  {t(`payWeek.filter.${tone}`)}
                  <span className={cn("rounded-full px-1.5 font-mono text-xs", TONE_CHIP[tone])}>{tone === "all" ? plan.rows.length : toneCounts[tone]}</span>
                </button>
              ))}
            </div>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="px-2 py-2 font-medium">{t("payroll.employee")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("payWeek.col.hours")}</th>
                    <th className="px-2 py-2 text-right font-medium" title={t("rounding.help")}>{t("payWeek.col.rounding")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("payWeek.col.gross")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("payWeek.col.deductions")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("payWeek.col.net")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("payWeek.col.das")}</th>
                    <th className="px-2 py-2 font-medium">{t("payWeek.col.state")}</th>
                  </tr>
                </thead>
                <tbody>
                  {shownRows.map((row) => (
                    <tr key={row.profile.id} className="border-b last:border-0">
                      <td className={cn("px-2 py-2 font-medium", v2 && "border-l-4", v2 && TONE_BAR[rowTone(row)])}>
                        {v2
                          ? <button type="button" className="min-h-9 text-left font-semibold text-primary hover:underline" onClick={() => openReview(row)}>{row.profile.full_name}</button>
                          : row.profile.full_name}
                      </td>
                      <td className="px-2 py-2 text-right font-mono">
                        {row.talon ? hours(row.hours) : "—"}
                        {(() => {
                          const adj = data.adjustments?.get(row.profile.id);
                          const canEdit = canCorrect(row);
                          if (!hasAdjustment(adj) && !canEdit) return null;
                          return (
                            <span className="mt-0.5 flex items-center justify-end gap-1.5 font-sans text-[11px]">
                              {hasAdjustment(adj) && (
                                <span className="font-semibold text-warning" title={adj.reason}>
                                  {t("payAdjust.applied", { total: [
                                    hasHourAdjustment(adj) || !adj.km ? formatAdjustMinutes(adj.regularMinutes + adj.ot15Minutes + adj.ot20Minutes + (adj.returnMinutes || 0)) : "",
                                    adj.km ? formatAdjustKm(adj.km) : "",
                                  ].filter(Boolean).join(" · ") })}
                                </span>
                              )}
                              {canEdit && (
                                <button type="button" className="rounded border px-1.5 py-0.5 font-semibold text-primary hover:bg-muted" onClick={() => setAdjusting(row.profile)}>
                                  {hasAdjustment(adj) ? t("payAdjust.edit") : t("payAdjust.button")}
                                </button>
                              )}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-2 py-2 text-right font-mono">
                        {(() => {
                          const week = weekRoundingSummary(roundingFor(data.rounding, row.profile.id), bounds.start, bounds.end);
                          if (!week.days) return "—";
                          return (
                            <span title={t("rounding.help")}>
                              {formatRoundingMinutes(week.delta)}
                              <span className="block text-[11px] text-muted-foreground">{t("rounding.week.counterOnly", { counter: formatRoundingMinutes(week.counter) })}</span>
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-2 py-2 text-right font-mono">
                        {row.talon ? money(row.gross) : "—"}
                        {(() => {
                          const bonus = data.bonuses?.get(row.profile.id);
                          const canEdit = row.talon && canCorrect(row);
                          if (!bonus && !canEdit) return null;
                          return (
                            <span className="mt-0.5 flex items-center justify-end gap-1.5 font-sans text-[11px]">
                              {bonus && <span className="font-semibold text-warning" title={bonus.reason}>{t("payBonus.applied", { amount: money(bonus.amount) })}</span>}
                              {canEdit && (
                                <button type="button" className="rounded border px-1.5 py-0.5 font-semibold text-primary hover:bg-muted" onClick={() => setBonusFor(row.profile)}>
                                  {bonus ? t("payBonus.edit") : t("payBonus.button")}
                                </button>
                              )}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-2 py-2 text-right font-mono">{row.talon ? money(row.deductions) : "—"}</td>
                      <td className="px-2 py-2 text-right font-mono">{row.talon ? money(row.net) : "—"}</td>
                      <td className="px-2 py-2 text-right font-mono">{row.talon ? money(row.das) : "—"}</td>
                      <td className="px-2 py-2">
                        <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", STATE_STYLE[row.state])}>
                          {stateLabel(row)}
                        </span>
                        {row.posted?.talon_seq && <span className="ml-1.5 font-mono text-xs text-muted-foreground">{formatTalonRef(row.posted.talon_seq, weekEnd)}</span>}
                        {(row.noOpening || row.noTaxProfile) && (row.state === "ready" || row.state === "posted") && (
                          <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                            <AlertTriangle className="h-3 w-3 text-warning" />
                            {[row.noOpening && t("payWeek.warn.noOpening"), row.noTaxProfile && t("payWeek.warn.noTd1")].filter(Boolean).join(" · ")}
                          </div>
                        )}
                        {row.stale && (
                          <div className={cn("text-xs font-semibold text-warning", v2 ? "mt-1 flex w-fit items-center gap-1 rounded-full bg-warning/15 px-2.5 py-0.5" : "mt-0.5")}>
                            {v2 && <AlertTriangle className="h-3 w-3 shrink-0" />}{t("payWeek.stale")}
                          </div>
                        )}
                        {row.canRepost && isOwnerRole(role) && (
                          <button type="button" disabled={Boolean(busy)} onClick={() => repostOne(row)}
                            className={cn("mt-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold hover:bg-muted disabled:opacity-50", row.stale ? "border-warning text-warning" : "text-primary")}>
                            {busy === `repost-${row.profile.id}` ? t("common.working") : t("payWeek.repost")}
                          </button>
                        )}
                        {row.state === "posted" && row.laterPosted && !row.realStub && <div className="mt-0.5 text-[11px] text-muted-foreground">{t("payWeek.repostLater")}</div>}
                        {row.error && <div className="mt-0.5 text-xs text-destructive">{row.error}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
                {shownTone === "all" && <tfoot>
                  <tr className="border-t font-semibold">
                    <td className="px-2 py-2">{t("payroll.das.total")}</td>
                    <td />
                    <td />
                    <td className="px-2 py-2 text-right font-mono">{money(plan.totals.gross)}</td>
                    <td className="px-2 py-2 text-right font-mono">{money(plan.totals.deductions)}</td>
                    <td className="px-2 py-2 text-right font-mono">{money(plan.totals.net)}</td>
                    <td className="px-2 py-2 text-right font-mono">{money(plan.totals.das)}</td>
                    <td />
                  </tr>
                </tfoot>}
              </table>
            </div>
            <p className="text-xs text-muted-foreground">{t("payWeek.calcNote")}</p>
            <p className="text-xs text-muted-foreground">{t("payAdjust.note")}</p>
            <p className="text-xs text-muted-foreground">{t("payWeek.roundingNote")}</p>
          </CardContent></Card>

          <div className="grid gap-3 lg:grid-cols-3">
            {/* 3 — Talons */}
            <Card><CardContent className="space-y-3 p-4">
              <h3 className="font-semibold">3 · {t("payWeek.step.talons")}</h3>
              <p className="text-sm text-muted-foreground">{t("payWeek.talonsIntro", { count: postedCount })}</p>
              <Button type="button" variant="outline" className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left" disabled={!postedCount && !counts.ready} onClick={printTalons}>
                <Printer className="mr-1.5 h-4 w-4" /> {t("payWeek.printTalons")}
              </Button>
              {isOwnerRole(role) && (
                <Button type="button" variant="outline" className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left" disabled={!unofficial || Boolean(busy)} onClick={approveOfficial}>
                  <BadgeCheck className="mr-1.5 h-4 w-4" /> {busy === "official" ? t("common.working") : t("payWeek.approveOfficial", { count: unofficial })}
                </Button>
              )}
              {isOwnerRole(role) && data.hasDepositColumns && (
                <Button type="button" variant="outline" className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left" disabled={!postedCount || Boolean(busy)} onClick={depositFile}>
                  <Download className="mr-1.5 h-4 w-4" /> {busy === "deposit" ? t("common.working") : t("deposit.button", { count: postedCount })}
                </Button>
              )}
            </CardContent></Card>

            {/* 4 — DAS */}
            <Card><CardContent className="space-y-3 p-4">
              <h3 className="font-semibold">4 · {t("payWeek.step.das")}</h3>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">{t("payroll.das.remArc")}</dt><dd className="text-right font-mono">{money(plan.totals.dasArc)}</dd>
                <dt className="text-muted-foreground">{t("payroll.das.remQc")}</dt><dd className="text-right font-mono">{money(plan.totals.dasQuebec)}</dd>
                <dt className="font-semibold">{t("payWeek.dasWeek")}</dt><dd className="text-right font-mono font-semibold">{money(plan.totals.das)}</dd>
              </dl>
              <p className="text-xs text-muted-foreground">{t("payWeek.dasNote", { pay: dayjs(bounds.payDate).format("D MMMM") })}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={exportDasCsv}><Download className="mr-1.5 h-4 w-4" />{t("payroll.das.exportCsv")}</Button>
                <Button asChild variant="ghost" size="sm"><Link to="/manager/v3/pay-history?tab=das">{t("payWeek.openDasMonth")}</Link></Button>
              </div>
            </CardContent></Card>

            {/* 5 — Summary + CCQ */}
            <Card><CardContent className="space-y-3 p-4">
              <h3 className="font-semibold">5 · {t("payWeek.step.summary")}</h3>
              <WeeklyReportButton week={weekForReport} />
              <div className="space-y-2 border-t pt-3">
                <p className="text-sm text-muted-foreground">{t("payWeek.ccqIntro")}</p>
                <Button asChild variant="outline" size="sm"><Link to="/manager/v3/reports?tab=ccq">{t("payWeek.openCcq")}</Link></Button>
              </div>
            </CardContent></Card>
          </div>
          <p className="text-xs text-muted-foreground">{t("payWeek.disclaimer")}</p>

          {/* Stays at the bottom of the screen while someone can be posted. */}
          {v2 && counts.ready > 0 && (
            <div role="region" aria-label={t("payWeek.step.calc")} className="sticky bottom-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 shadow-lg">
              <span className="text-sm"><b>{t("payWeek.overview.title", { week: weekNo })}</b> · {t("payWeek.step.ready", { count: counts.ready })}</span>
              <Button type="button" className="ml-auto h-auto min-h-11 whitespace-normal py-2" disabled={Boolean(busy)} onClick={() => postReady()}>
                {busy === "post" ? t("common.working") : t("payWeek.postReady", { count: counts.ready })}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
