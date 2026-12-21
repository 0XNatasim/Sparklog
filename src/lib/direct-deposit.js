// Direct-deposit file of a pay week: Payments Canada Standard 005 (« ACP 005 »), 1 464-character records
// A (header) · C (credits, up to six 240-character segments each) · Z (trailer). Pure: the caller gives the
// employer's settings, the file creation number and the employees' accounts (export_deposit_accounts, 0192).
//
// Read in (2026-12-21):
//   · Payments Canada, Standard 005 (amendment 23): positions of A / C / Z, numeric fields right-justified and
//     zero-filled, alphanumeric fields space-filled, unused segments blank, dates « 0yyddd » (year, day of year).
//   · Banque Nationale, « Dépôts directs » guide: same layout, destination « 00610 », operation code 200 = « Dépôt
//     liste de paye », item trace number all zeros, stored transaction type « 000 », cross-reference mandatory.
//   · Desjardins, data-transmission checklist: Standard 005, processing centre 81510, 10-digit organization number.
//   · RBC, CPA005 credit layout: 10-digit client number (6 + 4), processing centre Montréal 00310, trailer filler
//     zero-filled from position 69, routing line « $$AAPDCPA1464[PROD[NL$$ » before the file (web transfer).
//   · BMO and TD: no layout found in their own documents → the processing centre is entered from the bank's
//     enrolment letter. Every bank asks for a test file before the first real one.

/** @typedef {{ key: string, label: string, dataCentre: string, routingLine?: string, trailerZeroFill?: boolean, source: string }} BankProfile */

/** @type {Record<string, BankProfile>} */
export const DEPOSIT_BANKS = {
  desjardins: { key: "desjardins", label: "Desjardins", dataCentre: "81510", source: "Desjardins, aide-mémoire de transmission des données" },
  bnc: { key: "bnc", label: "Banque Nationale", dataCentre: "00610", source: "Banque Nationale, guide Dépôts directs" },
  rbc: { key: "rbc", label: "RBC Banque Royale", dataCentre: "00310", routingLine: "$$AAPDCPA1464[PROD[NL$$", trailerZeroFill: true, source: "RBC, CPA005 credit file layout (centre de Montréal)" },
  td: { key: "td", label: "TD", dataCentre: "", source: "aucun document TD trouvé : centre de traitement à demander à la TD" },
  bmo: { key: "bmo", label: "BMO", dataCentre: "", source: "aucun document BMO trouvé : centre de traitement à demander à BMO" },
};

export const PAYROLL_TRANSACTION_CODE = "200"; // « Dépôt liste de paye » (Banque Nationale guide; Standard 007 codes)
const RECORD_LENGTH = 1464;
const SEGMENTS_PER_RECORD = 6;

// Banks read plain ASCII: accents removed, anything else outside printable ASCII replaced by a space.
export function asciiText(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, " ");
}
const alpha = (value, len) => asciiText(value).slice(0, len).padEnd(len, " ");
const num = (value, len) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length > len) throw new Error(`deposit_field_too_long:${len}`);
  return digits.padStart(len, "0");
};

// « 0yyddd »: 0, the last two digits of the year, the day of the year (001–366).
export function cpaDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) throw new Error("deposit_bad_date");
  const y = Number(m[1]);
  const day = Math.round((Date.UTC(y, Number(m[2]) - 1, Number(m[3])) - Date.UTC(y, 0, 1)) / 86400000) + 1;
  return `0${m[1].slice(2)}${String(day).padStart(3, "0")}`;
}

// 0 + 3-digit institution + 5-digit transit (Standard 005 C-07 / C-16).
export function institutionId(institution, transit) {
  return `0${num(institution, 3)}${num(transit, 5)}`;
}

// Checks before building: what is missing in the employer's settings (keys for the screen).
export function depositSettingsProblems(settings = {}) {
  const problems = [];
  if (!DEPOSIT_BANKS[settings.bank]) problems.push("bank");
  if (!/^[0-9A-Za-z]{1,10}$/.test(String(settings.originatorId || "").trim())) problems.push("originator");
  if (!/^[0-9]{5}$/.test(String(settings.dataCentre || ""))) problems.push("dataCentre");
  if (!String(settings.shortName || "").trim()) problems.push("shortName");
  if (!/^[0-9]{3}$/.test(String(settings.returnInstitution || "")) || !/^[0-9]{5}$/.test(String(settings.returnTransit || "")) || !/^[0-9]{1,12}$/.test(String(settings.returnAccount || ""))) problems.push("returnAccount");
  return problems;
}

/**
 * Build the file. `items` = [{ name, reference, amount (dollars), institution, transit, account }].
 * Returns { text, count, totalCents, lines } — `text` uses CRLF between records.
 */
export function buildDepositFile({ settings, fileNumber, creationDate, payDate, longName, items }) {
  const problems = depositSettingsProblems(settings);
  if (problems.length) throw new Error(`deposit_settings:${problems.join(",")}`);
  const bank = DEPOSIT_BANKS[settings.bank];
  const credits = (items || []).map((it) => ({ ...it, cents: Math.round(Number(it.amount) * 100) })).filter((it) => it.cents > 0);
  if (!credits.length) throw new Error("deposit_no_credit");
  const originator = alpha(String(settings.originatorId).trim(), 10);
  const fcn = num(fileNumber, 4);
  const control = `${originator}${fcn}`;
  const fundsDate = cpaDate(payDate);
  const returnId = institutionId(settings.returnInstitution, settings.returnTransit);

  const header = [
    "A", num(1, 9), control, cpaDate(creationDate), num(settings.dataCentre, 5),
    alpha("", 20), "CAD", alpha("", RECORD_LENGTH - 58),
  ].join("");

  const segment = (it) => [
    PAYROLL_TRANSACTION_CODE,
    num(it.cents, 10),
    fundsDate,
    institutionId(it.institution, it.transit),
    alpha(String(it.account).replace(/\D/g, ""), 12),
    num(0, 22),
    "000",
    alpha(settings.shortName, 15),
    alpha(it.name, 30),
    alpha(longName || settings.shortName, 30),
    originator,
    alpha(it.reference, 19),
    returnId,
    alpha(String(settings.returnAccount).replace(/\D/g, ""), 12),
    alpha("", 15),
    alpha("", 22),
    alpha("", 2),
    num(0, 11),
  ].join("");

  const records = [header];
  for (let i = 0; i < credits.length; i += SEGMENTS_PER_RECORD) {
    const segs = credits.slice(i, i + SEGMENTS_PER_RECORD).map(segment).join("");
    records.push(`C${num(records.length + 1, 9)}${control}${segs.padEnd(RECORD_LENGTH - 24, " ")}`);
  }
  const totalCents = credits.reduce((sum, it) => sum + it.cents, 0);
  const tail = `${num(0, 14)}${num(0, 8)}${num(totalCents, 14)}${num(credits.length, 8)}${num(0, 44)}`;
  records.push(`Z${num(records.length + 1, 9)}${control}${tail}${(bank.trailerZeroFill ? "0" : " ").repeat(RECORD_LENGTH - 112)}`);

  for (const r of records) if (r.length !== RECORD_LENGTH) throw new Error(`deposit_record_length:${r.length}`);
  const lines = bank.routingLine ? [bank.routingLine, ...records] : records;
  return { text: `${lines.join("\r\n")}\r\n`, count: credits.length, totalCents, lines };
}

// payroll_employer_settings row (0192) → the settings buildDepositFile reads.
export function depositSettingsFromRow(row) {
  return {
    bank: row?.deposit_bank || "",
    originatorId: (row?.deposit_originator_id || "").trim(),
    dataCentre: (row?.deposit_data_centre || "").trim(),
    shortName: (row?.deposit_short_name || "").trim(),
    returnInstitution: (row?.deposit_return_institution || "").trim(),
    returnTransit: (row?.deposit_return_transit || "").trim(),
    returnAccount: (row?.deposit_return_account || "").trim(),
  };
}

// Amount deposited for a talon: its « Paie nette » (net pay + non-taxable reimbursements). A kept talon's printed
// figure wins over a recalculation.
export function depositAmount(keptTalon, computedNet) {
  const printed = keptTalon?.header?.paieNette;
  if (printed != null && printed !== "") {
    const v = Number(String(printed).replace(/[$,\s]/g, ""));
    if (Number.isFinite(v)) return Math.round(v * 100) / 100;
  }
  return Math.round((Number(computedNet) || 0) * 100) / 100;
}
