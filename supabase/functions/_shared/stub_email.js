// What send_pay_stubs sends and how it reports it. Plain JS, tested by src/lib/stub-email-server.test.js.
import { chequeDate, EMPLOYER } from "./stub_pdf.js";

export const MAX_PER_CALL = 10;
// Leave time to answer before the browser's own limit (75 s, src/lib/bounded-fetch.js).
export const CALL_BUDGET_MS = 40_000;

const oneLine = (v) => String(v ?? "").replace(/[\r\n\t]+/g, " ").trim();

export function stubFileName(h = {}) {
  return `Talon-de-paie_${String(h.periodEnd || "").replace(/[^0-9-]/g, "") || "semaine"}.pdf`;
}

// No amount in the message itself: the figures are only in the attachment.
export function stubMessage(h = {}, { name = "", from, test = false } = {}) {
  const period = `du ${h.periodStart || "—"} au ${h.periodEnd || "—"}`;
  const text = [
    test ? "Ceci est un envoi test de Sparklog. Le talon joint est inventé." : `Bonjour ${oneLine(name)},`,
    "",
    `Voici ton talon de paie pour la période ${period}${h.date ? ` (paie du ${chequeDate(h.date)})` : ""}. Il est joint en PDF.`,
    "",
    "Si quelque chose ne semble pas correct, réponds à ce courriel.",
    "",
    EMPLOYER,
  ].join("\n");
  return { from: { name: EMPLOYER, address: from }, subject: `${test ? "[TEST] " : ""}Talon de paie ${period}`, text };
}

// An invented talon for the test email: nobody's pay.
export function sampleTalon() {
  return {
    header: {
      source: "calcul", sommaireVersion: 2, employeeNumber: "000", name: "Personne Exemple", ref: "D0000-0000", date: "2027-01-07",
      periodStart: "2026-12-27", periodEnd: "2027-01-02", week: "1", gains: "1,000.00", retenues: "250.00", paieNette: "750.00",
    },
    transactions: [{ description: "Salaire régulier fixe", unite: 40, taux: 25, montant: 1000 }],
    sommaire: [
      { key: "regularEarnings", description: "Salaire régulier", periode: 1000, cumulatif: 1000 },
      { key: "hoursYtd", description: "Heures", periode: 40, cumulatif: 40 },
      { key: "quebecTax", description: "Impôt Québec", periode: 130, cumulatif: 130 },
      { key: "federalTax", description: "Impôt Fédéral", periode: 120, cumulatif: 120 },
    ],
  };
}

// A mail error → { status, code, stop }. The server answered « no » (a reply code): nothing left, "failed". Anything else
// may have been delivered before the line dropped: "unknown", never sent again without the owner asking.
export function mailFailure(error) {
  const reply = Number(error?.responseCode) || 0;
  const text = `${error?.response || ""} ${error?.message || ""}`;
  if (error?.code === "EAUTH" || reply === 534 || reply === 535) return { status: "failed", code: "auth", stop: true };
  if (/5\.4\.5|4\.7\.28|sending limit|rate limit/i.test(text)) return { status: "failed", code: "quota", stop: true };
  if (error?.code === "EENVELOPE" || /^5\.1\.|\b5\.1\.[0-9]/.test(text)) return { status: "failed", code: "address", stop: false };
  if (reply) return { status: "failed", code: "refused", stop: reply === 421 };
  return { status: "unknown", code: "connection", stop: true };
}

// Send the talons of `userIds` one after the other. deps: { claim(userId), finish(id, status, code), pdf(talon),
// mail(message), now() }. Returns [{ user_id, status, code }]: sent · failed · unknown · skipped · not_tried.
export async function sendStubs(userIds, { from, claim, finish, pdf, mail, now = Date.now }) {
  const results = [];
  const started = now();
  let stopped = "";
  for (const user_id of userIds) {
    if (stopped || now() - started > CALL_BUDGET_MS) {
      results.push({ user_id, status: "not_tried", code: stopped || "time" });
      continue;
    }
    const job = await claim(user_id);
    if (job.skipped) { results.push({ user_id, status: "skipped", code: job.skipped }); continue; }
    let outcome;
    let attachment = null;
    try {
      attachment = await pdf(job.talon);
    } catch {
      outcome = { status: "failed", code: "pdf", stop: false };
    }
    if (attachment) {
      try {
        const h = job.talon.header || {};
        await mail({
          ...stubMessage(h, { name: job.name, from }),
          to: job.email,
          attachments: [{ filename: stubFileName(h), content: attachment, contentType: "application/pdf" }],
        });
        outcome = { status: "sent", code: null, stop: false };
      } catch (e) {
        outcome = mailFailure(e);
      }
    }
    if (outcome.stop) stopped = outcome.code;
    // A result that cannot be saved leaves the row « sending », which the screen shows as uncertain after 3 minutes.
    try { await finish(job.id, outcome.status, outcome.code); } catch (e) { console.error("[send_pay_stubs] finish:", e?.message || e); }
    results.push({ user_id, status: outcome.status, code: outcome.code });
  }
  return results;
}
