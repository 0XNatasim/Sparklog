// ─────────────────────────────────────────────────────────────────────────────
// Sparklog — onglet « Stats » : tableau de bord professionnel des heures approuvées
//
// Ce script LIT l’onglet master « Data » (jamais modifié) et génère l’onglet « Stats » :
//   01 Indicateurs clés     — heures, jobs, KM, ratios route / terrain, alertes
//   Vue / Zone              — un employé (sections 01 et 02) ; une zone (tout l’onglet sauf 04B)
//   02 Tendances            — barres : heures par employé / par jour, par semaine CCQ
//   03 Classement           — rang des employés, triable par n’importe quelle colonne
//   04 Semaines CCQ         — carte de chaleur dimanche → samedi, seuil 40 h
//   05 Contrôle qualité     — chevauchements, doublons, vitesses, route sans KM…
//   06 Explorateur          — recherche par employé, dates, mot-clé, alertes
// Il crée aussi un onglet par semaine CCQ (« Sem37 », « Sem38 »…) : résumé par
// employé et par jour + détail des jobs, prêt à exporter (Fichier → Télécharger).
// « Data » reste le master et n’est jamais modifié. Les onglets SemXX sont
// régénérés : corrigez les données dans Data.
//
// INSTALLATION (une seule fois) :
//   1. Dans le Google Sheet : Extensions → Apps Script.
//   2. Fichiers « + » → Script → nommez-le « Feuille3 » et collez ce fichier.
//      (Ne remplacez PAS le fichier qui contient doPost.)
//   3. Choisissez la fonction « F3_installer » dans la liste, puis ▶ Exécuter,
//      et acceptez les autorisations.
// Ensuite : le menu « 📊 Sparklog » apparaît à l’ouverture du fichier et la
// l’onglet Stats se met à jour toute seule toutes les 15 minutes (seulement si la
// Data a changé). Les filtres de l’explorateur sont conservés.
// ─────────────────────────────────────────────────────────────────────────────

const F3 = {
  VERSION: '1.7.0',
  SOURCE: 'Data',
  SOURCE_ALIASES: ['Data', 'Feuille 1'],   // anciens noms acceptés pour l’onglet master
  TARGET: 'Stats',
  LEGACY_TARGET: 'Feuille 3',   // ancien nom : renommé automatiquement en « Stats »
  FONT: 'Roboto',
  DATA_COL: 27,        // AA : registre normalisé (masqué) qui alimente l’explorateur
  CHART_COL: 47,       // AU : cellule témoin (syntaxe des formules), masquée (après le registre AA → AT)
  MAX_ALERTS: 150,
  MAX_WEEKS: 12,
  EMP_COLS: 11,        // colonnes employés dans la carte des semaines (F → P)
  DAILY_REGULAR_MIN: 480,   // 8 h / jour : au-delà = temps supplémentaire (indicatif)
  WEEKLY_LIMIT_MIN: 2400,   // 40 h / semaine
  LONG_JOB_MIN: 600,        // job > 10 h
  LONG_DAY_MIN: 720,        // journée > 12 h
  MAX_SPEED_KMH: 110,
  MIN_SPEED_ROUTE_MIN: 5,   // vitesse vérifiée seulement à partir de 5 min de route
  // B → Q (16 colonnes de contenu) + R → U (tableaux de jobs 05 et 06 seulement : 20 colonnes), A et V servent de marges.
  // Tableaux de jobs : … KM (M), KM retour (N), Temps retour (O), % route (P), Alertes (Q, large), Approuvé par, JobID, Zone, Entrepôt.
  WIDTHS: [95, 60, 70, 185, 90, 65, 65, 65, 72, 72, 72, 62, 72, 72, 72, 230, 115, 105, 110, 110],
  C: {
    ink: '#0F172A', text: '#1E293B', muted: '#64748B', faint: '#94A3B8',
    line: '#E2E8F0', panel: '#F8FAFC', head: '#F1F5F9',
    navy: '#0B1220', navy2: '#1E293B',
    blue: '#2563EB', blueSoft: '#EFF6FF', blueLine: '#93C5FD',
    green: '#059669', greenSoft: '#ECFDF5',
    amber: '#B45309', amberSoft: '#FFFBEB',
    red: '#B91C1C', redSoft: '#FEF2F2',
    violet: '#7C3AED', teal: '#0D9488',
  },
  PALETTE: ['#2563EB', '#0D9488', '#F59E0B', '#7C3AED', '#E11D48', '#0891B2',
            '#65A30D', '#EA580C', '#4F46E5', '#DB2777', '#64748B'],
  JOURS: ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'],
  MOIS: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
};

// ═════════════════════════════════════════════════════════════════════════════
// Points d’entrée
// ═════════════════════════════════════════════════════════════════════════════

/** À exécuter une fois : menu, mise à jour automatique, première génération. */
function F3_installer() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const handlers = ['F3_onOpen', 'F3_actualiserSiChangement', 'F3_onEdit'];
  ScriptApp.getProjectTriggers()
    .filter(t => handlers.indexOf(t.getHandlerFunction()) !== -1)
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('F3_onOpen').forSpreadsheet(ss).onOpen().create();
  ScriptApp.newTrigger('F3_actualiserSiChangement').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('F3_onEdit').forSpreadsheet(ss).onEdit().create();
  F3_actualiser();
  try { F3_onOpen(); } catch (e) { /* le menu apparaîtra à la prochaine ouverture */ }
  ss.toast('Stats installé : menu 📊 Sparklog + mise à jour toutes les 15 min.', 'Sparklog', 8);
}

/** Déclencheur d’ouverture (installable, n’entre pas en conflit avec un onOpen existant). */
function F3_onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('📊 Sparklog')
    .addItem('Actualiser Stats et les semaines', 'F3_actualiser')
    .addItem('Réinitialiser les filtres', 'F3_reinitialiserFiltres')
    .addItem('Recréer tous les onglets de semaine', 'F3_recreerSemaines')
    .addSeparator()
    .addItem('Aller à Stats', 'F3_ouvrir')
    .addToUi();
}

function F3_ouvrir() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(F3.TARGET);
  if (sh) sh.activate();
}

/** Reconstruit l’onglet Stats à partir de l’onglet Data. */
function F3_actualiser() {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(30000)) return;
  try {
    F3_rebuildAll_(SpreadsheetApp.getActiveSpreadsheet());
  } finally {
    lock.releaseLock();
  }
}

function F3_rebuildAll_(ss) {
  const source = F3_readSource_(ss);
  const model = F3_buildModel_(source.rows, source.skipped);
  F3_render_(ss, model);
  F3_syncWeekTabs_(ss, model, false);
  PropertiesService.getDocumentProperties().setProperty('F3_FINGERPRINT', source.fingerprint);
}

/**
 * Déclencheur de modification (installable) : réagit aux sélecteurs de l’onglet Stats.
 *  - « VUE » → recalcule les sections 01 et 02 pour l’employé choisi ;
 *  - « ZONE » → reconstruit tout l’onglet pour la zone choisie (sauf 04B, qui compare toutes les zones) ;
 *  - « TRIER PAR » / « ORDRE » → retrie le classement (section 03).
 */
function F3_onEdit(e) {
  if (!e || !e.range) return;
  const sh = e.range.getSheet();
  if (sh.getName() !== F3.TARGET) return;
  const pos = F3_positions_();
  if (!pos) return;
  const r = e.range.getRow(), c = e.range.getColumn();
  const isView = r === pos.viewRow && c === 3;
  const isZone = r === pos.viewRow && c === pos.zoneCol;
  const isSort = r === pos.sortRow && (c === 3 || c === 8);
  if (!isView && !isZone && !isSort) return;

  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(30000)) return;
  try {
    const ss = sh.getParent();
    const source = F3_readSource_(ss);
    const full = F3_buildModel_(source.rows, source.skipped);
    if (isZone) { F3_render_(ss, full); return; }
    const model = F3_zoneModel_(full, pos.zone);
    // Si les données ont changé de forme depuis la dernière génération, on reconstruit tout.
    if (pos.rankN !== model.emps.length || pos.trendRows !== F3_trendRows_(model)) {
      F3_render_(ss, full);
      F3_syncWeekTabs_(ss, full, false);
      PropertiesService.getDocumentProperties().setProperty('F3_FINGERPRINT', source.fingerprint);
      return;
    }
    F3_detectFormulaSyntax_(sh);
    if (isView) {
      const view = F3_viewFor_(model, sh.getRange(pos.viewRow, 3).getValue());
      F3_clearBlock_(sh, pos.kpiRow, pos.trendEnd - pos.kpiRow);
      F3_renderKpis_(sh, pos.kpiRow, view.model, view.label);
      F3_renderTrends_(sh, pos.trendRow, model, view, pos.trendRows);
    } else {
      const sort = { by: sh.getRange(pos.sortRow, 3).getValue(), dir: sh.getRange(pos.sortRow, 8).getValue() };
      F3_dropRules_(sh, pos.rankRow, pos.rankEnd);
      F3_clearBlock_(sh, pos.rankRow, pos.rankEnd - pos.rankRow);
      F3_renderRankingTable_(sh, pos.rankRow, model, sort);
    }
  } finally {
    lock.releaseLock();
  }
}

function F3_positions_() {
  try {
    const pos = JSON.parse(PropertiesService.getDocumentProperties().getProperty('F3_POS') || 'null');
    return pos && pos.viewRow ? pos : null;
  } catch (e) {
    return null;
  }
}

/** Déclencheur minuté : ne reconstruit que si l’onglet Data a changé. */
function F3_actualiserSiChangement() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getDocumentProperties();
  const src = F3_sourceSheet_(ss);
  if (!src) return;
  const fp = F3_fingerprint_(src.getDataRange().getDisplayValues());
  if (ss.getSheetByName(F3.TARGET) && props.getProperty('F3_FINGERPRINT') === fp) return;
  F3_actualiser();
}

/** Force la régénération de tous les onglets SemXX. */
function F3_recreerSemaines() {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(30000)) return;
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const source = F3_readSource_(ss);
    F3_syncWeekTabs_(ss, F3_buildModel_(source.rows, source.skipped), true);
  } finally {
    lock.releaseLock();
  }
}

function F3_reinitialiserFiltres() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(F3.TARGET);
  const row = Number(PropertiesService.getDocumentProperties().getProperty('F3_FILTER_ROW'));
  if (!sh || !row) return;
  sh.getRange(row, 3).setValue('Tous');
  sh.getRange(row, 7).clearContent();
  sh.getRange(row, 10).clearContent();
  sh.getRange(row, 13).clearContent();
  sh.getRange(row, 17).setValue(false);
  sh.activate();
  sh.setActiveRange(sh.getRange(row, 3));
}

// ═════════════════════════════════════════════════════════════════════════════
// Lecture et normalisation (onglet Data en lecture seule)
// ═════════════════════════════════════════════════════════════════════════════

function F3_fingerprint_(display) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
    F3.VERSION + JSON.stringify(display), Utilities.Charset.UTF_8);
  return Utilities.base64Encode(bytes);
}

/** L’onglet master : « Data » (ou « Feuille 1 »), sinon le premier onglet dont l’en-tête contient JobID. */
function F3_sourceSheet_(ss) {
  for (const name of F3.SOURCE_ALIASES) {
    const sh = ss.getSheetByName(name);
    if (sh) return sh;
  }
  return ss.getSheets().find(sh => {
    if (sh.getLastRow() < 1 || sh.getLastColumn() < 1) return false;
    return sh.getRange(1, 1, 1, Math.min(sh.getLastColumn(), 20)).getDisplayValues()[0]
      .some(h => F3_norm_(h) === 'jobid');
  }) || null;
}

function F3_readSource_(ss) {
  const sh = F3_sourceSheet_(ss);
  if (!sh) throw new Error('Onglet master introuvable : nommez-le « ' + F3.SOURCE + ' ».');
  const range = sh.getDataRange();
  const values = range.getValues();
  const display = range.getDisplayValues();
  const tz = ss.getSpreadsheetTimeZone();
  const fmtDate = d => Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  const parsed = F3_parseRows_(values, display, fmtDate);
  parsed.fingerprint = F3_fingerprint_(display);
  return parsed;
}

function F3_norm_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Repère les colonnes par leur titre (repli sur la disposition A → M du doPost). */
function F3_columns_(header) {
  const want = {
    date: ['date'], employe: ['employe', 'employee'], courriel: ['courriel', 'email'],
    tel: ['telephone', 'tel', 'phone'],
    ot: ['ot'], depart: ['depart'], arrivee: ['arrivee'], fin: ['fin'], km: ['km'], kmRetour: ['km retour'], tempsRetour: ['temps retour (min)', 'temps retour'], zone: ['zone'], entrepot: ['entrepot'],
    par: ['approuve par'], le: ['approuve le'], id: ['jobid', 'job id'],
  };
  const fallback = { date: 0, employe: 1, courriel: 2, tel: 3, ot: 4, depart: 5, arrivee: 6, fin: 7,
                     km: 9, kmRetour: -1, tempsRetour: -1, zone: -1, entrepot: -1, par: 10, le: 11, id: 12 };
  const normed = header.map(F3_norm_);
  const cols = {};
  Object.keys(want).forEach(k => {
    const idx = normed.findIndex(h => want[k].indexOf(h) !== -1);
    cols[k] = idx !== -1 ? idx : fallback[k];
  });
  return cols;
}

function F3_parseDate_(value, text, fmtDate) {
  if (value instanceof Date && !isNaN(value)) {
    const p = fmtDate(value).split('-').map(Number);
    return { y: p[0], m: p[1], d: p[2] };
  }
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }
  const s = String(text || value || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return { y: +m[1], m: +m[2], d: +m[3] };
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return { y: +m[3], m: +m[2], d: +m[1] };
  return null;
}

function F3_parseTime_(text) {
  const m = String(text || '').match(/(\d{1,2})\s*[:hH]\s*(\d{2})/);
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

function F3_parseKm_(value, text) {
  if (typeof value === 'number' && isFinite(value)) return value;
  const n = parseFloat(String(text || '').replace(/\s/g, '').replace(',', '.'));
  return isFinite(n) ? n : 0;
}

function F3_titleCase_(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase()
    .replace(/(^|[\s\-'’])(\p{L})/gu, (all, sep, ch) => sep + ch.toUpperCase());
}

function F3_serial_(y, m, d) {
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
}

/** Semaine CCQ : dimanche → samedi, n° selon le calendrier CCQ (cf. src/lib/ccq-week.js). */
function F3_ccqWeek_(y, m, d) {
  const DAY = 86400000;
  const t = Date.UTC(y, m - 1, d);
  const dow = new Date(t).getUTCDay();
  const end = t + ((6 - dow + 7) % 7) * DAY;
  const lastSatOfDec = yr => {
    const dec31 = Date.UTC(yr, 11, 31);
    return dec31 - ((new Date(dec31).getUTCDay() - 6 + 7) % 7) * DAY;
  };
  let year = new Date(end).getUTCFullYear() + 1;
  while (lastSatOfDec(year - 1) > end) year -= 1;
  const no = Math.round((end - lastSatOfDec(year - 1)) / (7 * DAY)) + 1;
  const start = new Date(end - 6 * DAY);
  const endD = new Date(end);
  return {
    key: year + '-' + String(no).padStart(2, '0'),
    no: no, year: year,
    startSerial: F3_serial_(start.getUTCFullYear(), start.getUTCMonth() + 1, start.getUTCDate()),
    label: 'S' + no + ' · ' + start.getUTCDate() + ' ' + F3.MOIS[start.getUTCMonth()] +
           ' → ' + endD.getUTCDate() + ' ' + F3.MOIS[endD.getUTCMonth()],
  };
}

function F3_parseRows_(values, display, fmtDate) {
  const rows = [];
  let skipped = 0;
  if (!values.length) return { rows: rows, skipped: skipped };
  const c = F3_columns_(display[0]);
  for (let r = 1; r < values.length; r++) {
    const v = values[r], t = display[r];
    if (t.every(x => String(x).trim() === '')) continue;
    const date = F3_parseDate_(v[c.date], t[c.date], fmtDate);
    const name = String(t[c.employe] || '').trim();
    const dep = F3_parseTime_(t[c.depart]);
    let fin = F3_parseTime_(t[c.fin]);
    if (!date || !name) { skipped++; continue; }
    let arr = F3_parseTime_(t[c.arrivee]);
    if (dep !== null && fin !== null && fin <= dep) fin += 1440;      // job de nuit
    if (dep !== null && arr !== null && arr < dep) arr += 1440;
    rows.push({
      date: date,
      serial: F3_serial_(date.y, date.m, date.d),
      dateKey: date.y + '-' + String(date.m).padStart(2, '0') + '-' + String(date.d).padStart(2, '0'),
      empKey: F3_norm_(t[c.courriel]) || F3_norm_(name),
      rawName: name,
      ot: String(t[c.ot] || '').trim(),
      dep: dep, arr: arr, fin: fin,
      km: F3_parseKm_(v[c.km], t[c.km]),
      // KM du retour facturable (colonne « KM retour » de Data) ; absente = 0. « KM » = aller seulement.
      kmRet: c.kmRetour >= 0 ? F3_parseKm_(v[c.kmRetour], t[c.kmRetour]) : 0,
      // Temps du retour facturable en minutes (colonne « Temps retour (min) » de Data) ; absente = 0.
      retMin: c.tempsRetour >= 0 ? F3_parseKm_(v[c.tempsRetour], t[c.tempsRetour]) : 0,
      // Zone et entrepôt EN VIGUEUR le jour de la job (colonnes de Data, figées par date : migration 0176) ; absents = vides.
      zone: c.zone >= 0 ? String(t[c.zone] || '').trim() : '',
      wh: c.entrepot >= 0 ? String(t[c.entrepot] || '').trim() : '',
      par: String(t[c.par] || '').trim(),
      le: String(t[c.le] || '').trim(),
      id: String(t[c.id] || '').trim(),
      email: String(t[c.courriel] || '').trim(),
      tel: String(t[c.tel] || '').trim(),
      sourceRow: r + 1,
    });
  }
  return { rows: rows, skipped: skipped };
}

// ═════════════════════════════════════════════════════════════════════════════
// Modèle : ratios, classement, semaines, alertes
// ═════════════════════════════════════════════════════════════════════════════

function F3_buildModel_(rows, skipped) {
  const emps = new Map();
  const days = new Map();
  const weeks = new Map();
  const dupes = new Map();

  const jobs = rows.map(r => {
    const valid = r.dep !== null && r.fin !== null;
    const total = valid ? r.fin - r.dep : 0;
    const arrOk = valid && r.arr !== null && r.arr >= r.dep && r.arr <= r.fin;
    const route = arrOk ? r.arr - r.dep : 0;
    const d = new Date(Date.UTC(r.date.y, r.date.m - 1, r.date.d));
    const job = Object.assign({}, r, {
      valid: valid, arrOk: arrOk, total: total, route: route,
      onsite: arrOk ? r.fin - r.arr : total,
      dow: d.getUTCDay(),
      week: F3_ccqWeek_(r.date.y, r.date.m, r.date.d),
      alerts: [], sev: 0,
    });

    if (!emps.has(r.empKey)) {
      emps.set(r.empKey, { key: r.empKey, name: '', lastSerial: -1, jobs: 0, days: new Set(),
        total: 0, route: 0, routeBase: 0, km: 0, otMin: 0, alerts: 0 });
    }
    const e = emps.get(r.empKey);
    if (job.serial >= e.lastSerial) { e.lastSerial = job.serial; e.name = F3_titleCase_(r.rawName); }
    e.jobs++; e.days.add(r.dateKey); e.total += total; e.km += r.km;
    if (arrOk) { e.route += route; e.routeBase += total; }

    const dk = r.empKey + '|' + r.dateKey;
    if (!days.has(dk)) days.set(dk, { empKey: r.empKey, total: 0, jobs: [] });
    days.get(dk).total += total;
    days.get(dk).jobs.push(job);

    const wk = job.week.key;
    if (!weeks.has(wk)) weeks.set(wk, { week: job.week, total: 0, route: 0, jobs: 0, byEmp: new Map() });
    const w = weeks.get(wk);
    w.total += total; w.jobs++; w.route += route;
    w.byEmp.set(r.empKey, (w.byEmp.get(r.empKey) || 0) + total);

    const dupKey = [r.empKey, r.dateKey, r.ot, r.dep, r.fin].join('|');
    if (!dupes.has(dupKey)) dupes.set(dupKey, []);
    dupes.get(dupKey).push(job);
    return job;
  });

  const flag = (job, sev, msg) => {
    if (job.alerts.indexOf(msg) === -1) job.alerts.push(msg);
    job.sev = Math.max(job.sev, sev);
  };
  const hm = F3_fmtHM_;

  // Règles par job
  jobs.forEach(j => {
    if (!j.valid) { flag(j, 3, '🔴 Heures manquantes'); return; }
    if (j.arr !== null && !j.arrOk) flag(j, 3, '🔴 Arrivée hors intervalle');
    if (j.total > F3.LONG_JOB_MIN) flag(j, 2, '🟠 Job > ' + hm(F3.LONG_JOB_MIN));
    // Vitesse : pas sous 5 min de route (heure arrondie) ni sur un OT interne sans numéro
    // (Entrepôt, Formation, Meeting, Pause sécurité…).
    const speed = j.route >= F3.MIN_SPEED_ROUTE_MIN && F3_isClientOt_(j.ot) ? j.km / (j.route / 60) : 0;
    if (speed > F3.MAX_SPEED_KMH) flag(j, 2, '🟠 Vitesse ' + Math.round(speed) + ' km/h');
    if (j.route >= 30 && j.km === 0) flag(j, 1, '🟡 Route sans KM');
    if (j.km >= 20 && j.arrOk && j.route === 0) flag(j, 1, '🟡 KM sans route');
    if (j.arrOk && j.total >= 30 && j.route / j.total > 0.5) {
      flag(j, 1, '🟡 Route ' + Math.round(100 * j.route / j.total) + ' % du job');
    }
  });

  // Règles par journée : chevauchements, journée longue, temps supplémentaire
  days.forEach(day => {
    const list = day.jobs.filter(j => j.valid).sort((a, b) => a.dep - b.dep);
    for (let i = 0; i < list.length; i++) {
      for (let k = i + 1; k < list.length && list[k].dep < list[i].fin; k++) {
        flag(list[i], 3, '🔴 Chevauche OT ' + (list[k].ot || '?'));
        flag(list[k], 3, '🔴 Chevauche OT ' + (list[i].ot || '?'));
      }
    }
    if (day.total > F3.LONG_DAY_MIN) day.jobs.forEach(j => flag(j, 2, '🟠 Journée ' + hm(day.total)));
    emps.get(day.empKey).otMin += Math.max(0, day.total - F3.DAILY_REGULAR_MIN);
  });

  dupes.forEach(list => {
    if (list.length > 1) list.forEach(j => flag(j, 3, '🔴 Doublon possible'));
  });

  const rank = msg => ['🔴', '🟠', '🟡'].findIndex(icon => msg.indexOf(icon) === 0);
  jobs.forEach(j => {
    j.alerts.sort((a, b) => rank(a) - rank(b));
    if (j.alerts.length) emps.get(j.empKey).alerts++;
  });

  // Agrégats globaux
  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const empList = Array.from(emps.values()).map(e => Object.assign(e, {
    dayCount: e.days.size,
    routePct: e.routeBase ? e.route / e.routeBase : 0,
  })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const totalMin = sum(jobs, j => j.total);
  const routeMin = sum(jobs.filter(j => j.arrOk), j => j.route);
  const routeBase = sum(jobs.filter(j => j.arrOk), j => j.total);
  const personDays = days.size;
  const serials = jobs.map(j => j.serial);

  const weekList = Array.from(weeks.values()).sort((a, b) => a.week.startSerial - b.week.startSerial);
  weekList.forEach((w, i) => {
    w.delta = i > 0 && weekList[i - 1].total ? (w.total - weekList[i - 1].total) / weekList[i - 1].total : null;
  });

  const alertJobs = jobs.filter(j => j.alerts.length)
    .sort((a, b) => b.sev - a.sev || b.serial - a.serial || (a.dep || 0) - (b.dep || 0));

  return {
    rows: rows,
    jobs: jobs,
    emps: empList,
    weeks: weekList,
    alertJobs: alertJobs,
    skipped: skipped,
    kpi: {
      totalMin: totalMin,
      jobs: jobs.length,
      emps: empList.length,
      personDays: personDays,
      km: sum(jobs, j => j.km),
      firstSerial: serials.length ? Math.min.apply(null, serials) : null,
      lastSerial: serials.length ? Math.max.apply(null, serials) : null,
      avgJob: jobs.length ? totalMin / jobs.length : 0,
      avgDay: personDays ? totalMin / personDays : 0,
      routePct: routeBase ? routeMin / routeBase : 0,
      otMin: sum(empList, e => e.otMin),
      alerts: alertJobs.length,
      critical: alertJobs.filter(j => j.sev === 3).length,
      kmPerJob: jobs.length ? sum(jobs, j => j.km) / jobs.length : 0,
    },
  };
}

function F3_fmtHM_(min) {
  const m = Math.round(min);
  return Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0');
}

function F3_fmtSerial_(serial) {
  const d = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
  return d.getUTCDate() + ' ' + F3.MOIS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
}

function F3_shortName_(name) {
  const parts = String(name).split(' ').filter(Boolean);
  if (parts.length < 2) return name;
  const last = parts[parts.length - 1];
  return parts[0] + ' ' + last.charAt(0).toUpperCase() + '.';
}

// ═════════════════════════════════════════════════════════════════════════════
// Rendu
// ═════════════════════════════════════════════════════════════════════════════

const F3_FMT = {
  dur: '[h]"h"mm',
  time: 'hh:mm',
  date: 'dd/mm/yyyy',
  int: '#,##0',
  km: '#,##0" km"',
  pct: '0%',
  pct1: '0.0%',
};

/**
 * Construit l’onglet Stats. `full` = toutes les jobs de Data ; la ZONE choisie en haut (ligne de la VUE)
 * limite tout l’onglet à cette zone, sauf la section 04B qui compare toujours toutes les zones.
 */
function F3_render_(ss, full) {
  const C = F3.C;
  let sh = ss.getSheetByName(F3.TARGET);
  const legacy = ss.getSheetByName(F3.LEGACY_TARGET);
  if (!sh && legacy) sh = legacy.setName(F3.TARGET);
  const saved = F3_readFilters_(sh);
  const controls = F3_readControls_(sh);
  if (!sh) sh = ss.insertSheet(F3.TARGET, ss.getSheets().length);
  F3_reset_(sh);
  const zoneChoices = F3_zoneChoices_(full);
  const zone = zoneChoices.indexOf(controls.zone) !== -1 ? controls.zone : F3_ZONE_ALL;
  const model = F3_zoneModel_(full, zone);

  const jobsN = model.jobs.length;
  const alertsN = Math.min(model.alertJobs.length, F3.MAX_ALERTS);
  const weeksShown = model.weeks.slice(-F3.MAX_WEEKS).reverse();
  const needRows = 60 + model.emps.length + weeksShown.length + Math.max(alertsN, 1) + Math.max(jobsN, 1) + 20;
  const needCols = F3.CHART_COL + F3.EMP_COLS + 6;
  if (sh.getMaxRows() < needRows) sh.insertRowsAfter(sh.getMaxRows(), needRows - sh.getMaxRows());
  if (sh.getMaxColumns() < needCols) sh.insertColumnsAfter(sh.getMaxColumns(), needCols - sh.getMaxColumns());

  // Toile de fond
  sh.setHiddenGridlines(true);
  sh.setTabColor(C.blue);
  sh.getRange(1, 1, sh.getMaxRows(), F3_JOB_COLS + 2)
    .setFontFamily(F3.FONT).setFontSize(10).setFontColor(C.text)
    .setVerticalAlignment('middle').setBackground('#FFFFFF');
  sh.setColumnWidth(1, 22);
  F3.WIDTHS.forEach((w, i) => sh.setColumnWidth(i + 2, w));
  sh.setColumnWidth(F3_JOB_COLS + 2, 22);

  F3_writeDataBlock_(sh, model);
  F3_detectFormulaSyntax_(sh);

  let row = 1;
  sh.setRowHeight(row, 14);
  row = F3_renderHeader_(sh, row + 1, model);
  const pos = { zone: zone };
  row = F3_renderViewBar_(sh, row, model, controls.view, zoneChoices, zone, pos);
  const view = F3_viewFor_(model, controls.view);
  pos.kpiRow = row + 1;
  row = F3_renderKpis_(sh, pos.kpiRow, view.model, view.label);
  pos.trendRow = row + 1;
  pos.trendRows = F3_trendRows_(model);
  row = F3_renderTrends_(sh, pos.trendRow, model, view, pos.trendRows);
  pos.trendEnd = row;
  row = F3_renderRanking_(sh, row + 1, model, controls, pos);
  pos.rankN = model.emps.length;
  PropertiesService.getDocumentProperties().setProperty('F3_POS', JSON.stringify(pos));
  row = F3_renderWeeks_(sh, row + 1, model, weeksShown);
  row = F3_renderZones_(sh, row + 1, full);
  row = F3_renderAlerts_(sh, row + 1, model, alertsN);
  row = F3_renderExplorer_(sh, row + 1, model, saved);

  // Masque tout ce qui est à droite de la marge V.
  sh.hideColumns(F3_JOB_COLS + 2, sh.getMaxColumns() - (F3_JOB_COLS + 1));
}

function F3_reset_(sh) {
  sh.getCharts().forEach(ch => sh.removeChart(ch));
  sh.getBandings().forEach(b => b.remove());
  sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(p => { try { p.remove(); } catch (e) {} });
  sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(p => { try { p.remove(); } catch (e) {} });
  sh.setFrozenRows(0);
  sh.setFrozenColumns(0);
  if (sh.getFilter()) sh.getFilter().remove();
  sh.showColumns(1, sh.getMaxColumns());
  const all = sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns());
  all.breakApart();
  all.clearDataValidations();
  all.clearNote();
  sh.clearConditionalFormatRules();
  sh.clear();
  sh.setRowHeights(1, sh.getMaxRows(), 21);
}

function F3_readFilters_(sh) {
  const out = { emp: 'Tous', from: '', to: '', q: '', alerts: false };
  const row = Number(PropertiesService.getDocumentProperties().getProperty('F3_FILTER_ROW'));
  if (!sh || !row || row > sh.getMaxRows()) return out;
  try {
    const v = sh.getRange(row, 1, 1, 20).getValues()[0];
    out.emp = v[2] || 'Tous';
    out.from = v[6] instanceof Date ? v[6] : '';
    out.to = v[9] instanceof Date ? v[9] : '';
    out.q = v[12] ? String(v[12]) : '';
    out.alerts = v[16] === true;
    out.zone = v[18] ? String(v[18]) : '';
  } catch (e) { /* on repart des valeurs par défaut */ }
  return out;
}

// ── Registre masqué (AA → AT) + séries des graphiques ─────────────────────────

// Colonnes des tableaux de jobs (05 Contrôle qualité, 06 Explorateur) et du registre masqué.
// « KM retour » et « Temps retour » (retour facturable) sont juste après « KM », avant « % route ».
const F3_DATA_HEADERS = ['Date', 'Jour', 'Sem.', 'Employé', 'OT', 'Départ', 'Arrivée', 'Fin',
  'Route', 'Sur site', 'Total', 'KM', 'KM retour', 'Temps retour', '% route', 'Alertes', 'Approuvé par', 'JobID', 'Zone', 'Entrepôt'];
const F3_JOB_COLS = F3_DATA_HEADERS.length;
// Position (0 = Date) de chaque colonne dans le registre : les formules de l’explorateur s’en servent.
const F3_REG = {
  date: 0, emp: 3, ot: 4, route: 8, total: 10, km: 11,
  alerts: F3_DATA_HEADERS.indexOf('Alertes'), par: F3_DATA_HEADERS.indexOf('Approuvé par'),
  id: F3_DATA_HEADERS.indexOf('JobID'), zone: F3_DATA_HEADERS.indexOf('Zone'),
};

/** Une ligne de tableau de jobs, dans l’ordre de F3_DATA_HEADERS (durées en fraction de jour). */
function F3_jobRow_(j, name) {
  return [
    j.serial,
    F3.JOURS[j.dow],
    'S' + j.week.no,
    name,
    j.ot,
    j.dep === null ? '' : j.dep / 1440,
    j.arr === null ? '' : j.arr / 1440,
    j.fin === null ? '' : j.fin / 1440,
    j.route / 1440,
    j.onsite / 1440,
    j.total / 1440,
    j.km,
    j.kmRet || 0,
    j.retMin ? j.retMin / 1440 : '',
    j.arrOk && j.total ? j.route / j.total : '',
    j.alerts.join(' · '),
    j.par,
    j.id,
    j.zone || '',
    j.wh || '',
  ];
}

function F3_writeDataBlock_(sh, model) {
  const col = F3.DATA_COL;
  const empName = new Map(model.emps.map(e => [e.key, e.name]));
  const rows = model.jobs.map(j => F3_jobRow_(j, empName.get(j.empKey)));
  sh.getRange(1, col, 1, F3_JOB_COLS).setValues([F3_DATA_HEADERS]);
  if (rows.length) sh.getRange(2, col, rows.length, F3_JOB_COLS).setValues(rows);

  model.dataRows = rows.length;
}

// ── Formules : syntaxe selon la langue du fichier ─────────────────────────────
// En français (virgule décimale), Google Sheets attend « ; » entre les arguments.
// On teste une formule témoin une fois par génération et on adapte toutes les autres.

let F3_SEMICOLON = false;

function F3_detectFormulaSyntax_(sh) {
  const probe = sh.getRange(1, F3.CHART_COL);
  probe.setFormula('=SUM(1,2)');
  SpreadsheetApp.flush();
  F3_SEMICOLON = probe.getValue() !== 3;
  probe.clearContent();
}

/** Écrit la formule (syntaxe anglaise, virgules) dans la syntaxe attendue par le fichier. */
function F3_fx_(formula) {
  if (!F3_SEMICOLON) return formula;
  let out = '', inQuote = false;
  for (const ch of formula) {
    if (ch === '"') inQuote = !inQuote;
    out += (!inQuote && ch === ',') ? ';' : ch;
  }
  return out;
}

// ── Blocs visuels ─────────────────────────────────────────────────────────────

function F3_band_(sh, row, n, width) {
  return sh.getRange(row, 2, n || 1, width || 16);
}

function F3_renderHeader_(sh, row, model) {
  const C = F3.C, k = model.kpi;
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const now = Utilities.formatDate(new Date(), tz, "dd/MM/yyyy 'à' HH:mm");
  const period = k.firstSerial === null ? 'Aucune donnée'
    : 'Du ' + F3_fmtSerial_(k.firstSerial) + ' au ' + F3_fmtSerial_(k.lastSerial);

  F3_band_(sh, row, 4).setBackground(C.navy);
  sh.setRowHeight(row, 16);
  sh.getRange(row + 1, 2, 1, 12).merge()
    .setValue('SPARKLOG  ·  Tableau de bord des heures approuvées')
    .setFontSize(20).setFontWeight('bold').setFontColor('#FFFFFF');
  sh.getRange(row + 1, 14, 1, 4).merge()
    .setValue('● À JOUR').setHorizontalAlignment('right')
    .setFontSize(9).setFontWeight('bold').setFontColor('#34D399');
  sh.setRowHeight(row + 1, 42);
  sh.getRange(row + 2, 2, 1, 16).merge()
    .setValue((model.zone ? 'Zone : ' + model.zone + '   ·   ' : '') + period + '   ·   ' + k.jobs + ' jobs   ·   ' + k.emps + ' employés   ·   Source : ' +
      F3.SOURCE + '   ·   Actualisé le ' + now)
    .setFontSize(10).setFontColor('#CBD5E1');
  sh.setRowHeight(row + 2, 24);
  sh.setRowHeight(row + 3, 14);
  return row + 4;
}

function F3_sectionTitle_(sh, row, num, title, hint) {
  const C = F3.C;
  sh.setRowHeight(row, 12);
  const r = row + 1;
  sh.getRange(r, 2, 1, 9).merge().setValue(num + '   ' + title.toUpperCase())
    .setFontSize(11).setFontWeight('bold').setFontColor(C.ink);
  sh.getRange(r, 11, 1, 7).merge().setValue(hint || '')
    .setHorizontalAlignment('right').setFontSize(9).setFontStyle('italic').setFontColor(C.muted);
  F3_band_(sh, r).setBorder(null, null, true, null, null, null, C.blue,
    SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  sh.setRowHeight(r, 30);
  sh.setRowHeight(r + 1, 8);
  return r + 2;
}

function F3_tableHeader_(sh, row, labels, spans) {
  const width = Math.max(16, labels.length);
  const C = F3.C;
  let col = 2;
  labels.forEach((label, i) => {
    const span = (spans && spans[i]) || 1;
    const rg = sh.getRange(row, col, 1, span);
    if (span > 1) rg.merge();
    rg.setValue(label);
    col += span;
  });
  F3_band_(sh, row, 1, width).setBackground(C.head).setFontSize(8).setFontWeight('bold')
    .setFontColor(C.muted).setWrap(true).setHorizontalAlignment('center')
    .setBorder(true, null, true, null, null, null, C.line, SpreadsheetApp.BorderStyle.SOLID);
  sh.setRowHeight(row, 34);
}

function F3_bodyRows_(sh, row, n, width) {
  width = width || 16;
  const C = F3.C;
  if (n <= 0) return;
  const rg = F3_band_(sh, row, n, width);
  rg.setFontSize(10).setHorizontalAlignment('center')
    .setBorder(null, null, true, null, null, true, C.line, SpreadsheetApp.BorderStyle.SOLID);
  const bg = [];
  for (let i = 0; i < n; i++) bg.push(new Array(width).fill(i % 2 ? C.panel : '#FFFFFF'));
  rg.setBackgrounds(bg);
  sh.setRowHeights(row, n, 26);
}

// 01 — Indicateurs clés (2 rangées de 6 cartes)
function F3_renderKpis_(sh, row, model, viewLabel) {
  const C = F3.C, k = model.kpi;
  row = F3_sectionTitle_(sh, row, '01', 'Indicateurs clés — ' + (viewLabel || F3_VIEW_ALL),
    'Ratios calculés sur Départ → Arrivée (route) et Arrivée → Fin (terrain)');
  const groups = [[2, 3], [5, 2], [7, 4], [11, 3], [14, 3], [17, 1]];
  const cards = [
    [
      ['Heures totales', k.totalMin / 1440, F3_FMT.dur, k.personDays + ' jours-personne', C.blue],
      ['Jobs approuvés', k.jobs, F3_FMT.int, k.emps > 1 ? k.emps + ' employés actifs' : 'vue individuelle', C.blue],
      ['KM parcourus', k.km, F3_FMT.km, Math.round(k.kmPerJob) + ' km / job en moyenne', C.blue],
      ['Moyenne / job', k.avgJob / 1440, F3_FMT.dur, 'de Départ à Fin', C.violet],
      ['H / jour', k.avgDay / 1440, F3_FMT.dur, k.emps > 1 ? 'par employé' : 'par jour travaillé', C.violet],
      ['Période', k.firstSerial === null ? '—' : F3_fmtSerial_(k.firstSerial), '@',
        k.lastSerial === null ? '' : 'au ' + F3_fmtSerial_(k.lastSerial), C.violet],
    ],
    [
      ['Temps de route', k.routePct, F3_FMT.pct1, 'du temps total', C.amber],
      ['% chez le client', 1 - k.routePct, F3_FMT.pct1, 'du temps des jobs (le reste = route)', C.green],
      ['Heures > 8 h / jour', k.otMin / 1440, F3_FMT.dur, 'estimation — la paie fait foi', C.amber],
      ['Jobs / jour', k.personDays ? k.jobs / k.personDays : 0, '0.0', k.emps > 1 ? 'par employé' : 'par jour travaillé', C.teal],
      ['Alertes', k.alerts, F3_FMT.int, k.critical + ' critique(s)', k.alerts ? C.red : C.green],
      ['Qualité des données', k.jobs ? 1 - k.alerts / k.jobs : 1, F3_FMT.pct1,
        'jobs sans anomalie' + (model.skipped ? ' · ' + model.skipped + ' ligne(s) ignorée(s)' : ''),
        k.alerts ? C.amber : C.green],
    ],
  ];

  cards.forEach(line => {
    line.forEach((card, i) => {
      const g = groups[i];
      const label = sh.getRange(row, g[0], 1, g[1]);
      const value = sh.getRange(row + 1, g[0], 1, g[1]);
      const cap = sh.getRange(row + 2, g[0], 1, g[1]);
      [label, value, cap].forEach(r => { if (g[1] > 1) r.merge(); });
      label.setValue(card[0].toUpperCase()).setFontSize(8).setFontWeight('bold').setFontColor(C.muted);
      value.setValue(card[1]).setNumberFormat(card[2]).setFontSize(card[2] === '@' ? 14 : 22)
        .setFontWeight('bold').setFontColor(C.ink);
      cap.setValue(card[3]).setFontSize(9).setFontColor(C.muted);
      const box = sh.getRange(row, g[0], 3, g[1]);
      box.setBackground(C.panel).setHorizontalAlignment('center')
        .setBorder(true, true, true, true, null, null, '#FFFFFF', SpreadsheetApp.BorderStyle.SOLID_THICK);
      label.setBorder(true, null, null, null, null, null, card[4], SpreadsheetApp.BorderStyle.SOLID_THICK);
      value.setFontColor(card[4] === C.red ? C.red : C.ink);
    });
    sh.setRowHeight(row, 28);
    sh.setRowHeight(row + 1, 42);
    sh.setRowHeight(row + 2, 24);
    sh.setRowHeight(row + 3, 10);
    row += 4;
  });
  return row;
}

// 02 — Graphiques
const F3_VIEW_ALL = 'Tous les employés';

/** Barre « VUE » : choix de l’employé pour les sections 01 et 02, et de la ZONE pour tout l’onglet. */
function F3_renderViewBar_(sh, row, model, current, zoneChoices, zone, pos) {
  const C = F3.C;
  const r = row + 1;
  const names = [F3_VIEW_ALL].concat(model.emps.map(e => e.name).sort((a, b) => a.localeCompare(b)));
  sh.getRange(r, 2).setValue('VUE').setHorizontalAlignment('right')
    .setFontSize(9).setFontWeight('bold').setFontColor(C.muted);
  const input = sh.getRange(r, 3, 1, 3).merge();
  input.setBackground(C.blueSoft).setFontWeight('bold').setFontColor(C.ink).setFontSize(11)
    .setHorizontalAlignment('left')
    .setBorder(true, true, true, true, null, null, C.blueLine, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  sh.getRange(r, 3).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(names, true).setAllowInvalid(false).build())
    .setValue(names.indexOf(current) !== -1 ? current : F3_VIEW_ALL);
  // ZONE : la zone EN VIGUEUR le jour de chaque job (colonne « Zone » de Data).
  const zc = F3_ZONE_COL;
  sh.getRange(r, zc - 1).setValue('ZONE').setHorizontalAlignment('right')
    .setFontSize(9).setFontWeight('bold').setFontColor(C.muted);
  sh.getRange(r, zc, 1, 3).merge()
    .setBackground(C.blueSoft).setFontWeight('bold').setFontColor(C.ink).setFontSize(11)
    .setHorizontalAlignment('left')
    .setBorder(true, true, true, true, null, null, C.blueLine, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  sh.getRange(r, zc).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(zoneChoices, true).setAllowInvalid(false).build())
    .setValue(zone);
  sh.getRange(r, zc + 3, 1, 18 - (zc + 3)).merge()
    .setValue('← Employé : sections 01 et 02. Zone : tout l’onglet (sauf 04B).')
    .setFontSize(9).setFontStyle('italic').setFontColor(C.muted);
  sh.setRowHeight(row, 10);
  sh.setRowHeight(r, 34);
  pos.viewRow = r;
  pos.zoneCol = zc;
  return r + 1;
}

// Sélecteur de ZONE du haut (colonne H, à côté de la VUE).
const F3_ZONE_COL = 8;
const F3_ZONE_ALL = 'Toutes les zones';

/** Choix du sélecteur : toutes, chaque zone de Data, puis « Sans zone » s’il y a des jobs sans zone. */
function F3_zoneChoices_(model) {
  const list = [F3_ZONE_ALL].concat(F3_zoneNames_(model));
  if (model.jobs.some(j => !j.zone)) list.push(F3_NO_ZONE);
  return list;
}

/** Modèle limité à une zone (« Sans zone » = jobs sans zone) ; toutes les zones = le modèle complet. */
function F3_zoneModel_(full, zone) {
  if (!zone || zone === F3_ZONE_ALL) return full;
  const keep = zone === F3_NO_ZONE ? (r => !r.zone) : (r => r.zone === zone);
  const sub = F3_buildModel_(full.rows.filter(keep), full.skipped);
  sub.zone = zone;
  return sub;
}

/** Modèle de la vue : toute l’équipe, ou un sous-modèle limité à un employé. */
function F3_viewFor_(model, selection) {
  const emp = model.emps.find(e => e.name === selection);
  if (!emp) return { key: null, label: F3_VIEW_ALL, model: model };
  const sub = F3_buildModel_(model.rows.filter(r => r.empKey === emp.key), 0);
  return { key: emp.key, label: emp.name, model: sub };
}

function F3_trendRows_(model) {
  return Math.max(7, Math.min(model.emps.length, 15), Math.min(model.weeks.length, F3.MAX_WEEKS));
}

/** Efface un bloc de lignes B → Q et remet le style de base. */
function F3_clearBlock_(sh, row, n) {
  if (n <= 0) return;
  const rg = sh.getRange(row, 1, n, 18);
  rg.breakApart();
  rg.clearDataValidations();
  rg.clear();
  rg.setFontFamily(F3.FONT).setFontSize(10).setFontColor(F3.C.text)
    .setVerticalAlignment('middle').setBackground('#FFFFFF');
}

/** Retire les règles de mise en forme conditionnelle qui commencent dans ces lignes. */
function F3_dropRules_(sh, r0, r1) {
  const keep = sh.getConditionalFormatRules().filter(rule =>
    !rule.getRanges().some(rg => rg.getRow() >= r0 && rg.getRow() < r1));
  sh.setConditionalFormatRules(keep);
}

/** Barre dessinée en texte : segments colorés + reste en gris clair. */
function F3_bar_(parts, max, slots) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const filled = max > 0 ? Math.min(slots, Math.round(slots * total / max)) : 0;
  const b = SpreadsheetApp.newRichTextValue().setText('█'.repeat(slots));
  let at = 0;
  parts.forEach((p, i) => {
    let len = total > 0 ? Math.round(filled * p.value / total) : 0;
    if (i === parts.length - 1) len = filled - at;
    if (p.value > 0 && len === 0 && at < filled) len = 1;
    len = Math.max(0, Math.min(len, filled - at));
    if (len > 0) {
      b.setTextStyle(at, at + len, SpreadsheetApp.newTextStyle().setForegroundColor(p.color).build());
      at += len;
    }
  });
  if (at < slots) {
    b.setTextStyle(at, slots, SpreadsheetApp.newTextStyle().setForegroundColor(F3.C.line).build());
  }
  return b.build();
}

// 02 — Tendances (barres dans les cellules : s’affichent partout, sans graphique Google)
function F3_renderTrends_(sh, row, model, view, nRows) {
  const C = F3.C;
  row = F3_sectionTitle_(sh, row, '02', 'Tendances — ' + view.label,
    'Barres : bleu = sur site · orange = route');
  const vm = view.model;

  // Panneau gauche : heures par employé (équipe) ou par jour de semaine (employé)
  let leftTitle, left;
  if (!view.key) {
    leftTitle = 'Heures par employé';
    left = model.emps.slice(0, nRows).map(e => ({
      label: e.name, parts: [{ value: e.total - e.route, color: C.blue }, { value: e.route, color: '#F59E0B' }],
      total: e.total, value: F3_fmtHM_(e.total) + '  ·  ' + e.jobs + ' jobs',
    }));
  } else {
    leftTitle = 'Heures par jour de semaine';
    const byDay = [0, 1, 2, 3, 4, 5, 6].map(d => ({ total: 0, route: 0, days: new Set() }));
    vm.jobs.forEach(j => {
      const b = byDay[j.dow];
      b.total += j.total; b.route += j.arrOk ? j.route : 0; b.days.add(j.dateKey);
    });
    const names = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
    left = byDay.map((b, d) => ({
      label: names[d], parts: [{ value: b.total - b.route, color: C.blue }, { value: b.route, color: '#F59E0B' }],
      total: b.total, value: b.total ? F3_fmtHM_(b.total) + '  ·  ' + b.days.size + ' j' : '—',
    }));
  }

  // Panneau droit : heures par semaine CCQ (équipe ou employé)
  const weeks = vm.weeks.slice(-Math.min(F3.MAX_WEEKS, nRows));
  const right = weeks.map(w => ({
    label: 'S' + w.week.no + ' · ' + F3_fmtSerial_(w.week.startSerial).replace(/ \d{4}$/, ''),
    parts: [{ value: w.total - w.route, color: C.blue }, { value: w.route, color: '#F59E0B' }],
    total: w.total,
    value: F3_fmtHM_(w.total) + '  ·  ' + (w.total ? Math.round(100 * w.route / w.total) : 0) + ' % route',
  }));

  // Titres des panneaux
  const titleRow = row;
  sh.getRange(titleRow, 2, 1, 8).merge().setValue(leftTitle.toUpperCase());
  sh.getRange(titleRow, 10, 1, 8).merge().setValue('Heures par semaine CCQ'.toUpperCase());
  F3_band_(sh, titleRow).setFontSize(8).setFontWeight('bold').setFontColor(C.muted)
    .setBorder(null, null, true, null, null, null, C.line, SpreadsheetApp.BorderStyle.SOLID);
  sh.setRowHeight(titleRow, 26);
  row++;

  const n = nRows;
  const LEFT_SLOTS = 26, RIGHT_SLOTS = 30;
  const blank = SpreadsheetApp.newRichTextValue().setText('').build();
  const leftMax = Math.max.apply(null, left.map(x => x.total).concat([1]));
  const rightMax = Math.max.apply(null, right.map(x => x.total).concat([1]));
  const vals = [], lBars = [], rBars = [];
  for (let i = 0; i < n; i++) {
    const l = left[i], r = right[i];
    vals.push([l ? l.label : '', '', '', '', '', '', l ? l.value : '', '',
               r ? r.label : '', '', '', '', '', '', r ? r.value : '', '']);
    lBars.push([l ? F3_bar_(l.parts, leftMax, LEFT_SLOTS) : blank]);
    rBars.push([r ? F3_bar_(r.parts, rightMax, RIGHT_SLOTS) : blank]);
  }
  sh.getRange(row, 2, n, 16).setValues(vals);
  [[2, 3], [5, 3], [8, 2], [10, 2], [12, 4], [16, 2]].forEach(g => sh.getRange(row, g[0], n, g[1]).mergeAcross());
  sh.getRange(row, 5, n, 1).setRichTextValues(lBars);
  sh.getRange(row, 12, n, 1).setRichTextValues(rBars);
  sh.getRange(row, 5, n, 1).setFontSize(9).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  sh.getRange(row, 12, n, 1).setFontSize(9).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  sh.getRange(row, 2, n, 1).setFontWeight('bold').setFontColor(C.ink);
  sh.getRange(row, 10, n, 1).setFontWeight('bold').setFontColor(C.ink);
  sh.getRange(row, 8, n, 1).setFontColor(C.muted).setFontSize(9);
  sh.getRange(row, 16, n, 1).setFontColor(C.muted).setFontSize(9);
  if (!right.length) {
    sh.getRange(row, 10).setValue('Aucune semaine').setFontColor(C.muted).setFontStyle('italic');
  }
  sh.setRowHeights(row, n, 22);
  return row + n;
}
// 03 — Classement des employés
const F3_SORTS = [
  { label: 'Heures', col: 8, f: e => e.total },
  { label: 'Jobs', col: 6, f: e => e.jobs },
  { label: 'Jours', col: 7, f: e => e.dayCount },
  { label: 'H / jour', col: 9, f: e => e.dayCount ? e.total / e.dayCount : 0 },
  { label: 'H / job', col: 10, f: e => e.jobs ? e.total / e.jobs : 0 },
  { label: 'KM', col: 11, f: e => e.km },
  { label: 'KM / job', col: 12, f: e => e.jobs ? e.km / e.jobs : 0 },
  { label: '% route', col: 13, f: e => e.routePct },
  { label: '% chez le client', col: 14, f: e => e.routeBase ? 1 - e.routePct : 0 },
  { label: 'H > 8 h/j (est.)', col: 15, f: e => e.otMin },
  { label: 'Part %', col: 16, f: e => e.total },
  { label: 'Part des heures', col: 17, f: e => e.total },
  { label: 'Nom', col: 3, f: e => e.name },
];
const F3_DIRS = ['Décroissant ▼', 'Croissant ▲'];

function F3_readControls_(sh) {
  const out = { view: F3_VIEW_ALL, zone: F3_ZONE_ALL, by: 'Heures', dir: F3_DIRS[0] };
  const pos = F3_positions_();
  if (!sh || !pos) return out;
  try {
    const v = sh.getRange(pos.viewRow, 3).getValue();
    const z = pos.zoneCol ? sh.getRange(pos.viewRow, pos.zoneCol).getValue() : '';
    if (z) out.zone = String(z);
    const by = sh.getRange(pos.sortRow, 3).getValue();
    const dir = sh.getRange(pos.sortRow, 8).getValue();
    if (v) out.view = String(v);
    if (F3_SORTS.some(x => x.label === by)) out.by = by;
    if (F3_DIRS.indexOf(dir) !== -1) out.dir = dir;
  } catch (e) { /* valeurs par défaut */ }
  return out;
}

// 03 — Classement des employés (triable)
function F3_renderRanking_(sh, row, model, controls, pos) {
  const C = F3.C;
  row = F3_sectionTitle_(sh, row, '03', 'Classement des employés',
    'Choisissez la colonne et l’ordre : le classement se met à jour');
  const r = row;
  const input = (col, span, list, value) => {
    const rg = sh.getRange(r, col, 1, span);
    if (span > 1) rg.merge();
    rg.setBackground(C.blueSoft).setFontWeight('bold').setFontColor(C.ink).setHorizontalAlignment('left')
      .setBorder(true, true, true, true, null, null, C.blueLine, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    sh.getRange(r, col).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(list, true).setAllowInvalid(false).build()).setValue(value);
  };
  sh.getRange(r, 2).setValue('TRIER PAR').setHorizontalAlignment('right')
    .setFontSize(9).setFontWeight('bold').setFontColor(C.muted);
  input(3, 3, F3_SORTS.map(x => x.label), controls.by);
  sh.getRange(r, 7).setValue('ORDRE').setHorizontalAlignment('right')
    .setFontSize(9).setFontWeight('bold').setFontColor(C.muted);
  input(8, 3, F3_DIRS, controls.dir);
  sh.setRowHeight(r, 32);
  sh.setRowHeight(r + 1, 8);
  pos.sortRow = r;
  pos.rankRow = r + 2;
  pos.rankEnd = F3_renderRankingTable_(sh, pos.rankRow, model, { by: controls.by, dir: controls.dir });
  return pos.rankEnd;
}

function F3_renderRankingTable_(sh, row, model, sort) {
  const C = F3.C;
  const spec = F3_SORTS.find(x => x.label === sort.by) || F3_SORTS[0];
  const asc = sort.dir === F3_DIRS[1];
  const headers = ['Rang', 'Employé', 'Jobs', 'Jours', 'Heures', 'H / jour', 'H / job', 'KM', 'KM / job',
    '% route', '% chez le client', 'H > 8 h/j (est.)', 'Part %', 'Part des heures'];
  F3_tableHeader_(sh, row, headers, [1, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  const hc = sh.getRange(row, spec.col);
  hc.setValue(hc.getValue() + (asc ? ' ▲' : ' ▼')).setFontColor(C.blue);
  row++;
  const n = model.emps.length;
  if (!n) return F3_emptyRow_(sh, row, 'Aucun employé dans ' + F3.SOURCE + '.');

  const emps = model.emps.slice().sort((a, b) => {
    const va = spec.f(a), vb = spec.f(b);
    const cmp = typeof va === 'string' ? va.localeCompare(vb) : va - vb;
    return (asc ? cmp : -cmp) || b.total - a.total || a.name.localeCompare(b.name);
  });
  F3_bodyRows_(sh, row, n);
  const totalAll = model.kpi.totalMin || 1;
  const maxTotal = Math.max.apply(null, emps.map(e => e.total)) || 1;
  const medals = ['🥇', '🥈', '🥉'];
  const values = emps.map((e, i) => [
    medals[i] || String(i + 1),
    e.name, '', '',
    e.jobs,
    e.dayCount,
    e.total / 1440,
    e.dayCount ? e.total / e.dayCount / 1440 : 0,
    e.jobs ? e.total / e.jobs / 1440 : 0,
    e.km,
    e.jobs ? e.km / e.jobs : 0,
    e.routePct,
    e.routeBase ? 1 - e.routePct : '',
    e.otMin / 1440,
    e.total / totalAll,
    '',
  ]);
  sh.getRange(row, 2, n, 16).setValues(values);
  sh.getRange(row, 3, n, 3).mergeAcross();
  sh.getRange(row, 3, n, 1).setHorizontalAlignment('left').setFontWeight('bold').setFontColor(C.ink);
  sh.getRange(row, 2, n, 1).setFontSize(13);
  sh.getRange(row, 8, n, 3).setNumberFormat(F3_FMT.dur);
  sh.getRange(row, 11, n, 1).setNumberFormat(F3_FMT.int);
  sh.getRange(row, 12, n, 1).setNumberFormat('0.0');
  sh.getRange(row, 13, n, 2).setNumberFormat(F3_FMT.pct);
  sh.getRange(row, 15, n, 1).setNumberFormat(F3_FMT.dur);
  sh.getRange(row, 16, n, 1).setNumberFormat(F3_FMT.pct1);
  sh.getRange(row, spec.col, n, 1).setFontWeight('bold').setFontColor(C.blue);
  sh.getRange(row, 17, n, 1).setRichTextValues(emps.map(e => [F3_bar_([{ value: e.total, color: C.blue }], maxTotal, 20)]))
    .setHorizontalAlignment('left').setFontSize(9);

  // % chez le client : dégradé ; H > 8 h : ambre si > 0
  const rules = sh.getConditionalFormatRules();
  rules.push(SpreadsheetApp.newConditionalFormatRule()
    .setRanges([sh.getRange(row, 14, n, 1)])
    .setGradientMinpoint('#FEF3C7').setGradientMaxpoint('#A7F3D0').build());
  rules.push(SpreadsheetApp.newConditionalFormatRule()
    .setRanges([sh.getRange(row, 15, n, 1)]).whenNumberGreaterThan(0)
    .setFontColor(C.amber).setBold(true).build());
  sh.setConditionalFormatRules(rules);

  // Ligne de total
  const t = row + n;
  const k = model.kpi;
  sh.getRange(t, 2, 1, 16).setValues([[
    '', 'TOTAL ÉQUIPE', '', '', k.jobs, k.personDays, k.totalMin / 1440, k.avgDay / 1440,
    k.avgJob / 1440, k.km, k.kmPerJob, k.routePct, 1 - k.routePct, k.otMin / 1440, 1, '']]);
  sh.getRange(t, 3, 1, 3).merge();
  F3_band_(sh, t).setBackground(C.navy2).setFontColor('#FFFFFF').setFontWeight('bold')
    .setHorizontalAlignment('center');
  sh.getRange(t, 3).setHorizontalAlignment('left');
  sh.getRange(t, 8, 1, 3).setNumberFormat(F3_FMT.dur);
  sh.getRange(t, 11).setNumberFormat(F3_FMT.int);
  sh.getRange(t, 12).setNumberFormat('0.0');
  sh.getRange(t, 13, 1, 2).setNumberFormat(F3_FMT.pct);
  sh.getRange(t, 15).setNumberFormat(F3_FMT.dur);
  sh.getRange(t, 16).setNumberFormat(F3_FMT.pct);
  sh.setRowHeight(t, 28);
  return t + 1;
}
// 04 — Semaines CCQ (carte de chaleur)
function F3_renderWeeks_(sh, row, model, weeksShown) {
  const C = F3.C;
  row = F3_sectionTitle_(sh, row, '04', 'Semaines CCQ',
    'Dimanche → samedi · rouge = plus de 40 h pour un employé');
  const shown = model.emps.slice(0, F3.EMP_COLS);
  const labels = ['Semaine CCQ', 'Jobs', 'Total équipe'];
  for (let i = 0; i < F3.EMP_COLS; i++) labels.push(shown[i] ? F3_shortName_(shown[i].name) : '');
  labels.push('Δ vs préc.');
  F3_tableHeader_(sh, row, labels, [2, 1, 1].concat(new Array(F3.EMP_COLS).fill(1), [1]));
  row++;
  const n = weeksShown.length;
  if (!n) return F3_emptyRow_(sh, row, 'Aucune semaine à afficher.');
  F3_bodyRows_(sh, row, n);
  const values = weeksShown.map(w => {
    const line = [w.week.label, '', w.jobs, w.total / 1440];
    for (let i = 0; i < F3.EMP_COLS; i++) {
      const min = shown[i] ? (w.byEmp.get(shown[i].key) || 0) : 0;
      line.push(min ? min / 1440 : '');
    }
    line.push(w.delta === null ? '—' : w.delta);
    return line;
  });
  sh.getRange(row, 2, n, 16).setValues(values);
  sh.getRange(row, 2, n, 2).mergeAcross();
  sh.getRange(row, 2, n, 1).setHorizontalAlignment('left').setFontWeight('bold').setFontColor(C.ink)
    .setFontSize(9);
  sh.getRange(row, 5, n, 12).setNumberFormat(F3_FMT.dur);
  sh.getRange(row, 5, n, 1).setFontWeight('bold');
  sh.getRange(row, 17, n, 1).setNumberFormat('+0%;-0%;0%').setFontColor(C.muted);

  const heat = sh.getRange(row, 6, n, F3.EMP_COLS);
  const rules = sh.getConditionalFormatRules();
  rules.push(SpreadsheetApp.newConditionalFormatRule().setRanges([heat])
    .whenNumberGreaterThan(F3.WEEKLY_LIMIT_MIN / 1440)
    .setBackground('#FECACA').setFontColor(C.red).setBold(true).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().setRanges([heat])
    .setGradientMinpointWithValue('#FFFFFF', SpreadsheetApp.InterpolationType.NUMBER, '0')
    .setGradientMaxpointWithValue('#60A5FA', SpreadsheetApp.InterpolationType.NUMBER,
      String(F3.WEEKLY_LIMIT_MIN / 1440))
    .build());
  sh.setConditionalFormatRules(rules);
  if (model.emps.length > F3.EMP_COLS) {
    sh.getRange(row + n, 2, 1, 16).merge()
      .setValue('+ ' + (model.emps.length - F3.EMP_COLS) + ' employé(s) non affiché(s) — voir le classement.')
      .setFontSize(9).setFontColor(C.muted).setFontStyle('italic');
    return row + n + 1;
  }
  return row + n;
}

// Zones présentes dans Data (la zone EN VIGUEUR le jour de chaque job), par ordre alphabétique.
const F3_NO_ZONE = 'Sans zone';
function F3_zoneNames_(model) {
  const names = new Set();
  model.jobs.forEach(j => { if (j.zone) names.add(j.zone); });
  return Array.from(names).sort((a, b) => a.localeCompare(b));
}

// 04B — Par zone : les zones se comparent entre elles (un entrepôt peut servir plusieurs zones, une zone plusieurs entrepôts).
function F3_renderZones_(sh, row, model) {
  const C = F3.C;
  row = F3_sectionTitle_(sh, row, '04B', 'Statistiques par zone',
    'Zone et entrepôt en vigueur le jour de chaque job (figés par date)');
  const groups = new Map();
  model.jobs.forEach(j => {
    const key = j.zone || F3_NO_ZONE;
    if (!groups.has(key)) groups.set(key, { zone: key, whs: new Set(), emps: new Set(), jobs: 0, total: 0, km: 0, route: 0, routeBase: 0, alerts: 0 });
    const g = groups.get(key);
    if (j.wh) g.whs.add(j.wh);
    g.emps.add(j.empKey);
    g.jobs++; g.total += j.total; g.km += j.km; if (j.alerts.length) g.alerts++;
    if (j.arrOk) { g.route += j.route; g.routeBase += j.total; }
  });
  const list = Array.from(groups.values()).sort((a, b) =>
    (a.zone === F3_NO_ZONE) - (b.zone === F3_NO_ZONE) || b.total - a.total || a.zone.localeCompare(b.zone));
  F3_tableHeader_(sh, row, ['Zone', 'Entrepôt(s)', 'Employés', 'Jobs', 'Heures', 'H / job', 'KM', 'KM / job', '% route', 'Alertes', 'Part %'],
    [4, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  row++;
  const n = list.length;
  if (!n) return F3_emptyRow_(sh, row, 'Aucune donnée.');
  F3_bodyRows_(sh, row, n);
  const all = model.kpi.totalMin || 1;
  sh.getRange(row, 2, n, 16).setValues(list.map(g => [
    g.zone, '', '', '',
    Array.from(g.whs).sort().join(', '), '', '',
    g.emps.size, g.jobs, g.total / 1440, g.jobs ? g.total / g.jobs / 1440 : 0,
    g.km, g.jobs ? g.km / g.jobs : 0, g.routeBase ? g.route / g.routeBase : '', g.alerts, g.total / all]));
  sh.getRange(row, 2, n, 4).mergeAcross();
  sh.getRange(row, 6, n, 3).mergeAcross();
  sh.getRange(row, 2, n, 1).setHorizontalAlignment('left').setFontWeight('bold').setFontColor(C.ink);
  sh.getRange(row, 6, n, 1).setHorizontalAlignment('left').setFontSize(9).setFontColor(C.muted).setWrap(true);
  sh.getRange(row, 11, n, 2).setNumberFormat(F3_FMT.dur);
  sh.getRange(row, 13, n, 1).setNumberFormat(F3_FMT.int);
  sh.getRange(row, 14, n, 1).setNumberFormat('0.0');
  sh.getRange(row, 15, n, 1).setNumberFormat(F3_FMT.pct);
  sh.getRange(row, 17, n, 1).setNumberFormat(F3_FMT.pct1);
  return row + n;
}

// OT de client = un numéro d’au moins 3 chiffres (« 265962 », « OT-265962 »).
function F3_isClientOt_(ot) {
  return /\d{3,}/.test(String(ot == null ? '' : ot));
}

// 05 — Contrôle qualité
function F3_renderAlerts_(sh, row, model, n) {
  const C = F3.C, k = model.kpi;
  row = F3_sectionTitle_(sh, row, '05', 'Contrôle qualité',
    k.alerts + ' job(s) à vérifier · ' + k.critical + ' critique(s)' +
    (model.alertJobs.length > n ? ' · ' + n + ' premiers affichés' : ''));
  F3_tableHeader_(sh, row, F3_DATA_HEADERS);
  row++;
  if (!n) return F3_emptyRow_(sh, row, '✅  Aucune anomalie détectée — toutes les entrées sont cohérentes.', C.green);
  F3_bodyRows_(sh, row, n, F3_JOB_COLS);
  const empName = new Map(model.emps.map(e => [e.key, e.name]));
  const list = model.alertJobs.slice(0, n);
  sh.getRange(row, 2, n, F3_JOB_COLS).setValues(list.map(j => F3_jobRow_(j, empName.get(j.empKey))));
  F3_formatJobColumns_(sh, row, n);
  const colors = list.map(j => [j.sev === 3 ? C.red : j.sev === 2 ? C.amber : '#A16207']);
  sh.getRange(row, 2 + F3_REG.alerts, n, 1).setFontColors(colors).setFontWeight('bold');
  return row + n;
}

function F3_formatJobColumns_(sh, row, n) {
  const C = F3.C;
  sh.getRange(row, 2, n, 1).setNumberFormat(F3_FMT.date);
  sh.getRange(row, 3, n, 2).setFontColor(C.muted);
  sh.getRange(row, 5, n, 1).setHorizontalAlignment('left').setFontWeight('bold').setFontColor(C.ink);
  sh.getRange(row, 6, n, 1).setFontWeight('bold').setFontColor(C.blue);
  sh.getRange(row, 7, n, 3).setNumberFormat(F3_FMT.time);
  sh.getRange(row, 10, n, 3).setNumberFormat(F3_FMT.dur);
  sh.getRange(row, 12, n, 1).setFontWeight('bold');
  sh.getRange(row, 13, n, 2).setNumberFormat(F3_FMT.int);               // KM · KM retour
  sh.getRange(row, 14, n, 1).setFontWeight('bold');
  sh.getRange(row, 15, n, 1).setNumberFormat(F3_FMT.dur).setFontWeight('bold');   // Temps retour
  sh.getRange(row, 16, n, 1).setNumberFormat(F3_FMT.pct);                // % route
  sh.getRange(row, 17, n, 1).setHorizontalAlignment('left').setFontSize(9).setWrap(true);   // Alertes
  sh.getRange(row, 18, n, 1).setFontColor(C.muted).setFontSize(9);
  sh.getRange(row, 19, n, 1).setFontColor(C.faint).setFontSize(8).setHorizontalAlignment('left')
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  sh.getRange(row, 20, n, 2).setHorizontalAlignment('left').setFontSize(9).setFontColor(C.muted);
}

function F3_emptyRow_(sh, row, text, color) {
  sh.getRange(row, 2, 1, 16).merge().setValue(text).setHorizontalAlignment('center')
    .setFontColor(color || F3.C.muted).setFontStyle('italic').setBackground(F3.C.panel);
  sh.setRowHeight(row, 34);
  return row + 1;
}

// 06 — Explorateur (recherche + filtres dynamiques)
function F3_renderExplorer_(sh, row, model, saved) {
  const C = F3.C;
  row = F3_sectionTitle_(sh, row, '06', 'Explorateur de jobs',
    'Modifiez les champs bleus — les résultats se mettent à jour instantanément');
  const f = row;
  PropertiesService.getDocumentProperties().setProperty('F3_FILTER_ROW', String(f));

  const label = (col, text) => sh.getRange(f, col).setValue(text).setHorizontalAlignment('right')
    .setFontSize(9).setFontWeight('bold').setFontColor(C.muted);
  const input = (col, span) => {
    const rg = sh.getRange(f, col, 1, span);
    if (span > 1) rg.merge();
    rg.setBackground(C.blueSoft).setFontWeight('bold').setFontColor(C.ink).setHorizontalAlignment('left')
      .setBorder(true, true, true, true, null, null, C.blueLine, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    return sh.getRange(f, col);
  };
  label(2, 'EMPLOYÉ');
  const names = ['Tous'].concat(model.emps.map(e => e.name).sort((a, b) => a.localeCompare(b)));
  input(3, 3).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(names, true).setAllowInvalid(false).build())
    .setValue(names.indexOf(saved.emp) !== -1 ? saved.emp : 'Tous');
  label(6, 'DU');
  input(7, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireDate()
    .setAllowInvalid(false).setHelpText('Date de début (vide = sans limite)').build())
    .setNumberFormat(F3_FMT.date).setValue(saved.from || '');
  label(9, 'AU');
  input(10, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireDate()
    .setAllowInvalid(false).setHelpText('Date de fin (vide = sans limite)').build())
    .setNumberFormat(F3_FMT.date).setValue(saved.to || '');
  label(12, 'RECHERCHE');
  input(13, 2).setValue(saved.q || '')
    .setNote('Cherche dans : OT, employé, alertes, approbateur et JobID (ex. 1875, outils, Vitesse).');
  sh.getRange(f, 15, 1, 2).merge();
  label(15, 'ALERTES SEUL.');
  sh.getRange(f, 17).insertCheckboxes().setValue(saved.alerts === true).setHorizontalAlignment('center');
  // Filtre de zone de l’explorateur (colonnes R-T : la zone EN VIGUEUR le jour de chaque job).
  label(18, 'ZONE');
  const zoneChoices = ['Toutes'].concat(F3_zoneNames_(model));
  input(19, 2).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(zoneChoices, true).setAllowInvalid(false).build())
    .setValue(zoneChoices.indexOf(saved.zone) !== -1 ? saved.zone : 'Toutes');
  sh.setRowHeight(f, 32);

  // Conditions partagées par les résultats et le résumé
  const n = Math.max(model.dataRows, 1);
  const col = i => {
    const letter = F3_colLetter_(F3.DATA_COL + i);
    return '$' + letter + '$2:$' + letter + '$' + (n + 1);
  };
  const emp = '$C$' + f, from = '$G$' + f, to = '$J$' + f, q = '$M$' + f, only = '$Q$' + f, zoneSel = '$S$' + f;
  const R = F3_REG;
  const conds = [
    '((' + emp + '="")+(' + emp + '="Tous")+(' + col(R.emp) + '=' + emp + '))',
    '((' + from + '="")+(' + col(R.date) + '>=' + from + '))',
    '((' + to + '="")+(' + col(R.date) + '<=' + to + '))',
    '((' + q + '="")+ISNUMBER(SEARCH(' + q + ',' + col(R.ot) + '&" "&' + col(R.emp) + '&" "&' + col(R.alerts) +
      '&" "&' + col(R.par) + '&" "&' + col(R.id) + ')))',
    '(NOT(' + only + ')+(' + col(R.alerts) + '<>""))',
    '((' + zoneSel + '="")+(' + zoneSel + '="Toutes")+(' + col(R.zone) + '=' + zoneSel + '))',
  ].join(',');
  const block = '$' + F3_colLetter_(F3.DATA_COL) + '$2:$' + F3_colLetter_(F3.DATA_COL + F3_JOB_COLS - 1) + '$' + (n + 1);
  const sumOf = i => 'SUM(FILTER(' + col(i) + ',' + conds + '))';

  // Résumé dynamique
  const s = f + 1;
  sh.setRowHeight(s, 8);
  const chips = [
    [2, 2, '=IFERROR(ROWS(FILTER(' + col(R.id) + ',' + conds + ')),0)', '0" job(s)"'],
    [4, 2, '=IFERROR(' + sumOf(R.total) + ',0)', '[h]"h"mm" au total"'],
    [6, 3, '=IFERROR(' + sumOf(R.total) + '/ROWS(FILTER(' + col(R.id) + ',' + conds + ')),0)', '[h]"h"mm" / job"'],
    [9, 2, '=IFERROR(' + sumOf(R.km) + ',0)', '#,##0" km"'],
    [11, 3, '=IFERROR(' + sumOf(R.route) + '/' + sumOf(R.total) + ',0)', '0%" de route"'],
    [14, 1, '=IFERROR(COUNTUNIQUE(FILTER(' + col(R.emp) + ',' + conds + ')),0)', '0" empl."'],
    [15, 3, '=IFERROR(SUMPRODUCT(--(LEN(FILTER(' + col(R.alerts) + ',' + conds + '))>0)),0)', '0" alerte(s)"'],
  ];
  chips.forEach(ch => {
    const rg = sh.getRange(s + 1, ch[0], 1, ch[1]);
    if (ch[1] > 1) rg.merge();
    rg.setFormula(F3_fx_(ch[2])).setNumberFormat(ch[3]).setHorizontalAlignment('center')
      .setFontWeight('bold').setFontSize(11).setFontColor(C.ink).setBackground(C.head)
      .setBorder(true, true, true, true, null, null, '#FFFFFF', SpreadsheetApp.BorderStyle.SOLID_THICK);
  });
  sh.setRowHeight(s + 1, 34);
  sh.setRowHeight(s + 2, 8);

  const h = s + 3;
  F3_tableHeader_(sh, h, F3_DATA_HEADERS);
  const r0 = h + 1;
  const rows = Math.max(model.dataRows, 1);
  F3_bodyRows_(sh, r0, rows, F3_JOB_COLS);
  F3_formatJobColumns_(sh, r0, rows);
  sh.getRange(r0, 2).setFormula(F3_fx_('=IFERROR(SORT(FILTER(' + block + ',' + conds + '),1,0,6,1),' +
    '"Aucun job ne correspond aux filtres.")'));

  const alertCol = sh.getRange(r0, 2 + F3_REG.alerts, rows, 1);
  const rules = sh.getConditionalFormatRules();
  rules.push(SpreadsheetApp.newConditionalFormatRule().setRanges([alertCol])
    .whenTextContains('🔴').setFontColor(C.red).setBold(true).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().setRanges([alertCol])
    .whenTextContains('🟠').setFontColor(C.amber).setBold(true).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().setRanges([alertCol])
    .whenTextContains('🟡').setFontColor('#A16207').build());
  sh.setConditionalFormatRules(rules);

  const end = r0 + rows;
  sh.getRange(end + 1, 2, 1, 16).merge()
    .setValue('Sparklog · Onglet Stats généré automatiquement à partir de « ' + F3.SOURCE +
      ' » (lecture seule). Ne modifiez que les champs bleus de l’explorateur.')
    .setFontSize(8).setFontColor(C.faint).setHorizontalAlignment('center');
  return end + 2;
}

function F3_colLetter_(col) {
  let s = '';
  while (col > 0) {
    const m = (col - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    col = Math.floor((col - 1) / 26);
  }
  return s;
}

// ═════════════════════════════════════════════════════════════════════════════
// Onglets hebdomadaires « SemXX » (semaine CCQ dimanche → samedi)
// ═════════════════════════════════════════════════════════════════════════════

const F3_WEEK_WIDTHS = [90, 50, 190, 85, 62, 62, 62, 68, 62, 62, 60, 115, 100, 210, 110, 110];
const F3_WEEK_HEADERS = ['Date', 'Jour', 'Employé', 'OT', 'Départ', 'Arrivée', 'Fin', 'Heures',
  'Route', 'Sur site', 'KM', 'Approuvé par', 'Approuvé le', 'Courriel', 'Téléphone', 'JobID'];

/**
 * Crée / met à jour un onglet par semaine CCQ présente dans l’onglet Data.
 * Seuls les onglets dont le contenu a changé sont régénérés (empreinte par semaine).
 * Onglet nommé « Sem42 » ; une semaine d’une autre année CCQ que la plus ancienne
 * reçoit un suffixe (« Sem42 (2027) ») pour ne jamais écraser une autre année.
 */
function F3_syncWeekTabs_(ss, model, force) {
  const props = PropertiesService.getDocumentProperties();
  let tracked = {};
  try { tracked = JSON.parse(props.getProperty('F3_WEEK_TABS') || '{}'); } catch (e) { tracked = {}; }

  const byWeek = new Map();
  model.jobs.forEach(j => {
    if (!byWeek.has(j.week.key)) byWeek.set(j.week.key, { week: j.week, jobs: [] });
    byWeek.get(j.week.key).jobs.push(j);
  });
  const weeks = Array.from(byWeek.values()).sort((a, b) => a.week.startSerial - b.week.startSerial);
  if (!weeks.length) return;
  const baseYear = Math.min.apply(null, weeks.map(w => w.week.year));
  const empName = new Map(model.emps.map(e => [e.key, e.name]));
  const active = ss.getActiveSheet();
  const next = {};
  let moved = false;

  weeks.forEach(w => {
    const name = 'Sem' + w.week.no + (w.week.year === baseYear ? '' : ' (' + w.week.year + ')');
    const payload = w.jobs.map(j => [j.id, j.serial, empName.get(j.empKey), j.ot, j.dep, j.arr, j.fin,
      j.km, j.par, j.le, j.email, j.tel]);
    payload.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const hash = F3_fingerprint_(payload);
    next[name] = hash;
    let sh = ss.getSheetByName(name);
    if (sh && !force && tracked[name] === hash) return;
    if (!sh) { sh = ss.insertSheet(name, ss.getSheets().length); moved = true; }
    F3_renderWeekTab_(sh, w, empName);
  });

  // Onglets de semaine devenus vides (jobs retirés de Data) : seulement ceux créés ici.
  Object.keys(tracked).forEach(name => {
    if (next[name]) return;
    const sh = ss.getSheetByName(name);
    if (sh && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });

  // Ordre chronologique, juste après l’onglet Stats.
  if (moved || force) {
    const anchor = ss.getSheetByName(F3.TARGET);
    let pos = anchor ? anchor.getIndex() + 1 : ss.getSheets().length;
    weeks.forEach(w => {
      const name = 'Sem' + w.week.no + (w.week.year === baseYear ? '' : ' (' + w.week.year + ')');
      const sh = ss.getSheetByName(name);
      if (!sh) return;
      if (sh.getIndex() !== pos) { ss.setActiveSheet(sh); ss.moveActiveSheet(pos); }
      pos++;
    });
    if (active) ss.setActiveSheet(active);
  }
  props.setProperty('F3_WEEK_TABS', JSON.stringify(next));
}

function F3_renderWeekTab_(sh, w, empName) {
  const C = F3.C;
  F3_reset_(sh);
  const jobs = w.jobs.slice().sort((a, b) =>
    empName.get(a.empKey).localeCompare(empName.get(b.empKey)) || a.serial - b.serial ||
    (a.dep === null ? 0 : a.dep) - (b.dep === null ? 0 : b.dep));

  // Agrégats par employé et par jour (dimanche = 0 … samedi = 6)
  const emps = new Map();
  jobs.forEach(j => {
    if (!emps.has(j.empKey)) emps.set(j.empKey, { name: empName.get(j.empKey), days: [0, 0, 0, 0, 0, 0, 0],
      jobs: 0, km: 0, total: 0, route: 0, routeBase: 0 });
    const e = emps.get(j.empKey);
    e.days[j.dow] += j.total; e.jobs++; e.km += j.km; e.total += j.total;
    if (j.arrOk) { e.route += j.route; e.routeBase += j.total; }
  });
  const empList = Array.from(emps.values()).sort((a, b) => a.name.localeCompare(b.name));
  const totalMin = jobs.reduce((s, j) => s + j.total, 0);
  const totalKm = jobs.reduce((s, j) => s + j.km, 0);

  const needRows = 30 + empList.length + jobs.length;
  if (sh.getMaxRows() < needRows) sh.insertRowsAfter(sh.getMaxRows(), needRows - sh.getMaxRows());
  if (sh.getMaxColumns() < 18) sh.insertColumnsAfter(sh.getMaxColumns(), 18 - sh.getMaxColumns());
  sh.setHiddenGridlines(true);
  sh.setTabColor(C.teal);
  sh.getRange(1, 1, sh.getMaxRows(), 18).setFontFamily(F3.FONT).setFontSize(10)
    .setFontColor(C.text).setVerticalAlignment('middle').setBackground('#FFFFFF');
  sh.setColumnWidth(1, 22);
  F3_WEEK_WIDTHS.forEach((px, i) => sh.setColumnWidth(i + 2, px));
  sh.setColumnWidth(18, 22);
  if (sh.getMaxColumns() > 18) sh.hideColumns(19, sh.getMaxColumns() - 18);

  // En-tête
  const endSerial = w.week.startSerial + 6;
  let row = 1;
  sh.setRowHeight(row, 14);
  row++;
  F3_band_(sh, row, 4).setBackground(C.navy);
  sh.setRowHeight(row, 14);
  sh.getRange(row + 1, 2, 1, 12).merge().setValue('SEMAINE CCQ ' + w.week.no + '  ·  ' + w.week.year)
    .setFontSize(20).setFontWeight('bold').setFontColor('#FFFFFF');
  sh.getRange(row + 1, 14, 1, 4).merge().setValue('SPARKLOG').setHorizontalAlignment('right')
    .setFontSize(10).setFontWeight('bold').setFontColor('#34D399');
  sh.setRowHeight(row + 1, 40);
  sh.getRange(row + 2, 2, 1, 16).merge()
    .setValue('Dimanche ' + F3_fmtSerial_(w.week.startSerial) + '  →  samedi ' + F3_fmtSerial_(endSerial) +
      '   ·   ' + jobs.length + ' jobs   ·   ' + F3_fmtHM_(totalMin) + '   ·   ' +
      Math.round(totalKm) + ' km   ·   ' + empList.length + ' employé(s)')
    .setFontSize(10).setFontColor('#CBD5E1');
  sh.setRowHeight(row + 2, 24);
  sh.setRowHeight(row + 3, 12);
  row += 4;

  // Résumé par employé et par jour
  row = F3_sectionTitle_(sh, row, '01', 'Résumé par employé',
    'Heures de Départ à Fin · orange = plus de 8 h dans la journée · rouge = plus de 40 h');
  const dayLabels = [];
  for (let d = 0; d < 7; d++) {
    const dt = new Date(Date.UTC(1899, 11, 30) + (w.week.startSerial + d) * 86400000);
    dayLabels.push(F3.JOURS[d] + ' ' + dt.getUTCDate());
  }
  F3_tableHeader_(sh, row, ['Employé'].concat(dayLabels, ['Total', 'H > 8 h/j', 'KM', 'Jobs', 'Statut']),
    [3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2]);
  row++;
  const n = empList.length;
  F3_bodyRows_(sh, row, n);
  sh.getRange(row, 2, n, 16).setValues(empList.map(e => {
    const over = e.days.reduce((s, m) => s + Math.max(0, m - F3.DAILY_REGULAR_MIN), 0);
    return [e.name, '', ''].concat(e.days.map(m => m ? m / 1440 : ''),
      [e.total / 1440, over ? over / 1440 : '', e.km, e.jobs,
       e.total > F3.WEEKLY_LIMIT_MIN ? '⚠ Plus de 40 h' : '✓ OK', '']);
  }));
  sh.getRange(row, 2, n, 3).mergeAcross();
  sh.getRange(row, 16, n, 2).mergeAcross();
  sh.getRange(row, 2, n, 1).setHorizontalAlignment('left').setFontWeight('bold').setFontColor(C.ink);
  sh.getRange(row, 5, n, 9).setNumberFormat(F3_FMT.dur);
  sh.getRange(row, 12, n, 1).setFontWeight('bold');
  sh.getRange(row, 14, n, 1).setNumberFormat(F3_FMT.int);
  const rules = [];
  rules.push(SpreadsheetApp.newConditionalFormatRule().setRanges([sh.getRange(row, 5, n, 7)])
    .whenNumberGreaterThan(F3.DAILY_REGULAR_MIN / 1440).setBackground(C.amberSoft)
    .setFontColor(C.amber).setBold(true).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().setRanges([sh.getRange(row, 12, n, 1)])
    .whenNumberGreaterThan(F3.WEEKLY_LIMIT_MIN / 1440).setBackground('#FECACA')
    .setFontColor(C.red).setBold(true).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().setRanges([sh.getRange(row, 13, n, 1)])
    .whenNumberGreaterThan(0).setFontColor(C.amber).setBold(true).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().setRanges([sh.getRange(row, 16, n, 1)])
    .whenTextContains('⚠').setFontColor(C.red).setBold(true).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().setRanges([sh.getRange(row, 16, n, 1)])
    .whenTextContains('✓').setFontColor(C.green).build());

  // Total équipe
  const t = row + n;
  const dayTotals = [0, 0, 0, 0, 0, 0, 0];
  empList.forEach(e => e.days.forEach((m, d) => { dayTotals[d] += m; }));
  const overAll = empList.reduce((s, e) =>
    s + e.days.reduce((x, m) => x + Math.max(0, m - F3.DAILY_REGULAR_MIN), 0), 0);
  sh.getRange(t, 2, 1, 16).setValues([['TOTAL ÉQUIPE', '', ''].concat(
    dayTotals.map(m => m ? m / 1440 : ''), [totalMin / 1440, overAll ? overAll / 1440 : '', totalKm,
    jobs.length, '', ''])]);
  sh.getRange(t, 2, 1, 3).merge();
  sh.getRange(t, 16, 1, 2).merge();
  F3_band_(sh, t).setBackground(C.navy2).setFontColor('#FFFFFF').setFontWeight('bold')
    .setHorizontalAlignment('center');
  sh.getRange(t, 2).setHorizontalAlignment('left');
  sh.getRange(t, 5, 1, 9).setNumberFormat(F3_FMT.dur);
  sh.getRange(t, 14).setNumberFormat(F3_FMT.int);
  sh.setRowHeight(t, 28);
  row = t + 1;

  // Détail des jobs (tableau filtrable, prêt à exporter)
  row = F3_sectionTitle_(sh, row, '02', 'Détail des jobs',
    'Trié par employé, date et heure de départ · filtres dans l’en-tête');
  F3_tableHeader_(sh, row, F3_WEEK_HEADERS);
  const h = row;
  row++;
  const m = jobs.length;
  F3_bodyRows_(sh, row, m);
  sh.getRange(row, 5, m, 1).setNumberFormat('@');   // OT et téléphone restent du texte
  sh.getRange(row, 16, m, 1).setNumberFormat('@');
  sh.getRange(row, 2, m, 16).setValues(jobs.map(j => [
    j.serial, F3.JOURS[j.dow], empName.get(j.empKey), j.ot,
    j.dep === null ? '' : j.dep / 1440, j.arr === null ? '' : j.arr / 1440, j.fin === null ? '' : j.fin / 1440,
    j.total / 1440, j.route / 1440, j.onsite / 1440, j.km, j.par, j.le, j.email, j.tel, j.id]));
  // Couleur alternée par employé (pas par ligne) pour lire les groupes d’un coup d’œil
  let shade = false;
  const bg = jobs.map((j, i) => {
    if (i > 0 && jobs[i - 1].empKey !== j.empKey) shade = !shade;
    return new Array(16).fill(shade ? C.panel : '#FFFFFF');
  });
  sh.getRange(row, 2, m, 16).setBackgrounds(bg);
  sh.getRange(row, 2, m, 1).setNumberFormat(F3_FMT.date);
  sh.getRange(row, 3, m, 1).setFontColor(C.muted);
  sh.getRange(row, 4, m, 1).setHorizontalAlignment('left').setFontWeight('bold').setFontColor(C.ink);
  sh.getRange(row, 5, m, 1).setFontWeight('bold').setFontColor(C.blue);
  sh.getRange(row, 6, m, 3).setNumberFormat(F3_FMT.time);
  sh.getRange(row, 9, m, 3).setNumberFormat(F3_FMT.dur);
  sh.getRange(row, 9, m, 1).setFontWeight('bold');
  sh.getRange(row, 12, m, 1).setNumberFormat(F3_FMT.int);
  sh.getRange(row, 13, m, 5).setFontColor(C.muted).setFontSize(9);
  sh.getRange(row, 17, m, 1).setFontColor(C.faint).setFontSize(8)
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  sh.setConditionalFormatRules(rules);
  sh.getRange(h, 2, m + 1, 16).createFilter();

  sh.getRange(row + m + 1, 2, 1, 16).merge()
    .setValue('Sparklog · Onglet généré automatiquement à partir de « ' + F3.SOURCE +
      ' ». Corrigez les données dans ' + F3.SOURCE + ' : cet onglet est recréé à chaque changement.')
    .setFontSize(8).setFontColor(C.faint).setHorizontalAlignment('center');
}

// Export pour les tests Node (ignoré par Apps Script).
if (typeof module !== 'undefined') {
  module.exports = { F3, F3_parseRows_, F3_buildModel_, F3_ccqWeek_, F3_render_, F3_colLetter_,
    F3_titleCase_, F3_shortName_, F3_fmtHM_ };
}
