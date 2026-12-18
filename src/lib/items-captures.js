// Items captures kept 30 days (0182, V2.4.404, decision of the owner of 2026-12-14): the « Items » / « Inspections et
// appareils » screenshot of a job, so managers can look at it beside the installed products and download it. Only this
// capture is kept (never the Bilan). Private bucket « items-captures », path <user>/<job>/<uuid>.jpg.
import { compressImage } from "@/lib/ocr";
import { buildZip } from "@/lib/zip-store";
import { withTimeout } from "@/lib/utils";

export const ITEMS_CAPTURES_BUCKET = "items-captures";
export const ITEMS_CAPTURE_DAYS = 30;
// A list of products is tall and its counters are small: kept as large as the month-end form screenshots.
const PICTURE_EDGE = 2400;
const PICTURE_QUALITY = 0.8;
const CHUNK = 200;

const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));

export function itemsCapturePath(userId, jobId, id = crypto.randomUUID()) {
  if (!isUuid(userId) || !isUuid(jobId)) throw new Error("items_capture_bad_path");
  return `${userId}/${jobId}/${id}.jpg`;
}

// Sends the capture then records it; if the record fails the object just sent is removed, so nothing is left behind.
export async function uploadItemsCapture(client, { userId, jobId }, file) {
  const path = itemsCapturePath(userId, jobId);
  const blob = await compressImage(file, PICTURE_EDGE, PICTURE_QUALITY);
  if (!blob || !(blob.size > 0)) throw new Error("items_capture_unreadable");
  const { error: uploadError } = await withTimeout(client.storage.from(ITEMS_CAPTURES_BUCKET)
    .upload(path, blob, { contentType: "image/jpeg", upsert: false }), 60000);
  if (uploadError) throw uploadError;
  const { data, error } = await withTimeout(client.rpc("save_job_items_capture", { p_job_id: jobId, p_path: path, p_size: blob.size }), 12000)
    .catch((failure) => ({ data: null, error: failure }));
  if (error) {
    await client.storage.from(ITEMS_CAPTURES_BUCKET).remove([path]).catch(() => undefined);
    throw error;
  }
  return { id: data, path };
}

// The newest kept capture of each job: Map(jobId → { path, createdAt, expiresAt }). A missing table (before 0182) = none.
export async function fetchItemsCaptures(client, jobIds) {
  const ids = [...new Set((jobIds || []).filter(Boolean))];
  const byJob = new Map();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await client.from("job_items_captures")
      .select("job_id, storage_path, created_at, expires_at")
      .in("job_id", ids.slice(i, i + CHUNK))
      .is("purged_at", null)
      .order("created_at", { ascending: false });
    if (error) {
      if (error.code === "42P01" || /job_items_captures/.test(error.message || "")) return new Map();
      throw error;
    }
    for (const row of data || []) {
      if (!row.storage_path || byJob.has(row.job_id)) continue;
      byJob.set(row.job_id, { path: row.storage_path, createdAt: row.created_at, expiresAt: row.expires_at });
    }
  }
  return byJob;
}

export async function itemsCaptureUrl(client, path) {
  const { data, error } = await client.storage.from(ITEMS_CAPTURES_BUCKET).createSignedUrl(path, 600);
  if (error) throw error;
  return data?.signedUrl || "";
}

const cleanPart = (text, fallback) => (String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 _-]/g, " ")
  .replace(/\s+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || fallback);

// ZIP names: <date>/<person>_OT-<ot>.jpg; the same name twice gets « _2 », « _3 ».
export function itemsCaptureZipNames(entries) {
  const used = new Map();
  return entries.map((entry) => {
    const ot = cleanPart(entry.ot, "");
    const base = `${cleanPart(entry.date, "date")}/${cleanPart(entry.person, "employe")}${ot ? `_OT-${ot}` : ""}`;
    const count = (used.get(base) || 0) + 1;
    used.set(base, count);
    return count === 1 ? `${base}.jpg` : `${base}_${count}.jpg`;
  });
}

export function itemsCaptureZipName(weekStart, weekEnd) {
  return `captures Items ${weekStart} au ${weekEnd}.zip`;
}

// Downloads the given captures ({ path, date, person, ot }) into one ZIP. A picture that cannot be read is skipped and
// counted. `save` receives the ZIP bytes (none when nothing was read).
export async function downloadItemsCapturesZip(client, entries, { save, onProgress } = {}) {
  const names = itemsCaptureZipNames(entries);
  const files = [];
  let skipped = 0;
  for (let i = 0; i < entries.length; i += 1) {
    onProgress?.(i, entries.length);
    try {
      const { data, error } = await withTimeout(client.storage.from(ITEMS_CAPTURES_BUCKET).download(entries[i].path), 20000);
      if (error || !data) throw error || new Error("empty");
      files.push({ name: names[i], data: new Uint8Array(await data.arrayBuffer()) });
    } catch {
      skipped += 1;
    }
  }
  if (files.length) save?.(buildZip(files));
  return { saved: files.length, skipped };
}
