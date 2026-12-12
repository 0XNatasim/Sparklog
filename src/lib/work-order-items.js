// Pure parser for the « Items » tab of a Field Service work order (no browser or network
// dependency). Each product is a blue bar « fait/prévu  Nom du produit » (« 7/7 Thermostat
// plinthe et convecteur 4000W »). The screen shows no equipment code, so the name is matched to
// a code of the inventory list (EQUIPMENT_NAMES) through ITEM_ALIASES; an unknown name keeps
// `code: null` and is never guessed.
import { canonicalEquipmentName } from "./equipment-names";

// Names shown on the Items tab → code of the inventory list. The two lists name some products
// differently: to confirm with the owner before trusting a count.
export const ITEM_ALIASES = Object.freeze({
  "passerelle hilo": "EQ000017",
  "sonde pour cee": "EQ000031",
  "controleur chauffe-eau hilo": "EQ000026",
  "thermostat plinthe et convecteur 4000w": "EQ000016",
  "thermostat plancher chauffant 3600w": "EQ000040",
});

const normalize = (value) => String(value || "")
  .normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9-]+/g, " ").replace(/\s+/g, " ").trim();

export function itemCode(name) {
  return ITEM_ALIASES[normalize(name)] || null;
}

// « 7/7 », « 7 / 7 », « 0/1 ». The OCR may read the chevron « > » before it as « > », « › » or « ) ».
const FRACTION = /(?<![\d/])(\d{1,3})\s*\/\s*(\d{1,3})(?![\d/])/g;
// Text around the list that is not a product name.
const NOISE = /^(?:[>›»)\]|]+|produits?|termin[eé]|items?)$/i;

function cleanName(segment) {
  return segment
    .split(/\n/)
    .map((line) => line.replace(/^[\s>›»)\]|]+/, "").trim())
    .filter((line) => line && !NOISE.test(line))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

// Returns one entry per product bar, in screen order:
// { name, code, done, planned }. A bar whose name cannot be read is dropped.
export function parseWorkOrderItems(text) {
  const source = String(text || "");
  const marks = [...source.matchAll(FRACTION)];
  const items = [];
  marks.forEach((mark, i) => {
    const end = marks[i + 1]?.index ?? source.length;
    // A wrapped name can start on the line of the fraction and continue on the next one.
    const name = cleanName(source.slice(mark.index + mark[0].length, end)).slice(0, 120);
    if (!/[a-z]{3}/i.test(name)) return;
    const done = Number(mark[1]);
    const planned = Number(mark[2]);
    if (planned <= 0 || done > planned) return; // not a « fait/prévu » counter (a date, a ratio…)
    const code = itemCode(name);
    items.push({ name: code ? canonicalEquipmentName(code, name) : name, shownName: name, code, done, planned });
  });
  return items;
}

// Installed quantities of a set of parsed screenshots (one per job), by code; unknown names apart.
export function installedTotals(itemLists) {
  const byCode = new Map();
  const unknown = new Map();
  for (const list of itemLists || []) {
    for (const item of list || []) {
      const target = item.code ? byCode : unknown;
      const key = item.code || normalize(item.shownName || item.name);
      const current = target.get(key) || { code: item.code, name: item.name, done: 0, planned: 0 };
      current.done += item.done;
      current.planned += item.planned;
      target.set(key, current);
    }
  }
  return { known: [...byCode.values()], unknown: [...unknown.values()] };
}

// Choices offered when the capture cannot be read and the employee types the list: the names of the
// Items tab first (known aliases), then the other products of the inventory list.
export function manualItemChoices(equipmentNames) {
  const fromAliases = Object.entries(ITEM_ALIASES).map(([alias, code]) => ({ code, name: canonicalEquipmentName(code, alias) }));
  const taken = new Set(fromAliases.map((choice) => choice.code));
  const others = Object.entries(equipmentNames || {})
    .filter(([code]) => !taken.has(code))
    .map(([code, name]) => ({ code, name }));
  return [...fromAliases, ...others].sort((a, b) => a.name.localeCompare(b.name, "fr-CA"));
}

// The Items capture is required for a new field job of an employee who has the option, except a preset OT
// (formation, réunion…) or the foreman's « CONTREMAÎTRE » sheet: no Field Service work order there.
export function installedItemsRequired({ enabled, editId, officeEmployee, presetOt, foremanOt }) {
  return Boolean(enabled) && !editId && !officeEmployee && !presetOt && !foremanOt;
}

export const installedCount = (items) => (items || []).reduce((sum, item) => sum + (Number(item.done) || 0), 0);

// Sends the list once the job is saved (save_job_installed_items, 0181): replaces the job's list.
export async function saveInstalledItems(client, { jobId, items, fromCapture }) {
  const payload = (items || []).slice(0, 40).map((item) => ({
    code: item.code || null,
    name: String(item.name || "").trim().slice(0, 120),
    done: Math.max(0, Math.min(999, Math.round(Number(item.done) || 0))),
    planned: Math.max(0, Math.min(999, Math.round(Number(item.planned) || 0))),
  }));
  const { data, error } = await client.rpc("save_job_installed_items", { p_job_id: jobId, p_items: payload, p_from_capture: fromCapture !== false });
  if (error) throw error;
  return data;
}

// Installed products of the jobs on screen (manager), by job id.
export async function fetchInstalledItems(client, jobIds) {
  const byJob = new Map();
  const ids = [...new Set(jobIds || [])];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await client.from("job_installed_items")
      .select("job_id, position, code, name, done, planned, from_capture")
      .in("job_id", ids.slice(i, i + 200))
      .order("position");
    if (error) throw error;
    for (const row of data || []) {
      if (!byJob.has(row.job_id)) byJob.set(row.job_id, []);
      byJob.get(row.job_id).push(row);
    }
  }
  return byJob;
}
