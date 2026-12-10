import React, { useCallback, useEffect, useState } from "react";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useConfirmDialog } from "@/components/ConfirmDialog";
import { friendlyErrorMessage } from "@/lib/error-messages";
import { cleanZoneName, createZone, deleteZone, fetchZoneCounts, fetchZones, renameZone, zoneNameTaken } from "@/lib/work-zones";
import { useT } from "@/lib/use-t";

// Équipe › Groupes: the work zones (0175). A zone is not an entrepôt: it is what ratios and stats are grouped by.
export default function ZonesManager() {
  const t = useT();
  const [zones, setZones] = useState([]);
  const [members, setMembers] = useState({});
  const [name, setName] = useState("");
  const [editing, setEditing] = useState(null); // { id, name }
  const [err, setErr] = useState("");
  const [confirm, confirmDialog] = useConfirmDialog();

  const load = useCallback(() => Promise.all([fetchZones(), fetchZoneCounts().catch(() => ({}))])
    .then(([list, counts]) => { setZones(list); setMembers(counts); }, (e) => setErr(friendlyErrorMessage(e, t))), [t]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  async function add() {
    const clean = cleanZoneName(name);
    if (!clean) { setErr(t("zones.invalid")); return; }
    if (zoneNameTaken(zones, clean)) { setErr(t("zones.taken")); return; }
    try { await createZone(clean); setName(""); setErr(""); await load(); } catch (e) { setErr(friendlyErrorMessage(e, t)); }
  }

  async function save() {
    const clean = cleanZoneName(editing.name);
    if (!clean) { setErr(t("zones.invalid")); return; }
    if (zoneNameTaken(zones, clean, editing.id)) { setErr(t("zones.taken")); return; }
    try { await renameZone(editing.id, clean); setEditing(null); setErr(""); await load(); } catch (e) { setErr(friendlyErrorMessage(e, t)); }
  }

  async function remove(zone) {
    const count = members[zone.id] || 0;
    if (!(await confirm(t("zones.deleteConfirm", { name: zone.name, count })))) return;
    try { await deleteZone(zone.id); await load(); } catch (e) { setErr(friendlyErrorMessage(e, t)); }
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold"><MapPin className="h-4 w-4" />{t("zones.title")}</div>
        <p className="text-xs text-muted-foreground">{t("zones.hint")}</p>
        {err && <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">{err}</div>}
        <ul className="space-y-1">
          {zones.map((zone) => (
            <li key={zone.id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
              {editing?.id === zone.id ? (
                <>
                  <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="h-8" aria-label={t("zones.name")} />
                  <Button type="button" size="sm" onClick={save}>{t("zones.save")}</Button>
                </>
              ) : (
                <>
                  <span className="flex-1 font-medium">{zone.name}</span>
                  <span className="text-xs text-muted-foreground">{t("zones.people", { count: members[zone.id] || 0 })}</span>
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={t("zones.rename")} onClick={() => setEditing({ id: zone.id, name: zone.name })}><Pencil className="h-4 w-4" /></Button>
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label={t("zones.delete")} onClick={() => remove(zone)}><Trash2 className="h-4 w-4" /></Button>
                </>
              )}
            </li>
          ))}
          {zones.length === 0 && <li className="text-xs text-muted-foreground">{t("zones.empty")}</li>}
        </ul>
        <div className="flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder={t("zones.placeholder")} className="h-9" aria-label={t("zones.name")} />
          <Button type="button" size="sm" onClick={add}><Plus className="mr-1 h-4 w-4" />{t("zones.add")}</Button>
        </div>
        {confirmDialog}
      </CardContent>
    </Card>
  );
}
