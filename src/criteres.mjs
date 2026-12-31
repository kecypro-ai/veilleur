// Les critères d'un espace. Pas de note sur 100 : une liste de oui, de non et d'inconnus, que chacun peut relire.
import { METIERS, PAR_CLE, REGIONS, tranche } from "./metiers.mjs";
import { ecartAnnees, millions, part, pluriel, seuil, surUnAn, variation } from "./outils.mjs";

export const MOUVEMENTS = [
  { cle: "baisse", nom: "Le capital baisse", aide: "un actionnaire a pu être racheté", natures: ["capital_baisse", "capital_croise"] },
  { cle: "hausse", nom: "Le capital monte", aide: "un investisseur a pu entrer", natures: ["capital_hausse"] },
  {
    cle: "presidence",
    nom: "La présidence change",
    aide: "une holding ou une nouvelle personne",
    natures: ["presidence_societe", "presidence_personne"],
  },
  {
    cle: "conseil",
    nom: "Une société entre au conseil ou le quitte",
    aide: "souvent un fonds",
    natures: ["conseil_entree", "conseil_sortie"],
  },
  { cle: "comptes", nom: "Des comptes sont déposés", aide: "visibles ou confidentiels", natures: ["comptes"] },
  {
    cle: "operation",
    nom: "Fusion, achat ou vente d'activité, changement de forme",
    aide: "qui absorbe, qui vend, à quel prix",
    natures: ["fusion", "cession", "forme"],
  },
  {
    cle: "danger",
    nom: "Procédure, dissolution, radiation",
    aide: "à voir tout de suite",
    natures: ["procedure", "dissolution", "radiation"],
  },
  {
    cle: "divers",
    nom: "Dirigeants, commissaire aux comptes, nom, siège",
    aide: "la vie courante",
    natures: ["direction", "commissaire", "nom", "siege"],
  },
];
export const naturesDe = (cles) => new Set(MOUVEMENTS.filter((m) => cles.includes(m.cle)).flatMap((m) => m.natures));

export const VIDES = {
  metiers: [],
  regions: [],
  ebe_min: null,
  ebe_max: null,
  ebit_min: null,
  ca_min: null,
  ca_max: null,
  croissance_min: null,
  marge_min: null,
  salaries_min: null,
  salaries_max: null,
  investisseur_min: null,
  sans_procedure: true,
  sans_filiale: true,
  mouvements: ["baisse", "hausse", "presidence", "conseil", "comptes", "operation", "danger"],
};
// Points de départ proposés à un nouvel espace : trois métiers, trois façons de chercher. Tout s'ajuste ensuite.
export const MODELES = [
  {
    cle: "croissance",
    nom: "Fonds minoritaire tech",
    aide: "Entrer au capital de sociétés rentables qui grandissent vite, souvent à la place d'un investisseur ancien.",
    criteres: {
      ...VIDES,
      metiers: ["logiciel", "informatique", "donnees", "commerce", "marketing", "voyage", "finance", "services"],
      ebit_min: 10e6,
      ca_max: 300e6,
      croissance_min: 0.3,
    },
  },
  {
    cle: "reprise",
    nom: "Repreneur ou search fund",
    aide: "Reprendre une société de taille moyenne : EBE de 1 à 5 M€, CA de 5 à 40 M€, 10 à 199 salariés.",
    criteres: {
      ...VIDES,
      metiers: ["logiciel", "informatique", "donnees", "marketing", "formation", "recherche", "services"],
      ebe_min: 1e6,
      ebe_max: 5e6,
      ca_min: 5e6,
      ca_max: 40e6,
      marge_min: 0.1,
      salaries_min: 10,
      salaries_max: 199,
    },
  },
  {
    cle: "boutique",
    nom: "Boutique M&A",
    aide: "Garder l'œil sur un portefeuille large et appeler au bon moment : capital, présidence, conseil, fusions.",
    criteres: {
      ...VIDES,
      ebe_min: 0.5e6,
      ca_min: 2e6,
      ca_max: 100e6,
      mouvements: ["baisse", "hausse", "presidence", "conseil", "operation", "danger"],
    },
  },
  { cle: "vide", nom: "Partir de zéro", aide: "Aucun chiffre posé.", criteres: { ...VIDES } },
];
// au-delà, les comptes ne disent plus rien de la société d'aujourd'hui
export const COMPTES_VIEUX = 3.25;
export const comptesVieux = (s, aujourdhui) => !!s.cloture && ecartAnnees(s.cloture, aujourdhui) > COMPTES_VIEUX;

const nombre = (x, facteur, min, max) => {
  const n = Number(
    String(x ?? "")
      .replace(/\s/g, "")
      .replace(",", "."),
  );
  return String(x ?? "").trim() && Number.isFinite(n) ? Math.min(Math.max(n * facteur, min), max) : null;
};
// Du formulaire (ou d'une base plus ancienne) vers des critères sûrs : tout ce qui n'est pas prévu est ignoré.
export function lireCriteres(champs) {
  const liste = (cle, permis) => champs.getAll(cle).filter((x) => permis.has(x)),
    n = (cle, facteur, min, max) => nombre(champs.get(cle), facteur, min, max);
  return {
    metiers: liste("metier", new Set(METIERS.map((m) => m.cle))),
    regions: liste("region", new Set(Object.keys(REGIONS))),
    ebe_min: n("ebe_min", 1e6, 0, 1e10),
    ebe_max: n("ebe_max", 1e6, 0, 1e10),
    ebit_min: n("ebit_min", 1e6, 0, 1e10),
    ca_min: n("ca_min", 1e6, 0, 1e11),
    ca_max: n("ca_max", 1e6, 0, 1e11),
    croissance_min: n("croissance_min", 0.01, -1, 10),
    marge_min: n("marge_min", 0.01, -1, 1),
    salaries_min: n("salaries_min", 1, 0, 1e6),
    salaries_max: n("salaries_max", 1, 0, 1e6),
    investisseur_min: n("investisseur_min", 1, 0, 12),
    sans_procedure: champs.get("sans_procedure") === "1",
    sans_filiale: champs.get("sans_filiale") === "1",
    mouvements: liste("mouvement", new Set(MOUVEMENTS.map((m) => m.cle))),
  };
}
export const criteresDe = (texte) => ({ ...VIDES, ...(texte ? JSON.parse(texte) : {}) });

// « de 5 à 40 M€ », « d'au moins 1 M€ », « d'au plus 300 M€ »
const entre = (min, max, dire = seuil) =>
  min != null && max != null
    ? `de ${dire(min).replace(/\u00a0(?:M|k)€$/, (m) => (dire(max).endsWith(m) ? "" : m))} à ${dire(max)}`
    : min != null
      ? `d'au moins ${dire(min)}`
      : `d'au plus ${dire(max)}`;
const dedans = (v, min, max) => (min == null || v >= min) && (max == null || v <= max);
const margeEbe = (s) => (s.ebe != null && s.ca > 0 && Math.abs(s.ebe) <= s.ca ? s.ebe / s.ca : null);

// Chaque critère rempli : oui, non, ou inconnu quand la donnée publique manque ou date trop.
export function examiner(s, c, aujourdhui) {
  const details = [],
    vieux = comptesVieux(s, aujourdhui);
  const poser = (nom, valeur, ok, ecrit) =>
    details.push({ nom, etat: valeur == null ? "inconnu" : ok ? "oui" : "non", valeur: valeur == null ? "" : ecrit });
  const compte = (nom, valeur, ok, ecrit) =>
    vieux && valeur != null
      ? details.push({ nom, etat: "inconnu", valeur: `comptes de ${s.cloture.slice(0, 4)}` })
      : poser(nom, valeur, ok, ecrit);
  // vos seuils parlent d'une année : un exercice de neuf ou dix-huit mois ne les passe que si le chiffre déposé et le chiffre ramené à douze mois sont d'accord
  const seuils = (nom, k, min, max) => {
    const ok = dedans(s[k], min, max),
      accord = !s.mois || ok === dedans(surUnAn(s[k], s.mois), min, max),
      ecrit = `${millions(s[k])}${s.mois ? ` sur ${s.mois} mois` : ""}`;
    return s[k] != null && !accord ? details.push({ nom, etat: "inconnu", valeur: ecrit }) : compte(nom, s[k], ok, ecrit);
  };
  const autreDuree = s.croissance == null && (s.mois || s.mois_avant);
  if (c.metiers.length) poser("Métier", s.metier, c.metiers.includes(s.metier), PAR_CLE.get(s.metier)?.nom);
  if (c.regions.length) poser("Région", s.region, c.regions.includes(s.region), REGIONS[s.region] || "");
  if (c.ebe_min != null || c.ebe_max != null) seuils(`EBE ${entre(c.ebe_min, c.ebe_max)}`, "ebe", c.ebe_min, c.ebe_max);
  if (c.ebit_min != null) seuils(`EBIT ${entre(c.ebit_min, null)}`, "ebit", c.ebit_min, null);
  if (c.ca_min != null || c.ca_max != null) seuils(`CA ${entre(c.ca_min, c.ca_max)}`, "ca", c.ca_min, c.ca_max);
  if (c.croissance_min != null && autreDuree)
    details.push({
      nom: `Croissance du CA d'au moins ${part(c.croissance_min)}`,
      etat: "inconnu",
      valeur: `exercice de ${autreDuree} mois`,
    });
  else if (c.croissance_min != null)
    compte(
      `Croissance du CA d'au moins ${part(c.croissance_min)}`,
      s.croissance,
      s.croissance >= c.croissance_min - 0.0005,
      variation(s.croissance),
    );
  if (c.marge_min != null) {
    const m = margeEbe(s);
    compte(`Marge d'EBE d'au moins ${part(c.marge_min)}`, m, m >= c.marge_min - 0.0005, part(m));
  }
  if (c.salaries_min != null || c.salaries_max != null) {
    const t = tranche(s.effectif);
    poser(
      `${direSalaries(c)}`,
      t,
      t && t.min >= (c.salaries_min ?? 0) && (c.salaries_max == null || (t.max ?? Infinity) <= c.salaries_max),
      t?.court,
    );
  }
  if (c.investisseur_min != null) {
    const a = s.inv_depuis ? ecartAnnees(s.inv_depuis, aujourdhui) : -1; // « 0 an » demande quand même un investisseur
    poser(
      `Investisseur probable depuis au moins ${pluriel(c.investisseur_min, "an")}`,
      a,
      a >= c.investisseur_min,
      s.inv_depuis ? `depuis ${s.inv_depuis.slice(0, 4)}` : "aucun repéré",
    );
  }
  if (c.sans_procedure)
    poser(
      "Aucune procédure en cours",
      s.procedure,
      !s.procedure && !s.fermee,
      s.procedure ? "procédure ouverte" : s.fermee ? "société fermée" : "aucune trouvée",
    );
  if (c.sans_filiale) poser("Pas une filiale de groupe étranger", 1, !s.filiale, s.filiale ? "filiale probable" : "rien ne l'indique");
  const oui = details.filter((d) => d.etat === "oui").length;
  return { details, oui, total: details.length, manque: details.length - oui };
}
const direSalaries = (c) =>
  c.salaries_min != null && c.salaries_max != null
    ? `${c.salaries_min} à ${c.salaries_max} salariés`
    : c.salaries_min != null
      ? `Au moins ${c.salaries_min} salariés`
      : `Au plus ${c.salaries_max} salariés`;
const CHIFFRES = [
  "ebe_min",
  "ebe_max",
  "ebit_min",
  "ca_min",
  "ca_max",
  "croissance_min",
  "marge_min",
  "salaries_min",
  "salaries_max",
  "investisseur_min",
];
export const sansCritere = (c) => !c.metiers.length && !c.regions.length && CHIFFRES.every((k) => c[k] == null);

export function resumer(c) {
  const m = [];
  if (c.metiers.length)
    m.push(c.metiers.length > 4 ? pluriel(c.metiers.length, "métier") : c.metiers.map((k) => PAR_CLE.get(k).nom.toLowerCase()).join(", "));
  if (c.regions.length) m.push(c.regions.length > 3 ? pluriel(c.regions.length, "région") : c.regions.map((k) => REGIONS[k]).join(", "));
  if (c.ebe_min != null || c.ebe_max != null) m.push(`EBE ${entre(c.ebe_min, c.ebe_max)}`);
  if (c.ebit_min != null) m.push(`EBIT ${entre(c.ebit_min, null)}`);
  if (c.ca_min != null || c.ca_max != null) m.push(`CA ${entre(c.ca_min, c.ca_max)}`);
  if (c.croissance_min != null) m.push(`croissance d'au moins ${part(c.croissance_min)}`);
  if (c.marge_min != null) m.push(`marge d'EBE d'au moins ${part(c.marge_min)}`);
  if (c.salaries_min != null || c.salaries_max != null) m.push(direSalaries(c).toLowerCase());
  if (c.investisseur_min != null) m.push(`investisseur probable depuis ${pluriel(c.investisseur_min, "an")} ou plus`);
  if (c.sans_procedure) m.push("aucune procédure en cours");
  if (c.sans_filiale) m.push("hors filiales de groupes étrangers");
  return m;
}
// La même chose en une phrase, avec sa majuscule et son point.
export const phraseCriteres = (c) => {
  const t = resumer(c).join(", ");
  return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}.` : "Aucun critère posé.";
};
