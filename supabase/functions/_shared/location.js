// Zone / entrepôt of a person ON A GIVEN DAY (migration 0176): the history row with the latest first day on or before it.
// `history` = rows { user_id, zone_id, warehouse_group_id, effective_from }. Returns { zone_id, warehouse_group_id } or null.
export function locationOn(history, userId, date) {
  const day = String(date || "").slice(0, 10);
  let best = null;
  for (const row of history || []) {
    if (row.user_id !== userId) continue;
    const from = String(row.effective_from || "").slice(0, 10);
    if (!from || from > day) continue;
    if (!best || from > String(best.effective_from).slice(0, 10)) best = row;
  }
  return best ? { zone_id: best.zone_id || null, warehouse_group_id: best.warehouse_group_id || null } : null;
}
