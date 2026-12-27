// Global search (V2.4.473): the search box left of the bell. The pure part — which functions, people, jobs and records
// a query finds and where each result opens. The screen is components/GlobalSearch.jsx.
// Access: a function is listed only when the menu would open it (same rules as manager-nav.js), so the search never
// offers a page the person cannot reach; the rows themselves come through RLS.
import { displayName } from "./display-name";
import {
  MANAGER_NAV, MANAGER_NAV_ITEMS, MANAGER_SUBPAGES, canOpenNavItem, visibleLeafTabs, visibleSections, visibleTabs,
} from "./manager-nav";
import { isManagerRole, isSubcontractorRole } from "./roles";

export const MIN_QUERY = 2;
// An OT number (or its last digits) and a phone need a few characters to mean something.
export const MIN_OT_QUERY = 3;
export const MAX_FUNCTIONS = 8;
export const MAX_PEOPLE = 8;
export const MAX_RECORDS = 5;

export const fold = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’‘`´]/g, "'");

// Little words nobody means to search on (« fiche de Alex », « heures du 12 décembre »).
const STOP_WORDS = new Set(["de", "du", "des", "d", "la", "le", "les", "l", "un", "une", "a", "au", "aux", "et", "en", "pour", "the", "of", "for", "to"]);

const tokens = (value) => fold(value).split(/[^a-z0-9@.+]+/).filter(Boolean);
export function queryWords(query) {
  const all = tokens(query);
  const useful = all.filter((word) => !STOP_WORDS.has(word));
  return useful.length ? useful : all;
}

// ── Functions (pages, tabs, settings) ───────────────────────────────────────
// Other words people use for a page, by menu id or tab key. French and English together: the screen can be in either.
const KEYWORDS = {
  todo: "approuver approbation valider soumis attente approve pending",
  receipts: "preuve photo recu stationnement souper repas parking meal proof receipt supper",
  ocr: "lecture capture britton comparaison",
  expenses: "remboursement compte facture refund claim",
  live: "equipe instantane presence team snapshot",
  timesheets: "heures fiches jobs ot temps hours timesheet",
  unlock: "debloquer deverrouiller reouvrir journee retard unlock",
  missing: "oubli manquant absent missing",
  notes: "rappel memo reminder",
  foreman: "rapport chantier report",
  "payroll-week": "paye salaire comptabiliser depot direct payroll salary",
  "payroll-week-v2": "paye salaire comptabiliser payroll salary",
  stubs: "paye talon bulletin releve paystub stub cumulatif",
  das: "remise gouvernement impot deductions source remittance",
  roe: "cessation depart mise a pied assurance emploi roe",
  calcul: "simulation essai paye calculator",
  employees: "employe personne dossier nas telephone taux embauche ajouter depart profil worker staff hire",
  absences: "conge vacances maladie ferie holiday vacation leave",
  warehouses: "depot warehouse",
  zones: "region territoire area",
  inventory: "stock piece materiel appareil thermostat hilo parts",
  "inventory-minimums": "stock seuil bas low",
  "inventory-month-end": "stock decompte count",
  accidents: "blessure cnesst incident sst injury",
  messages: "annonce avis notification message envoyer texto broadcast send",
  costs: "rentabilite marge cout employeur profit margin",
  stats: "efficacite classement performance graphique statistics",
  period: "total heures mois totals",
  downloads: "exporter zip excel pdf fichier telecharger export file",
  ccq: "rapport mensuel exporter monthly report",
  "sheet-resend": "google feuille renvoyer spreadsheet",
  "pay-conditions": "prime chef equipe option trajet premium leader",
  "payroll-rates": "km kilometre repas retraite medic syndicat rate mileage",
  "statutory-rates": "impot rrq ae rqap fss cnesst tax",
  "ccq-rates": "salaire horaire convention annexe wage",
  "pay-rules": "convention regle temps supplementaire souper overtime rule",
  settings: "configuration delai options retention",
  "ot-presets": "bon travail liste predefini preset",
  forms: "formulaire document lien form",
  references: "document guide aide aide-memoire",
  contacts: "telephone courriel fournisseur phone email",
  "advanced-audit": "historique action modification activite log",
  "advanced-health": "panne serveur base sante status outage",
  "advanced-emergency": "saisie main urgence",
  "advanced-travel-rules": "trajet deplacement km kilometre frais mileage travel",
};

// Panels inside Paramètres, searched by their own title.
const SETTINGS_PANELS = ["settings.anomalies.title", "employees.globalRetention", "settings.proofCheck.title", "settings.sendBack.title", "timeRules.deadline", "timeRules.ccqCalendar"];

const OWN_PAGES = [["/form", "nav.form", "saisir heures punch entry"], ["/history", "nav.history", "mes fiches"], ["/week", "nav.week", "mes heures"], ["/profile", "nav.profile", "mon compte mot passe password theme"]];

// Every page, tab and section this person may open: { id, label, trail, to, keywords }.
export function functionEntries(role, adminSections, t) {
  const entries = [];
  const add = (id, key, label, trail, to) => entries.push({ id, label, trail: [...new Set(trail)].filter((part) => part && part !== label).join(" › "), to, keywords: KEYWORDS[key] || "" });
  const query = (params) => new URLSearchParams(params).toString();
  for (const group of MANAGER_NAV) {
    for (const item of group.items) {
      if (!canOpenNavItem(role, adminSections, item)) continue;
      const groupLabel = t(group.labelKey);
      const page = t(item.labelKey);
      const path = `/manager/${item.path}`;
      const tabs = visibleTabs(item, role, adminSections);
      // A tab named like its page (Employés › Employés) is the page itself.
      if (!tabs.some((tabItem) => t(tabItem.labelKey) === page)) add(item.id, item.id, page, [groupLabel], path);
      for (const tabItem of tabs) {
        const sections = visibleSections(tabItem, role, adminSections);
        const tabLabel = t(tabItem.labelKey);
        // A group tab (Configuration › Paie) only holds its sections: they are listed, not the group.
        if (!sections.length) add(`${item.id}:${tabItem.key}`, tabItem.key, tabLabel, [groupLabel, page], `${path}?${query({ tab: tabItem.key })}`);
        for (const section of sections) {
          const to = `${path}?${query({ tab: tabItem.key, sub: section.key })}`;
          add(`${item.id}:${tabItem.key}:${section.key}`, section.key, t(section.labelKey), [groupLabel, page, tabLabel], to);
          if (section.key === "settings") for (const key of SETTINGS_PANELS) add(`settings:${key}`, key, t(key), [page, tabLabel, t(section.labelKey)], to);
        }
      }
    }
  }
  for (const item of MANAGER_SUBPAGES) {
    if (canOpenNavItem(role, adminSections, item)) add(item.id, item.id, t(item.labelKey), [t(MANAGER_NAV_ITEMS.find((parent) => parent.id === item.parent).labelKey)], `/manager/${item.path}`);
  }
  for (const [to, key, keywords] of OWN_PAGES) entries.push({ id: to, label: t(key), trail: t("search.mySpace"), to, keywords });
  return entries;
}

const singular = (word) => word.replace(/s$/, "");

// How well one text answers the words: each word must start a word of the label (best), the trail or the keywords.
function score(entry, words) {
  const label = tokens(entry.label);
  const other = [...tokens(entry.trail), ...tokens(entry.keywords)];
  let total = 0;
  for (const word of words) {
    if (label.some((part) => singular(part) === singular(word))) total += 4;
    else if (label.some((part) => part.startsWith(word))) total += 3;
    else if (other.some((part) => part.startsWith(word))) total += 1;
    else return 0;
  }
  // The label starts with what was typed; between two equal ones, the shorter label.
  return total + (label[0]?.startsWith(words[0]) ? 1 : 0) - label.length / 100;
}

export function searchFunctions(entries, query, limit = MAX_FUNCTIONS) {
  const words = queryWords(query);
  if (!words.length) return [];
  return entries.map((entry) => ({ entry, points: score(entry, words) })).filter((hit) => hit.points > 0)
    .sort((a, b) => b.points - a.points).slice(0, limit).map((hit) => hit.entry);
}

// ── People ──────────────────────────────────────────────────────────────────
function personMatches(person, word) {
  const hay = fold([person.display_name, person.full_name, person.email, person.employee_number].filter(Boolean).join(" "));
  if (hay.includes(word)) return true;
  return /^\d{3,}$/.test(word) && String(person.phone || "").replace(/\D/g, "").includes(word);
}

// Active people first, then by name.
const byActiveThenName = (a, b) => Number(Boolean(a.is_paused)) - Number(Boolean(b.is_paused)) || displayName(a).localeCompare(displayName(b), "fr-CA");

export function searchPeople(people, query) {
  // « (514) 555-0100 » typed as a phone number is one word, not three.
  const phone = /^[\d\s().+-]{7,}$/.test(query.trim()) ? query.replace(/\D/g, "") : "";
  const words = phone ? [phone] : queryWords(query);
  if (!words.length) return [];
  return (people || []).filter((person) => words.every((word) => personMatches(person, word))).sort(byActiveThenName);
}

// Everything that opens on one person. The keys are also the words of « Alex talon ».
export function personActions(person, role, adminSections) {
  const byId = (id) => MANAGER_NAV_ITEMS.find((item) => item.id === id);
  const can = (id, key) => visibleLeafTabs(byId(id), role, adminSections).some((leaf) => leaf.key === key);
  const manager = isManagerRole(role);
  const paid = !isSubcontractorRole(person.role);
  const emp = encodeURIComponent(person.id);
  const as = `?employee=${emp}&employeeName=${encodeURIComponent(displayName(person))}`;
  return [
    can("v3-team", "employees") && { id: "card", labelKey: "search.person.card", to: `/manager/v3/team?tab=employees&emp=${emp}`, keywords: "dossier profil employe ccq impots nas telephone" },
    can("v3-time", "timesheets") && { id: "timesheets", labelKey: "search.person.timesheets", to: `/manager/v3/time?tab=timesheets&emp=${emp}`, keywords: "heures jobs ot temps" },
    manager && { id: "week", labelKey: "search.person.week", to: `/week${as}`, keywords: "heures total" },
    manager && { id: "history", labelKey: "search.person.history", to: `/history${as}`, keywords: "jobs fiches" },
    paid && can("v3-pay-history", "stubs") && { id: "stubs", labelKey: "search.person.stubs", to: `/manager/v3/pay-history?tab=stubs&emp=${emp}`, keywords: "paye paie salaire cumulatif" },
    paid && can("v3-config", "pay-conditions") && { id: "pay-conditions", labelKey: "search.person.payConditions", to: `/manager/v3/config?tab=pay&sub=pay-conditions&emp=${emp}`, keywords: "prime trajet options paye" },
    manager && { id: "view-as", labelKey: "employees.viewAs", to: `/form${as}`, keywords: "saisie" },
  ].filter(Boolean);
}

// « Alex talon », « heures Alex »: some words name one or two people, the others one of their pages.
export function searchPersonActions(people, query, role, adminSections, t) {
  const words = queryWords(query);
  if (words.length < 2) return [];
  const isName = (word) => word.length >= MIN_QUERY && (people || []).some((person) => tokens(`${person.display_name || ""} ${person.full_name || ""}`).some((part) => part.startsWith(word)));
  const names = words.filter(isName);
  const rest = words.filter((word) => !isName(word));
  if (!names.length || !rest.length) return [];
  const found = searchPeople(people, names.join(" "));
  if (found.length > 3) return [];
  return found.flatMap((person) => personActions(person, role, adminSections)
    .filter((action) => score({ label: t(action.labelKey), trail: "", keywords: action.keywords }, rest) > 0)
    .map((action) => ({ ...action, id: `${person.id}:${action.id}`, person })));
}

// ── Jobs ────────────────────────────────────────────────────────────────────
const MONTHS = [["jan"], ["fev", "feb"], ["mar"], ["avr", "apr"], ["mai", "may"], ["juin", "jun"], ["juil", "jul"], ["aou", "aug"], ["sep"], ["oct"], ["nov"], ["dec"]];
const pad = (value) => String(value).padStart(2, "0");
function validDate(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}
const addDays = (iso, days) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

// A day written in the query, and the words left: « Alex 12 décembre » → { date, rest: "alex" }. Without a year, the
// latest such day that is not in the future.
export function parseQueryDate(query, today) {
  const text = fold(query);
  const take = (match, date) => (date ? { date, rest: text.replace(match, " ").replace(/\s+/g, " ").trim() } : null);
  const iso = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  const none = { date: null, rest: text.trim() };
  if (iso) return take(iso[0], validDate(+iso[1], +iso[2], +iso[3])) || none;
  const near = text.match(/\b(aujourd'?hui|today|hier|yesterday)\b/);
  if (near) return take(near[0], /^(h|y)/.test(near[0]) ? addDays(today, -1) : today);
  const written = text.match(/\b(\d{1,2})(?:er|st|nd|rd|th)?\s+([a-z]{3,9})\.?(?:\s+(\d{4}))?\b/)
    || text.match(/\b()([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/);
  if (!written) return none;
  const dayFirst = Boolean(written[1]);
  const day = +(dayFirst ? written[1] : written[3]);
  const year = dayFirst ? written[3] : written[4];
  const month = MONTHS.findIndex((names) => names.some((name) => written[2].startsWith(name))) + 1;
  if (!month || !isMonthWord(written[2])) return none;
  let date = validDate(year ? +year : +today.slice(0, 4), month, day);
  if (date && !year && date > today) date = validDate(+today.slice(0, 4) - 1, month, day);
  return take(written[0], date) || none;
}
const MONTH_WORDS = "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre january february march april may june july august september october november december".split(" ");
// « 12 mar », « 12 mars », but not « 12 marteau ».
function isMonthWord(word) {
  return MONTH_WORDS.some((month) => month.startsWith(word));
}

// What to ask the jobs table: a day (of the people named with it, if any), an OT number, or nothing.
export function jobQuery(query, people, today) {
  const { date, rest } = parseQueryDate(query, today);
  if (date) {
    const words = queryWords(rest);
    if (!words.length) return { date, userIds: null, ot: null };
    const found = searchPeople(people, words.join(" "));
    return found.length ? { date, userIds: found.slice(0, 50).map((person) => person.id), ot: null } : null;
  }
  const ot = query.trim();
  return ot.length >= MIN_OT_QUERY ? { date: null, userIds: null, ot } : null;
}

// A LIKE pattern of the typed text as is: % and _ are escaped, and * (PostgREST's own wildcard) is dropped.
export const likePattern = (text) => `%${String(text).replace(/\*/g, "").replace(/[\\%_]/g, "\\$&")}%`;

export const jobTarget = (job) => `/manager/v3/time?${new URLSearchParams({ tab: "timesheets", emp: job.user_id, date: job.job_date, job: job.id })}`;

// ── Records already loaded (contacts, references, forms, entrepôts, zones, pay rules) ─
export function recordEntries({ references = [], forms = [], warehouses = [], zones = [], payRules = [] }, t, fr) {
  const config = (tab, sub) => `/manager/v3/config?tab=${tab}&sub=${sub}`;
  const entries = [];
  for (const ref of references) {
    const blocks = Array.isArray(ref.blocks) ? ref.blocks : [];
    if (ref.section === "contacts") {
      blocks.forEach((block, index) => {
        if (block?.type !== "contact") return;
        entries.push({ id: `contact:${ref.id}:${index}`, kind: "contact", label: block.name || block.phone || block.email || "", detail: [ref.title, block.role, block.phone].filter(Boolean).join(" · "), keywords: [block.email, block.note, String(block.phone || "").replace(/\D/g, "")].join(" "), to: config("refs", "contacts") });
      });
    } else entries.push({ id: `reference:${ref.id}`, kind: "reference", label: ref.title || "", detail: t("mgr.nav.references"), keywords: ref.description || "", to: config("refs", "references") });
  }
  for (const form of forms) entries.push({ id: `form:${form.form_id}`, kind: "form", label: (fr ? form.name_fr || form.name_en : form.name_en || form.name_fr) || "", detail: t("mgr.nav.forms"), keywords: `${form.name_fr || ""} ${form.name_en || ""}`, to: config("entry", "forms") });
  for (const place of warehouses) entries.push({ id: `warehouse:${place.id}`, kind: "place", label: place.name, detail: t("mgr.nav3.tab.warehouses"), keywords: "", to: "/manager/v3/team?tab=groupings&sub=warehouses" });
  for (const place of zones) entries.push({ id: `zone:${place.id}`, kind: "place", label: place.name, detail: t("mgr.nav3.tab.zones"), keywords: "", to: "/manager/v3/team?tab=groupings&sub=zones" });
  for (const group of payRules) for (const row of group.rows) {
    entries.push({ id: `rule:${group.id}:${row.id}`, kind: "rule", label: row.label, detail: `${t("mgr.nav.payRules")} · ${row.value ?? ""}`, keywords: "", to: `${config("pay", "pay-rules")}&q=${encodeURIComponent(row.label)}` });
  }
  return entries;
}

// A pay rule is found by its own name: « paie » must not list every row of Règles de paie.
export function searchRecords(entries, query, limit = MAX_RECORDS) {
  return searchFunctions(entries.map((entry) => ({ ...entry, trail: entry.kind === "rule" ? "" : entry.detail })), query, limit);
}
