import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarCheck } from "lucide-react";
import { supabase } from "@/supabaseClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { companyDate } from "@/lib/company-time";
import { displayName } from "@/lib/display-name";
import { formatBlockRange } from "@/lib/ccq-calendar";
import { friendlyErrorMessage } from "@/lib/error-messages";
import { allowedIds, fetchBlockUnlocks, fetchHolidayRows, holidayBlocks, saveHolidayEntry } from "@/lib/holiday-entry";
import { useT } from "@/lib/use-t";
import { withTimeout } from "@/lib/utils";

const FIELD_ROLES = new Set(["employee", "foreman", "subcontractor_1"]);

// Équipe › Absences: pick, for each holiday or construction vacation, the employees who may still enter jobs
// (emergency calls). Everyone else stays blocked by the database that day.
export default function HolidayEntryManager() {
  const t = useT();
  const today = companyDate();
  const [blocks, setBlocks] = useState([]);
  const [people, setPeople] = useState([]);
  const [openKey, setOpenKey] = useState("");
  const [saved, setSaved] = useState(new Set());
  const [picked, setPicked] = useState(new Set());
  const [search, setSearch] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchHolidayRows(today),
      withTimeout(supabase.from("profiles").select("id, full_name, display_name, email, role, is_paused").order("full_name"), 12000),
    ]).then(([rows, { data, error }]) => {
      if (cancelled) return;
      if (error) throw error;
      setBlocks(holidayBlocks(rows, today));
      setPeople((data || []).filter((person) => !person.is_paused && FIELD_ROLES.has(person.role || "employee")));
    }).catch((e) => { if (!cancelled) setErr(friendlyErrorMessage(e, t)); });
    return () => { cancelled = true; };
  }, [today, t]);

  const open = useCallback(async (block) => {
    const key = `${block.start}|${block.label}`;
    setInfo(""); setErr(""); setSearch("");
    if (openKey === key) { setOpenKey(""); return; }
    try {
      const ids = allowedIds(block, await fetchBlockUnlocks(block));
      setSaved(ids); setPicked(new Set(ids)); setOpenKey(key);
    } catch (e) { setErr(friendlyErrorMessage(e, t)); }
  }, [openKey, t]);

  const block = blocks.find((item) => `${item.start}|${item.label}` === openKey);
  const query = search.trim().toLocaleLowerCase("fr-CA");
  const shown = useMemo(() => (query ? people.filter((person) => displayName(person, "").toLocaleLowerCase("fr-CA").includes(query)) : people), [people, query]);
  const toggle = (id) => setPicked((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  async function save() {
    setBusy(true); setErr(""); setInfo("");
    try {
      await saveHolidayEntry(block, [...saved], [...picked]);
      setSaved(new Set(picked));
      setInfo(t("holidayEntry.saved", { count: picked.size }));
    } catch (e) { setErr(friendlyErrorMessage(e, t)); } finally { setBusy(false); }
  }

  if (blocks.length === 0) return null;
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold"><CalendarCheck className="h-5 w-5" />{t("holidayEntry.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("holidayEntry.hint")}</p>
        </div>
        {err && <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{err}</div>}
        {info && <div role="status" className="rounded-md border border-primary/30 bg-primary/10 px-3 py-1.5 text-sm text-primary">{info}</div>}
        <ul className="space-y-2">
          {blocks.map((item) => {
            const key = `${item.start}|${item.label}`;
            return (
              <li key={key} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">{item.label}</div>
                    <div className="text-sm text-muted-foreground">{formatBlockRange(item)}</div>
                  </div>
                  <Button type="button" size="sm" variant={openKey === key ? "default" : "outline"} onClick={() => open(item)}>{t("holidayEntry.choose")}</Button>
                </div>
                {openKey === key && (
                  <div className="mt-3 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("groups.search")} className="h-9 max-w-xs" />
                      <span className="text-sm text-muted-foreground">{t("holidayEntry.pickedCount", { count: picked.size })}</span>
                    </div>
                    <div className="grid max-h-72 gap-1 overflow-y-auto sm:grid-cols-2">
                      {shown.map((person) => (
                        <label key={person.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
                          <input type="checkbox" checked={picked.has(person.id)} onChange={() => toggle(person.id)} className="h-4 w-4 accent-primary" />
                          <span className="min-w-0 truncate">{displayName(person, "—")}</span>
                        </label>
                      ))}
                    </div>
                    <Button type="button" size="sm" disabled={busy} onClick={save}>{busy ? t("common.working") : t("common.save")}</Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
