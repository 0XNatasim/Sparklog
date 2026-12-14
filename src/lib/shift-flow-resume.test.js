import { describe, expect, it } from "vitest";
import { clearShiftFlow, endsShiftFlow, readShiftFlow, saveShiftFlow, shiftFlowRecord, SHIFT_FLOW_MAX_AGE_MS } from "./shift-flow-resume";

const memory = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k), data };
};

describe("shift-flow-resume", () => {
  it("keeps the proof step with the answers given before it", () => {
    const record = shiftFlowRecord("evidence", { date: "2026-12-14", editId: "j1", pendingReturn: { minutes: "30", km: 5, mode: "submit" }, endShift: true, endShiftDate: "2026-12-14" });
    expect(record).toEqual({ kind: "evidence", date: "2026-12-14", editId: "j1", endShift: true, endShiftDate: "2026-12-14", pendingReturn: { minutes: 30, km: 5, mode: "submit" } });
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
});
