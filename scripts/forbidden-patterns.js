// Motifs interdits dans le dépôt : le dépôt ne contient JAMAIS de donnée réelle (NAS, courriel, téléphone, clé secrète).
// Utilisé par src/lib/forbidden-patterns.test.js (CI). Les exceptions sont listées avec leur raison : ajouter une exception exige de l'expliquer.
export const FORBIDDEN = [
  { name: "NAS", re: /\b\d{3}[ -]\d{3}[ -]\d{3}\b/ },
  // 555-0100 à 555-0199 : plage réservée aux numéros fictifs.
  { name: "téléphone", re: /(?<!\d)\(?[2-9]\d{2}\)?[ .-](?!555[ .-]01\d\d)\d{3}[ .-]\d{4}(?!\d)/ },
  { name: "courriel réel", re: /\b[A-Za-z0-9._%+-]+@(?!(?:example\.(?:com|org|net|invalid)|company\.com|entreprise\.com|test\.ca|x\.ca|y\.z|[\w.-]*\.(?:invalid|test))\b)[A-Za-z0-9-]+\.[A-Za-z]{2,}\b/ },
  { name: "clé secrète", re: /\b(?:skc_[A-Za-z0-9]{40}|eyJ[A-Za-z0-9_-]{30,}\.[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}|service_role\s*[:=]\s*["'][A-Za-z0-9._-]{30,})/ },
];

// Fichiers exclus de l'analyse (binaires, dépendances, documents officiels publics) et exceptions justifiées par motif.
export const IGNORED_PATHS = [/^node_modules\//, /^dist\//, /^\.git\//, /^package-lock\.json$/, /\.(pdf|png|jpe?g|webp|ico|woff2?|zip)$/i, /^docs\/reference\//, /^sources\//, /^coverage\//];
export const EXCEPTIONS = [
  // Le test et le fichier de motifs contiennent des exemples fictifs pour se vérifier eux-mêmes.
  { path: /^(scripts\/forbidden-patterns\.js|src\/lib\/forbidden-patterns\.test\.js)$/, why: "exemples fictifs de motifs" },
  // Un NAS d'essai public (exemple de l'algorithme de Luhn), utilisé pour tester la validation.
  { path: /^(legacy\/)?src\/lib\/sin\.test\.js$/, name: "NAS", why: "NAS d'exemple public pour tester la validation" },
];
