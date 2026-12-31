// La visite : tout se lit sans compte. Un compte ne sert qu'à garder quelque chose : suivre, écarter, noter, préparer le lundi.
// Les réglages d'une visite tiennent dans le navigateur. Ils sont relus comme une saisie : rien de ce qu'il renvoie n'est cru.
import { EN_LIGNE } from "./config.mjs";
import { lireCriteres, MODELES } from "./criteres.mjs";

export const COOKIE_VISITE = EN_LIGNE ? "__Host-veilleur-visite" : "veilleur-visite",
  DUREE_VISITE = 180 * 86400;
const TAILLE_MAX = 3600,
  LONG_MAX = 2600,
  THEMES = ["auto", "clair", "sombre"];
const CHAMPS = new Set([
  "metier",
  "region",
  "mouvement",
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
  "sans_procedure",
  "sans_filiale",
]);

export function lireVisite(cookie = "") {
  const p = new URLSearchParams(cookie && cookie.length <= TAILLE_MAX ? Buffer.from(cookie, "base64url").toString("utf8") : ""),
    propres = p.get("propres") === "1",
    modele = MODELES.find((m) => m.cle === p.get("modele")) || MODELES[0];
  return {
    p,
    propres,
    theme: THEMES.includes(p.get("theme")) ? p.get("theme") : "auto",
    modele: propres ? null : modele.cle,
    criteres: propres ? lireCriteres(p) : modele.criteres,
  };
}
// Le nouveau contenu du témoin : un thème, un métier de départ, ou les champs du formulaire des critères.
export function ecrireVisite(visite, { theme = visite.theme, modele = null, champs = null }) {
  const p = new URLSearchParams(modele || champs ? "" : visite.p);
  p.set("theme", theme);
  if (modele) p.set("modele", modele);
  if (champs) {
    p.set("propres", "1");
    for (const [k, v] of champs) if (CHAMPS.has(k) && v && v.length <= 24 && !p.has(k, v) && p.toString().length < LONG_MAX) p.append(k, v);
  }
  return Buffer.from(p.toString()).toString("base64url");
}
// Une personne qui visite n'appartient à aucune équipe : l'espace 0 n'existe pas, donc rien n'y est écrit ni lu.
export const visiteur = (v) => ({
  id: 0,
  espace: 0,
  nom: "",
  espace_nom: "",
  role: "visiteur",
  editeur: 0,
  visiteur: true,
  visite_precedente: null,
  theme: v.theme,
  criteres: JSON.stringify(v.criteres),
});
