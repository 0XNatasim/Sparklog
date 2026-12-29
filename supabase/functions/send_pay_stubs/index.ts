// supabase/functions/send_pay_stubs/index.ts
//
// Emails each employee their own talon as a PDF attachment, from the company's Gmail address (migration 0197).
// The talon is read from payroll_period_ledger by the server: the browser only says which week and which people.
// Owner only (is_privileged(): role owner + two-factor session).
//
// Request (POST, owner bearer token):
//   { action: "test" }                                          an invented talon, to the caller's own address
//   { action: "send", period_end, user_ids (max 10), resend? }  the real ones; resend = even if already sent
// Response: { ok, sent_to } | { ok, results: [{ user_id, status, code }] } | { ok: false, error }
//
// Gmail SMTP on port 465: Supabase blocks outgoing 25 and 587.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@11.4.1";
import * as PDFLib from "npm:pdf-lib@1.17.1";
import { buildStubPdf, stubEmployerFromSettings } from "../_shared/stub_pdf.js";
import { mailFailure, MAX_PER_CALL, sampleTalon, sendStubs, stubFileName, stubMessage } from "../_shared/stub_email.js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 200, headers: corsHeaders });
  // deno-lint-ignore no-explicit-any
  let transport: any = null;
  try {
    if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !anonKey || !serviceRole) return json({ ok: false, error: "Server env not configured" }, 500);

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401);
    const caller = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: auth, error: authErr } = await caller.auth.getUser(token);
    if (authErr || !auth?.user) return json({ ok: false, error: "Invalid session token" }, 401);
    const { data: privileged, error: roleErr } = await caller.rpc("is_privileged");
    if (roleErr) throw roleErr;
    if (privileged !== true) return json({ ok: false, error: "forbidden" }, 403);

    const body = await req.json().catch(() => ({}));
    const test = body?.action === "test";
    const userIds: string[] = Array.isArray(body?.user_ids) ? [...new Set(body.user_ids as string[])] : [];
    if (!test) {
      if (body?.action !== "send" || !/^\d{4}-\d{2}-\d{2}$/.test(String(body?.period_end || ""))
        || !userIds.length || userIds.length > MAX_PER_CALL || !userIds.every((id) => UUID.test(String(id)))) {
        return json({ ok: false, error: "invalid_request" }, 400);
      }
    }

    const admin = createClient(supabaseUrl, serviceRole);
    const [{ data: creds, error: credErr }, { data: settings, error: setErr }] = await Promise.all([
      admin.rpc("stub_email_credentials"),
      admin.from("payroll_employer_settings").select("stub_address, stub_phone, rbq_number").maybeSingle(),
    ]);
    if (credErr) throw credErr;
    if (setErr) throw setErr;
    const account = creds?.[0];
    if (!account?.address || !account?.password) return json({ ok: false, error: "not_connected" }, 409);
    if (!test && !account.tested_at) return json({ ok: false, error: "test_required" }, 409);

    transport = nodemailer.createTransport({
      host: Deno.env.get("STUB_SMTP_HOST") || "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: account.address, pass: account.password },
      pool: true,
      maxConnections: 1,
      connectionTimeout: 12_000,
      greetingTimeout: 12_000,
      socketTimeout: 20_000,
    });
    // Connect and sign in before reserving anything: a wrong password marks nobody.
    try {
      await transport.verify();
    } catch (e) {
      const failure = mailFailure(e);
      console.error("[send_pay_stubs] sign-in:", failure.code);
      return json({ ok: false, error: failure.code === "auth" ? "auth" : "connection" }, 502);
    }

    const employer = stubEmployerFromSettings(settings);
    const pdf = (talon: unknown, options = {}) => buildStubPdf(PDFLib, talon, employer, options);

    if (test) {
      const to = auth.user.email;
      if (!to) return json({ ok: false, error: "no_email" }, 409);
      const talon = sampleTalon();
      const content = await pdf(talon, { note: "ENVOI TEST — talon inventé, aucune valeur." });
      try {
        await transport.sendMail({
          ...stubMessage(talon.header, { from: account.address, test: true }),
          to,
          attachments: [{ filename: stubFileName(talon.header), content, contentType: "application/pdf" }],
        });
      } catch (e) {
        return json({ ok: false, error: mailFailure(e).code }, 502);
      }
      const { error } = await admin.rpc("stub_email_tested", { p_address: account.address });
      if (error) throw error;
      return json({ ok: true, sent_to: to });
    }

    const results = await sendStubs(userIds, {
      from: account.address,
      claim: async (userId: string) => {
        const { data, error } = await admin.rpc("claim_stub_email", {
          p_user_id: userId, p_period_end: body.period_end, p_actor: auth.user.id, p_resend: body?.resend === true,
        });
        return error ? { skipped: "error" } : data;
      },
      finish: async (id: string, status: string, code: string | null) => {
        const { error } = await admin.rpc("finish_stub_email", { p_id: id, p_status: status, p_error: code });
        if (error) throw error;
      },
      pdf,
      mail: (message: unknown) => transport.sendMail(message),
    });
    return json({ ok: true, results });
  } catch (e) {
    console.error("[send_pay_stubs] unexpected:", e instanceof Error ? e.message : (e as { message?: string })?.message);
    return json({ ok: false, error: "server" }, 500);
  } finally {
    transport?.close();
  }
});
