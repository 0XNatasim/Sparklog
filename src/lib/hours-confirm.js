// « Heures correctes, payer normalement » (migration 0196): a manager confirms the hours of a sheet flagged « heures en dehors du
// jour ». The alert goes away for every manager; the sheet still has to be approved, and its pay is the usual calculation. The database
// clears the confirmation when the date, Départ or Fin changes, so the alert comes back.
export function hoursConfirmed(job) {
  return Boolean(job?.hours_confirmed_at);
}

// `job` = { id, depart, fin } as the manager saw them: the database refuses when they changed since (« job_state_changed »).
export async function confirmJobHours(client, job, confirm = true) {
  const { data, error } = await client
    .rpc("confirm_job_hours", { p_job_id: job.id, p_depart: job.depart, p_fin: job.fin, p_confirm: confirm }).single();
  if (error) throw error;
  return data;
}

// Every submitted sheet of one alert, one after the other.
export async function confirmAlertHours(client, anomaly) {
  const rows = [];
  for (const job of anomaly?.confirmJobs || []) rows.push(await confirmJobHours(client, job));
  return rows;
}

export function hoursErrorKey(error) {
  return /job_state_changed/.test(String(error?.message || "")) ? "hoursConfirm.changed" : "hoursConfirm.failed";
}
