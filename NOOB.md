# NOOB.md — Ce qu'il reste à faire, en clair

> Ta liste « à faire », en clair. Mise à jour : 2026-12-20 (V2.4.456).
> Ce qui a changé à chaque version (en clair et en technique) : [`CHANGELOG.md`](CHANGELOG.md).
> Comment se servir de l'app : [`instruction.md`](instruction.md) (propriétaires) et [`instruction-employes.md`](instruction-employes.md) (employés).
> Points ouverts côté paie, code et conformité : les [issues GitHub](https://github.com/0XNatasim/Sparklog/issues) (étiquette « à fournir » = ça attend une info de toi).

## Où on en est

### À faire maintenant (par vous)

Vérifié dans la base le 2026-12-18 : toutes les migrations jusqu'à la 0187 sont appliquées (les anciens « Migration 01xx à appliquer » sont retirés).

- [ ] **Repas la fin de semaine (V2.4.484)** : appliquer la migration 0198 dans Supabase (SQL Editor) **avant** de fusionner. Sans elle,
  la base peut retirer un repas du samedi ou du dimanche quand la fiche est modifiée.
- [ ] **Heures correctes (V2.4.476)** : appliquer la migration 0196 dans Supabase (SQL Editor) **avant** de fusionner. Sans elle, les alertes
  de « À traiter » ne chargent plus.
- [ ] **Résidentiel (V2.4.467)** : appliquer la migration 0194 dans Supabase (SQL Editor). Sans elle, « Résid. lourd » ne
  s'enregistre pas et le souper d'une fiche résidentielle reste à 30 $. Rien ne change pour les fiches normales.
- [ ] **Migration 0188** (V2.4.438) : à appliquer dans le SQL Editor. Elle verrouille une fiche que tu soumets pour un employé, pour qu'on puisse la retourner pour correction.
- [ ] **Migration 0189 — comptes de dépenses** (V2.4.455) : à appliquer dans le SQL Editor **avant de publier le code** (sinon « Comptabiliser » échoue). Ensuite, coche « Compte de dépenses » dans la fiche des employés qui en ont besoin.
- [ ] **Migration 0190 — boni sur la paie** (V2.4.456) : à appliquer dans le SQL Editor juste après la 0189, avant de publier.
- [ ] **Migrations 0191 et 0192 — talons comme Dynacom et dépôt direct** (V2.4.459) : à appliquer dans le SQL Editor après la 0190. Ensuite, Paramètres › Paie : adresse, téléphone, licence RBQ et dépôt direct (banque, numéro d'émetteur, compte pour les retours) ; fiche de chaque employé : compte bancaire. La première fois, envoyer un fichier test à la banque.
- [ ] **Talons par courriel** (V2.4.479) : appliquer la migration 0197 dans le SQL Editor et déployer la fonction `send_pay_stubs`. Ensuite, Paie › Talons › « Envoyer par courriel » : connecter l'adresse Gmail de l'entreprise (les étapes sont dans la fenêtre), puis s'envoyer un test.
- [ ] **Barèmes 2027 avant le 1er janvier** : **Configuration › Paie › Barèmes annuels**, choisis **2027**, « Remplir avec les chiffres publiés », relis, puis « Enregistrer le barème 2027 » (détail plus bas, étape 1).
- [ ] **Paie de vacances hors CCQ** (V2.4.430) : faire confirmer par le comptable ou l'AECQ qu'on peut verser une paie fixe à un salarié de la construction pendant le congé (l'indemnité de vacances CCQ est déjà versée).
- [ ] **Première semaine comptabilisée par Sparklog** : À traiter › Paie de la semaine › « Calculer et comptabiliser » › imprimer les talons, une semaine à la fois ([#709](https://github.com/0XNatasim/Sparklog/issues/709)).
- [ ] **Clé OCR.space personnelle** (sinon le service refuse des lectures) et vérifier le forfait Vercel ([#729](https://github.com/0XNatasim/Sparklog/issues/729)).
- [ ] **Conformité, étape P0 de `OFFICIEL.md`** : avis juridique / AECQ, nommer le responsable des renseignements personnels, choisir l'hébergeur au Québec ([#722](https://github.com/0XNatasim/Sparklog/issues/722)).
- [ ] **Redéployer `classify_week`** si ce n'est pas fait (seulement le numéro de version du moteur affiché).
- [ ] **À décider** (« 4 jours de 10 h ») : une 5e journée dans la semaine (les 40 h) et un férié en semaine.
- [ ] **À confirmer** (contremaître) : le minimum de 8 h seulement du lundi au vendredi, sans complément le samedi, le dimanche ni les fériés.
- [ ] **À confirmer** (inventaire de fin de mois) : 5 à 10 captures, gardées 60 jours.

Tout ce qui attend une info de toi ou du comptable a l'étiquette [« à fournir »](https://github.com/0XNatasim/Sparklog/issues?q=is%3Aopen+label%3A%22%C3%A0+fournir%22).

- ✅ L'app fonctionne et les heures sont bien classées. Toutes tes décisions de paie sont dans l'app.
- ⚠️ **Les montants en dollars de la paie** (avantages CCQ, impôts, cotisations) sont **des estimations**.
  Ils restent « à réviser » tant que les étapes 1 à 4 ci-dessous ne sont pas faites.

📋 Toutes les règles de paie en vigueur, avec leurs options et leurs sources :
**Gestion › Configuration › Paie › Règles de paie**.

Qui fait quoi : 👤 **toi** · 🧾 **ton comptable / ta firme de paie** · 💻 **Claude** (du code, sur demande)

À savoir : la paie se compte toujours sur l'**année civile** (janvier à décembre), même si l'année financière de
Messier commence le 1er novembre. Messier a démarré en **avril 2026** : pour 2026, tout part de la première paie
d'avril.

---

## Étape 1 — Infos de l'employeur 👤

À inscrire dans **Configuration › Saisie › Paramètres › Paie — employeur**.

- [ ] **Masse salariale 2026 de Messier.** La cotisation FDRCMO (1 %) ne s'applique qu'au-delà de 2 M$.
  Comme Messier a démarré en avril, 2026 ne compte qu'avril à décembre. D'après le relevé du 3e trimestre
  (« Masse salariale RBQ », dans ton Drive), on serait **proche du seuil, probablement un peu en dessous**.
  **Réponse du guide du Sommaire 1 (RLZ-1.S.G, dans ton Drive) :** pas de règle spéciale pour une première année
  incomplète. On prend le **vrai total d'avril à décembre**, sans le ramener sur 12 mois. Ce total est celui de la
  **case A des relevés 1** (salaire brut imposable, avec le 13 % et les avantages imposables), pas juste heures × taux.
  Sous 2 M$ en 2026 : aucune cotisation FDRCMO pour 2026 (inscrire « 0 » à la ligne 75). Si 2027 dépasse 2 M$, les
  dépenses de formation de 2026 peuvent être reportées sur 2027 (ligne 79.1).
  *Comment l'estimer :* le cumul brut de Dynacom jusqu'au 10 octobre (déjà dans l'app, demander le total à Claude)
  + la moyenne par semaine × les semaines qui restent jusqu'au 31 décembre (sans les vacances de la construction),
  plus les nouveaux employés. L'année **civile** compte, même si l'année financière de Messier commence le
  1er novembre. Le comptable confirme le vrai total en décembre (case A des relevés 1).
  ✅ Une estimation est inscrite dans **Paramètres › Paie** depuis le 27 octobre (elle sert aussi au taux du FSS :
  environ 2 % à 2 M$, 1,65 % sous 1 M$). Reste : la remplacer par le vrai total quand le comptable le confirme. Demander au comptable seulement si Messier est **associé à d'autres entreprises** au
  31 décembre : leurs masses s'additionnent alors pour le taux du FSS (pas pour le FDRCMO).
  Bonne nouvelle lue dans la loi (D-8.3, art. 12, dans ton Drive) : les cotisations que Messier verse déjà au
  **fonds de formation de la CCQ** (0,20 $ par heure) **comptent comme dépenses de formation**. Même au-dessus de
  2 M$, on ne paie que la différence entre 1 % de la masse et ces dépenses (Sommaire 1, lignes 71 à 75).

## Étape 2 — Infos de chaque employé 👤

- [ ] **Formulaires TD1 (fédéral) et TP-1015.3 (Québec)** remplis et signés par chaque employé. Ils
  donnent les crédits d'impôt personnels et servent à calculer l'**impôt retenu sur chaque paie**. *Où l'inscrire :*
  **Équipe › Employés › fiche de l'employé › onglet Impôts**. Inscris seulement les montants, jamais le NAS
  ni une copie du formulaire. Tant qu'un employé n'a rien, l'app prend le montant personnel de base (bon pour la
  plupart). **Au 2026-10-27 : aucun saisi.** Le plus simple : demander à Dynacom les montants qu'ils
  utilisaient, et n'inscrire que ceux qui diffèrent du montant de base.
- [ ] **NAS** : un seul est saisi et son **chiffre de contrôle est invalide** (Claude peut dire sur quelle fiche) (un chiffre mal
  tapé ou deux inversés : le 9e chiffre est calculé à partir des 8 autres). Le revérifier sur la carte et le
  ressaisir (Employés › fiche › NAS, propriétaire seulement). Les autres sont à saisir pour le rapport mensuel CCQ.
- [ ] **Dates d'embauche** (et de réembauche) de chaque employé, à faire vérifier par la propriétaire (Équipe ›
  Employés › fiche › Identité). Elles servent au **relevé d'emploi** : quelqu'un qui revient après une mise à pied ou un
  départ a sa date de retour dans « Date de réembauche », et le relevé part de cette date.
- [ ] **Syndicat et local** de chaque employé (par ex. FIPOE, local 568…).
- [ ] **Niveau** (compagnon ou apprenti, et quelle période) et **taux horaire**, vérifiés sur la carte ou
  le certificat CCQ. La liste de contrôle à remplir est à la fin du `README.md`.

À savoir sur le cumul de l'année (fait le 2026-10-16, à partir du « Cumulatif des employés » de Dynacom jusqu'à la
semaine 42) :
- Paie fixe de la propriétaire : active depuis le 4 octobre, **exclue de l'AE** (si tu veux son coût
  d'avril à septembre dans les rapports, change « Paie fixe depuis le » pour le 2026-04-05).
- **Exclu du RRQ** (case de la fiche de l'employé › onglet Impôts) : cochée pour l'employé à qui Dynacom ne
  retient aucun RRQ. À cocher aussi pour tout autre employé qui a cessé de cotiser (garder la preuve au dossier).
- Si Dynacom met à jour les cumuls (par exemple le RRQ d'avant avril, comme pour un employé cette semaine),
  me redonner le nouveau « Cumulatif des employés » : je remplace les lignes du 10 octobre.
- Heures cumulées : pour 4 employés avec une prime à l'embauche, Dynacom compte aussi les lignes de prime comme des heures. Ça ne
  touche que la ligne « Heures » des talons et le relevé d'emploi, pas les montants. Pour les corriger, importer
  leur talon de la semaine 42 (l'import corrige les heures).
- **Comptabiliser chaque semaine** dans Paie de la semaine, sinon le cumul ne suit pas.

## Étape 3 — Valider avec de vrais talons de paie 👤 🧾

- [ ] Fournir **3 à 5 vrais talons** de paie récents :
  - un apprenti ;
  - une semaine avec du temps sup. ;
  - une semaine avec un souper ou du stationnement ;
  - une semaine avec la prime à l'embauche.
- [ ] Refaire chaque paie dans l'app et comparer **au cent près** avec les calculateurs officiels gratuits :
  **WebRAS** (Revenu Québec) et **PDOC** (Agence du revenu du Canada).
- Déjà dans ton Drive : tes talons des semaines 34 à 42 et le relevé du 3e trimestre de tous les employés
  (impôts, RRQ, AE, RQAP, FSS, CNESST, CCQ…), utiles pour comparer.

Aujourd'hui, un seul talon a été vérifié (un compagnon).

## Étape 4 — Faire approuver 🧾

- [ ] Un **spécialiste de la paie ou de la CCQ, nommé** (comptable ou firme de paie), relit les règles et
  les résultats et donne son accord par écrit.
- [ ] Ensuite seulement, Claude fait passer le moteur de paie de « brouillon » à « validé ». Les
  montants ne sont plus marqués « à réviser ».

## Étape 5 — Améliorations techniques 💻

Claude peut les faire quand tu veux. Ça ne bloque pas la paie.

- [ ] **Heures payées la nuit d'un changement d'heure** : la paie compte l'heure affichée. Quelqu'un qui travaille
  pendant l'heure répétée de l'automne est payé 1 h de moins (au printemps, 1 h de trop). À corriger seulement si ça
  arrive, avec l'accord du comptable.
- [ ] **Optimisations proposées** (le 2026-10-27, rien ne change pour la paie ; dis lequel tu veux) :
  - **Ménage des fonctions serveur** : 3 fonctions encore en ligne chez Supabase ne sont plus dans le code (`send_sms`,
    une vieille copie de la lecture des preuves, une purge ponctuelle de septembre) et 4 du code ne sont plus appelées
    par l'app (`push_approved_to_sheet`, `send_announcement`, `classify_week`, `reset_employee_password` : à vérifier).
    Moins de portes ouvertes sur le serveur.
  - **Ménage de l'écran** : le code de l'ancienne V2 qui reste caché derrière des options (fiche employé, feuilles de
    temps, déblocage, paramètres, rapport CCQ), 2 vieux écrans jamais affichés (annonces, soupers) et 2 paquets
    inutilisés. App plus légère, moins de risques d'erreur.
  - **Notification sur le téléphone** quand la gestion répond à une note partagée ou quand un rappel arrive (aujourd'hui :
    dans l'app seulement).
  - **Deux gestionnaires approuvent la même fiche en même temps** : prévenir le second que la fiche a changé depuis
    qu'il l'a ouverte.
  - **Une seule langue téléchargée** (français ou anglais) : app un peu plus rapide à ouvrir.
  - **Colonne inutile** dans la base (`return_overtime_no_benefits`, remplacée en octobre) : la retirer.

## Étape 6 — Temps de trajet, km et frais : une option par employé 👤 💻

Décision du 2026-10-18 : **chaque ligne ci-dessous devient une option dans la fiche de l'employé** (⚙️), y compris
« Chargé à Britton ». La grille se remplit dans Trajets et frais (bouton de Configuration › Paie › Conditions de paie), mais la paie ne la lit pas encore. La colonne **Défaut** = ce que l'app fait aujourd'hui, et donc
ce que l'option vaudra au départ pour tout le monde (rien ne change tant que tu ne modifies pas une fiche).

- **Payé CCQ** : heures avec les avantages (13 %, avantages sociaux), comptées dans le 8 h / 40 h.
- **Payé non-CCQ** : taux de base, sans avantages, jamais du temps sup.
- **Chargé à Britton** : refacturé au client (oui / non), séparément de ce qui est payé à l'employé.
- **Existe ?** : ✅ l'option ou le calcul existe déjà · ½ en partie · ❌ à créer.

### Temps

| Trajet | Payé CCQ | Payé non-CCQ | Pas payé | Chargé à Britton | Défaut (aujourd'hui) | Existe ? | Convention ICI |
|---|---|---|---|---|---|---|---|
| Maison → entrepôt (début de journée) | ⚙️ | ⚙️ | ⚙️ | ⚙️ | Pas payé (pas entré) | ❌ | 23.04 1) : pas payé ; payé non-CCQ si tu exiges la présence avant la journée (23.04 2) a)) |
| Maison → 1er client | ⚙️ | ⚙️ | ⚙️ | ⚙️ | Payé CCQ | ½ (« 1er trajet non payé » ; manque non-CCQ) | 23.04 1) : pas payé |
| Entrepôt → client | ⚙️ | ⚙️ | ⚙️ | ⚙️ | Payé CCQ (dans Départ → Fin) | ❌ (règle fixe) | 23.01 2) : à la charge de l'employeur |
| Client → client | ⚙️ | ⚙️ | ⚙️ | ⚙️ | Payé CCQ | ❌ (règle fixe) | 23.01 2) |
| Arrêt chez un fournisseur | ✅ | | | ⚙️ | Payé CCQ : inclus dans le temps de la job (capture Field Service, sinon OT manuel) | ✅ (pas d'option) | 23.01 2) |
| Retour client → entrepôt | ⚙️ | ⚙️ | ⚙️ | ⚙️ | CCQ jusqu'à 40 h / semaine (32 h avec un férié), non-CCQ au-delà, jamais du temps sup. | ½ (« retour avec avantages ») | 23.04 2) a), 23.15 : non-CCQ |
| Retour client → maison | ⚙️ | ⚙️ | ⚙️ | ⚙️ | Pas payé (pas entré). Option : payé à partir de 65 km ; le choix CCQ / non-CCQ n'apparaît que si la case est cochée | ❌ | 23.04 1) : pas payé |
| Entrepôt → maison (fin de journée) | ⚙️ | ⚙️ | ⚙️ | ⚙️ | Pas payé (pas entré) | ❌ | 23.04 1) : pas payé |
| Temps à l'entrepôt sans trajet (charger, matériel, inventaire) | ✅ | | | ⚙️ | Payé CCQ : inclus dans le temps de la job (capture Field Service, sinon OT manuel) | ✅ (pas d'option) | Du travail |
| Attente sur place (client absent, accès refusé) | ✅ | | | ⚙️ | Payé CCQ : inclus dans le temps de la job (capture Field Service, sinon OT manuel) | ✅ (pas d'option) | Du travail |
| Samedi / dimanche / férié | ⚙️ | ⚙️ | ⚙️ | ⚙️ | Travail tout en temps sup. ; retour non-CCQ — garder coché pour tous les employés CCQ | ❌ (règle fixe) | 21.01, 21.02 b) : temps sup. obligatoire |

### Kilomètres (jamais du CCQ : indemnité à part sur le talon)

| Trajet | Remboursé | Pas remboursé | Chargé à Britton | Défaut (aujourd'hui) | Existe ? | Convention ICI |
|---|---|---|---|---|---|---|
| km maison → entrepôt | ⚙️ | ⚙️ | ⚙️ | Pas remboursé (pas entré) | ❌ | Trajet domicile : rien |
| km maison → 1er client | ⚙️ | ⚙️ | ⚙️ | Remboursé (même avec « 1er trajet non payé ») | ❌ | 23.05 : 0,49 $/km si l'auto sert à ta demande |
| km entrepôt → client | ⚙️ | ⚙️ | ⚙️ | Remboursé (km du bon de travail × taux km) | ❌ (toujours payé) | 23.05 : 0,49 $/km |
| km client → client | ⚙️ | ⚙️ | ⚙️ | Remboursé | ❌ (toujours payé) | 23.05 |
| km chez un fournisseur | ✅ (inclus dans les km de la job) | | ⚙️ | Remboursé (comme client → client) | ✅ (pas d'option) | 23.05 |
| km client → entrepôt | ⚙️ | ⚙️ | ⚙️ | Remboursé (« km du retour ») | ❌ (toujours payé) | 23.05 |
| km client → maison | ⚙️ | ⚙️ | ⚙️ | Pas remboursé (pas entré) | ❌ | Trajet domicile : rien |
| km entrepôt → maison | ⚙️ | ⚙️ | ⚙️ | Pas remboursé (pas entré) | ❌ | Trajet domicile : rien |

### Montants à part (payés séparément du salaire, 23.11)

| Élément | Payé CCQ | Payé non-CCQ / remboursé | Pas payé | Chargé à Britton | Défaut (aujourd'hui) | Existe ? | Convention ICI |
|---|---|---|---|---|---|---|---|
| Domicile à plus de 65 km du chantier | ⚙️ dans le 40 h de la semaine | ⚙️ au-delà du 40 h | ⚙️ | ⚙️ | Pas payé | ❌ | 23.09 1) : 50,01 $ / jour (plus de 90 km : 56,58 $), depuis le 2026-04-26 |
| Traversier (et péage ?) | — | ⚙️ | ⚙️ | ⚙️ | Pas payé | ❌ | 23.09 1) a) : traversier remboursé |
| Stationnement | — | ⚙️ jusqu'à 20 $ / jour, avec reçus | ⚙️ | ⚙️ | Remboursé (case « reçus de stationnement ») | ½ (manque Britton) | 23.02 |
| Souper | — | ⚙️ 30 $ dès 10 h 15 de travail | ⚙️ | ⚙️ | Payé à tous, toujours actif — garder coché pour tous les employés CCQ | ½ (pour tous, pas d'option) | 20.07 3) c) |

### Décisions prises (2026-10-18 et 2026-10-26)
- Retour client → maison : payé **à partir de 65 km** ; le choix CCQ / non-CCQ n'apparaît que si la case est cochée.
- Domicile à plus de 65 km : c'est du **temps de trajet**, payé CCQ dans le 40 h de la semaine, non-CCQ au-delà.
- Taux km : **un seul taux par employé** pour tous les trajets.
- Fournisseur, attente, temps à l'entrepôt : pas d'option, inclus dans le temps de la job (payé CCQ).
- Samedi / dimanche / férié et souper : options gardées, cochées pour tous les employés CCQ (la convention les impose).
- Pas de champ de plus dans la fiche de temps pour les trajets maison ↔ entrepôt et client → maison (2026-10-26).

### Reste à faire
- [ ] 👤 **Finir de remplir chaque ligne** (commencé : 145 réglages au 27 octobre) dans **Configuration › Paie › Conditions de paie › Trajets et frais** (« Pour tous » ou « Choisir… », « Chargé à
  Britton ? », date « en vigueur à partir du »). Tant que la paie ne lit pas ces réglages, chaque ligne garde son défaut.
- [ ] 👤 **Taux facturé à Britton** : inconnu pour l'instant.
- [ ] 💻 Le moteur de paie et le talon qui lisent ces options ; tests de chaque ligne.
- [ ] 💻 Un rapport « Chargé à Britton » par semaine.

## À surveiller 👤

- [ ] **Courriels d'inscription (SMTP)** : si « Confirm email » a été désactivé pour une arrivée en groupe, le
  réactiver. Un **SMTP** est un service d'envoi de courriels (Brevo, Resend, SendGrid, Google Workspace…) : le brancher
  dans Supabase › Authentication › Emails enlève la limite de quelques courriels par heure du service intégré.

- [ ] **Remplissage automatique (capture Field Service)** : si un employé reste bloqué (« Enregistrement
  bloqué »), il touche **(Détails) › Voir le texte lu sur la capture › Copier le texte** et te l'envoie ;
  donne ce texte à Claude pour corriger la lecture. Bonne pratique : capture de l'onglet **Bilan** avec
  « Heure de début » visible en haut et les deux distances (miles et km) en bas.
- [ ] **Cotisation annuelle AECQ** : 240 $ en 2026, 245 $ en 2027 (avant taxes), facturée par la CCQ à part avec le rapport
  d'octobre (site de la CCQ › État de compte › Factures manuelles). **Celle de 2026 n'est pas payée** (oubli avec le
  changement du site de la CCQ) : à payer. Sparklog ne l'ajoute pas automatiquement : il affiche un rappel dans le rapport
  CCQ d'octobre (V2.4.239).
- [ ] **Assurance MÉDIC** : part salariale **0,68 $/h** et part patronale **2,93 $/h**, maintenues jusqu'au
  **24 avril 2027** (décision du CASIC). À partir du **25 avril 2027**, la convention prévoit **1,06 $** (salariale)
  et **3,31 $** (patronale). Confirmer auprès de la CCQ avant cette date que le gel n'est pas prolongé.
  La taxe provinciale s'ajoute aux deux parts (9 % jusqu'au 26 décembre 2026, 9,975 % ensuite : déjà dans l'app). L'app passe **toute seule** à 1,06 $ dès la semaine du
  25 avril 2027 ; si le gel est prolongé, le dire à Claude. À cette date, toute la grille de salaires CCQ change
  aussi : fournir la nouvelle grille ACQ. Une **pastille** sur Configuration t'avertit 4 semaines, 2 semaines et 1 semaine avant
  (donc dès le 28 mars 2027) ; le nouveau montant se change dans **Configuration › Paie › Taux** sans passer par Claude.
- [ ] **Barèmes 2027 : 3 clics à faire avant le 1er janvier 2027.** Les chiffres officiels (ARC T4127 de janvier 2027, Revenu Québec
  TP-1015.F / TP-1015.G 2027-01) sont maintenant dans l'app (V2.4.395). Connecte-toi avec ton compte propriétaire (code à 2 étapes),
  va dans **Configuration › Paie › Barèmes annuels**, choisis **2027**, clique **« Remplir avec les chiffres publiés »**, relis la liste des
  35 changements, puis **« Enregistrer le barème 2027 »**. Sans ça, les talons de 2027 utilisent celui de 2026 et l'écrivent dans leurs avertissements.

## Loi 25 — protection des renseignements personnels 🔒 👤 🧾 💻

> Résumé en mots simples, pour savoir quoi faire. **Ce n'est pas un avis juridique** : à valider avec un avocat ou un conseiller
> en protection des renseignements personnels. Sources officielles : Commission d'accès à l'information (cai.gouv.qc.ca) et
> quebec.ca (rechercher « Loi 25 »). La loi a été mise en application par étapes de septembre 2022 à septembre 2024 : **tout
> est maintenant en vigueur**.

### C'est quoi, et est-ce que ça nous concerne ?
La **Loi 25** (ancien projet de loi 64, adopté en 2021) change les règles de la protection des **renseignements personnels** (tout
ce qui permet d'identifier une personne) dans les entreprises du Québec. Elle vise **toutes les entreprises, même petites**, donc
Messier Connexion. Ici, les personnes concernées sont surtout **les employés** (et leurs proches si on en garde).

Ce que Sparklog et Messier gardent : nom, courriel, téléphone, date de naissance, **NAS** (très sensible), carte CCQ et sa photo,
formulaires d'impôt (TD1, TP-1015.3), salaire, heures, trajets, **registre d'accidents** (santé : sensible), photos de preuves
(temps supplémentaire, stationnement), notes des gestionnaires.

### Ce que la loi demande (les 10 points)
1. **Une personne responsable** de la protection des renseignements. Par défaut, c'est la personne qui dirige l'entreprise ; elle
   peut désigner quelqu'un **par écrit**. Son **titre et ses coordonnées doivent être publiés** (site de l'entreprise).
2. **Une politique de confidentialité** publiée en **langage simple** : quels renseignements, pourquoi, qui y a accès, combien
   de temps on les garde, comment demander à les voir ou à les corriger, à qui écrire.
3. **Ne prendre que le nécessaire** et **dire pourquoi** à la personne (un avis à l'embauche suffit pour ce qui est nécessaire à
   l'emploi). Pour le reste (ex. : une photo utilisée autrement), un **consentement clair, libre et éclairé**.
4. **Incidents de confidentialité** (courriel envoyé à la mauvaise personne, téléphone perdu avec l'app ouverte, compte piraté,
   talon vu par quelqu'un qui n'y a pas droit) : **tenir un registre** de tous les incidents, et, s'il y a un **risque sérieux de
   préjudice**, **aviser la Commission (CAI) et les personnes touchées « avec diligence »**.
5. **Évaluation des facteurs relatifs à la vie privée (ÉFVP)** : une analyse écrite **avant** d'acheter ou de changer un système
   informatique qui contient des renseignements personnels, et **avant d'envoyer des renseignements hors du Québec** (on doit
   vérifier qu'ils seront bien protégés et avoir une **entente écrite**).
6. **Garder seulement le temps nécessaire**, puis **détruire ou anonymiser** (sauf si une autre loi oblige à garder : paie,
   relevés d'emploi, CNESST, CCQ…).
7. **Les droits des personnes** : voir leurs renseignements, les faire corriger, savoir à qui ils sont communiqués, et, depuis
   septembre 2024, **les obtenir dans un format utilisable (portabilité)**. **Réponse dans les 30 jours.**
8. **Décision prise uniquement par un traitement automatisé** : la personne doit en être informée. Nos calculs de paie sont
   revus par un humain, donc probablement non visés (à confirmer).
9. **Sécurité proportionnelle à la sensibilité** des renseignements (le NAS et la santé demandent plus).
10. **Sanctions** (d'après l'aperçu que tu as trouvé) : sanctions administratives jusqu'à **10 M$ ou 2 % du chiffre d'affaires
    mondial**, amendes pénales jusqu'à **25 M$ ou 4 %**, et un employé peut poursuivre en dommages.

### Ce que l'app fait déjà pour toi ✅
- **NAS chiffré** dans un coffre, visible seulement par la propriétaire, chaque consultation notée au Journal.
- **Authentification à deux étapes** obligatoire pour les gestionnaires et la propriétaire.
- **Chaque employé ne voit que sa propre fiche** ; les gestionnaires voient seulement ce que leur rôle permet.
- **Les photos de preuves sont supprimées automatiquement après 30 jours.**
- **Un Journal** des actions sensibles (changements de rôle, de taux, accès au NAS…).
- Les comptes en pause ne peuvent plus rien écrire.

### Ce qu'il reste à faire pour être en règle
- [ ] 👤 **Nommer par écrit la personne responsable** et **publier son titre et son courriel** (page du site de l'entreprise).
- [ ] 👤 **Publier la politique de confidentialité** : **le brouillon est prêt** dans `docs/governance/politique-confidentialite.md`
  (écrit à partir de ce que fait vraiment l'app). Remplir les passages entre crochets (nom de l'entreprise, personne
  responsable, durées de conservation avec la comptable, ententes avec les fournisseurs), la faire relire par un conseiller,
  puis la publier sur le site de l'entreprise.
- [ ] 👤 **Avis aux employés à l'embauche** : quels renseignements on garde, pourquoi, qui y a accès, combien de temps, à qui
  écrire. **La lettre de consentement est déjà préparée** :
  `docs/governance/consentement-sparklog-punch.md` (à remplir, à valider, à faire signer). Un accusé de réception signé (ou une case à cocher dans l'app, que Claude peut ajouter).
- [ ] 👤 **Registre des incidents** : un simple tableau (date, ce qui s'est passé, qui est touché, risque de préjudice sérieux ?,
  mesures prises, CAI avisée oui/non). Claude peut en faire un petit écran dans l'app, comme le Registre d'accidents.
- [ ] 👤 🧾 **ÉFVP : les renseignements sortent du Québec.** La base de données de Sparklog est hébergée **aux États-Unis**
  (Supabase, région « us-west-2 »). Les autres services qui touchent des renseignements : Vercel (le site), Google (Sheets et
  Apps Script), OCR.space (lecture des captures d'écran), le service de courriels. Il faut **une analyse écrite et des ententes
  avec ces fournisseurs**. Option à discuter avec Claude : déplacer la base dans une région canadienne (Montréal).
- [ ] 👤 🧾 **Durées de conservation** : demander à la comptable combien de temps garder les talons, relevés d'emploi, dossiers
  CNESST et CCQ, puis **détruire** le reste (ex. : fiches d'un ancien employé). Claude peut préparer une purge.
- [ ] 👤 **Procédure de demande d'accès / correction** : à qui l'employé écrit, qui sort le dossier, réponse sous 30 jours.
- [ ] 👤 **Expliquer aux gestionnaires** les bons réflexes : pas de NAS par courriel ; les talons
  partent seulement par Paie › Talons › « Envoyer par courriel », jamais transférés à la main ; verrouiller le téléphone, signaler tout incident tout de suite.
- [ ] 💻 **Idées d'ajouts à l'app** (sur demande) : bouton « Exporter mes renseignements » pour un employé (portabilité), registre
  d'incidents, case d'accusé de réception de la politique, purge des anciens employés.

### Si un incident arrive (4 réflexes)
1. **Arrêter la fuite** (changer le mot de passe, retirer l'accès, rappeler le courriel).
2. **Le noter dans le registre** le jour même.
3. **Évaluer le risque** : le NAS, la santé ou des données bancaires sont des cas sérieux.
4. Si le risque est sérieux : **aviser la CAI et les personnes touchées sans tarder**, puis corriger la cause.

## Limites de l'app (capacité) 📏

Mesuré le **16 octobre 2026**, avec **29 employés actifs** : ils font **environ 410 jobs par semaine**, soit
3 jobs par jour par employé. À **60 employés**, compte environ **850 jobs par semaine**, **170 par jour** et
**44 000 par année**.

**En bref :** à 60 employés, la base de données, le stockage des images et les comptes ont **beaucoup de
marge**. Les vraies limites sont :

- la liste « À traiter » (600 jobs, plus vieilles d'abord) ;
- la Google Sheet (un fichier par année) ;
- la clé de lecture automatique (OCR) ;
- les deux tâches automatiques (ménage des images, taux CCQ) : réglées le 16 octobre (V2.4.140).

### Base de données et serveur (Supabase, forfait **Pro**, serveur « Small »)

| Quoi | Inclus / limite | Aujourd'hui | À 60 employés |
|---|---|---|---|
| Taille de la base | 8 Go inclus (puis 0,125 $ US/Go) ; recommandé jusqu'à 50 Go sur ce serveur | **21 Mo** | ≈ +100 Mo par année : **aucun souci** |
| Images (preuves, inventaire, stationnement, cartes CCQ) | 100 Go inclus | **26 Mo** (195 fichiers) | ≈ 3,5 Go par année si rien n'est effacé, ≈ 0,5 Go si le ménage automatique roule : **aucun souci** |
| Taille d'une image | 10 Mo max à l'envoi | l'app la réduit à ≈ 80–100 Ko | — |
| Données téléchargées (sortantes) | 250 Go par mois | faible | **aucun souci** |
| Comptes qui se connectent | 100 000 par mois | 37 profils | **aucun souci** |
| Fonctions serveur (OCR, export, notifications) | 2 millions d'appels par mois | quelques milliers | **aucun souci** |
| Connexions en direct (temps réel) | 500 en même temps | < 40 | **aucun souci** |
| Connexions à la base | 90 directes / 400 par le pool | — | **aucun souci** |
| Lecture/écriture du disque | rafales limitées sur un petit serveur | un ralentissement est déjà arrivé, corrigé depuis | **à surveiller** : Gestion › Admin › État du service |
| Sauvegardes | 1 par jour, gardées **7 jours** (pas de retour à la minute près) | — | une erreur remarquée après 7 jours ne peut plus être annulée par une sauvegarde |

Le forfait Pro coûte environ 25 $ US par mois, plus le serveur Small (environ 15 $ US) moins un crédit de
10 $ US. Au-delà des quotas, Supabase facture l'excédent ; rien n'en approche.

### Écrans de l'app (combien de lignes chaque écran charge)

| Écran | Limite | À 60 employés |
|---|---|---|
| **À traiter** (jobs soumises) | **600 jobs**, les **plus vieilles d'abord** (V2.4.140) ; au-delà, l'écran le dit | 60 employés soumettent ≈ 170 jobs par jour : **3 jours et demi** d'attente tiennent. Au-delà, les plus récentes apparaissent dès que les vieilles sont approuvées. |
| Vérification des anomalies (À traiter) | 800 jobs déjà approuvées comparées | correct |
| Feuilles de temps | 50 par page + « Charger plus » ; tout si on choisit un employé ou une journée | correct |
| Justificatifs (preuves, soupers, stationnement) | 100 derniers de chaque sorte | correct pour 2–3 jours ; plus vieux = choisir un employé |
| Inventaire (une journée) | 500 employés, 600 captures, 3 000 lignes lues | correct (≈ 180 captures et ≈ 1 400 lignes par jour) |
| Historique de l'employé | 100 jobs par page | correct |
| Rapports, Talons, DAS, Coûts, export CCQ | aucune limite : toutes les pages sont lues, 1 000 lignes à la fois | correct, mais **plus lent** sur de longues périodes (DAS sur 14 mois ≈ 50 000 jobs : quelques secondes de plus) |
| Feuille d'urgence | 200 employés | correct |

### Google Sheet (export des jobs approuvées)

| Quoi | Limite | À 60 employés |
|---|---|---|
| Cellules par fichier | **10 millions**, cellules vides comprises | « Data » ≈ 660 000 cellules par année, plus les onglets « SemXX » |
| Onglets par fichier | **200** | un onglet « SemXX » par semaine, jamais effacé : ≈ **52 par année**, donc le plafond arrive en ≈ **3 ans et demi** |
| Durée d'un script (compte Gmail) | 6 minutes par exécution | « Stats » relit toute la feuille ; plus elle grossit, plus c'est long |
| Temps total des déclencheurs | ≈ **90 minutes par jour** (compte Gmail) | « Stats » se refait aux 15 minutes s'il y a du nouveau ; avec 40 000+ lignes, ça peut manquer de temps |
| Appels externes | ≈ 20 000 par jour | correct |

👉 **Conseil :** commencer **un nouveau fichier Google Sheet chaque année**, ou archiver « Data » en janvier. La
paie, les talons et les rapports ne dépendent **pas** de la Google Sheet : ils lisent la base de Sparklog.

### Lecture automatique des captures (OCR.space)

| Quoi | Limite (clé gratuite) | À 60 employés |
|---|---|---|
| Lectures par mois | 25 000 | ≈ 4 000 à 5 000 (inventaire 2–3 par jour par employé, plus les preuves de temps sup.) : correct |
| Lectures par jour | ≈ 500 par adresse internet | ≈ 180–250 par jour : correct, mais la même adresse peut être partagée avec d'autres |
| Taille d'une image | 1 Mo | l'app envoie ≈ 80–100 Ko : correct |

- Si aucune clé n'est enregistrée, l'app utilise la clé de démonstration publique « helloworld », **très
  limitée**. **À vérifier** dans Supabase › Edge Functions › Secrets : `OCR_SPACE_API_KEY` doit exister.
- Si la limite est atteinte, rien ne se perd : la photo est gardée, la liste reste « à vérifier » et un
  gestionnaire peut relancer la lecture. Une clé payante (300 000 lectures par mois) règle le problème.

### Site web (Vercel)

| Quoi | Limite | À 60 employés |
|---|---|---|
| Bande passante | 100 Go par mois (forfait gratuit « Hobby ») | l'app fait ≈ 2 Mo par appareil, une fois : correct |
| Usage commercial | **interdit** sur le forfait gratuit « Hobby » | **à vérifier** : si le compte Vercel est en Hobby, passer à **Pro** (≈ 20 $ US par mois) pour une entreprise |

### Autres points

- **Courriels envoyés par l'app** (mot de passe oublié, invitations) : le service de courriel inclus de Supabase
  est **très limité** (quelques courriels par heure). La création d'employé et la réinitialisation par un
  gestionnaire n'envoient pas de courriel, donc pas de problème. Pour que « mot de passe oublié » marche
  pour tout le monde, il faudrait configurer un service de courriel (SMTP).
- **Inscriptions en groupe** (ex. 25 nouveaux le même jour) : chaque inscription envoie un courriel de confirmation, et
  au-delà de la limite l'inscription échoue (« réessayez plus tard »). C'est ce qui est arrivé le 23 septembre (14 sur 15
  sans courriel). Avant une arrivée en groupe : Supabase › Authentication › Sign In / Providers › Email, désactiver
  « Confirm email » le temps des inscriptions (les comptes restent **inactifs** jusqu'à ce qu'un gestionnaire les active
  dans Employés, où un compteur rouge les signale), puis le réactiver.
- **Téléphones** : les brouillons hors ligne restent sur l'appareil 30 jours. L'app installée prend ≈ 2 Mo.
- **Notifications sur le téléphone** : chaque personne doit toucher « Autoriser » une fois sur son téléphone (une carte
  bleue le lui demande à l'ouverture de l'app ; sur iPhone, ajouter d'abord SparkLog à l'écran d'accueil). Au 2026-10-27 :
  **18 comptes** les ont, sur 47 actifs. Pour voir qui ne les a pas : **Employés**, pastille « Sans notifications », puis le
  rappeler à l'équipe. Sur un ordinateur, passer par Profil › Notifications.
- **« Le téléphone n'a pas laissé l'app lire cette image »** (V2.4.170) : l'image choisie n'est pas lisible (souvent une
  photo seulement dans le nuage de Google Photos, ou une capture pas encore enregistrée). L'app réessaie seule 3 fois ;
  sinon, refaire la capture, attendre quelques secondes et la choisir dans Galerie ou Fichiers. Chaque cas est noté au
  **Journal** (filtre « Image illisible ») avec la taille, l'âge du fichier et le téléphone, pour savoir la vraie cause.

### Avant de passer à 60 employés 👤

- [ ] **Google Sheet** : prévoir un nouveau fichier en janvier 2027.
- [ ] **Vérifier** la clé OCR et le forfait Vercel (voir plus haut).

## Comment demander à Claude

Une phrase suffit, par exemple :
- « Voici 3 talons de paie, compare-les avec l'app. »
- « Ajoute une prime de soir de 2 $/h pour tel employé. »
- « Fais l'étape 5, le point sur la CNESST. »

Claude crée une PR. Toi, tu vérifies l'aperçu Vercel, puis tu fusionnes.

---

## Petit lexique

| Terme | Ça veut dire |
|---|---|
| **CCQ** | Commission de la construction du Québec : salaires, avantages sociaux, rapport mensuel |
| **ICI** | Secteur institutionnel-commercial (celui de Messier) |
| **DAS** | Déductions à la source : impôts, RRQ, assurance-emploi, RQAP retenus sur la paie |
| **TD1 / TP-1015.3** | Formulaires d'impôt de l'employé (fédéral / Québec) |
| **WebRAS / PDOC** | Calculateurs officiels gratuits des retenues (Québec / fédéral) |
| **CNESST, CNT, FDRCMO** | Cotisations payées par l'employeur (santé-sécurité, normes du travail, formation) |
| **PR** | Une proposition de changement sur GitHub. On la vérifie, puis on la fusionne (« merge ») |
| **Aperçu Vercel** | Une copie de l'app avec les changements, pour tester avant la mise en ligne |
