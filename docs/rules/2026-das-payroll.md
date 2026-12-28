# 2026 statutory payroll (DAS) rule set — Québec

> **Status: DRAFT — NOT VALIDATED. Do not use for finalized pay.**
>
> **Validation progress (2026):** RRQ, EI (QC) and RQAP verified against CRA
> **T4127 123e édition** (Tableaux 8.4 / 8.8 and the EI table). Federal income tax
> verified against **T4127 Tableau 8.1/8.2** — brackets + K, MPBF max 16 452 $,
> CCE 1 501 $, Québec abatement 16.5 %. **Still a placeholder:** the Québec income
> tax (TP-1015.F brackets, montant de base, déduction pour travailleur). The rule
> set stays `draft` (every result `requires_review`) until the Québec side is filled
> and a few pays are validated against WebRAS/PDOC with specialist sign-off.
>
> This document registers the constants and sources for the payroll (source
> deductions / DAS) engine under `src/payroll/`. Per
> [ADR 0001](../adr/0001-product-scope-timekeeping-and-payroll-export.md) and the
> PR payroll-rule gate, this engine is a **Testing-only test bench**. Every value
> in `src/payroll/rules/2026.js` is a **placeholder** seeded from a draft spec and
> **has not been checked against a primary source**. The engine flags every result
> `requires_review` while `RULE_VERSION.status === "draft"`.

## Scope

The engine implements, for an employee whose province of employment is Québec:

- **Employee deductions:** federal income tax, Québec income tax, RRQ (base + 1st
  and 2nd additional), Employment Insurance (Québec rate), RQAP.
- **Employer contributions:** RRQ, EI, RQAP (employer shares), FSS, labour
  standards (CNT), FDRCMO (workforce skills fund), CNESST.
- **DAS grouping:** Revenu Québec bucket vs. ARC (federal) bucket.

It is a pure, deterministic function (`calculatePayroll`). It is **not** wired to
real employees or timecards, and does not compute finalized pay.

## Sources of truth (to cite once validated)

| Area | Primary source | Notes |
|------|----------------|-------|
| Québec income tax, RRQ, RQAP, FSS | **Revenu Québec TP-1015.F** (2026-01) | Prevails over WebRAS on any discrepancy |
| Québec employer guide | TP-1015.G (2026) | Assujettissement, versements, obligations |
| Québec tables | TP-1015.TI / TP-1015.TR / TP-1015.TA | Income tax / RRQ / RQAP tables |
| Québec validation | WebRAS | Result comparison oracle |
| Federal tax + EI | **CRA T4127** (Payroll Deductions Formulas) | Primary federal formula source |
| Federal tables (QC) | T4032-QC / T4008-QC | |
| Federal validation | PDOC | Result comparison oracle |

## Source citations read from the documents (2026-12)

Files are in `sources/` (index: `sources/README.md`).

- **CRA T4127, January 2027 edition** (`sources/t4127-01-27f.pdf`) — factor **K2 / K2Q**, note (p. 10) and
  K2Q note (p. 14): once the employee has paid the annual maximum QPP / EI contribution (or reaches it in the pay
  period), the federal credit uses the **annual maximum base contribution** for the rest of the year (same for the QPIP
  premium), not the period contribution × P. Engine: `federal-tax.js` (`rrqMaxReached` / `eiMaxReached` /
  `rqapMaxReached`). 2027 figures in the same document: MGAP 76 700 $, exemption 3 500 $, QPP base 5,30 % (max
  3 879,60 $), first additional 1 % (max 732 $), EI Québec premium max 913,32 $, QPIP 0,43 % (max 455,80 $), brackets in
  Table 8.1.
- **Revenu Québec TP-1015.F (2026-01)** (`sources/TP-1015.F(2026-01).pdf`) — p. 12-14: I = P × (G − F − H − CSA) − J − J1;
  CSA = CS × [(S3 − B2) ÷ S3]; CS = C × (0,01 ÷ 0,0630) + C2, so the **second additional QPP contribution is deducted**
  (annualised by P) — the engine does the same. H = 0,06 × D up to 1 450 $ ÷ P (6 % of the annual gross, capped at 1 450 $:
  the engine does the same since V2.4.368). p. 38-39: C = min(4 479,30 $ × PM/12 − A5,
  0,063 × [S3 − 3 500 $ ÷ P]); C2 = min(416 $ × PM/12 − A8, 0,04 × (S5 + S3 − W)), W = max(S5, 74 600 $ × PM/12).
- No Québec credit for QPP / EI / QPIP contributions exists in TP-1015.F (only personal credits E): the engine matches.

## Placeholder constants register

Every constant below lives in `src/payroll/rules/2026.js` and is marked
`_PLACEHOLDER`. To validate: replace the value with the verified figure, record the
citation + effective date here, then flip `RULE_VERSION.status` to `"validated"`.

- **RRQ:** YMPE, basic exemption, tier-1 rate/max (employee + employer), tier-2
  band (YMPE → second ceiling), tier-2 rate/max.
- **EI (Québec):** max insurable earnings, employee/employer rate, employee/
  employer maximum.
- **RQAP:** max insurable earnings, employee/employer rate, employee/employer max.
- **Federal tax:** brackets `{upTo, rate, K}`, lowest rate, basic personal amount,
  Canada employment amount.
- **Québec tax:** brackets `{upTo, rate, K}`, lowest rate, basic personal amount,
  worker deduction.
- **FSS:** general low/high payroll thresholds + rates + sliding-scale base/factor;
  primary-manufacturing and public flat rates.
- **Labour standards (CNT):** rate, max assessable per employee; pay under Loi R-20 (CCQ) is excluded
  (Loi sur les normes du travail, art. 39.0.1, 1°).
- **FDRCMO:** payroll threshold, rate.
- **CNESST:** no statutory default — employer-file specific; missing rate returns
  `requires_review`.

## CCQ benefit accounting (upstream of the tax engine)

The tax engine is fed pre-computed gross earnings plus optional **base adjustments**
(`calculatePayroll({ baseAdjustments })`). The CCQ layer (`src/payroll/ccq-benefits.js`)
folds collective-agreement benefits into the correct statutory bases *before* the
engine runs, keeping construction rules out of the tax engine (spec step 17: TIME →
CCQ → GROSS → PAYROLL).

**Source:** CCQ, secteur institutionnel-commercial, électricien (métier 220), annexe
C3 (aussi C4-C5), en vigueur du **2026-04-26 au 2027-04-24**. Salaires C3 : compagnon
50,79 $, apprenti 1 25,40 $, apprenti 2 30,47 $, apprenti 3 35,55 $, apprenti 4 43,17 $.

| Benefit | Rate | Bases affected | Source / status |
|---------|------|----------------|-----------------|
| Indemnité de congés | 13 % of the **base wage** (vacances 6 % + fériés 5,5 % + maladie 1,5 %) | RRQ pensionable, EI + RQAP insurable, Québec taxable | CCQ; `conges_indemnity_rate` (migration 0038); verified to the cent |
| Avantage imposable MÉDIC (assurance vie + maladie) | 3,377 $/h (C3/C4-C5; 3,408 $/h C6/C7-C8) | RRQ pensionable, Québec taxable; **excluded** from the federal source base (T4A) | CCQ "Avantages sociaux MÉDIC Construction — Avantages imposables" ICI 2026-04-26 → 2027-04-24, Électricien (220); verified to the cent |
| Cotisation salariale au régime de retraite | wage × (1 + 13 %) × **9 %** compagnon / **4,5 %** apprenti (compagnon C3 = 5,165343 $/h) | Québec taxable (**reduces** it) + withheld from pay | CCQ agreement; deductible from taxable income. Computed from the wage — follows the annual increase, never hardcoded |
| MÉDIC Construction (employee) + Québec 9 % insurance tax | 0,68 $/h × 1,09 = 0,7412 $/h | **none** (net withholding only, not a tax deduction) | CCQ held the premium at 0,68 $/h through 2027-04-24; 1,06 $/h × 1,09 from the pay week of 2027-04-25 (`medicRatesOn`) |
| Federal taxable | provincial base − MÉDIC taxable benefit, then − U1 deductions − F5A | pré-déduction 2 251,49 $ → période imposable 2 178,30 $ | The MÉDIC avantage imposable (3,377 $/h, sourced — CCQ Avantages imposables table) is Québec-taxable + pensionable but not withheld federally at source (T4A) → `taxableFederal = taxableQuebec − taxableBenefit`. The U1 deductions (union + prélèvement + caisse = 47,95 $) and the RRQ enhancement (F5A, 25,26 $) then bring the period taxable to **2 178,30 $** — the value **PDOC** computes. See the reconciliation below |

**Correction (important):** an earlier draft used a reverse-engineered
`socialBenefitsDeductionPerHour = 5,797 $/h` chosen only to hit the stub's Québec
tax. It was removed for the sourced pension deduction (5,165343 $/h compagnon C3),
which left a ~6 $ Québec residual. That residual is now **explained and resolved**:
it was the **deduction for the RRQ enhancement** ("première cotisation
supplémentaire", 1,0 %), which Revenu Québec deducts from taxable income and the
engine was not applying.

### RRQ enhancement deduction (base plan credit vs enhancement deduction)

The 6,30 % tier-1 employee rate splits into the base plan (5,30 %, a non-refundable
tax credit) and the enhancement (1,00 %, the "première cotisation supplémentaire").
The enhancement — plus all of tier-2 — is **deducted from taxable income** for BOTH
Québec (TP-1015.F) and federal (T4127 factor F5), and only the base portion is
credited. `rrq.js` returns `baseCreditCents` + `enhancementDeductionCents`; the
engine credits the base and deducts the enhancement (annualized) from both tax
bases. The 5,30 % / 1,00 % split is **confirmed** against the Revenu Québec RRQ 2026
table (revenuquebec.ca): "taux de cotisation de base de 5,30 % et taux de première
cotisation supplémentaire de 1 %" (total 6,30 %). The same table confirms YMPE
74 600 $, exemption 3 500 $, max. cotisable 71 100 $, cotisation max 4 479,30 $, and
tier-2 (MSGA 85 000 $, 4 %, max 416 $); RQAP 2026 is confirmed at 103 000 $, 0,430 %
(employee) / 0,602 % (employer).

### Printed taxable-base reconciliation (REF-A)

The real stub prints two taxable-income bases for the period: **federal 2 203,56 $**
and **provincial 2 386,59 $** — the ground truth for factor A (T4127) and its Québec
equivalent (TP-1015.F). Period components: salaire 2 194,00 ; vacances CCQ 264,11 ;
avantage imposable additionnel CCQ 135,08 ; retraite CCQ 206,60 ; cotisation syndicale
29,93 ; prélèvement CCQ 17,22.

#### Provincial base — reproduced to the cent (rounding policy adopted)

`2 194,00 + 264,11 + 135,08 − 206,60 = 2 386,59 $` = the printed provincial base,
**exactly**. This confirms the CCQ composition (vacances + avantage imposable −
retraite déductible) AND the payroll's **rounding policy**, which the CCQ layer now
adopts: each component is rounded to the cent before the base is built. The retraite is
the tell — the payroll rounds the pensionable hourly base first (`50,79 × 1,13 =
57,3927 → 57,39`, then × 9 % × 40 h = 206,60 $), whereas the old full-precision path
gave 206,6137 → 206,61 and a base 2¢ low. `ccq-benefits.js` now rounds the pensionable
hourly base (and each per-hour component) to the cent, so the engine reproduces the
printed provincial base **to the cent** (see the rounding test in `ccq-benefits.test.js`).

#### Federal base — MÉDIC taxable benefit excluded (sourced), remaining gap documented

The MÉDIC avantage imposable is now **sourced**: the CCQ table *"Avantages sociaux
MÉDIC Construction — Avantages imposables"* (secteur institutionnel-commercial,
2026-04-26 → 2027-04-24) lists, for **Électricien (code 220)**, **3,377 $/h**
(colonne C3/C4-C5) and 3,408 $/h (colonne C6/C7-C8). That is exactly the engine's
`taxableBenefitPerHour`, so the value is confirmed against a primary CCQ source.

The chain:

```
base cotisable (RRQ) = salaire + vacances + avantage imposable MÉDIC
                     = 2 194,00 + 264,11 + 135,08 = 2 593,19   ✓ (RRQ to the cent)
imposable Québec     = base cotisable − déduction retraite CCQ
                     = 2 593,19 − 206,60 = 2 386,59            ✓ (printed provincial)
imposable fédéral    = imposable Québec − avantage imposable MÉDIC
                     = 2 386,59 − 135,08 = 2 251,49
```

**The rule (CCQ Avantages imposables):** the MÉDIC contribution (assurance vie +
maladie) is a **Québec** taxable benefit, but the CRA does **not** require the
employer to withhold on it at source (reported on a **T4A** at year-end). So the
federal source base excludes it: `taxableFederal = taxableQuebec − taxableBenefit`
= salaire + indemnité − retraite.

**Correction — the earlier 183,03 $ was a conflated net delta, removed.** The prior
draft subtracted a single seeded "insurance" figure of 183,03 $ to hit the printed
federal base. This table shows the real MÉDIC benefit is 135,08 $ (3,377 $/h); the
183,03 $ was actually `135,08 (MÉDIC) + 29,93 (union dues U1) + 17,22 (prélèvement) −
0,80 (rounding)` — three different items merged into one delta, exactly the net-delta
shortcut to avoid. Only the sourced MÉDIC exclusion is now modelled.

**Union dues (U1) — a separate federal deduction, auto-computed per union.** Per T4127,
`U1 = cotisations syndicales versées pour la période`; they reduce the **federal** base
but are a **Québec credit** (not a base deduction), so they are NOT applied to the
Québec side. The bench has a **union selector** (`CCQ_UNIONS` / `computeUnionDues`) that
computes the weekly dues from each union's own formula:

| Union | Compagnon | Apprentis | En vigueur |
|-------|-----------|-----------|-----------|
| **FTQ-FIPOE** | 55 % × 1 h + 0,05 $/h | 55 % × 1 h (taux apprenti, ICI-I) + 0,05 $/h | 2024-06-30 |
| International (FIPOE 568) | 65 % × 1 h au taux du compagnon industriel (annexe B) + 0,05 $/h | 50 % × 1 h **au même taux du compagnon** + 0,05 $/h (25,40 $/sem pour les périodes 1 à 4, montant publié par la CCQ, lu le 2026-12-27) | 2023-12-31 |
| CSD | 50 % × 1 h décl. + 0,035 $/h décl. | idem | 2024-12-29 |
| CSN | 50 % × 1 h travaillée | flat 9,90 / 10,45 / 11,70 $/sem (P3+) | **2026-06-28** |
| SQC | flat 15,60 $/sem | flat 9,95 / 11,10 / 12,30 $/sem (P3-P5) | **2026-12-27** |

Source officielle (taux actuels) : CCQ — « Cotisations syndicales »,
<https://www.ccq.org/fr-CA/avantages-sociaux/salaire-taux/cotisations-syndicales>.

**Chaque association a sa propre date d'entrée en vigueur** (`effectiveFrom` dans
`CCQ_UNIONS`) — il n'y a **pas** de date unique. Le changement CCQ du **28 juin 2026**
(applicable au rapport mensuel de juillet 2026) ne touche **que CSN et SQC** ; CSD, FTQ
et International gardent leurs propres dates et ne doivent pas être déplacées sur le
28 juin. Anciens taux conservés en commentaire dans `CCQ_UNIONS` pour l'historique :
CSN avant le 28 juin (28 déc. 2025 → 27 juin 2026) = compagnon 19,95 $/sem, apprenti
9,90 $/sem ; SQC avant = compagnon 14,90 $, P1 9,95 $, P2 10,50 $, P3-P5 11,75 $.
FTQ-FIPOE et International 568 ne sont **pas** un taux unique par association : ce sont
les formules **électricien** (métier 220) du syndicat/local, variables selon local,
métier et période d'apprentissage.

**Sélecteur par date.** Chaque association porte une liste **datée** de règles
(`CCQ_UNIONS[union].rules`, triée par `effectiveFrom`, avec un `effectiveTo` optionnel).
`unionDuesRuleFor(union, date)` — et l'argument `date` de `computeUnionDues` /
`computeCcqBenefits` (fil : `computeEmployeeWeekTalon({ weekDate })`) — choisit la règle
en vigueur **la semaine payée**, de sorte qu'une paie recalculée pour une semaine passée
utilise la formule de l'époque. Sans `date`, la règle **courante** (dernier
`effectiveFrom`) s'applique. Les onglets Talon/DAS passent le **début de la semaine CCQ**
(dimanche), et le banc passe la semaine sélectionnée (sinon la date d'ouverture, sinon
aujourd'hui). Note : la borne inférieure de l'ancienne règle SQC n'est pas sourcée (seule
la fin, 27 juin 2026, l'est) — modélisée en fenêtre ouverte à gauche.

For one journeyman (FTQ-FIPOE): 0,55 × 50,79 + 0,05 × 40 = **29,93 $** to the cent. Compagnon
rates are the best-sourced; some apprentice figures are partial (ccq.org) — flagged to
confirm per member's local/annexe.

Union dues are union-specific (ccq.org, "Cotisations redistribuées aux associations
syndicales"): CSD (50 % de la 1re h + 0,035 $/h), CSN (50 % de la 1re h; apprentis
9,90–11,70 $/sem), SQC (compagnon 15,25 $/sem; apprentis 9,95–11,95 $/sem), FTQ, and
FIPOE 568 (65 % d'une heure/semaine + 0,05 $/h). The CCQ **Annexe B — secteur
industriel** (au 26 avril 2026) confirms the compagnon électricien rate = **50,79 $** —
identical to the ICI rate. So FIPOE 568's 65 % would give 35,01 $; the stub's actual
FTQ-FIPOE dues use **55 %** (`0,55 × 50,79 + 0,05 × 40 = 29,93 $`, confirmed by the
member). The 55 % is confirmed for this membership only — other unions/annexes differ,
so the rate stays a per-membership constant to verify before reuse.

#### Federal tax — reproduced to the cent, validated against PDOC

The engine now reproduces the stub's federal income tax (**259,95 $**) **to the cent**,
confirmed against **PDOC** (CRA Payroll Deductions Online Calculator), the authoritative
T4127 implementation. Two **sourced** corrections close the earlier ~1,50 $ gap, with
**no** net-delta fudge:

**1. K2 QPP credit capped at the base-plan maximum (T4127 factor K2).** The federal
non-refundable credit for QPP values only the **base** contribution (5,30 %); the
"première cotisation supplémentaire" (enhancement) is a **deduction** from income (F5A),
never a credit. So the creditable QPP amount caps at the **base-plan maximum** =
`5,30 % × 71 100 = 3 768,30 $`, **not** the base+enhancement maximum (4 479,30 $). The
engine had been capping at the full 4 479,30 $, over-crediting QPP and understating tax
by ~1,60 $/période at incomes above the base ceiling. Fixed in `rules/2026.js`
(`rrq.tier1.baseMaximum`) + `statutory/federal-tax.js`. **Verified independently of the
stub:** on PDOC's own reported period taxable (2 178,30 $), the old cap gave 258,35 $
and PDOC gives 259,95 $; the base-plan cap gives **259,95 $**, matching PDOC exactly.

**2. Federal U1 = full CCQ union/professional deduction set.** To reproduce the employer's
talon (and PDOC), the U1 deduction is `cotisation syndicale 29,93 + prélèvement CCQ 17,22
+ caisse d'éducation syndicale 0,80 = 47,95 $`. With this set, the period taxable is
`2 251,49 − 47,95 (U1) − 25,26 (F5A) = 2 178,30 $` — **exactly** PDOC's reported taxable
income for the period. (This reverses the earlier draft's note that the prélèvement was
*not* a federal deduction: the talon and PDOC both deduct it. Whether the CCQ prélèvement
+ caisse are strictly CRA-deductible "union/professional dues" is flagged below as a
validation item — but modelling them as U1 is what reproduces the employer's exact talon,
per the owner's "match the talon" choice.)

**Chain (factor A, T4127 `A = [P × (I − F − F2 − F5A − U1)] − HD − F1`, t4127-jul-26f.pdf):**

```
période imposable = 2 251,49 (base fédérale) − 47,95 (U1) − 25,26 (F5A enh.) = 2 178,30
A                 = 52 × 2 178,30 = 113 271,60
K2 (crédit QPP)   = 14 % × (3 768,30 base QPP + 895,70 AE + 442,90 RQAP)   ← base-plan cap
impôt fédéral     = 259,95 $   ✓ (stub + PDOC, à la cent)
```

**Result (kept `requires_review`):** RRQ/EI/RQAP, Québec income tax AND federal income
tax now reproduce the stub **to the cent**, cross-checked against PDOC. The engine closes
the calculation with sourced formula corrections, never an unsourced net delta.

#### Québec side — validated against WebRAS (Revenu Québec)

WebRAS (calculateur officiel de Revenu Québec) reproduces the Québec side for
REF-A to the cent:

| Poste | WebRAS | Moteur | |
|---|---|---|---|
| Gross income (period) | 2 593,19 | 2 593,19 | ✓ |
| Taxable income (period) | 2 333,45 | 2 333,45 | ✓ |
| **Impôt du Québec** | **352,25** | **352,25** | ✓ |
| **QPP (RRQ)** | **159,13** | **159,13** | ✓ |
| QPP 2e cotisation suppl. | 0,00 | 0,00 | ✓ |

The taxable income confirms the Québec chain: `2 386,59 − 25,26 (1re cotisation
supplémentaire RRQ) − 27,88 (déduction pour travailleur, 1 450 / 52) = 2 333,45 $`.

**RQAP in-kind exclusion — now sourced.** WebRAS returned QPIP 11,15 $ only because the
MÉDIC avantage imposable (135,08 $) was entered in an insurable field. Per Revenu Québec,
an **avantage imposable en nature** (the employer's group-insurance / assurance maladie
contribution) is **not subject to RQAP** ("rémunérations non assujetties au RQAP",
revenuquebec.ca). So the assurable base excludes it: `2 458,11 × 0,430 % = 10,57 $`
(employee) and `× 0,602 % = 14,80 $` (employer) — exactly what the engine computes and
what the stub prints. The engine's RQAP treatment is therefore **confirmed against a
primary Revenu Québec source**, not merely fitted to the talon.

**Still to source before validation:** the FTQ-FIPOE 55 % rate against the union's own
schedule (confirmed by the member, not yet against a published table); the federal
*timing* of the vacances (remitted to a CCQ fund and paid later per ccq.org, yet
present in this period's base); and — **new** — whether the **prélèvement CCQ (17,22 $)**
and the **caisse d'éducation syndicale (0,80 $)** qualify as CRA-deductible
union/professional dues (U1). They are modelled as U1 because that reproduces the
employer's talon and PDOC exactly (period taxable 2 178,30 $), but a primary CRA/CCQ
citation for their deductibility is still needed. The **K2 base-plan cap** and the
federal chain are now confirmed against **PDOC** to the cent for this scenario.

Both levies are now **auto-computed** (`computeCcqLevies`), like the union dues, so
they no longer need manual entry: **prélèvement CCQ = 0,75 % × (salaire de base +
vacances)** (rate per ccq.org; base derived from REF-A: 0,0075 × 2 295,71 =
17,22 $) and **caisse d'éducation = 0,02 $/h** for FTQ-FIPOE (0,02 × 40 = 0,80 $,
derived from the same stub). Both rates are **draft** — confirm the prélèvement base
(premium in/out) and each union's caisse rate against a primary CCQ source, and add
the caisse rate for the other unions (0 until sourced).

## Validation checklist (before flipping to `validated`)

1. Replace every `_PLACEHOLDER` with a verified 2026 figure + citation above.
2. Build WebRAS fixtures for the Québec side (tax, RRQ, RQAP, FSS).
3. Build PDOC fixtures for the federal side (tax, EI).
4. Assert every scenario within **≤ $0.01** of the official calculator.
5. Cover the scenario matrix: standard weekly/26/52 periods, RRQ near/at tier-1
   max, RRQ tier-2, RRQ2 max, EI max, RQAP max, bonus, overtime, vacation, taxable
   benefit, mid-year new hire, 65+/72+ RRQ rules, final pay, retroactive.
6. Obtain **named** qualified payroll/legal specialist sign-off (PR gate).

## Engine architecture

```
TIME / CCQ  →  GROSS PAY  →  [ PURE PAYROLL ENGINE ]  →  employee deductions + net
                                                          employer contributions
                                                          DAS (Québec / ARC)
```

The Testing → Payroll tab contains no tax logic; it only calls
`calculatePayroll(input)` and renders the result. The same engine is intended to
back real pay runs, pay stubs, batch and DAS reports **only after** validation and
sign-off, as a separate approved program (see `GPT.md` Milestone 12).

## FTQ-FIPOE union dues — verified on 23 real stubs (2026-10)

**Source (primary):** the employee's own stubs S3–S25 of 2026 (TMC Électrique S3–S14, rate 48,37 $/h;
Messier Connexion S15–S18, scale 48,36 $/h = 45,36 fixed + 3,00 hourly; S19–S25, scale 50,79 $/h),
compiled by the owner in the "Talon Test" sheet. No specialist sign-off yet — output stays
*Not finalized payroll · Requires payroll review*.

**Rule:** `dues = round2( round2(0,55 × scale hourly rate) + 0,05 × hours )` — the rate part is rounded
to the cent **before** adding the per-hour part (S20: 27,93 + 0,05 × 34,25 = 29,64; without the early
rounding the code printed 29,65). 23/23 stubs reproduced (`ccq-benefits.test.js`).

**Base = the CCQ scale rate, not "base + any premium".** Before 2026-04-26 the stubs split the
48,36 $/h scale into a fixed 45,36 + a 3,00 $/h line, so the declared rate there is 48,36; the 13 %
indemnity is on the 45,36 part only. A premium paid *above* the scale (REF-A: 4,06 $) is not in
the dues base (29,93 = 0,55 × 50,79 + 0,05 × 40). The default calculation therefore keeps the base
wage only; the test-mode "before 2026-04-26" preset enters 45,36 + 3,00.

**Agreement change 2026-04-26 (test-mode presets, `src/lib/rate-presets.js`):**

| | before | after |
|---|---|---|
| safety equipment | 0,65 $/h | 0,80 $/h |
| employer social benefits | 8,32 $/h | 8,875 $/h |
| taxable benefit | 3,111 $/h | 3,377 $/h |
| pension deduction | 4,338 $/h (stated) | 9 % × (rate × 1,13) = 5,165 $/h |
| MÉDIC / tax | 0,68 $/h / 9 % | 0,68 $/h / 9 % |

### Printed rounding policy (stubs S15–S25, 2026-10)

- **Pension (journeyman 9 %):** the hourly amount is rounded to the mill, then multiplied by the hours and
  rounded to the cent: `round2(round3(round2(rate × 1,13) × 9 %) × hours)` — 5,1651 → 5,165 $/h; 38,25 h →
  197,56 $ (stub S21), not 197,57. Reproduces S19–S25 and REF-A (40 h → 206,60). Other pension rates are
  unverified and keep the plain rounding of the total.
- **MÉDIC, safety equipment, employer social benefits:** each printed line is rounded to the cent (MÉDIC
  25,50 + tax 2,30 = 27,80).
- **Sommaire lines:** « Temps double » is its own line (period and cumulative); « Salaire régulier » is the
  rest of the cash pay (S21: 1 904,63 + 76,19).
