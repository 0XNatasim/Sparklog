# SparkLog

SparkLog is a bilingual, mobile-first time-tracking application for Québec electrical contractors. Employees record daily jobs and supporting evidence; managers review work, manage employee settings, approve time sheets, and prepare CCQ-oriented weekly exports.

> **Documentation current as of V2.4.451 (2026-12-19).** `README.md`, `NOOB.md` (plain-language to-do list) and
> `CLAUDE.md` (detailed tracker) are updated together in every version; `src/lib/docs-sync.test.js` fails when one
> of them does not name the current `APP_VERSION`. NOOB.md and CLAUDE.md list **open items only** (V2.4.195 removed
> every finished entry; the history is in Git); this README describes what the app does.

## Roles

Roles are stored lowercase in `profiles.role`:

| Role | Access |
|---|---|
| `employee` | Records and submits their own jobs; sees only their own data. |
| `subcontractor_1` | Sous-traitant-1: uses the employee time-entry workflow but is excluded from DAS payroll calculations and CCQ reports. |
| `manager` | Full manager workspace: review, approve, export, employee settings, costing. |
| `admin` | Administration/office staff. Manager-tier access to every screen **except** NAS/SIN, but **non-CCQ**: paid a flat hourly rate, and excluded from CCQ advantages (no leave indemnity, employer contributions, or meal allowance in costing). |
| `owner` | The company owner — manager-tier **and** privileged (NAS/SIN reveal, role assignment, crown). Replaces the former hard-coded owner/dev accounts, so a fork just marks one account `owner`. |

`get_my_role()` collapses `admin` and `owner` to `manager` for authorization; the raw role drives labels, pay basis, and privilege. Only an **owner** can assign roles (enforced by a DB trigger and an owner-only picker in Manager → Employees).

## Current capabilities

### Employees

- Create, save, edit, and submit daily job cards.
- Record work-order number, date, departure, arrival, end time, mileage, and return-to-storage details.
- Auto-fill a job card from a work-order photo.
- Attach an overtime authorization screenshot when the daily total exceeds eight hours.
  If the upload fails, the message states the real cause (empty/too-large/unsupported or
  unreadable image, timeout, expired session, no network) with the technical detail. An
  expired session, timeout or network drop is retried once automatically after refreshing
  the session, and a **Réessayer avec la même capture** button re-runs the upload with the
  same file without losing the job details.
- Attach parking receipts when the manager enables Parking for that employee: one claim per job, up to
  10 meter receipts picked at once, added or replaced while the claim is pending.
- End-of-day inventory (when enabled): pick several Field Service screenshots at once; the app shows how many
  lines were read against the « N of N » total, and asks whether there are defective products (one more
  screenshot of that section).
- A picture the phone refuses to read (cloud-only photo, screenshot still being saved) is read again up to
  3 times, then a clear message says what to do; the diagnostic (size, file age, step, browser — never the
  picture) goes to the Activity log.
- Review job history and weekly totals. Within each day, jobs are listed in chronological
  order (by departure time, then end time; jobs without a departure last).
- See manager announcements from a **bell icon** in the header: the dropdown lists the latest announcements (unread highlighted, with a count badge); tapping one simply re-opens that notification (no notifications page) and marks it as read. Announcements can carry several photos and PDFs, show « Modifié le … » when a manager edited them, and disappear when withdrawn before being read.
- Complete first-login work-region and union-association onboarding.
- View manager-enabled company forms from the Profile page.
- New profiles default to `compagnon`, CCQ schedule `C3` (general daytime work), a
  `$0.65/km` mileage rate, and a `$7/week` cell-data reimbursement; managers can
  adjust these values per employee.

### Managers

- **V2.4.451 — TypeScript foundation (no visible change).** `npm run typecheck` runs in CI; the payroll engine is type-checked through JSDoc (`// @ts-check`, no runtime line changed) and the Supabase client knows the database tables (`src/types/database.ts`). New files may be `.ts` / `.tsx`.
- **V2.4.450 — Badge on the Configuration tab.** The red number on Configuration is also shown on the tab that holds the reminder (« Taux et barèmes » for a rate that changes within 4 weeks, « Barèmes annuels » for a missing yearly scale), in the side menu and in the tab row.
- **V2.4.449 — Suppers on the pay stub.** Paie de la semaine and Talons add the employee's approved supper claims of the week to the stub (« Repas (souper) », 30 $ each), non-taxable like the employer's payroll software: they raise the amount paid and the « Autre revenu » cumulative, never the gross, insurable earnings or taxes. Parking receipts are not added (owner decision).
- **V2.4.447 — Accept all pending receipts.** In À traiter, the « Reçus en attente » card has « Tout accepter (n) »: after one confirmation (count and total), every pending parking receipt and supper of the card is accepted, one after the other.
- **V2.4.446 — Layoff reason easier to find.** In the employee card, « Embauche / départ » now reads « Manque de travail / mise à pied (code A) » (it was « Mis à pied (code A) »), the same ROE code A as before.
- **V2.4.445 — Absence for all employees at once.** In Équipe › Absences, « Ajouter une absence » now offers « Tous les employés » in the employee list: the same absence (days, hours or weekly rule) is added to every active employee in one step (paused accounts left out), e.g. days nobody worked, so the missing-day alerts stop.
- **V2.4.444 — 0-minute OT flagged in red.** In « À traiter › À regarder d'abord » and the timesheet's « À vérifier » box, a job whose Arrivée and Fin are the same time (0 minute at the client) now shows a red alert, so it is checked before approval.  Same version, new orange alerts (read on the database: about 130 jobs over 2 months): a client job under 15 min at the client, return km without return minutes (and the reverse), a return speed over 110 km/h, and « km without travel » now from 5 km (was 20 km).
- **V2.4.443 — Pay matches the real stubs to the cent.** Vacation pay (4 %) now also counts the return-without-benefits line, which the employer's software prints as « Régulier à taux horaire » at the base rate. Fixed weekly pay now also pays the team-leader premium (hors CCQ) on the fixed hours, like the real stubs (talon, Calcul, pay statement). A new test checks the engine against real 2026 stubs and the first 2027 week (invented names, no personal values). Québec tax when the 2nd additional QPP contribution applies follows TP-1015.F (owner decision; the employer's software does not deduct it). TP-1015.F 2027-01 is now in `sources/`: the 2nd Québec bracket constant is 2 802 $ (it was 2 803 $), which closes the 2 ¢ gap on the first 2027 week.
- **V2.4.442 — Calcul pension = CCQ published amount.** In Calcul, the IC employee pension now uses the amount the CCQ publishes (already capped by IC convention art. 27.05 3), e.g. 0,947 $/h for a 1st-year apprentice in C3), exactly like the real talon since V2.4.423, when the base rate is the CCQ rate of that week. A base rate typed by hand, a non-CCQ role or a week without CCQ snapshot keeps the 9 % / 4,5 % formula; a test pension rate still wins.
- **V2.4.441 — Calcul per sector (tests and audits).** Calcul now pays a week with a non-IC sheet sector by sector, like the real talon: a « Secteurs CCQ de la semaine » table shows each sector's hours and CCQ rate (editable; IC row = the base rate), the earnings, 13 % and prélèvement follow the talon to the cent and each non-IC sector takes the benefits the CCQ publishes for it (IC pension aligned in V2.4.442), and the printed Calcul talon has one line per sector. In manual mode, « Ajouter un secteur… » splits a typed week to test any mix (e.g. Sunday in industrial, the week in civil engineering). A single-sector week is unchanged.
- **V2.4.440 — CCQ report, costs and Sheet per sector.** The CCQ monthly report now has one line per sector worked in the week (the CCQ guide asks to declare each sector separately), each with its sector name, annex (C-3, B-3, R, D-3) and CCQ rate; the 40 regular hours stay counted per week across sectors. The report also takes the apprenticeship level for the rate (it was missing, so an apprentice showed the journeyman rate). Coûts and Rapports › Semaine / Mois read the sector of each sheet, so a non-IC sheet is costed like on the talon. Calcul shows a warning when the week has a non-IC sheet (replaced in V2.4.441 by a per-sector Calcul). The Google Sheet gets a « Secteur » column (redeploy `push_approved_batch`, paste the new `doPost`). The CCQ guide gives no letter code for the sector: IC stays « C », the others use the CCQ rate service letters (B, D, A), to confirm on the CCQ portal.
- **V2.4.438 — Owner-submitted sheets can be returned.** A sheet the owner submits for an employee (emergency timesheet « submit for the employee », or « Change the minutes ») is now locked like any submitted sheet, so « Return for correction » works on it. Migration 0188 (also locks the two sheets already stuck).
- **V2.4.437 — Week snapshot reaches 2 weeks ahead.** The week picker now also offers next week and the week after (to see upcoming fixed-pay or holiday weeks); later arrow stops there. Display only.
- **V2.4.436 — Departed employees in the week snapshot.** An employee whose account was paused during the week (departure) is still listed in the week snapshot and in « Download the week » for the weeks they worked; the days after their last day of work are never red.
- **V2.4.435 — Approve several weeks at once in To do.** Each « Approve week N » button has a checkbox; « Approve selection » approves every checked employee-week after one confirmation (unseen alerts listed), a hundred jobs per call, with progress. « Select all » checks every week shown.
- **V2.4.434 — 2027 CNT ceiling sourced.** The 106 000 $ labour-standards ceiling is now cited: Act respecting labour standards s. 39.0.1 (7°) points to the maximum yearly insurable earnings of the AIOD Act s. 66, which the CNESST publishes as 106 000 $ for 2027. No figure changes.
- **V2.4.433 — Approve one employee's whole week in To do.** Each employee card in « À traiter » has an « Approuver la sem. N » button per CCQ week (Sunday → Saturday): it approves every submitted day of that employee in that week, days with an alert included (the confirmation lists the alerts not marked as seen). It replaces « Approuver ses N journées », which mixed weeks and skipped alert days. An employee whose days all have an alert now has a card too.
- **V2.4.432 — Fixed pay shown in the week views.** The week snapshot shows « Admin 8h00 » on Monday → Friday of a fixed-pay week (fixed hours ÷ 5) and « Fixed pay 40h00 (non-CCQ) » under the total, even without any timesheet; Report › Summary lists the fixed-pay week (a dated period is listed even before any job) with the fixed hours as regular. Display only: the pay already came from the fixed pay.
- **V2.4.431 — Items capture in English.** Some Field Service versions show « Booking Status » and « No data available. »: an empty « Produits » list on such a capture now passes too (the employee confirms « Oui, rien d'installé »), and « Canceled » counts as a cancelled booking.
- **V2.4.430 — Fixed pay with an end date.** Fixed weekly pay (employee card › Taxes, or Settings › Payroll) gets an optional « Until » date: the week holding it is the last paid at the fixed hours (profile rate, no CCQ benefits, levies or 13 %), then the week is paid from the timesheets again. Used to pay a CCQ employee a bounded period outside the CCQ layer (e.g. the construction winter holiday). Migration 0187.
- **V2.4.429 — Missing count typed.** After « synchronisation error », the employee types how many products are missing in a box (empty at first, 1 to 999, may be more than planned − installed) instead of choosing a button. Needs migration 0186.
- **V2.4.428 — Missing products counted.** When the employee answers « synchronisation error » and says how many are missing, those are now added to the installed quantity everywhere in Sparklog (dialog total, job card badge, Inventaire › Installed devices and Comparison, Statistiques). The question « How many are missing? » also shows when only one can be missing (already chosen). The quantity read on the capture is kept as is.
- **V2.4.427 — Fewer products than planned.** On the Items capture, a product with fewer installed than planned (grey bar « 9/10 », « 0/1 ») now asks the employee: « Yes, synchronisation error » (a product could not be scanned) or « No, the count is right ». With « Yes » it also asks how many are missing (1 to planned − done, asked for each device), then tells the employee to text a foreman the OT number and the TOTAL installed so the foreman adds the missing product. Continue stays disabled until each such product is answered. Inventaire › Installed devices shows « synchronisation error: n to add » under the product. Needs migration 0185.
- **V2.4.426 — Reopened days close by themselves.** A day reopened for an employee (week snapshot, « Reopen a day », To-do, Live crew) closes again automatically every night at 12:01 a.m. (Montréal). Holiday-entry choices and emergency-timesheet openings keep their own rules. Needs migration 0184.
- **V2.4.425 — Real « Efficacité ».** The Stats page's efficiency card, ranking column and weekly column now use only jobs whose installed devices are all Hilo 4000W thermostats (Items list): thermostats × base minutes ÷ time at the client. Base = the Hilo 4000W reference typed in section 03, otherwise the average of the jobs shown (100 % = average). The Google Sheet keeps « % chez le client ».
- **V2.4.424 — « % at the client » label.** The Stats page's « Efficiency » card and column (1 − driving ÷ job time) are renamed « % chez le client » / « % client »; same calculation. The Google Sheet Stats script (v1.7.0) uses the same name (to paste into Google).
- **V2.4.423 — Employee pension = the CCQ published amount.** The pay stub now takes each employee's CCQ pension contribution from the amount the CCQ publishes for their level and annex (daily rate snapshots), instead of 9 % / 4,5 % of wage + 13 %. That amount also applies the 18 % cap of the IC agreement (art. 27.05 3)), so a 1st-period apprentice pays 0,947 $/h instead of about 1,29 $/h. Other levels are unchanged (at most 1 ¢ of rounding per week). Without a CCQ snapshot, the old formula stays.
- **V2.4.422 — Benefits per CCQ sector.** On a talon with a sheet outside the IC, the hours of each sector take the taxable benefit, employee pension, employer social benefits and safety-equipment amount that the CCQ publishes for that sector and level (read from the daily CCQ rate snapshots; unknown amounts fall back to the IC ones with a review reason). MÉDIC (0,68 $/h in every sector) and union dues are unchanged. An all-IC talon is unchanged.
- **V2.4.421 — Talon paid per CCQ sector.** A sheet marked industrial, residential or civil engineering is paid on the talon at the CCQ rate of its sector (one line per sector); benefits, pension, MÉDIC and union dues still follow the IC rules, so such a talon is always flagged for review. Rates of the 4 sectors are synced daily. CCQ taxable-benefit tables and CCQ page links added to `sources/`.
- **V2.4.420 — Multi-sector pay by apprenticeship level.** The per-sector rate follows the employee's level (apprentice periods 1–4 and journeyman), now tested for every level against the CCQ's public rates; majored (1.5× / 2×) rates are rounded to the cent half-up like the CCQ publishes them (residential apprentice 1: 35.90, not 35.89). No IC rate in force changes.
- **V2.4.419 — Multi-sector payroll engine, phase 3 (tests first, not wired yet).** Engine 2.12.0 reads `jobs.sector` and applies each sector's overtime rule (IC / industriel: 1st weekly overtime hour at 1.5× then 2×, Sunday 2×; résidentiel léger: all overtime at 1.5×; génie civil: all overtime at 2×), with day / week counters cumulative across sectors. `src/payroll/multi-sector.js` pays each sector's hours at that sector's CCQ rate; 16 tests cover spec cases T1–T8 and « dimanche en industriel, semaine en génie civil ». Talons, DAS and the CCQ report still pay every sheet as IC (their queries do not read the sector yet): no pay amount changes. Draft, to be validated (ADR 0001).
- **V2.4.418 — No stray overtime-proof request.** Opening the form no longer brings back an overtime-proof step left on a previous day, or asked for another entry: it comes back only on the same day, over the same restored entry (day, OT, start, end).
- **V2.4.417 — Stats sections reordered.** « Client time per device » is now section 03 (after trends); employee ranking 04, CCQ weeks 05 (by zone 05B), quality control 06.
- **V2.4.416 — Client time per device.** Équipe › Statistiques has a section 06: time at the client (Arrival → End minus the billable return) against the devices read on the Items capture — minutes per thermostat (thermostat-only jobs), measured minutes per device type, by employee and by job, and optional reference minutes per device (kept in the browser; 15 min for the water-heater controller « CCE » by default) that give an expected time, a gap and a pace.
- **V2.4.415 — Grey bar never dropped.** When a product name is on the Items capture without its counter (grey « 9/15 » bar unread), it is now caught even if the name was read with stray words or out of order: the product shows in red and the capture must be taken again.
- **V2.4.414 — Blank « Produits » list.** An Items capture whose « Produits » list is just blank (no « Aucune donnée disponible » message, no « n/n » counter) passes with 0 products when the booking status « Statut de la réservation » is on the capture.
- **V2.4.413 — Inventory names read on the Items tab.** Every name of the inventory list (e.g. « Calypso V2 ») is recognised on the Items capture with its EQ code; « V1 » / « V2 » are kept apart. A two-line name read in another order (same words, nothing more or less) keeps its code, and the grey counter badges (« 5/6 », « 0/1 ») are turned dark-on-white before the OCR so their figures are read.
- **V2.4.412 — Items product without its quantity refused.** When a product name is on the Items capture but its counter « n/n » was not read (a grey bar was dropped), the capture is refused (retake) instead of passing without that product.
- **V2.4.411 — « Mis à jour » vs « À mettre à jour ».** A job the employee edited shows « Mis à jour »; a job a manager sent back for correction shows « À mettre à jour » (amber) until the employee corrects it or it is resubmitted. Migration 0183 (`jobs.correction_requested_at`, set and cleared by the server only).
- **V2.4.410 — Items capture kept after leaving the app.** The Items screenshot is now kept with the local draft (with its list), so a job saved after the employee left and came back to the app still sends its capture: managers get « Voir » on it.
- **V2.4.409 — Name cut at its dash.** A product name split on two lines at its dash (« Contrôleur chauffe- / eau Hilo ») is recognised: a dash counts as a word break when matching known names.
- **V2.4.408 — Empty product list passes.** An Items capture whose « Produits » list shows « Aucune donnée disponible » (no « n/n » counter) passes with 0 products whatever the booking status; an empty capture of another screen is still refused.
- **V2.4.407 — Cancelled booking passes.** An Items capture that shows a cancelled booking (« Annulé ») and no product now passes with 0 products; an empty capture of a booking that is not cancelled is still refused.
- **V2.4.406 — Two-line product name read whole.** A good Items capture with one product whose name wraps on two lines was read with its first line only and refused; the second line is now joined when the whole name is a known product (never guessed otherwise). The refusal message no longer mentions the EQ code. The Items list is now read bar by bar: every product line starts with its « > done/planned » counter, each name line goes to the nearest counter, a known name is found inside its bar whatever other text is on the screen (titles, « Aucune donnée disponible », « SERVICES », buttons), grey and blue bars alike, and « Sinopé Light (3 fils) » is recognised (EQ000048).
- **V2.4.405 — Installed products saved before the fix get their code.** A product line saved with no code although its name is a known product (QR icon text, before V2.4.404) now shows its EQ code and official name in Appareils installés, Comparaison and the job card; the database is not changed and an unknown or cut name is still never guessed. An Items capture with a product read without an EQ code is now refused: the employee must take it again. The Items capture now follows the end-of-day inventory option, set only in Inventaire › « Qui fait l'inventaire » (no longer in the employee card or Conditions de paie).
- **V2.4.404 — Installed products: QR icon ignored, Sinope bars.** Text read from the QR icon of a bar (« 00 », « O:: ») no longer hides the product code; « Sinope - 4000W » / « Sinope - 3000W » are matched to their inventory codes. The Items capture itself (not the Bilan) is now kept 30 days (migration 0182, private bucket `items-captures`): managers open it from Inventaire › Appareils installés (« Capture » column) and download the week's captures as a ZIP; `cleanup_overtime_evidence` deletes it after 30 days.
- **V2.4.403 — Installed products above the order.** A counter such as « 5/0 » (installed, nothing ordered) or « 9/2 » is kept and marked « not ordered » on the capture review; the instructions also name the « Inspections et appareils » tab, and the text under the list is no longer read as a product name.
- **V2.4.402 — Defective-products question can't be skipped.** The « Produits défectueux ? » answer is kept on the device for the day, and submitting from History sends the employee back to the inventory step until the defective picture is sent or « Non » was answered (leaving the app to take the picture no longer skips it). Every end-of-shift step (overtime proof, inventory screenshots, month-end inventory, « submit the day ») and the Items list already read now come back after the employee leaves and reopens the app (same device, 24 h).
- **V2.4.401 — Reopen a day from the week snapshot.** Clicking a red (nothing entered) or orange (not submitted) square in the week snapshot asks whether to see the timesheets or reopen the day so the employee can fill it in (a `job_entry_unlocks` row, same as Time › Reopen a day). A reopened day shows a small open-lock mark and can be closed again from the same window; jobs already submitted that day can be returned to the employee. A green square still opens the timesheets directly. No migration.
- **V2.4.400 — Team › Statistics.** A new « Statistics » entry in the Team group of the manager menu shows the Stats tab of the Google Sheet computed from the jobs in Sparklog: key figures (hours, jobs, km, average job, route %, field efficiency, hours past 8 h, alerts, quality), trends by employee / weekday / CCQ week, a sortable employee ranking, CCQ weeks, statistics by zone (zone in force on the day of each job) and the quality-control alerts (same rules as the Sheet). Filters: period (this week … 12 weeks, this month, custom dates, at most 6 months), zone, one employee, and « also count submitted jobs » (the Sheet holds approved jobs only). Read-only, no migration.
- **V2.4.399 — Inventory › Comparison.** A 3rd Inventory tab puts, per employee and product, the quantities installed (Items captures) next to the drop of that employee's own inventory between two end-of-day lists, with the gap, and downloads it as Excel. A restocked stock, an unread quantity or an install with no list on both sides is shown as such, never as a gap. Needs the employee's end-of-shift inventory screenshots option.
- **V2.4.398 — Inventory › Installed devices.** The Inventory page has two tabs on top: « Lists » (as before) and « Installed devices », which shows the quantities read on the Items captures for one week, by employee and day, by product and by job, with an employee and a day filter. Read-only.
- **V2.4.397 — Installed products: two-line names read correctly.** The Items reader now groups words by their position on the screenshot (one blue bar = one product, its counter included), so a counter printed on the 2nd line of a wrapped name no longer shifts every name; without positions, known product names are cut from the text in order.
- **V2.4.396 — Installed products (Items capture).** Per-employee option « Capture des produits installés »: Auto-fill first asks for the Field Service « Items » tab (example and steps shown), reads each product bar « done/planned name », shows them read-only (« 0/1 » = listed but not installed; no typing and no correction: an unreadable or wrong capture is taken again), then asks for the Bilan as before. Required for every new job of that employee except preset OTs and the foreman sheet. The list is saved with the job (`job_installed_items`, migration 0181) and shows as a small count on the manager job card. The weekly per-employee calculation (installed vs. inventory) comes next.
- **V2.4.395 — Published 2027 scales.** Configuration › Barèmes annuels, year 2027: « Remplir avec les chiffres publiés » fills every field with the official 2027 figures (CRA T4127 January 2027; Revenu Québec TP-1015.F / TP-1015.G 2027-01). The owner reviews the list of changes and saves (same audited, 2FA-protected save as before); nothing is applied by itself.
- **V2.4.394 — Week snapshot shows paid hours.** For an employee with « unpaid first trip », each day square and the week total show paid hours (first trip removed, same rule as the pay engine: paid from 65 km, never for a foreman), dotted-underlined with the entered total in the tooltip. The week download uses the same hours.
- **V2.4.393 — Pay takes the CCQ rate.** For a CCQ employee (employee, foreman), talons, DAS, weekly pay, Calcul, costs and the CCQ report use the CCQ regular rate in force for the paid week (level, annex; daily CCQ snapshots), never the profile's hourly rate. Office, owner, subcontractor and fixed pay keep their profile rate. A missing CCQ rate falls back to the profile rate and marks the talon for review.
- **V2.4.392 — CCQ rates of the four sectors.** Configuration › Taux CCQ has a sector choice (institutional-commercial, industrial, residential, civil engineering) and an annex choice; the rates come from the CCQ wage-rate service (sector ids read on 2026-12-11: C, B, D, A; general-rule annexes C3, B3, R, D3), with "—" where the CCQ publishes no rate (no double time on R, no time-and-a-half in civil engineering). Shown for information only: pay still uses the institutional-commercial rates for every sheet (phase 3 of the multi-sector plan). The daily rate sync now also stores the three other sectors (`ccq_rates_daily_sync` to redeploy).
- **V2.4.391 — Payroll cumulatives restart each pay year.** Paie de la semaine, Talons, DAS and Calcul take the pay year from the week's pay date (the Thursday after the week, as the DAS already did): the week of Dec 27 2026 → Jan 2 2027 is paid in 2027, opens at zero, is written to `payroll_period_ledger` with `tax_year` 2027 and uses the 2027 tax tables (the last entered scale until the 2027 one is saved in « Barèmes annuels »). Before, 2026 was hard-coded and the first 2027 week would have continued the 2026 cumulatives.
- **V2.4.390 — CCQ sector of a sheet.** Every sheet is institutional-commercial (IC) by default; on the manager timesheet each job card has a « Secteur » menu (IC, industrial, residential, civil engineering) that only a manager can change, for the rare sheet done in another sector (migration 0180: `jobs.sector`, trigger `jobs_set_sector`). Pay, CCQ rates, benefits and the monthly CCQ report still use the institutional-commercial rules for every sector; the menu says so. Apply migration 0180 before publishing.
- **V2.4.389 — Google Sheet: return beside KM, return time, zone filter.** The Data tab gets a « Temps retour (min) » column (`return_time_minutes`, already sent by `push_approved_batch`; a re-send fills it on older rows). In Stats (v1.6.0) the job tables of sections 05 and 06 show « KM retour » and « Temps retour » right after « KM », and a « ZONE » picker beside « VUE » limits the whole tab to one zone (04B still compares every zone). Re-paste both scripts in Google.
- **V2.4.388 — Downloads page.** A « Téléchargements » entry in the manager sidebar (between Team and Reports) gathers the downloads of one week: pick the week (last week by default), tick the sections (week summary .xlsx, overtime per OT .xlsx, Justificatifs = overtime and parking pictures) and get one ZIP, or press « Seulement celle-ci » on a line for that section alone (a spreadsheet alone comes as the .xlsx itself). Pictures are marked as downloaded like the Justificatifs button; an option keeps only the new ones. A « Format des tableaux » choice gives the summary and overtime tables as Excel or PDF (real .pdf files written without a dependency, `pdf-table.js`, so they go in the ZIP too). The existing buttons stay.
- **V2.4.387 — Foreman notes: no forged « Returned by ».** Migration 0179 empties `returned_at`, `returned_by`, `returned_by_name` and `return_reason` on every new `foreman_reports` row (trigger `foreman_reports_clear_return_on_insert`), so a foreman cannot set a fake return label on his own note with a hand-made request; only `return_foreman_note_sheet` writes them. Apply migration 0179.
- **V2.4.386 — Fewer false speed alerts.** In the Google Sheet (Stats, section 05) and the app's entry alerts (To do, bell), the speed is no longer checked under 5 min of route (clock times are rounded) nor on an OT without a work-order number (Entrepôt, Formation, Meeting…). Re-paste the Stats script (v1.5.0) in Google. No migration.
- **V2.4.385 — Absences tab: folded cards and downloadable register.** In Team › Absences every card (add an absence, absence register, who may enter jobs on holidays, all leave — history) is foldable and folded by default. « Sick leave register » becomes « Absence register »: pick the type (all, leave, vacation, absence, sick, part-time) and the year, and download it as Excel (opens in Google Sheets) or PDF (print dialog). No migration.
- **V2.4.384 — Who may enter jobs on holidays.** Team › Absences has a new card: for each holiday or construction-vacation period, tick the employees who may still enter jobs (emergency calls); everyone else stays blocked. It uses the existing day unlocks, so removing a person is one click. No migration.
- **V2.4.383 — Zones like warehouses.** The Zones tab now looks and works like Warehouses: one card per zone with its people, and a « Employees with no zone » list where each person gets a zone from a drop-down. No migration.
- **V2.4.382 — Capital letters in names.** A name typed when adding an employee or signing up is now written with a capital on each part (« alex simard » → « Alex Simard », « Jean-Marc », « McGraw » kept; « de », « des », « du » stay in lowercase). Existing names are not changed. No migration.
- **V2.4.381 — Display name everywhere in the manager screens.** The display name now also replaces the real name in Notes, Absences, Communications (recipients, searchable), Inventory, the accident register (list), Pay conditions, Travel rules, Unlock days, Meal claims, Emergency timesheet, « Modify minutes » and the OCR tab. The OCR downloads (ZIP and image), the Britton comparison file, pay stubs, the Google Sheet and every other download keep the real name. No migration.
- **V2.4.380 — Display name.** A manager can give a person a display name (employee card › Contact, « Display name (visual only) ») for readability: it replaces the real name in the manager screens (employee list and card, timesheets, To do, live crew, week snapshot, bell, groups) and is searchable. The real name stays on pay stubs, the record of employment, DAS, the CCQ report, every download and the Google Sheet. **Apply migration 0178 before publishing.**
- **V2.4.379 — Team tabs split.** Team now has the tabs Employees, Absences, Warehouses, Zones and Groups (a warehouse is a group marked as such; the Groups tab keeps the other lists, Zones has its own tab). The employee card and Inventory › minimums list the warehouses only. **Apply migration 0177 before publishing.**
- **V2.4.378 — Zone and warehouse by date, in the Google Sheet.** A zone / warehouse change now has a first day (the card has a « From » date; a future date is applied that day). Each job keeps the zone and warehouse in force on ITS day, so a person who moves in January keeps the old zone on the old months. The Data tab gets « Zone » and « Entrepôt » columns, and the Stats tab shows them in the job tables, adds a Zone filter to the explorer and a section « Statistiques par zone » (employees, jobs, hours, km, % route, alerts per zone). **Apply migration 0176, redeploy `push_approved_batch`, paste both Google scripts again, then re-send.**
- **V2.4.377 — Work zones.** A zone is not a warehouse (the Montréal South Shore has 3 zones and 2 warehouses). Each field employee now has one zone (list kept in Team › Groups) and one principal warehouse, chosen before an account is activated and editable any time in the employee card (Access). Ratios and stats are not switched to zones yet. **Apply migration 0175 before publishing.**
- **V2.4.376 — Quieter bell, entry alerts in the bell.** The bell no longer lists overtime and parking notifications unless the manager ticks « Also show overtime and parking notifications » at the bottom of the bell menu (per manager and browser; suppers and CCQ renewals always show). The same entry checks as the Google Sheet « Contrôle qualité » (speed over the outbound trip, arrival outside Départ → Fin, route without km, km without route, job over 10 h) now appear in To do › « Check before approving », and the bell shows one row with the number of alerts to check. No migration.
- **V2.4.375 — « KM retour » in the Google Sheet.** The Data tab gets a « KM retour » column (billable return km; « KM » stays the outbound km) and the Stats tab shows it in section 05 (quality control) and the explorer. **Both Google scripts must be pasted again** (`apps-script-doPost.js`, `apps-script-feuille3.js`); an owner re-send fills the column of the rows already in the sheet.
- **V2.4.374 — SQC union dues 2026-12-27.** The SQC weekly dues follow the CCQ notice: 15.60 $ journeyman, 9.95 $ / 11.10 $ / 12.30 $ for apprentices (periods 1 / 2 / 3+), from the week of 27 December 2026; earlier weeks keep the previous amounts. Other unions unchanged. No migration.
- **V2.4.373 — MÉDIC taxable benefit editable.** The taxable benefit per hour (3.377 $ in the code) is now a dated rate in Configuration › Rates and scales, like the other CCQ rates, for the CCQ change announced for 2026-12-27. Empty = the coded rate. **Apply migration 0174 before using it.**
- **V2.4.372 — Less red in the employee card.** The birth date and the CCQ card expiry are no longer required: an empty field is no longer outlined in red and no longer counted in the tab badge. The fields stay on the card (and on the CCQ card capture). No migration.
- **V2.4.371 — Departure reasons = relevé d'emploi codes.** In the employee card, « Hire / departure » now offers one choice per Service Canada ROE reason (A laid off, B strike, D illness, E voluntary departure, F maternity, G retirement, H work-sharing, J apprenticeship, K other, M dismissal, N leave, P parental, Z compassionate care). The relevé d'emploi tab pre-selects the block 16 code from it (still changeable). The older « No longer works here » mark stays and has no code. **Apply migration 0173 before using the new choices.**
- **V2.4.370 — Approve a whole week for everyone.** In the week snapshot (Team › Week), the new « Approve the week (everyone) » button approves every submitted job of the selected week for all employees at once, after one confirmation (approved and exported to the Google Sheet like any approval; a row already in the sheet is skipped, a job edited meanwhile is left to review). No migration.
- **V2.4.369 — More source documents.** The Québec D-8.3 act and the RLZ-1.S summary with its guide (FDRCMO, payroll mass) are now in `sources/`. Documentation only.
- **V2.4.368 — Québec worker deduction and `sources/` folder.** The Québec worker deduction is now 6 % of the annual gross, capped at $1,450 (TP-1015.F p. 13); before, only the cap applied, so a small salary got a slightly too large deduction (no effect above about $24,000 a year). All official source documents now live in one folder, `sources/` (moved from `docs/reference/` and `tests/`), with an index; a copy is kept in the owner's Drive. Posted talons keep their amount. No migration.
- **V2.4.367 — Source documents in the repository.** The CRA T4127 (January 2027) is now in `sources/`, with an index of every source document (`sources/README.md`) and the pages that justify each rule; the pay-rules sheet cites them. The TP-1015.F confirms the Québec income-tax method used by the engine. Documentation only: no calculation changes.
- **V2.4.366 — Federal tax past the yearly ceilings.** Once the QPP / EI / QPIP maximums are reached, the federal credit now keeps the annual maximum (CRA T4127 note on factor K2) instead of dropping to zero, which raised the weekly federal tax by about $10 for a high earner. Posted talons keep their amount. No migration. The Québec side is still to confirm.
- **V2.4.365 — Talon: 2nd RRQ contribution and ceilings.** The Calcul talon now prints the « 2e Contr. Au RRQ » line (it was in the Retenues total but not itemized), stops « Gains AE » / « Gains RRQ » at their yearly ceilings and shows « Gains supplémentaires RRQ2 », like the employer's own stub. Talons already kept are rebuilt when shown. The comparison with a real talon uses the same rule. Display only: no pay amount changes, no migration.
- **V2.4.364 — Public repository cleaned (Law 25).** Employee names and per-person pay details removed from the docs, comments and test data; a rule now forbids them in any file. Git history still holds old versions. No migration.
- **V2.4.363 — Adjust the return paid without benefits.** « Adjust hours » (Payroll week) now has a fourth line, **Return without benefits**: hours paid at the plain rate with no social benefits, no safety equipment (as on the owner's own talon of week 46). It adds to the result shown in the window. Apply migration 0172 before publishing (before it, the three other lines keep working).
- **V2.4.362 — « Adjust hours » can no longer double a week by mistake.** What is typed in Payroll week › Adjust hours is ADDED to the calculated hours (not a new total). The window now shows « Hours calculated », « Adjustment » and « After adjustment », says it in the text, and when the adjustment is at least half of the calculated hours it asks for a confirmation (typing a week's total again doubled its hours). No migration.
- **V2.4.361 — Parking above $20.** An employee can now save a job with parking receipts totalling more than $20 (before, the form refused it with a misleading message). He types the real total; the app pays at most **$20 a day** and keeps the typed total on the claim. Apply migration 0171 before publishing.
- **V2.4.360 — Overtime download, one line per OT.** The « Overtime » Excel / PDF is now a single table: one line per employee, **day** and OT (columns Employee · Day · OT · 1.5x · 2x · Return · Total overtime) with a totals line. The weekly table by day is gone. No migration.
- **V2.4.359 — Follow-up note on an absence.** When you add (or edit) time off — « Absence » included — in Team › Absences, there is now a private « Follow-up note » box (what was said, reason, warning given), shown under the entry afterwards, to keep a trail toward written sanctions. Managers only: the employee never sees it (separate table, migration 0170, apply it before publishing).
- **V2.4.358 — Send to the Google Sheet again.** New tab **Configuration › Google Sheet** (owner only): sends the jobs that are already approved (a period, from 2026-10-17 by default) to the sheet again, without touching their approval. The Apps Script skips every JobID it already wrote, so nothing is written twice; the screen says how many rows were added and how many were already there. Found because the sheet's Data tab stopped at 250 rows on 2026-10-16 while 103 later approved jobs were marked as exported. Redeploy `push_approved_batch`. No migration.
- **V2.4.356 — Overtime download: no weekend unless needed.** Saturday and Sunday are left out of the « Temps supp. » download (Excel and PDF) unless somebody has overtime on that day; Monday → Friday are always shown. No migration.
- **V2.4.355 — Overtime download: the OT on its day.** The OT numbers are no longer one list per employee: each day of the « Temps supp. » download (Excel and PDF) has four columns, 1,5x · 2x · Retour · **OT**, so you see which OT carries the overtime on which day. No migration.
- **V2.4.354 — Overtime download: the OT numbers.** The « Temps supp. » download (Excel and PDF) has an **OT** column after the employee: the OT numbers of the jobs that carry overtime that week, in date order, each once. No migration.
- **V2.4.353 — Overtime download: the return time in its own column.** Each day of the « Temps supp. » download (Excel and PDF) now has three columns: 1,5x · 2x · **Retour**. The return is the return time paid without benefits, shown only on days that have overtime; it is not overtime and is not in the « Total temps supp. » (a « Retour » total column sits beside it). No migration.
- **V2.4.352 — Download the overtime only (Excel or PDF).** A **« Temps supp. »** button (Excel / PDF menu) beside « Télécharger la semaine », on the manager dashboard and in the week snapshot (for the chosen week): per employee and per day, the hours paid at 1,5x and at 2x by the payroll engine, with totals; only employees who have overtime, from the submitted, to-update and approved jobs (a draft is not counted). The PDF is the browser's print dialog (« Save as PDF »). No migration.
- **V2.4.351 — Reader follow-up: percentage of exact readings, day by day.** The OCR tab now shows the share of followed readings a manager did not have to change, and a « Jour par jour » table (day of the reading: readings, changed, % exact) to see whether the reader improves after each change. No migration.
- **V2.4.350 — Overtime proof reader: it now learns from its mistakes.** The OCR tab has a **« Corriger la lecture »** section in the capture preview: a manager picks the minutes the capture really shows (time at the client, return) and saves; the proof takes them at once. Behind it, a reading log (`overtime_reading_log`, migration 0169) keeps, for every reading of the new form, what the reader saw (circle positions, choice lines, question headings: never personal text) and what it answered, next to the correction. Each corrected case can be replayed offline as a test (`src/lib/ocr-cases.json`), and the tab shows how many readings had to be corrected. Apply migration 0169, redeploy `process_overtime_evidence`.
- **V2.4.349 — Overtime proof reader: browser toolbar no longer hides the answer.** On a phone capture where the question 2 list reaches the bottom (the Safari toolbar is visible), the reader took the toolbar icons for extra selected circles and gave up, leaving « time at the client » empty although the circle was clearly filled. The circle that sits on a choice line now wins. After the function is redeployed, « Tout relire » fixes the old captures.
- **V2.4.348 — OCR tab: captures back in the right order.** Since V2.4.341 the OT typed by the employee is attached to both captures of a job, so both counted as « capture 1 » and fell back to the upload order (the return sometimes came first). The order now follows what the picture shows: the time at the client first, then the return.
- **V2.4.347 — Safety equipment on worked hours only.** The 0.80 $/h safety-equipment allowance is no longer paid on return-to-warehouse time (no social benefits there): stubs, DAS and the payroll week now count the worked hours only. Rules sheet updated.
- **V2.4.346 — « Foreman since » date.** A profile with the foreman role can now have the first day of the role (« Contremaître depuis le » on the employee card). The CCQ weeks before it are paid like an ordinary employee everywhere (payroll week, stubs, DAS, costs, reports, Google export); empty = foreman since always.
- **V2.4.345 — Adjust hours before payroll.** In Payroll › Pay of the week the owner can add or remove hours for one employee and one week (simple rate, 1.5x or double), with a written reason, before « Comptabiliser ». The adjusted hours feed the calculation and the talon; a posted week can no longer be changed; every change is audited.
- **V2.4.344 — « Who read » works again in Communications.** The list of readers was read in one request, which returns 1 000 rows at most; the table now holds more (one row per message and per person), so the newest messages looked unread by everybody. It is now read page by page. No migration. Also: the small explanatory text under the « Overtime for which OT? » box is removed (the box alone is enough).

- **V2.4.343 — « Week » tab for foremen.** A foreman's weekday minimum of 8 h (the pay top-up) is now counted in the « 1x » line, so the week shows what is actually paid (e.g. 40h00 regular + 2h15 overtime), with a « incl. 8 h minimum top-up » line. The « Return (no benefits) » label is now just « Return ».
- **V2.4.341 — Overtime proof: the OT is asked first.** The Microsoft overtime form no longer asks for the work order (only « 2. Real overtime duration at the client » and « 3. Return duration »). Before the proof page, a single box asks « Overtime for which OT? » (3 to 8 digits); it is kept next to the proof and shown to the managers in the OCR tab. The two example pictures are replaced by the new form (question 2, question 3). An OT that the reader no longer finds on the picture no longer makes a proof « incomplete ». Needs migration 0166.
- **V2.4.340 — Pictures on the notes.** « My notes » and « Foreman » notes can carry up to 10 pictures or screenshots each (a private note's pictures are seen only by its author, a shared note's by every manager, a foreman note's by the foreman and the managers). Each screen has a « Download pictures » button: one day or one week as a ZIP (pictures named by date / author / work order + a notes.txt with the text of each note). Needs migration 0165. The one-shot weekly bundle (overtime proofs, accident-register pictures, weekly summary…) is the next step: its content list is set item by item.
- **V2.4.339 — Field Service check can no longer be bypassed.** Leaving the work-order form and coming back (restored draft) used to clear the « Field Service values differ / missing » block, so Save worked again; the block now comes back with the draft. The two distances (« Miles Traveled » and « Distance réelle parcourue ») are also compared when the OCR misreads the « Miles Traveled » label. No migration.
- **V2.4.338 — Proof read right after it is replaced.** When an employee replaces the overtime captures of a returned sheet, the dialog reads them (about a minute), says for each one whether it matches the sheet (or what is wrong: minutes differ, something missing, text message, wrong page…) and, once everything matches, shows **« Submit again »** (the day's usual submission). Needs migration 0164.
- **V2.4.337 — Scheduled communications.** In Communications, « Schedule the sending time » picks a Montréal date and time (1 minute to 90 days ahead): the message is saved but invisible to the recipients until then; at that time they get it (bell, pop-up) and their phone is notified. The list shows it as « Scheduled: date » while it waits; deleting it before then cancels it. Migration 0163 + the `send_push` function.
- **V2.4.336 — Clock dialog shortened + persistent banner.** The overtime-proof dialog opened from the History clock is now short: the same « Take 2 screenshots of the form… » block with the two new example photos (the old example image and the long rule are gone); a second capture can be added. When a manager sends a proof back, a red banner stays at the top of every page (« Overtime proof refused (OT …): provide the refused screenshots ») until the work sheet is submitted again; its button opens that work order's clock.
- **V2.4.335 — Proof message reworded.** « Take 2 screenshots of the <form> BEFORE pressing Submit »: the word « form » opens the overtime confirmation form in another window; then the two example photos with what each shows (photo 1: question 1 OT number, question 2 time at the client; photo 2: question 3 return time, if any). Same block in the pop-up of the proof-sent-back notification.
- **V2.4.334 — Notification when a proof is sent back.** When a manager sends a job back because of its overtime proof (« Renvoyer pour correction » of the OCR tab, or the automatic return of a wrong picture), the employee gets a notification (bell, pop-up until OK, phone push for the manual return): the OT and the day, the reason (incomplete / unreadable / does not match / wrong picture), how to fix it (History › the clock of that OT) and the two example captures with how to take them. Migration 0162.
- **V2.4.333 — Folded conform proofs (OCR tab).** In « Per proof », a work order whose captures are ALL conform and readable is folded on one line: the OT and time at the client come from capture 1, the return from capture 2, small 1 and 2 beside the name, one button to see both pictures and a chevron to show the captures one by one. A work order where one capture (or both) does not fit stays open by default, the values that do not match in red.
- **V2.4.332 — Short overtime-proof message.** The pop-up that asks for the overtime proof is now one line (form link + OT), two short sentences and the two example screenshots (1: OT and ticked time; 2: ticked return time) instead of the long text.
- **V2.4.331 — « Incomplete » proofs.** A capture of the new form is « Conform » only when its job's captures gave the OT AND BOTH answers (at the client and return), together. A job whose captures never gave the OT, the return or the client time is « Incomplete » (in « To check »), no longer « Conform ». The function also logs where the circles and the choice lines were when a circle gives no answer.
- **V2.4.330 — « Conform » only when minutes were read.** A capture that gave an OT but no minutes (question 1 only, or answers not read) is now « Unreadable », no longer « Conform ».
- **V2.4.329 — Question 3 « 0 » now read.** When OCR loses a line of the choice list (the « 0 » read as a letter, or dropped), the missing choice is put back where the evenly spaced list says it is, so a capture with « 0 » selected is no longer « unreadable ». The function also logs where the circle and the choice lines were when a circle gives no answer.
- **V2.4.328 — « 1 » / « 2 » of the OCR boxes.** « 1 » is the capture that reads the OT and the time at the client, « 2 » the one with the return, whatever the order they were sent in.
- **V2.4.327 — OCR « By proof » view: Sparklog timesheet only, captures grouped.** Britton is no longer shown or compared in this view (it stays in « By OT »): OT, at-the-client and return are each Proof · Sheet, and the result badge is only « Gap / sheet ». The two captures of one work order are one box with a heavier outline and a small « 1 » / « 2 » next to the name. The OCR download can also take **one single day** (a « Day » menu under the week), not only the whole week.
- **V2.4.326 — OT group in the OCR « By proof » view.** The OT is now three columns, **Britton · Proof · Sheet**, like in « By OT »; an OT that differs from the others is red; an SMS proof shows « SMS ».
- **V2.4.325 — Result column of the OCR tab.** The reader now says what the picture is: **Field** (a Field Service work order), **SMS**, **Old form** (the form « Temps réel de TS », from 2026-11-23), or the new form. For a valid proof the column says **Gap / sheet** (the proof differs from the timesheet), **Gap / Britton** (differs from Britton's line) or **Gap / sheet / Britton** (Britton's line and the timesheet differ). An employee's name is green only when everything agrees. Pictures that are not a valid proof count as « no proof » in the By-OT comparison. **Apply migration 0161, then redeploy `process_overtime_evidence`, then « Tout relire ».**
- **V2.4.324 — Better reading of the new overtime form.** Captures of only part of the form (no title, question 2 alone, question 3 alone) are no longer refused as « wrong capture »: every visible piece of the form counts (its questions, the hint under question 2, « + de 120 minutes », the question 1 label, the Microsoft Forms address). The OT written in question 1 is read again (shown next to the ticked answer). Thin or half-hidden ticked circles (cut by the phone's bottom bar, compressed pictures) are found too, and so is the chosen answer of a form already sent (iPhone: grey filled circle, read-only). A capture whose question heading is scrolled out is still read (question 2 by the hint under it, question 3 by « Commentaire » under it). **Redeploy `process_overtime_evidence`, then « Tout relire ».** No database change.
- **V2.4.323 — Pages viewed by managers (Journal).** New **Pages viewed** tab in Advanced › Journal (owner only): for each manager and each day, the pages and tabs opened and how many times. Recorded from the moment migration 0159 is applied; only page names are kept. **Apply migration 0159.**
- **V2.4.322 — Two captures at the proof step.** The overtime proof step now asks for **two captures** at once (« Durée réelle du temps supplémentaire » and « Durée du retour »), each with its own button; « Send the 2 captures » is enabled when both are chosen. Both are saved with the job in one transaction (before the job is submitted), no more adding the second one afterwards from the clock. Needs migration 0160 (apply it before the app update).
- **V2.4.321 — New overtime form (« Confirmation de surtemps »).** The form changed: two multiple-choice questions, « Durée réelle du temps supplémentaire » and « Durée du retour » (0, 15 … 120, « + de 120 minutes »). The reader now finds the ticked circle on the screenshot and takes the minutes written on its line; the OT is no longer read from the form (it comes from the work sheet the proof belongs to). The two answers may be on one long screenshot or on two captures of the same OT. « + de 120 » shows as « 120+ » and agrees with anything above 120. The employee text and the example picture are updated. Function `process_overtime_evidence` redeployed (v16); then « Tout relire ». No database change.
- **V2.4.319 — Download the week.** In the timesheet page, a **Download the week** button (left of « Week snapshot ») gives the whole week as a spreadsheet: one row per employee, hours and km for each day, week totals and paid (rounded) time. The same button is in the snapshot, for the week chosen there. No database change.
- **V2.4.318 — Open in a separate tab.** The tabs of every manager page (À traiter › OCR, Time, Payroll…) and the two buttons « Week snapshot » / « Last week » are real links: right-click, middle-click or Ctrl-click opens them in their own browser tab, so several can be open side by side. A normal click behaves as before. No database change.
- **V2.4.317 — « By OT »: an OT group (Britton · Proof · Sheet).** The single OT column is replaced by a group **OT** with three columns, like « At the client » and « Return »: the OT as **Britton** says it, as read on the **time proof**, and as written on the **work sheet**. An OT that differs from the others is in red; the proof column says « SMS » for a text-message screenshot. Same in the downloaded file. No database change.
- **V2.4.316 — « By OT » shows the Britton table's name, OT and day.** When a row has a Britton line, the **date, the name and the OT** shown (in the app and in the downloaded file) are those of the Britton line — its « Date » column classifies the day, and the « Day » menu follows it; the sheet's own day appears underneath only when it differs. A row with no Britton line keeps the sheet's. No database change.
- **V2.4.315 — Britton table: the day of a line is the « Date » column again.** Correction of V2.4.303: the day of a line is its **« Date » / « Date installation » column**, not its end time (the end time is kept only as the time, and gives the day when « Date » is blank). Both columns are needed in the file. **Import the two files again (16-18 Nov. and 19-20 Nov.)** so the stored days follow the « Date » column: a line imported again replaces its old copy. No database change.
- **V2.4.314 — Downloaded file: good name and OT in green.** When Britton has a line for the work order (« All agree », « Britton differs », « Proof differs », « No proof »), the **name and the OT are in green bold**. When Britton has no line: the OT is red, the name green if the person is in Britton's table, red if not. No database change.
- **V2.4.313 — Downloaded file: green figures when everything agrees.** On a « All agree » row (pale green) the figures are also in **green bold**, like a name that is in Britton's table. No database change.
- **V2.4.312 — The text-message screenshot is named « SMS »; names in green / red when not at Britton.** A screenshot of the approval **text message** (« Overtime request approved… ») instead of the form capture is no longer called « Wrong screenshot »: it is shown as **SMS** — **not a valid proof** (flagged like a wrong screenshot, « To check », and counted as « No proof » in the « By OT » table, where the proof columns say « SMS »). When Britton has no line for a work order, the **OT is red**; the **name is green** when the person IS in Britton's table around that day (the OT is probably the wrong one) and **red** when they are not there at all. A remark lists the OT Britton has for them. **Apply migration 0158 and redeploy the `process_overtime_evidence` function**, then « Read all » on the screenshots already marked wrong.
- **V2.4.311 — « Not at Britton » in red; OCR tab columns grouped like the file.** When Britton has no line for a work order (« Not at Britton »), the **name and the OT are in red** in the table and in the downloaded file. The OCR tab's « By proof » view now has the same two-line header as the file: **At the client** / **Return** over Britton · Time proof · Work sheet (Britton only when a table was imported). No database change.
- **V2.4.310 — « Change the minutes »: submit for the employee.** In the same screen (Advanced › Emergency timesheet), each saved / updated sheet has a **« Submit the sheet »** button, and a day button submits **all the unsubmitted sheets of the day** with one reason. The overtime proof and the month-end inventory are not asked (as for the emergency entry); the times, overlap and kilometres are still checked. Written in the Journal with the reason. **Apply migration 0157.**
- **V2.4.309 — Comparison table download: tighter table.** The Excel file now has a **two-line header** (« At the client » / « Return » over Britton · Time proof · Work sheet; the other columns span both lines) and much narrower figure columns (10 characters). No database change.
- **V2.4.308 — Comparison table download: coloured rows.** In the Excel file, a line where everything agrees is **pale green**; a line where every source is there but one differs (« Britton differs », « Proof differs ») is **pale orange**; the other lines stay plain. The odd figure stays in red. No database change.
- **V2.4.307 — Comparison table: a « Remark » that says why a line does not match.** « OT done N day(s) before Britton's end date »; « this employee has this OT on another day »; « no such OT for this person: their OT in Sparklog are … — wrong OT number? »; « Britton has a line for this person on another OT »; « no work sheet these days ». Shown under the result and as a column of the Excel file. Nothing is matched by guessing: it is only a hint. No database change.
- **V2.4.306 — Comparison table: day filter by Britton end day.** The « Day » menu of the « By OT » view now also finds a line by the day Britton's line **ends** (work done on the 19th, form filled on the 20th appears under both days); the date column shows « Britton: ends 20 Nov » when it differs. No database change.
- **V2.4.305 — Britton import: older table layout.** The Britton import (À traiter › OCR) now also reads the table of 16-18 November (columns « First Last name », « Company », « OT number », « client », « Auto », « total hours »): « client » = minutes at the client, « Auto » = return. No database change.
- **V2.4.304 — Comparison table: columns grouped, downloadable.** In À traiter › OCR › « By OT », the columns are now grouped by what they measure: **at the client** (Britton → time proof → work sheet) then **return** (same order), both in the app and in the file. New button « Download (Excel) »: the lines shown (current filters), as an .xlsx table without any picture, with the odd figure in red, a frozen header and a filter. « Form » is now called « Time proof » and the Sparklog timesheet « Work sheet » on this screen.
- **V2.4.303 — Britton import: the day is the end time's day.** The « Date » / « Date installation » column of the Britton table is the date the form was submitted: it is no longer read. The day of a line is the date of its « Heure de fin » (that column is now the one required). A Britton line goes with the Sparklog work order of the same OT whose day is the line's day or up to two days before (a form filled the next morning or after a week-end). Lines already imported are read with the date of their stored end time: no re-import needed (a re-import of the same line replaces it, never doubles it). The line that had no installation date is now read.
- **V2.4.302 — Overtime compared per OT: Britton · Form · Sparklog.** Once a Britton table is imported, À traiter › OCR gets a second view, « By OT »: one line per overtime work order with the minutes « at the client / return » of the three sources (what Britton approved, what the employee wrote on the request form, what the Sparklog timesheet says) and one verdict — all agree, no proof, form differs, Britton differs, not at Britton (overtime in Sparklog with no Britton line), not in Sparklog (Britton line with no such work order). The odd figure is in red; the default filter shows only what needs checking. Only the days Britton sent. Read only.
- **V2.4.301 — Britton import: the real titles are recognised.** The work-date column of the real file is « Date installation » (the import only knew « Date »): it now accepts « Date » and « Date … » (not « Date de fin »). When the columns are not found, the message now lists which ones are missing. Checked against the real 19-20 November table: header found, 38 lines read, the line without an installation date listed as skipped.
- **V2.4.300 — Britton table also as .csv.** « Import Britton » now takes the Excel file (.xlsx) **or a .csv** (semicolon, comma or tab separated; accents read whether the file is UTF-8 or Windows-1252). The type is recognised from the file itself, not its name. The old binary .xls is refused with a message (save it as .xlsx first). No database change.
- **V2.4.299 — Britton overtime table, compared with Sparklog (migration 0156).** In À traiter › OCR a manager imports the Excel table Britton sends (end time, electrician, company, OT, execution minutes = at the client, return minutes, date, note, total). Each line is shown beside the Sparklog proof of the same day and OT (« Britton client » / « Britton return » columns, gaps in red, filter « Gap with Britton »), and « Britton without a proof » lists the lines Sparklog has no proof for. Importing the same file again updates the lines, never doubles them. Read only: nothing changes a job or a pay.
- **V2.4.298 — Add the overtime proof of a sheet (same special option, migration 0155).** With « Change the minutes » on, each sheet shows whether it carries an overtime proof and an « Add the proof » button (with the written reason): the owner picks the picture, it is stored in the employee's folder and read by the OCR queue like any proof, and the employee sees it in the History. Kept in the Journal.
- **V2.4.297 — Delete a sheet (same special option, migration 0154).** With « Change the minutes » on (Advanced › Emergency timesheet) the owner can also delete a saved / to-update / submitted sheet (never approved or exported), with a written reason; the sheet is copied into the Journal first.
- **V2.4.296 — Overtime proof kept when no longer needed (migration 0153).** When a day falls back to the line (8 h / 10 h) its proofs are no longer deleted: they are marked « Proof not needed » (OCR tab, preview, downloaded sheet) and kept, and the mark goes away if the day passes the line again.
- **V2.4.296 — Change the minutes of a sheet (special option, owner only).** In Avancé › Emergency timesheet, a switch « Change the minutes » (off by default, migration 0152). While on, a red banner shows on every management page and the owner can move the Start / End of a sheet (saved, to update or submitted; never approved or exported) with a written reason. For cases like 6:57 → 15:00 (3 minutes of overtime) where nobody wants to fill a proof form. Each change is audited (before / after / reason).
- **V2.4.295 — Week snapshot: all the jobs of the week.** The snapshot read the week in one request, which returns 1000 rows at most; the week of 15 → 21 Nov holds 1054 jobs, so some days showed no hours or too few. It now reads the week page by page.
- **V2.4.294 — Timesheet: « All » in the existing menu.** The extra status menu added in V2.4.293 is removed from the filter row. The pile selector that was already there (under the ★ legend, one employee selected) gets an « All » option, first and default: the four piles one under the other on a phone (on a computer they were already side by side).
- **V2.4.293 — Timesheet: status menu back to a menu, with « All ».** The four tick boxes of V2.4.291 are replaced by the status menu again, now with an « All » option first (default): All, Saved, To update, Submitted, Approved. A chosen status also applies when one employee is selected (only that column is shown).
- **V2.4.292 — OCR preview wording.** The comparison title reads « Form capture / Sparklog time » (FR « Capture form / temps Sparklog ») and the legend line under it is removed.
- **V2.4.291 — Timesheet: status filter.** The status menu becomes four tick boxes (Saved, To update, Submitted, Approved): any combination, all four shown by default; with one employee selected only the ticked columns appear (before, that menu did nothing there). `?status=submitted,updated` in the URL still works.
- **V2.4.290 — OCR preview: day start and the 8 h line.** The preview and the downloaded image show when the day began and the clock time at which the day reached 8 h (10 h on a 10-hour day), so the « minutes at the client » expected can be followed.
- **V2.4.289 — OCR tab: download.** A « Download » button (same principle as Proofs › Download: one week, one ZIP, what was already taken is remembered) gives one image per proof: the screenshot with its sheet beside it, like the preview. The preview and the image now show start → arrival → end, the return (minutes and km) when there is one, and the km out / return.
- **V2.4.288 — « To update » status.** A job sent back for correction (status `updated`) is now labelled « To update » (FR « À mettre à jour ») for employees and managers, and the management timesheet has a « To update » filter and column, so returned jobs are no longer hidden when one employee is selected.
- **V2.4.287 — OCR tab: day filter.** A « Day » menu (« All days » or one of the work days present, with its count) narrows the table; « Read all again » then applies to that day only. The client / return columns are now named « Form », « Sparklog », « Return form » and « Return Sparklog » (what the employee wrote in the form, against what the timesheet says). No migration.
- **V2.4.286 — OCR tab: send a job back for correction.** Behind a switch (Configuration › Settings › « Send back for correction (OCR tab) », off by default, migration 0151), a « Send back for correction » button (table row and screenshot preview) gives a submitted job back to the employee, who can fix it and replace the proof (same call as the other manager screens: `return_job_for_correction`). The preview title now shows the OT number. The proof window of a job that can still be edited now says how to redo a screenshot (retake it, do not send the form again, always take it BEFORE pressing « Submit ») with the same example picture. Migration 0151.
- **V2.4.285 — OCR tab: read again, one or all.** Every reading now has a « Read again » button (not only failed ones) and « Read all again (n) » puts every reading shown back in the queue (after a confirmation, 300 at a time). Migration 0150 (`requeue_overtime_proofs` accepts any reading that is not already waiting) — apply it first.
- **V2.4.284 — OCR reader: a date is no longer read as minutes.** A form screenshot whose return answer was empty had its date answer (2026-11-19) read as 2026 min of return. The reader now takes at most 3 digits and never a number followed by another digit or a date separator. Beyond that, the reader now reads each answer **on the line under its question** (OCR.space line positions, `isOverlayRequired`), whatever order the plain text comes in; the text reading stays as a fallback. Function `process_overtime_evidence` to redeploy. No migration.
- **V2.4.283 — OCR tab: links and side-by-side preview.** The employee name opens a menu (employee card in a window, or the timesheet on that day); the OT opens a menu (this job only, or the whole day). The eye button now shows the screenshot next to a summary of the linked work order (status, hours, return, km) with the gaps against the reading in red. No migration.
- **V2.4.282 — Queue status in the OCR tab.** A queued proof shows « n of 5 tries failed » and the time of its next try (or « Not yet tried »). No migration.
- **V2.4.281 — Automatic return of a wrong proof (switch).** Settings › General › « Proof check »: when on, a submitted job whose proof was read as `wrong_document` goes back to the employee (status `updated`, unlocked, the wrong picture removed, audit `job_returned_wrong_proof`); approved jobs are never touched. Off by default. Migration 0149; function to redeploy.
- **V2.4.280 — « Wrong screenshot » is recognised.** An employee sent a work order as his overtime proof and the reader called it conforming (the work order carries an OT number in its header; an OT number alone proved nothing). The reader now checks that the picture IS the overtime form (its own questions are there) and marks anything else `wrong_document` — shown as « Mauvaise capture » in À traiter › OCR (counted in « À vérifier »), and as a red alert in « À regarder d'abord » for a submitted day; the numbers read on it are dropped. A manager can still put it back in the queue if the reader was wrong. Migration 0148; function to redeploy. Not yet: blocking the employee (see NOOB).
- **V2.4.279 — the OCR tab starts on 16 November.** It lists only the proofs of work dates from 2026-11-16 (the per-work-order rule), so older failures no longer clutter it nor count in « Remettre les échecs en file ». The 76 older proofs that waited in the reading queue were taken out of it (set back to « failed »). No migration.
- **V2.4.278 — OCR proofs are read from a queue, one a minute.** The reading service refused most requests when every proof was sent at once. New proofs now wait in a queue (`pending`) and a scheduled job reads **one a minute**: the one never tried first, then the one tried longest ago. A proof the service refuses goes **back to the bottom** of the queue and is not tried again for 10 minutes × its attempts (the next one is read meanwhile); after 5 attempts it becomes « Lecture échouée ». In À traiter › OCR: new state « En file », button « Remettre les échecs en file », the table reloads by itself while proofs wait. Migration 0147 (also puts back in the queue the failures of the last 14 days); function to redeploy.
- **V2.4.277 — OCR: failed readings are told apart and can be read again.** Most « unreadable » proofs were not unreadable: the reading service (OCR.space) refused the requests (HTTP 429, too many requests). The `process_overtime_evidence` function now tries again (3 attempts, growing pause) and, in À traiter › OCR, such a proof shows « Lecture échouée » (not « Illisible »), with a « Relire » button per line and « Relire les échecs (n) » (one at a time, manager only; a proof already read is left alone). **Function to redeploy.** The cause on the service side is the OCR.space key / quota: see the owner list (NOOB). No migration.
- **V2.4.276 — « OCR » tab in À traiter.** Next to « À approuver » and « Justificatifs », a new **OCR** tab lists every overtime proof screenshot as one table line: date, employee, the work order's OT, and what the reader found (OT, minutes at the client, return minutes) next to what the work order expects, with a result (matching / difference / unreadable / not read) and a button to see the screenshot. Differences are in red; filter by state and search by employee, OT or date. Read only: nothing here changes a work order. Expected values are now worked out **per work order** (each proof stays on its own work order). No migration.
- **V2.4.275 — clearer overtime-proof request.** The pop-up is titled « Preuve de temps supplémentaire requise », states the rule (every OT past 8 h — 10 h with « 4 jours de 10 h » — has its own screenshot of the « Confirmation de temps supplémentaire » form, shown as a link to the form already listed in Profil › Formulaires, so its address is edited there, never in the code), says which OT this proof is for and that it can be seen or replaced from the History clock, and shows « the whole form on the screenshot » in red. The old « your daily total exceeds 8 hours » sentence is gone. No migration.
- **V2.4.274 — one proof per overtime work order starts on 16 November (migration 0146).** The rule had been set to start on the 17th (UTC date) while it was decided on the evening of the 16th, Montréal time: work dates from **2026-11-16** now need one proof per work order past the line, in the app and in the database. Days before the 16th keep one proof per day.
- **V2.4.273 — supper no longer shows an error to the employee; proof visible on older days.** The automatic $30 supper failed whenever the form still held 0 minutes for the day (the database refuses a claim under 10 h 15): the minutes are now recomputed from the day's saved work orders. If a claim still cannot be created the employee sees nothing; managers get a « supper manquant » alert (À regarder d'abord / review alerts). In History the overtime clock is now a button on days before the per-order rule too (read-only for submitted days). No migration.
- **V2.4.272 — the database now REFUSES a work order past the line without its own proof (Phase 11).** From 2026-11-17, submitting a work order that crosses the day's 8 h line (10 h with « 4 jours de 10 h ») or comes after it is refused unless **that work order** has its own overtime screenshot: 2 work orders past the line = 2 proofs required, 3 = 3. The rule is checked in the database (not only in the app) and a capture claimed by another job does not count. Earlier dates keep one proof per day; drafts are never blocked; office staff and the owner's emergency submission stay exempt. « Soumettre la journée » in History names how many work orders still miss their screenshot (red clock with a +), and the error message explains what to do. Migration 0145.
- **V2.4.271 — one overtime proof per work order, kept on its own work order (Phase 10).** From 2026-11-17 (today, the day it was decided), every work order that goes past the 8 h line (10 h with « 4 jours de 10 h ») carries its own screenshot of the overtime request form, and each screenshot stays on the work order it was added for (3 such work orders = 3 proofs). In History the clock of a work order is a button: it opens the screenshot and, while the sheet is not submitted, lets the employee **replace it, remove it, or add it** when it is missing (a red clock marks a work order past the line without its proof). A submitted sheet is changed only by the managers. Managers see the clock on each work order that holds a proof. Earlier days (before 2026-11-17) keep one proof per day. The app explains the rule in the pop-up that asks for the screenshot, in the clock window and in a red notice at the top of History when work orders are missing theirs. Migration 0144. The database still only requires one proof to submit a day (refusing a day with fewer proofs than work orders is the next step).
- **V2.4.270 — fix: the overtime proof is no longer asked again and again.** V2.4.269 counted the day's proofs by reading `overtime_evidence`, which only managers can read, so for an employee the count was always 0 and the proof could be asked again on every edit. The check is back to the day-level rule (asked while the day passes 8 h and no job of the day carries the proof). The « one proof per work order » rule returns in the next step with a readable source. Migration 0143 stays (harmless).
- **V2.4.269 — one overtime proof per work order past 8 h (Phase 9a).** A day that has several work orders past the 8 h line (10 h with « 4 jours de 10 h ») now asks one screenshot of the overtime request form for **each** of them (« Capture 2 sur 2 »): the first work order that crosses the line and every one after it, taken in time order. The proof is asked again on each save until the day holds as many proofs as work orders past the line. Managers see every proof of the day on the job. The database still requires at least one proof to submit the day (refusing a day with fewer proofs than work orders is the next step, Phase 9b). Migration 0143.
- **V2.4.268 — month-end subcontractor inventory (Phase 8).** In Inventory › « Inventaire fin de mois » (managers only) a manager schedules
  the day of the month-end inventory form (a Microsoft form Sparklog cannot read) for the chosen people (the ones who run a warehouse). That day, at the end of their
  shift (and from a banner in History), they send **5 to 10 screenshots** of the filled form; the pictures are sent as they are picked. Until the proof is sent the database
  refuses to **submit** their work sheets dated on or after that day (drafts are never blocked; the emergency sheet submitted by the owner is not blocked). « Je ne l'ai pas
  encore » keeps the sheets as drafts. Managers see each person's state (received / late / due / scheduled), look at and download the pictures (one ZIP per day or per person),
  can « Débloquer » someone, and set how long the pictures are kept (60 days by default, 7–365, separate from the overtime proof). Migration 0142; `cleanup_overtime_evidence` also purges expired pictures.
- **V2.4.267 — overtime proof asked only on the day's last work order.** Saving a job in the middle of the day no longer opens the overtime-proof pop-up when the day already passes 8 h with the jobs still to enter: the proof is asked on the last work order (« Dernier OT de la journée ? » = Oui) or when a day is submitted from History. The database rule is unchanged (the proof is required to submit the day).
- **V2.4.266 — « Hier à 23 h 58 » removed.** The yesterday snapshot button and its window are gone from the manager's Live Crew board (the weekly snapshots stay). No database change.
- **V2.4.265 — employee card from the week snapshot.** In the « Cette semaine » / « Semaine passée » snapshot, an employee's name is now a link: clicking it opens that employee's card (all its tabs, same fields and saves as Équipe › Employés) in the same pop-up, with a « Retour au snapshot » button that brings back the table on the same week, refreshed.
- **V2.4.264 — « Conditions de paie » is more compact.** The column titles of the table are short (« 1st trip unpaid », « Return w/ benefits ≤ 40 h », « 1st OT hour 2× »…) and written upwards, so each column is narrow; the full name shows when the pointer rests on a title, and **clicking a title opens a plain-words explanation of what the rule does** (for a travel line: its default, its choices and the agreement article). Nothing else changes.
- **V2.4.263 — « Conditions de paie » table.** New tab Gestion › Configuration › Conditions de paie: one table, a row per employee, that gathers the « Pay and options » of every employee card (time rules, team-leader premiums, flat rate, km rate, phone, storage, entry options) and the « Travel and expenses » lines. Tick a box, type an amount or pick a travel choice: it is saved at once to the same place as the card or the Travel page (nothing else changes). Search, warehouse filter, show/hide groups of columns, and « All / None / For all… » above a column (with a confirmation). Travel lines are still not read by the payroll engine.
- **V2.4.262 — the overtime proof is checked against the day.** The overtime-request-form screenshot is read automatically (OCR) and only three numbers are kept: the OT, the minutes at the client and the return minutes. In « À vérifier avant d'approuver », an alert appears when the form does not match what Sparklog calculates for the day (OT = last job of the day; minutes at the client = paid minutes beyond 8 h, return left out; return = the billable return entered at the end of the day), or when the picture could not be read. Alert only: nothing is blocked. Migration 0141 and a redeploy of `process_overtime_evidence` are needed.
- **V2.4.261 — overtime proof is now a screenshot of the request form.** The employee dialog that appears when a day passes 8 h now asks for a screenshot of the filled-in overtime request form (name, company, OT number, minutes at the client, return-to-shop minutes, justification) instead of the SMS; the example image and all texts (FR/EN) are updated, and manager-side labels say « proof » instead of « SMS proof » (older SMS proofs stay readable). Still one picture per day, still not read automatically.
- **V2.4.260 — « À regarder d'abord » is collapsible.** In Gérer › À traiter, the « À regarder d'abord » card folds / unfolds (title is a button with the day count); the choice is remembered in the browser and shared with the « À vérifier avant d'approuver » box.
- **V2.4.258 — documentation refresh only.** `NOOB.md` (what is left to do) and `CLAUDE.md` §6 are brought up to date: current to-do list for the owner, condensed recent changes, migrations 0135–0140 marked as applied, pointer to `OFFICIEL.md` for the compliance plan.
- **V2.4.257 — compliance master plan (`OFFICIEL.md`).** New reference document at the repository root: the requirements of the construction collective agreement (residential, art. 18.01 2) b — mobile time-clock apps: employee number only, anonymised, kept in Québec, certified providers, express consent, no continuous geolocation), Loi R-20 (to be validated) and Loi 25, the gaps of Sparklog, the target two-sided architecture (side 1 = time clock by employee number, hosted in Québec; side 2 = names / pay in a second private repository), the changes to make, a phased plan and a traceability matrix. Documentation only.
- **V2.4.256 — documentation only.** The open hardening of the « returned » label of the foreman notes is written down (CLAUDE.md §6.3, NOOB.md), not coded yet.
- **V2.4.255 — returning a foreman's sheet with a reason.** In Notes › Contremaître, « Retourner la fiche » now opens a window with an optional reason. The note keeps who returned the sheet, when and why: the other managers see « Returned by … » (a « Returned » tag on the work sheet and a block in the note), and the foreman reads the reason on his own sheet. The tag disappears once the foreman submits the sheet again (a muted « already returned once » stays in the notes list). Migration 0140.
- **V2.4.254 — the owner submits an emergency timesheet for an employee.** In the emergency timesheet (Avancé › Feuille de temps d'urgence), a « Submit it for the employee » box creates the sheet already submitted: nothing for the employee to confirm, no message to them, straight to the managers' review (useful for someone who is leaving, even if their account is already paused). A draft the employee has not confirmed also gets a « Submit for the employee » button. The overtime proof and the inventory screenshots are not required in this case; the action is kept in the audit log in the owner's name. Migration 0137.
  Same version, also: the foreman note icon on the work sheets is bigger and **red until a manager opens it, blue afterwards** (each manager has his own state; a note edited later is unread again), and always blue for the foreman who wrote it; the overtime-proof pop-up has no « × » (no outside click, no Escape) and has a « I don't have it yet » button that saves the sheet as a draft (not submitted) and says to give the proof today; the week snapshot outlines in red the saved days over the threshold with no proof yet. Migration 0138.
  Also: an employee on « 4 days of 10 h » owes **no supper** any more (engine 2.10.0, migration 0139), and the red outline of the week snapshot counts paid time (the unpaid first trip is removed) and uses 10 h for « 4 days of 10 h ».
- **V2.4.253 — the foreman note follows the work sheet.** When the work order is « CONTREMAÎTRE », the foreman can attach an optional note to the work sheet itself (button « Notes du contremaître » → « Joindre à la fiche »); it is sent with the job when he saves, and he can edit it while the job is editable. In Notes › Contremaître each note shows its work sheet; a manager can return the sheet for correction, delete the note alone, or export all the notes as a CSV. Deleting the work sheet deletes its note. The note also shows as a clickable icon on the work sheet in the managers' review, and the notes written before are attached to their sheet by the migration (so they can be edited once the sheet is returned for correction). Migration 0136.
- **V2.4.252 — foreman's 8 h in the week snapshot.** In « Cette semaine », a foreman's weekday under 8 h worked now carries « min. 8 h » (the 8 h minimum already applied to pay, talons and the Google export), and the weekly total shows « Payé … (min. 8 h/jour) ». Display only.
- **V2.4.251 — « View as employee » shows the employee's buttons.** On the Historique page, a manager viewing the app as an employee now sees the same buttons (Ouvrir, Supprimer, Soumettre, Soumettre la journée), greyed out and not clickable, instead of not seeing them.
- **V2.4.250 — return pop-up.** The question is now « Y a-t-il du temps et du kilométrage de retour à facturer ? » and the return-time list starts with **0 min** (kilometres only).
- **V2.4.249 — « Billable return? » and 0-minute entries.** The end-of-day pop-up now asks « Retour facturable ? » (return time and kilometres to bill: warehouse, home or elsewhere) instead of « Retour à l'entrepôt ? ». An entry with the same Départ and Fin is refused when saved (« Invalid hours ») instead of being stored as a 24 h job that blocks the day's submission later.
- **V2.4.248 — reopen a day for everyone.** In the day-reopening screen (Gestion › Feuilles de temps), the employee list now starts with « Tous les employés »: one click reopens the chosen day for every active employee (and offers to return the already-submitted jobs for correction in one question). A « Tout refermer » button closes every reopened day at once, after a confirmation.
- **V2.4.247 — clearer error for a 0-minute entry.** A job with the same Départ and Fin (e.g. 6:30 → 6:30) was reported as overlapping the day's first job; it now gets the « Invalid hours » message (an entry must last more than 0 minutes). No rule changed.
- **V2.4.246 — « 4 days of 10 h » time rule.** New per-employee option (employee card › Paie et options): overtime starts after 10 h of work in the day instead of 8 h. The overtime proof is then asked after 10 h and the supper after 12 h 15; all other rules are unchanged. Off by default, not for subcontractors or foremen. Migration 0135, payroll engine 2.9.0.
- **V2.4.245 — Safety-meeting decks (PDF).** `docs/governance/reunions-securite/`: three PDFs used for the crew meetings: meeting 1 (general Hilo / Messier Connexion directives), meeting 2 (safety break) and the non-conformities photo deck. Documents only, no app change.
- **V2.4.244 — Migration 0134 file.** The migration file now also revokes the default table grants of `authenticated` on `foreman_reports` (only select and insert remain), as already done in the database. No behaviour change.
- **V2.4.243 — Foreman notes.** When a foreman picks the « CONTREMAÎTRE » work order, the « Auto-fill » button of the time entry becomes « Notes du contremaître »: a short report (optional audited employee, free text) sent to the managers, who read them in Gestion › Notes › Contremaître (the former notes are the « Mes notes » tab). A foreman only writes and reads his own reports; reports cannot be edited or deleted. Migration 0134.
- **V2.4.242 — Google Sheet knows the foreman.** The Apps Script `doPost` and `push_approved_batch` now handle a foreman: no first-trip or return rule, and a new « Minimum 8 h (min) » column completes a weekday worked to 8 h on the day's first job (« Heures payées » includes it). Saturday, Sunday and holidays get no minimum. The script must be pasted again in Google (a column is added by itself).
- **V2.4.241 — Foreman role (contremaître).** New role « Contremaître » (assigned by the owner in the employee card, like Subcontractor). A foreman is paid at least 8 h for every weekday worked; overtime beyond 8 h applies as for everyone (same proof), with no return-time rule and no unpaid first trip. The time entry has no manual-entry star and no mandatory Field Service capture (a capture can still be added as proof). The work-order menu gets a « CONTREMAÎTRE » choice. Migration 0133, payroll engine 2.8.0.
- **V2.4.240 — Km typed by hand, per employee.** New option in the employee card (Équipe › Employés › fiche › Avantages): « Km saisis à la main (pas exigés sur la capture) ». For a phone whose Field Service Bilan screen is too short to show the km in the same screenshot, the missing km no longer blocks Save; the employee types the km (the field stays required). Two km that disagree on the screenshot are still reported. Off by default: other employees are unchanged. Migration 0132.
- **V2.4.239 — AECQ annual contribution reminder.** In the CCQ monthly report screen, choosing **October** shows a notice: add the AECQ annual base contribution (billed by the CCQ as a manual invoice, 240 $ before taxes for 2026, 245 $ for 2027) when paying the October report. Nothing is added to the export itself.
- **V2.4.238 — CCQ reminder shown everywhere, with an OK button.** The week-before reminder is no longer only at the top of the Profile: it is a banner on every page (like the update banner) with an « OK » button. Pressing OK hides it for good for that holiday (kept in this browser, per account). The « CCQ calendar » card stays in the Profile.
- **V2.4.237 — CCQ calendar in the Profile.** New « CCQ calendar » card (Profile) lists the upcoming statutory holidays and mandatory construction vacations (read from `company_holidays`), and a banner appears at the top of the Profile from 7 days before the next one. No database change; no phone notification yet.
- **V2.4.236 — Hiring date can be in the past.** The « Embauche / départ » picker (« Nouvel(le) employé(e) ») now accepts any first-day date, including one before today, so a forgotten hiring date can be filled in. A past date is saved as the hiring date (shown in « Date d'embauche »); the person stays on the boards.
- **V2.4.235 — Hand-entered cards never blocked by an old screenshot check.** The « Field Service work order incomplete » block now only applies to the screenshot read in the current session; a restored draft no longer brings it back, whatever the OT text.
- **V2.4.234 — KM field starts empty.** The kilometres box of the job card (and of the emergency timesheet) no longer shows a grey « 0 » that looked filled in; it is still required (0 accepted). Test added for the preset-OT case.
- **V2.4.233 — Preset OT no longer blocked by an old screenshot.** A job card with a preset OT (formation…) is entered by hand; the « Field Service work order incomplete » block left by an earlier Auto-fill (kept in the restored draft) no longer disables Save for it.
- **V2.4.232 — New hire can start today.** In Employés › « Nouvel(le) employé(e) », the first day of work can now be **today** (it used to require tomorrow or later).
  Starting today means the person is already in Live crew and the week view; the date is saved as the hiring date and the picker keeps showing it that day.
- **V2.4.231 — « Check before approving » can be collapsed, with « Seen » per alert.** On the timesheet view the red box can be folded to its title bar
  (remembered in this browser). Each alert has a **Seen** button that hides it — meant for harmless cases such as two employees on the same OT during a training.
  An alert comes back by itself if another job later uses the same OT; « Show the seen alerts again » restores them. The same choice applies to the « À traiter » inbox
  and to the confirmation shown when approving. Stored in this browser only; nothing changes on the jobs or in the database.
- **V2.4.230 — Clear password errors.** Sign-up and password reset now say the real reason a password was refused (missing lowercase / uppercase /
  number / symbol, too short, or found in a data leak), show the rule under the field, and drop the old error as soon as a field is edited.
- **V2.4.229 — Privacy policy draft.** `docs/governance/politique-confidentialite.md`: plain-French privacy policy (Law 25) built from what
  the app really does: data collected by category, purposes, who sees what (per role), providers and where data is hosted (outside
  Québec), protection measures, retention table (30 days for proof photos; the rest to confirm), rights and the 30-day request
  procedure, incidents, on-device drafts. No GPS tracking, no analytics. Bracketed passages must be filled before publishing.
- **V2.4.228 — Law 25 checklist in NOOB.md.** A plain-French section explains Québec's privacy law (Law 25) for the owner: the ten
  obligations, what the app already does (encrypted SIN vault, two-factor authentication, per-role access, 30-day deletion of proofs,
  audit log) and what remains (responsible person, privacy policy, incident register, hosting outside Québec, retention periods).
  The Google Apps Script `doPost` item is closed (pasted and redeployed on 2026-11-02). Documentation only, not legal advice.
- **V2.4.227 — Consent letter template.** `docs/governance/consentement-sparklog-punch.md`: French template employees sign to consent to
  using Sparklog as their time-sheet punch (data collected, purposes, retention, rights, voluntary nature, signatures). No code change.
- **V2.4.226 — NOOB.md cleaned.** The « À faire » notes already done (migrations 0120–0129 applied, edge functions redeployed,
  warehouses switched on, the 1 November time-change notice) are removed; the payroll-weeks 43–44 count, the MÉDIC reminder and the
  2027 yearly scales are added to the owner's list.
- **V2.4.225 — Employee cards guide you to what is missing.** On an open card (Gestion › Équipe › Employés), each required field that is
  still empty gets a **red outline** and « à remplir » beside its label; the tab that holds it shows a **red count**; the red banner at the
  top lists the fields as buttons that open the right tab. The collapsed card shows the count in red. Required fields (CCQ employees):
  employee number, phone, e-mail, birth date, CCQ card expiry, level, region, union, wage schedule, hourly rate, km rate.
- **V2.4.224 — « Barèmes annuels » (Configuration › Barèmes annuels).** What changes every January is now entered in the app by
  the owner: QPP/RRQ, employment insurance, QPIP, federal and Québec income-tax brackets (with their K constants), HSF (FSS),
  labour standards and the workforce-skills fund. One complete scale per tax year; the screen starts from the previous year,
  lists every change before saving and refuses an incoherent scale (maximum ≠ rate × earnings, brackets out of order, K not
  following the brackets). A pay week is taxed in the year it is paid; a year without a scale uses the latest earlier one and
  the stub says « Barème non saisi » in its review reasons. A badge appears on Configuration from 4 weeks before 1 January until
  the next scale is entered. Managers read; only the owner (two-factor) saves, and every save is written to the Journal.
- **V2.4.223 — Reminder before a rate change.** When a payroll rate whose start date is known changes within 4 weeks (the MÉDIC tax
  on 2027-01-01, the MÉDIC premium on 2027-04-25, or any future row the owner entered), a badge appears on **Configuration** in the
  menu and a note on the **Taux** page names the rate, the new value and the date. It goes through three stages: 4 weeks, 2 weeks
  and the last week, and disappears on the start day.
- **V2.4.222 — « Taux et barèmes » (Configuration › Taux).** The simple payroll rates that change from year to year can now be
  edited in the app instead of in the code: MÉDIC premium (employee and employer) and its tax, CCQ levy, union education fund,
  employee pension rate and employer social-benefit rate (journeyman / apprentice). A change is a dated row (« from this pay week »),
  so past weeks keep their value; the built-in value applies when no row exists. Managers read; only the owner (with two-factor
  authentication) adds a change or removes one that has not started, and every change is written to the Journal. Hourly wages by
  level are not here: they already follow the CCQ rate sync. Calculations that use these rates (Talons, DAS, Calcul, Coûts) are
  unchanged until a row is added.
- **V2.4.221 — Insurance tax on MÉDIC dated (9 % → 9,975 % on 2027-01-01).** The Québec tax on insurance premiums that is added to
  the MÉDIC withholding follows the QST: 9 % until 2026-12-31, 9,975 % from the pay week of 2027-01-01 (CCQ notice to employers of
  2026-10-28: contributions unchanged, only the tax). Dated like the MÉDIC rates (`MEDIC_TAX_RATES`); the Règles de paie sheet shows it.
  The construction holiday covers that week (no hours worked), so nothing is billed across the new year.
- **V2.4.220 — No more badge on the « Registre d'accidents » menu.** The number of open accident files is gone from the side
  menu; an unfinished file keeps its orange « Ouvert » tag inside the register (and the « Ouverts (n) » filter) until « Fermer le dossier ».
- **V2.4.219 — Alert for proofs not downloaded** (migration 0129). A red notice for the managers on À traiter and on
  Justificatifs: « N justificatif(s) pas encore téléchargé(s) ont 21 jours ou plus », with the split (overtime / parking) and the days left
  before the nearest one is deleted. It counts the pictures still kept and not downloaded (`evidence_downloads`) that are 21 days old or
  more, or that will be deleted within 3 days whatever the retention is. It disappears once they are downloaded. One RPC
  `evidence_download_alert` (managers only, counts only).
- **V2.4.218 — « Télécharger les justificatifs »: one week at a time, in folders.** The two week menus become ONE week menu (the
  latest week that holds pictures by default). The ZIP is named « justificatifs Sem43 » (the CCQ week number; « - partie 2 » for
  the next ZIP of a week with more than 100 pictures) and holds two folders: « Stationnement » and « Temps supp ». Pictures already
  downloaded are still remembered, so downloading the same week again brings only the new ones.
- **V2.4.217 — Reference: Hilo training.** `sources/formation-hilo-field-2024-08-20.md` keeps the text of the
  « Formation installateurs » deck (Hilo, 2024-08-20: offer, peak challenges, installation rules, Field Service) next to the full PDF
  `formation-hilo-field-2024-08-20.pdf` (109 pages, REV01, uploaded by the owner), and `sources/explications-des-defis-hilo.pdf` is the 7-page guide « Explications des Défis Hilo »
  (what a challenge is, how each device reacts, the three levels, what to tell the customer). No code change.
- **V2.4.216 — Official names for the inventory devices** (migration 0128). The screenshot reading often stored garbled or cut
  names (« E- Contrôleur… », « Module d'expansion pour pla », a leading dot, « Thermostat intelligent Hilo 3 »). Each of the 17 known
  codes now always shows its official name (list given by the owner on 2026-10-31, `supabase/functions/_shared/equipment_names.js`):
  in the reading itself, in every screen (written lists, comparison, minimums, alerts, the employee's step) and, through the
  migration, in the names already stored. An unknown code keeps the name that was read. **The `process_inventory_screenshot`
  function has to be redeployed** for new readings to store the official name (the screens already show it).
- **V2.4.215 — Inventory step: nothing read is no longer silent, and what the employee saw is recorded** (migration 0127). When
  none of the list screenshots could be read (« Photos seulement »), the employee is now asked to retake or add a screenshot of
  the list (then « Continuer quand même », like for a missing line); before, only lines missing or unreadable were asked. Each
  time an employee leaves the step, `inventory_reading_log` records the reading (state, lines read / expected / missing /
  unreadable), what the step asked (wait / retake / override / none), whether the reading was known and whether a complément was
  tried: counts only, written by the employee, read by managers.
- **V2.4.214 — Subcontractor return time is no longer folded into the regular time in the printable Sommaire.** The report
  applied the « Messier » method (return converted to regular hours, like the CCQ pay) to subcontractors too, so their
  « Retour » stayed empty and the return was inside « Régulier ». For a subcontractor the report now keeps the return apart
  (same total, same pay-free billing). CCQ employees are unchanged.
- **V2.4.213 — Subcontractors: « Retour » instead of « Retour sans av. soc. ».** In the weekly report (Sommaire) and in the
  week view, a subcontractor has no social benefits, so its return column is just « Retour » (the return time in hours). The
  Sous-traitants table gets a « Retour » column too, so Régulier + 1,5× + 2× + Retour = Total.
- **V2.4.212 — « Pas soumis » in À traiter looks back through the week.** The chip and the list still start with the previous
  work day. If everyone submitted it, the day before is checked, and so on back to this week's Monday: the most recent day
  that still has someone who did not submit is shown (its date is in the title) with the reminder for that day. On a Monday
  it is only the previous Friday, as before.
- **V2.4.211 — One notification per warehouse for low stock.** The number on « Inventaire » (and on the « Minimums par
  entrepôt » button) is now the number of warehouses that have at least one device below its minimum, not the number of
  devices. The red card lists each of those warehouses with its low devices in red (stock and minimum).
- **V2.4.210 — Download proofs by week range.** In « Télécharger les justificatifs », the two dates are replaced by two week
  menus (« De la semaine » / « À la semaine », Sunday → Saturday, only weeks that hold pictures). Meal receipts are not part of
  it: there is no picture for the supper.
- **V2.4.209 — Parking receipts kept like the overtime proofs, and « Télécharger les justificatifs »** (migration 0126). The
  parking receipt pictures now expire after the SAME number of days as the overtime screenshots (Gestion › Configuration ›
  Paramètres, 30 by default). The claim itself (amount, review) stays for payroll; only the pictures go. In Justificatifs, a
  button « Télécharger les justificatifs » puts the pictures still kept (overtime and parking, by period) in one ZIP named
  by day, person and OT. It remembers what was already downloaded (all managers, all devices): downloading a week again or a
  longer period only brings the new ones, unless « Inclure ceux déjà téléchargés » is ticked. Downloading removes nothing:
  the pictures stay in the app until their retention ends. A ZIP holds 100 pictures at most.
- **V2.4.208 — One box for the OT, no « Inventaire du crew » button, and the Google Sheet follows the 65 km rule.** The pre-made work orders are no longer a
  second field: the OT box has a small arrow on its right that opens the list; picking a label fills the box, and a real
  number is typed as before (time entry and manager's manual timesheet). The « Inventaire du crew » button (team totals
  window, defective products included) is removed from the Inventaire page. The Apps Script `doPost`
  (`supabase/functions/push_approved_batch/apps-script-doPost.js`, pasted by hand in Google) now keeps the first trip paid
  when the day's first job is 65 km or more, like the payroll engine 2.7.0 (to paste and redeploy as a new version).
- **V2.4.207 — Unpaid first trip: paid from 65 km** (payroll engine 2.7.0, migration 0125). An employee with the « premier
  trajet non payé » option no longer loses the first trip of a day when the **first job of that day is 65 km or more**
  (65 exactly counts; only the first job is looked at; days from 2026-10-11). The engine, the supper and the 8 h
  overtime-proof gate (browser and database) all follow. Owner decision, see `docs/rules/compensation-rules.md` (FIRST_TRIP).
- **V2.4.206 — Pre-made work orders** (migration 0124). Under the OT field of the time entry (and of the manager's manual
  timesheet), a drop-down « Ou choisir un OT prédéfini… » lists the entries that come back every day: PAUSE SÉCURITÉ,
  FORMATION HILO EMBAUCHE, FORMATION BRITTON, FORMATION HQ, OK KARINE. Picking one writes its label as the OT (plain text, like a
  typed one); a real OT number is typed as before. The list is kept in Gestion › Configuration › OT prédéfinis (add, rename,
  reorder, hide, remove; manager / owner only) and everybody signed in reads it. It is saved on the phone and falls back to
  the five labels when it cannot be read. A label may not be a number of 4 digits or more (the « OT déjà utilisé » check
  only looks at numbers).
- **V2.4.205 — Week filter in « Cette semaine » / « Semaine passée ».** At the top of the snapshot, a week picker (with
  previous / next arrows) lists this week and the 12 before it (« Semaine 44 · 18 oct → 24 oct · cette semaine »); the two
  buttons open the same view on this week or last week, and the picker moves to any other. The dialog title is now
  « Snapshot de la semaine ».
- **V2.4.204 — « Cette semaine » / « Semaine passée » more compact.** Saturday and Sunday columns only show when somebody
  has a day on them; in each square the hours and the kilometres sit on one line; the total is « 39h45 · 480 km » and one
  short line under it: « payé 16h15 · arr. +1 · cpt +1 » (rounding and counter, in minutes; the tooltip and the note
  under the table give the words).
- **V2.4.203 — What the number on « Inventaire » means.** The badge of the Inventaire menu entry adds the negative-stock
  notices and the devices below their minimum stock (its tooltip says so). The Inventaire page now shows a red line at
  the top: « N appareil(s) sous le stock minimum » with the warehouses (« Entrepôt Rimouski (8) ») and a link; the
  Minimums par entrepôt page lists each device below its minimum with its stock, above the warehouses.
- **V2.4.202 — The « Entrepôt » button of Inventaire is removed.** The minimums by warehouse (V2.4.199) replace it: the
  total of each device by warehouse, next to its minimum, is in Inventaire › Minimums par entrepôt. The « Équipe » (crew
  total) button stays.
- **V2.4.201 — Arrondi visible dans « Cette semaine / Semaine passée » et dans Paie de la semaine.** Under the weekly
  total of each employee: « payé X » (the week's submitted and approved days, rounded to 15 minutes; `*` = a draft day is
  not counted), « arrondi ±n min · compteur ±c min ». The squares keep the time entered, to the minute. Paie de la semaine
  has an « Arrondi » column: the week's difference and the counter at the end of the week, next to the hours (already
  rounded). Same counter as Sommaire, talons and the printed summary (`weekRoundingSummary`, `day-rounding.js`).
- **V2.4.200 — Fichiers dans le registre d'accidents** (migration 0123). A file of the accident register carries
  pictures, PDFs and documents (Word, Excel, text, CSV): « Ajouter des fichiers » on the file, 10 MB each, 20 at most;
  pictures are shrunk to JPEG before they are sent (SVG refused), and on a new file the picked files are sent once it is
  saved. The files sit in the private `accident-files` bucket, readable by managers only (signed links, 1 h); a manager can
  remove one after a confirmation. Adding and removing a file is written to the Journal; the card shows the number of files.
- **V2.4.199 — Minimums par entrepôt, dans leur propre espace** (migration 0122). Inventaire has a button
  « Minimums par entrepôt » (with the number of devices below their minimum); it opens `#/manager/inventory/minimums`:
  the list of warehouses (employee groups), a **Oui / Non** for each (« Compter cet entrepôt ? », stored in
  `employee_groups.low_stock_alert`, off by default). A warehouse set to Non goes no further. A counted one lists its
  devices with the minimum (ratio per employee × employees) next to the total of its employees' latest inventory lists,
  and lets a manager add or remove a ratio. Only counted warehouses raise the alert (menu badge and the button's number).
- **V2.4.198 — Stock minimum par entrepôt** (Gestion › Équipe › Inventaire › Minimums, migration 0121). A warehouse is an
  employee group. For each device a manager sets a **ratio per employee**; the minimum is that ratio × the group's
  employees (paused accounts not counted). The stock is the sum of the members' latest inventory list (last 7 days).
  A device below its minimum is listed at the top of Inventaire and counted on the Inventaire badge; with no list at
  all there is no alert.
- **V2.4.197 — Registre d'accidents** (Gestion › Équipe › Registre d'accidents, managers / owner only, migration 0120).
  One file per event (accident, near miss, property damage, vehicle incident): date, person (an employee or a typed
  name), severity, place, description, witnesses, care given, days lost, CNESST claim number, corrective actions.
  Files are closed or reopened, never deleted; each opening and status change is written to the Journal; the menu shows
  the number of open files; CSV export. Employees cannot see it.
- **V2.4.196 — Kilomètres et sous-traitants.** « Cette semaine » / « Semaine passée » (Feuilles de temps) show the
  day's kilometres under the hours in each square, plus a weekly km total. The manager's manual timesheet
  (Équipe en direct › feuille manuelle) requires the kilometres field: **0 is accepted, empty is refused**. The Sommaire
  tab and the printed weekly summary list subcontractors in their own table, with regular time, 1.5× and 2× overtime in
  separate columns.

The Manager workspace is a sidebar (a drawer on phones; on desktop it can be shrunk to an icon rail or hidden
entirely with the toggle at the top left of the header); every page has its own URL (`#/manager/…`) and only the
pages a manager is allowed to open are listed. Since V2.4.186 there is one menu (the former « V3 »): the V2 menu and
the V2 | V3 selector are gone, and old V2 addresses (bookmarks, old links) open the matching page and tab.

**Menu** (15 entries; pages with tabs keep each tab's original access rule, the active tab is in `?tab=`):

| Group | Entries [tabs] |
|---|---|
| **Today** (open) | To do [To approve · Receipts & proofs] · Live crew · Notes (private or shared with managers, optional reminder: red badge on « Notes » when due) |
| **Time** | Timesheets [Timesheets · Unlock a day · Days without entry] — employee name first on each card, « Entered by hand » ★ filter |
| **Payroll** (open) | Weekly payroll · Payroll history [Pay stubs · DAS · Record of employment · Detailed calculation] |
| **Team** | Employees [Employees (one card with tabs: identity, CCQ, pay and options, taxes, time off, access) · Time off · Groups] · Inventory · Communications |
| **Reports** | Reports [Costs · Week / Month · Summary · CCQ export] |
| **Configuration** | Configuration [Settings · CCQ rates · Pay rules · Forms · References · Contacts (with roles)] |
| **Admin** | Travel and expenses (per-employee rules, not yet read by payroll) · Activity log · Service status · Emergency timesheet (owner only) |

The live crew pauses its polling while the browser tab is hidden; CCQ weeks run Sunday→Saturday.

Managers can also broadcast announcements, synchronize CCQ rates, view the app as any employee, and force a manual refresh from the header (useful in installed PWA/App mode).

Other manager features worth knowing (details and versions in `CLAUDE.md` §6.3):

- **Two-factor authentication** is required for owner, manager and admin accounts (authenticator-app code after
  the password); without it the database treats the session as an employee.
- **Employees:** red badge for new sign-ups to activate; three states — Active, **Waiting** (new hire with a first
  day of work, hidden from Live crew and the week view until then) and Inactive; former employees marked « laid
  off » or « no longer works here ».
- **To do / Timesheets:** confirmation before every approve/refuse/delete, « OT already used » anomaly (same work
  order on another job), ★ for jobs entered by hand.
- **Time off:** « Sick » category and a yearly sick-leave register (working days, CSV).
- **Inventory:** defective products, negative quantities with a dismissible alert badge, warehouse total by region.
- **Communications:** several photos and PDFs per message; edit a sent message (with re-read and push) or
  withdraw it for those who have not read it. After each send the manager sees how the phone push went (sent to N
  phones, nobody has notifications on, or refused because the session is closed — then sign in again and « Send again »).
- **Phone notifications on by default** (V2.4.173): every account gets them. When the browser already allows
  notifications the app subscribes the device by itself at start (and moves a shared phone to the person signed in);
  otherwise a blue card at the top asks for the one tap the browser requires (« Turn on », then « Allow »), with
  « Later » for 3 days. The card is shown on phones and tablets only (V2.4.174); on a computer, Profile › Phone
  notifications turns them on. When the browser closes or hides its question (Edge's « quiet » requests), the app
  says how to allow them from the padlock left of the address. Turning them off in Profile is remembered on that device. Employees shows a bell per active
  account (on / not yet) and a « Without notifications » filter (`push_enabled_users`, migration 0113).
- **Employee groups** (V2.4.175, migration 0114): Gestion V3 › Team › **Groups** tab, next to Employees and Absences.
  Create a group (often a warehouse), tick its employees (a person can be in several groups), rename or delete it.
  Communications gets a third choice, **Groups**: tick one or more groups, each active member receives the message
  once. The warehouses of the minimum stock (Inventory › Minimums by warehouse) are these groups. Manager-level only (RLS); employees never see groups.
- **New hires waiting to start** (V2.4.175): when « All employees » or a group includes someone whose first day is
  still ahead (account already activated), Communications asks « Send them this message too? » — Yes / No (send to
  the others) / Cancel. No question when there is nobody waiting, or for people ticked one by one.
- **Employee card: dates and personal data** (V2.4.176, migration 0115): a row under phone / email shows the
  birth date, the SIN (moved out of the CCQ section), the **hiring date** (`start_date`: a date still to come keeps the
  person « Waiting to start ») and the **last day worked** (`last_work_date`, new; never before the hiring date; each
  change in the Journal). The Record of employment uses these two dates when they are filled. The CCQ section is now
  called « CCQ data ».
- **Fall time change** (V2.4.177, migration 0116): the night the clocks go back, 1:00-1:59 AM happens twice. A job
  starting or ending in that hour is still refused for the employee, with a plain message to send the hours to the
  manager; the owner enters it in Admin › Emergency timesheet and picks « 1st time (before going back) » or « 2nd time
  (after) ». The employee then confirms it as usual. Pay still counts clock time.
- **Code cleanup** (V2.4.178, no visible change): the time-entry form and the Employees list are split into small
  files (`src/components/employee-form/`, `src/components/employees/`), with screen tests (jsdom + Testing Library,
  `src/test/fake-supabase.js`) written first and passing on both versions. ESLint goes from 64 warnings to 0 and
  `npm run lint` now fails on any warning. Fixed on the way: switching the payroll method (Messier / Reference) now
  recomputes the DAS screen; the service-health card no longer retries a failed load in a loop.
- **Manager V3: plain words, receipts to process, CCQ month** (V2.4.179, V3 only; V2 unchanged): Time › « Reopen a
  day » (was « Unlock a day »), and the time-sheet card button says « Send back for correction » instead of « Unlock ».
  To do › Receipts shows by default only what is left to process (supper or parking claim pending, overtime proof on a
  job not approved yet), with an employee and a day filter; a notification link still opens its job. Reports › CCQ
  export opens on the reporting month that just ended and shows its weeks.
- **Manager V3: one employee card** (V2.4.180, V3 only; V2 unchanged): Team › Employees has a search box (name,
  e-mail, phone or employee number, accents ignored) and a « Team leaders » filter. Each open card has tabs:
  **Identity** (number, contact, CCQ card, birth date, SIN, hiring / last day, hiring or departure), **CCQ**
  (classification, region, union, wage schedule, rate), **Pay and options** (flat rate of an office employee, the pay
  rules and reimbursements of Time rules, team-leader premiums, parking receipts and inventory screenshots), **Taxes
  (TD1)** (TD1 / TP-1015.3, fixed pay, EI / QPP exemptions; managers and owner only) and **Access** (role,
  active / paused, Gestion sections, two-factor and phone notifications, view as, delete). Same fields and same saves as
  before. V3 Configuration no longer has the Time rules tab nor the employees' TD1 forms in Settings.
- **Costs and Week / Month use the payroll calculation** (V2.4.181, V2 and V3): Reports › Costs and Week / Month now
  add up, week by week, the same figures as the pay stubs and the printed weekly summary — hours, gross pay, 13%,
  statutory employer contributions (QPP, EI, QPIP, FSS, CNT, CNESST, FDRCMO) and CCQ employer benefits computed by the
  payroll engine, with each employee's TD1, exemptions and year-to-date — instead of a separate per-hour formula.
  Office, owner and subcontractors stay at their hourly rate without contributions; jobs returned for correction now
  count, drafts never.
- **Manager V3: small extras** (V2.4.182):
  - **To do** shows in the menu the number of submitted jobs waiting for approval (one count-only request on each page
    change and after each approval).
  - **Time › Days without entry**: the completed work days with no job entered, per employee, with the dates and a link
    to the person's time sheets. Weekends and CCQ holidays never count any more, here and in Journal › Employees, where
    they used to be added.
  - **Communications**: search boxes in the employee picker and in « Sent notifications » (text or recipient).
  - **One bell** in V3 (manager notifications, plus the person's messages for someone who is not a manager) and
    **Mark all as read** on the manager notifications (V2 bell too).
- **Gestion V3 by default** (V2.4.183): Gestion opens in V3 for everyone (office admins too, who saw only V2 before;
  each tab keeps its access rule). The V3 bell opens the V3 pages (To do › Receipts, Team › Employees).
- **Nested menu for many-tab pages** (V2.4.189): on a computer, Rapports, Configuration and Historique paie (4 tabs or
  more) list their tabs, indented with an icon, under their entry in the sidebar instead of a row of horizontal tabs (the
  row comes back when the menu is hidden). A phone keeps the row of tabs and also lists them in the menu drawer. The
  `?tab=` address and the access rules are unchanged. Pages with 3 tabs or fewer keep horizontal tabs.
- **V2 removed** (V2.4.186): one menu, no V2 | V3 selector. An old V2 address (`#/manager/timesheets`,
  `payroll/das`, `config/rules`…) opens the page and tab that hold it now, with its filters (employee, day, method…).
- **Inventory: who is away** (V2.4.187): an employee on full-day time off that day (leave, vacation, absence, sick,
  part-time schedule) who sent no list is shown greyed at the bottom (« Absent · Vacation »…) and not counted in
  « received / expected ». Paused or former accounts and new hires before their first day are no longer listed
  (unless they sent screenshots).
- **Inventory: unreadable lines must be retaken** (V2.4.188, migration 0117): a Field Service row cut at the edge
  of a screenshot (code read, quantity not) is kept as « unreadable » instead of being dropped. At the end of the
  shift the employee sees which line(s) could not be read (and, for lines not read at all, the probable names from
  their previous list) and must send one more « complément » screenshot showing them before « Continue »; if the
  lines are still unreadable after it, « Continue anyway » (the manager checks the photos). Managers see
  « unreadable » on the line and the extra screenshot in the Photos tab.
- **Employee list on a phone** (V2.4.184): each employee's name is on its own line and never cut; the state, missing
  fields and region badges go on the line below. The search box takes the full width on a phone.
- **Employees in no group** (V2.4.185): Team › Groups lists the active field employees (and new hires waiting to start)
  who are in no group (warehouse), with an « Add to… » picker to put each one in a group. Office staff, managers, the
  owner and paused accounts are not listed.
- **Folded notes** (V2.4.194): each note in Today › Notes shows only its first line (its title), with the reminder and
  the number of replies (new ones in red) under it; a tap opens the text, the conversation and the buttons. « Open all » /
  « Fold all » above the list; the open notes are remembered on the device. Tip: start a note with a short title line.
- **Rehire date** (V2.4.193, migration 0119): the employee card (Identity) has a « Rehire date » next to the hiring
  date, for someone back after a layoff or a departure. The Record of employment then starts there (block 10 « First day
  worked » and its weekly pay periods), since the earlier period was on a previous ROE; a last day worked before the
  rehire date (the earlier departure) is ignored. Never before the hiring date; managers only; every change in the Audit log.
- **Employee card: no CCQ number, no Time off tab** (V2.4.192): the card no longer asks for the CCQ number (the CCQ
  report goes by the SIN; the CCQ-card capture keeps the expiry and birth dates only, and the number is not a missing
  field any more). The « CCQ # » line of the pay stubs now shows the employer's CCQ number, like Dynacom's stubs (it
  showed the employee's). Time off is entered only in Team › Absences. Existing CCQ numbers stay in the database.
- **Reports tabs** (V2.4.191): « By employee (grid) » is now **Summary**, and Week and Month are one tab **Week / Month**
  with a Week | Month switch (`?view=month`; former `?tab=week` / `?tab=month` links still open it). A line under each
  report says what it shows: **Costs** = what each employee costs (pay, employer charges, km, expenses) for a week, the
  month or the year; **Week / Month** = the whole team's totals per CCQ week or monthly CCQ period; **Summary** = each
  employee's hours for one CCQ week, day by day, with the printable weekly summary.
- **Replies on shared notes** (V2.4.190, migration 0118): under a shared note (Today › Notes) the managers answer each
  other like in a chat: my replies on the right in green, the others' on the left in blue with their name. A reply
  written since I last opened Notes is marked « Nouveau », its note comes first with « N nouvelle(s) réponse(s) », and
  it counts in the red badge on « Notes » in the menu (checked every 2 minutes). Each person may remove their own reply;
  replies are never edited. Private notes have no conversation. In the app only (no phone notification).
- **Sign out** closes the session of this device only; the same account stays signed in on the other devices
  (changing the password still signs out everywhere).
- **Payroll:** weekly payroll page, Dynacom cumulatives locked up to week 42, fixed pay, EI/RRQ exemptions,
  « Messier » method by default, printable weekly summary.

## CCQ assumptions

The current deployment is intentionally limited to:

- **Occupation:** Electrician (`220`)
- **Sector:** Institutional and Commercial (`I` in exports; `C` for the CCQ wage-rate endpoint)
- **Week ending:** Saturday

Approved daily jobs are preserved as source records. The Download section aggregates them by employee, Saturday week-ending date, trade, sector, region, and appendix, with separate regular, 50% overtime, and 100% overtime totals.

> The JSON exporter is an integration-ready internal format, not a guarantee of direct CCQ acceptance. Validate overtime, statutory-holiday, appendix, and submission rules before production payroll use.

## Work-order image autofill

SparkLog does **not** use an LLM, OpenRouter, Claude, GPT, or another generative-AI service for image extraction.

Work-order autofill sends the selected image to [ocr.space](https://ocr.space/ocrapi) from the browser and falls back to local `tesseract.js` processing if necessary. SparkLog parses the extracted work-order text into job fields.

The former LLM/Vision Edge Function has been removed. No `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY`, or other LLM credential is needed.

Parking receipt pictures and overtime proof screenshots are stored as images without text extraction. Overtime screenshots are removed according to the configured evidence-retention period.

## Technology

- React 18 and Vite
- Tailwind CSS and Radix-based UI components
- Supabase Authentication, Postgres, Row Level Security, Storage, Realtime, and Edge Functions
- Vercel as the primary static host; Render is also configured
- `dayjs` for date/week calculations
- ocr.space with an in-browser Tesseract fallback
- ESLint 10 (`npm run lint`, run in CI, no warning allowed), Vitest and Testing Library (screen tests in jsdom)

## Repository layout

```text
src/
  components/       Shared UI and manager panels (LiveCrew, JobCard, ErrorBoundary, …)
  contexts/         Authentication/profile state
  lib/              CCQ export/rate helpers, i18n, job contract, time helpers
  pages/            Employee pages and the lazily loaded manager pages
  payroll/          DAS test-bench engine, CCQ benefit layer, 2026 rule constants
supabase/
  functions/        Server-side integrations (the shared payroll engine lives in _shared/)
  migrations/       Incremental database, RLS, Storage, and cron changes
docs/               ADRs, payroll rules and sources, security matrix, ops notes
tests/              Official reference PDFs (CCQ tables, T4127, TP-1015.F) and the RLS suite
public/             Static images (WebP) and the push service worker
```

## Prerequisites

- Node.js 20.19 or newer (required by ESLint 10; CI uses Node 20)
- npm
- A Supabase project
- A Vercel or Render project
- An ocr.space API key for reliable OCR
- A Google Apps Script endpoint if Google Sheets approval/export is enabled
- Optional Resend or Brevo credentials for real announcement emails

No LLM account or API key is required.

## Local development

Install dependencies:

```bash
npm install
```

Create `.env.local`:

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_OCR_SPACE_API_KEY=your-ocr-space-key
```

The `process_overtime_evidence` Edge Function also expects an `OCR_SPACE_API_KEY` Supabase secret for background overtime processing.

`VITE_OCR_SPACE_API_KEY` is technically optional because the code uses ocr.space's public `helloworld` key when absent, but that key is heavily rate-limited and should not be used for production.

Start the application:

```bash
npm run dev
```

Check and build (the same three steps CI runs on every pull request):

```bash
npm run lint    # ESLint — 0 errors and 0 warnings (--max-warnings=0)
npm test        # Vitest — payroll parity fixtures, WCAG theme contrast, screen tests (*.test.jsx, jsdom)
npm run build
```

The Vite development server normally runs at <http://localhost:5173>.

## Supabase setup

SparkLog expects Supabase Auth plus the base `profiles` and `jobs` tables. Existing installations should apply every migration in `supabase/migrations` in filename order. Each file is named `<version>_<name>.sql` with the version recorded in the production migration history; name new migrations with a UTC timestamp version (`YYYYMMDDHHMMSS_name.sql`) so they sort after existing ones. The migrations add and configure:

- Manager job-update policies and dashboard indexes
- CCQ numbers, classifications, snapshots, profile metadata, and scheduled rate synchronization
- Company-form visibility
- Storage and return-trip fields
- Overtime evidence, manager notifications, private Storage, and cleanup retention
- Employee pause state and union association
- Commercial-only sector and electrician-only occupation constraints
- Parking receipts, private Storage, and employee-specific Parking permission

With the Supabase CLI linked to the target project:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

For a fresh project, create the base schema and policies first or restore them from an existing SparkLog database before running these incremental migrations. At minimum:

- `profiles.id` must reference `auth.users.id` and include `role`, `full_name`, `email`, and `phone`.
- `jobs` must include the employee, date, job fields, status, locked/export state, and timestamps.
- `public.get_my_role()` must return the authenticated profile role.
- Employees must be allowed to manage their own unlocked jobs; managers must be allowed to read profiles/jobs and update jobs.

Employee `jobs` policies (create a draft, create an already-submitted job, or move an
unlocked draft to the locked `submitted` state) are installed by the migrations, and
migration `0018_paused_employee_write_containment.sql` additionally blocks **all**
employee writes while an account is paused and replaces the profile-field blacklist with
an explicit employee-editable whitelist. Migrations are written to be safe to re-run.

After migrations, set the first **owner** manually (the owner is the privileged tier and
the only role that can assign other roles, so bootstrap it directly in SQL):

```sql
update public.profiles
set role = 'owner'
where email = 'owner@example.com';
```

Use `role = 'manager'` for additional supervisors, `role = 'admin'` for non-CCQ
administration staff, and `role = 'subcontractor_1'` for subcontractors who enter time
but must stay outside DAS and CCQ reports. Once an owner exists, roles can be assigned
from Manager → Employees.

## Private evidence storage

Migrations create two private buckets:

- `overtime-evidence`
- `parking-receipts`

Employees can upload only under their own user-ID folder. Managers receive read access through RLS and the UI creates short-lived signed URLs only when an image is requested. Do not make either bucket public.

## Edge Functions

Deploy the functions used by your environment:

```bash
supabase functions deploy push_approved_to_sheet
supabase functions deploy push_approved_batch
supabase functions deploy send_announcement
supabase functions deploy ccq_rates
supabase functions deploy ccq_rates_daily_sync
supabase functions deploy cleanup_overtime_evidence
supabase functions deploy create_employee
supabase functions deploy reset_employee_password
supabase functions deploy delete_user
supabase functions deploy send_push
supabase functions deploy infra_metrics
supabase functions deploy process_inventory_screenshot
supabase functions deploy delete_inventory_screenshots
```

| Function | Purpose |
|---|---|
| `push_approved_to_sheet` | Approves/exports one job through Google Apps Script. |
| `push_approved_batch` | Approves/exports a group of jobs. |
| `send_announcement` | Persists and emails manager announcements. |
| `ccq_rates` | Authenticated proxy/cache for CCQ commercial electrician rates. |
| `ccq_rates_daily_sync` | Service-role-only refresh of commercial rate snapshots. |
| `classify_week` | Authoritative payroll classification (M4): reads an employee's jobs server-side and returns the versioned `computeWeek()` result (per-job trace, per-week regular/OT50/OT100, engine version, warnings). Manager-only. Shares one engine with the client via `supabase/functions/_shared/payroll_engine.js` (parity-tested). |
| `process_overtime_evidence` | Background OCR of overtime authorization screenshots (ocr.space). |
| `cleanup_overtime_evidence` | Service-role-only deletion of expired overtime images and records. |
| `delete_user` | Manager-only hard delete of an inactive account, with guards and an audit-log entry. |
| `create_employee` | Manager/owner creation of an already-confirmed employee account with an optional generated temporary password. |
| `reset_employee_password` | Manager/owner generation of a new one-time-displayed temporary password without deleting payroll history. |
| `send_push` | Web push for announcements (and the « Message modifié » re-read push). |
| `infra_metrics` | Manager-only service status (database, storage, connections). |
| `process_inventory_screenshot` | Server-side reading (OCR) of inventory screenshots into equipment lines, including defective products and negative quantities. |
| `delete_inventory_screenshots` | Manager removal of an inventory screenshot (file, lines and row together). |

Every manager-level function also checks the two-factor (`aal2`) claim (`_shared/mfa.js`).

The frontend sends authenticated bearer tokens to user-facing functions. Keep normal JWT verification/authentication behavior aligned with each function's own authorization checks; do not expose service-role credentials to the browser.

## Supabase function secrets

Supabase injects `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Configure only the integrations you use:

| Secret | Required for |
|---|---|
| `APPS_SCRIPT_URL` | Google Sheets job export |
| `APPS_SCRIPT_TOKEN` | Shared authentication secret for Apps Script |
| `RESEND_API_KEY` + `RESEND_FROM` | Resend announcement email provider |
| `BREVO_API_KEY` + `BREVO_FROM_EMAIL` | Brevo announcement email provider |
| `BREVO_FROM_NAME` | Optional Brevo sender name |
| `CCQ_RATES_CACHE_TTL_HOURS` | Optional CCQ cache override |
| `CCQ_RATES_REQUEST_TIMEOUT_MS` | Optional CCQ request-timeout override |

If neither email provider is configured, announcements use the built-in mock provider: records are created, but no real email is sent.

## Google Sheets integration

The approval functions expect a Google Apps Script web app that:

1. Accepts the approved job payload.
2. Verifies `APPS_SCRIPT_TOKEN`.
3. Appends the job to the correct Google Sheet.
4. Returns a successful JSON response.

Store its deployed URL and shared token as Supabase secrets. Never put the Apps Script token in a `VITE_` variable because Vite variables are public in the browser bundle.

## Deployment

### Vercel

1. Import the repository.
2. Select the Vite framework preset.
3. Use `npm run build` and output directory `dist`.
4. Add the three frontend variables from `.env.local`.
5. Deploy.

`vercel.json` supplies SPA rewrites and cache headers.

### Render

Connect the repository as a static site. `render.yaml` uses `npm run build`, publishes `dist`, and rewrites application routes to `index.html`.

## Operational workflows

### Confirmed payroll and expense rules

Rules are recorded as data in the `public.payroll_rules` table and documented in
`docs/rules/compensation-rules.md` (with their CCQ sources). Highlights:

- **Overtime.** Regular hours are capped at 8 h/day; time worked past 8 h in a day is
  overtime. The **first hour of overtime in the week** is paid at 1.5×; all further
  overtime that week is at 2×. The 1.5× allowance is **weekly, not per day**.
- **Saturday, Sunday, holidays.** Saturday is all overtime (the week's 1.5× hour if still
  unused, then 2×); Sunday and statutory holidays are 2× from the first hour. Statutory
  holidays and the CCQ construction vacation weeks block employee job entry (`company_holidays`).
- **Day rounding** (from week 42, 2026-10-04). Each day (work + return) is paid to the
  nearest 15 minutes, with a per-employee running counter so the rounding never drifts
  (`docs/rules/compensation-rules.md`, DAY_ROUNDING).
- **Fixed weekly pay and EI exemption.** An employee can be paid fixed hours every week at
  their hourly rate, with or without jobs, and/or be exempt from EI (> 40 % of the voting
  shares) — Settings › Payroll, per employee. Used for the owner (40 h × $51, stub D0038-0002).
- **Leave indemnity.** The CCQ **leave indemnity — 13 % of weekly gross wages** (6 %
  vacation + 5.5 % statutory holidays + 1.5 % sick) — is paid by the employer *on top of*
  wages and shown as an employer cost in the costing dashboard; it is **not** deducted
  from the worker.
- **Costing = real employer cost (estimate).** The costing dashboard reports actual wages
  (using the rate **frozen on each job at submission**, so a later rate change never
  rewrites past costs) + the 13 % indemnity + **employer contributions** + km/meals/parking,
  with a foldable per-row breakdown. Employer contributions are per-hour amounts **by CCQ
  level** (EI, RQAP, RRQ, F.S.S., avantages sociaux, taxe assurances, CCQ, AECQ+ACQ, fonds
  divers, équipement, autres, CNESST), seeded from the ACQ grid and editable by a manager
  in the settings panel above the table (`employer_contributions`). It stays a labeled
  estimate (statutory annual maximums are not modelled). `admin` (non-CCQ) staff are costed
  at wages + km/parking only — no indemnity, contributions, or meal allowance.
- Job kilometres from image autofill or manual entry are the **total shown on the work order**. If an employee records a return to storage, the return kilometres are subtracted from that total to produce the client leg; they are never added a second time.
- Return-to-storage time is inside the day's paid span but is **never overtime** and does not count toward the 8 h (Messier rule, 2026-10-13). By default it is paid at the base rate **without social benefits**. For employees with **"Return time with social benefits up to 8h"** (Time rules), it keeps its benefits while work + return stays within 8 h; only the part beyond is paid without benefits. Subcontractors: always the base rate. The meal and >8 h overtime-proof thresholds still count it.
- A supper claim becomes available after **2 h 15 of overtime, i.e. 10 h 15 of work** in the day; return-to-shop time (and an unpaid first trip) never counts. It is fixed at $30, limited to one per employee/day, requires a receipt and manager approval, and the manager classifies it as an expense reimbursement or taxable payroll benefit.
- Parking is enabled per employee, requires an amount and receipt, and is capped at $20 per employee/day.
- Employee job entry uses `America/Toronto`. The full configured deadline minute is accepted (the default `23:59` blocks at midnight); CCQ construction vacations and statutory holidays are installed automatically by dated migrations, and managers can unlock a specific employee/date.
- Birth dates and CCQ card expiration dates are stored as full dates and maintained by managers.
- The general travel-rate conversion rule from the original planning document is **deferred and is not implemented**.

### Employee job lifecycle

1. Employee creates or auto-fills a job.
2. Optional employee-specific Parking control requests a receipt picture.
3. Return travel and mileage are recorded.
4. If the daily total exceeds eight hours, an overtime authorization screenshot is required.
5. Employee saves a draft or submits a locked job. Managers are notified when the proof is first uploaded and again if the employee later edits that job after it is unlocked.
6. Manager reviews and approves it.

### Manager onboarding checklist

1. Apply all database migrations and deploy required Edge Functions.
2. Create/promote a manager profile.
3. Complete employee CCQ metadata in Manager → Employees.
4. Enable Parking only for employees who need it.
5. Configure the global overtime evidence-retention period.
6. Synchronize commercial CCQ rates and select the correct appendix.
7. Configure Google Sheets and an email provider if those integrations are required.

## App updates (PWA)

Every build emits `/version.json` (generated from `APP_VERSION` in `src/lib/version.js`,
never precached by the service worker). `UpdateBanner` checks it on load, on focus and
every 5 minutes and offers a **Rafraîchir maintenant** button. In addition, `main.jsx`
applies a newly installed service worker only when the tab goes to the background, so a
form in progress is never reloaded under the user. Pages are code-split: if a deploy
removed a file an open tab still needs, the app reloads **once** (guarded against loops).
Every chunk is precached, so the installed app opens and navigates fully offline.
Always bump the patch of `APP_VERSION` in every PR (it is shown in the header as `V…`).

## Interface and accessibility

- Colours are theme tokens in `src/index.css` (`primary` = Messier green, `success` = teal,
  `warning`, `info`, `destructive`), light and dark. `src/lib/theme-contrast.test.js` fails
  the build if any token drops below WCAG contrast (4.5:1 text, 3:1 field borders).
  Use the tokens instead of Tailwind palette colours (`text-success`, not `text-green-600`).
- Phone header: 44 px touch targets; secondary actions live in the ⋮ menu.
- Root, route and manager-panel error boundaries replace a blank screen with a
  recoverable error; the employee's draft is kept in IndexedDB.

## Reliability (free-tier keep-warm)

SparkLog must be usable by managers at any hour. On the Supabase free tier two layers
keep it responsive despite cold starts:

- **Client auto-retry** — `withRetry` (`src/lib/utils.js`) retries a stalled read a few
  times with backoff before surfacing an error, so a cold start self-heals.
- **24/7 keep-warm** — `.github/workflows/keep-warm.yml` pings the `public.ping()` RPC
  every ~10 minutes so Postgres never goes cold. Requires repo secrets `SUPABASE_URL`
  and `SUPABASE_ANON_KEY`, and runs only from the default branch.

This is best-effort, not an SLA. When uptime becomes critical, move to **Supabase Pro**
(no pausing, steadier compute, daily backups). See `docs/ops/supabase-reliability.md`.

## Payroll DAS engine (Manager → Payroll → Calculation)

A deterministic, pure source-deductions (DAS) engine lives under `src/payroll/` and is
exercised from the **Payroll → Calculation** bench. It is a **test bench only** — every
result is labeled *"Not finalized payroll · Requires payroll review"* and the rule set
stays `draft` (`requires_review = true`) until validated against WebRAS/PDOC with
specialist sign-off (per the payroll-rule gate). Money is computed in integer cents.

- **Statutory deductions** — federal income tax (CRA T4127 Option-1 formula, Québec
  abatement), Québec income tax (TP-1015.F), RRQ two-tier, EI (Québec rate), RQAP,
  plus employer FSS/CNT/FDRCMO/CNESST. 2026 RRQ/RQAP and the RRQ 5,30 % / 1,00 % base
  vs. enhancement split are confirmed against the Revenu Québec 2026 tables; the RRQ
  enhancement is deducted from taxable income (T4127 factor F5A / TP-1015.F).
- **CCQ layer** (`src/payroll/ccq-benefits.js`) — folds collective-agreement items into
  the right bases *before* the tax engine (électricien, annexe C3): 13 % vacation
  indemnity (pensionable/insurable), the MÉDIC *avantage imposable* (3,377 $/h — CCQ
  Avantages imposables table; Québec-taxable + pensionable but excluded from the federal
  source base → T4A), the employee pension contribution (wage × 1,13 × 9 %, deductible),
  the MÉDIC premium withholding, and **union dues** auto-computed per union
  (`CCQ_UNIONS`: FTQ-FIPOE, International/FIPOE 568, CSD, CSN, SQC) as a federal U1
  deduction / Québec credit.
- **Validation status** — against a real compagnon-électricien stub, RRQ/EI/RQAP and
  Québec income tax reproduce to the cent; federal lands ~1,50 $ from the printed
  withholding (the CCQ *prélèvement* is not a federal deduction; residual is
  TD1/rounding), to settle against PDOC. Constants and their sources are registered in
  `docs/rules/2026-das-payroll.md`.

### What is still missing before finalized payroll

Hours classification is in production. The **dollar amounts** stay an estimate until:

1. **Remaining rules are confirmed** — the ICI collective agreement, the CCQ benefit and levy
   rates and the CNT figures are received and cited (`docs/rules/compensation-rules.md`); still
   open: which wages the CNESST premium applies to (the "admissible" wage), union locals.
2. **Company figures are entered** — the CNESST rate is entered; the 2026 payroll total
   (FDRCMO threshold and FSS rate) is still to be entered.
3. **Employee forms are recorded** — each employee's TD1 and TP-1015.3 (personal credits),
   union and local, apprenticeship period.
4. **3–5 real pay stubs reproduce to the cent** in WebRAS and PDOC (apprentice, overtime,
   supper/parking, team leader).
5. **A named payroll/CCQ specialist signs off**, then `RULE_VERSION.status` becomes
   `validated`.

The itemised, up-to-date list is in `CLAUDE.md` §6.1.

## Governance & documentation

Payroll-adjacent work follows a scope-and-rule discipline (see `GPT.md` and the `docs/`
tree):

- `docs/adr/` — product-scope decision: SparkLog is a **timekeeping + payroll-export**
  tool, not a payroll engine. Every calculated value stays labeled as an estimate /
  preview until a qualified specialist validates it.
- `docs/rules/` — approved compensation rules with their CCQ sources (system of record:
  the `payroll_rules` table).
- `docs/governance/OWNERSHIP.md` — named owners and approval gates.
- `docs/security/authorization-matrix.md` — the enforced RLS matrix, plus the runnable
  adversarial suite at `tests/rls/authorization_matrix.sql`.
- `docs/inventory/` — every calculation and export surface.
- `.github/pull_request_template.md` — a required payroll-rule gate: no new pay rule
  merges without a cited source and specialist approval.

## Security notes

- Never expose the Supabase service-role key in frontend environment variables.
- Treat all `VITE_*` variables as public.
- Keep overtime and parking buckets private.
- Preserve RLS policies and manager-only profile-setting triggers.
- Pausing an account blocks employee access without deleting historical jobs or evidence.
- **NAS/SIN is vaulted.** Each NAS is a Supabase Vault secret (encrypted, key outside the database, migration 0102); `employee_sensitive` keeps only the secret id and has no table policy for the browser. Only the owner-only RPCs `reveal_nas` / `set_nas` / `nas_presence` / `export_ccq_nas` reach it, each audited; `set_nas` rejects a bad check digit. Other managers and `admin` staff only see a mask. Wage information is sensitive; restrict access and production logs accordingly.
- **Two-factor authentication** (migration 0103): `get_my_role()` returns `manager` and `is_privileged()` is true only for an `aal2` session, so a stolen password alone opens neither Gestion nor NAS data.

## License

Private / Internal Use — All rights reserved.

---

## CCQ monthly-report field-verification checklist

Before the **first** monthly report is sent to the CCQ, every value that feeds
the export must be confirmed — the app can warn when a field is *empty*, but it
cannot know whether a filled-in value is *correct*. Work through this list with
the person responsible for payroll/CCQ (the "approver" column).

The CCQ monthly report is due **by the 15th of the month following** the work
period, so this verification can happen after the crew starts recording hours —
it does not block time-sheet go-live.

> Legend: **✓** = confirmed correct · **✗** = needs fixing · note the correction.

### 1. Per-employee data (repeat for each active employee)

Confirmed in **Manager → Employees**. Source of truth is the employee's CCQ
*certificat de compétence*.

| Field | App field | Where it appears on the report | ✓ / ✗ | Correction / notes |
|---|---|---|---|---|
| Full name | `full_name` | Identification (D) — any error rejects the line | | |
| Social insurance number (NAS) | `nas_employee` | Identification (D) | | |
| Work region | `work_region` | Région de travail (K) — confirm against current CCQ region list | | |
| Appendix / annexe | `wage_schedule` | Annexe/Salaire (J), exported as `C-3` | | |
| Union association | `union_association` | Union/syndicat (L) — FTQ/International also need the **local** number | | |
| Hourly rate | `hourly_rate` | Taux horaire — must match the confirmed annexe | | |
| Apprenticeship level | `apprentice_level` | Période d'apprentissage (F) | | |

### 2. Global assumptions (confirm once)

| Assumption | Current value | Confirm |
|---|---|---|
| Occupation / trade | Électricien `220` | |
| Sector | One line per sector worked: IC → `C`, industriel → `B`, résidentiel → `D`, génie civil → `A` (CCQ rate-service letters; the CCQ guide only names the sectors), plus `secteurNom` | |
| Week ending | Saturday | |
| Everyone reported as regular salaried worker (blank status) | yes | |
| Statutory holidays / construction vacations | **handled** — non-working (entry blocked via `company_holidays`); 13 % leave indemnity computed | |

### 3. Rates to verify against current CCQ / ACQ tables

Wage and benefit rates are fetched from the CCQ rate snapshot; the flat
contributions and the union-specific dues are **not yet computed by the app**
(planned for the remittance stage) and must be verified against the current
official tables before any dollar figure is trusted.

| Rate | Source | Confirm current value |
|---|---|---|
| Regular / 150% / 200% hourly rates | CCQ rate sync (`ccq_rate_snapshots`) | |
| Avantages sociaux ($/h) | CCQ rate sync | |
| Congés & jours fériés (13 % = 6 % vac + 5.5 % fériés + 1.5 % maladie) | CCQ chèque-vacances — **confirmed** | |
| Prélèvement CCQ: **0.75 %** employee share + 0.75 % employer share (ACQ grid, 26 Apr 2026, note 10) — team-leader premium in/out of the base still to confirm | CCQ | |
| Contribution sectorielle ($0.02/h) | CCQ | |
| Fonds d'indemnisation ($0.02/h) | CCQ | |
| Fonds de formation ($0.20/h) | CCQ | |
| AECQ ($0.03/h + annual base contribution billed by the CCQ with the October report: $240 in 2026, $245 in 2027, before taxes) | AECQ | |
| TPS / TVQ | Federal / Québec (TVQ is 9.975 %) | |
| **Union dues — per union / local** | Table des taux de cotisation syndicale | |

### 4. Union differences to resolve

Dues and, in some cases, benefit handling differ by union (CSD, CSN, SQC,
FTQ‑Construction, International/CPQMCI). List each union present in the crew and
its confirmed dues rate (and local, for FTQ/International):

| Union | Local (if applicable) | Dues rate | Confirmed by |
|---|---|---|---|
| | | | |

### 5. Sign-off

- [ ] All 10 employee records confirmed
- [ ] Global assumptions confirmed
- [ ] Current rates confirmed
- [ ] Union differences resolved

Approved by: _________________  Date: _________

> This export is an integration-ready internal format, **not** a certified CCQ
> submission file. Validate against the CCQ's current requirements before use in
> production payroll.
