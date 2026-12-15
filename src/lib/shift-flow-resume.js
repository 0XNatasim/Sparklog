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
export function shiftFlowRecord(step, { date, editId = null, pendingReturn = null, endShift = false, endShiftDate = null, fields = null } = {}) {
  if (step === "evidence") {
    if (!pendingReturn || !date) return null;
    return {
      kind: "evidence",
      date,
      editId: editId || null,
      // The entry the proof was asked for (V2.4.418): only that entry brings the step back, never another draft.
      fields: fieldsKey({ date, ...(fields || {}) }),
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

// Day, OT, Départ and Fin of an entry, as one text (times cut to HH:mm).
export function fieldsKey({ date, ot, depart, fin } = {}) {
  const time = (v) => String(v || "").slice(0, 5);
  return [date || "", String(ot || "").trim(), time(depart), time(fin)].join("|");
}

// Whether a kept step may open again (V2.4.418, constat du 2026-12-15 : un employé qui ouvrait le formulaire sans avoir
// rien entré recevait la demande de preuve, au-dessus du brouillon d'un jour déjà fermé). Only on the day the step was
// left (a past day is closed to entries: the employee saves it again, or submits it from History), and for a new entry
// only over the same restored draft (same day, OT, Départ and Fin).
export function canResumeShiftFlow(record, { today, editId = null, fields = null } = {}) {
  if (!record || !today || record.date !== today) return false;
  if (record.kind !== "evidence" || record.editId || editId) return true;
  if (!fields) return false;
  if (record.fields) return record.fields === fieldsKey(fields);
  return (fields.date || "") === record.date;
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
