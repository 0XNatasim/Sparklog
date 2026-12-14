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
  // Same name as the inventory list (EQUIPMENT_NAMES), seen on a capture of 2026-12-14.
  "sinope - 4000w": "EQ000047",
  "sinope - 3000w": "EQ000046",
});

const normalize = (value) => String(value || "")
  .normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9-]+/g, " ").replace(/\s+/g, " ").trim();

// A word that is not part of a product name: the QR icon at the right of a bar is read « 00 », « O:: », « 88 »…, and a
// lone dash may be dropped. A real word has two letters, or a number with its unit (« 4000W »).
const isNameWord = (key) => /[a-z].*[a-z]/.test(key) || /\d[a-z]/.test(key);
const nameKeys = (value) => normalize(value).split(" ").filter(isNameWord);
const ALIAS_BY_KEYS = new Map(Object.entries(ITEM_ALIASES).map(([name, code]) => [nameKeys(name).join(" "), code]));

export function itemCode(name) {
  return ITEM_ALIASES[normalize(name)] || ALIAS_BY_KEYS.get(nameKeys(name).join(" ")) || null;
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

// « fait / prévu ». Installed can be above planned, even with nothing planned (« 5/0 »: products installed that were
// not ordered, 2026-12-14). Only « 0/0 » says nothing.
const isCounter = (done, planned) => done + planned > 0;

function toItem(name, done, planned) {
  const shownName = String(name || "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!/[a-z]{3}/i.test(shownName) || !isCounter(done, planned)) return null;
  const code = itemCode(shownName);
  return { name: code ? canonicalEquipmentName(code, shownName) : shownName, shownName, code, done, planned };
}

// Reading by position (ocr.space overlay): a bar is a block of name lines close to each other; the counter belongs to
// the block it faces. Needed because the plain text puts the counter of a two-line name between its two lines, so a
// name read « after the counter » took the first line of the next bar. Null when the layout is not clear (a block
// with two counters, a counter facing no block): the text reading is used then.
const FRACTION_WORD = /^[>›»)\]|]*(\d{1,3})\s*\/\s*(\d{1,3})$/;
const CHEVRON_WORD = /^[>›»)\]|]+$/;

function parseItemsLayout(words) {
  if (!Array.isArray(words) || !words.length) return null;
  const counters = [];
  const others = [];
  for (const word of words) {
    const match = String(word.text || "").match(FRACTION_WORD);
    const cy = word.top + word.height / 2;
    if (match) counters.push({ ...word, cy, done: Number(match[1]), planned: Number(match[2]) });
    else if (!CHEVRON_WORD.test(word.text)) others.push({ ...word, cy });
  }
  const valid = counters.filter((c) => isCounter(c.done, c.planned));
  if (!valid.length) return null;
  // Names are to the right of the counters (the « Produits » title and the chevrons are to their left).
  const nameStart = Math.min(...valid.map((c) => c.left + c.width));
  const nameWords = others.filter((w) => w.left >= nameStart - 2).sort((a, b) => a.cy - b.cy);

  const lines = [];
  for (const word of nameWords) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(word.cy - line.cy) <= word.height / 2) {
      line.words.push(word);
      line.top = Math.min(line.top, word.top);
      line.bottom = Math.max(line.bottom, word.top + word.height);
    } else {
      lines.push({ cy: word.cy, top: word.top, bottom: word.top + word.height, height: word.height, words: [word] });
    }
  }
  if (!lines.length) return null;
  const heights = lines.map((l) => l.height).sort((a, b) => a - b);
  const lineHeight = heights[Math.floor(heights.length / 2)];

  const blocks = [];
  for (const line of lines) {
    const block = blocks[blocks.length - 1];
    if (block && line.cy - block.lines[block.lines.length - 1].cy <= 1.8 * lineHeight) {
      block.lines.push(line);
      block.bottom = line.bottom;
    } else {
      blocks.push({ top: line.top, bottom: line.bottom, lines: [line], counters: [] });
    }
  }
  for (const counter of valid) {
    const block = blocks.find((b) => counter.cy >= b.top - lineHeight / 2 && counter.cy <= b.bottom + lineHeight / 2);
    if (!block) return null;
    block.counters.push(counter);
  }
  const blockText = (block) => block.lines
    .map((l) => l.words.sort((a, b) => a.left - b.left).map((w) => w.text).join(" ")).join(" ");
  const items = [];
  blocks.forEach((block, i) => {
    if (!block.counters.length) return; // title, « Terminé »…
    let name = cleanName(blockText(block));
    // The 2nd line of a wrapped name can sit a bit further than the usual gap (capture of 2026-12-14: « Thermostat
    // plinthe et » / « convecteur 4000W », one bar). The next block, with no counter of its own, is joined only when
    // the joined text is a known product name: never guessed.
    const next = blocks[i + 1];
    if (!itemCode(name) && next && !next.counters.length) {
      const joined = cleanName(`${blockText(block)} ${blockText(next)}`);
      if (itemCode(joined)) name = joined;
    }
    const item = toItem(name, block.counters[0].done, block.counters[0].planned);
    if (item) items.push(item);
  });
  if (blocks.some((block) => block.counters.length > 1)) return null;
  return items.length ? items : null;
}

const KNOWN_NAMES = Object.keys(ITEM_ALIASES).map(nameKeys).sort((a, b) => b.length - a.length);

// Text only: when every name of the list is a known product, the names are cut from the text with the known names
// (in screen order), whatever line the counters landed on; each name keeps its words as read. Null if a part of the
// text is not a known name.
function knownNamesInOrder(source, count) {
  const words = cleanName(source.replace(FRACTION, "\n")).split(" ").filter((w) => isNameWord(normalize(w)));
  const keys = words.map(normalize);
  const names = [];
  let pos = 0;
  while (pos < words.length) {
    const found = KNOWN_NAMES.find((name) => name.every((part, i) => keys[pos + i] === part));
    if (!found) return null;
    names.push(words.slice(pos, pos + found.length).join(" "));
    pos += found.length;
  }
  return names.length === count ? names : null;
}

// Text below the list on some screens (« Inspections et appareils » tab, 2026-12-14): a loading line and the bottom
// buttons. The last bar's name stops there.
const AFTER_LIST = /^\s*(?:pr[eé]paration en cours|chargement|enregistrer|nouveau|autres|notes et signature|commentaires?)\b/i;

// A name read « after the counter »: a known product name at its start is the whole name (the rest is other text);
// otherwise the text up to the first line that is not part of the list.
function nameOfSegment(segment) {
  const lines = String(segment).split(/\n/);
  const stop = lines.findIndex((line, i) => i > 0 && AFTER_LIST.test(line.replace(/^[\s>›»)\]|]+/, "")));
  const name = cleanName((stop > 0 ? lines.slice(0, stop) : lines).join("\n"));
  const words = name.split(" ").filter((word) => isNameWord(normalize(word)));
  const keys = words.map(normalize);
  const known = KNOWN_NAMES.find((parts) => parts.every((part, i) => keys[i] === part));
  return known ? words.slice(0, known.length).join(" ") : name;
}

function parseItemsText(text) {
  const source = String(text || "");
  const marks = [...source.matchAll(FRACTION)].filter((m) => isCounter(Number(m[1]), Number(m[2])));
  const known = marks.length ? knownNamesInOrder(source, marks.length) : null;
  if (known) {
    return marks.map((mark, i) => toItem(known[i], Number(mark[1]), Number(mark[2]))).filter(Boolean);
  }
  const items = [];
  marks.forEach((mark, i) => {
    const end = marks[i + 1]?.index ?? source.length;
    // A wrapped name can start on the line of the fraction and continue on the next one.
    const item = toItem(nameOfSegment(source.slice(mark.index + mark[0].length, end)), Number(mark[1]), Number(mark[2]));
    if (item) items.push(item);
  });
  return items;
}

// Returns one entry per product bar, in screen order: { name, shownName, code, done, planned }. `reading` = the OCR
// text, or { text, words } with the position of each word (extractWorkOrderItemsReading). A bar whose name cannot be
// read is dropped.
export function parseWorkOrderItems(reading) {
  const { text = "", words = null } = typeof reading === "object" && reading !== null ? reading : { text: reading };
  const layout = parseItemsLayout(words);
  if (!layout) return parseItemsText(text);
  // The positions give an unrecognised name: the text reading is kept when it reads the same counters and recognises
  // more products.
  const unknown = (items) => items.filter((item) => !item.code).length;
  if (unknown(layout)) {
    const fromText = parseItemsText(text);
    const sameCounters = fromText.length === layout.length
      && fromText.every((item, i) => item.done === layout[i].done && item.planned === layout[i].planned);
    if (sameCounters && unknown(fromText) < unknown(layout)) return fromText;
  }
  return layout;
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

// The Items capture is required for a new field job of an employee who has the option, except a preset OT
// (formation, réunion…) or the foreman's « CONTREMAÎTRE » sheet: no Field Service work order there.
export function installedItemsRequired({ enabled, editId, officeEmployee, presetOt, foremanOt }) {
  return Boolean(enabled) && !editId && !officeEmployee && !presetOt && !foremanOt;
}

// A row saved before a fix of the reader (ex. QR icon read « 00 » / « O:: », 2026-12-14) may have `code: null`
// although its name is a known product: the code is found again from the name when it is read, and a known code
// shows its official name. An unknown name stays as it was (never guessed). Nothing is written back.
export function withItemCode(row) {
  if (!row) return row;
  const code = row.code || itemCode(row.name);
  if (!code) return row;
  return { ...row, code, name: canonicalEquipmentName(code, row.name) };
}

export const installedCount = (items) => (items || []).reduce((sum, item) => sum + (Number(item.done) || 0), 0);

// Sends the list once the job is saved (save_job_installed_items, 0181): replaces the job's list. Always read from
// the capture: no typed list and no correction (decision of 2026-12-12).
export async function saveInstalledItems(client, { jobId, items }) {
  const payload = (items || []).slice(0, 40).map((item) => ({
    code: item.code || null,
    name: String(item.name || "").trim().slice(0, 120),
    done: Math.max(0, Math.min(999, Math.round(Number(item.done) || 0))),
    planned: Math.max(0, Math.min(999, Math.round(Number(item.planned) || 0))),
  }));
  const { data, error } = await client.rpc("save_job_installed_items", { p_job_id: jobId, p_items: payload, p_from_capture: true });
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
      byJob.get(row.job_id).push(withItemCode(row));
    }
  }
  return byJob;
}
