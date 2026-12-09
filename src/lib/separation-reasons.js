// « Embauche / départ » reasons = the Service Canada ROE reason codes (block 16, guide « Marche à suivre pour remplir le relevé d'emploi »,
// p. 34-36, kept in sources/). Each status is stored in profiles.departure_status (migration 0173) and pre-selects the code on the
// relevé d'emploi tab. `depart` is the older, generic mark (« Ne travaille plus »): it has no ROE code, the reason is picked by hand.
export const SEPARATION_REASONS = Object.freeze([
  { status: "mise_a_pied", code: "A", label: "Manque de travail / fin de saison ou de contrat (mise à pied)" },
  { status: "greve", code: "B", label: "Grève ou lock-out" },
  { status: "maladie", code: "D", label: "Maladie ou blessure" },
  { status: "depart_volontaire", code: "E", label: "Départ volontaire (démission)" },
  { status: "maternite", code: "F", label: "Maternité" },
  { status: "retraite", code: "G", label: "Retraite" },
  { status: "travail_partage", code: "H", label: "Travail partagé" },
  { status: "apprentissage", code: "J", label: "Formation en apprentissage" },
  { status: "autre", code: "K", label: "Autre (à expliquer à la case 18)" },
  { status: "congediement", code: "M", label: "Congédiement ou suspension" },
  { status: "conge", code: "N", label: "Congé (sans solde, etc.)" },
  { status: "conge_parental", code: "P", label: "Congé parental ou d'adoption" },
  { status: "compassion", code: "Z", label: "Congé de compassion / proches aidants" },
]);

export const LEGACY_DEPARTURE_STATUS = "depart";

// Every value profiles.departure_status accepts besides null.
export const DEPARTURE_STATUS_VALUES = Object.freeze([...SEPARATION_REASONS.map((reason) => reason.status), LEGACY_DEPARTURE_STATUS]);

// ROE code of a departure status, or null (the generic mark, or no mark).
export function roeCodeForStatus(status) {
  return SEPARATION_REASONS.find((reason) => reason.status === status)?.code || null;
}
