// « Efficacité terrain » : the share of the work time spent on site, as the Google Sheet's Stats tab computes it
// (apps-script-feuille3.js, F3_buildModel_ : 1 − route ÷ total). Per job: total = Départ → Fin, route = Départ → Arrivée;
// only jobs whose Arrivée falls inside [Départ, Fin] count (the others have no reliable route, as in the Sheet).
// A job past midnight (Fin ≤ Départ) ends the next day; an Arrivée earlier than Départ is the next day too.

// Drafts are not counted (the Sheet only holds approved jobs; a draft may still be incomplete).
export const EFFICIENCY_STATUSES = new Set(["submitted", "updated", "approved"]);

function clock(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value ?? ""));
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

// { total, route } in minutes for one job, or null when it does not count.
export function jobRouteSplit(job) {
  const dep = clock(job?.depart);
  let fin = clock(job?.fin);
  let arr = clock(job?.arrivee);
  if (dep === null || fin === null || arr === null) return null;
  if (fin <= dep) fin += 1440;
  if (arr < dep) arr += 1440;
  if (arr > fin) return null;
  return { total: fin - dep, route: arr - dep };
}

// { total, route, onSite, jobs, ratio } of a list of jobs; ratio = on-site share (0–1), null when nothing counts.
export function fieldEfficiency(jobs) {
  let total = 0;
  let route = 0;
  let counted = 0;
  for (const job of jobs || []) {
    if (job?.status && !EFFICIENCY_STATUSES.has(job.status)) continue;
    const split = jobRouteSplit(job);
    if (!split) continue;
    total += split.total;
    route += split.route;
    counted += 1;
  }
  return { total, route, onSite: total - route, jobs: counted, ratio: total > 0 ? 1 - route / total : null };
}

// Whole percent, or "—".
export function efficiencyText(ratio) {
  return ratio === null || ratio === undefined ? "—" : `${Math.round(ratio * 100)} %`;
}
