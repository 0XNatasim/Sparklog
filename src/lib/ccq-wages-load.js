// Installs the CCQ wages of the payroll (src/payroll/ccq-wages.js) from ccq_rate_snapshots.
// The daily sync writes one row per day and skill; most days repeat the day before. To stay light, the
// first read takes only dates and content hashes, keeps the first day of each run of identical content,
// then reads the JSON of those rows only (a few rows per skill and year).
import { supabase } from "@/supabaseClient";
import { withTimeout } from "@/lib/utils";
import { fetchAllRows } from "@/lib/fetch-all";
import { parseCcqAmount } from "@/lib/ccq-rates";
import { setCcqWageSnapshots } from "@/payroll/ccq-wages";
import { CCQ_SECTORS } from "@/lib/ccq-sectors";

const OCCUPATION_ELECTRICIAN = "220";
// All 4 sectors (V2.4.421): a sheet marked industriel / résidentiel / génie civil is paid at the rate of its sector.
const RATE_SECTORS = CCQ_SECTORS.map((s) => s.rateSector);

// Rows sorted by date → the first row of each run of the same content, per sector and skill.
export function changePoints(rows = []) {
  const sorted = [...rows].sort((a, b) => (a.rates_to_date < b.rates_to_date ? -1 : a.rates_to_date > b.rates_to_date ? 1 : 0));
  const last = new Map();
  const picked = [];
  for (const row of sorted) {
    const key = `${row.sector_id}:${row.skill_id}`;
    if (last.get(key) === row.content_hash) continue;
    last.set(key, row.content_hash);
    picked.push(row);
  }
  return picked;
}

// The regular rate of every annex of one CCQ response: { C3: 50.79, C6: 53.2 }.
export function regularRatesByAnnex(rawJson) {
  const rows = rawJson?.AnnexesRates?.["Taux horaire"];
  const regular = Array.isArray(rows) ? rows.find((r) => r?.Name === "Régulier") : null;
  const out = {};
  for (const [annex, value] of Object.entries(regular?.Rates || {})) {
    const n = parseCcqAmount(value);
    if (n != null && n > 0) out[annex] = n;
  }
  return out;
}

// The hourly benefit amounts of every annex of one CCQ response (V2.4.422):
// { R: { pensionPerHour: 4.594, employerPerHour: 8.608, medicPerHour: 0.68, taxablePerHour: 3.146, safetyPerHour: 0.65 } }.
// pensionPerHour = « part du salarié (retraite) », employerPerHour = « Total part de l'employeur », medicPerHour = « part du
// salarié (assurance) », taxablePerHour = « Avantages imposables* », safetyPerHour = « Équipement de sécurité ». An annex
// that misses one of them is left out.
const BENEFIT_ROWS = {
  pensionPerHour: "part du salarié (retraite)",
  employerPerHour: "Total part de l'employeur",
  medicPerHour: "part du salarié (assurance)",
  taxablePerHour: "Avantages imposables",
};
export function benefitsByAnnex(rawJson) {
  const groups = rawJson?.AnnexesRates || {};
  const social = Array.isArray(groups["Avantages sociaux"]) ? groups["Avantages sociaux"] : [];
  const safetyName = Object.keys(groups).find((k) => k.startsWith("Équipement de sécurité"));
  const safety = Array.isArray(groups[safetyName]) ? groups[safetyName][0] : null;
  const annexes = new Set();
  for (const row of social) for (const a of Object.keys(row?.Rates || {})) annexes.add(a);
  const out = {};
  for (const annex of annexes) {
    const entry = {};
    for (const [key, name] of Object.entries(BENEFIT_ROWS)) {
      const row = social.find((r) => String(r?.Name || "").startsWith(name));
      entry[key] = parseCcqAmount(row?.Rates?.[annex]);
    }
    entry.safetyPerHour = parseCcqAmount(safety?.Rates?.[annex]);
    if (Object.values(entry).every((v) => v != null && v >= 0)) out[annex] = entry;
  }
  return out;
}

export async function loadCcqWages() {
  const { data: heads, error: headError } = await fetchAllRows(() => supabase.from("ccq_rate_snapshots")
    .select("id, rates_to_date, sector_id, skill_id, content_hash")
    .eq("occupation_id", OCCUPATION_ELECTRICIAN).in("sector_id", RATE_SECTORS).eq("annex_id", "ALL")
    .order("id"));
  if (headError) throw headError;
  const picked = changePoints(heads || []);
  if (!picked.length) { setCcqWageSnapshots([]); return []; }
  const { data, error } = await withTimeout(
    supabase.from("ccq_rate_snapshots").select("id, raw_json").in("id", picked.map((r) => r.id)),
    15000,
  );
  if (error) throw error;
  const jsonById = new Map((data || []).map((r) => [r.id, r.raw_json]));
  const rows = picked.map((r) => ({ date: r.rates_to_date, sector: r.sector_id, skill: r.skill_id, rates: regularRatesByAnnex(jsonById.get(r.id)), benefits: benefitsByAnnex(jsonById.get(r.id)) }));
  setCcqWageSnapshots(rows);
  return rows;
}
