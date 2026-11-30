import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { radioTrace, replayRadioTrace } from "./overtime-form";
import { accuracyByDay, buildOcrRows, canCorrect, canRequeue, readingAccuracy } from "./ocr-readings";
import cases from "./ocr-cases.json";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
const { correctProofReading } = await import("./overtime-proofs");

const sql = readFileSync(new URL("../../supabase/migrations/20261130120000_0169_ocr_reading_log.sql", import.meta.url), "utf8");
const fn = readFileSync(new URL("../../supabase/functions/process_overtime_evidence/index.ts", import.meta.url), "utf8");

// Every case in ocr-cases.json is a reading that once went wrong, kept as what the reader saw (no picture, no personal text).
// To add one: copy the trace of a corrected reading from overtime_reading_log (lines, circles) and the minutes a manager corrected.
describe("reading cases replayed offline", () => {
  for (const entry of cases) {
    it(entry.name, () => {
      expect(replayRadioTrace(entry)).toEqual(entry.expected);
    });
  }
});

describe("radioTrace keeps only what the reading needs", () => {
  const raw = [
    { text: "Jean Tremblay", top: 10, height: 20 },
    { text: "OT-270185", top: 60, height: 20 },
    { text: "2. Durée réelle du temps supplémentaire (Minutes)", top: 100, height: 30 },
    { text: "60 minutes = 1h, 75 minutes = 1h15", top: 140, height: 20 },
    { text: "O 30", top: 200, height: 30 },
    { text: "• 45", top: 260, height: 30 },
    { text: "Un commentaire personnel écrit par la personne", top: 400, height: 30 },
  ];
  it("drops every line that is not a choice or a form heading", () => {
    const trace = radioTrace(raw, [{ x: 50.4, y: 260.6, size: 20 }]);
    const texts = trace.lines.map((line) => line.text);
    expect(texts).toHaveLength(5); // heading, hint, two choices, and the word « commentaire » alone (not the rest of that line)
    expect(texts).toContain("commentaire");
    expect(texts.join("|")).not.toMatch(/Tremblay|270185|personnel|écrit par/);
    expect(trace.circles).toEqual([[50, 261, null, 20]]);
  });
  it("replays to the same answer as the live reading", () => {
    const circles = [{ x: 50, y: 262, size: 20 }];
    const trace = radioTrace(
      [...raw, { text: "• 60", top: 320, height: 30 }, { text: "O 75", top: 380, height: 30 }],
      circles,
    );
    expect(replayRadioTrace(trace)).toEqual({ clientMinutes: 45, returnMinutes: null });
  });
  it("is empty-safe", () => {
    expect(radioTrace(null, null)).toEqual({ lines: [], circles: [] });
    expect(replayRadioTrace({})).toEqual({ clientMinutes: null, returnMinutes: null });
  });
});

describe("OCR rows and the reading log", () => {
  const proof = (extra) => ({ id: "p1", job_id: "j1", user_id: "u1", job_date: "2026-11-27", storage_path: "u1/p1.jpg", ocr_status: "processed", form_kind: "new", proof_read_at: "2026-11-27T20:00:00Z", proof_client_minutes: 30, proof_return_minutes: null, ...extra });
  const logs = (entry) => new Map([["p1", { evidence_id: "p1", ...entry }]]);

  it("marks a corrected proof, keeps what the reader said, and does not offer to read it again", () => {
    const [row] = buildOcrRows([proof({ proof_client_minutes: 15 })], [], new Map(), logs({ read_client: 30, read_return: null, corrected_client: 15, corrected_return: null, corrected_at: "2026-11-28T10:00:00Z" }));
    expect(row).toMatchObject({ corrected: true, logged: true, machine: { client: 30, return: null } });
    expect(canRequeue(row)).toBe(false);
  });
  it("a proof without a log row is not followed", () => {
    const [row] = buildOcrRows([proof()], [], new Map());
    expect(row).toMatchObject({ corrected: false, logged: false, machine: null });
    expect(canRequeue(row)).toBe(true);
  });
  it("counts the readings followed, corrected, and really different", () => {
    const rows = [
      { logged: true, corrected: true, machine: { client: 30, return: null }, found: { clientMinutes: 15, returnMinutes: null } },
      { logged: true, corrected: true, machine: { client: 45, return: 0 }, found: { clientMinutes: 45, returnMinutes: 0 } },
      { logged: true, corrected: false, machine: { client: 45, return: 0 }, found: { clientMinutes: 45, returnMinutes: 0 } },
      { logged: false, corrected: false, machine: null, found: {} },
    ];
    expect(readingAccuracy(rows)).toEqual({ logged: 3, corrected: 2, fixed: 1, percent: 67 });
    expect(readingAccuracy([])).toMatchObject({ logged: 0, percent: null });
  });
  it("gives the exact share day by day, on the day of the reading in Montréal, most recent first", () => {
    const row = (readAt, fixed) => ({ logged: true, corrected: fixed, readAt, machine: { client: 30, return: null }, found: { clientMinutes: fixed ? 15 : 30, returnMinutes: null } });
    const rows = [
      row("2026-11-30T14:00:00Z", false), row("2026-11-30T15:00:00Z", true), // 30 nov: 1 of 2 changed
      row("2026-12-01T03:30:00Z", false), // 03:30 UTC = 22:30 on 30 nov in Montréal
      row("2026-11-29T15:00:00Z", false),
      { logged: false, corrected: false, readAt: "2026-11-30T15:00:00Z", machine: null, found: {} }, // not followed: ignored
    ];
    expect(accuracyByDay(rows)).toEqual([
      { date: "2026-11-30", logged: 3, corrected: 1, fixed: 1, percent: 67 },
      { date: "2026-11-29", logged: 1, corrected: 0, fixed: 0, percent: 100 },
    ]);
  });
  it("only a reading of the overtime form can be corrected", () => {
    for (const ocrStatus of ["processed", "needs_review", "failed"]) expect(canCorrect({ ocrStatus })).toBe(true);
    for (const ocrStatus of ["pending", "sms", "wrong_document", ""]) expect(canCorrect({ ocrStatus })).toBe(false);
  });
});

describe("correctProofReading", () => {
  it("calls the function with the minutes the manager typed (null = not on this capture)", async () => {
    const calls = [];
    const client = { rpc: async (name, args) => { calls.push([name, args]); return { error: null }; } };
    await correctProofReading(client, "p1", { clientMinutes: 15, returnMinutes: null });
    expect(calls).toEqual([["correct_proof_reading", { p_evidence_id: "p1", p_client: 15, p_return: null }]]);
  });
  it("throws when the database refuses", async () => {
    const client = { rpc: async () => ({ error: { message: "manager_role_required" } }) };
    await expect(correctProofReading(client, "p1", {})).rejects.toBeTruthy();
  });
});

describe("migration 0169 and the Edge function", () => {
  it("the log has no write right for the browser and only managers read it", () => {
    expect(sql).toMatch(/revoke all on public\.overtime_reading_log from public, anon, authenticated/);
    expect(sql).toMatch(/grant select on public\.overtime_reading_log to authenticated/);
    expect(sql).not.toMatch(/grant (insert|update|delete)[^;]*overtime_reading_log/i);
    expect(sql).toMatch(/using \(public\.get_my_role\(\) = 'manager'\)/);
  });
  it("the correction is manager only, bounded, audited, and refuses a proof that is not a reading of the form", () => {
    expect(sql).toMatch(/public\.get_my_role\(\) is distinct from 'manager'/);
    expect(sql).toMatch(/manager_role_required/);
    expect(sql).toMatch(/invalid_minutes/);
    expect(sql).toMatch(/ocr_status not in \('processed', 'needs_review', 'failed'\)/);
    expect(sql).toMatch(/proof_not_correctable/);
    expect(sql).toMatch(/'proof_reading_corrected'/);
    expect(sql).toMatch(/revoke all on function public\.correct_proof_reading\(uuid, integer, integer\) from public, anon/);
  });
  it("keeps what the reader had said when a proof read before the log is corrected", () => {
    expect(sql).toMatch(/values \(proof\.id, proof\.form_kind, proof\.proof_client_minutes, proof\.proof_return_minutes/);
    expect(sql).toMatch(/on conflict \(evidence_id\) do update/);
  });
  it("the function logs the new form's readings and never overwrites a corrected proof", () => {
    expect(fn).toMatch(/radioTrace\(lines, circles\)/);
    expect(fn).toMatch(/from\("overtime_reading_log"\)\.upsert/);
    expect(fn).toMatch(/if \(logged\?\.corrected_at\) return;/);
    // the early return comes before the proof is written
    expect(fn.indexOf("logged?.corrected_at")).toBeLessThan(fn.indexOf('.update({\n        ocr_text: null'));
  });
});
