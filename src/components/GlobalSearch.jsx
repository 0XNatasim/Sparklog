import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, BookOpen, ClipboardList, Compass, Contact, FileText, MapPin, Scale, Search, StickyNote, UserRound } from "lucide-react";
import { supabase } from "@/supabaseClient";
import { useAuth } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/components/language-provider";
import { companyDate } from "@/lib/company-time";
import { displayName } from "@/lib/display-name";
import {
  MAX_PEOPLE, MIN_QUERY, functionEntries, jobQuery, jobTarget, likePattern, personActions, recordEntries, searchFunctions, searchPeople,
  searchPersonActions, searchRecords,
} from "@/lib/global-search";
import { isAbortError, useLatestRequest } from "@/lib/latest-request";
import { MANAGER_NAV_ITEMS, visibleLeafTabs } from "@/lib/manager-nav";
import { QUERY_BUDGETS } from "@/lib/query-budgets";
import { isManagerRole } from "@/lib/roles";
import { jobStatusKey, statusBadgeVariant } from "@/lib/status";
import { useT } from "@/lib/use-t";
import { cn } from "@/lib/utils";

const PERSON_COLUMNS = "id, full_name, display_name, email, phone, employee_number, role, is_paused";
const JOB_COLUMNS = "id, user_id, job_date, ot, depart, fin, status, correction_requested_at";
const RECORD_ICONS = { contact: Contact, reference: BookOpen, form: FileText, place: MapPin, rule: Scale };
const DEBOUNCE_MS = 250;

// The lists searched in the browser: people, and the records of Configuration / Équipe this person may open. A list that
// fails is left out and reported (`failed`), the others still answer.
async function loadLists({ people, manager, forms, language }) {
  let failed = false;
  const rows = async (query) => {
    const { data, error } = await query;
    if (error) { failed = true; console.error("[search]", error); }
    return data || [];
  };
  const rules = async () => {
    try { return (await import("@/lib/pay-rules-reference")).payRulesReference(language); } catch (error) { failed = true; console.error("[search]", error); return []; }
  };
  const [profiles, references, formRows, warehouses, zones, payRules] = await Promise.all([
    people ? rows(supabase.from("profiles").select(PERSON_COLUMNS).order("full_name").limit(QUERY_BUDGETS.inventoryPeople)) : [],
    manager ? rows(supabase.from("profile_references").select("id, section, title, description, blocks").limit(QUERY_BUDGETS.profileReferences)) : [],
    forms ? rows(supabase.from("employee_forms").select("form_id, name_fr, name_en").limit(QUERY_BUDGETS.managedForms)) : [],
    manager ? rows(supabase.from("employee_groups").select("id, name").eq("is_warehouse", true).order("name").limit(100)) : [],
    manager ? rows(supabase.from("work_zones").select("id, name").order("name").limit(100)) : [],
    manager ? rules() : [],
  ]);
  return { people: profiles, references, forms: formRows, warehouses, zones, payRules, failed };
}

// The search left of the bell (V2.4.473): pages and settings, employees, jobs (OT number or day), notes, contacts…
// `bar`: a wide box on a computer (Gestion); otherwise, and always on a phone, a magnifier button.
// onOpenResult: told just before the result opens, so the shell can mount the page again.
export default function GlobalSearch({ bar = false, onOpenResult }) {
  const t = useT();
  const [open, setOpen] = useState(false);

  // Ctrl+K / ⌘K from anywhere, except on top of another dialog.
  useEffect(() => {
    const onKey = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      {bar && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t("search.open")}
          aria-haspopup="dialog"
          className="hidden h-9 w-56 shrink-0 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex lg:w-80"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="flex-1 truncate text-left">{t("search.short")}</span>
          <kbd className="rounded border bg-muted px-1.5 font-mono text-xs">Ctrl K</kbd>
        </button>
      )}
      <Button variant="ghost" size="icon" className={cn("h-11 w-11 shrink-0 sm:h-10 sm:w-10", bar && "md:hidden")} onClick={() => setOpen(true)} aria-label={t("search.open")} title={t("search.open")} aria-haspopup="dialog">
        <Search className="h-5 w-5" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && <SearchDialog onClose={() => setOpen(false)} onOpenResult={onOpenResult} />}
      </Dialog>
    </>
  );
}

function SearchDialog({ onClose, onOpenResult }) {
  const t = useT();
  const navigate = useNavigate();
  const { language } = useLanguage();
  const { role, adminSections } = useAuth();
  const manager = isManagerRole(role);
  const access = useMemo(() => {
    const can = (id, key) => visibleLeafTabs(MANAGER_NAV_ITEMS.find((item) => item.id === id), role, adminSections).some((leaf) => leaf.key === key);
    return { card: can("v3-team", "employees"), jobs: can("v3-time", "timesheets"), forms: can("v3-config", "forms") };
  }, [role, adminSections]);
  const showPeople = access.card || access.jobs;

  const [query, setQuery] = useState("");
  const [person, setPerson] = useState(null); // the employee whose pages are listed
  const [active, setActive] = useState(0);
  const [lists, setLists] = useState(null);
  const [remote, setRemote] = useState({ key: "", jobs: [], notes: [], failed: false });
  const request = useLatestRequest();
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    let alive = true;
    loadLists({ people: showPeople, manager, forms: access.forms, language }).then((next) => { if (alive) setLists(next); });
    return () => { alive = false; };
  }, [showPeople, manager, access.forms, language]);

  const people = useMemo(() => lists?.people || [], [lists]);
  const nameOf = useMemo(() => new Map(people.map((p) => [p.id, displayName(p)])), [people]);
  const functions = useMemo(() => functionEntries(role, adminSections, t), [role, adminSections, t]);
  const records = useMemo(() => (lists ? recordEntries(lists, t, language === "fr") : []), [lists, t, language]);
  const typed = query.trim();
  const ready = typed.length >= MIN_QUERY;

  // Jobs and notes are read from the database, once the typing pauses; the latest question wins.
  const remoteKey = person ? `person:${person.id}` : ready && lists ? `query:${typed}` : "";
  useEffect(() => {
    if (!remoteKey) { request.cancel(); return undefined; }
    const ticket = request.begin();
    const read = async (build) => {
      if (!build) return { rows: [], failed: false };
      const { data, error } = await build.abortSignal(ticket.signal);
      if (error && !isAbortError(error)) console.error("[search]", error);
      return { rows: data || [], failed: Boolean(error) };
    };
    const timer = setTimeout(async () => {
      const jobs = () => supabase.from("jobs").select(JOB_COLUMNS).order("job_date", { ascending: false }).order("id", { ascending: false });
      let jobBuild = null;
      let noteBuild = null;
      if (person) {
        if (access.jobs) jobBuild = jobs().eq("user_id", person.id).limit(QUERY_BUDGETS.globalSearchPersonJobs);
      } else {
        const wanted = access.jobs ? jobQuery(typed, people, companyDate()) : null;
        if (wanted) {
          jobBuild = jobs().limit(QUERY_BUDGETS.globalSearchJobs);
          if (wanted.date) jobBuild = jobBuild.eq("job_date", wanted.date);
          if (wanted.userIds) jobBuild = jobBuild.in("user_id", wanted.userIds);
          if (wanted.ot) jobBuild = jobBuild.ilike("ot", likePattern(wanted.ot));
        }
        if (manager) noteBuild = supabase.from("manager_notes").select("id, body, created_at").ilike("body", likePattern(typed)).order("created_at", { ascending: false }).limit(QUERY_BUDGETS.globalSearchNotes);
      }
      const [jobRows, noteRows] = await Promise.all([read(jobBuild), read(noteBuild)]);
      if (ticket.isCurrent()) setRemote({ key: remoteKey, jobs: jobRows.rows, notes: noteRows.rows, failed: jobRows.failed || noteRows.failed });
    }, person ? 0 : DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [remoteKey, person, typed, people, access.jobs, manager, request]);

  const searching = (ready || Boolean(person)) && (!lists || remote.key !== remoteKey);
  // Rows of an older question are not shown under the new one.
  const fresh = remote.key === remoteKey ? remote : { jobs: [], notes: [], failed: false };

  const groups = useMemo(() => {
    const jobItem = (job, withName) => ({
      id: `job:${job.id}`, icon: ClipboardList, to: jobTarget(job), label: job.ot || t("search.noOt"),
      detail: [withName && nameOf.get(job.user_id), job.job_date, job.depart && `${job.depart.slice(0, 5)}–${(job.fin || "").slice(0, 5)}`].filter(Boolean).join(" · "),
      status: jobStatusKey(job),
    });
    if (person) {
      return [
        { key: "person", items: personActions(person, role, adminSections).map((a) => ({ id: `action:${a.id}`, icon: Compass, label: t(a.labelKey), to: a.to })) },
        { key: "personJobs", items: fresh.jobs.map((job) => jobItem(job, false)) },
      ].filter((group) => group.items.length);
    }
    if (!ready) return [];
    const shortcuts = searchPersonActions(people, typed, role, adminSections, t).map((a) => ({ id: `shortcut:${a.id}`, icon: UserRound, label: `${displayName(a.person)} — ${t(a.labelKey)}`, to: a.to }));
    const found = searchPeople(people, typed).slice(0, MAX_PEOPLE).map((p) => ({ id: `person:${p.id}`, icon: UserRound, label: displayName(p), detail: [p.employee_number, p.phone].filter(Boolean).join(" · "), inactive: p.is_paused, person: p }));
    return [
      { key: "people", items: [...shortcuts, ...found] },
      { key: "functions", items: searchFunctions(functions, typed).map((f) => ({ id: `function:${f.id}`, icon: Compass, label: f.label, detail: f.trail, to: f.to })) },
      { key: "jobs", items: fresh.jobs.map((job) => jobItem(job, true)) },
      { key: "notes", items: fresh.notes.map((note) => ({ id: `note:${note.id}`, icon: StickyNote, label: note.body, detail: companyDate(new Date(note.created_at)), to: "/manager/notes?tab=mine" })) },
      { key: "records", items: searchRecords(records, typed).map((r) => ({ id: r.id, icon: RECORD_ICONS[r.kind], label: r.label, detail: r.detail, to: r.to })) },
    ].filter((group) => group.items.length);
  }, [person, ready, typed, people, functions, records, fresh.jobs, fresh.notes, nameOf, role, adminSections, t]);

  const items = groups.flatMap((group) => group.items);
  const current = Math.min(active, items.length - 1);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [current, groups]);

  function choose(item) {
    setActive(0);
    if (item.person) { setPerson(item.person); inputRef.current?.focus(); return; }
    onClose();
    onOpenResult?.();
    navigate(item.to);
  }

  function leavePerson() {
    setPerson(null);
    setActive(0);
    inputRef.current?.focus();
  }

  function onKeyDown(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length) setActive((current + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (items[current]) choose(items[current]);
    }
  }

  let index = -1;
  return (
    <DialogContent
      hideClose
      aria-describedby={undefined}
      onEscapeKeyDown={(event) => { if (person) { event.preventDefault(); leavePerson(); } }}
      className="top-2 flex max-w-2xl translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:top-[10vh] sm:max-h-[80vh]"
    >
      <DialogTitle className="sr-only">{t("search.open")}</DialogTitle>
      <div className="flex shrink-0 items-center gap-2 border-b px-3">
        <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        {/* 16px text: iPhones zoom the page on a smaller field. */}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls="global-search-results"
          aria-activedescendant={items[current] ? `search-${items[current].id}` : undefined}
          aria-autocomplete="list"
          aria-label={t("search.placeholder")}
          placeholder={t("search.placeholder")}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setPerson(null); setActive(0); }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <Button type="button" variant="ghost" size="sm" className="h-11 shrink-0 px-2 sm:h-9" onClick={onClose}>{t("search.close")}</Button>
      </div>

      {person && (
        <div className="flex shrink-0 items-center gap-2 border-b bg-muted/40 px-3 py-2">
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 sm:h-9 sm:w-9" onClick={leavePerson} aria-label={t("search.back")} title={t("search.back")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <div className="truncate font-semibold">{displayName(person)}{person.is_paused && <span className="font-normal text-muted-foreground"> ({t("search.inactive")})</span>}</div>
            <div className="truncate text-xs text-muted-foreground">
              {[person.employee_number, person.email].filter(Boolean).join(" · ")}
              {person.phone && <> · <a className="underline" href={`tel:${person.phone}`}>{person.phone}</a></>}
            </div>
          </div>
        </div>
      )}

      <div ref={listRef} id="global-search-results" role="listbox" aria-label={t("search.open")} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        {groups.map((group) => (
          <div key={group.key} role="group" aria-label={t(`search.group.${group.key}`)} className="mb-2 last:mb-0">
            <div className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground" aria-hidden="true">{t(`search.group.${group.key}`)}</div>
            {group.items.map((item) => {
              index += 1;
              const at = index;
              const Icon = item.icon;
              return (
                <div
                  key={item.id}
                  id={`search-${item.id}`}
                  role="option"
                  aria-selected={at === current}
                  onMouseMove={() => { if (at !== current) setActive(at); }}
                  onClick={() => choose(item)}
                  className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5", at === current && "bg-accent text-accent-foreground", item.inactive && "opacity-70")}
                >
                  <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{item.label}{item.inactive && <span className="font-normal text-muted-foreground"> ({t("search.inactive")})</span>}</div>
                    {item.detail && <div className="truncate text-xs text-muted-foreground">{item.detail}</div>}
                  </div>
                  {item.status && <Badge variant={statusBadgeVariant(item.status)} className="shrink-0">{t(`status.${item.status}`)}</Badge>}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div role="status" className="shrink-0 px-4 pb-3 text-sm text-muted-foreground empty:hidden">
        {!ready && !person ? t("search.hint")
          : searching ? t("search.searching")
          : fresh.failed || lists?.failed ? t("search.partial")
          : !items.length ? t("search.none", { query: typed })
          : person && access.jobs && !fresh.jobs.length ? t("search.noJobs") : ""}
      </div>
      <div className="hidden shrink-0 border-t px-4 py-2 text-xs text-muted-foreground sm:block">{t("search.keys")}</div>
    </DialogContent>
  );
}
