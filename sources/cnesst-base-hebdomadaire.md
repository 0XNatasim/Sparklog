# CNESST — Base hebdomadaire du calcul de l'excédent (construction)

Notes de lecture des pages publiques de la CNESST, lues le 2026-12-20. Pas de PDF : le site est protégé par un défi
Cloudflare (même situation que `cnesst-salaire-maximum-annuel-assurable.md`). Les passages entre guillemets sont
recopiés ; le reste est résumé.

## 1. « Base hebdomadaire »

- Adresse : https://www.cnesst.gouv.qc.ca/fr/demarches-formulaires/employeurs/assurance-sante-securite-travail/obligations-annuelles-prime-assurance/declaration-salaires/bases-pour-calcul-lexcedent/base-hebdomadaire
- Qui : les employeurs de l'industrie de la construction et de la rénovation résidentielle, si au moins **40 %** des
  salaires bruts versés aux travailleurs d'une même unité de classification l'ont été à des travailleurs régis par la
  Loi R-20 (ou faisant « l'entretien, la réparation ou la modification d'un logement »).
- Comment : on cotise **chaque semaine**, pour chaque travailleur, jusqu'au maximum hebdomadaire. Ce maximum est le
  maximum annuel assurable **divisé par 52,14** (exemple de la page : 1 879,56 $ en 2025). La base hebdomadaire est
  « généralement » plus avantageuse que la base annuelle.
- L'excédent (salaire de la semaine au-dessus du maximum) est déclaré à la **ligne 7** de la Déclaration des salaires.
- Primes, rétroactivité et jours de maladie payés : ajoutés au salaire et à l'excédent de la **semaine où ils sont payés**.
- Travailleur dans plusieurs unités : on compare le total de sa semaine au maximum ; l'excédent est réparti au prorata.
- Exemple de la page (2025) : semaines de 800 $, 1 160 $, 1 950 $, 900 $ et 1 975 $ → excédents 0, 0, 70,44 $, 0 et
  95,44 $ (total 165,88 $). Chaque semaine est comparée seule : pas de report d'une semaine à l'autre.

## 2. « Calcul des excédents »

- Adresse : https://www.cnesst.gouv.qc.ca/fr/demarches-formulaires/employeurs/assurance-sante-securite-travail/obligations-annuelles-prime-assurance/declaration-salaires/bases-pour-calcul-lexcedent/calcul-excedents
- « La partie du salaire brut de chaque travailleur qui dépasse ce maximum est l'excédent du salaire maximum assurable. »
- La plupart des employeurs calculent sur une base annuelle (cumul par travailleur jusqu'au maximum annuel) ; ceux de
  la construction ou de la rénovation résidentielle peuvent avoir droit à la base hebdomadaire.

## 3. « Montants servant au calcul » (versement périodique)

- Adresse : https://www.cnesst.gouv.qc.ca/fr/demarches-formulaires/employeurs/assurance-sante-securite-travail/obligations-annuelles-prime-assurance/versements-periodiques/calcul-versement/montants-servant-au-calcul
- « Le calcul du versement périodique se fait avec le total des salaires assurables versés aux travailleuses et
  travailleurs. » Les montants à inclure sont, en général, ceux de la **case A du relevé 1**. Maximum 2026 : 103 000 $
  par année ou 1 975,45 $ par semaine, selon le secteur.

## 4. Guide « Calcul du versement périodique » (édition 2022)

- Adresse : https://www.cnesst.gouv.qc.ca/sites/default/files/documents/calcul-versement-periodique-2022_1.pdf
- p. 8 : à chaque période de versement, on vérifie si le salaire brut cumulatif de chaque travailleur dépasse le
  maximum annuel ; les employeurs de la construction qui répondent aux exigences peuvent calculer l'excédent sur une
  base hebdomadaire. p. 10 : « Chaque semaine », on compare le salaire brut de la semaine au maximum hebdomadaire
  (1 687,76 $ en 2022) ; la méthode est la même quelle que soit la fréquence de paiement à Revenu Québec.

## 5. Vérification sur les documents de l'employeur (2026-12-20)

Les talons hebdomadaires Dynacom n'ont pas de ligne CNESST. Le « Rapport de déclaration des salaires CNESST » de
l'employeur (unité 80170, taux 3,17 $ / 100 $) donne, pour un employé, « Salaire admissible » + « Excédent » égaux
**au cent** au cumul « Gains RRQ » de son talon de la même date. Sur ce talon, Gains RRQ = salaire régulier + temps
supplémentaire + « Vacances CCQ » (indemnité de 13 %) + « Avantage imposable additionnel CCQ ». N'en font pas partie :
l'indemnité de kilométrage, l'équipement de sécurité et le remboursement du cellulaire. Les semaines pleines du rapport
sont plafonnées à 1 975,45 $. (Aucun nom ni montant personnel ici : documents gardés hors du dépôt, Loi 25.)

## Ce que fait Sparklog (V2.4.454)

`calculateCnesst` (`src/payroll/employer/cnesst.js`) : base = base RRQ de la semaine (13 % et avantage imposable
compris, même pour un employé exempté du RRQ), plafonnée au maximum hebdomadaire de l'année où la semaine est payée
(`CNESST.weeklyMaximumInsurable`, `src/payroll/rules/2026.js` : 1 975,45 $ en 2026, 2 032,99 $ en 2027) ; le reste est
l'excédent. Une année sans maximum publié, ou une paie qui n'est pas hebdomadaire, n'est pas plafonnée et reste « à réviser ».
