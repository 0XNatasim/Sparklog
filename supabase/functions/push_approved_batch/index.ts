// supabase/functions/push_approved_batch/index.ts
//
// Batch counterpart of push_approved_to_sheet. Accepts an array of job_ids,
// builds one payload, POSTs it to Apps Script once, then marks every job
// as approved + exported in a single UPDATE. Trades many ~3s round-trips
// for one ~3s round-trip regardless of batch size.
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { profileOn, RETURN_WITH_BENEFITS } from "../_shared/payroll_engine.js";
import { isAal2 } from "../_shared/mfa.js";
import { locationOn } from "../_shared/location.js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function formatHeures(depart?: string | null, fin?: string | null) {
  if (!depart || !fin) return "";
  const [dh, dm] = String(depart).split(":").map(Number);
  const [fh, fm] = String(fin).split(":").map(Number);
  if ([dh, dm, fh, fm].some((n) => Number.isNaN(n))) return "";
  let mins = fh * 60 + fm - (dh * 60 + dm);
  if (mins < 0) mins += 24 * 60;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h${String(m).padStart(2, "0")}`;
}

function formatMontrealShort(d: Date) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Toronto",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")} ${get("month")} ${get("hour")}:${get("minute")}`;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return json({ ok: false, error: "Method not allowed" }, 405);
    }

    const body = await req.json().catch(() => ({}));
    const job_ids: string[] = Array.isArray(body?.job_ids) ? body.job_ids : [];
    // « Renvoyer au Google Sheet » (V2.4.357): send jobs that are ALREADY approved + exported to the sheet again, without touching
    // their approval state. The Apps Script skips every JobID it already wrote, so a resend never duplicates a row. Owner only.
    const resend = body?.resend === true;
    if (job_ids.length === 0) {
      return json({ ok: false, error: "Missing job_ids[]" }, 400);
    }
    if (job_ids.length > 500) {
      return json({ ok: false, error: "Batch too large (max 500)" }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const appsScriptUrl = Deno.env.get("APPS_SCRIPT_URL") ?? "";
    const appsScriptToken = Deno.env.get("APPS_SCRIPT_TOKEN") ?? "";

    if (!supabaseUrl || !serviceRole || !anonKey) {
      return json({ ok: false, error: "Server env not configured" }, 500);
    }
    if (!appsScriptUrl || !appsScriptToken) {
      return json({ ok: false, error: "Apps Script env not configured" }, 500);
    }

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401);

    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: callerUser, error: callerErr } = await caller.auth.getUser();
    if (callerErr || !callerUser?.user) {
      return json({ ok: false, error: "Invalid session token" }, 401);
    }
    const approverId = callerUser.user.id;
    const approverEmail = callerUser.user.email || "";

    const admin = createClient(supabaseUrl, serviceRole);

    const { data: approverProfile } = await admin
      .from("profiles")
      .select("role, full_name")
      .eq("id", approverId)
      .maybeSingle();
    if (!approverProfile || !["manager", "admin", "owner"].includes(approverProfile.role)) {
      return json({ ok: false, error: "Forbidden: manager role required" }, 403);
    }
    // Two-factor authentication (0103): a manager password alone is not enough.
    if (!isAal2(token)) return json({ ok: false, error: "mfa_required" }, 403);
    if (resend && approverProfile.role !== "owner") return json({ ok: false, error: "Forbidden: owner role required" }, 403);
    const approved_by_value =
      (approverProfile.full_name || "").trim() || approverEmail || approverId;

    // Read the requested jobs.
    const { data: jobs, error: jobsErr } = await admin
      .from("jobs")
      .select(
        "id,user_id,job_date,ot,depart,arrivee,fin,km_aller,return_time_minutes,km_retour,sector,status,exported_to_sheet,exported_at,exported_by"
      )
      .in("id", job_ids);
    if (jobsErr) return json({ ok: false, error: jobsErr.message }, 500);

    // Normal approval: a submitted job not exported yet. Resend: an approved job already exported (nothing in the database changes).
    const eligible = (jobs || []).filter(
      (j) => resend ? (j.status === "approved" && j.exported_to_sheet) : (j.status === "submitted" && !j.exported_to_sheet)
    );
    const alreadySkipped = (jobs || []).filter(
      (j) => resend ? !(j.status === "approved" && j.exported_to_sheet) : (j.status !== "submitted" || j.exported_to_sheet)
    );

    // Per-job typed outcome for the client, so a single-job approval can tell an
    // ALREADY-EXPORTED (benign) job apart from one whose STATE CHANGED (e.g. the
    // employee edited it → 'updated'): the latter must NOT be force-approved (C-2).
    //   exported | already_exported | state_changed | already_claimed | not_found
    const jobMap = new Map((jobs || []).map((j) => [j.id, j]));
    const buildResults = (claimedSet: Set<string>) => job_ids.map((id) => {
      const j = jobMap.get(id);
      if (!j) return { job_id: id, outcome: "not_found" };
      if (claimedSet.has(id)) return { job_id: id, outcome: "exported" };
      if (j.exported_to_sheet) return { job_id: id, outcome: "already_exported" };
      if (j.status === "submitted") return { job_id: id, outcome: "already_claimed" };
      return { job_id: id, outcome: "state_changed" };
    });

    if (eligible.length === 0) {
      return json({
        ok: true,
        exported: 0,
        skipped: alreadySkipped.length,
        skipped_ids: alreadySkipped.map((j) => j.id),
        results: buildResults(new Set<string>()),
      });
    }

    const approvedAt = new Date();
    const approved_at_label = formatMontrealShort(approvedAt);

    // ✅ Idempotent claim. Atomically mark the still-eligible jobs approved+exported
    // BEFORE calling Apps Script, and only export the rows this call actually claimed.
    // A concurrent or double-clicked call matches 0 rows here (they are no longer
    // status='submitted' AND exported_to_sheet=false), so it writes nothing to the
    // sheet — no duplicate rows. If the Apps Script write then fails, the claim is
    // reverted so the jobs can be retried.
    // RESEND (V2.4.357): nothing to claim — the jobs are already approved + exported. The database is NOT written at all.
    const eligibleIds = eligible.map((j) => j.id);
    let claimedRows: Array<{ id: string }> | null = null;
    if (resend) {
      claimedRows = eligibleIds.map((id) => ({ id }));
    } else {
      const { data: claimed, error: claimErr } = await admin
        .from("jobs")
        .update({
          status: "approved",
          locked: true,
          exported_to_sheet: true,
          exported_at: approvedAt.toISOString(),
          exported_by: approverId,
        })
        .in("id", eligibleIds)
        .eq("status", "submitted")
        .eq("exported_to_sheet", false)
        .select("id");
      if (claimErr) return json({ ok: false, error: claimErr.message }, 500);
      claimedRows = claimed;
    }

    const claimedIds = (claimedRows || []).map((r) => r.id);
    if (claimedIds.length === 0) {
      // Another concurrent call already claimed these — do not export again.
      return json({ ok: true, exported: 0, skipped: (jobs || []).length, note: "already_claimed", results: buildResults(new Set<string>()) });
    }
    const claimedSet = new Set(claimedIds);
    const claimedJobs = eligible.filter((j) => claimedSet.has(j.id));

    const revertClaim = async () => {
      if (resend) return; // a resend claimed nothing: there is nothing to give back
      const { error: revertError } = await admin
        .from("jobs")
        .update({ status: "submitted", exported_to_sheet: false, exported_at: null, exported_by: null })
        .in("id", claimedIds);
      if (revertError) {
        throw new Error(`payroll_claim_revert_failed: ${revertError.message}`);
      }
    };

    // Profiles (with their email) for the claimed jobs only, in ONE query. The Auth Admin
    // API is called only for a profile without an email (P-11: it used to be one
    // getUserById call per employee on every batch).
    const userIds = [...new Set(claimedJobs.map((j) => j.user_id))];
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, full_name, email, phone, role, foreman_from, hourly_rate, overtime_first_hour_double, return_with_benefits_to_8h, first_trip_unpaid")
      .in("id", userIds);
    const profileMap = new Map((profiles || []).map((p) => [p.id, p]));

    // Resend: each row shows who approved the job and when (the date it was exported), not the owner who resends it.
    const approverNames = new Map<string, string>();
    if (resend) {
      const approverIds = [...new Set(claimedJobs.map((j) => j.exported_by).filter(Boolean))];
      if (approverIds.length) {
        const { data: approvers } = await admin.from("profiles").select("id, full_name, email").in("id", approverIds);
        for (const a of approvers || []) approverNames.set(a.id, (a.full_name || "").trim() || String(a.email || "").trim());
      }
    }

    const emails = new Map<string, string>();
    for (const p of profiles || []) {
      if (p.email) emails.set(p.id, String(p.email).trim());
    }
    const missingEmail = userIds.filter((uid) => !emails.get(uid));
    await Promise.all(
      missingEmail.map(async (uid) => {
        const res = await admin.auth.admin.getUserById(uid);
        emails.set(uid, res?.data?.user?.email || "");
      })
    );

    // Foreman (contremaître, engine 2.8.0): paid at least 8 h on a weekday that is not a holiday.
    const jobDates = [...new Set(claimedJobs.map((j) => String(j.job_date || "").slice(0, 10)).filter(Boolean))];
    const holidayDates = new Set<string>();
    if (claimedJobs.some((j) => profileMap.get(j.user_id)?.role === "foreman") && jobDates.length) {
      const { data: holidays } = await admin.from("company_holidays").select("holiday_date").in("holiday_date", jobDates);
      for (const h of holidays || []) holidayDates.add(String(h.holiday_date).slice(0, 10));
    }
    const foremanDayMinimum = (j: { job_date?: string | null }, prof?: { role?: string | null }) => {
      const date = String(j.job_date || "").slice(0, 10);
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      return prof?.role === "foreman" && weekday >= 1 && weekday <= 5 && !holidayDates.has(date) ? 480 : 0;
    };

    // Zone and entrepôt IN FORCE ON EACH JOB'S DAY (migration 0176): a person who changes zone keeps the old zone on the old days.
    // Any failure leaves both empty: the export never waits on them.
    const zoneNames = new Map<string, string>();
    const warehouseNames = new Map<string, string>();
    let locationHistory: Array<{ user_id: string; zone_id: string | null; warehouse_group_id: string | null; effective_from: string }> = [];
    try {
      const { data: hist } = await admin.from("employee_location_history").select("user_id, zone_id, warehouse_group_id, effective_from").in("user_id", userIds);
      locationHistory = hist || [];
      const zoneIds = [...new Set(locationHistory.map((h) => h.zone_id).filter(Boolean))] as string[];
      const groupIds = [...new Set(locationHistory.map((h) => h.warehouse_group_id).filter(Boolean))] as string[];
      if (zoneIds.length) {
        const { data: zs } = await admin.from("work_zones").select("id, name").in("id", zoneIds);
        for (const z of zs || []) zoneNames.set(z.id, String(z.name || "").trim());
      }
      if (groupIds.length) {
        const { data: gs } = await admin.from("employee_groups").select("id, name").in("id", groupIds);
        for (const g of gs || []) warehouseNames.set(g.id, String(g.name || "").trim());
      }
    } catch (_e) { locationHistory = []; }

    const rows = claimedJobs.map((j) => {
      const place = locationOn(locationHistory, j.user_id, j.job_date);
      const prof = profileOn(profileMap.get(j.user_id), j.job_date); // foreman rules only from profiles.foreman_from
      const depart = j.depart ? String(j.depart).slice(0, 5) : "";
      const arrivee = j.arrivee ? String(j.arrivee).slice(0, 5) : "";
      const fin = j.fin ? String(j.fin).slice(0, 5) : "";
      return {
        job_id: j.id,
        job_date: j.job_date,
        ot: j.ot,
        depart,
        arrivee,
        fin,
        heures: formatHeures(depart, fin),
        km_aller: j.km_aller ?? "",
        return_time_minutes: j.return_time_minutes ?? 0,
        km_retour: j.km_retour ?? 0,
        // CCQ sector of the sheet (migration 0180: IC, IND, RES, GCV; empty = IC). The sheet shows it in « Secteur ».
        sector: j.sector || "IC",
        zone: place?.zone_id ? zoneNames.get(place.zone_id) || "" : "",
        warehouse: place?.warehouse_group_id ? warehouseNames.get(place.warehouse_group_id) || "" : "",
        employee_name: (prof?.full_name || "").trim(),
        employee_email: emails.get(j.user_id) || "",
        employee_phone: (prof?.phone || "").trim(),
        // Pay basis for the Apps Script sheet: 'admin' (administration/office) staff are
        // paid a flat hourly rate, NOT on the CCQ wage grid, so the sheet must apply flat
        // pay (no CCQ premiums/overtime rules) for these rows. Everyone else is 'ccq'.
        employee_pay_basis: prof?.role === "subcontractor_1" ? "subcontractor" : prof?.role === "admin" ? "flat_hourly" : "ccq",
        // Flat hourly rate for administration ('admin') staff — the sheet multiplies paid
        // hours by this for their pay. Empty for CCQ employees (the sheet uses the CCQ grid).
        employee_hourly_rate: ["admin", "subcontractor_1"].includes(prof?.role ?? "") ? (prof?.hourly_rate ?? "") : "",
        // Overtime policy: when true, the first overtime hour of the week is paid at
        // double time (no 1.5x tier). The sheet applies the CCQ overtime split, so it
        // needs this flag to match SparkLog's calculation.
        employee_ot_first_hour_double: Boolean(prof?.overtime_first_hour_double),
        // Return-to-warehouse time is never overtime. By default it is paid at the base rate
        // without social benefits; when true, it keeps its benefits while the week's regular
        // time (work + return) stays within 40 h, minus 8 h per weekday holiday (engine 2.6.0) —
        // only for days from RETURN_WITH_BENEFITS.startDate (week 42). Subcontractors: always false.
        employee_return_with_benefits_to_8h: prof?.role !== "subcontractor_1" && prof?.role !== "foreman" && Boolean(prof?.return_with_benefits_to_8h)
          && String(j.job_date || "") >= RETURN_WITH_BENEFITS.startDate,
        // When true, Départ→Arrivée of the employee's first job of the day is unpaid travel.
        employee_first_trip_unpaid: prof?.role !== "foreman" && Boolean(prof?.first_trip_unpaid),
        // Foreman: minimum paid minutes of this weekday (480), else 0; the Google script adds the shortfall.
        employee_day_minimum_minutes: foremanDayMinimum(j, prof),
        approved_at: resend && j.exported_at ? formatMontrealShort(new Date(j.exported_at)) : approved_at_label,
        approved_by: resend ? (approverNames.get(j.exported_by) || approved_by_value) : approved_by_value,
      };
    });

    // One POST to Apps Script with the claimed rows.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    let resp: Response;
    let text = "";
    try {
      resp = await fetch(appsScriptUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: appsScriptToken, rows }),
        signal: controller.signal,
      });
      text = await resp.text();
    } catch (e) {
      await revertClaim();
      return json(
        { ok: false, error: "AppsScript fetch failed", detail: String(e) },
        502
      );
    } finally {
      clearTimeout(timeout);
    }

    if (!resp.ok) {
      await revertClaim();
      return json(
        { ok: false, error: "AppsScript failed", status: resp.status, detail: text },
        502
      );
    }

    // Apps Script must explicitly confirm the write with { success: true }.
    // A non-JSON body (e.g. a Google login/permission HTML page returned with
    // HTTP 200 when the deployment's access isn't "Anyone") or an explicit
    // failure means nothing was written — revert the claim so nothing is stuck.
    let sheetResult: { success?: boolean; written?: number; skipped?: number } = {};
    try { sheetResult = JSON.parse(text); } catch { /* not JSON — treated as failure below */ }
    if (sheetResult?.success !== true) {
      await revertClaim();
      return json({
        ok: false,
        error: "AppsScript did not confirm the write. Check that the web-app deployment's access is set to \"Anyone\" and that it runs the latest code.",
        detail: String(text).slice(0, 500),
      }, 502);
    }

    return json({
      ok: true,
      exported: claimedIds.length,
      skipped: (jobs || []).length - claimedIds.length,
      skipped_ids: alreadySkipped.map((j) => j.id),
      results: buildResults(claimedSet),
      sheet_written: sheetResult?.written,
      sheet_skipped: sheetResult?.skipped,
      approved_by: approved_by_value,
      approved_at: approved_at_label,
      resend,
    });
  } catch (e) {
    return json({ ok: false, error: String(e) }, 500);
  }
});
