// « Alertes de saisie » of the bell (V2.4.376): the same checks as the « À vérifier » box of À traiter
// (job-anomalies.js: duplicate, overlap, long day, speed, arrival outside, km without route …) over the
// submitted jobs still waiting for approval, minus the ones the manager marked « J'ai vu ». One bounded
// read (submitted jobs + the approved jobs of the same people and days + the people + the limits), made
// when the bell mounts, when its menu opens and when À traiter reloads (TODO_EVENT): no polling.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/supabaseClient";
import { SESSION_RESUMED_EVENT } from "@/contexts/AuthContext";
import { anomalyLimitsFromSettings, detectJobAnomalies } from "@/lib/job-anomalies";
import { unseenAnomalies, useSeenAnomalies } from "@/lib/anomaly-seen";
import { dailyRegularMinutesFor } from "@/lib/payroll-calculations";
import { DYNACOM_CUMULATIVE_END } from "@/lib/payroll-opening";
import { QUERY_BUDGETS } from "@/lib/query-budgets";
import { TODO_EVENT } from "@/lib/todo-count";

const JOB_COLUMNS = "id, user_id, job_date, status, shift, hours_confirmed_at, hours_confirmed_by_name, ot, depart, arrivee, fin, started_at, ended_at, km_total, km_aller, km_retour, return_time_minutes, overtime_evidence_captured";

export async function fetchAlertAnomalies(client = supabase) {
  const [submittedRes, peopleRes, settingsRes] = await Promise.all([
    client.from("jobs").select(JOB_COLUMNS).eq("status", "submitted").gt("job_date", DYNACOM_CUMULATIVE_END)
      .order("job_date", { ascending: true }).order("id").limit(QUERY_BUDGETS.todoSubmittedJobs),
    client.from("profiles").select("id, role, first_trip_unpaid, ten_hour_days"),
    client.from("company_time_settings").select("*").eq("id", true).maybeSingle(),
  ]);
  if (submittedRes.error) throw submittedRes.error;
  const submitted = submittedRes.data || [];
  const people = peopleRes.data || [];
  let peers = [];
  if (submitted.length) {
    const peersRes = await client.from("jobs").select(JOB_COLUMNS).eq("status", "approved")
      .in("user_id", [...new Set(submitted.map((job) => job.user_id))])
      .in("job_date", [...new Set(submitted.map((job) => job.job_date))])
      .limit(QUERY_BUDGETS.todoApprovedPeers);
    peers = peersRes.data || [];
  }
  return detectJobAnomalies([...submitted, ...peers], anomalyLimitsFromSettings(settingsRes.data), {
    firstTripUnpaidUsers: new Set(people.filter((p) => p.first_trip_unpaid).map((p) => p.id)),
    tenHourUsers: new Set(people.filter((p) => dailyRegularMinutesFor(p) > 480).map((p) => p.id)),
  });
}

export function useAlertFeed(enabled, userId) {
  const [anomalies, setAnomalies] = useState([]);
  const { seen } = useSeenAnomalies(userId);
  const on = Boolean(enabled && userId);

  const load = useCallback(async () => {
    if (!on) return;
    try { setAnomalies(await fetchAlertAnomalies()); } catch { /* the bell keeps its last list */ }
  }, [on]);

  useEffect(() => {
    if (!on) return undefined;
    const run = () => { Promise.resolve().then(load); };
    run();
    window.addEventListener(TODO_EVENT, run);
    window.addEventListener(SESSION_RESUMED_EVENT, run);
    return () => {
      window.removeEventListener(TODO_EVENT, run);
      window.removeEventListener(SESSION_RESUMED_EVENT, run);
    };
  }, [load, on]);

  const count = on ? unseenAnomalies(anomalies, seen).length : 0;
  return { count, load };
}
