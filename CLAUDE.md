# Sparklog — Code Audit & Remediation Tracker

> Working document for the Employee/Manager workflow audit. **Only OPEN findings are
> listed** — resolved items are removed (see git history). Every finding was verified
> against the source at the cited `file:line`; re-check line numbers before editing.

**Stack:** React 18 + Vite PWA, Supabase (Postgres + RLS + Edge Functions), payroll
export to Google Apps Script. Roles: `employee` / `manager` / `admin` / `owner` (lowercase).

**TypeScript (since V2.4.451):** adopted step by step. New files may be `.ts` / `.tsx`; an existing `.js` file is opted in with `// @ts-check` + JSDoc types (the payroll engine is, and must stay, a dependency-free `.js` file shared with Deno). `npm run typecheck` runs in CI. Regenerate `src/types/database.ts` (Supabase types) after every migration.

**Release rule:** always bump the patch of `APP_VERSION` in `src/lib/version.js` in every PR (shown in the header as `V…`), and mention it in the commit/PR title.

**Docs rule:** every PR adds its entry at the **top of `CHANGELOG.md`**: `## V<version> — <date>`, then an
**« En clair. »** paragraph (plain French, what the owner sees or must do) and a **« Technique. »** paragraph (files,
migrations, Edge Functions to redeploy, tests). `src/lib/docs-sync.test.js` fails otherwise. `instruction.md` (owners) and `instruction-employes.md`
(employees) are the French user guides: update them when a menu, a button or a step they name changes. `README.md` (what the app
does, English), `NOOB.md` (owner's to-do, plain French) and `CLAUDE.md` (project rules) change **only when what they
describe changes** and never hold per-version entries again (the same test caps their size). Open work is tracked in
**GitHub issues** (labels `paie`, `technique`, `conformité`, `à fournir`, `à trancher`): open one for a new open point,
close it with `Fixes #n` in the PR, instead of adding a checklist here. Never a personal value (NAS, pay amount of a
person, payroll total) in any of them: the repository is public. **Never the name, first name or initials of an employee, nor hours or pay of an identifiable person, in ANY file of the repository (docs, comments, test fixtures, migrations): say "un employé", use invented names ("Personne Exemple") in tests (Loi 25).**

**What is already solid (do not "fix"):**
- RLS is comprehensive; `get_my_role()` / `is_active_employee()` are `security definer`.
- Employees read only their own `profiles` row and own `jobs` (no peer PII/pay leakage).
- Privileged profile fields protected by a **whitelist** trigger (`0018:14-44`), not a blacklist.
- Export/approval columns trigger-protected (`0011:31-57`); paused accounts write-contained (`0018`).
- `push_approved_batch` re-checks manager role server-side, does an **atomic claim** to prevent
  double-export, and returns a **typed per-job result** so the client never force-approves.
- NAS/SIN live in the `employee_sensitive` vault (`0026`), RPC-only since `0084`: no table policy or grant
  for the browser; `reveal_nas` / `set_nas` / `nas_presence` / `export_ccq_nas` are owner-only and audited
  (bulk export needs a written reason, is rate-limited to 5/h, and the CCQ screen shows only a mask).
  Since `0102` each NAS is a **Supabase Vault secret** (encrypted, key outside the database; plain-text column
  dropped), so a dump/backup holds ciphertext only; `set_nas` rejects a bad check digit (Luhn, `invalid_nas`).
- Two-factor authentication (`0103`, V2.4.157): owner / manager / admin accounts must enter an authenticator-app
  code after the password. `get_my_role()` returns `manager` and `is_privileged()` is true only for an `aal2` JWT
  (every RLS policy and manager RPC goes through them), the manager-level Edge Functions check the same claim
  (`_shared/mfa.js`), and the app shows the enrolment / code screen before any page (`MfaGate`, `src/lib/mfa.js`).
- Overtime proof is atomic (`0084`): `save_own_job_with_overtime_evidence` checks the uploaded file, then
  saves the job, the proof row and the manager notification in one transaction; `save_own_job` honours the
  "proof captured" flag only when a proof exists for that day.
- Job submission is idempotent: a per-new-entry `submission_key` + the `jobs_user_submission_key_uniq`
  constraint; `save_own_job` resolves a reused key to the committed row before inserting, under the same
  per-employee lock as the submission validator, so a retry or concurrent double-tap returns one job.
- Submitted intervals are DB-validated: trigger `trg_validate_job_submission` rejects any transition to
  `status='submitted'` (app or forged direct insert) with missing départ/fin or a duration outside (0h, 16h].

## Regression / recurrence assessment (2026-09-26)

**Short answer: yes.** The exact defects above are mostly closed, but several of them came from
repeating failure patterns rather than isolated mistakes. A nearby feature can therefore recreate the
same user-visible failure unless the invariant is enforced and tested at the shared boundary (database,
auth adapter, or payroll engine), not only in one screen.

| Risk | Likelihood | What could recur | Existing protection | Remaining prevention work |
|------|------------|------------------|---------------------|---------------------------|
| Network/auth wait never settles | Low–medium | A new save, login, upload, or manager action could otherwise leave its button disabled forever | Every Supabase database/auth/storage/function HTTP request passes through `createBoundedFetch`; critical auth actions also have shorter operation timeouts; refreshes are coalesced by `refreshSessionOnce` | Keep action-specific timeouts and `finally` cleanup on interactive operations; test a promise that never settles |
| UI and database rules drift | Low–medium | A control could accept a value that Postgres rejects, as with the former 5-minute return-time bug | Shared `job-contract` constants/validator plus migration-locked contract tests cover every accepted boundary value (0, 5, 10, …, 240), rejected neighbors, intervals and kilometres | Extend the same contract pattern whenever a new job field or boundary is introduced |
| Payroll logic forks | Low | Calcul, Talon, DAS, export, or an Edge Function could disagree on weekly OT, overnight time, return time, or benefits | Browser code re-exports the Edge Function's single versioned engine module; parity fixtures cover policy combinations, week boundaries, overnight/return time and employee-type mapping | Add a fixture to the authoritative suite before introducing any new compensation rule |
| Retry/double-click race | Medium | A side effect other than job insertion or approved-batch claiming is applied twice | Job `submission_key` is unique and approved batches use an atomic claim | Give every mutating workflow an idempotency key and unique constraint; use row locks/expected versions for approval transitions |
| Multi-step partial save | Low–medium | Upload succeeds but its metadata write fails | Client compensation removes a just-uploaded object when its row fails; the cleanup worker reconciles older unreferenced overtime/parking/meal objects with a grace period | Schedule and monitor the cleanup function in each deployment; retain idempotent server submission boundaries |
| Date/time ambiguity | Low | Overnight, device timezone, or DST could produce a different date/duration in another screen | Montréal dates use shared `companyDate()`; jobs resolve to `started_at`/`ended_at` with `America/Toronto`; DST gaps/folds are rejected and overlap is checked on instants | Keep all new civil-date features on the shared helper and add transition-year fixtures when timezone rules change |
| Authorization policy drift | Low–medium | A new role or policy could restore excess access or let a manager rewrite an approved fact | An executable role × operation matrix covers every persisted role, every grantable admin section, paused personas, CCQ inclusion and owner-only NAS; database-source assertions lock the matching RLS/RPC invariants | Update the matrix first whenever a role, section or privileged operation is introduced |
| Database load regression | Low–medium | New dashboards could repeat unbounded reads/counts and exhaust Disk IO again | Named query budgets cap manager/history/review reads; manager/history use stable keyset pagination; four count scans are one aggregate RPC; pending-review/keyset indexes support those paths | Update and test the budget before increasing a page/queue size; retain infrastructure observability |
| Render failure loses unsaved work | Low | An unforeseen component exception could blank a route | Root, route and manager-panel error boundaries show a recoverable error (reload keeps the IndexedDB draft); employee drafts are schema-versioned, owner-scoped and persisted in IndexedDB with 30-day expiry | Keep attachment persistence in point 10; wrap any new top-level layout in the route boundary |

### Release gates for recurrence-prone changes

Before releasing changes to time entry, auth, payroll, approval, or imports:

1. Exercise timeout, rejected request, lost-response-after-commit, retry, and rapid double-click cases.
2. Verify the same boundary values against both the UI and a real migrated database.
3. Run payroll parity fixtures in every runtime that calculates or exports pay.
4. Test the employee, team-leader, manager, admin, owner, paused, and subcontractor roles explicitly.
5. Check Sunday/Saturday transitions, midnight crossing, and both DST transitions in the company timezone.
6. Confirm retries produce one business event, one audit event, and no orphaned storage object.
7. Compare query counts and rows read with a production-sized dataset before adding dashboard polling or filters.

All ten recurrence protections are in place (history: git log). Pay still counts clock time across a DST change ([#717](https://github.com/0XNatasim/Sparklog/issues/717)).

---

## Priority Tier (fix in this order)

| # | ID | Severity | Title | Anchor |
|---|----|----------|-------|--------|
| — | — | — | No open critical/blocking finding | — |

---

## 1. Critical / Blocking Bugs

No open item. The interval, overlap, timezone and repeated-autumn-hour invariants (C-5 / C-6) are in the database
(`trg_validate_job_submission`, `save_own_job`, `montreal_local_instant(local, fold)`, `depart_fold` / `fin_fold`, 0116).

---

## 2. Performance & Latency

| ID | Finding | Anchor | Fix |
|----|---------|--------|-----|
| P-5 ([#730](https://github.com/0XNatasim/Sparklog/issues/730)) | Costing aggregates client-side with the shared payroll engine (status- and date-scoped, every page read via `fetchAllRows` since V2.4.109). A SQL aggregation would fork the payroll rules; revisit only if the payload grows (≈ 90 kB for 760 jobs) | `CostingDashboard.jsx` | optional: Edge Function running the same engine |

---

## 3. RBAC & Security

### Low-value / deprioritized
- **Wildcard CORS** on the approval functions is low value (they validate bearer tokens). Prioritize
  CSP/XSS, short sessions, reauth for sensitive ops, and audit correlation instead.
- **Profile-sync error surfacing:** `Login.ensureProfile()` failures are only `console.warn` — a typed,
  retryable error to the user is an optional robustness follow-up ([#734](https://github.com/0XNatasim/Sparklog/issues/734)).

---

## 4. Edge Case Matrix (open items only)

| Persona | Scenario | Found Behavior | Expected | Patch |
|---|---|---|---|---|
| Manager | Two managers approve same job | Atomic claim prevents double-export; no reviewed-version check | Explicit conflict on stale version | S-4 ([#725](https://github.com/0XNatasim/Sparklog/issues/725)) |

---

## 5. Optimisation — bundle, couleurs, interface (audit 2026-10-09)

Lots 1 à 6 livrés (V2.4.94 → V2.4.99, V2.4.178 ; détail : historique Git, PR #395). Garde-fous en place :
`src/lib/theme-contrast.test.js` (contrastes WCAG des jetons), `npm run lint --max-warnings=0` en CI, chunks
`React.lazy` / `lazyPanel()` et `manualChunks`, `ErrorBoundary` racine / route / panneau. Reste (optionnel) : [#731](https://github.com/0XNatasim/Sparklog/issues/731) (une seule langue de `i18n.js`), [#732](https://github.com/0XNatasim/Sparklog/issues/732) (couleurs non sémantiques), [#733](https://github.com/0XNatasim/Sparklog/issues/733) (carte de notification).

---

## 6. Points ouverts, règles tranchées et repères

> Historique de chaque version : [`CHANGELOG.md`](CHANGELOG.md). Version vulgarisée pour la propriétaire : [`NOOB.md`](NOOB.md).
> Fiche de toutes les règles de paie (valeurs lues dans le code, options, état, sources) : Gestion › Configuration ›
> Paie › Règles de paie (`src/lib/pay-rules-reference.js`). Mettre à jour cette fiche avec toute nouvelle règle.

> **Conformité (convention collective résidentiel art. 18.01 2) b, Loi R-20, Loi 25, hébergement au Québec) : plan complet dans [`OFFICIEL.md`](OFFICIEL.md)**
> (exigences, écarts, architecture en deux côtés, phases P0–P6). Étape en cours : P0 (avis juridique, responsable, hébergeur).

### 6.1 Points ouverts = issues GitHub

Le calcul des **heures** est en production et testé. Les **montants** (avantages CCQ + retenues DAS) restent un banc
d'essai `requires_review` (`RULE_VERSION.status = "draft"`, `src/payroll/rules/`) jusqu'à la signature d'un spécialiste
(ADR 0001). Les points ouverts sont dans les [issues](https://github.com/0XNatasim/Sparklog/issues) (lire avec
`gh api repos/0xnatasim/sparklog/issues?state=open`) ; ne pas deviner une règle marquée `à trancher`.

**Paie**
- [#705](https://github.com/0XNatasim/Sparklog/issues/705) FDRCMO : masse salariale 2026 et première année partielle
- [#707](https://github.com/0XNatasim/Sparklog/issues/707) Cotisations syndicales : association et local de chaque employé
- [#708](https://github.com/0XNatasim/Sparklog/issues/708) Saisir TD1 / TP-1015.3 et NAS de chaque employé
- [#709](https://github.com/0XNatasim/Sparklog/issues/709) Comptabiliser la première semaine calculée par Sparklog
- [#711](https://github.com/0XNatasim/Sparklog/issues/711) Confirmer échelon et taux horaire contre le certificat CCQ
- [#712](https://github.com/0XNatasim/Sparklog/issues/712) Valider 3 à 5 vrais talons au centime (WebRAS / PDOC)
- [#713](https://github.com/0XNatasim/Sparklog/issues/713) Signature d'un spécialiste paie / CCQ (ADR 0001)
- [#714](https://github.com/0XNatasim/Sparklog/issues/714) Fériés et vacances payés en dehors de l'indemnité de 13 %
- [#715](https://github.com/0XNatasim/Sparklog/issues/715) Primes autres que chef d'équipe
- [#716](https://github.com/0XNatasim/Sparklog/issues/716) Trajets, km et frais par employé : brancher `travel_pay_rules` au moteur
- [#717](https://github.com/0XNatasim/Sparklog/issues/717) Heures payées la nuit d'un changement d'heure
- [#719](https://github.com/0XNatasim/Sparklog/issues/719) Méthode « Messier » : écart de 1,44 $ sur le talon de la semaine 42
- [#720](https://github.com/0XNatasim/Sparklog/issues/720) Deuxième repas (art. 20.07, « quatre autres heures »)
- [#751](https://github.com/0XNatasim/Sparklog/issues/751) Résidentiel : règles de la convention pas encore codées
- [#757](https://github.com/0XNatasim/Sparklog/issues/757) Travail de soir et de nuit : points à confirmer avant la première utilisation
- [#721](https://github.com/0XNatasim/Sparklog/issues/721) MÉDIC et annexe C3 au 2027-04-25 : confirmer avec la CCQ

**Technique, conformité, documentation, à fournir**
- [#723](https://github.com/0XNatasim/Sparklog/issues/723) Ménage des fonctions Edge
- [#724](https://github.com/0XNatasim/Sparklog/issues/724) Code mort côté écran (knip)
- [#725](https://github.com/0XNatasim/Sparklog/issues/725) S-4 : conflit explicite quand deux gestionnaires approuvent la même fiche
- [#727](https://github.com/0XNatasim/Sparklog/issues/727) Retirer la colonne `profiles.return_overtime_no_benefits`
- [#730](https://github.com/0XNatasim/Sparklog/issues/730) Coûts : agrégation côté serveur (optionnel, P-5)
- [#731](https://github.com/0XNatasim/Sparklog/issues/731) Charger une seule langue de i18n.js
- [#732](https://github.com/0XNatasim/Sparklog/issues/732) Couleurs non sémantiques restantes
- [#733](https://github.com/0XNatasim/Sparklog/issues/733) Extraire et mémoïser la carte de notification de ManagerDashboard
- [#734](https://github.com/0XNatasim/Sparklog/issues/734) Login : erreur de synchronisation du profil visible
- [#722](https://github.com/0XNatasim/Sparklog/issues/722) Conformité : phases P0 à P6 de OFFICIEL.md
- [#718](https://github.com/0XNatasim/Sparklog/issues/718) Docs de règles : impôt du Québec et AE encore marqués « placeholder »
- [#726](https://github.com/0XNatasim/Sparklog/issues/726) Notifications téléphone pour les notes
- [#710](https://github.com/0XNatasim/Sparklog/issues/710) Vérifier les dates d'embauche et de réembauche
- [#728](https://github.com/0XNatasim/Sparklog/issues/728) Google Sheet : nouveau fichier en janvier 2027
- [#729](https://github.com/0XNatasim/Sparklog/issues/729) Clé OCR.space personnelle et forfait Vercel

### 6.2 Repères de paie (référence)

- Cumul d'avant Sparklog (fait le 2026-10-16) : une ligne `payroll_period_ledger` au **2026-10-10** par employé (35),
  copiée du « Cumulatif des employés » Dynacom jusqu'à la semaine 42 (Drive du propriétaire, contient les NAS : jamais
  copié ici). `planPayrollWeek` part de cette ligne ; trigger `protect_dynacom_cumulative` (0099) la protège ;
  `isDynacomOnlyWeek` / `isClosedBeforeSparklog` (`src/lib/payroll-opening.js`) ; colonne Cumulatif en semaine 42
  (`dynacom-cumulative-talon.js`). « Heures » gonflées pour 4 employés avec une prime à l'embauche (lignes de prime) : seulement la ligne
  Heures des talons et le RE (corriger en important leur talon de la semaine 42). Si Dynacom met à jour les cumuls,
  remplacer les lignes du 10-10 depuis le nouveau PDF. 5 anciens employés : `ancien.<nom>@messier-connexion.invalid`.

Déjà tranché et codé (référence ; détail et historique dans `docs/rules/compensation-rules.md`) :
- **Retour à l'entrepôt** : jamais de temps sup. ; sans avantages par défaut ; `return_with_benefits_to_8h` = avec
  avantages jusqu'à 40 h dans la semaine moins 8 h par férié en semaine, travail d'abord puis retour par date (moteur
  2.6.0, depuis la semaine 42). Colonne `return_overtime_no_benefits` dépréciée (à supprimer, [#727](https://github.com/0XNatasim/Sparklog/issues/727)).
- **Méthode « Messier »** (défaut de Talons / DAS / Paie de la semaine / Coûts) : le retour sans avantages devient du
  régulier CCQ jusqu'au même plafond de semaine, jamais samedi / dimanche / férié (`src/lib/messier-method.test.js`).
  Écart de 1,44 $ encore à expliquer sur le talon de la semaine 42 qui l'a révélée. Pas utilisée par les fonctions Edge.
- **Prime à l'embauche** (`team_leader_premium`, hors CCQ) : sans lien avec un chef d'équipe (décision du 2026-12-30), à ne pas confondre avec la prime
  de chef d'équipe CCQ (`team_leader_premium_ccq`, 22.03). En temps sup. : option `team_leader_premium_overtime` (décochée = heures normales seulement).
- **Équipement de sécurité** : sur chaque heure payée, retour sans avantages compris (V2.4.481). **FSS et FDRCMO** : salaire + 13 % + avantage imposable.
- **Souper** : 30 $ dès 615 min de travail sans le retour, tous les jours, fin de semaine comprise depuis le moteur 2.15.0 (`isMealEligible`, `reconcile_overtime_meal`) ; le 2e repas
  (20.07, « quatre autres heures ») n'est pas codé.
- **Premier trajet non payé** (option par employé) : payé quand la 1re fiche de la journée fait **65 km ou plus** (65 compte), depuis le
  2026-10-11 (moteur 2.7.0, 0125).
- **Arrondi des journées** : au 15 min, compteur par employé (`paid = round15(worked − compteur)`), depuis la
  semaine 43, compteur à 0 (moteur 2.6.1). Pas appliqué à l'export Google Sheet.
- **MÉDIC** : 0,68 $ / 2,93 $ jusqu'au 2027-04-24, puis 1,06 $ / 3,31 $ (`medicRatesOn`) — à confirmer avec la CCQ
  avant cette date ; l'annexe C3 entière change aussi (nouvelle grille ACQ à fournir).
- **Samedi / dimanche / fériés** (moteur 2.3.0) : samedi tout en temps sup. (1,5× si libre, puis 2×), dimanche et
  fériés à 2× ; la liste des fériés (`company_holidays`) est passée à tous les appels. Saisie employé bloquée ces jours-là.
- **Fériés et 13 %** : un férié n'est pas payé sur le talon, il l'est par la part de 5,5 % du 13 % (`weekCongesIndemnity`).
- **Résidentiel** (moteur 2.13.0, 0194) : `RES` léger (10 h/jour, 1,5×, annexe R), `RESL` lourd (8 h/jour, 2×, R1), 40 h/semaine,
  souper 17 $ sur reçu, chef d'équipe 5 % / 7 %. Réserve d'heures volontairement non codée ([#751](https://github.com/0XNatasim/Sparklog/issues/751)).
- **Soir / nuit** (moteur 2.14.0, 0195) : `jobs.shift` choisi par le gestionnaire, jamais déduit des heures ; `EQ2` / `EQ3` 12 %, `DEPL` 10 % (IC),
  jamais majorés, dans le 13 % ; `HORS` tout en temps sup. Points à confirmer : [#757](https://github.com/0XNatasim/Sparklog/issues/757).
- **Dîner** : les employés l'enlèvent eux-mêmes de leur saisie.

---

## Notes on scope
- **Documents de paie réels** (relevés trimestriels, talons) : le relevé « Masse salariale RBQ » contient le NAS de
  chaque employé. Ne jamais en copier une valeur personnelle dans le dépôt (public) ; seuls des totaux anonymes.
- No clock-in/out/break buttons exist; the employee flow is manual Départ/Arrivée/Fin entry, so the
  repetitive Save/Submit paths were audited in place of clock-button races.
- Re-check line numbers before editing; the tree moves under active development.
