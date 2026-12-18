// Pure parser for the « Items » tab of a Field Service work order (no browser or network
// dependency). Each product is a blue bar « fait/prévu  Nom du produit » (« 7/7 Thermostat
// plinthe et convecteur 4000W »). The screen shows no equipment code, so the name is matched to
// a code of the inventory list (EQUIPMENT_NAMES) through ITEM_ALIASES; an unknown name keeps
// `code: null` and is never guessed.
import { canonicalEquipmentName, EQUIPMENT_NAMES } from "./equipment-names";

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
  // Same name as the inventory list, seen on a capture of 2026-12-14 (« 1/0 Sinopé Light (3 fils) »).
  "sinope light 3 fils": "EQ000048",
  // Every name of the inventory list is also a name of the Items tab (« 0/1 Calypso V2 », owner's capture of
  // 2026-12-15): same name as the list = same code, nothing guessed.
  ...Object.fromEntries(Object.entries(EQUIPMENT_NAMES).map(([code, name]) => [name.toLowerCase(), code])),
});

const normalize = (value) => String(value || "")
  .normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9-]+/g, " ").replace(/\s+/g, " ").trim();

// A word that is not part of a product name: the QR icon at the right of a bar is read « 00 », « O:: », « 88 »…, and a
// lone dash may be dropped. A real word has two letters, or a number with its unit (« 4000W »).
// « V2 » (Calypso V2 / V1) is a name word: a letter followed by a digit.
const isNameWord = (key) => /[a-z].*[a-z]/.test(key) || /\d[a-z]/.test(key) || /^[a-z]\d+$/.test(key);
// A dash is a word break: « Contrôleur chauffe- eau Hilo » (name cut on two lines at its dash, 2026-12-14) and
// « chauffe-eau » give the same words.
const nameKeys = (value) => normalize(value).replace(/-/g, " ").split(" ").filter(isNameWord);
// Each word with the name words it holds (« chauffe-eau » holds two, « 00 » none).
const keyedWords = (words, textOf) => words.flatMap((word) => nameKeys(textOf(word)).map((key) => ({ word, key })));
const wordsOf = (entries) => entries.map((e) => e.word).filter((word, i, all) => all.indexOf(word) === i);
const ALIAS_BY_KEYS = new Map(Object.entries(ITEM_ALIASES).map(([name, code]) => [nameKeys(name).join(" "), code]));

// Same words in another order (a two-line name read « Thermostat plinthe et 00 4000W O:: convecteur », owner capture of
// 2026-12-15): every word of one known name and no other word. Only names whose word set no other code shares.
const sortedKeys = (keys) => [...keys].sort().join(" ");
const ALIAS_BY_WORD_SET = (() => {
  const byKey = new Map();
  for (const [name, code] of Object.entries(ITEM_ALIASES)) {
    const key = sortedKeys(nameKeys(name));
    byKey.set(key, byKey.has(key) && byKey.get(key) !== code ? null : code);
  }
  return byKey;
})();

export function itemCode(name) {
  return ITEM_ALIASES[normalize(name)] || ALIAS_BY_KEYS.get(nameKeys(name).join(" "))
    || ALIAS_BY_WORD_SET.get(sortedKeys(nameKeys(name))) || null;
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

// Reading by position (ocr.space overlay). Every product line starts with its counter « > fait/prévu » (owner,
// 2026-12-14), and each bar (blue or grey, one or two name lines, QR icon or not) holds one name: a name line belongs
// to the counter it is nearest to, within half the gap between two bars. Text far from every counter (tab title,
// « Aucune donnée disponible », « Préparation en cours », « SERVICES », buttons) is never part of a name. Inside a
// bar, a known product name is taken wherever it is; otherwise the lines closest to the counter (unknown name, never
// guessed). Null when a counter has no name line at all: the text reading is used then.
const FRACTION_WORD = /^[>›»)\]|]*(\d{1,3})\s*\/\s*(\d{1,3})$/;
const CHEVRON_WORD = /^[>›»)\]|]+$/;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

// Known product names found in a list of words (reading order): [{ start, length }], longest name first at each place.
function knownNameSpans(words) {
  const kept = keyedWords(words, (word) => word.text);
  const spans = [];
  for (let pos = 0; pos < kept.length;) {
    const found = KNOWN_NAMES.find((name) => name.every((part, i) => kept[pos + i]?.key === part));
    if (!found) { pos += 1; continue; }
    spans.push(wordsOf(kept.slice(pos, pos + found.length)));
    pos += found.length;
  }
  return spans;
}

function parseItemsLayout(words) {
  if (!Array.isArray(words) || !words.length) return null;
  const counters = [];
  const others = [];
  for (const word of words) {
    const match = String(word.text || "").match(FRACTION_WORD);
    const cy = word.top + word.height / 2;
    if (match) counters.push({ ...word, cy, done: Number(match[1]), planned: Number(match[2]), lines: [] });
    else if (!CHEVRON_WORD.test(word.text)) others.push({ ...word, cy });
  }
  if (!counters.some((c) => isCounter(c.done, c.planned))) return null;
  counters.sort((a, b) => a.cy - b.cy);
  // Names are to the right of the counters (the « Produits » title and the chevrons are to their left).
  const nameStart = Math.min(...counters.map((c) => c.left + c.width));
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
  for (const line of lines) {
    line.words.sort((a, b) => a.left - b.left);
    line.cy = (line.top + line.bottom) / 2;
  }
  const lineHeight = median(lines.map((l) => l.height));
  // Half the distance between two bars; one bar alone: a name of up to three lines.
  const gaps = counters.slice(1).map((c, i) => c.cy - counters[i].cy).filter((gap) => gap > lineHeight / 2);
  const reach = gaps.length ? Math.max(median(gaps) * 0.6, lineHeight) : 3 * lineHeight;

  for (const line of lines) {
    let best = null;
    for (const counter of counters) {
      const distance = Math.abs(line.cy - counter.cy);
      if (!best || distance < best.distance) best = { counter, distance };
    }
    if (best.distance <= reach) best.counter.lines.push(line);
  }

  const items = [];
  for (const counter of counters) {
    if (!isCounter(counter.done, counter.planned)) continue; // « 0/0 »: its name stays on its own bar, dropped
    const barLines = counter.lines.sort((a, b) => a.top - b.top);
    if (!barLines.length) return null;
    const spans = knownNameSpans(barLines.flatMap((l) => l.words));
    let name;
    if (spans.length) {
      const distance = (span) => Math.abs(span.reduce((sum, w) => sum + w.cy, 0) / span.length - counter.cy);
      name = spans.sort((a, b) => distance(a) - distance(b))[0].map((w) => w.text).join(" ");
    } else {
      // Unknown name: the line facing the counter and the lines right next to it.
      const nearest = barLines.reduce((a, b) => (Math.abs(b.cy - counter.cy) < Math.abs(a.cy - counter.cy) ? b : a));
      const at = barLines.indexOf(nearest);
      let from = at;
      let to = at;
      while (from > 0 && barLines[from].cy - barLines[from - 1].cy <= 1.8 * lineHeight) from -= 1;
      while (to < barLines.length - 1 && barLines[to + 1].cy - barLines[to].cy <= 1.8 * lineHeight) to += 1;
      name = cleanName(barLines.slice(from, to + 1).map((l) => l.words.map((w) => w.text).join(" ")).join("\n"));
    }
    const item = toItem(name, counter.done, counter.planned);
    if (!item) return null;
    items.push(item);
  }
  return items.length ? items : null;
}

const KNOWN_NAMES = Object.keys(ITEM_ALIASES).map(nameKeys).sort((a, b) => b.length - a.length);

// Text only: every product line has its counter and a name. When the known names found in the text (other screen
// text skipped) are as many as the counters, they go to the counters in screen order, whatever line each counter
// landed on (a two-line name has its counter between its lines). Null otherwise.
function knownNamesInOrder(source, count) {
  const words = cleanName(source.replace(FRACTION, "\n")).split(" ").map((text) => ({ text }));
  const names = knownNameSpans(words).map((span) => span.map((w) => w.text).join(" "));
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
  const kept = keyedWords(name.split(" "), (word) => word);
  const known = KNOWN_NAMES.find((parts) => parts.every((part, i) => kept[i]?.key === part));
  return known ? wordsOf(kept.slice(0, known.length)).join(" ") : name;
}

function parseItemsText(text) {
  const source = String(text || "");
  const allMarks = [...source.matchAll(FRACTION)];
  const known = allMarks.length ? knownNamesInOrder(source, allMarks.length) : null;
  if (known) {
    return allMarks.map((mark, i) => toItem(known[i], Number(mark[1]), Number(mark[2]))).filter(Boolean);
  }
  const marks = allMarks.filter((m) => isCounter(Number(m[1]), Number(m[2])));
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

// Products whose name is on the capture but that have no line in `items`: the OCR missed their counter (a grey bar
// « 6/8 » with white figures was dropped, owner 2026-12-15) and a name without its counter is never a product line, so
// it would vanish without a word. Every bar has a counter (« 0/0 » too, dropped on purpose): when the text names more
// known products than it has counters, the products named more times than they were read are returned (official
// name, how many). Never guessed: the capture is taken again.
// Known product names in a text, for the safety net only (it can only block a capture, never let one pass). First the
// names read in order, then, in the words left, a name whose words are all there in another order, with at most
// three stray words among them (a two-line name read « Thermostat plinthe et 00 / EIB convecteur 4000W {= JN » or
// « Thermostat plinthe et 00 4000W O:: convecteur », owner capture 2026-12-15, the grey counter « 9/15 » unread).
// A word set two codes share is never taken.
const UNCOUNTED_SLACK = 3;
function knownCodesAnyOrder(words) {
  const kept = keyedWords(words, (word) => word.text);
  const used = new Array(kept.length).fill(false);
  const codes = [];
  for (let pos = 0; pos < kept.length;) {
    const found = KNOWN_NAMES.find((name) => name.every((part, i) => kept[pos + i]?.key === part));
    if (!found) { pos += 1; continue; }
    const code = ALIAS_BY_KEYS.get(found.join(" "));
    if (code) codes.push(code);
    for (let i = 0; i < found.length; i += 1) used[pos + i] = true;
    pos += found.length;
  }
  const left = kept.map((entry, i) => ({ ...entry, i })).filter((entry) => !used[entry.i]);
  for (const name of KNOWN_NAMES) {
    const code = ALIAS_BY_WORD_SET.get(sortedKeys(name));
    if (!code) continue;
    for (let start = 0; start < left.length; start += 1) {
      if (used[left[start].i] || !name.includes(left[start].key)) continue;
      const need = new Map();
      for (const part of name) need.set(part, (need.get(part) || 0) + 1);
      let missing = name.length;
      const taken = [];
      for (let j = start; j < left.length && j < start + name.length + UNCOUNTED_SLACK && missing; j += 1) {
        const entry = left[j];
        if (used[entry.i]) break;
        if ((need.get(entry.key) || 0) > 0) {
          need.set(entry.key, need.get(entry.key) - 1);
          missing -= 1;
          taken.push(entry.i);
        }
      }
      if (missing) continue;
      codes.push(code);
      for (const i of taken) used[i] = true;
    }
  }
  return codes;
}

export function uncountedProducts(reading, items) {
  const { text = "" } = typeof reading === "object" && reading !== null ? reading : { text: reading };
  const source = String(text || "");
  const words = cleanName(source.replace(FRACTION, "\n")).split(" ").map((word) => ({ text: word }));
  const codes = knownCodesAnyOrder(words);
  const counters = [...source.matchAll(FRACTION)].length;
  if (codes.length <= counters) return [];
  const named = new Map();
  for (const code of codes) named.set(code, (named.get(code) || 0) + 1);
  const read = new Map();
  for (const item of items || []) if (item.code) read.set(item.code, (read.get(item.code) || 0) + 1);
  return [...named]
    .filter(([code, count]) => count > (read.get(code) || 0))
    .map(([code, count]) => ({ code, name: canonicalEquipmentName(code, code), missing: count - (read.get(code) || 0) }));
}

// A cancelled booking (« Statut de la réservation : Annulé - Client absent », owner 2026-12-14) has no product at all:
// an empty Items capture passes then. « Annulé » / « Annulée » as a word (not « annulation », which is only a label).
const CANCELLED = /(?:^|[^a-z])(?:annul[ée]e?s?|cancell?ed)(?![a-z])/i;
export function isCancelledBooking(reading) {
  const text = typeof reading === "object" && reading !== null ? reading.text : reading;
  return CANCELLED.test(String(text || "").normalize("NFC"));
}

// A booking with no product at all, whatever its status (« Terminé » too, owner 2026-12-14): the capture shows the
// « Produits » section followed by « Aucune donnée disponible. » and no « n/n » counter anywhere. Any other empty
// capture (wrong tab, unreadable) is still refused. The list can also be just blank (owner capture 2026-12-15,
// « Terminé », no message under « Produits »): then the booking status label « Statut de la réservation » must be on
// the capture too, so a capture of another screen is not taken for an empty list.
// Some Field Service versions show these labels in English (owner capture 2026-12-17: « Booking Status », « No data
// available. »).
const BOOKING_STATUS = /statut\s+de\s+la\s+r[ée]servation|booking\s+status/i;
const PRODUCTS_TITLE = /(?:^|[^a-z])produits(?![a-z])/i;
const NO_DATA = /aucune\s+donn[ée]es?\s+disponibles?|no\s+data\s+available/i;
export function isEmptyProductList(reading) {
  const text = String((typeof reading === "object" && reading !== null ? reading.text : reading) || "").normalize("NFC");
  const title = text.search(PRODUCTS_TITLE);
  if (title < 0) return false;
  if (new RegExp(FRACTION.source).test(text)) return false;
  return NO_DATA.test(text.slice(title)) || BOOKING_STATUS.test(text);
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
      current.done += countedDone(item);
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

// Quantity counted for a product: what the capture read (done) plus, with « sync » (synchronisation error), the
// missing ones the employee declared (owner, 2026-12-17: « pour que ça balance dans Sparklog »). `done` stays as read.
export const countedDone = (item) => (Number(item?.done) || 0)
  + (item?.shortfall === "sync" && Number(item?.missing) > 0 ? Number(item.missing) : 0);
export const installedCount = (items) => (items || []).reduce((sum, item) => sum + countedDone(item), 0);

// Sends the list once the job is saved (save_job_installed_items, 0181): replaces the job's list. Always read from
// the capture: no typed list and no correction (decision of 2026-12-12).
// Fewer installed than planned (« 9/10 », grey bar, « 0/1 »): the employee says why (owner, 2026-12-16).
// « sync » = a product could not be scanned (synchronisation error): a foreman adds the missing one later;
// « ok » = the count is right. Never guessed: the capture cannot go on without an answer.
// With « sync » the employee also types how many are missing: `missing`, 1 to MAX_MISSING, may exceed
// planned − done (owner, 2026-12-17: « ça pourrait être 2 »). The quantity read (done) is never changed.
export const SHORTFALL_ANSWERS = Object.freeze(["sync", "ok"]);
export const hasShortfall = (item) => (Number(item?.done) || 0) < (Number(item?.planned) || 0);
export const shortfallGap = (item) => Math.max(0, (Number(item?.planned) || 0) - (Number(item?.done) || 0));
export const MAX_MISSING = 999;
export const validMissing = (item) => Number.isInteger(item?.missing) && item.missing >= 1 && item.missing <= MAX_MISSING;
// Typed text → whole number 1 … MAX_MISSING, else null (empty, 0, decimal, letters).
export const parseMissing = (text) => {
  const value = String(text ?? "").trim();
  if (!/^\d{1,3}$/.test(value)) return null;
  const n = Number(value);
  return n >= 1 && n <= MAX_MISSING ? n : null;
};
const shortfallAnswered = (item) => item.shortfall === "ok" || (item.shortfall === "sync" && validMissing(item));
export const shortfallUnanswered = (items) => (items || []).some((item) => hasShortfall(item) && !shortfallAnswered(item));

export async function saveInstalledItems(client, { jobId, items }) {
  const payload = (items || []).slice(0, 40).map((item) => ({
    code: item.code || null,
    name: String(item.name || "").trim().slice(0, 120),
    done: Math.max(0, Math.min(999, Math.round(Number(item.done) || 0))),
    planned: Math.max(0, Math.min(999, Math.round(Number(item.planned) || 0))),
    shortfall: hasShortfall(item) && SHORTFALL_ANSWERS.includes(item.shortfall) ? item.shortfall : null,
    missing: hasShortfall(item) && item.shortfall === "sync" && validMissing(item) ? item.missing : null,
  }));
  const { data, error } = await client.rpc("save_job_installed_items", { p_job_id: jobId, p_items: payload, p_from_capture: true });
  if (error) throw error;
  return data;
}

const ITEM_COLUMNS = "job_id, position, code, name, done, planned, from_capture";
export const missingShortfall = (error) => error?.code === "42703" || /shortfall|missing/.test(error?.message || "");

// Installed products of the jobs on screen (manager), by job id.
export async function fetchInstalledItems(client, jobIds) {
  const byJob = new Map();
  const ids = [...new Set(jobIds || [])];
  for (let i = 0; i < ids.length; i += 200) {
    const read = (columns) => client.from("job_installed_items").select(columns)
      .in("job_id", ids.slice(i, i + 200)).order("position");
    let { data, error } = await read(`${ITEM_COLUMNS}, shortfall, missing`);
    // Before 0185 there is no shortfall column: read without it.
    if (error && missingShortfall(error)) ({ data, error } = await read(ITEM_COLUMNS));
    if (error) throw error;
    for (const row of data || []) {
      if (!byJob.has(row.job_id)) byJob.set(row.job_id, []);
      byJob.get(row.job_id).push(withItemCode(row));
    }
  }
  return byJob;
}
