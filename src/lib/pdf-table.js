// Minimal PDF writer for a table (no dependency, like xlsx-write.js): one title, header rows repeated on every page,
// body rows, page numbers. Text uses the standard Helvetica fonts with WinAnsiEncoding, so French accents print; a
// character outside Windows-1252 becomes « ? ». Merges use the spreadsheet notation of xlsx-write.js ("B1:C1", "A1:A2"),
// counted on the header rows. A cell is a value or { v, style } (style "red" prints the text in red; style "duration" = MINUTES printed « 3h45 »).

const PAGE = { portrait: [595.28, 841.89], landscape: [841.89, 595.28] };
const MARGIN = 28;
const FONT_SIZE = 8;
const ROW_HEIGHT = 14;
const TITLE_SIZE = 12;

// Windows-1252 bytes 0x80–0x9F that are not Latin-1.
const CP1252 = new Map([
  ["€", 0x80], ["‚", 0x82], ["ƒ", 0x83], ["„", 0x84], ["…", 0x85], ["†", 0x86], ["‡", 0x87], ["ˆ", 0x88], ["‰", 0x89],
  ["Š", 0x8a], ["‹", 0x8b], ["Œ", 0x8c], ["Ž", 0x8e], ["‘", 0x91], ["’", 0x92], ["“", 0x93], ["”", 0x94], ["•", 0x95],
  ["–", 0x96], ["—", 0x97], ["˜", 0x98], ["™", 0x99], ["š", 0x9a], ["›", 0x9b], ["œ", 0x9c], ["ž", 0x9e], ["Ÿ", 0x9f],
]);

// Text → a string of byte values (0–255) in Windows-1252, PDF-escaped.
export function pdfText(value) {
  let out = "";
  for (const ch of String(value ?? "")) {
    let code = ch.codePointAt(0);
    if (ch === " " || ch === " " || ch === " ") code = 0x20; // thin spaces of fr-CA numbers
    else if ("→⇒‑−".includes(ch)) code = 0x2d; // arrows and minus signs Helvetica cannot print
    else if (CP1252.has(ch)) code = CP1252.get(ch);
    else if (code < 0x20 || (code >= 0x7f && code < 0xa0) || code > 0xff) code = 0x3f;
    const c = String.fromCharCode(code);
    out += c === "(" || c === ")" || c === "\\" ? `\\${c}` : c;
  }
  return out;
}

// Approximate Helvetica width (in units of the font size), enough to fit and truncate text in a column.
function charWidth(ch) {
  if (ch === " ") return 0.278;
  if (/[0-9]/.test(ch)) return 0.556;
  if (/[il.,:;'!|]/.test(ch)) return 0.25;
  if (/[fjrt()-]/.test(ch)) return 0.33;
  if (/[mwMW]/.test(ch)) return 0.85;
  if (/[A-Z]/.test(ch)) return 0.68;
  return 0.53;
}
export const textWidth = (text, size = FONT_SIZE, bold = false) => [...String(text)].reduce((sum, ch) => sum + charWidth(ch), 0) * size * (bold ? 1.06 : 1);

function fit(text, width, size, bold) {
  const value = String(text ?? "");
  if (textWidth(value, size, bold) <= width) return value;
  let cut = value;
  while (cut && textWidth(`${cut}…`, size, bold) > width) cut = cut.slice(0, -1);
  return `${cut}…`;
}

const colIndex = (letters) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
function parseRange(range) {
  const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(range);
  if (!m) return null;
  return { c1: colIndex(m[1]), r1: Number(m[2]) - 1, c2: colIndex(m[3]), r2: Number(m[4]) - 1 };
}

const cellValue = (cell) => (cell && typeof cell === "object" && "v" in cell ? cell.v : cell);
const cellStyle = (cell) => (cell && typeof cell === "object" ? cell.style : null);
// Minutes → « 3h45 » (« -0h15 » below zero).
export function formatHm(minutes) {
  const m = Math.round(Number(minutes) || 0);
  const a = Math.abs(m);
  return `${m < 0 ? "-" : ""}${Math.floor(a / 60)}h${String(a % 60).padStart(2, "0")}`;
}
const num = (n) => (Math.round(n * 100) / 100).toString();

// Header boxes: one per merge range, one per remaining non-covered cell.
function headerBoxes(headers, merges) {
  const ranges = (merges || []).map(parseRange).filter((r) => r && r.r2 < headers.length);
  const covered = new Set();
  for (const r of ranges) for (let y = r.r1; y <= r.r2; y += 1) for (let x = r.c1; x <= r.c2; x += 1) covered.add(`${y}:${x}`);
  const boxes = ranges.map((r) => ({ ...r, text: headers[r.r1]?.[r.c1] ?? "" }));
  headers.forEach((row, y) => row.forEach((text, x) => { if (!covered.has(`${y}:${x}`)) boxes.push({ r1: y, r2: y, c1: x, c2: x, text }); }));
  return boxes;
}

// { title, subtitle, headers: [[...]], merges, rows: [[...]], widths (relative), orientation, formatNumber } → Uint8Array.
export function buildPdfTable({ title = "", subtitle = "", headers = [], merges = [], rows = [], widths = [], orientation = "landscape", formatNumber = num } = {}) {
  const [pageW, pageH] = PAGE[orientation] || PAGE.landscape;
  const columns = Math.max(widths.length, ...headers.map((r) => r.length), ...rows.map((r) => r.length), 1);
  const rel = Array.from({ length: columns }, (_, i) => widths[i] || 10);
  const scale = (pageW - 2 * MARGIN) / rel.reduce((a, b) => a + b, 0);
  const colW = rel.map((w) => w * scale);
  const colX = colW.reduce((xs, w, i) => [...xs, xs[i] + w], [MARGIN]);
  const numeric = (v) => typeof v === "number" && Number.isFinite(v);
  const show = (v) => (numeric(v) ? formatNumber(v) : String(v ?? ""));

  const top = pageH - MARGIN - (title ? TITLE_SIZE + 6 : 0) - (subtitle ? FONT_SIZE + 6 : 0);
  const headerH = headers.length * ROW_HEIGHT;
  const perPage = Math.max(1, Math.floor((top - headerH - MARGIN - 14) / ROW_HEIGHT));
  const pages = [];
  for (let i = 0; i < Math.max(rows.length, 1); i += perPage) pages.push(rows.slice(i, i + perPage));
  const boxes = headerBoxes(headers, merges);

  const text = (x, y, value, { bold = false, size = FONT_SIZE, color = null } = {}) =>
    `${color ? `${color} rg ` : ""}BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${pdfText(value)}) Tj ET${color ? " 0 0 0 rg" : ""}\n`;

  const streams = pages.map((pageRows, pageIndex) => {
    let s = "0.6 w 0.55 0.55 0.55 RG\n";
    let y = pageH - MARGIN;
    if (title) { y -= TITLE_SIZE; s += text(MARGIN, y, title, { bold: true, size: TITLE_SIZE }); y -= 6; }
    if (subtitle) { y -= FONT_SIZE; s += text(MARGIN, y, subtitle); }
    const headTop = top;
    for (const box of boxes) {
      const x = colX[box.c1];
      const w = colX[box.c2 + 1] - x;
      const yTop = headTop - box.r1 * ROW_HEIGHT;
      const h = (box.r2 - box.r1 + 1) * ROW_HEIGHT;
      s += `0.92 g ${x.toFixed(2)} ${(yTop - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re B 0 g\n`;
      const label = fit(box.text, w - 4, FONT_SIZE, true);
      const tx = x + (w - textWidth(label, FONT_SIZE, true)) / 2;
      s += text(Math.max(x + 2, tx), yTop - h / 2 - FONT_SIZE / 2 + 2, label, { bold: true });
    }
    let rowTop = headTop - headerH;
    for (const row of pageRows) {
      for (let c = 0; c < columns; c += 1) {
        const cell = row[c];
        const v = cellValue(cell);
        s += `${colX[c].toFixed(2)} ${(rowTop - ROW_HEIGHT).toFixed(2)} ${colW[c].toFixed(2)} ${ROW_HEIGHT} re S\n`;
        const label = fit(cellStyle(cell) === "duration" && numeric(v) ? formatHm(v) : show(v), colW[c] - 4, FONT_SIZE, false);
        if (!label) continue;
        const x = numeric(v) ? colX[c] + colW[c] - 2 - textWidth(label) : colX[c] + 2;
        s += text(x, rowTop - ROW_HEIGHT + 4, label, { color: cellStyle(cell) === "red" ? "0.75 0 0" : null });
      }
      rowTop -= ROW_HEIGHT;
    }
    const footer = `${pageIndex + 1} / ${pages.length}`;
    s += text(pageW - MARGIN - textWidth(footer), MARGIN / 2, footer, { color: "0.4 0.4 0.4" });
    return s;
  });

  // Objects: 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, then a page and its content per page.
  const objects = [];
  const pageIds = streams.map((_, i) => 5 + i * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  streams.forEach((stream, i) => {
    const pageId = pageIds[i];
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}endstream`;
  });
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets = [];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i += 1) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
