// The end-of-shift steps that must come back after the employee leaves the app (V2.4.400, demande du 2026-12-14 :
// « si on part et revient, ça doit rester »). A phone often reloads the app when the employee goes to take a
// screenshot, which used to lose the step on screen:
//   "evidence"  the overtime proof was asked; the job is not saved yet (it is saved with its proof). The form's local
//               draft brings the fields back; this record brings the return values and the « last OT » answer.
//   "endOfDay"  the job is saved; the end-of-shift inventory, the month-end inventory or « submit the day » was on
//               screen. Coming back runs the same steps again from what the database holds.
// Kept on the device for the employee (localStorage), 24 h at most. Never blocks: a broken value means nothing to resume.
export const SHIFT_FLOW_KEY = "sparklog.shiftFlow";
export const SHIFT_FLOW_MAX_AGE_MS = 24 * 3600 * 1000;
export const SHIFT_FLOW_KINDS = ["evidence", "endOfDay"];

function flowStorage(storage) {
  if (storage !== undefined) return storage;
  try { return typeof window !== "undefined" ? window.localStorage || null : null; } catch { return null; }
}

function keyFor(userId) {
  return `${SHIFT_FLOW_KEY}.${userId}`;
}

// Which record a step on screen leaves behind: null = the step leaves nothing (questions before the save, or a
// finished flow).
export function shiftFlowRecord(step, { date, editId = null, pendingReturn = null, endShift = false, endShiftDate = null } = {}) {
  if (step === "evidence") {
    if (!pendingReturn || !date) return null;
    return {
      kind: "evidence",
      date,
      editId: editId || null,
      endShift: Boolean(endShift),
      endShiftDate: endShiftDate || null,
      pendingReturn: {
        minutes: Number(pendingReturn.minutes) || 0,
        km: Number(pendingReturn.km) || 0,
        mode: pendingReturn.mode === "submit" ? "submit" : "draft",
      },
    };
  }
  if (step === "inventory" || step === "monthEnd" || step === "dayDone") {
    return endShiftDate ? { kind: "endOfDay", date: endShiftDate } : null;
  }
  return null;
}

// Steps that end the flow: nothing to bring back after them.
export function endsShiftFlow(step) {
  return step === "daySubmitted" || step === "evidenceLater" || step === "success";
}

export function saveShiftFlow(userId, record, { storage, now = Date.now() } = {}) {
  const store = flowStorage(storage);
  if (!store || !userId || !record) return;
  try { store.setItem(keyFor(userId), JSON.stringify({ ...record, at: now })); } catch { /* storage full or blocked */ }
}

export function clearShiftFlow(userId, { storage } = {}) {
  const store = flowStorage(storage);
  if (!store || !userId) return;
  try { store.removeItem(keyFor(userId)); } catch { /* blocked */ }
}

export function readShiftFlow(userId, { storage, now = Date.now() } = {}) {
  const store = flowStorage(storage);
  if (!store || !userId) return null;
  let record;
  try { record = JSON.parse(store.getItem(keyFor(userId)) || "null"); } catch { return null; }
  if (!record || typeof record !== "object" || !SHIFT_FLOW_KINDS.includes(record.kind)) return null;
  if (!(Number(record.at) > now - SHIFT_FLOW_MAX_AGE_MS) || !/^\d{4}-\d{2}-\d{2}$/.test(String(record.date || ""))) return null;
  if (record.kind === "evidence" && !record.pendingReturn) return null;
  return record;
}
