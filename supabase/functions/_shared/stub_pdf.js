// The talon as a real PDF file (the email attachment), in the same layout as the printed one (Dynacom « chèque avec
// deux talons »: the stub, the deposit advice, the stub again — src/lib/legacy-talon-render.js, which reads its cell
// formats from here so the two never disagree). Runs in the Edge Function send_pay_stubs and in the browser (« Voir le
// PDF »): plain JS, no import — the caller passes the pdf-lib module.

// Fixed employer on every talon.
export const EMPLOYER = "Messier Connexion inc.";
// The employer's CCQ number, printed as « CCQ # » on every stub like Dynacom's (not an employee's number: those
// are no longer collected since V2.4.192, the CCQ report goes by the SIN).
export const EMPLOYER_CCQ_NUMBER = "9477";

// payroll_employer_settings row → the employer block printed on the talon (deposit advice + « RBQ # »), migration
// 0191. Kept in the database, not here: the repository is public.
export function stubEmployerFromSettings(row) {
  const lines = String(row?.stub_address || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return { name: EMPLOYER, addressLines: lines, phone: (row?.stub_phone || "").trim(), rbq: (row?.rbq_number || "").trim() };
}

const blank = (v) => v == null || v === "";
const two = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
export const stubMoney = (v) => (blank(v) ? "" : `$${Number(v).toLocaleString("en-CA", two)}`);
export const stubNum2 = (v) => (blank(v) ? "" : Number(v).toLocaleString("en-CA", two));
export const stubNum4 = (v) => (blank(v) ? "" : Number(v).toFixed(4));
// Hours as 8h45, never decimal (same as formatHM in src/lib/time.js).
export const stubHours = (v) => {
  if (blank(v)) return "";
  const minutes = Math.max(0, Math.round((Number(v) || 0) * 60));
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
};
export const isHoursRow = (row) => row.key === "hoursYtd" || /heures/i.test(row.description || "");

// Transactions line → [description, unité, taux, montant]; Sommaire line → [description, période, cumulatif].
export const transactionCells = (r) => [
  r.description || "",
  blank(r.unite) ? "" : /km|véhicule/i.test(r.description || "") ? stubNum2(r.unite) : stubHours(r.unite),
  stubNum4(r.taux),
  stubMoney(r.montant),
];
export const sommaireCells = (r) => {
  const f = isHoursRow(r) ? stubHours : stubNum2;
  return [r.description || "", f(r.periode), f(r.cumulatif)];
};

// The four header lines: [label, value] pairs.
export function headerFields(h, employer = {}) {
  const dollars = (v) => (v ? `$${v}` : "");
  return [
    [["Employé", h.employeeNumber], ["Nom", h.name], ["Date", h.date], ["No. réf.", h.ref]],
    [["Occupation", "Électricien"], ["Province", "Québec"], ["Période de paie", `${h.periodStart || "—"} au ${h.periodEnd || "—"}`], ["Semaine", h.week]],
    [["Gains", dollars(h.gains)], ["Retenues", dollars(h.retenues)], ["Paie nette", dollars(h.paieNette)], ["CCQ #", h.ccqNumber || EMPLOYER_CCQ_NUMBER]],
    [["Gains imposables - Fédéral", dollars(h.imposableFederal)], ["Gains imposables - Provincial", dollars(h.imposableProvincial)], ["RBQ #", h.rbq || employer.rbq]],
  ].map((line) => line.map(([k, v]) => [k, v || "—"]));
}

// French short month as on the employer's cheque date (« 10-déc-2026 », « 7-janv-2027 »).
const MONTHS_FR = ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"];
export function chequeDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${Number(m[3])}-${MONTHS_FR[Number(m[2]) - 1]}-${m[1]}` : "";
}

const PAGE = { width: 612, height: 792, margin: 28 };
const WIDTH = PAGE.width - 2 * PAGE.margin;
const TEXT = 7.6;
const ROW = 9.6;
const WRAP = 8;

// `talon` = { header, transactions[], sommaire[] } as kept in the ledger; `employer` = stubEmployerFromSettings.
// `note` = a line at the bottom (the test email). Returns the PDF bytes.
export async function buildStubPdf({ PDFDocument, StandardFonts, rgb }, talon, employer = {}, { note = "" } = {}) {
  const doc = await PDFDocument.create();
  const h = talon.header || {};
  doc.setTitle(`Talon de paie ${h.ref || h.periodEnd || ""}`.trim());
  doc.setAuthor(employer.name || EMPLOYER);
  doc.setLanguage("fr-CA");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(StandardFonts.HelveticaBoldOblique);
  const black = rgb(0, 0, 0);
  const known = new Set(regular.getCharacterSet());
  // The standard fonts only hold Western characters: anything else loses its accent, else becomes « ? ».
  const clean = (value) => [...String(value ?? "").replace(/[\u00a0\u202f\s]/g, " ")].map((c) => {
    if (known.has(c.codePointAt(0))) return c;
    const plain = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return plain && [...plain].every((p) => known.has(p.codePointAt(0))) ? plain : "?";
  }).join("");

  let page = doc.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - PAGE.margin; // top of the next block

  // Text at `x` (left edge, or right edge with align "right"), shrunk to stay within `max` points.
  function put(value, x, baseline, { font = regular, size = TEXT, max = Infinity, align = "left" } = {}) {
    const s = clean(value);
    if (!s) return 0;
    let used = size;
    const natural = font.widthOfTextAtSize(s, size);
    if (natural > max) used = (size * max) / natural;
    const w = Math.min(natural, max);
    page.drawText(s, { x: align === "right" ? x - w : x, y: baseline, size: used, font, color: black });
    return w;
  }
  const rule = (x1, x2, at) => page.drawLine({ start: { x: x1, y: at }, end: { x: x2, y: at }, thickness: 0.6, color: black });

  // A long description takes a second line instead of tiny letters.
  function lines(value, max) {
    const out = [""];
    for (const word of clean(value).split(" ")) {
      const next = out.at(-1) ? `${out.at(-1)} ${word}` : word;
      if (out.at(-1) && regular.widthOfTextAtSize(next, TEXT) > max * 1.06) out.push(word);
      else out[out.length - 1] = next;
    }
    return out;
  }
  const left = PAGE.margin;
  const right = left + WIDTH;
  const w1 = WIDTH * 0.36;
  const x2 = left + w1 + 10;
  const w2 = WIDTH - w1 - 10;
  const half = w2 / 2;
  const group = (x, w) => [["Description", x, w - 82, false], ["Période", x + w - 40, 38, true], ["Cumulatif", x + w, 38, true]];
  const txHeads = [["Description", left, w1 - 107, false], ["Unité", left + w1 - 73, 32, true], ["Taux", left + w1 - 39, 32, true], ["Montant", left + w1, 37, true]];
  const somHeads = [...group(x2, half - 4), ...group(x2 + half + 4, half - 4)];
  // Each row = its cells as lists of lines.
  const layout = (rows, heads) => rows.map((cells) => cells.map((cell, c) => (heads[c][3] ? [cell] : lines(cell, heads[c][2]))));
  const som = (talon.sommaire || []).map(sommaireCells);
  const pairs = [];
  for (let i = 0; i < som.length; i += 2) pairs.push([...som[i], ...(som[i + 1] || ["", "", ""])]);
  const txRows = layout((talon.transactions || []).map(transactionCells), txHeads);
  const somRows = layout(pairs, somHeads);
  const rowHeight = (cells) => ROW + (Math.max(...cells.map((c) => c.length)) - 1) * WRAP;
  const height = (rows) => rows.reduce((sum, cells) => sum + rowHeight(cells), 0);
  const stubHeight = 14 + 4 * 11 + 6 + 22 + Math.max(height(txRows), height(somRows)) + 8;

  function table({ x, width, title, heads, rows, top }) {
    // `heads` = [label, right edge (or left edge for a description), max width, isNumber]
    const mid = italic.widthOfTextAtSize(title, 8.5);
    put(title, x + (width - mid) / 2, top - 8, { font: italic, size: 8.5 });
    for (const [label, at, max, num] of heads) put(label, at, top - 18, { size: 7.2, max, align: num ? "right" : "left" });
    rule(x, x + width, top - 21);
    let at = top - 29.5;
    for (const cells of rows) {
      cells.forEach((cell, c) => {
        const [, x0, max, num] = heads[c];
        cell.forEach((part, i) => put(part, x0, at - i * WRAP, { max, align: num ? "right" : "left" }));
      });
      at -= rowHeight(cells);
    }
  }

  function stub() {
    if (y - stubHeight < PAGE.margin) { page = doc.addPage([PAGE.width, PAGE.height]); y = PAGE.height - PAGE.margin; }
    put(employer.name || EMPLOYER, left, y - 9, { size: 9 });
    put(h.ref, right, y - 9, { size: 9, align: "right" });
    let line = y - 22;
    for (const fields of headerFields(h, employer)) {
      const shares = fields.length === 4 ? [1.1, 1.5, 1.7, 1] : [2.1, 2.1, 1];
      const total = shares.reduce((a, b) => a + b, 0);
      let x = left;
      fields.forEach(([k, v], i) => {
        const w = (WIDTH * shares[i]) / total;
        const used = put(k, x, line, { font: bold, size: 7.8 });
        rule(x, x + used, line - 1.2);
        put(v, x + used + 4, line, { size: 7.8, max: w - used - 8 });
        x += w;
      });
      line -= 11;
    }
    const top = line + 5;
    table({ x: left, width: w1, title: "Transactions", top, rows: txRows, heads: txHeads });
    table({ x: x2, width: w2, title: "Sommaire", top, rows: somRows, heads: somHeads });
    y -= stubHeight;
  }

  // The middle part (deposit advice): employer's address, « NON-NÉGOCIABLE », the date and the employee.
  function advice() {
    const address = [employer.name || EMPLOYER, ...(employer.addressLines || [])];
    if (employer.phone) address.push(`Tél.: ${employer.phone}`);
    const who = [h.name, ...(h.addressLines || [])].filter(Boolean);
    const needed = 24 + address.length * 11 + 60 + who.length * 11 + 24;
    if (y - needed < PAGE.margin) { page = doc.addPage([PAGE.width, PAGE.height]); y = PAGE.height - PAGE.margin; }
    const from = left + 24;
    const to = right - 24;
    let at = y - 24;
    put(h.ref, to, at, { size: 9, align: "right" });
    for (const l of address) { put(l, from, at, { size: 9, max: 300 }); at -= 11; }
    put(`${"*".repeat(53)} NON-NÉGOCIABLE DOLLARS`, from + 36, at - 6, { size: 9 });
    put(chequeDate(h.date), to - 110, at - 30, { size: 9, align: "right" });
    put("******** $", to - 24, at - 30, { size: 9, align: "right" });
    at -= 50;
    for (const l of who) { put(l, from, at, { size: 9, max: 300 }); at -= 11; }
    put(h.ref, to, at - 8, { size: 9, align: "right" });
    y -= needed;
  }

  stub();
  advice();
  stub();
  if (note) put(note, PAGE.margin, 16, { size: 8, max: WIDTH });
  return doc.save();
}
