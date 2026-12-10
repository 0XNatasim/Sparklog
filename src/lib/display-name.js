// Nom affiché (migration 0178): a label the managers give a person for the manager screens only (a long or capitalised name made readable).
// The real name (profiles.full_name) stays what pay stubs, the record of employment, the CCQ report, every download and the Google Sheet use.
export const MAX_DISPLAY_NAME = 80;

// What a manager screen shows: the display name, else the real name, else the e-mail.
export function displayName(profile, fallback = "") {
  return String(profile?.display_name || "").trim() || String(profile?.full_name || "").trim() || String(profile?.email || "").trim() || fallback;
}

// Trimmed display name, or null to clear it (empty or longer than the database accepts).
export function cleanDisplayName(value) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text && text.length <= MAX_DISPLAY_NAME ? text : null;
}
