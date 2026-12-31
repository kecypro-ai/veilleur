// Petits outils communs : dates, nombres écrits à la française, noms de sociétés.
const p2 = (n) => String(n).padStart(2, "0");

export const jourLocal = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const instant = (d = new Date()) => d.toISOString();
export const ecartJours = (a, b) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);
export function ajouterJours(jour, n) {
  const d = new Date(jour.slice(0, 10) + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// Une date venue d'un formulaire : « 2027-03-01 », ou rien.
export const jourValide = (t) => {
  const d = /^(?:19|20)\d\d-\d\d-\d\d$/.test(t || "") ? new Date(t + "T12:00:00Z") : null;
  return d && !Number.isNaN(+d) && d.toISOString().slice(0, 10) === t ? t : null;
};
export const lundiDe = (j) => ajouterJours(j, (8 - new Date(j.slice(0, 10) + "T12:00:00Z").getUTCDay()) % 7); // ce lundi si on est lundi, sinon le prochain
export const ecartAnnees = (a, b) => ecartJours(a, b) / 365.25;

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
// « 2011-05-16 », ou « 16 mai 2011 » dans les vieilles annonces.
export const jourEcrit = (t) => {
  const nu = (x) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(),
    m = /^\s*(\d{1,2})(?:er)?\s+(\p{L}+)\s+(\d{4})/u.exec(t || ""),
    i = m ? MOIS.findIndex((x) => nu(x) === nu(m[2])) : -1;
  return jourValide(i < 0 ? String(t || "").slice(0, 10) : `${m[3]}-${String(i + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`) || null;
};
const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
// Un instant (heure universelle) est d'abord ramené au jour d'ici.
export const jourDe = (j) => (j.length > 10 ? jourLocal(new Date(j)) : j);
const morceaux = (j) => jourDe(j).split("-").map(Number);

export function dateLongue(j) {
  if (!j) return "";
  const [a, m, d] = morceaux(j);
  return `${d === 1 ? "1er" : d} ${MOIS[m - 1]} ${a}`;
}
export function dateCourte(j, aujourdhui) {
  if (!j) return "";
  const [a, m, d] = morceaux(j);
  const memeAnnee = aujourdhui && aujourdhui.slice(0, 4) === String(a);
  return `${d === 1 ? "1er" : d} ${MOIS_COURTS[m - 1]}${memeAnnee ? "" : ` ${a}`}`;
}
export function jourSemaine(j) {
  const [a, m, d] = morceaux(j);
  return JOURS[new Date(a, m - 1, d).getDay()];
}
export const minuscule = (t) => t.charAt(0).toLowerCase() + t.slice(1);
export const moisAnnee = (j) => {
  const [a, m] = morceaux(j);
  return `${MOIS[m - 1]} ${a}`;
};
// Le nom d'un exercice en tête de colonne : « 2024 », ou « sept. 2025 » quand il ne finit pas en décembre.
// Un montant d'un exercice de neuf ou dix-huit mois, ramené à douze. `mois` est vide quand l'exercice fait une année.
export const surUnAn = (v, mois) => (v != null && mois ? Math.round((v * 12) / mois) : v);
export const colonne = (j) => {
  const [a, m, d] = morceaux(j);
  return m === 12 && d === 31 ? String(a) : `${MOIS_COURTS[m - 1]} ${a}`;
};
export function heure(iso) {
  const d = new Date(iso);
  return `${d.getHours()} h ${p2(d.getMinutes())}`;
}
export function duree(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m} min ${p2(s % 60)} s` : `${m} min`;
}
// « 9 ans », « 14 mois », « 3 semaines »
export function anciennete(debut, fin) {
  const j = ecartJours(debut, fin);
  if (j < 0) return "à venir";
  if (j < 14) return `${j} jour${j > 1 ? "s" : ""}`;
  if (j < 60) return `${Math.round(j / 7)} semaines`;
  if (j < 730) return `${Math.floor(j / 30.44)} mois`;
  return `${Math.floor(j / 365.25)} ans`;
}

// Beaucoup d'acheteurs publics écrivent tout en capitales. Les mots courts restent tels quels : ce sont souvent des sigles.
const COURTS = new Set(
  "ET DE LA LE LES DES DU D L A AU AUX EN UN UNE POUR PAR SUR SOUS DANS AVEC SANS OU SES SON SA CES LOT MISE VERS ENTRE DONT SITE SITES TYPE TOUS TOUT".split(
    " ",
  ),
);
export const calmer = (t) =>
  /[A-ZÀ-Ý]{5}/.test(t || "") && t === t.toUpperCase()
    ? t.replace(/\p{L}+/gu, (m, i) => (m.length > 4 || COURTS.has(m) ? (i ? m.toLowerCase() : m[0] + m.slice(1).toLowerCase()) : m))
    : t || "";

const nf = (min, max) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: min, maximumFractionDigits: max });
const F0 = nf(0, 0),
  F1 = nf(1, 1),
  F2 = nf(2, 2),
  F01 = nf(0, 2);
const moins = (t) => t.replace(/^-/, "\u2212");
export const entier = (n) => (n == null ? "" : moins(F0.format(n)));
export function millions(n) {
  if (n == null) return "";
  const v = n / 1e6;
  if (Math.abs(v) >= 1000) return `${moins(F1.format(v / 1000))}\u00a0Md€`;
  if (Math.abs(v) >= 0.05) return `${moins(F1.format(v))}\u00a0M€`;
  return `${moins(F0.format(n / 1000))}\u00a0k€`;
}
// Au-dessous du million, un bilan se lit en milliers : « 81 k€ » plutôt que « 0,1 M€ ».
export const montant = (n) =>
  n == null ? "" : Math.abs(n) >= 999_500 ? millions(n) : Math.abs(n) >= 1000 ? `${moins(F0.format(n / 1000))}\u00a0k€` : euros(n);
// « Au moins » ne s'arrondit jamais vers le haut : 132,9 M€ se dit « 132 M€ ».
export const auMoins = (n) =>
  n >= 1e9
    ? `${F1.format(Math.floor(n / 1e8) / 10)}\u00a0Md€`
    : n >= 2e7
      ? `${F0.format(Math.floor(n / 1e6))}\u00a0M€`
      : `${F1.format(Math.floor(n / 1e5) / 10)}\u00a0M€`;
export const euros = (n) => (n == null ? "" : `${moins((Number.isInteger(n) ? F0 : F2).format(n))}\u00a0€`);
// Un seuil se dit sans décimale inutile : « 1 M€ », « 1,5 M€ ».
export const seuil = (n) =>
  Math.abs(n) >= 1e9
    ? `${F01.format(n / 1e9)}\u00a0Md€`
    : Math.abs(n) >= 1e5
      ? `${F01.format(n / 1e6)}\u00a0M€`
      : `${F0.format(n / 1000)}\u00a0k€`;
export function variation(v, precision = 0) {
  if (v == null || !Number.isFinite(v)) return "";
  const x = v * 100;
  if (x >= 1000) return `×${nf(0, x < 10000 ? 1 : 0).format(v + 1)}`;
  let f = nf(precision, precision).format(Math.abs(x));
  if (/^[0,]+$/.test(f)) return `0\u00a0%`;
  if (x < 0 && x > -100 && /^100(?:,0+)?$/.test(f)) f = x > -99.95 ? nf(1, 1).format(-x) : "99,9"; // il reste quelque chose : ce n'est pas « 100 % »
  return `${x < 0 ? "\u2212" : "+"}${f}\u00a0%`;
}
export const part = (v, precision = 0) =>
  v == null || !Number.isFinite(v) ? "" : `${moins(nf(precision, precision).format(v * 100))}\u00a0%`;
export const pluriel = (n, un, plusieurs = un + "s") => `${entier(n)}\u00a0${Math.abs(n) >= 2 ? plusieurs : un}`;

// « de Planisware », « d'Equasens »
export const de = (nom) => (/^[aeiouyàâäéèêëîïôöûüœæ]/i.test(nom || "") ? `d'${nom}` : `de ${nom}`);
export const sirenEcrit = (s) => `${s.slice(0, 3)}\u00a0${s.slice(3, 6)}\u00a0${s.slice(6)}`;
// Clé de Luhn : écarte un numéro mal recopié avant d'interroger le registre.
export function sirenValide(s) {
  if (!/^\d{9}$/.test(s) || s === "000000000") return false;
  let t = 0;
  for (let i = 0; i < 9; i++) {
    let c = +s[i];
    if (i % 2) {
      c *= 2;
      if (c > 9) c -= 9;
    }
    t += c;
  }
  return t % 10 === 0;
}

// Le registre écrit tout en capitales. On garde les sigles, on adoucit le reste.
const PETITS = new Set([
  "ET",
  "DE",
  "DU",
  "DES",
  "LA",
  "LE",
  "LES",
  "AND",
  "OF",
  "THE",
  "FOR",
  "EN",
  "A",
  "AU",
  "AUX",
  "SUR",
  "POUR",
  "BY",
]);
const SIGLES = new Set([
  "SAS",
  "SASU",
  "SARL",
  "SA",
  "EURL",
  "SNC",
  "SCA",
  "SE",
  "IT",
  "TV",
  "IA",
  "AI",
  "BPI",
  "FPCI",
  "FCPR",
  "FCPI",
  "SLP",
  "SICAV",
  "UK",
  "USA",
  "EMEA",
  "RH",
  "HR",
  "BI",
  "ERP",
  "CRM",
  "GPS",
  "SMS",
  "PC",
  "DSI",
  "ESN",
  "II",
  "III",
  "IV",
  "BV",
  "GMBH",
  "LLC",
  "LTD",
]);
// « MGDIS », « SQLI », « CBRE » : un mot court qui commence par trois consonnes se lit lettre à lettre.
const sigleProbable = (lettres) => {
  const t = lettres.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
  return t.length <= 5 && /^[BCDFGHJKLMNPQRSTVWXZ]{3}/.test(t) && !/^(?:SCH|SCR|STR|CHR|CHL|THR|SPR|SPL|SPH|PHR|SHR)/.test(t);
};
export const rendreSigles = (nom) =>
  nom.replace(/(?<![\p{L}\d'’.&-])\p{Lu}\p{Ll}{3,4}(?![\p{L}\d])/gu, (m) => (sigleProbable(m) ? m.toUpperCase() : m));
export function casse(nom) {
  if (!nom) return "";
  if (/[a-zà-ÿ]/.test(nom)) return nom.trim();
  let premier = true;
  return nom.trim().replace(/[\p{L}\d&.'’]+/gu, (mot) => {
    const debut = premier;
    premier = false;
    const lettres = mot.replace(/[^\p{L}]/gu, "");
    if (!lettres) return mot;
    if (!debut && PETITS.has(mot)) return mot.toLowerCase();
    if (
      SIGLES.has(mot) ||
      lettres.length <= 3 ||
      /\d/.test(mot) ||
      /^(\p{L}\.){2,}/u.test(mot) ||
      !/[AEIOUYÀÂÉÈÊËÎÏÔÛÙÜ]/.test(mot) ||
      sigleProbable(lettres)
    )
      return mot;
    return mot
      .toLowerCase()
      .replace(/(^|['’.&-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
      .replace(/^(L|D)(['’])/, (_, a, b) => (debut ? a : a.toLowerCase()) + b);
  });
}
// « LE MANS » : une ville n'a pas de sigle, seulement des petits mots.
const PETITS_LIEUX = new Set([
  "de",
  "du",
  "des",
  "d",
  "la",
  "le",
  "les",
  "lès",
  "l",
  "sur",
  "sous",
  "en",
  "et",
  "aux",
  "au",
  "à",
  "a",
  "près",
]);
export const casseVille = (nom) =>
  nom
    .trim()
    .toLowerCase()
    .replace(/\s\d+\s?(?:er?|[eè]me)?(?:\s+arrondissement)?$/, "")
    .replace(/[\p{L}\d]+/gu, (mot, i) => (i && PETITS_LIEUX.has(mot) ? mot : mot[0].toUpperCase() + mot.slice(1)));
export function couperNom(complet) {
  const m = /^(.*?)\s*\((.+)\)\s*$/.exec(complet || "");
  return m ? { nom: m[1], enseigne: m[2] } : { nom: complet || "", enseigne: "" };
}

export const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
export const lots = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
// Lance f sur chaque élément, au plus n à la fois, et garde l'ordre.
export async function enParallele(liste, n, f) {
  const sortie = new Array(liste.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, liste.length) }, async () => {
      while (i < liste.length) {
        const k = i++;
        sortie[k] = await f(liste[k], k);
      }
    }),
  );
  return sortie;
}
