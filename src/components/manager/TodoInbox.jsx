import { displayName } from "@/lib/display-name";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import { AlertTriangle, Check, CheckCheck, ChevronDown, ChevronRight, ChevronUp, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "../../supabaseClient";
import { useAuth } from "../../contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { useT } from "@/lib/use-t";
import { cn, withRetry } from "@/lib/utils";
import { fetchAllRows } from "@/lib/fetch-all";
import { formatHM } from "@/lib/time";
import { companyDate } from "@/lib/company-time";
import { isOffOn } from "@/lib/timeoff";
import { notSubmittedYesterday } from "@/lib/live-crew";
import { QUERY_BUDGETS } from "@/lib/query-budgets";
import { anomaliesForJobs, anomalyLimitsFromSettings, detectJobAnomalies, isRedAnomaly, mealMissingAnomalies, otReuseAnomalies, otReuseOthersText, sortAnomalies } from "@/lib/job-anomalies";
import { proofAnomalies, proofDetailsText } from "@/lib/overtime-proof-check";
import { confirmAlertHours, confirmJobHours, hoursConfirmed, hoursErrorKey } from "@/lib/hours-confirm";
import HoursConfirmed from "@/components/manager/HoursConfirmed";
import { unseenAnomalies, useAnomaliesFolded, useSeenAnomalies } from "@/lib/anomaly-seen";
import EvidenceAlertBanner from "@/components/manager/EvidenceAlertBanner";
import { approvalOutcome, buildInbox, filterCounts, filterInbox, INBOX_FILTERS, lookbackWorkdays, pickedWeeks, previousWeekBounds, previousWeekUnsubmitted, weekSummary } from "@/lib/todo-inbox";
import { approveJobs } from "@/lib/approve-week";
import { loadHolidayDates } from "@/lib/company-holidays";
import { DYNACOM_CUMULATIVE_END } from "@/lib/payroll-opening";
import { TODO_EVENT } from "@/lib/todo-count";
import { notifyBroadcastPush, pushOutcome } from "@/lib/push";
import { dailyRegularMinutesFor, getKilometreBreakdown } from "@/lib/payroll-calculations";
import { mealBreakdownText, mealDayBreakdown, mealThresholdKey } from "@/lib/meal-eligibility";
import { loadManualEntryJobIds } from "@/lib/entry-source";
import { loadOtReuse } from "@/lib/ot-reuse";
import { PARKING_BUCKET, parkingReceiptPaths } from "@/lib/parking-receipts";
import ManualEntryStar from "@/components/ManualEntryStar";

const JOB_COLUMNS = "id, user_id, job_date, status, shift, hours_confirmed_at, hours_confirmed_by_name, ot, depart, arrivee, fin, started_at, ended_at, km_total, km_aller, km_retour, return_time_minutes, overtime_evidence_captured, sector, updated_at";

// `.in(...)` over hundreds of job ids, split so each request URL stays short.
async function selectInChunks(ids, query) {
  const data = [];
  for (let i = 0; i < ids.length; i += QUERY_BUDGETS.inListChunk) {
    const res = await withRetry(() => query(ids.slice(i, i + QUERY_BUDGETS.inListChunk)), 12000);
    if (res.error) return { data, error: res.error };
    data.push(...(res.data || []));
  }
  return { data };
}
const money = (value) => `${(Number(value) || 0).toLocaleString("fr-CA", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} $`;
// A week is shown by its dates (Sunday → Saturday), never by its CCQ number (V2.4.482).
const weekDates = (week) => ({ from: dayjs(week.start).format("D MMM"), to: dayjs(week.end).format("D MMM") });
const hm = (minutes) => formatHM((Number(minutes) || 0) / 60);

// Compact list (one line per employee-week) or detailed cards: kept in this browser, compact by default.
const DETAILED_KEY = "sparklog.todoDetailed";
function readDetailed() {
  try { return window.localStorage.getItem(DETAILED_KEY) === "1"; } catch { return false; }
}

// Équipe en direct › V3 « À traiter »: one page for the daily decisions — approve days,
// review the proof / supper / parking attached to them, return a day, remind or unlock the
// people who did not submit. Uses the same server calls as Feuilles de temps and Reçus.
export default function TodoInbox() {
  const t = useT();
  const { user } = useAuth();
  const [confirm, confirmDialog] = useConfirmDialog();
  const [state, setState] = useState(null);
  // « J'ai vu » alerts (this browser only) no longer put a day under « À regarder d'abord ».
  const { seen: seenAnomalies, mark: markAnomalySeen } = useSeenAnomalies(user?.id);
  const [anomaliesFolded, toggleAnomaliesFolded] = useAnomaliesFolded();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [picked, setPicked] = useState(() => new Set());
  const [pickProgress, setPickProgress] = useState(null);
  const [filter, setFilter] = useState("all");
  const [detailed, setDetailed] = useState(readDetailed);
  const [openWeeks, setOpenWeeks] = useState(() => new Set()); // unfolded lines of the compact list
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [image, setImage] = useState(null); // { title, urls }

  // No state is set before the first await, so the effect below never renders twice in a row.
  const load = useCallback(async () => {
    try {
      const today = companyDate();
      // A holiday is not a work day: the day after Thanksgiving looks back to the Friday before. The previous work
      // day comes first; if everyone submitted it, the work day before it is checked, back to this week's Monday.
      const holidays = await loadHolidayDates();
      const lookback = lookbackWorkdays(today, holidays);
      const lastWeek = previousWeekBounds(today);
      const prevDay = lookback[0];
      const oldestDay = lookback[lookback.length - 1];
      const [submittedRes, peopleRes, mealsRes, parkingRes, settingsRes, timeOffRes, prevJobsRes, lastWeekJobsRes] = await Promise.all([
        // Weeks paid by Dynacom (up to the imported cumulative, end of week 42) are closed: their jobs are not listed.
        withRetry(() => supabase.from("jobs").select(JOB_COLUMNS).eq("status", "submitted").gt("job_date", DYNACOM_CUMULATIVE_END).order("job_date", { ascending: true }).order("id").limit(QUERY_BUDGETS.todoSubmittedJobs), 12000),
        withRetry(() => supabase.from("profiles").select("id, full_name, display_name, email, role, is_paused, show_on_boards, start_date, apprentice_level, first_trip_unpaid, ten_hour_days"), 12000),
        withRetry(() => supabase.from("meal_claims").select("id, job_id, user_id, job_date, amount, status").eq("status", "pending").order("job_date").limit(QUERY_BUDGETS.reviewQueue), 12000),
        withRetry(() => supabase.from("parking_receipts").select("job_id, user_id, job_date, amount, status, storage_path, extra_storage_paths").eq("status", "pending").order("job_date").limit(QUERY_BUDGETS.reviewQueue), 12000),
        supabase.from("company_time_settings").select("*").eq("id", true).maybeSingle(),
        supabase.from("employee_time_off").select("user_id, kind, start_date, end_date, start_time, weekdays, exception_dates").lte("start_date", prevDay > lastWeek.end ? prevDay : lastWeek.end).or(`end_date.gte.${oldestDay < lastWeek.start ? oldestDay : lastWeek.start},end_date.is.null`),
        supabase.from("jobs").select("user_id, status, job_date").in("job_date", lookback),
        fetchAllRows(() => supabase.from("jobs").select("id, user_id, status, job_date").gte("job_date", lastWeek.start).lte("job_date", lastWeek.end).order("id")),
      ]);
      for (const res of [submittedRes, peopleRes, mealsRes, parkingRes, timeOffRes, lastWeekJobsRes]) if (res.error) throw res.error;
      const submitted = submittedRes.data || [];
      const people = peopleRes.data || [];
      const ids = submitted.map((job) => job.id);
      const userIds = [...new Set(submitted.map((job) => job.user_id))];
      const dates = [...new Set(submitted.map((job) => job.job_date))];
      const [peersRes, evidenceRes, manualIds, otReuse] = await Promise.all([
        ids.length
          ? withRetry(() => supabase.from("jobs").select(JOB_COLUMNS).eq("status", "approved").in("user_id", userIds).in("job_date", dates).limit(QUERY_BUDGETS.todoApprovedPeers), 12000)
          : { data: [] },
        ids.length
          ? selectInChunks(ids, (part) => supabase.from("overtime_evidence").select("job_id, storage_path, daily_minutes, ocr_status, proof_ot, proof_client_minutes, proof_return_minutes, proof_read_at").in("job_id", part))
          : { data: [] },
        loadManualEntryJobIds(supabase, ids),
        loadOtReuse(ids),
      ]);
      const { data: dayMeals } = ids.length
        ? await supabase.from("meal_claims").select("user_id, job_date").in("user_id", userIds).in("job_date", dates).limit(QUERY_BUDGETS.anomalyApprovedPeers)
        : { data: [] };
      const anomalies = sortAnomalies([
        ...mealMissingAnomalies([...submitted, ...(peersRes.data || [])], dayMeals || [], new Map(people.map((p) => [p.id, p]))),
        ...detectJobAnomalies(
          [...submitted, ...(peersRes.data || [])],
          anomalyLimitsFromSettings(settingsRes.data),
          {
            firstTripUnpaidUsers: new Set(people.filter((p) => p.first_trip_unpaid).map((p) => p.id)),
            tenHourUsers: new Set(people.filter((p) => dailyRegularMinutesFor(p) > 480).map((p) => p.id)),
          },
        ),
        ...otReuseAnomalies(otReuse, submitted),
        ...proofAnomalies(evidenceRes.data || [], [...submitted, ...(peersRes.data || [])], {
          firstTripUnpaidUsers: new Set(people.filter((p) => p.first_trip_unpaid).map((p) => p.id)),
          tenHourUsers: new Set(people.filter((p) => dailyRegularMinutesFor(p) > 480).map((p) => p.id)),
        }),
      ]);
      const missingOn = (day) => {
        const dayJobs = (prevJobsRes.data || []).filter((job) => job.job_date === day);
        const off = new Set((timeOffRes.data || []).filter((row) => isOffOn(row, day) && !row.start_time).map((row) => row.user_id));
        return notSubmittedYesterday(people, { yesterdayJobs: dayJobs, offUserIds: off, date: day })
          .map((p) => ({ id: p.id, name: displayName(p, p.id), hasJobs: dayJobs.some((job) => job.user_id === p.id) }))
          .sort((a, b) => a.name.localeCompare(b.name, "fr"));
      };
      // The most recent day that still has someone who did not submit (the previous work day when nobody is missing).
      const missingDay = lookback.find((day) => missingOn(day).length > 0) || prevDay;
      const missing = missingOn(missingDay);
      // The whole previous CCQ week, minus what the card of `missingDay` already lists.
      const shown = new Set(missing.map((p) => `${p.id}|${missingDay}`));
      const lastWeekMissing = previousWeekUnsubmitted({ people, jobs: lastWeekJobsRes.data || [], timeOff: timeOffRes.data || [], holidays, today })
        .filter((row) => !shown.has(row.key));
      setErr("");
      setState({
        today, prevDay: missingDay, anomalies, missing, lastWeek, lastWeekMissing,
        truncated: submitted.length >= QUERY_BUDGETS.todoSubmittedJobs,
        manualIds,
        profiles: new Map(people.map((p) => [p.id, p])),
        raw: { submitted, peers: peersRes.data || [], evidence: evidenceRes.data || [], meals: mealsRes.data || [], parking: parkingRes.data || [] },
      });
      // The « À traiter » number in the menu follows this list.
      window.dispatchEvent(new Event(TODO_EVENT));
    } catch (e) {
      setErr(e?.message || t("todo.failedLoad"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  // load() only sets state after its first await; scheduling it as a microtask states that.
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  function refresh() {
    setLoading(true);
    setErr("");
    return load();
  }

  const fullInbox = useMemo(() => {
    if (!state) return null;
    return buildInbox({
      submittedJobs: state.raw.submitted,
      profiles: state.profiles,
      anomalies: unseenAnomalies(state.anomalies, seenAnomalies),
      evidenceRows: state.raw.evidence,
      meals: state.raw.meals,
      parking: state.raw.parking,
    });
  }, [state, seenAnomalies]);
  const inboxCounts = useMemo(() => (fullInbox ? filterCounts(fullInbox, state.today) : null), [fullInbox, state]);
  // Every bulk button works on what the filter shows, never on hidden weeks.
  const inbox = useMemo(() => (fullInbox ? filterInbox(fullInbox, filter, state.today) : null), [fullInbox, filter, state]);

  const nameOf = (userId) => {
    const p = state?.profiles.get(userId);
    return displayName(p, String(userId).slice(0, 8));
  };

  function describeAnomaly(anomaly) {
    return t(`manager.anomalies.${anomaly.type}`, {
      duration: hm(anomaly.minutes),
      km: anomaly.km,
      speed: anomaly.speed,
      arrivee: anomaly.arrivee,
      ot: anomaly.ot,
      depart: String(anomaly.depart || "").slice(0, 5),
      fin: String(anomaly.fin || "").slice(0, 5),
      others: otReuseOthersText(anomaly.others, { t, formatDate: (d) => dayjs(d).format("DD MMM") }),
      details: proofDetailsText(anomaly, t),
      times: anomaly.times,
    });
  }

  // « Heures correctes, payer normalement » (0196): for every manager, unlike « J'ai vu ». The day still has to be approved.
  const saveHours = (action, savedKey) => run("hours", async () => {
    try {
      await action();
    } catch (e) {
      throw new Error(t(hoursErrorKey(e)), { cause: e });
    }
    setInfo(t(savedKey));
  });
  const confirmHours = (anomaly) => saveHours(() => confirmAlertHours(supabase, anomaly), "hoursConfirm.saved");
  const cancelHours = (job) => saveHours(() => confirmJobHours(supabase, job, false), "hoursConfirm.cancelled");

  async function run(key, action) {
    setBusy(key);
    setErr("");
    setInfo("");
    let failure = "";
    try {
      await action();
    } catch (e) {
      failure = e?.message || t("manager.errors.approveFailed");
      setErr(failure);
    } finally {
      setBusy("");
      await load();
      if (failure) setErr(failure); // a successful reload clears the message
    }
  }

  async function functionError(error) {
    try {
      const payload = await error?.context?.json();
      return payload?.error || payload?.message || error?.message;
    } catch {
      return error?.message;
    }
  }

  // Approval notifications are settled once the job is approved: drop them off the bell.
  async function markNotificationsRead(jobIds) {
    if (!jobIds.length || !user?.id) return;
    const { data: notifs } = await supabase.from("manager_notifications").select("id").in("job_id", jobIds);
    const rows = (notifs || []).map((n) => ({ notification_id: n.id, manager_id: user.id }));
    if (rows.length) await supabase.from("manager_notification_reads").upsert(rows);
    window.dispatchEvent(new CustomEvent("sparklog:notifications-refresh"));
  }

  async function approve(key, jobIds, question) {
    if (!jobIds.length) return;
    if (question && !(await confirm(question))) return;
    await run(key, async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error(t("manager.errors.noSession"));
      const timeoutMs = jobIds.length > 1 ? 60000 : 30000;
      const { data, error } = await Promise.race([
        supabase.functions.invoke("push_approved_batch", { body: { job_ids: jobIds }, headers: { Authorization: `Bearer ${token}` } }),
        new Promise((_, reject) => setTimeout(() => reject(new Error(t("todo.timeout"))), timeoutMs)),
      ]);
      if (error) throw new Error(await functionError(error) || t("manager.errors.approveFailed"));
      if (data?.ok !== true) throw new Error(data?.error || t("manager.errors.approveFailed"));
      const { approved, stale } = approvalOutcome(data, jobIds);
      await markNotificationsRead(approved);
      setInfo(stale.length
        ? t("todo.toast.stale", { count: approved.length, stale: stale.length })
        : t("todo.toast.approved", { count: approved.length }));
    });
  }

  // Every approval asks first (V2.4.147); a day with an anomaly lists it in the question.
  function approveDay(day) {
    const hits = anomaliesForJobs(unseenAnomalies(state.anomalies, seenAnomalies), day.jobs.map((job) => job.id));
    const question = hits.length
      ? t("todo.confirm.approveAnomaly", { list: hits.map((a) => `• ${describeAnomaly(a)}`).join("\n") })
      : t("todo.confirm.approveDay", { name: nameOf(day.userId), date: dayjs(day.date).format("ddd D MMM"), count: day.jobs.length });
    return approve(`day:${day.key}`, day.jobs.map((job) => job.id), question);
  }

  // « Approuver la semaine »: every submitted day of ONE employee in ONE CCQ week (Sunday → Saturday), the days with an
  // anomaly included; the question lists those anomalies (the ones not marked « J'ai vu »), like approving a day does.
  function approveEmployeeWeek(emp, week) {
    const hits = anomaliesForJobs(unseenAnomalies(state.anomalies, seenAnomalies), week.jobIds);
    const base = t("todo.confirm.approveWeek", {
      name: emp.name, ...weekDates(week),
      days: week.days.length, count: week.jobIds.length,
    });
    const question = hits.length
      ? `${base}\n\n${t("todo.confirm.approveWeekAnomaly", { list: hits.map((a) => `• ${describeAnomaly(a)}`).join("\n") })}`
      : base;
    return approve(`week:${week.key}`, week.jobIds, question);
  }

  // « Approuver la sélection » (V2.4.435): the checked employee-weeks in one go, one confirmation (the unseen anomalies of those
  // weeks listed, 15 at most), then `push_approved_batch` a hundred jobs per call (`approveJobs`).
  async function approvePicked() {
    const { weeks, jobIds, people } = pickedWeeks(inbox?.employees, picked);
    if (!jobIds.length) return;
    const hits = anomaliesForJobs(unseenAnomalies(state.anomalies, seenAnomalies), jobIds);
    const base = t("todo.confirm.approvePicked", { weeks: weeks.length, people, count: jobIds.length });
    const shown = hits.slice(0, 15).map((a) => `• ${describeAnomaly(a)}`);
    if (hits.length > shown.length) shown.push(t("todo.confirm.approvePickedMore", { count: hits.length - shown.length }));
    const question = hits.length ? `${base}\n\n${t("todo.confirm.approveWeekAnomaly", { list: shown.join("\n") })}` : base;
    if (!(await confirm(question))) return;
    setPickProgress({ done: 0, total: jobIds.length });
    await run("picked", async () => {
      try {
        const result = await approveJobs(supabase, jobIds, { onProgress: (done, total) => setPickProgress({ done, total }) });
        await markNotificationsRead(result.approvedIds);
        setPicked(new Set());
        setInfo(result.stale
          ? t("todo.toast.stale", { count: result.approved, stale: result.stale })
          : t("todo.toast.approved", { count: result.approved }));
      } finally {
        setPickProgress(null);
      }
    });
  }

  function togglePicked(key) {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  function pickFilter(next) {
    setFilter(next);
    setPicked(new Set());
  }

  function toggleDetailed() {
    const next = !detailed;
    try { window.localStorage.setItem(DETAILED_KEY, next ? "1" : "0"); } catch { /* storage unavailable */ }
    setDetailed(next);
  }

  function toggleWeek(key) {
    setOpenWeeks((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  function approveAllClean() {
    return approve("all", inbox.cleanJobIds, t("todo.confirm.approveAll", { count: inbox.stats.cleanDays, jobs: inbox.cleanJobIds.length }));
  }

  async function returnDay(day) {
    const ok = await confirm(t("todo.confirm.returnDay", { name: nameOf(day.userId), date: dayjs(day.date).format("ddd D MMM"), count: day.jobs.length }));
    if (!ok) return;
    await run(`return:${day.key}`, async () => {
      let done = 0;
      for (const job of day.jobs) {
        const { error } = await withRetry(() => supabase.rpc("return_job_for_correction", { p_job_id: job.id, p_expected_updated_at: job.updated_at || null }), 12000);
        if (error) throw error;
        done += 1;
      }
      setInfo(t("todo.toast.returned", { count: done }));
    });
  }

  // Accepting or refusing a claim asks first: a refusal cannot be undone from the app.
  async function confirmClaim(kind, claim, decision) {
    return confirm(t(`confirm.${decision === "approved" ? "accept" : "reject"}${kind}`, {
      name: nameOf(claim.user_id),
      date: dayjs(claim.job_date).format("ddd D MMM"),
      amount: money(claim.amount),
    }));
  }

  async function reviewMeal(claim, decision) {
    if (!(await confirmClaim("Meal", claim, decision))) return;
    return run(`meal:${claim.id}`, async () => {
      const { error } = await withRetry(() => supabase.rpc("review_meal_claim", {
        p_claim_id: claim.id,
        p_decision: decision,
        p_payroll_treatment: decision === "approved" ? "expense_reimbursement" : null,
      }), 12000);
      if (error) throw error;
      setInfo(t("todo.toast.reviewed"));
    });
  }

  async function reviewParking(receipt, decision) {
    if (!(await confirmClaim("Parking", receipt, decision))) return;
    return run(`parking:${receipt.job_id}`, async () => {
      const { error } = await withRetry(() => supabase.rpc("review_parking_claim", { p_job_id: receipt.job_id, p_decision: decision }), 12000);
      if (error) throw error;
      setInfo(t("todo.toast.reviewed"));
    });
  }

  // Accept every pending receipt and supper of the « Reçus en attente » card at once (one confirmation, one RPC per claim,
  // in order; stops at the first refusal and keeps what was already accepted).
  async function acceptAllOrphans() {
    const claims = inbox?.orphanClaims || [];
    if (claims.length === 0) return;
    const total = claims.reduce((sum, claim) => sum + (Number(claim.amount) || 0), 0);
    const ok = await confirm(t("todo.confirm.acceptAllClaims", { count: claims.length, amount: money(total) }));
    if (!ok) return;
    await run("orphans:all", async () => {
      let done = 0;
      for (const claim of claims) {
        const { error } = claim.kind === "meal"
          ? await withRetry(() => supabase.rpc("review_meal_claim", { p_claim_id: claim.id, p_decision: "approved", p_payroll_treatment: "expense_reimbursement" }), 12000)
          : await withRetry(() => supabase.rpc("review_parking_claim", { p_job_id: claim.job_id, p_decision: "approved" }), 12000);
        if (error) {
          setInfo(t("todo.toast.claimsAccepted", { count: done }));
          throw error;
        }
        done += 1;
        setBusy(`orphans:all:${done}`);
      }
      setInfo(t("todo.toast.claimsAccepted", { count: done }));
    });
  }

  const parkingLabel = (receipt) => {
    const count = parkingReceiptPaths(receipt).length;
    return count > 1
      ? t("todo.parkingMany", { amount: money(receipt.amount), count })
      : t("todo.parking", { amount: money(receipt.amount) });
  };

  // One picture or several (the parcomètre receipts of one parking claim).
  async function showImage(bucket, pathOrPaths, title) {
    const paths = (Array.isArray(pathOrPaths) ? pathOrPaths : [pathOrPaths]).filter(Boolean);
    if (!paths.length) return;
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, 600);
    const urls = (data || []).map((row) => row?.signedUrl).filter(Boolean);
    if (error || !urls.length) { setErr(error?.message || t("manager.overtime.imageUnavailable")); return; }
    setImage({ title, urls });
  }

  async function remind(people, date = state.prevDay) {
    if (!people.length) return;
    const ok = await confirm(t("todo.confirm.remind", { names: people.map((p) => p.name).join(", ") }));
    if (!ok) return;
    await run(`remind:${people.map((p) => p.id).join(",")}`, async () => {
      const { data: created, error } = await supabase
        .from("manager_broadcasts")
        .insert({ sender_id: user?.id, body: t("todo.reminderBody", { date: dayjs(date).format("dddd D MMMM") }), audience: "selected", image_path: null })
        .select("id")
        .single();
      if (error) throw error;
      const { error: recipError } = await supabase.from("broadcast_recipients").insert(people.map((p) => ({ broadcast_id: created.id, employee_id: p.id })));
      if (recipError) throw recipError;
      const push = pushOutcome(await notifyBroadcastPush(created.id)); // the reminder is saved either way
      setInfo(push?.tone === "warning"
        ? `${t("todo.toast.reminded", { count: people.length })} ${t(push.key, push.params)}`
        : t("todo.toast.reminded", { count: people.length }));
    });
  }

  function unlockDay(person, date = state.prevDay) {
    return run(`unlock:${person.id}`, async () => {
      const { error } = await supabase
        .from("job_entry_unlocks")
        .upsert({ user_id: person.id, job_date: date, unlocked_until: null }, { onConflict: "user_id,job_date" });
      if (error) throw error;
      setInfo(t("todo.toast.unlocked", { name: person.name, date: dayjs(date).format("ddd D MMM") }));
    });
  }

  const claimChip = ({ key, label, onAccept, onReject, onView }) => (
    <span key={key} className="inline-flex items-center gap-1 rounded-md border border-input bg-background py-0.5 pl-2.5 pr-1 text-xs font-semibold">
      {label}
      {onView && <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={onView}>{t("todo.view")}</Button>}
      <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-success" disabled={Boolean(busy)} onClick={onAccept}>{t("todo.accept")}</Button>
      <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-destructive" disabled={Boolean(busy)} onClick={onReject}>{t("todo.reject")}</Button>
    </span>
  );

  // The supper check uses every job of that day (approved ones too), like the database does.
  function mealCheck(day) {
    const sameDay = (job) => job.user_id === day.userId && job.job_date === day.date;
    const jobs = [...state.raw.submitted.filter(sameDay), ...state.raw.peers.filter(sameDay)];
    const breakdown = mealDayBreakdown(jobs, day.date, state.profiles.get(day.userId));
    return `${mealBreakdownText(t, breakdown, formatHM)} · ${t(mealThresholdKey(jobs))}`;
  }

  // A plain render function (not a component) so rows are not remounted on every render.
  function renderDay(day, anomaly = false) {
    const proof = day.evidence.find((row) => row.storage_path);
    return (
      <div key={day.key} className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 first:border-t-0">
        <div className="min-w-0 flex-1 space-y-1.5" style={{ flexBasis: 300 }}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {anomaly && <span className="font-semibold">{nameOf(day.userId)}</span>}
            <span className="font-semibold">{dayjs(day.date).format("ddd D MMM")}</span>
            <span className="font-mono text-sm">{hm(day.minutes)}</span>
            <span className="text-xs text-muted-foreground">{Math.round(day.km)} km</span>
          </div>
          {day.jobs.map((job) => (
            <div key={job.id} className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{state.manualIds?.has(job.id) && <ManualEntryStar className="mr-1" />}OT {job.ot || "—"}</span>
              {[["depart", job.depart], ["arrivee", job.arrivee], ["fin", job.fin]].map(([key, value]) => (
                <span key={key}>{t(`todo.time.${key}`)} <span className="font-mono text-foreground">{String(value || "").slice(0, 5) || "—"}</span></span>
              ))}
              {Number(job.return_time_minutes) > 0 && <span>{t("todo.returnTime", { time: hm(job.return_time_minutes), km: Math.round(getKilometreBreakdown(job).returnKm) })}</span>}
            </div>
          ))}
          {day.jobs.filter(hoursConfirmed).map((job) => <HoursConfirmed key={`h:${job.id}`} job={job} busy={Boolean(busy)} onCancel={cancelHours} />)}
          {anomaly && day.anomalies.map((a) => (
            <div key={a.key} className={`flex items-start gap-1.5 text-sm ${isRedAnomaly(a) ? "rounded border border-destructive bg-destructive/10 px-1.5 py-1 font-semibold text-destructive" : "text-warning"}`}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1">{describeAnomaly(a)}</span>
              {a.type === "out_of_hours" ? (
                <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} className="h-auto min-h-6 max-w-[45%] shrink-0 gap-1 whitespace-normal px-2 py-0.5 text-left text-xs" title={t("hoursConfirm.hint")} onClick={() => confirmHours(a)}>
                  <Check className="h-3 w-3 shrink-0" />{t("hoursConfirm.button")}
                </Button>
              ) : (
                <Button type="button" size="sm" variant="outline" className="h-6 shrink-0 gap-1 px-2 text-xs" onClick={() => markAnomalySeen(a)}>
                  <Check className="h-3 w-3" />{t("manager.anomalies.seen")}
                </Button>
              )}
            </div>
          ))}
          {day.meals.length > 0 && (
            <div className="text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{t("meal.check.title")} : </span>
              {mealCheck(day)}
            </div>
          )}
          {(proof || day.meals.length > 0 || day.parking.length > 0) && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {proof && (
                <span className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success/10 py-0.5 pl-2.5 pr-1 text-xs font-semibold text-success">
                  {t("todo.proof")}
                  <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => showImage("overtime-evidence", proof.storage_path, `${t("todo.proof")} · ${nameOf(day.userId)}`)}>{t("todo.view")}</Button>
                </span>
              )}
              {day.meals.map((claim) => claimChip({
                key: claim.id,
                label: t("todo.meal", { amount: money(claim.amount) }),
                onAccept: () => reviewMeal(claim, "approved"),
                onReject: () => reviewMeal(claim, "rejected"),
              }))}
              {day.parking.map((receipt) => claimChip({
                key: `p:${receipt.job_id}`,
                label: parkingLabel(receipt),
                onView: receipt.storage_path ? () => showImage(PARKING_BUCKET, parkingReceiptPaths(receipt), parkingLabel(receipt)) : null,
                onAccept: () => reviewParking(receipt, "approved"),
                onReject: () => reviewParking(receipt, "rejected"),
              }))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {anomaly && (
            <Button asChild size="sm" variant="outline">
              <Link to={`/manager/v3/time?tab=timesheets&emp=${day.userId}&date=${day.date}`}>{t("todo.openDay")}</Link>
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" disabled={Boolean(busy)} onClick={() => returnDay(day)}>{t("todo.returnDay")}</Button>
          <Button type="button" size="sm" disabled={Boolean(busy)} onClick={() => approveDay(day)}>
            {busy === `day:${day.key}` ? t("common.working") : t(anomaly ? "todo.approveAnyway" : "todo.approveDay")}
          </Button>
        </div>
      </div>
    );
  }

  // Compact list: one line per employee-week; opening it shows all its days, the ones with an alert included.
  function renderWeekLine(emp, week) {
    const sum = weekSummary(week);
    const isOpen = openWeeks.has(week.key);
    return (
      <div key={week.key} className="border-t first:border-t-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
          <label className="-m-1 flex h-11 w-8 items-center justify-center sm:h-9">
            <input type="checkbox" checked={picked.has(week.key)} onChange={() => togglePicked(week.key)} disabled={Boolean(busy)}
              aria-label={t("todo.pickWeek", { name: emp.name, ...weekDates(week) })} className="h-4 w-4 accent-primary" />
          </label>
          <button type="button" onClick={() => toggleWeek(week.key)} aria-expanded={isOpen}
            className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9">
            <span className="flex min-w-0 items-center gap-1 font-semibold sm:w-52">
              {isOpen ? <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
              <span className="truncate">{emp.name}</span>
            </span>
            <span className="text-xs text-muted-foreground">{t("todo.weekLine", { ...weekDates(week), days: sum.days })}</span>
            <span className="font-mono text-sm">{hm(sum.minutes)}</span>
            <span className="text-xs text-muted-foreground">{Math.round(sum.km)} km</span>
            {sum.alerts > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-xs font-semibold text-warning">
                <AlertTriangle className="h-3 w-3" />{t("todo.weekAlerts", { count: sum.alerts })}
              </span>
            )}
            {sum.claims > 0 && <span className="rounded-full bg-info/15 px-2 py-0.5 text-xs font-semibold text-info">{t("todo.weekClaims", { count: sum.claims })}</span>}
          </button>
          <Button type="button" size="sm" variant="outline" className="ml-auto" disabled={Boolean(busy)} onClick={() => approveEmployeeWeek(emp, week)}
            aria-label={`${t("todo.approveWeek", { ...weekDates(week), days: sum.days })} · ${emp.name}`}>
            {busy === `week:${week.key}` ? t("common.working") : t("todo.approveShort")}
          </Button>
        </div>
        {isOpen && <div className="border-t bg-muted/20">{week.days.map((day) => renderDay(day, day.anomalies.length > 0))}</div>}
      </div>
    );
  }

  const stats = fullInbox?.stats;
  const cleanDays = inbox?.stats.cleanDays || 0;
  const missing = state?.missing || [];
  const lastWeekMissing = state?.lastWeekMissing || [];
  const allWeekKeys = (inbox?.employees || []).flatMap((emp) => emp.weeks.map((week) => week.key));
  const selection = pickedWeeks(inbox?.employees, picked);
  const allPicked = allWeekKeys.length > 0 && selection.weeks.length === allWeekKeys.length;

  return (
    <div className="space-y-4">
      {confirmDialog}
      <EvidenceAlertBanner link />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-sm text-muted-foreground">{state ? dayjs(state.today).format("dddd D MMMM") : ""}</div>
          <h2 className="text-2xl font-bold tracking-tight">{t("todo.title")}</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={refresh} disabled={loading || Boolean(busy)}>
            <RefreshCw className="mr-1.5 h-4 w-4" /> {t("todo.refresh")}
          </Button>
          {missing.length > 0 && (
            <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => remind(missing)}>{t("todo.remindAll", { count: missing.length })}</Button>
          )}
          {allWeekKeys.length > 0 && (
            <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => setPicked(allPicked ? new Set() : new Set(allWeekKeys))}>
              {t(allPicked ? "todo.unpickAll" : "todo.pickAll", { count: allWeekKeys.length })}
            </Button>
          )}
          <Button type="button" variant={selection.weeks.length ? "outline" : "default"} disabled={!cleanDays || Boolean(busy)} onClick={approveAllClean}>
            <CheckCheck className="mr-1.5 h-4 w-4" />
            {busy === "all" ? t("common.working") : t("todo.approveAllClean", { count: cleanDays })}
          </Button>
        </div>
      </div>

      {err && <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{err}</div>}
      {info && <div className="rounded-md border border-success/30 bg-success/10 p-3 text-sm text-success">{info}</div>}
      {state?.manualIds?.size > 0 && <div className="text-xs text-muted-foreground"><ManualEntryStar className="mr-1" />{t("manager.manualEntryLegend")}</div>}
      {state?.truncated && <div className="text-xs text-muted-foreground">{t("todo.truncated", { count: QUERY_BUDGETS.todoSubmittedJobs })}</div>}
      <div className="text-xs text-muted-foreground">{t("todo.closedWeeks", { date: DYNACOM_CUMULATIVE_END })}</div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: t("todo.stats.days"), value: stats?.days ?? "—", cls: "" },
          { label: t("todo.stats.claims"), value: stats?.pendingClaims ?? "—", cls: "" },
          { label: t("todo.stats.anomalies"), value: stats?.anomalyDays ?? "—", cls: stats?.anomalyDays ? "text-warning" : "" },
          { label: t("todo.stats.missing", { date: state ? dayjs(state.prevDay).format("ddd D") : "" }), value: state ? missing.length : "—", cls: missing.length ? "text-destructive" : "" },
        ].map((tile) => (
          <Card key={tile.label}><CardContent className="p-4">
            <div className="text-xs font-semibold text-muted-foreground">{tile.label}</div>
            <div className={`mt-1 font-mono text-2xl ${tile.cls}`}>{tile.value}</div>
          </CardContent></Card>
        ))}
      </div>

      {loading && !state && <div className="text-sm text-muted-foreground">{t("common.working")}</div>}

      {inboxCounts && inboxCounts.all > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t("todo.filter.label")} className="flex flex-wrap gap-1.5">
            {INBOX_FILTERS.filter((key) => key === "all" || key === "current" || key === "previous" || key === filter || inboxCounts[key] > 0).map((key) => (
              <button key={key} type="button" aria-pressed={filter === key} disabled={Boolean(busy)} onClick={() => pickFilter(key)}
                className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9",
                  filter === key ? "border-primary bg-primary/10 text-primary" : "bg-background hover:bg-accent")}>
                {t(`todo.filter.${key}`)}<span className="font-mono text-xs">{inboxCounts[key]}</span>
              </button>
            ))}
          </div>
          <Button type="button" size="sm" variant="ghost" className="ml-auto" onClick={toggleDetailed}>
            {t(detailed ? "todo.showCompact" : "todo.showDetailed")}
          </Button>
        </div>
      )}

      {inbox && inbox.anomalyDays.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-warning/40 bg-warning/10">
          <button
            type="button"
            onClick={toggleAnomaliesFolded}
            aria-expanded={!anomaliesFolded}
            aria-label={anomaliesFolded ? t("manager.anomalies.unfold") : t("manager.anomalies.fold")}
            className="flex w-full items-center gap-2 px-4 pb-1 pt-3 text-left text-sm font-semibold text-warning focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning"
          >
            <span className="flex-1">{t("todo.anomaliesTitle")} ({inbox.anomalyDays.length})</span>
            {anomaliesFolded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronUp className="h-4 w-4 shrink-0" />}
          </button>
          {!anomaliesFolded && (
            <div className="m-3 mt-2 overflow-hidden rounded-lg border bg-card">
              {inbox.anomalyDays.map((day) => renderDay(day, true))}
            </div>
          )}
          {anomaliesFolded && <div className="pb-2" />}
        </section>
      )}

      <div className="flex flex-wrap items-start gap-4">
        <section className="min-w-0 space-y-3" style={{ flex: "999 1 520px" }}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-lg font-semibold">{t("todo.daysTitle")}</h3>
            <span className="text-xs text-muted-foreground">{t("todo.daysHint")}</span>
          </div>
          {inbox && inbox.employees.length === 0 && inbox.anomalyDays.length === 0 && (
            <Card><CardContent className="p-6 text-center text-sm text-muted-foreground">{t(filter === "all" ? "todo.empty" : "todo.filter.empty")}</CardContent></Card>
          )}
          {!detailed && inbox?.employees.length > 0 && (
            <Card className="overflow-hidden">{inbox.employees.flatMap((emp) => emp.weeks.map((week) => renderWeekLine(emp, week)))}</Card>
          )}
          {detailed && inbox?.employees.map((emp) => (
            <Card key={emp.id} className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2.5">
                <div className="font-semibold">{emp.name}</div>
                <div className="flex flex-wrap gap-2">
                  {emp.weeks.map((week) => (
                    <div key={week.key} className="flex items-center gap-1.5">
                      <input type="checkbox" checked={picked.has(week.key)} onChange={() => togglePicked(week.key)} disabled={Boolean(busy)}
                        aria-label={t("todo.pickWeek", { name: emp.name, ...weekDates(week) })} className="h-4 w-4 accent-primary" />
                      <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => approveEmployeeWeek(emp, week)}
                        title={week.anomalyDays ? t("todo.approveWeekAnomalyHint", { count: week.anomalyDays }) : undefined}>
                        {busy === `week:${week.key}`
                          ? t("common.working")
                          : t("todo.approveWeek", { ...weekDates(week), days: week.days.length })}
                        {week.anomalyDays > 0 && <span className="ml-1 text-warning">⚠</span>}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
              {emp.days.length === 0 && (
                <div className="px-4 py-2 text-xs text-muted-foreground">{t("todo.onlyAnomalyDays")}</div>
              )}
              {emp.days.map((day) => renderDay(day))}
            </Card>
          ))}

          {inbox && inbox.orphanClaims.length > 0 && (
            <Card><CardContent className="space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t("todo.orphanTitle")}</h3>
                <Button type="button" size="sm" disabled={Boolean(busy)} onClick={acceptAllOrphans}>
                  {String(busy).startsWith("orphans:all")
                    ? t("todo.acceptingAllClaims", { done: Number(String(busy).split(":")[2] || 0), total: inbox.orphanClaims.length })
                    : t("todo.acceptAllClaims", { count: inbox.orphanClaims.length })}
                </Button>
              </div>
              {inbox.orphanClaims.map((claim) => (
                <div key={`${claim.kind}:${claim.id || claim.job_id}`} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm first:border-t-0 first:pt-0">
                  <span><b>{nameOf(claim.user_id)}</b> · {dayjs(claim.job_date).format("ddd D MMM")}</span>
                  {claim.kind === "meal"
                    ? claimChip({ key: claim.id, label: t("todo.meal", { amount: money(claim.amount) }), onAccept: () => reviewMeal(claim, "approved"), onReject: () => reviewMeal(claim, "rejected") })
                    : claimChip({
                      key: claim.job_id,
                      label: parkingLabel(claim),
                      onView: claim.storage_path ? () => showImage(PARKING_BUCKET, parkingReceiptPaths(claim), parkingLabel(claim)) : null,
                      onAccept: () => reviewParking(claim, "approved"),
                      onReject: () => reviewParking(claim, "rejected"),
                    })}
                </div>
              ))}
            </CardContent></Card>
          )}
        </section>

        <aside className="space-y-3" style={{ flex: "1 1 260px" }}>
          <Card><CardContent className="space-y-2 p-4">
            <h3 className="text-sm font-semibold">{t("todo.missingTitle", { date: state ? dayjs(state.prevDay).format("dddd D MMM") : "" })}</h3>
            {state && missing.length === 0 && <div className="text-sm text-muted-foreground">{t("todo.missingNone")}</div>}
            {missing.map((person) => (
              <div key={person.id} className="space-y-1.5 border-t pt-2">
                <Link to={`/manager/v3/time?tab=timesheets&emp=${person.id}&date=${state.prevDay}`} className="font-semibold text-primary hover:underline">{person.name}</Link>
                <div className="text-xs text-muted-foreground">{t(person.hasJobs ? "todo.missingSaved" : "todo.missingNoJob")}</div>
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => remind([person])}>{t("todo.remind")}</Button>
                  <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => unlockDay(person)}>{t("todo.unlock")}</Button>
                </div>
              </div>
            ))}
          </CardContent></Card>
          {lastWeekMissing.length > 0 && (
            <Card><CardContent className="space-y-2 p-4">
              <h3 className="text-sm font-semibold">{t("todo.lastWeekTitle", { ...weekDates(state.lastWeek), count: lastWeekMissing.length })}</h3>
              <div className="text-xs text-muted-foreground">{t("todo.lastWeekHint")}</div>
              {lastWeekMissing.map((row) => (
                <div key={row.key} className="space-y-1.5 border-t pt-2">
                  <Link to={`/manager/v3/time?tab=timesheets&emp=${row.id}&date=${row.date}`} className="font-semibold text-primary hover:underline">{row.name}</Link>
                  <div className="text-xs text-muted-foreground">
                    {dayjs(row.date).format("dddd D MMM")} · {row.hasJobs ? t("todo.lastWeekSaved", { count: row.count }) : t("todo.missingNoJob")}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => remind([row], row.date)}>{t("todo.remind")}</Button>
                    <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => unlockDay(row, row.date)}>{t("todo.unlock")}</Button>
                  </div>
                </div>
              ))}
            </CardContent></Card>
          )}
        </aside>
      </div>

      {/* Stays at the bottom of the screen while weeks are checked. */}
      {selection.weeks.length > 0 && (
        <div role="region" aria-label={t("todo.selectionBar")} className="sticky bottom-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 shadow-lg">
          <div className="text-sm">
            <b>{t("todo.selected", { weeks: selection.weeks.length, people: selection.people })}</b>
            <span className="ml-2 font-mono">{hm(selection.weeks.reduce((sum, week) => sum + weekSummary(week).minutes, 0))}</span>
            {selection.weeks.some((week) => week.anomalyDays > 0) && (
              <span className="ml-2 font-semibold text-warning">⚠ {t("todo.weekAlerts", { count: selection.weeks.reduce((sum, week) => sum + week.anomalyDays, 0) })}</span>
            )}
          </div>
          <div className="flex flex-1 flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => setPicked(new Set())}>{t("todo.unpickAll")}</Button>
            <Button type="button" className="min-h-11" disabled={Boolean(busy)} onClick={approvePicked}>
              <CheckCheck className="mr-1.5 h-4 w-4" />
              {busy === "picked" && pickProgress
                ? t("todo.approvingPicked", { done: pickProgress.done, total: pickProgress.total })
                : t("todo.approvePicked", { count: selection.weeks.length })}
            </Button>
          </div>
        </div>
      )}

      <Dialog open={Boolean(image)} onOpenChange={(open) => { if (!open) setImage(null); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>{image?.title}</DialogTitle></DialogHeader>
          {image?.urls?.map((url) => <img key={url} src={url} alt={image.title} className="w-full rounded-md border" />)}
        </DialogContent>
      </Dialog>
    </div>
  );
}
