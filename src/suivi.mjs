// Le suivi d'une équipe : où en est chaque société, qui s'en occupe, ce qui vient ensuite.
// Une société écartée reste veillée : le motif de l'écart devient la condition de son retour.
import { criteresDe } from "./criteres.mjs";
import { ajouterJours, instant, jourValide } from "./outils.mjs";
import { serieComplete, sourcesComptes } from "./serie.mjs";

export const ETAPES = [
  ["a_regarder", "À regarder"],
  ["a_contacter", "À contacter"],
  ["discussion", "En discussion"],
  ["nda", "NDA signé"],
  ["loi", "LOI"],
  ["conclue", "Conclue"],
  ["ecartee", "Écartée"],
];
export const NOM_ETAPE = Object.fromEntries(ETAPES);
export const EN_COURS = ["loi", "nda", "discussion", "a_contacter", "a_regarder"]; // de la plus avancée à la plus neuve, comme on les parcourt le lundi
export const PROVENANCES = [
  ["veilleur", "Veilleur"],
  ["reseau", "Réseau"],
  ["intermediaire", "Intermédiaire"],
  ["entrante", "Venue à nous"],
  ["liste", "Votre liste"],
  ["autre", "Autre"],
];
export const NOM_PROVENANCE = Object.fromEntries(PROVENANCES);

const AN = 365;
export const MOTIFS = [
  { cle: "petite", nom: "Trop petite", dit: "trop petite", revient: "quand ses comptes passeront votre seuil" },
  {
    cle: "pas_vendeur",
    nom: "Pas vendeur",
    dit: "pas vendeur",
    revient: "si le capital ou la présidence bouge, sinon dans un an",
    dans: AN,
  },
  { cle: "fonds", nom: "Déjà un fonds", dit: "déjà un fonds au capital", revient: "quand le capital bougera" },
  {
    cle: "sans_fonds",
    nom: "Pas d'investisseur à remplacer",
    dit: "pas d'investisseur à remplacer",
    revient: "si un investisseur semble entrer",
  },
  { cle: "filiale", nom: "Filiale d'un groupe", dit: "filiale d'un groupe", revient: "si la présidence change" },
  { cle: "chere", nom: "Trop chère", dit: "trop chère", revient: "dans un an", dans: AN },
  { cle: "autre", nom: "Autre raison", dit: "autre raison", revient: "dans un an", dans: AN },
  { cle: "jamais", nom: "Pour de bon", dit: "pour de bon", revient: "" },
];
export const MOTIF = new Map(MOTIFS.map((m) => [m.cle, m]));

/* ---------- Trop petite, mais par rapport à quoi ? Le seuil vient des critères de l'espace. ---------- */
const PARUTION = 200; // des comptes clos paraissent environ sept mois plus tard
export function reperer(comptes, criteres, ecartee, aujourdhui) {
  const serie = serieComplete(comptes),
    c = criteresDe(criteres);
  // un écart daté du passé se juge avec les comptes connus à cette date
  const connus = ecartee >= aujourdhui ? serie : serie.filter((e) => e.cloture <= ajouterJours(ecartee, -PARUTION)),
    dernier = (k) => connus.findLast((e) => e[k] != null) || null;
  // le premier minimum que la société n'atteint pas : c'est lui qui la rend trop petite
  const minimums = [
      ["ebe", c.ebe_min],
      ["ebit", c.ebit_min],
      ["ca", c.ca_min],
    ].filter(([, v]) => v),
    [cle, voulu] = minimums.find(([k, v]) => dernier(k)?.[k] < v) || minimums[0] || ["ebe", 1e6],
    der = dernier(cle),
    valeur = der ? der[cle] : null;
  // déjà au-dessus du seuil de l'espace, et pourtant jugée trop petite : elle devra faire moitié mieux
  return {
    cle,
    seuil: valeur >= voulu ? Math.ceil((valeur * 1.5) / 1e5) * 1e5 : voulu,
    cloture: der?.cloture || connus.at(-1)?.cloture || null,
    valeur,
  };
}

const COLONNES = [
  "statut",
  "depuis",
  "maj",
  "par",
  "motif",
  "qui",
  "suite",
  "echeance",
  "source",
  "precision",
  "ecartee",
  "retour",
  "repere",
];
function ecrire(b, x) {
  const qui = x.qui != null ? (b.valeur("SELECT id FROM utilisateur WHERE id = ? AND espace = ?", x.qui, x.espace) ?? null) : null;
  b.faire(
    `INSERT INTO suivi (espace, siren, ${COLONNES.join(", ")}) VALUES (?, ?, ${COLONNES.map(() => "?").join(", ")}) ON CONFLICT DO UPDATE SET ${COLONNES.map((c) => `${c} = excluded.${c}`).join(", ")}`,
    x.espace,
    x.siren,
    ...COLONNES.map((c) => (c === "qui" ? qui : (x[c] ?? null))),
  );
}
const lireSuivi = (b, espace, siren) => b.un("SELECT * FROM suivi WHERE espace = ? AND siren = ?", espace, siren);
const raconter = (b, espace, siren, avant, vers, motif, par, quand) =>
  b.faire(
    "INSERT INTO etape (espace, siren, de, vers, motif, par, quand, avant) VALUES (?,?,?,?,?,?,?,?)",
    espace,
    siren,
    avant?.statut ?? null,
    vers,
    motif ?? null,
    par,
    quand,
    avant ? JSON.stringify(avant) : null,
  );

/* ---------- Changer d'étape : une ligne dans le suivi, une ligne dans l'histoire ---------- */
export function changerEtape(
  b,
  {
    espace,
    siren,
    vers,
    par = null,
    qui = null,
    criteres = "",
    motif = null,
    precision,
    ecartee = null,
    retour = null,
    provenance = "veilleur",
    aujourdhui,
    quand = instant(),
  },
) {
  if (!NOM_ETAPE[vers]) throw new Error("étape inconnue");
  if (vers === "ecartee" && !MOTIF.has(motif)) throw new Error("un écart a toujours un motif");
  return b.transaction(() => {
    const avant = lireSuivi(b, espace, siren),
      x = { ...(avant || { espace, siren, depuis: quand, qui, source: provenance }), statut: vers, maj: quand, par };
    if (vers === "ecartee") {
      const m = MOTIF.get(motif),
        jour = jourValide(ecartee) && ecartee < aujourdhui ? ecartee : aujourdhui;
      Object.assign(x, {
        motif,
        ecartee: jour,
        suite: null,
        echeance: null,
        precision: precision || null,
        retour: motif === "jamais" ? null : jourValide(retour) || (m.dans ? ajouterJours(jour, m.dans) : null),
        repere: motif === "petite" ? JSON.stringify(reperer(sourcesComptes(b, siren), criteres, jour, aujourdhui)) : null,
      });
    } else
      Object.assign(x, {
        motif: null,
        ecartee: null,
        retour: null,
        repere: null,
        ...(avant?.statut === "ecartee" ? { precision: null } : {}),
      });
    if (avant?.statut !== vers || vers === "ecartee") raconter(b, espace, siren, avant, vers, x.motif, par, quand);
    ecrire(b, x);
    return lireSuivi(b, espace, siren);
  });
}
export function retirer(b, { espace, siren, par }) {
  return b.transaction(() => {
    const avant = lireSuivi(b, espace, siren);
    if (!avant) return false;
    raconter(b, espace, siren, avant, "retiree", null, par, instant());
    b.faire("DELETE FROM suivi WHERE espace = ? AND siren = ?", espace, siren);
    return true;
  });
}
// Remet exactement ce qu'il y avait avant le dernier changement.
export function annuler(b, { espace, siren }) {
  return b.transaction(() => {
    const e = b.un("SELECT * FROM etape WHERE espace = ? AND siren = ? ORDER BY id DESC LIMIT 1", espace, siren);
    if (!e) return false;
    if (e.avant) ecrire(b, JSON.parse(e.avant));
    else b.faire("DELETE FROM suivi WHERE espace = ? AND siren = ?", espace, siren);
    b.faire("DELETE FROM etape WHERE id = ?", e.id);
    return true;
  });
}
// Qui s'en occupe, la prochaine étape et sa date : rien n'est obligatoire.
export function prevoir(b, { espace, siren, qui, suite, echeance, provenance, precision, par }) {
  const x = lireSuivi(b, espace, siren);
  if (!x || x.statut === "ecartee") return false;
  ecrire(b, {
    ...x,
    qui: Number(qui) || null,
    suite: suite || null,
    echeance: jourValide(echeance),
    source: NOM_PROVENANCE[provenance] ? provenance : x.source,
    precision: precision === undefined ? x.precision : precision || null,
    maj: instant(),
    par,
  });
  return true;
}
