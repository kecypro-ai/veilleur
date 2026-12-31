// Pourquoi une société écartée revient. Une fonction pure : la nuit n'écrit rien, tout se recalcule quand on ouvre la page.
// Un fait compte s'il est daté d'après l'écart. Le jour où Veilleur l'a lu n'y change rien.
import { surUnAn } from "./outils.mjs";

const BAISSE = -0.01,
  HAUSSE = 0.03,
  HAUSSE_MAX = 0.8; // en dessous de ces tailles, c'est la vie courante des actions de salariés
const baisse = (e) => (e.nature === "capital_baisse" && e.detail.variation <= BAISSE) || e.nature === "capital_croise";
const hausse = (e) => e.nature === "capital_hausse" && e.detail.variation >= HAUSSE;
const presidence = (e) => e.nature === "presidence_societe" || e.nature === "presidence_personne";
const COMPTE = {
  pas_vendeur: (e) => baisse(e) || hausse(e) || presidence(e) || e.nature === "conseil_entree" || e.nature === "conseil_sortie",
  fonds: (e) => baisse(e) || hausse(e) || presidence(e) || e.nature === "conseil_sortie",
  sans_fonds: (e) => (hausse(e) && e.detail.variation <= HAUSSE_MAX) || e.nature === "conseil_entree",
  filiale: presidence,
};
export const NATURES_RETOUR = [
  "capital_baisse",
  "capital_croise",
  "capital_hausse",
  "presidence_societe",
  "presidence_personne",
  "conseil_entree",
  "conseil_sortie",
];

export function retour(suivi, s, evenements, aujourdhui) {
  if (suivi?.statut !== "ecartee" || suivi.motif === "jamais") return null;
  if (suivi.motif === "petite" && suivi.repere) {
    const r = typeof suivi.repere === "string" ? JSON.parse(suivi.repere) : suivi.repere;
    const valeur = s?.[r.cle]; // sur neuf ou dix-huit mois, le chiffre déposé et le même ramené à douze doivent passer tous les deux
    if (s?.cloture > (r.cloture || "") && valeur != null && Math.min(valeur, surUnAn(valeur, s.mois)) >= r.seuil)
      return {
        cause: "comptes",
        date: s.cloture,
        cle: r.cle,
        valeur,
        ...(s.mois ? { mois: s.mois } : {}),
        avant: r.valeur,
        avant_cloture: r.valeur != null ? r.cloture : null,
        seuil: r.seuil,
      };
  }
  const compte = COMPTE[suivi.motif],
    e =
      compte &&
      evenements
        .filter((x) => x.date > suivi.ecartee && compte(x))
        .sort((a, z) => (a.date < z.date ? 1 : a.date > z.date ? -1 : z.poids - a.poids))[0];
  if (e) return { cause: "mouvement", date: e.date, evenement: e };
  if (suivi.retour && suivi.retour <= aujourdhui) return { cause: "date", date: suivi.retour };
  return null;
}
