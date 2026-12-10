import React from "react";
import { Briefcase, Eye, PauseCircle, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { isManagerRole } from "@/lib/roles";
import { canSetEmployment, roleName } from "@/lib/employees-panel";
import { DEPARTURE_STATUSES, MAX_DEPARTURE_NOTE, NEW_HIRE, employmentChoice, startsToday } from "@/lib/signups";
import { missingLocation, needsLocation } from "@/lib/work-zones";
import Field from "./EmployeeField";

// Pieces of the top of an open employee card, used by the V2 card (EmployeeAccountSection below) and
// by the tabs of the V3 card (EmployeeTabs). `panel` carries the panel's state and actions.

// Type gate: a new account must be typed (Administration vs Employé CCQ) before it can be activated.
// Until then the activation toggle stays locked.
export function EmployeeTypeGate({ profile: p, panel }) {
  const { t, privileged, chooseType } = panel;
  if (p.type_confirmed) return null;
  return (
    <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-primary">
        <Briefcase className="h-4 w-4" />{t("employees.chooseTypeTitle")}
      </div>
      <p className="text-xs text-muted-foreground">{t("employees.chooseTypeHint")}</p>
      {privileged ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <Button type="button" variant="outline" size="sm" onClick={() => chooseType(p.id, "employee")}>
            {t("employees.typeCcq")}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => chooseType(p.id, "admin")}>
            {t("employees.typeAdmin")}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => chooseType(p.id, "foreman")}>
            {t("employees.typeForeman")}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => chooseType(p.id, "subcontractor_1")}>
            {t("employees.typeSubcontractor1")}
          </Button>
        </div>
      ) : (
        <p className="text-xs text-warning">{t("employees.chooseTypeOwnerOnly")}</p>
      )}
    </div>
  );
}

// "View as" enters view mode, which is manager-tier only. A granted admin (office employee) manages
// here but cannot impersonate, so it is hidden for them.
export function ViewAsButton({ profile: p, panel }) {
  const { t, user, role, navigate } = panel;
  if (p.id === user?.id || !isManagerRole(role)) return null;
  return (
    <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" onClick={() => navigate(`/form?employee=${p.id}&employeeName=${encodeURIComponent(p.full_name || p.email || "")}`)}>
      <Eye className="mr-1.5 h-4 w-4" />{t("employees.viewAs")}
    </Button>
  );
}

// `missingFields`: labels, or items { field, label, tab }. With `onGo`, each item is a button that opens the tab
// holding the field (the field itself is outlined in red there).
export function MissingFieldsAlert({ missingFields, t, onGo }) {
  if (!missingFields.length) return null;
  return (
    <div className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" role="alert">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <b>{t("employees.missingTitle")}</b>
        <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs">
          {missingFields.map((item) => {
            const label = typeof item === "string" ? item : item.label;
            return onGo && item.tab
              ? <button key={item.field} type="button" className="rounded underline underline-offset-2 hover:bg-destructive/10" title={t("employees.missingGo")} onClick={() => onGo(item.tab)}>{label}</button>
              : <span key={label}>{label}</span>;
          })}
        </div>
      </div>
    </div>
  );
}

export function EmployeeNumberField({ profile: p, panel }) {
  const { t, setLocal, saveField } = panel;
  return (
    <Field label={t("employees.employeeNumber")} name="employee_number">
      <Input
        value={p.employee_number || ""}
        onChange={(e) => setLocal(p.id, "employee_number", e.target.value)}
        onBlur={(e) => saveField(p.id, "employee_number", e.target.value)}
        placeholder="09"
        className="h-9"
      />
    </Field>
  );
}

export function EmployeeRoleField({ profile: p, panel }) {
  const { t, user, privileged, setLocal, saveField } = panel;
  return (
    <Field label={t("employees.roleLabel")}>
      {/* Only the owner may assign roles (0031/0032); the owner's own row is locked
          to avoid demoting the last owner. Everyone else sees the role read-only. */}
      {privileged && p.type_confirmed ? (
        <Select
          value={p.role || "employee"}
          disabled={p.id === user?.id}
          onChange={(e) => { const v = e.target.value; setLocal(p.id, "role", v); saveField(p.id, "role", v); }}
          className="h-9"
        >
          <option value="employee">{t("manager.employee")}</option>
          <option value="foreman">{t("manager.foremanLabel")}</option>
          <option value="subcontractor_1">{t("manager.subcontractor1Label")}</option>
          {p.role === "manager" && <option value="manager">{t("manager.roleLabel")}</option>}
          <option value="admin">{t("manager.adminLabel")}</option>
          <option value="owner">{t("manager.bossLabel")}</option>
        </Select>
      ) : (
        <Input value={roleName(p.role, t)} readOnly className="h-9 bg-muted" />
      )}
      {p.role === "foreman" && (
        <label className="mt-2 grid gap-1 text-xs font-semibold text-muted-foreground">
          {t("employees.foremanFrom")}
          <Input
            type="date"
            className="h-9"
            value={p.foreman_from || ""}
            disabled={!privileged}
            onChange={(e) => setLocal(p.id, "foreman_from", e.target.value)}
            onBlur={(e) => saveField(p.id, "foreman_from", e.target.value)}
          />
          <span className="font-normal">{t("employees.foremanFromHint")}</span>
        </label>
      )}
    </Field>
  );
}

// Zone + principal entrepôt (0175): both are chosen before a field account is activated, and can change any time.
export function EmployeeLocationField({ profile: p, panel }) {
  const { t, zones = [], warehouses = [], saveLocation, upcoming = {} } = panel;
  const [from, setFrom] = React.useState("");
  const missing = missingLocation(p);
  const box = (name) => `h-9 ${missing.includes(name) ? "border-destructive ring-1 ring-destructive/40" : ""}`;
  const nameOf = (list, id) => list.find((x) => x.id === id)?.name || "—";
  const later = upcoming[p.id] || [];
  return (
    <Field label={t("employees.location.label")}>
      <div className="grid grid-cols-2 gap-2">
        <Select value={p.warehouse_group_id || ""} onChange={(e) => saveLocation(p, { groupId: e.target.value || null }, from)} className={box("warehouse")} aria-label={t("employees.location.warehouse")}>
          <option value="">{t("employees.location.warehouse")}</option>
          {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </Select>
        <Select value={p.zone_id || ""} onChange={(e) => saveLocation(p, { zoneId: e.target.value || null }, from)} className={box("zone")} aria-label={t("employees.location.zone")}>
          <option value="">{t("employees.location.zone")}</option>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </Select>
      </div>
      <label className="mt-1 flex items-center gap-2 text-xs font-normal normal-case tracking-normal text-muted-foreground">
        {t("employees.location.from")}
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 w-40" aria-label={t("employees.location.from")} />
      </label>
      {later.map((row) => (
        <span key={row.effective_from} className="block text-xs font-normal normal-case tracking-normal text-warning">
          {t("employees.location.planned", { date: row.effective_from, warehouse: nameOf(warehouses, row.warehouse_group_id), zone: nameOf(zones, row.zone_id) })}
        </span>
      ))}
      <span className="text-xs font-normal normal-case tracking-normal text-muted-foreground">{t("employees.location.hint")}</span>
    </Field>
  );
}

export function EmployeePauseField({ profile: p, panel }) {
  const { t, setLocal, saveField, signupsChanged } = panel;
  const needsPlace = Boolean(p.is_paused) && missingLocation(p).length > 0;
  const locked = !p.type_confirmed || needsPlace;
  return (
    <Field label={t("employees.pauseAccount")}>
      <label className={`flex h-9 items-center justify-between gap-3 rounded-md border border-warning/30 bg-warning/5 px-3 ${locked ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
        <span className="flex items-center gap-2 text-sm font-medium"><PauseCircle className="h-4 w-4 text-warning" />{p.is_paused ? t("employees.paused") : t("employees.active")}</span>
        <input
          type="checkbox"
          checked={Boolean(p.is_paused)}
          disabled={locked}
          onChange={async (e) => {
            const checked = e.target.checked;
            setLocal(p.id, "is_paused", checked);
            // Activating again clears a former-employee mark (the database does the same, 0109).
            if (!checked) setLocal(p.id, "departure_status", null);
            await saveField(p.id, "is_paused", checked);
            signupsChanged();
          }}
          className="h-5 w-5 rounded border-input accent-warning disabled:cursor-not-allowed"
        />
      </label>
      {!p.type_confirmed && <span className="text-xs text-warning">{t("employees.activateNeedsType")}</span>}
      {p.type_confirmed && needsPlace && <span className="text-xs text-warning">{t("employees.activateNeedsLocation")}</span>}
    </Field>
  );
}

// « Embauche / départ »: new hire (with the first day of work, 0110) or former employee (0109).
export function EmployeeEmploymentField({ profile: p, panel }) {
  const { t, today, newHireDraft, setLocal, saveField, saveEmployment } = panel;
  return (
    <Field label={t("employees.departure.label")}>
      <Select
        value={newHireDraft.has(p.id) ? NEW_HIRE : employmentChoice(p, today)}
        onChange={(e) => saveEmployment(p, e.target.value)}
        className="h-9"
      >
        <option value="">{t("employees.departure.none")}</option>
        <option value={NEW_HIRE}>{t("employees.newHire.option")}</option>
        {DEPARTURE_STATUSES.map((status) => <option key={status} value={status}>{t(`employees.status.${status}`)}</option>)}
      </Select>
      {(newHireDraft.has(p.id) || employmentChoice(p, today) === NEW_HIRE) && (
        <label className="mt-2 block text-xs">
          <span className="text-muted-foreground">{t("employees.newHire.startDate")}</span>
          <Input
            type="date"
            className="mt-1 h-9"
            required
            value={employmentChoice(p, today) === NEW_HIRE ? p.start_date : ""}
            // Any date (V2.4.236): a past date is just a forgotten hiring date, saved in the « Date d'embauche » field.
            onChange={(e) => { if (e.target.value) saveEmployment(p, NEW_HIRE, e.target.value); }}
          />
          <span className="mt-1 block text-muted-foreground">
            {newHireDraft.has(p.id)
              ? t("employees.newHire.needDate")
              : startsToday(p, today) ? t("employees.newHire.today") : t("employees.newHire.hint")}
          </span>
        </label>
      )}
      {p.departure_status && (
        <Input
          className="mt-2 h-9"
          value={p.departure_note || ""}
          maxLength={MAX_DEPARTURE_NOTE}
          placeholder={t("employees.departure.note")}
          aria-label={t("employees.departure.note")}
          onChange={(e) => setLocal(p.id, "departure_note", e.target.value)}
          onBlur={(e) => saveField(p.id, "departure_note", e.target.value)}
        />
      )}
    </Field>
  );
}

// Top of an open employee card (V2): the type a new account needs before activation, « Voir comme »,
// the missing CCQ fields, then employee number · role · active/paused · hiring or departure.
export default function EmployeeAccountSection({ profile: p, missingFields, panel }) {
  return (
    <>
      <EmployeeTypeGate profile={p} panel={panel} />
      <ViewAsButton profile={p} panel={panel} />
      <MissingFieldsAlert missingFields={missingFields} t={panel.t} />
      {/* Ligne : No d'employé · Rôle · Actif/Inactif */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <EmployeeNumberField profile={p} panel={panel} />
        <EmployeeRoleField profile={p} panel={panel} />
        <EmployeePauseField profile={p} panel={panel} />
        {needsLocation(p) && <EmployeeLocationField profile={p} panel={panel} />}
        {canSetEmployment(p, panel) && <EmployeeEmploymentField profile={p} panel={panel} />}
      </div>
    </>
  );
}
