// Toutes les sources des comptes d'une société, réunies en une seule série, un point par clôture.
// 1. Le fichier des chiffres clés (INPI et BCE) donne CA, EBE, EBIT et résultat net.
// 2. Les bilans ligne par ligne comblent ses trous : un exercice absent, un résultat noté zéro alors qu'il est déposé.
// 3. Le capital publié au journal officiel, comparé à celui du bilan, dit si la société a déposé en euros, en milliers ou en millions.
import { anneeDuGroupe, serieComptes } from "./exercices.mjs";
import { deballer, joindre, jugerUnite, lireLiasse } from "./liasse.mjs";

const MONTANTS = ["ca", "ebe", "ebit", "rn"];
// Le bilan est en milliers. Le fichier des chiffres clés l'est d'habitude aussi, mais pas toujours, ni pour tous ses montants : chacun est comparé à la même case du bilan avant d'être multiplié.
const voisins = (a, b) => Math.abs(a / b - 1) < 0.05;
function enEuros(e, d, fois) {
  const dit = (k) => (!e[k] || !d[k] ? null : voisins(e[k], d[k]) ? fois : voisins(e[k], d[k] * fois) ? 1 : null),
    vus = [...new Set(MONTANTS.map(dit).filter(Boolean))],
    commun = vus.length > 1 ? null : (vus[0] ?? fois); // sans repère, tout va comme le bilan ; deux échelles à la fois, on ne devine pas
  for (const k of MONTANTS) {
    if (!e[k]) {
      if (d[k]) e[k] = d[k] * fois;
      continue;
    }
    const x = dit(k) ?? commun;
    e[k] = x ? e[k] * x : null;
    if (x !== 1) e.corrige = true;
  }
  if (e.du_bilan) e.corrige = true;
}
function corriger({ exercices = [], liasses = [], capitaux = [] }) {
  const L = liasses.map((l) => ({ ...l, ...jugerUnite(l, capitaux) })),
    par = new Map(exercices.map((e) => [`${e.cloture}/${e.bilan}`, { ...e }]));
  for (const l of L) {
    const cle = `${l.cloture}/${l.bilan}`,
      d = lireLiasse(l.lignes, l.bilan, { bilan: l.ub / l.ur, resultat: 1 });
    let e = par.get(cle);
    if (!e) {
      if (!d.solide || MONTANTS.every((k) => d[k] == null)) continue;
      e = {
        cloture: l.cloture,
        bilan: l.bilan,
        ca: 0,
        ebe: null,
        ebit: null,
        rn: null,
        autonomie: d.propres != null && d.total > 0 ? (100 * d.propres) / d.total : null,
        endettement: null,
        clients_jours: null,
        du_bilan: true,
      };
      par.set(cle, e);
    }
    if (l.ur > 1) enEuros(e, d, l.ur);
    else for (const k of MONTANTS) if (!e[k] && d[k]) e[k] = d[k];
  }
  return { L, exercices: [...par.values()] };
}
export function serieComplete({ finances = null, clotures = [], creation = null, ...sources }) {
  const { L, exercices } = corriger(sources);
  return joindre(serieComptes(exercices, finances, { clotures: [...clotures, ...L.map((l) => l.cloture)], creation }), L);
}
// Les mêmes exercices, remis en euros : ceux de la société, puis ceux de son groupe.
export function exercicesEnEuros(sources) {
  const { exercices } = corriger(sources);
  return ["C", "K"].flatMap((forme) =>
    serieComptes(
      exercices.filter((e) => (e.bilan === "K") === (forme === "K")),
      null,
    ).map((e) => ({ cloture: e.cloture, bilan: forme, ca: e.ca, rn: e.rn })),
  );
}
export const groupeDe = (sources, serie) => anneeDuGroupe(corriger(sources).exercices, serie);

const capital = (a) => a.faits.capital > 0 && !a.faits.variable && a.type !== "annulation";
export const capitauxDe = (annonces) =>
  annonces
    .filter(capital)
    .map((a) => ({ date: a.date, capital: a.faits.capital }))
    .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));

// Les mêmes, lues dans la base.
export const liassesDe = (b, siren) =>
  b
    .tous("SELECT cloture, bilan, confidentialite, lignes FROM liasse WHERE siren = ? ORDER BY cloture", siren)
    .map((l) => ({ ...l, lignes: deballer(l.lignes) }));
const DEPOTS = "SELECT json_extract(detail, '$.cloture') AS cloture FROM evenement WHERE siren = ? AND nature = 'comptes'";
export function sourcesComptes(b, siren, evenements = null) {
  const annonces = b
      .tous("SELECT date, type, faits FROM annonce WHERE siren = ? AND faits LIKE '%\"capital\"%' ORDER BY date, id", siren)
      .map((a) => ({ ...a, faits: JSON.parse(a.faits) })),
    s = b.un("SELECT finances, creation FROM societe WHERE siren = ?", siren),
    depots = evenements ? evenements.filter((e) => e.nature === "comptes").map((e) => e.detail) : b.tous(DEPOTS, siren);
  return {
    exercices: b.tous("SELECT * FROM exercice WHERE siren = ? ORDER BY cloture", siren),
    liasses: liassesDe(b, siren),
    capitaux: capitauxDe(annonces),
    finances: s?.finances ? JSON.parse(s.finances) : null,
    clotures: depots.map((d) => d.cloture).filter(Boolean),
    creation: s?.creation || null,
  };
}
