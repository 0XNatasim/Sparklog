import { describe, expect, it } from "vitest";
import { canResumeShiftFlow, fieldsKey, clearShiftFlow, endsShiftFlow, readShiftFlow, saveShiftFlow, shiftFlowRecord, SHIFT_FLOW_MAX_AGE_MS } from "./shift-flow-resume";

const memory = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k), data };
};

describe("shift-flow-resume", () => {
  it("keeps the proof step with the answers given before it", () => {
    const record = shiftFlowRecord("evidence", { date: "2026-12-14", editId: "j1", pendingReturn: { minutes: "30", km: 5, mode: "submit" }, endShift: true, endShiftDate: "2026-12-14" });
    expect(record).toEqual({ kind: "evidence", date: "2026-12-14", editId: "j1", fields: "2026-12-14|||", endShift: true, endShiftDate: "2026-12-14", pendingReturn: { minutes: 30, km: 5, mode: "submit" } });
    expect(shiftFlowRecord("evidence", { date: "2026-12-14" })).toBe(null);
  });

  it("keeps the steps after the save as the day to finish", () => {
    for (const step of ["inventory", "monthEnd", "dayDone"]) {
      expect(shiftFlowRecord(step, { endShiftDate: "2026-12-14" })).toEqual({ kind: "endOfDay", date: "2026-12-14" });
    }
    for (const step of ["closed", "last", "ask", "time", "km", "success"]) expect(shiftFlowRecord(step, { endShiftDate: "2026-12-14" })).toBe(null);
    expect(endsShiftFlow("daySubmitted")).toBe(true);
    expect(endsShiftFlow("evidenceLater")).toBe(true);
    expect(endsShiftFlow("inventory")).toBe(false);
  });

  it("reads back the record of the same employee for 24 hours, then forgets it", () => {
    const storage = memory();
    const now = Date.UTC(2026, 11, 14, 12);
    saveShiftFlow("u1", { kind: "endOfDay", date: "2026-12-14" }, { storage, now });
    expect(readShiftFlow("u1", { storage, now })).toMatchObject({ kind: "endOfDay", date: "2026-12-14" });
    expect(readShiftFlow("u2", { storage, now })).toBe(null);
    expect(readShiftFlow("u1", { storage, now: now + SHIFT_FLOW_MAX_AGE_MS + 1 })).toBe(null);
    clearShiftFlow("u1", { storage });
    expect(readShiftFlow("u1", { storage, now })).toBe(null);
  });

  it("ignores a damaged or unknown value", () => {
    const storage = memory();
    storage.setItem("sparklog.shiftFlow.u1", "{pas du json");
    expect(readShiftFlow("u1", { storage })).toBe(null);
    storage.setItem("sparklog.shiftFlow.u1", JSON.stringify({ kind: "autre", date: "2026-12-14", at: Date.now() }));
    expect(readShiftFlow("u1", { storage })).toBe(null);
    storage.setItem("sparklog.shiftFlow.u1", JSON.stringify({ kind: "evidence", date: "2026-12-14", at: Date.now() }));
    expect(readShiftFlow("u1", { storage })).toBe(null);
    expect(readShiftFlow("u1", { storage: null })).toBe(null);
  });

  it("brings a step back only on its own day, and the proof only over the same entry", () => {
    const fields = { ot: "200451", depart: "07:00:00", fin: "17:30" };
    const proof = shiftFlowRecord("evidence", { date: "2026-12-15", pendingReturn: { minutes: 0, km: 0 }, fields });
    expect(proof.fields).toBe(fieldsKey({ date: "2026-12-15", ...fields }));
    const same = { date: "2026-12-15", ot: "200451", depart: "07:00", fin: "17:30" };
    expect(canResumeShiftFlow(proof, { today: "2026-12-15", fields: same })).toBe(true);
    // The next day: the day is closed, nothing comes back (constat du 2026-12-15).
    expect(canResumeShiftFlow(proof, { today: "2026-12-16", fields: same })).toBe(false);
    // Another draft, or no draft at all.
    expect(canResumeShiftFlow(proof, { today: "2026-12-15", fields: { ...same, ot: "200452" } })).toBe(false);
    expect(canResumeShiftFlow(proof, { today: "2026-12-15", fields: { date: "2026-12-15" } })).toBe(false);
    // A record kept before V2.4.418 has no entry: the day of the draft decides.
    const { fields: _drop, ...older } = proof;
    expect(canResumeShiftFlow(older, { today: "2026-12-15", fields: same })).toBe(true);
    expect(canResumeShiftFlow(older, { today: "2026-12-15", fields: { ...same, date: "2026-12-14" } })).toBe(false);
    // A saved job opened from History, and the steps after the save: the day decides.
    const edit = shiftFlowRecord("evidence", { date: "2026-12-15", editId: "j1", pendingReturn: { minutes: 0, km: 0 } });
    expect(canResumeShiftFlow(edit, { today: "2026-12-15" })).toBe(true);
    expect(canResumeShiftFlow({ kind: "endOfDay", date: "2026-12-15" }, { today: "2026-12-15" })).toBe(true);
    expect(canResumeShiftFlow({ kind: "endOfDay", date: "2026-12-14" }, { today: "2026-12-15" })).toBe(false);
  });
});
