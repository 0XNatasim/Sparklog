// Reference sheet of every pay rule SparkLog applies: the value in force (read from the
// code constants, so the sheet cannot drift from the calculation), the per-employee option
// that changes it, its status and its source. Shown in Gestion › Avancé › Règles de paie.
//
// Status: "source" — primary source cited (convention, CCQ, ACQ, Revenu Québec, CRA);
//         "messier" — owner (interim payroll authority) decision, beyond or without a source;
//         "review"  — value in use but still to confirm;
//         "missing" — data the employer must still supply (the calculation stays requires_review).
import { ENGINE_VERSION, MEAL_OVERTIME_MINUTES, MEAL_AFTER_DAILY_WORK_MINUTES, CONGES_INDEMNITY_RATES, DAY_ROUNDING, RESIDENTIAL_MEAL_AMOUNT, RETURN_WITH_BENEFITS } from "./payroll-calculations";
import { DEFAULT_STORAGE_AMOUNT } from "./weekly-allowances";
import {
  CCQ_ELECTRICIAN_IC_C3, CCQ_PRELEVEMENT_RATE, CCQ_CAISSE_EDUCATION_PER_HOUR, MEDIC_RATES, medicRatesOn, medicTaxRateOn,
} from "../payroll/ccq-benefits.js";
import { SHIFT_PREMIUM_RATES } from "../payroll/earnings.js";
import { RULE_VERSION, RRQ, EI, RQAP, FSS, LABOUR_STANDARDS, WORKFORCE_FUND, CNESST } from "../payroll/rules/2026.js";

const REPO = "https://github.com/0XNatasim/Sparklog/blob/main/";
export const PAY_RULE_DOCS = {
  convention: { label: "Convention collective ICI 2025-2029 (ACQ)", url: `${REPO}sources/convention-collective-ici-2025-2029.pdf` },
  residential: { label: "Convention collective résidentiel 2025-2029 (CCQ)", url: "https://www.ccq.org/fr-CA/loi-r20/conventions-collectives/conventions-collectives/residentiel" },
  acq: { label: "ACQ — Taux horaires suggérés, 26 avril 2026", url: `${REPO}sources/acq-grilles-taux-ici-2026-04-26.pdf` },
  ccqTaxable: { label: "CCQ — Avantages imposables ICI 2026-2027", url: `${REPO}sources/Tableau-Institutionnel-Commercial-2026-2027.pdf` },
  ccqDues: { label: "CCQ — Cotisations syndicales", url: "https://www.ccq.org/fr-CA/avantages-sociaux/salaire-taux/cotisations-syndicales" },
  ccqMay2026: { label: "CCQ — Rapport mensuel de mai 2026 (20 avril 2026)", url: "https://www.ccq.org/fr-CA/Nouvelles/2026/cc-rapport-mensuel-mai-2026" },
  tp1015g: { label: "Revenu Québec — TP-1015.G (2026-01)", url: `${REPO}sources/TP-1015.G(2026-01).pdf` },
  tp1015f: { label: "Revenu Québec — TP-1015.F (2026-01)", url: `${REPO}sources/TP-1015.F(2026-01).pdf` },
  t4127: { label: "ARC — T4127 (janvier 2026)", url: `${REPO}sources/t4127-01-26f.pdf` },
  t4127y27: { label: "ARC — T4127 (janvier 2027)", url: `${REPO}sources/t4127-01-27f.pdf` },
  referenceIndex: { label: "sources/README.md (index des documents sources)", url: `${REPO}sources/README.md` },
  rules: { label: "docs/rules/compensation-rules.md", url: `${REPO}docs/rules/compensation-rules.md` },
  lntCnt: { label: "Loi sur les normes du travail (N-1.1), art. 39.0.1", url: `${REPO}sources/N-1.1.pdf` },
  le3902: { label: "Revenu Québec — LE-39.0.2 (2027-01)", url: `${REPO}sources/LE-39.0.2(2027-01).pdf` },
  cnesstMax: { label: "CNESST — Salaire maximum annuel assurable", url: `${REPO}sources/cnesst-salaire-maximum-annuel-assurable.md` },
  cnesstWeekly: { label: "CNESST — Base hebdomadaire (construction)", url: `${REPO}sources/cnesst-base-hebdomadaire.md` },
  eiAct: { label: "Loi sur l'assurance-emploi (L.C. 1996, ch. 23)", url: "https://laws-lois.justice.gc.ca/fra/lois/e-5.6/" },
};

export const PAY_RULE_STATUSES = ["source", "messier", "review", "missing"];

function formatters(lang) {
  const locale = lang === "fr" ? "fr-CA" : "en-CA";
  const money = (v, digits = 2) => new Intl.NumberFormat(locale, { style: "currency", currency: "CAD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
  const pct = (v, digits = 2) => `${new Intl.NumberFormat(locale, { minimumFractionDigits: 0, maximumFractionDigits: digits }).format(v * 100)} %`;
  const hours = (min) => { const h = Math.floor(min / 60), m = min % 60; return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`; };
  return { money, pct, hours };
}

// Returns [{ id, title, rows: [{ id, label, value, detail, option, status, sources }] }] in `lang`.
// `context` (optional) brings what is saved in Paramètres › Paie so the employer rows show the
// real values: { employerSettings: payroll_employer_settings row, taxForms: { filled, total } }.
export function payRulesReference(lang = "fr", context = {}) {
  const fr = lang === "fr";
  const L = (frText, enText) => (fr ? frText : enText);
  const { money, pct, hours } = formatters(lang);
  const c3 = CCQ_ELECTRICIAN_IC_C3;
  const medicNow = medicRatesOn();
  const [medicFirst, medicNext] = MEDIC_RATES;
  const lv = c3.levels;
  const apprentices = ["apprentice1", "apprentice2", "apprentice3", "apprentice4"];
  const ccqTax = medicTaxRateOn();
  const settings = context.employerSettings || null;
  const payroll = settings?.annual_payroll_estimate == null ? null : Number(settings.annual_payroll_estimate);
  const cnesstPer100 = settings?.cnesst_rate_per_100 == null ? null : Number(settings.cnesst_rate_per_100);
  const cnesstMaxFr = Object.entries(CNESST.weeklyMaximumInsurable).map(([y, v]) => `${money(v, 2)} (${y})`).join(", ");
  const cnesstBaseFr = `Cotisé chaque semaine sur le salaire + temps supplémentaire + 13 % + avantage imposable CCQ, plafonné au maximum hebdomadaire : ${cnesstMaxFr}. Le reste est l'excédent, non cotisé.`;
  const cnesstBaseEn = `Assessed each week on wages + overtime + 13 % + CCQ taxable benefit, capped at the weekly maximum: ${cnesstMaxFr}. The rest is the excess, not assessed.`;
  const taxForms = context.taxForms || { filled: 0, total: 0 };
  const where = L("À saisir dans Configuration › Paramètres › Paie.", "Enter it in Configuration › Settings › Payroll.");

  return [
    {
      id: "hours",
      title: L("Heures et temps supplémentaire", "Hours and overtime"),
      rows: [
        { id: "regular", label: L("Heures normales", "Regular hours"), value: L("8 h par jour, 40 h par semaine (lun.–ven.)", "8 h per day, 40 h per week (Mon–Fri)"),
          detail: L("Au-delà de 8 h de travail dans la journée, c'est du temps supplémentaire.", "Work beyond 8 h in a day is overtime."), status: "source", sources: [["convention", "20.02 1), 2)"], ["convention", "21.01"]] },
        { id: "residential", label: L("Fiche en résidentiel", "Residential sheet"), value: L("Léger : 10 h par jour, temps sup. à 1,5× · Lourd : 8 h par jour, temps sup. à 2×", "Light: 10 h per day, overtime at 1.5× · Heavy: 8 h per day, overtime at 2×"),
          detail: L(`Le gestionnaire choisit « Résid. léger » ou « Résid. lourd » sur la fiche. Lourd : bâtiment neuf de plus de 4 étages, ou existant de plus de 6 étages. 40 h au plus au taux simple dans la semaine. Taux des annexes R et R1. Chef d'équipe : 5 % (léger) ou 7 % (lourd) du taux, sur chaque heure, au lieu de son montant habituel. Souper : ${money(RESIDENTIAL_MEAL_AMOUNT)} sur reçu, à plus de 10 h de travail. La réserve d'heures (facultative) n'est pas codée.`,
            `The manager picks light or heavy residential on the sheet. Heavy: new building of more than 4 storeys, or existing one of more than 6. At most 40 h at the simple rate in the week. Rates of appendices R and R1. Team leader: 5% (light) or 7% (heavy) of the rate, on every hour, instead of the usual amount. Supper: ${money(RESIDENTIAL_MEAL_AMOUNT)} on receipt, above 10 h of work. The (optional) reserve of hours is not coded.`), status: "source", sources: [["residential", "1.01 9) 10), 18.02, 18.05 3), 19.02, 22.08"]] },
        { id: "ten-hour", label: L("4 jours de 10 h", "4 days of 10 h"), value: L("Désactivé par défaut", "Off by default"),
          detail: L("Option cochée : le temps supplémentaire commence après 10 h de travail dans la journée au lieu de 8 h. La preuve de temps supp. est demandée après 10 h et il n'y a aucun souper. Les autres règles (taux, samedi, dimanche, fériés, retour) ne changent pas. Sans effet pour un sous-traitant ou un contremaître.", "Option on: overtime starts after 10 h of work in the day instead of 8 h. The overtime proof is asked after 10 h and there is no supper. The other rules (rates, Saturday, Sunday, holidays, return) do not change. No effect for a subcontractor or a foreman."),
          option: "ten_hour_days", optionText: L("« 4 jours de 10 h »", "“4 days of 10 h”"), status: "messier", sources: [["rules", ""]] },
        { id: "ot", label: L("Taux du temps supplémentaire", "Overtime rates"), value: L("1re heure de la semaine à 1,5×, ensuite 2×", "First hour of the week at 1.5×, then 2×"),
          detail: L("La 1re heure à 1,5× compte une seule fois par semaine (dimanche → samedi).", "The 1.5× hour is counted once per week (Sunday → Saturday)."), option: "overtime_first_hour_double",
          optionText: L("« 1re heure sup. à temps double » : tout le temps sup. à 2×.", "“First OT hour at double time”: all overtime at 2×."), status: "source", sources: [["convention", "21.02 a)"]] },
        { id: "shift", label: L("Travail de soir ou de nuit", "Evening or night work"), value: L(`2e et 3e équipe : +${pct(SHIFT_PREMIUM_RATES.IC.EQ2)} · Horaire déplacé : +${pct(SHIFT_PREMIUM_RATES.IC.DEPL)} · Hors horaire : temps sup.`, `2nd and 3rd shift: +${pct(SHIFT_PREMIUM_RATES.IC.EQ2)} · Moved schedule: +${pct(SHIFT_PREMIUM_RATES.IC.DEPL)} · Out of hours: overtime`),
          detail: L(`Le gestionnaire choisit l'horaire sur la fiche ; « Jour » par défaut, et l'app ne le devine jamais avec les heures. Une fiche « Jour » avec des heures avant 6 h ou après 18 h, sans preuve de temps sup., ou qui passe minuit, donne une alerte, qu'un gestionnaire peut fermer avec « Heures correctes, payer normalement » ; rien n'est ajouté à la paie à cause de l'heure. La prime est payée sur chaque heure travaillée, temps sup. compris, sans être majorée, et compte dans le 13 %. Pas de prime sur le retour. Semaine de 40 h au plus au taux simple. Un quart du vendredi qui finit le samedi reste au taux simple ; les heures du dimanche ou d'un férié sont à 2×. Moins de 8 h de repos après du temps sup. : le temps sup. continue. Industriel : ${pct(SHIFT_PREMIUM_RATES.IND.EQ2)} et ${pct(SHIFT_PREMIUM_RATES.IND.DEPL)} ; résidentiel : ${pct(SHIFT_PREMIUM_RATES.RES.EQ2)} ; génie civil : ${pct(SHIFT_PREMIUM_RATES.GCV.EQ2)}. Prime sur les heures sup. : à confirmer par le spécialiste.`,
            `The manager picks the schedule on the sheet; “Day” by default, and the app never guesses it from the hours. A “Day” sheet with hours before 6:00 or after 18:00 and no overtime proof, or that crosses midnight, raises an alert, which a manager can close with “Hours are right, pay normally”; the clock time adds nothing to the pay. The premium is paid on every hour worked, overtime included, never multiplied, and counts in the 13%. No premium on return time. At most 40 h a week at the simple rate. A Friday shift that ends on Saturday stays at the simple rate; Sunday and holiday hours are at 2×. Less than 8 h of rest after overtime: overtime goes on. Industrial: ${pct(SHIFT_PREMIUM_RATES.IND.EQ2)} and ${pct(SHIFT_PREMIUM_RATES.IND.DEPL)}; residential: ${pct(SHIFT_PREMIUM_RATES.RES.EQ2)}; civil engineering: ${pct(SHIFT_PREMIUM_RATES.GCV.EQ2)}. Premium on overtime hours: to be confirmed by the specialist.`), status: "review", sources: [["convention", "20.06, 20.07 2), 21.01, 22.01, 22.02 2) e), 22.04"], ["rules", "SHIFT"]] },
        { id: "weekend", label: L("Samedi, dimanche, fériés", "Saturday, Sunday, holidays"), value: L("Samedi : tout en temps sup. · Dimanche et fériés : 2× dès la 1re heure", "Saturday: all overtime · Sunday and holidays: 2× from the first hour"),
          detail: L("Samedi : la 1re heure sup. de la semaine reste à 1,5× si elle n'a pas servi, le reste à 2×. Dimanche/férié : n'utilise pas l'heure à 1,5×. Fériés : liste des congés de l'entreprise. Le retour ces jours-là n'a pas d'avantages. La saisie employé reste bloquée ces jours-là (sauf feuille d'urgence).", "Saturday: the week's first overtime hour stays at 1.5× if unused, the rest at 2×. Sunday/holiday: does not use the 1.5× hour. Holidays: the company holiday list. Return time on those days has no benefits. Employee entry stays blocked on those days (except the emergency timesheet)."), status: "source", sources: [["convention", "21.01, 21.02 b)"]] },
        { id: "first-trip", label: L("1er trajet de la journée", "First trip of the day"), value: L("Payé (par défaut)", "Paid (default)"),
          detail: L("Option cochée : le Départ → Arrivée du 1er job n'est pas payé et ne compte pas dans le 8 h — sauf si ce 1er job fait 65 km ou plus : son trajet est alors payé (depuis le 11 octobre).", "Option on: the first job's Départ → Arrivée is unpaid and left out of the 8 h — unless that first job is 65 km or more: its trip is then paid (from 11 October)."), option: "first_trip_unpaid",
          optionText: L("« 1er trajet non payé »", "“First trip unpaid”"), status: "messier", sources: [["convention", "20.01 1)"], ["rules", ""]] },
        { id: "return", label: L("Temps de retour à l'entrepôt", "Return-to-warehouse time"), value: L("Jamais du temps sup. ; taux simple sans avantages", "Never overtime; base rate without benefits"),
          detail: L(`Option cochée (bonus Messier) : avec avantages tant que le temps régulier de la semaine (travail + retour) ≤ 40 h, moins 8 h par férié du lundi au vendredi (32 h la semaine de l'Action de grâce) ; le travail passe d'abord, une journée peut dépasser 8 h ; le reste sans avantages. Pour les journées depuis le ${RETURN_WITH_BENEFITS.startDate} (semaine 42) ; avant, sans avantages.`, `Option on (Messier bonus): with benefits while the week's regular time (work + return) ≤ 40 h, minus 8 h per Monday–Friday holiday (32 h in Thanksgiving week); work comes first, a day may go past 8 h; the rest without benefits. For days from ${RETURN_WITH_BENEFITS.startDate} (week 42); before that, without benefits.`), option: "return_with_benefits_to_8h",
          optionText: L("« Temps de retour avec avantages sociaux jusqu'à 40 h par semaine »", "“Return time with social benefits up to 40 h per week”"), status: "messier", sources: [["convention", "23.04 2) a), 23.15"], ["rules", "RETURN"]] },
        { id: "rounding", label: L("Arrondi des journées", "Day rounding"), value: L(`Au ${DAY_ROUNDING.stepMinutes} min le plus proche, avec un compteur par employé`, `To the nearest ${DAY_ROUNDING.stepMinutes} min, with a counter per employee`),
          detail: L(`Chaque journée (travail + retour) est payée au ${DAY_ROUNDING.stepMinutes} min le plus proche ; la différence passe au compteur et se reporte à la journée suivante (jamais remis à zéro). Ex. : lundi 8 h 07 → 8 h 00 (compteur −7), mardi 7 h 53 → 8 h 00 (compteur 0) ; 8 h 08 → 8 h 15 (+7, payé en plus). Les minutes ajoutées ou enlevées vont au temps de retour s'il y en a ; sinon à la fin du travail (temps sup. au-delà de 8 h). Depuis le ${DAY_ROUNDING.startDate} (semaine 43, compteur à 0).`, `Each day (work + return) is paid to the nearest ${DAY_ROUNDING.stepMinutes} min; the difference goes to the counter and carries to the next day (never reset). E.g. Monday 8:07 → 8:00 (counter −7), Tuesday 7:53 → 8:00 (counter 0); 8:08 → 8:15 (+7, paid more). The minutes added or removed go to the return time when there is some; otherwise to the end of the work (overtime past 8 h). Since ${DAY_ROUNDING.startDate} (week 43, counter at 0).`),
          status: "messier", sources: [] },
        { id: "lunch", label: L("Dîner", "Lunch"), value: L("½ h ou 1 h non payée", "½ h or 1 h unpaid"),
          detail: L("Les employés l'enlèvent déjà de leur saisie Départ → Fin.", "Employees already leave it out of their Départ → Fin entries."), status: "source", sources: [["convention", "20.02 3)"]] },
        { id: "subcontractor", label: L("Sous-traitants", "Subcontractors"), value: L("Taux simple jusqu'à 8 h, taux double négocié au-delà", "Simple rate up to 8 h, negotiated double rate beyond"),
          detail: L("Pas de palier à 1,5× ; retour toujours au taux simple ; options verrouillées.", "No 1.5× tier; return always at the simple rate; options locked."), status: "messier", sources: [["rules", ""]] },
      ],
    },
    {
      id: "wages",
      title: L("Salaire, primes et indemnités", "Wages, premiums and allowances"),
      rows: [
        { id: "wage", label: L("Taux horaire électricien (C3)", "Electrician hourly rate (C3)"),
          value: `${L("Compagnon", "Journeyman")} ${money(lv.journeyman.hourlyWage)} · ${apprentices.map((k, i) => `${L("P", "P")}${i + 1} ${money(lv[k].hourlyWage)}`).join(" · ")}`,
          detail: L(`En vigueur du ${c3.effectiveFrom} au ${c3.effectiveTo}. La paie d'un employé CCQ prend le taux de la CCQ en vigueur la semaine payée (niveau, annexe ; relevé chaque matin), jamais le taux de sa fiche (décision du 2026-12-11) ; cette grille sert seulement de repli avant le premier relevé. Bureau, propriétaire, sous-traitant et paie fixe gardent le taux de leur fiche.`, `In force ${c3.effectiveFrom} to ${c3.effectiveTo}. A CCQ employee's pay takes the CCQ rate in force for the paid week (level, appendix; read every morning), never the profile rate (decision 2026-12-11); this grid is only the fallback before the first reading. Office, owner, subcontractor and fixed pay keep their profile rate.`), status: "source", sources: [["convention", "annexe C"], ["acq", "col. (1)"]] },
        { id: "fixed-pay", label: L("Paie fixe hebdomadaire", "Fixed weekly pay"), value: L("Heures fixes × taux horaire chaque semaine, avec ou sans job", "Fixed hours × hourly rate every week, with or without jobs"),
          detail: L("Une ligne « Régulier à taux horaire », sans avantages CCQ ni 13 % ; les km des jobs restent remboursés.", "One « Régulier à taux horaire » line, no CCQ benefits or 13%; the jobs' km are still reimbursed."),
          option: "fixed_weekly_hours", optionText: L("Heures et date de début (Paramètres › Paie)", "Hours and start date (Settings › Payroll)"), status: "messier", sources: [] },
        { id: "premium", label: L("Prime à l'embauche (hors CCQ)", "Hiring premium (non-CCQ)"), value: L("Montant $/h par employé (ex. 4,06 $)", "Per-employee $/h (e.g. $4.06)"),
          detail: L("Accordée à l'embauche, sans lien avec un rôle de chef d'équipe (décision du 2026-12-30). Payée sur les heures normales ; hors 13 % et hors prélèvement CCQ, comme sur les talons Messier. Option cochée : aussi en heures sup., majorée ×1,5 / ×2.", "Given at hiring, not tied to a team-leader role (decision of 2026-12-30). Paid on regular hours; outside the 13% and the CCQ levy, as on Messier's stubs. Option on: also on overtime, multiplied ×1.5 / ×2."),
          option: "team_leader_premium_overtime", optionText: L("Montant : Configuration › Conditions de paie · « Primes majorées en temps sup. »", "Amount: Configuration › Pay conditions · “Premiums on overtime”"), status: "messier", sources: [["rules", ""]] },
        { id: "premium-ccq", label: L("Prime de chef d'équipe CCQ", "CCQ team-leader premium"), value: L("Montant $/h par employé (8 % = 4,06 $ pour un compagnon)", "Per-employee $/h (8% = $4.06 for a journeyman)"),
          detail: L("Payée sur les heures normales et comprise dans le 13 % et dans le prélèvement CCQ (décision du 13 octobre 2026). Option cochée : aussi en heures sup., majorée ×1,5 / ×2 (22.01).", "Paid on regular hours and included in the 13% and the CCQ levy (decision of October 13, 2026). Option on: also on overtime, multiplied ×1.5 / ×2 (22.01)."),
          option: "team_leader_premium_ccq", optionText: L("Montant : Configuration › Conditions de paie", "Amount: Configuration › Pay conditions"), status: "source", sources: [["convention", "22.01, 22.03 1)"]] },
        { id: "meal", label: L("Souper", "Supper"), value: L(`30 $ dès ${hours(MEAL_OVERTIME_MINUTES)} de temps sup. dans la journée (${hours(MEAL_AFTER_DAILY_WORK_MINUTES)} de travail)`, `$30 once the day has ${hours(MEAL_OVERTIME_MINUTES)} of overtime (${hours(MEAL_AFTER_DAILY_WORK_MINUTES)} of work)`),
          detail: L("Les heures sup. à 1,5× et à 2× comptent toutes les deux. Le temps de retour ne compte jamais. La même règle s'applique tous les jours, fin de semaine et fériés compris ; un par jour, approbation du gestionnaire. Le montant du samedi, du dimanche et des fériés (17 $ ou 30 $) reste à confirmer par le spécialiste. Le 2e repas (après 4 autres heures sup.) n'est pas codé.", "Overtime at 1.5× and at 2× both count. Return time never counts. Same rule every day, weekends and holidays included; one per day, manager approval. The amount on Saturdays, Sundays and holidays ($17 or $30) is still to be confirmed by the specialist. The 2nd meal (after 4 more OT hours) is not coded."), status: "messier", sources: [["convention", "20.07 3) b), c) i."]] },
        { id: "parking", label: L("Stationnement", "Parking"), value: L("Jusqu'à 20 $ par jour, sur reçu", "Up to $20 per day, with receipt"), status: "source", sources: [["convention", "23.02 3)"]] },
        { id: "km", label: L("Kilométrage", "Mileage"), value: L("0,65 $/km par défaut (taux par employé)", "$0.65/km by default (per-employee rate)"),
          detail: L("La convention fixe un minimum de 0,49 $/km.", "The agreement sets a $0.49/km minimum."), option: "km_rate", optionText: L("Taux km (Règles de temps)", "Km rate (Time rules)"), status: "messier", sources: [["convention", "23.05 1)"]] },
        { id: "phone", label: L("Données cellulaire", "Phone data"), value: L("7 $ par semaine travaillée par défaut", "$7 per worked week by default"), option: "phone_data_reimbursement", optionText: L("Montant hebdomadaire (Règles de temps)", "Weekly amount (Time rules)"), status: "messier", sources: [] },
        { id: "storage", label: L("Entreposage", "Storage"), value: L(`${money(DEFAULT_STORAGE_AMOUNT)} par semaine travaillée si activé`, `${money(DEFAULT_STORAGE_AMOUNT)} per worked week when enabled`), option: "storage_compensation", optionText: L("Case et montant (Règles de temps)", "Checkbox and amount (Time rules)"), status: "messier", sources: [] },
        { id: "safety", label: L("Équipement de sécurité", "Safety equipment"), value: L(`${money(c3.safetyEquipmentPerHour)} par heure (non imposable)`, `${money(c3.safetyEquipmentPerHour)} per hour (non-taxable)`),
          detail: L("Payé sur chaque heure payée, y compris le temps de retour sans avantages sociaux (décision du 2026-12-30, qui remplace celle du 2026-11-28). Une semaine déjà comptabilisée garde son talon.", "Paid on every paid hour, return time without social benefits included (decision of 2026-12-30, replacing the one of 2026-11-28). A week already posted keeps its stub."), status: "source", sources: [["convention", "25.05 3)"], ["acq", "col. (13)"]] },
      ],
    },
    {
      id: "ccq",
      title: L("Avantages sociaux CCQ et retenues CCQ", "CCQ benefits and CCQ withholdings"),
      rows: [
        { id: "indemnity", label: L("Indemnité de congés", "Leave indemnity"), value: pct(CONGES_INDEMNITY_RATES.vacation + CONGES_INDEMNITY_RATES.statutoryHolidays + CONGES_INDEMNITY_RATES.sick, 1),
          detail: L("6 % vacances + 5,5 % fériés + 1,5 % maladie, sur le salaire gagné (temps sup. compris, prime exclue). Payée par l'employeur à la CCQ.", "6% vacation + 5.5% holidays + 1.5% sick leave, on wages earned (overtime included, premium excluded). Paid by the employer to the CCQ."), status: "source", sources: [["convention", "19.05 1)"], ["acq", "col. (2)"]] },
        { id: "pension", label: L("Cotisation salariale retraite", "Employee pension contribution"), value: L(`${pct(lv.journeyman.employeePensionRate, 1)} compagnon · ${pct(lv.apprentice1.employeePensionRate, 1)} apprenti`, `${pct(lv.journeyman.employeePensionRate, 1)} journeyman · ${pct(lv.apprentice1.employeePensionRate, 1)} apprentice`),
          detail: L("Sur le salaire + 13 %. Déductible de l'impôt du Québec. Le talon prend la « part du salarié (retraite) » publiée par la CCQ pour le niveau et l'annexe (relevés du service de taux) : elle applique aussi le plafond de 18 % de l'art. 27.05 3), donc un apprenti 1 paie 0,947 $/h en C3 et non 4,5 %. Sans relevé de la CCQ, la formule 9 % / 4,5 % reste. Minimum apprenti de 0,80 $/h non codé (jamais atteint aux taux actuels).", "On wage + 13%. Deductible from Québec tax. The pay stub takes the « part du salarié (retraite) » the CCQ publishes for the level and annex (rate service snapshots): it also applies the 18% cap of art. 27.05 3), so a 1st-year apprentice pays $0.947/h in C3, not 4.5%. Without a CCQ snapshot the 9% / 4.5% formula stays. Apprentice $0.80/h minimum not coded (never binding at current rates)."), status: "source", sources: [["convention", "27.05 2) et 3)"]] },
        { id: "medic", label: L("Assurance MÉDIC (retenue)", "MÉDIC insurance (withheld)"), value: L(`${money(medicNow.employeePerHour)} /h + taxe ${pct(ccqTax, 3)}`, `${money(medicNow.employeePerHour)} /h + ${pct(ccqTax, 3)} tax`),
          detail: L(`Part salariale ${money(medicFirst.employeePerHour)} /h et part patronale ${money(medicFirst.employerPerHour)} /h, maintenues jusqu'au 24 avril 2027 (décision du CASIC ; la convention prévoyait 0,86 $ / 3,11 $). À partir du 25 avril 2027, la convention prévoit ${money(medicNext.employeePerHour)} (salariale) et ${money(medicNext.employerPerHour)} (patronale) : l'app change de taux automatiquement à cette date. Confirmer auprès de la CCQ avant cette date que le gel n'est pas prolongé. La taxe sur les primes d'assurance s'ajoute aux deux parts : 9 % jusqu'au 26 décembre 2026, 9,975 % (comme la TVQ) à partir du 27 décembre 2026 (service de taux de la CCQ) ; la part patronale est déjà comprise dans les avantages sociaux patronaux.`,
            `Employee ${money(medicFirst.employeePerHour)}/h and employer ${money(medicFirst.employerPerHour)}/h, held until April 24, 2027 (CASIC decision; the agreement scheduled $0.86 / $3.11). From April 25, 2027 the agreement sets ${money(medicNext.employeePerHour)} (employee) and ${money(medicNext.employerPerHour)} (employer): the app switches rate automatically on that date. Confirm with the CCQ before then that the freeze is not extended. The insurance premium tax applies to both parts: 9% until December 26, 2026, 9.975% (like the QST) from December 27, 2026 (CCQ rate service); the employer part is already inside the employer social benefits.`),
          status: "source", sources: [["ccqMay2026", ""], ["convention", "27.03 A) 2), annexe R"]] },
        { id: "taxable", label: L("Avantage imposable MÉDIC", "MÉDIC taxable benefit"), value: L(`${money(c3.taxableBenefitPerHour, 3)} /h`, `${money(c3.taxableBenefitPerHour, 3)} /h`),
          detail: L("Imposable au Québec et cotisable RRQ ; exclu de la retenue fédérale (T4A).", "Québec-taxable and RRQ-pensionable; excluded from federal withholding (T4A)."), status: "source", sources: [["ccqTaxable", L("code 220, C3", "code 220, C3")]] },
        { id: "employer-benefits", label: L("Avantages sociaux patronaux", "Employer social benefits"), value: L(`${money(lv.journeyman.employerSocialBenefitPerHour, 3)} /h compagnon · ${money(lv.apprentice1.employerSocialBenefitPerHour, 3)} /h apprenti`, `${money(lv.journeyman.employerSocialBenefitPerHour, 3)} /h journeyman · ${money(lv.apprentice1.employerSocialBenefitPerHour, 3)} /h apprentice`),
          detail: L("Affiché au talon puis retiré : ni argent, ni assiette fiscale.", "Shown on the stub then reversed: no cash, no tax base."), status: "source", sources: [["acq", "col. (8)"]] },
        { id: "levy", label: L("Prélèvement CCQ", "CCQ levy"), value: L(`${pct(CCQ_PRELEVEMENT_RATE)} salarié + ${pct(CCQ_PRELEVEMENT_RATE)} employeur`, `${pct(CCQ_PRELEVEMENT_RATE)} employee + ${pct(CCQ_PRELEVEMENT_RATE)} employer`),
          detail: L("Sur le salaire + la prime de chef d'équipe CCQ + 13 %. La prime à l'embauche (hors CCQ) n'y entre pas.", "On wage + the CCQ team-leader premium + 13%. The hiring premium (non-CCQ) is excluded."), status: "source", sources: [["acq", "note (10)"]] },
        { id: "caisse", label: L("Caisse d'éducation syndicale", "Union education fund"), value: L(`${money(CCQ_CAISSE_EDUCATION_PER_HOUR)} par heure`, `${money(CCQ_CAISSE_EDUCATION_PER_HOUR)} per hour`), status: "source", sources: [["ccqDues", ""]] },
        { id: "dues", label: L("Cotisation syndicale", "Union dues"), value: L("Formule de l'association de l'employé", "Formula of the employee's union"),
          detail: L("FIPOE : 55 % d'une heure + 0,05 $/h · local 568 : 65 % (apprenti 50 %) du taux industriel du compagnon + 0,05 $/h · CSD : 50 % de la 1re heure + 0,035 $/h · CSN et SQC : montants fixes (règles du 28 juin 2026).", "FIPOE: 55% of one hour + $0.05/h · local 568: 65% (apprentice 50%) of the journeyman's industrial rate + $0.05/h · CSD: 50% of the first hour + $0.035/h · CSN and SQC: fixed amounts (rules of June 28, 2026)."),
          option: "union_association", optionText: L("Association (fiche employé)", "Union (employee profile)"), status: "source", sources: [["ccqDues", ""]] },
      ],
    },
    {
      id: "das",
      title: L("Retenues à la source et cotisations de l'employeur", "Source deductions and employer contributions"),
      rows: [
        { id: "rrq", label: "RRQ", value: L(`${pct(RRQ.tier1.employeeRate)} jusqu'à ${money(RRQ.ympe, 0)} (exemption ${money(RRQ.basicExemption, 0)})`, `${pct(RRQ.tier1.employeeRate)} up to ${money(RRQ.ympe, 0)} (exemption ${money(RRQ.basicExemption, 0)})`), detail: L("Même taux pour l'employeur ; 2e volet à 4 %.", "Same employer rate; second tier at 4%."), status: "source", sources: [["tp1015f", ""]] },
        { id: "ei", label: L("Assurance-emploi", "Employment insurance"), value: L(`${pct(EI.employeeRate)} salarié (max ${money(EI.maxInsurableEarnings, 0)}) · ${pct(EI.employerRate)} employeur`, `${pct(EI.employeeRate)} employee (max ${money(EI.maxInsurableEarnings, 0)}) · ${pct(EI.employerRate)} employer`), status: "source", sources: [["t4127", ""]] },
        { id: "ei-exempt", label: L("Exclusion de l'AE", "EI exclusion"), value: L("Aucune cotisation AE (salarié et employeur) si la case est cochée", "No EI premium (employee and employer) when ticked"),
          detail: L("Pour une personne qui contrôle plus de 40 % des actions avec droit de vote de l'entreprise. Jamais déduit automatiquement.", "For a person who controls more than 40% of the corporation's voting shares. Never inferred."),
          option: "ei_exempt", optionText: L("Case « Exclu de l'AE » (Paramètres › Paie)", "“Not insurable for EI” box (Settings › Payroll)"), status: "source", sources: [["eiAct", "5(2)b)"]] },
        { id: "rrq-exempt", label: L("Exclusion du RRQ", "QPP exclusion"), value: L("Aucune cotisation RRQ (salarié et employeur) si la case est cochée", "No QPP contribution (employee and employer) when ticked"),
          detail: L("Pour un employé qui a cessé de cotiser (par exemple 65 à 69 ans qui reçoit sa rente de retraite et a fait le choix auprès de Revenu Québec). Repris de la paie Dynacom, jamais déduit automatiquement ; garder la preuve du choix au dossier.", "For an employee who stopped contributing (e.g. aged 65 to 69, receiving the retirement pension, choice filed with Revenu Québec). Taken from the Dynacom payroll, never inferred; keep proof of the choice on file."),
          option: "rrq_exempt", optionText: L("Case « Exclu du RRQ » (Paramètres › Paie)", "“Not contributing to the QPP” box (Settings › Payroll)"), status: "review", sources: [] },
        { id: "rqap", label: "RQAP", value: L(`${pct(RQAP.employeeRate, 3)} salarié · ${pct(RQAP.employerRate, 3)} employeur (max ${money(RQAP.maxInsurableEarnings, 0)})`, `${pct(RQAP.employeeRate, 3)} employee · ${pct(RQAP.employerRate, 3)} employer (max ${money(RQAP.maxInsurableEarnings, 0)})`), status: "source", sources: [["tp1015f", ""]] },
        { id: "tax", label: L("Impôt fédéral et du Québec", "Federal and Québec income tax"), value: L("Tables 2026 (T4127, TP-1015.F)", "2026 tables (T4127, TP-1015.F)"),
          detail: L(`TD1 / TP-1015.3 saisis pour ${taxForms.filled} employé(s) sur ${taxForms.total} ; les autres prennent le montant personnel de base. ${where}`, `TD1 / TP-1015.3 entered for ${taxForms.filled} of ${taxForms.total} employee(s); the others get the basic personal amount. ${where}`),
          status: taxForms.total > 0 && taxForms.filled >= taxForms.total ? "source" : taxForms.filled > 0 ? "review" : "missing", sources: [["t4127", ""], ["t4127y27", "K2 / K2Q p. 10 et 14 : crédits AE / RRQ / RQAP au maximum annuel une fois atteint"], ["tp1015f", "CSA p. 13-14 : 2e cotisation RRQ déduite ; C2 p. 38"]] },
        { id: "fss", label: L("Fonds des services de santé (FSS)", "Health services fund (FSS)"), value: L(`${pct(FSS.general.lowRate)} à ${pct(FSS.general.highRate)} selon la masse salariale`, `${pct(FSS.general.lowRate)} to ${pct(FSS.general.highRate)} depending on payroll`),
          detail: L("Payé par l'employeur sur le salaire + le 13 % versé à la CCQ + l'avantage imposable MÉDIC.", "Paid by the employer on the wage + the 13% paid to the CCQ + the MÉDIC taxable benefit."), status: "source", sources: [["tp1015f", ""], ["tp1015g", "§ 1.4, 6.2, 9.8"]] },
        { id: "cnt", label: L("Normes du travail (CNT)", "Labour standards (CNT)"), value: L(`${pct(LABOUR_STANDARDS.rate)} jusqu'à ${money(LABOUR_STANDARDS.maxAssessablePerEmployee, 0)} par employé`, `${pct(LABOUR_STANDARDS.rate)} up to ${money(LABOUR_STANDARDS.maxAssessablePerEmployee, 0)} per employee`),
          detail: L("Jamais sur la paie CCQ (Loi R-20) : seulement la paie fixe hors CCQ, le bureau, la direction et les bonis. Cotisation de l'employeur, payée une fois par année avec le sommaire 1 ; rien n'est retenu sur les talons.", "Never on CCQ pay (Act R-20): only fixed pay outside the CCQ, the office, management and bonuses. Employer contribution, paid once a year with the summary 1; nothing is withheld on the stubs."),
          status: "source", sources: [["tp1015g", "§ 7"], ["lntCnt", "39.0.1, 1° et 7°"], ["le3902", "ligne 22"], ["cnesstMax", "2027 : 106 000 $"]] },
        { id: "fdrcmo", label: "FDRCMO", value: L(`${pct(WORKFORCE_FUND.rate, 0)} si la masse salariale dépasse ${money(WORKFORCE_FUND.payrollThreshold, 0)}`, `${pct(WORKFORCE_FUND.rate, 0)} when payroll exceeds ${money(WORKFORCE_FUND.payrollThreshold, 0)}`),
          detail: payroll == null
            ? L(`Il manque la masse salariale annuelle de Messier. ${where}`, `Messier's annual payroll is still needed. ${where}`)
            : (payroll > WORKFORCE_FUND.payrollThreshold
              ? L(`Masse salariale saisie : ${money(payroll, 0)} — le FDRCMO s'applique, sur le salaire + le 13 % + l'avantage imposable MÉDIC, moins les dépenses de formation admissibles (à déduire au sommaire 1).`, `Payroll entered: ${money(payroll, 0)} — the FDRCMO applies, on the wage + the 13% + the MÉDIC taxable benefit, less eligible training expenses (deducted on the summary 1).`)
              : L(`Masse salariale saisie : ${money(payroll, 0)} — le FDRCMO ne s'applique pas.`, `Payroll entered: ${money(payroll, 0)} — the FDRCMO does not apply.`)),
          status: payroll == null ? "missing" : "source", sources: [["tp1015g", "§ 8, 9.8"]] },
        { id: "cnesst", label: "CNESST", value: cnesstPer100 == null
            ? L("Taux de l'avis de cotisation de Messier", "Rate from Messier's assessment notice")
            : L(`${money(cnesstPer100, 2)} par 100 $ de masse salariale${settings?.cnesst_year ? ` (avis ${settings.cnesst_year})` : ""}`, `${money(cnesstPer100, 2)} per $100 of payroll${settings?.cnesst_year ? ` (${settings.cnesst_year} notice)` : ""}`),
          detail: cnesstPer100 == null
            ? L(`Aucun taux par défaut : le calcul reste « à réviser » sans l'avis. ${where}`, `No default rate: the calculation stays “requires review” without the notice. ${where}`)
            : L(`Taux de l'avis de cotisation saisi dans Paramètres › Paie. ${cnesstBaseFr}`, `Rate from the notice of assessment entered in Settings › Payroll. ${cnesstBaseEn}`),
          status: cnesstPer100 == null ? "missing" : "source", sources: [["cnesstWeekly", "base hebdomadaire"], ["cnesstMax", "maximum hebdomadaire"]] },
      ],
    },
    {
      id: "status",
      title: L("État du calcul", "Calculation status"),
      rows: [
        { id: "engine", label: L("Moteur des heures", "Hours engine"), value: `v${ENGINE_VERSION}`, detail: L("Même code dans l'app et sur le serveur (classify_week).", "Same code in the app and on the server (classify_week)."), status: "source", sources: [["rules", ""]] },
        { id: "amounts", label: L("Montants de paie (DAS, CCQ)", "Pay amounts (DAS, CCQ)"), value: RULE_VERSION.status === "draft" ? L("Brouillon — à réviser", "Draft — requires review") : L("Validé", "Validated"),
          detail: L("Passe à « validé » après comparaison de 3 à 5 vrais talons et l'accord écrit d'un spécialiste paie/CCQ.", "Becomes “validated” after 3 to 5 real stubs are matched and a payroll/CCQ specialist signs off."), status: RULE_VERSION.status === "draft" ? "review" : "source", sources: [["rules", ""]] },
      ],
    },
  ].map((group) => ({ ...group, rows: group.rows.map((row) => ({ option: null, optionText: null, detail: null, ...row })) }));
}
