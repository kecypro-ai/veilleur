// Recherche d'entreprises (registre national, Licence Ouverte) : identité, métier, sociétés dirigeantes.
import { demander } from "./http.mjs";
import { attendre, casse, casseVille, couperNom } from "../outils.mjs";
import { metier } from "../metiers.mjs";
import { roleDe } from "../lecture.mjs";
import { PORTE_UNE_PERSONNE, sembleUnePersonne } from "../noms.mjs";
import { cleSociete } from "../calculs.mjs";
const BASE = "https://recherche-entreprises.api.gouv.fr/search";

// Le registre accepte environ 7 appels par seconde : une file d'attente les espace.
let prochain = 0;
async function appeler(params, { essais = 6, delai = 25_000 } = {}) {
  const maintenant = Date.now(),
    tour = Math.max(maintenant, prochain);
  prochain = tour + 165;
  await attendre(tour - maintenant);
  return (await demander(BASE, { params, essais, delai })).json();
}
export const lienRegistre = (siren) => `https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}`;

const majuscules = (t) => (t || "").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
export const cleRecherche = (...t) =>
  majuscules(t.filter(Boolean).join(" "))
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();

// Fiche du registre → société + organes. Les personnes physiques sont ignorées dès la lecture.
export function versSociete(x) {
  const { nom, enseigne } = couperNom(x.nom_complet || x.nom_raison_sociale);
  const s = x.siege || {};
  const organes = new Map();
  for (const d of x.dirigeants || []) {
    if (d.type_dirigeant !== "personne morale" || !d.denomination) continue;
    const role = roleDe(d.qualite || ""),
      numero = /^\d{9}$/.test(d.siren || "") ? d.siren : null;
    if (role === "suppleant") continue;
    // « SELARL JEAN DUPONT », ou un commissaire aux comptes à son compte : ce nom est celui de quelqu'un. Un numéro suffit à suivre la société ; sans numéro, rien n'est gardé.
    const tu = PORTE_UNE_PERSONNE(d.denomination) || (!numero && sembleUnePersonne(d.denomination));
    if (tu && !numero) continue;
    const nom = tu ? `Société ${numero}` : d.denomination,
      cle = cleSociete(nom) || majuscules(nom);
    organes.set(`${cle}/${role}`, { cle, nom: casse(nom), siren_organe: numero, qualite: d.qualite || "", role });
  }
  return {
    societe: {
      siren: x.siren,
      nom: casse(nom).slice(0, 160),
      enseigne: enseigne ? casse(enseigne).slice(0, 120) : null,
      recherche: cleRecherche(nom, enseigne, x.sigle, x.siren),
      naf: x.activite_principale || null,
      naf25: x.activite_principale_naf25 || null,
      metier: metier(x.activite_principale, x.activite_principale_naf25).cle,
      region: s.region || null,
      departement: s.departement || null,
      ville: s.libelle_commune ? casseVille(s.libelle_commune) : null,
      nature: x.nature_juridique || null,
      creation: x.date_creation?.slice(0, 10) || null,
      effectif: x.tranche_effectif_salarie || null,
      categorie: x.categorie_entreprise || null,
      etat: x.etat_administratif || null,
      finances: x.finances ? JSON.stringify(x.finances) : null,
      effectif_annee: x.annee_tranche_effectif_salarie || null,
      conventions: x.complements?.liste_idcc?.length
        ? JSON.stringify(
            x.complements.liste_idcc
              .map((c) => String(c).padStart(4, "0"))
              .filter((c) => /^\d{4}$/.test(c) && c !== "9999")
              .slice(0, 6),
          )
        : null,
      declare_index: x.complements?.egapro_renseignee ? 1 : 0,
    },
    organes: [...organes.values()],
  };
}
// On ne suit que des sociétés commerciales : ni entreprise individuelle, ni association, ni organisme public.
export const personneSeule = (x) => /^1/.test(x.nature_juridique || "");
export const suivable = (x) => /^5/.test(x.nature_juridique || "") && x.etat_administratif === "A" && x.categorie_entreprise !== "GE";

// presse : quelqu'un attend devant son écran, on renonce plus vite
const PRESSE = { essais: 2, delai: 10_000 };
export async function fiche(siren, presse = false) {
  const r = await appeler({ q: siren, per_page: 1 }, presse ? PRESSE : {});
  return r.results?.find((x) => x.siren === siren) || null;
}
export async function chercher(texte, n = 8) {
  const r = await appeler({ q: texte.slice(0, 100), per_page: Math.min(n, 25) }, PRESSE);
  return r.results || [];
}
// Le nom d'un acheteur public : une commune, un ministère, un hôpital. Le registre oublie les accents, on remet les plus fréquents.
const ACCENTS = new Map(
  [
    "département",
    "région",
    "régional",
    "régionale",
    "université",
    "communauté",
    "agglomération",
    "métropole",
    "ministère",
    "hôpital",
    "hôpitaux",
    "société",
    "école",
    "préfecture",
    "sécurité",
    "santé",
    "énergie",
    "énergies",
    "fédération",
    "académie",
    "intérieur",
    "général",
    "générale",
    "économie",
    "éducation",
    "supérieur",
    "supérieure",
    "études",
    "médical",
    "électricité",
    "réseau",
    "collectivité",
    "coopération",
    "développement",
    "armées",
    "aménagement",
    "intérêt",
    "établissement",
    "établissements",
    "mutualité",
    "numérique",
    "médiathèque",
    "bibliothèque",
    "théâtre",
    "opéra",
    "musée",
    "hébergement",
    "départemental",
    "départementale",
    "hôtel",
    "fédéral",
    "vétérinaire",
  ].map((m) => [m.normalize("NFD").replace(/\p{M}/gu, ""), m]),
);
export const accentuer = (t) =>
  t.replace(/\p{L}+/gu, (m) => {
    const a = ACCENTS.get(m.toLowerCase());
    return !a || m === m.toUpperCase() ? m : /^\p{Lu}/u.test(m) ? a[0].toUpperCase() + a.slice(1) : a;
  });
export async function nomPublic(siren) {
  const x = await fiche(siren);
  return !x || personneSeule(x) ? "" : accentuer(casse(couperNom(x.nom_complet || x.nom_raison_sociale).nom)).slice(0, 160);
}
// Toutes les sociétés actives d'un code d'activité dont le résultat net publié dépasse un seuil.
export async function* univers(code, seuil) {
  for (let page = 1, pages = 1; page <= pages; page++) {
    const r = await appeler({ activite_principale: code, etat_administratif: "A", resultat_net_min: seuil, per_page: 25, page });
    pages = Math.min(r.total_pages || 0, 400);
    yield r.results || [];
  }
}
