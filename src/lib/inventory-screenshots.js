// End-of-shift Field Service inventory: one to three screenshots per employee per work day,
// as many as the phone needs to show the whole list (what counts is the list's line count).
// Keep INVENTORY_REQUIRED_FROM in sync with the 0071 migration (the database enforces it).
export const INVENTORY_SLOTS = [1, 2, 3];
// After the list, the employee is asked whether Field Service shows « Produits défectueux »; if so,
// a picture of that section goes in slot 4 (0097). Only rows under that title are counted there.
export const DEFECTIVE_SLOT = 4;
// When the reading finds a line it could not read (quantity cut off) or misses lines of the app's own
// total, the employee sends one more list screenshot showing them: the « complément », slot 5 (0117).
export const COMPLEMENT_SLOT = 5;
export const INVENTORY_PHOTO_SLOTS = [...INVENTORY_SLOTS, DEFECTIVE_SLOT, COMPLEMENT_SLOT];
export const INVENTORY_BUCKET = "inventory-screenshots";
export const INVENTORY_REQUIRED_FROM = "2026-10-08";

export function inventoryRequiredFor(jobDate, { officeEmployee = false } = {}) {
  return !officeEmployee && Boolean(jobDate) && String(jobDate) >= INVENTORY_REQUIRED_FROM;
}

export function inventoryStoragePath(userId, jobDate, slot, objectId) {
  return `${userId}/${jobDate}/inventory-${slot}-${objectId}.jpg`;
}

// The day can be submitted once at least one inventory screenshot is saved (the 0092 gate, slots
// 1 to 3 since 0097: the defective-products picture alone does not count).
export function inventoryCaptured(rows) {
  return (rows || []).some((row) => INVENTORY_SLOTS.includes(Number(row.slot)));
}

export function defectiveCaptured(rows) {
  return (rows || []).some((row) => Number(row.slot) === DEFECTIVE_SLOT);
}

// End-of-shift inventory step: « Continuer » needs at least one list screenshot and an answer to
// « Produits défectueux ? » — « Non », or « Oui » with the defective-products picture sent.
export function inventoryStepComplete(rows, defectiveAnswer) {
  if (!inventoryCaptured(rows)) return false;
  if (defectiveAnswer === "no") return true;
  return defectiveAnswer === "yes" && defectiveCaptured(rows);
}

// The « Produits défectueux ? » answer of a day, kept on the device (V2.4.400). « Oui » leaves the
// slot-4 picture in the database; « Non » leaves nothing there, so it is remembered here: leaving the
// app and coming back (the phone may reload it) must not skip the question. Kept 30 days.
export const DEFECTIVE_ANSWER_KEY = "sparklog.inventoryDefective";
const DEFECTIVE_ANSWER_DAYS = 30;

function answerStorage(storage) {
  if (storage !== undefined) return storage;
  try { return typeof window !== "undefined" ? window.localStorage || null : null; } catch { return null; }
}

function readAnswers(store) {
  try {
    const parsed = JSON.parse(store?.getItem(DEFECTIVE_ANSWER_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function readDefectiveAnswer(userId, jobDate, storage) {
  const store = answerStorage(storage);
  if (!store || !userId || !jobDate) return null;
  const entry = readAnswers(store)[`${userId}|${jobDate}`];
  return entry?.answer === "yes" || entry?.answer === "no" ? entry.answer : null;
}

export function saveDefectiveAnswer(userId, jobDate, answer, { storage, now = Date.now() } = {}) {
  const store = answerStorage(storage);
  if (!store || !userId || !jobDate) return;
  const answers = readAnswers(store);
  const limit = now - DEFECTIVE_ANSWER_DAYS * 86400000;
  for (const [key, entry] of Object.entries(answers)) {
    if (!(Number(entry?.at) >= limit)) delete answers[key];
  }
  const key = `${userId}|${jobDate}`;
  if (answer === "yes" || answer === "no") answers[key] = { answer, at: now };
  else delete answers[key];
  try { store.setItem(DEFECTIVE_ANSWER_KEY, JSON.stringify(answers)); } catch { /* storage full or blocked */ }
}

// The day's inventory is done for submitting: a list screenshot, and the defective question answered
// (a slot-4 picture, or « Non » remembered on this device).
export function inventoryDayAnswered(rows, savedAnswer) {
  if (!inventoryCaptured(rows)) return false;
  return defectiveCaptured(rows) || savedAnswer === "no";
}

// What the reading still asks of the employee before « Continuer » (0117):
//   "wait"     the screenshots are being read (released when the polling gives up: `timedOut`);
//   "retake"   lines unreadable or missing (or nothing read at all), and no complément screenshot yet;
//   "override" still incomplete after the complément — or the complément could not be sent
//              (`complementTried`): « Continuer quand même » (the manager checks the photos);
//   null       nothing to do (complete, or no total to compare with, or no reading available).
// The employee is never held for good: a failed upload or a slow reading always lets them go on.
export function inventoryReadingBlock(reading, rows, { complementTried = false } = {}) {
  if (!reading) return null;
  if (reading.state === "reading") return reading.timedOut ? null : "wait";
  // Nothing readable at all ("photos": every list screenshot failed to be read) is a problem too (V2.4.215).
  const problem = (reading.unreadable?.length || 0) > 0 || (reading.missing || 0) > 0 || reading.state === "photos";
  if (!problem) return null;
  return complementTried || (rows || []).some((row) => Number(row.slot) === COMPLEMENT_SLOT) ? "override" : "retake";
}

// Lines of the employee's previous complete list that today's reading does not have: the probable
// names of lines that were not read at all (the code was never seen). Indicative only.
export function probableMissingLines(todayItems, previousItems) {
  const today = new Set((todayItems || []).map((item) => item.code));
  return (previousItems || []).filter((item) => !today.has(item.code));
}

export function missingInventorySlots(rows) {
  const present = new Set((rows || []).map((row) => Number(row.slot)));
  return INVENTORY_SLOTS.filter((slot) => !present.has(slot));
}

// Badge shown beside each day of the employee's History: "done" (inventory sent), "missing"
// (a required day without any capture), or null (nothing to show: option off, or a day from
// before the rollout with no captures).
export function inventoryDayBadge(jobDate, captureCount, enabled) {
  if (captureCount > 0) return "done";
  if (!enabled) return null;
  return inventoryRequiredFor(jobDate) ? "missing" : null;
}

// Several screenshots picked at once: oldest first (screenshots are taken top to bottom of the
// list; equal or unknown times keep the picker's order). A full set (3 or more files) fills slots
// 1 to 3 in that order, replacing what was there; fewer files fill the missing slots in order.
// Files beyond the available slots are returned in `extra`, never guessed into a filled slot.
export function planInventoryUploads(files, rows) {
  const ordered = [...(files || [])]
    .map((file, index) => ({ file, index }))
    .sort((a, b) => (Number(a.file?.lastModified) || 0) - (Number(b.file?.lastModified) || 0) || a.index - b.index)
    .map(({ file }) => file);
  const targets = ordered.length >= INVENTORY_SLOTS.length ? INVENTORY_SLOTS : missingInventorySlots(rows);
  const uploads = targets.slice(0, ordered.length).map((slot, index) => ({ slot, file: ordered[index] }));
  return { uploads, extra: ordered.length - uploads.length };
}

// People a manager can ask to send the inventory (Inventaire › « Qui fait l'inventaire ») : active
// accounts that work in the field (not office « admin » employees, who never get the step), by name.
export function inventoryCandidates(people) {
  return (people || [])
    .filter((p) => p && !p.is_paused && p.role !== "admin")
    .sort((a, b) => String(a.full_name || a.email || "").localeCompare(String(b.full_name || b.email || ""), "fr-CA"));
}
