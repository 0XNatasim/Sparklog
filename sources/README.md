# Documents sources de la paie

Index des documents officiels qui servent de référence aux règles de paie. Un document n'est cité dans le code ou
dans `docs/rules/` que s'il est ici. **Dépôt public : seulement des documents publics** (jamais un talon, un
cumulatif, un relevé de masse salariale ni rien qui contienne un NAS, un nom ou un montant d'une personne).

## Tous les documents sont ici (`sources/`, copie aussi dans le Drive du propriétaire, dossier « sources »)

| Fichier | Source | Utilisé pour |
|---|---|---|
| `convention-collective-ici-2025-2029.pdf` | Convention collective ICI 2025-2029 (ACQ) | 8 h / 40 h, temps supp., repas, 13 %, retraite, annexe C |
| `acq-grilles-taux-ici-2026-04-26.pdf` | ACQ — taux horaires suggérés, 26 avril 2026 | grille de salaires par niveau |
| `TP-1015.G(2026-01).pdf` | Revenu Québec — guide de l'employeur | FSS, FDRCMO, CNT, versements |
| `t4127-01-27f.pdf` | ARC — T4127, **janvier 2027** | facteur K2 / K2Q (crédits AE, RRQ, RQAP au maximum annuel, p. 10 et 14), F5Q (p. 12), chiffres 2027 (MGAP 76 700 $, RRQ, AE, RQAP, tableau 8.1) |
| `ccq-industry-calendar-2026.pdf` / `.md` | CCQ — calendrier de l'industrie 2026 | fériés et congés de la construction |
| `formation-hilo-field-2024-08-20.md`, `explications-des-defis-hilo.pdf` | documents tiers (Hilo) | formation des installateurs (pas une règle de paie) |


Suite (anciennement dans `tests/`, déplacés ici en V2.4.368) :

| Fichier | Source | Utilisé pour |
|---|---|---|
| `TP-1015.F(2027-01).pdf` | Revenu Québec — formules de retenue à la source 2027 | paliers, constantes K (2 802 / 8 408 / 10 795 $, cents laissés tombés) et montants 2027 p. 5-6, mêmes formules qu'en 2026 |
| `TP-1015.F(2026-01).pdf` | Revenu Québec — formules de retenue à la source | impôt du Québec (I, CSA p. 13-14, H, C et C2 p. 38-39), RRQ, RQAP |
| `t4127-01-26f.pdf`, `t4127-jul-26f.pdf` | ARC — T4127, janvier et juillet 2026 | impôt fédéral 2026 |
| `t4032-qc-1-26f.pdf` | ARC — T4032-QC | tables fédérales pour le Québec |
| `Tableau-Institutionnel-Commercial-2026-2027.pdf` (+ GCV, Industriel, Résidentiel) | CCQ — avantages imposables 2026-2027 | avantage imposable MÉDIC, retenues |
| `Tableau-Institutionnel-Commercial-2027.pdf` (+ `Tableau-Industriel-2027.pdf`, `Tableau-Residentiel-2027.pdf`, `Tableau-GCV-2027.pdf`) | CCQ — avantages imposables du 27 décembre 2026 au 24 avril 2027 | avantage imposable par secteur (électricien, code 220 : C3 3,407 $, B3 3,407 $, R 3,174 $ / R1 3,205 $, D3 3,408 $) |

## Pages web officielles de la CCQ (sources en ligne, consultées le 2026-12-16)

Pages publiques de la CCQ qui servent de référence pour les 4 secteurs (institutionnel-commercial, industriel,
résidentiel, génie civil et voirie). Elles changent : relire la page à la date voulue avant d'en tirer un chiffre.

| Page | Contenu | Utilisé pour |
|---|---|---|
| [Conventions collectives 2025-2029](https://www.ccq.org/fr-CA/loi-r20/conventions-collectives/conventions-collectives) | les 4 conventions, section par section (pages HTML) | règles de chaque secteur ; avantages sociaux : résidentiel section 26 (26.03, règle des électriciens 26.05), industriel section XXVII, génie civil et voirie section XXVIII |
| [Salaire et taux](https://www.ccq.org/fr-CA/avantages-sociaux/salaire-taux) | taux de salaire et de cotisations (le service de taux lu par `ccq_rates`, `ccq_rates_daily_sync`) | taux par secteur, annexe et niveau |
| [Avantages imposables](https://www.ccq.org/fr-CA/avantages-sociaux/salaire-taux/avantages-imposables) | tableaux PDF par secteur et par période (`Tableau-*.pdf` ci-dessus) | avantage imposable MÉDIC par secteur |
| [Cotisations syndicales](https://www.ccq.org/fr-CA/avantages-sociaux/salaire-taux/cotisations-syndicales) | taux actuels par association syndicale (lien vers les taux antérieurs) | `CCQ_UNIONS` (`src/payroll/ccq-benefits.js`) |

## Résultats de lecture à retenir

- **Plafond CNT 2027 (V2.4.434)** : Loi sur les normes du travail, art. 39.0.1, définition de « rémunération assujettie », 7° :
  n'est pas assujetti « l'excédent du total de la rémunération versée à une personne salariée pour l'année sur un montant
  égal au maximum annuel assurable déterminé pour l'année en vertu de l'article 66 de la Loi sur les accidents du travail
  et les maladies professionnelles ». La CNESST publie ce maximum : 106 000 $ pour 2027 (`src/payroll/rules/published.js`).

- **T4127 janvier 2027, K2 / K2Q** : une fois la cotisation maximale AE / RPC-RRQ / RQAP atteinte (ou la semaine où elle
  l'est), le crédit fédéral utilise la cotisation annuelle maximale de base, pas la cotisation de la période × P
  (moteur : `src/payroll/statutory/federal-tax.js`, V2.4.366).
- **TP-1015.F, p. 13-14** : le revenu imposable du Québec se calcule avec I = P × (G − F − H − CSA) − J − J1 et
  CSA = CS × [(S3 − B2) ÷ S3], CS = C × (0,01 ÷ 0,0630) + C2 : la **2e cotisation supplémentaire (C2) est déduite**,
  annualisée par P, comme le fait le moteur. H = 6 % du salaire brut, jusqu'à 1 450 $ par année.

| `D-8.3.pdf` | Éditeur officiel du Québec — Loi D-8.3 (à jour au 8 août 2026) | FDRCMO : seuil, 1 %, dépenses de formation admissibles |
| `RLZ-1.S(2025-10).pdf`, `RLZ-1.S.G(2025-10).pdf` | Revenu Québec — Sommaire 1 et son guide | masse salariale, FSS, FDRCMO |
| `N-1.1.pdf` | Éditeur officiel du Québec — Loi sur les normes du travail (à jour au 15 octobre 2026, imprimée de LégisQuébec le 2026-12-12) | CNT : art. 39.0.1, 1° — la paie versée en vertu de la Loi R-20 (CCQ) n'est pas assujettie ; 7° — la cotisation s'arrête au maximum annuel assurable de l'art. 66 de la LATMP |
| `LE-39.0.2(2027-01).pdf` ([page Revenu Québec](https://www.revenuquebec.ca/documents/fr/formulaires/le/LE-39.0.2%282027-01%29DXI.pdf)) | Revenu Québec — calcul de la cotisation relative aux normes du travail, lu le 2026-12-27 | CNT : la ligne 22 soustrait la paie des employés régis par la CCQ |
| [cnesst-salaire-maximum-annuel-assurable.md](cnesst-salaire-maximum-annuel-assurable.md) (copie texte de la [page CNESST](https://www.cnesst.gouv.qc.ca/fr/demarches-formulaires/employeurs/assurance-sante-securite-travail/tarification/annexes-tableaux/salaire-maximum-annuel-assurable) : protégée par Cloudflare, pas de PDF) | CNESST, page lue le 2026-12-12 et le 2026-12-17 | plafond CNT : 103 000 $ (2026), **106 000 $ (2027)** ; maximum par semaine : 1 975,45 $ (2026), 2 032,99 $ (2027) |
| [cnesst-base-hebdomadaire.md](cnesst-base-hebdomadaire.md) (notes de lecture : pages CNESST protégées par Cloudflare) | CNESST, pages « Base hebdomadaire », « Calcul des excédents », « Montants servant au calcul » et guide du versement périodique, lus le 2026-12-20 | CNESST : plafond **par semaine** (construction), base = case A du relevé 1 (13 % et avantage imposable CCQ compris) |
| `ROE-Web-layout-FR.pdf` | Service Canada — Marche à suivre pour remplir le relevé d'emploi | relevé d'emploi : cases, case 16 (codes de motif, p. 34-37) |

La décision de classification CNESST (taux de prime) n'est que dans le Drive du propriétaire : elle porte le nom et l'adresse de l'entreprise.

## À ajouter quand ils sortent ou si on les veut ici

À publier dès qu'ils paraissent : T4032-QC 2027 (ARC), grille de salaires CCQ
applicable à partir du 25 avril 2027, taux de cotisation RRQ / RQAP / AE 2027.
