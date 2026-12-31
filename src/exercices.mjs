// Les comptes déposés → une série propre, un point par clôture.
// Le fichier public contient des fautes de saisie. On corrige ce qui est certain, on tait ce qui est impossible, et on garde la trace des deux.
import { ecartJours } from "./outils.mjs";

const CA_MAX = 3e9; // au-dessus, dans nos métiers, c'est une faute : une société y vendrait 112 milliards
const VOISIN = 800,
  CA_VOISIN = 1e6; // une année voisine est à moins de 800 jours ; pour juger l'unité, elle doit peser au moins un million
const ECART_EBE = 0.4; // EBE et EBIT séparés de plus de 40 % du CA : l'un des deux est faux
const CA_COMPARABLE = 1e5,
  FOIS_CROISSANCE = 4; // partir de presque rien, ou faire quatre fois mieux en un an : ce n'est plus une croissance, une activité a changé de société
const MONTANTS = ["ebe", "ebit", "rn"];

// Les grandes sociétés déposent parfois en milliers d'euros : leur CA tombe alors, d'une année à l'autre, à un millième.
// On découpe la série là où le CA saute. Un morceau n'est corrigé que si TOUTES ses années voisines disent la même chose.
function remettreEnEuros(serie) {
  const L = serie.filter((e) => e.ca > 0),
    morceaux = [];
  const colle = (a, b) => b.ca / a.ca < 20 && b.ca / a.ca > 1 / 20;
  for (const e of L) {
    const m = morceaux.at(-1);
    if (m && colle(m.at(-1), e)) m.push(e);
    else morceaux.push([e]);
  }
  const memeUnite = (e) => e.rn != null && Math.abs(e.rn) <= 1.5 * e.ca;
  const fois = (voisine, e) =>
    voisine && voisine.ca >= CA_VOISIN && Math.abs(ecartJours(voisine.cloture, e.cloture)) < VOISIN ? voisine.ca / e.ca : null;
  const aCorriger = morceaux.filter((m, i) => {
    const avant = morceaux[i - 1]?.at(-1),
      apres = morceaux[i + 1]?.[0],
      bords = [avant && fois(avant, m[0]), apres && fois(apres, m.at(-1))].filter((x) => x != null);
    if (bords.length === 2) return bords.every((x) => x > 333 && x < 3000);
    // au bout de la série il n'y a qu'une voisine : il faut un rapport proche de mille, une grande société, et un résultat dans la même unité
    return (
      bords.length === 1 &&
      bords[0] > 600 &&
      bords[0] < 1700 &&
      m.some(memeUnite) &&
      m.every((e) => e.ca >= 1e3 && (e.rn == null || memeUnite(e) || Math.abs(e.rn) >= 10 * e.ca))
    );
  });
  for (const e of aCorriger.flat()) {
    // les autres montants : en milliers aussi s'ils vont avec le CA, déjà en euros s'ils sont bien plus gros, illisibles entre les deux
    for (const k of MONTANTS)
      if (e[k] != null) {
        const v = Math.abs(e[k]);
        if (v <= 1.5 * e.ca) e[k] *= 1000;
        else if (v < 10 * e.ca) e[k] = null;
      }
    e.ca *= 1000;
    e.corrige = true;
  }
}

function nettoyer(e) {
  if (e.ca > CA_MAX) {
    Object.assign(e, { illisible: e.ca, ca: null, ebe: null, ebit: null, rn: null, clients_jours: null });
    return;
  }
  // un zéro exact à côté de vrais chiffres veut dire « non renseigné »
  if (e.ca === 0) e.ca = null;
  if (e.ca == null) e.ebe = null; // sans CA, l'EBE du fichier est calculé comme si la société n'avait rien vendu
  if (e.ca > 0 && e.consolide && e.ebit === 0) e.ebit = null;
  if (e.ca > 0 && e.rn === 0) e.rn = null;
  if (e.ca > 0 && e.ebe != null && (e.ebe === e.ca || (e.ebit != null && Math.abs(e.ebe - e.ebit) > ECART_EBE * e.ca))) {
    e.ebe = null;
    e.ebe_illisible = true;
  }
  if (e.autonomie != null && ((e.autonomie >= 0 && e.autonomie < 1) || e.autonomie > 100)) e.autonomie = null;
  if (e.clients_jours != null && (e.clients_jours <= 0 || e.clients_jours > 366)) e.clients_jours = null;
}

/* La durée d'un exercice n'est écrite nulle part dans ces fichiers : elle se déduit de la clôture d'avant.
   Six mois à côté de douze, ce n'est ni une croissance ni une chute. Rien quand l'exercice fait une année, ou quand on ne peut pas savoir.
   Plus de douze mois : un exercice plus long, ou une année jamais déposée. Les deux se ressemblent, on ne tranche pas. */
const PLEINE = [350, 381],
  DUREE_MAX = 714; // 52 ou 53 semaines comprises ; au-delà de 23 mois et demi, c'est plutôt une année qui manque
export function moisDe(cloture, memes, autres = [], creation = null) {
  const ecart = (d) => ecartJours(d, cloture),
    pleine = (j) => j >= PLEINE[0] && j <= PLEINE[1],
    derniere = (l) =>
      l
        .map(ecart)
        .filter((j) => j >= 20)
        .sort((a, b) => a - b)[0] ?? null;
  let j = derniere(memes);
  if (j == null || j > PLEINE[1]) {
    // un trou dans les comptes : les annonces de dépôt donnent peut-être la clôture qui manque
    if (autres.some((d) => pleine(ecart(d)))) return null;
    // une date isolée dans une annonce est souvent une faute de saisie : elle ne compte que si une année pleine la précède
    const a = derniere(autres.filter((d) => [...memes, ...autres].some((x) => pleine(ecartJours(x, d)))));
    if (a != null && (j == null || a < j)) j = a;
  }
  if (j == null && creation) j = derniere([creation]);
  return j == null || j > DUREE_MAX || pleine(j) ? null : Math.max(1, Math.round(j / 30.44));
}

// Les comptes d'un groupe disent plus que ceux de la société seule. Mais un groupe qui ne publie plus les siens depuis plus d'un an laisse la place : récent vaut mieux que large.
const RETARD_GROUPE = 400;
// `clotures` : les dates connues par les annonces de dépôt. `creation` : le premier exercice part de là.
export function serieComptes(exercices, finances, { clotures = [], creation = null } = {}) {
  const consolides = exercices.filter((e) => e.bilan === "K"),
    propres = exercices.filter((e) => e.bilan !== "K"),
    dernier = (l) => l.reduce((d, e) => (e.cloture > d ? e.cloture : d), "");
  const choix =
    consolides.length > 1 && (!propres.length || ecartJours(dernier(consolides), dernier(propres)) <= RETARD_GROUPE) ? consolides : propres;
  const parCloture = new Map();
  for (const e of [...(choix.length ? choix : exercices)].sort((a, b) => (a.bilan === "S" ? -1 : 1) - (b.bilan === "S" ? -1 : 1)))
    parCloture.set(e.cloture, e);
  const serie = [...parCloture.values()]
    .sort((a, b) => (a.cloture < b.cloture ? -1 : 1))
    .map((e) => {
      const masque = !e.ca && !e.ebit; // CA confidentiel : zéro dans le fichier public
      return {
        cloture: e.cloture,
        consolide: e.bilan === "K",
        simplifie: e.bilan === "S",
        masque,
        ca: masque ? null : e.ca,
        ebe: masque ? null : e.ebe,
        ebit: masque ? null : e.ebit,
        rn: e.rn,
        autonomie: e.autonomie,
        endettement: e.endettement,
        clients_jours: masque ? null : e.clients_jours,
        ...(e.corrige ? { corrige: true } : {}),
        ...(e.du_bilan ? { du_bilan: true } : {}),
      };
    });
  // un montant impossible s'écarte d'abord : comparées à lui, ses voisines justes passeraient pour des milliers
  serie.filter((e) => e.ca > CA_MAX).forEach(nettoyer);
  remettreEnEuros(serie);
  serie.forEach(nettoyer);
  const memes = [...parCloture.keys()],
    autres = [...clotures, ...exercices.map((e) => e.cloture)].filter((d) => !parCloture.has(d));
  for (const e of serie) {
    e.mois = moisDe(e.cloture, memes, autres, creation);
    if (e.mois) e.clients_jours = null;
  } // des jours de CA comptés sur une année pleine
  // Le registre a parfois une année de plus que le fichier des ratios.
  for (const [an, f] of Object.entries(finances || {})) {
    if (!f || serie.some((e) => e.cloture.slice(0, 4) >= an) || (f.ca == null && f.resultat_net == null) || f.ca > CA_MAX) continue;
    serie.push({
      cloture: `${an}-12-31`,
      approchee: true,
      consolide: false,
      masque: f.ca == null,
      ca: f.ca || null,
      ebe: null,
      ebit: null,
      rn: f.resultat_net ?? null,
      autonomie: null,
      endettement: null,
      clients_jours: null,
    });
  }
  serie.sort((a, b) => (a.cloture < b.cloture ? -1 : 1));
  serie.forEach((e, i) => {
    const p = serie.slice(0, i).findLast((x) => {
        const j = ecartJours(x.cloture, e.cloture);
        return j > 330 && j < 400;
      }),
      pareils = p && !p.mois && !e.mois,
      avant = serie[i - 1];
    e.croissance = pareils && comparables(p, e) ? e.ca / p.ca - 1 : null;
    e.saut = pareils && comparables(p, e, Infinity) && e.croissance == null ? p.ca : null;
    // deux durées différentes : pas de croissance, mais un rythme par an depuis la dernière année pleine
    e.heurt = (e.mois || avant?.mois) && comparables(avant || {}, e, Infinity) ? e.mois || avant.mois : null;
    const plein = e.heurt && !e.mois ? serie.slice(0, i).findLast((x) => !x.mois && x.ca > 0) : null,
      ans = plein && ecartJours(plein.cloture, e.cloture) / 365.25;
    e.rythme =
      plein && ans < 3.2 && comparables(plein, e, ans) ? { taux: (e.ca / plein.ca) ** (1 / ans) - 1, depuis: plein.cloture } : null;
    e.marge = e.ca > 0 && e.ebit != null && Math.abs(e.ebit) <= e.ca ? e.ebit / e.ca : null;
  });
  return serie;
}
// Deux années se comparent si elles comptent la même chose : groupe avec groupe, et jamais le registre avec le fichier des comptes.
export const comparables = (avant, apres, ans = 1) =>
  avant.ca >= CA_COMPARABLE &&
  apres.ca > 0 &&
  apres.ca < avant.ca * FOIS_CROISSANCE ** ans &&
  avant.consolide === apres.consolide &&
  !!avant.approchee === !!apres.approchee;

/* Une seule année de comptes de groupe ne fait pas une série : la fiche garde les comptes de la société seule, et montre le groupe à côté.
   Seulement s'il est récent, et nettement plus gros : sinon c'est la même chose dite deux fois. Son EBE est calculé par le fichier public, souvent faux : il est laissé de côté. */
const GROUPE_FOIS = 1.3,
  GROUPE_CA_MIN = 1e6;
export function anneeDuGroupe(exercices, serie) {
  const der = serie.at(-1),
    k = exercices
      .filter((e) => e.bilan === "K")
      .sort((a, b) => (a.cloture < b.cloture ? -1 : 1))
      .at(-1);
  if (!k || !der || serie.some((e) => e.consolide) || ecartJours(k.cloture, der.cloture) > RETARD_GROUPE) return null;
  const [g] = serieComptes([k]),
    seule = serie.findLast((e) => e.ca > 0);
  if (!(g.ca >= GROUPE_CA_MIN) || (seule && g.ca < GROUPE_FOIS * seule.ca)) return null;
  return { cloture: g.cloture, ca: g.ca, ebit: g.ebit, rn: g.rn };
}
