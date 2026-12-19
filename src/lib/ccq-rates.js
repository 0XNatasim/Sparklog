export const LEVEL_TO_SKILL = {
  compagnon: "6",
  apprenti_4: "4",
  apprenti_3: "3",
  apprenti_2: "2",
  apprenti_1: "1",
};

export const COMMERCIAL_RATE_SECTOR = "C";

export function extractRateAnnexes(rawJson) {
  const annexes = Array.isArray(rawJson?.Annexes) ? rawJson.Annexes : [];
  const values = annexes.map((item) => ({ code: item.cd_annexe, description: item.desc_annexe || "" })).filter((item) => item.code);
  if (values.length) return values;
  const regular = rawJson?.AnnexesRates?.["Taux horaire"]?.find((item) => item.Name === "Régulier");
  return Object.keys(regular?.Rates || {}).map((code) => ({ code, description: "" }));
}

export function extractRegularHourlyRate(rawJson, requestedAnnexCode) {
  const group = rawJson?.AnnexesRates?.["Taux horaire"];
  if (!Array.isArray(group)) return null;
  const row = group.find((item) => item.Name === "Régulier");
  if (!row?.Rates) return null;
  const annexes = Array.isArray(rawJson?.Annexes) ? rawJson.Annexes : [];
  const annexCode = annexes.find((item) => item.cd_annexe === requestedAnnexCode)?.cd_annexe
    || annexes.find((item) => item.cd_annexe === "C3")?.cd_annexe
    || annexes[0]?.cd_annexe
    || Object.keys(row.Rates)[0];
  const rate = Number.parseFloat(String(row.Rates[annexCode] ?? "").replace(",", "."));
  return Number.isFinite(rate) ? rate : null;
}

// "50,79" → 50.79 ; "N/A", empty or unreadable → null (the CCQ publishes N/A where a rate does not exist,
// e.g. no time-and-a-half in civil engineering, no double time on annex R).
export function parseCcqAmount(value) {
  if (value == null) return null;
  const number = Number.parseFloat(String(value).replace(",", "."));
  return Number.isFinite(number) ? number : null;
}

// Every hourly amount of one annex in a CCQ snapshot (any sector). The requested annex when it is published,
// else the fallback annex (the sector's general rule), else the first one. null when the snapshot has no rates.
export function extractHourlyRates(rawJson, requestedAnnexCode, fallbackAnnexCode) {
  const annexesRates = rawJson?.AnnexesRates;
  if (!annexesRates || typeof annexesRates !== "object") return null;
  const available = extractRateAnnexes(rawJson);
  const pick = available.find((item) => item.code === requestedAnnexCode)
    || available.find((item) => item.code === fallbackAnnexCode)
    || available[0];
  if (!pick) return null;
  const get = (groupName, rowName) => {
    const group = annexesRates[groupName];
    const row = Array.isArray(group) ? group.find((item) => item.Name === rowName) : null;
    return parseCcqAmount(row?.Rates?.[pick.code]);
  };
  // Groups whose name ends with a note number ("Équipement de sécurité (2)") are found by their start.
  const getGroup = (prefix) => {
    const name = Object.keys(annexesRates).find((key) => key.startsWith(prefix));
    const group = name ? annexesRates[name] : null;
    return parseCcqAmount(Array.isArray(group) ? group[0]?.Rates?.[pick.code] : null);
  };
  const regular = get("Taux horaire", "Régulier");
  const benefits = get("Avantages sociaux", "Total part du sal. et de l'empl.");
  return {
    annexCode: pick.code,
    annexDesc: pick.description || null,
    regular,
    halfTime: get("Taux horaire", "Demi"),
    double: get("Taux horaire", "Double"),
    benefits,
    regularWithBenefits: regular != null && benefits != null ? Math.round((regular + benefits) * 100) / 100 : null,
    taxableBenefit: get("Avantages sociaux", "Avantages imposables*"),
    safetyEquipment: getGroup("Équipement de sécurité"),
  };
}
