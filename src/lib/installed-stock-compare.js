// Inventaire › Comparaison (V2.4.399): what the Items captures say was installed (job_installed_items, 0181)
// next to how much each employee's own stock went down between two end-of-day inventory lists
// (inventory_items, 0073). A list is sent at the end of the shift, so the list of day D already counts the
// installs of day D: the installs of the interval (previous list's day, this list's day] explain its drop.
// Never invented: a quantity not read, a list not known complete, a stock that went UP (restocked) or an
// install with no list on both sides is shown as such, never as a gap. Read-only.
import { fetchAllRows } from "@/lib/fetch-all";
import { displayName } from "@/lib/display-name";
import { compareInventory, summarizeInventoryDay } from "@/lib/inventory-items";
import { canonicalEquipmentName } from "@/lib/equipment-names";
import { countedDone, missingShortfall, withItemCode } from "@/lib/work-order-items";

// How far before the week a previous list is looked for (the first interval of the week starts there).
export const STOCK_LOOKBACK_DAYS = 14;
const CHUNK = 100;

const shiftDay = (date, days) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

async function readForUsers(client, table, columns, userIds, from, to) {
  const rows = [];
  for (let i = 0; i < userIds.length; i += CHUNK) {
    const ids = userIds.slice(i, i + CHUNK);
    const { data, error } = await fetchAllRows(() => client.from(table).select(columns)
      .in("user_id", ids).gte("job_date", from).lte("job_date", to).order("id"));
    if (error) throw error;
    rows.push(...(data || []));
  }
  return rows;
}

// { items, people, shots, invRows } for the week [from, to]: the installed products of the week, then the
// inventory lists of the same employees from STOCK_LOOKBACK_DAYS before the week to its end.
export async function loadStockComparison(client, { from, to }) {
  const read = (columns) => fetchAllRows(() => client.from("job_installed_items")
    .select(columns)
    .gte("job_date", from).lte("job_date", to).order("id"));
  const base = "id, user_id, job_date, code, name, done";
  let { data, error } = await read(`${base}, shortfall, missing`);
  // Before 0185 there is no shortfall column: read without it.
  if (error && missingShortfall(error)) ({ data, error } = await read(base));
  if (error) {
    if (error.code === "42P01" || /job_installed_items/.test(error.message || "")) return { items: [], people: [], shots: [], invRows: [] };
    throw error;
  }
  const items = (data || []).map(withItemCode);
  const userIds = [...new Set(items.map((row) => row.user_id))];
  if (!userIds.length) return { items, people: [], shots: [], invRows: [] };
  const start = shiftDay(from, -STOCK_LOOKBACK_DAYS);
  const [people, shots, invRows] = await Promise.all([
    (async () => {
      const { data: rows, error: e } = await client.from("profiles").select("id, full_name, display_name, email").in("id", userIds);
      if (e) throw e;
      return rows || [];
    })(),
    readForUsers(client, "inventory_screenshots", "id, user_id, job_date, slot, ocr_status, list_total, defective_total, created_at", userIds, start, to),
    readForUsers(client, "inventory_items", "id, user_id, job_date, slot, section, code, name, quantity", userIds, start, to),
  ]);
  return { items, people, shots, invRows };
}

// The readable end-of-day lists of each employee, oldest first: { date, items, complete }.
export function employeeLists(shots, invRows) {
  const groups = new Map();
  const key = (row) => `${row.user_id}|${row.job_date}`;
  for (const shot of shots || []) {
    if (!groups.has(key(shot))) groups.set(key(shot), { userId: shot.user_id, date: shot.job_date, shots: [], rows: [] });
    groups.get(key(shot)).shots.push(shot);
  }
  for (const row of invRows || []) groups.get(key(row))?.rows.push(row);
  const byUser = new Map();
  for (const group of groups.values()) {
    const day = summarizeInventoryDay(group.shots, group.rows);
    if (day.state !== "ok" && day.state !== "review") continue; // nothing read, or still reading
    if (!byUser.has(group.userId)) byUser.set(group.userId, []);
    byUser.get(group.userId).push({ date: group.date, items: day.items, complete: day.state === "ok" });
  }
  for (const lists of byUser.values()) lists.sort((a, b) => a.date.localeCompare(b.date));
  return byUser;
}

// Change of a code's stock over an interval (this list − previous list): a code on neither list did not move (0)
// only when both lists are complete; a quantity not read stays unknown (null).
function changeOf(iv, code) {
  const diff = iv.diffs.get(code);
  if (!diff) return iv.bothComplete ? 0 : null;
  return diff.diff;
}

// status of a product line: ok (drop = installed) · gap (they differ) · up (the stock went up: restocked, not
// comparable) · unknown (a quantity not read / a list not complete) · noList (no list on both sides).
// Rows: per employee, per code (installed products without a code are « noCode »: they cannot be matched).
export function buildStockComparison({ items, people, shots, invRows, days, userId = "" }) {
  const inWeek = new Set(days);
  const personById = new Map((people || []).map((p) => [p.id, p]));
  const lists = employeeLists(shots, invRows);
  const kept = (items || []).filter((row) => !userId || row.user_id === userId);
  const users = [...new Set(kept.map((row) => row.user_id))];

  const employees = users.map((uid) => {
    const mine = kept.filter((row) => row.user_id === uid);
    const userLists = lists.get(uid) || [];
    const listsInWeek = userLists.filter((list) => inWeek.has(list.date));
    const intervals = [];
    for (let i = 1; i < userLists.length; i += 1) {
      if (!inWeek.has(userLists[i].date)) continue;
      const prev = userLists[i - 1];
      const cur = userLists[i];
      const diffs = new Map(compareInventory(cur.items, prev.items, { todayComplete: cur.complete, previousComplete: prev.complete })
        .map((row) => [row.code, row]));
      intervals.push({ from: prev.date, to: cur.date, diffs, bothComplete: prev.complete && cur.complete });
    }
    const intervalOf = (date) => intervals.find((iv) => date > iv.from && date <= iv.to) || null;

    const products = new Map();
    const noCode = new Map();
    for (const row of mine) {
      const done = countedDone(row);
      if (!row.code) {
        const name = String(row.name || "").trim();
        noCode.set(name, (noCode.get(name) || 0) + done);
        continue;
      }
      if (!products.has(row.code)) products.set(row.code, { code: row.code, name: canonicalEquipmentName(row.code, row.name), installed: 0, byInterval: new Map(), uncovered: 0 });
      const product = products.get(row.code);
      product.installed += done;
      const iv = intervalOf(row.job_date);
      if (!iv) product.uncovered += done;
      else product.byInterval.set(iv, (product.byInterval.get(iv) || 0) + done);
    }
    // A product whose stock went down in an interval without any install is a gap too (installed 0).
    for (const iv of intervals) {
      for (const diff of iv.diffs.values()) {
        if (diff.diff === null || diff.diff >= 0) continue;
        if (!products.has(diff.code)) products.set(diff.code, { code: diff.code, name: canonicalEquipmentName(diff.code, diff.name), installed: 0, byInterval: new Map(), uncovered: 0 });
        const product = products.get(diff.code);
        if (!product.byInterval.has(iv)) product.byInterval.set(iv, 0);
      }
    }

    const rows = [...products.values()].map((product) => {
      let drop = 0;
      let compared = 0;
      let up = 0;
      let unknown = 0;
      for (const [iv, installed] of product.byInterval) {
        const change = changeOf(iv, product.code);
        if (change === null) { unknown += installed; continue; }
        if (change > 0) { up += installed; continue; }
        drop += -change;
        compared += installed;
      }
      const hasCompared = [...product.byInterval.keys()].some((iv) => {
        const change = changeOf(iv, product.code);
        return change !== null && change <= 0;
      });
      let status;
      if (hasCompared) status = drop === compared ? "ok" : "gap";
      else if (up) status = "up";
      else if (unknown) status = "unknown";
      else status = "noList";
      return {
        code: product.code, name: product.name, installed: product.installed,
        compared: hasCompared ? compared : null, drop: hasCompared ? drop : null,
        gap: hasCompared ? Math.round((drop - compared) * 100) / 100 : null,
        status, up, unknown, uncovered: product.uncovered,
      };
    }).sort((a, b) => b.installed - a.installed || String(a.name).localeCompare(String(b.name), "fr-CA"));

    return {
      userId: uid,
      name: displayName(personById.get(uid)) || "—",
      lists: listsInWeek.length,
      intervals: intervals.map((iv) => ({ from: iv.from, to: iv.to })),
      rows,
      noCode: [...noCode.entries()].map(([name, installed]) => ({ name, installed })),
      gaps: rows.filter((row) => row.status === "gap").length,
    };
  }).sort((a, b) => b.gaps - a.gaps || a.name.localeCompare(b.name, "fr"));

  return { employees, anyList: employees.some((emp) => emp.lists > 0) };
}

// One sheet for the download: one line per employee × product.
export function stockComparisonTable(employees, t) {
  const header = [
    t("installedReport.employee"), t("installedReport.code"), t("installedReport.product"),
    t("stockCompare.installed"), t("stockCompare.compared"), t("stockCompare.drop"), t("stockCompare.gap"), t("stockCompare.status"),
  ];
  const rows = [header];
  for (const emp of employees) {
    for (const row of emp.rows) {
      rows.push([emp.name, row.code, row.name, row.installed, row.compared ?? "", row.drop ?? "", row.gap ?? "", t(`stockCompare.state.${row.status}`)]);
    }
    for (const row of emp.noCode) rows.push([emp.name, "", row.name, row.installed, "", "", "", t("stockCompare.state.noCode")]);
  }
  return rows;
}

export const STOCK_COMPARE_WIDTHS = [26, 12, 40, 10, 12, 12, 10, 26];
export const stockCompareFileName = (from, to) => `comparaison appareils ${from} au ${to}.xlsx`;
