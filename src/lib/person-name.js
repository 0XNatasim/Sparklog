// Capital letter on each part of a person's name, applied when a name is typed (new employee, sign-up).
// A word typed all in lowercase or all in capitals is rewritten ("alex modele" → "Alex Modele", "DUPONT" → "Dupont");
// a word that already mixes cases is kept ("McModele"). After a hyphen or an apostrophe the next letter is a capital
// ("Jean-Marc", "O'Brien"). The particles de, des, du, d', la, le stay in lowercase except as the first word.
const PARTICLES = new Set(["de", "des", "du", "d", "la", "le", "van", "von"]);

function capitalPart(part) {
  if (!part) return part;
  const mixed = part !== part.toLowerCase() && part !== part.toUpperCase();
  if (mixed) return part[0].toUpperCase() + part.slice(1);
  return part[0].toUpperCase() + part.slice(1).toLowerCase();
}

function capitalWord(word) {
  return word.split("-").map((hyphenPart) => hyphenPart.split(/(['’])/).map((piece, i, all) => {
    if (piece === "'" || piece === "’") return piece;
    const nextIsApostrophe = all[i + 1] === "'" || all[i + 1] === "’";
    if (nextIsApostrophe && PARTICLES.has(piece.toLowerCase())) return piece.toLowerCase();
    return capitalPart(piece);
  }).join("")).join("-");
}

export function formatPersonName(value) {
  const words = String(value ?? "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  return words.map((word, index) => {
    if (index > 0 && PARTICLES.has(word.toLowerCase())) return word.toLowerCase();
    return capitalWord(word);
  }).join(" ");
}
