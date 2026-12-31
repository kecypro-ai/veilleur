// Les annonces « Ventes et cessions » disent deux choses très différentes sous le même titre :
//  - une activité est vendue : qui vend, qui achète, à quel prix ;
//  - deux sociétés PRÉPARENT une fusion, un apport ou une scission : qui absorbe, qui disparaît.
// Le rôle de chacun se décide en comparant les numéros SIREN, jamais par l'ordre dans lequel l'annonce les cite.
import { lireProjet, nomPropre, plat } from "./fusions.mjs";
import { texteSansPersonne } from "./noms.mjs";
import { sirenValide } from "./outils.mjs";

const json = (x) => {
  if (x == null || typeof x === "object") return x ?? null;
  try {
    return JSON.parse(x);
  } catch {
    return null;
  }
};
const liste = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const chiffres = (t) => String(t ?? "").replace(/\D/g, "");

/* ---------- Le prix : « 3283383, 58 Euros », « 1.057.401 € », « 151.000,00 EUR » ---------- */
export function lireMontant(t) {
  const m = /(?:prix|moyennant|[ée]valu|estim|montant)[^\d]{0,80}(\d[\d\s.,]*)\s*(?:euros?\b|€|EUR\b)/i.exec(plat(t));
  if (!m) return null;
  let x = m[1].replace(/\s/g, "").replace(/[.,]+$/, "");
  const point = x.lastIndexOf("."),
    virgule = x.lastIndexOf(",");
  if (point >= 0 && virgule >= 0) x = point > virgule ? x.replace(/,/g, "") : x.replace(/\./g, "").replace(",", ".");
  else if (virgule >= 0) x = /^\d{1,3}(?:,\d{3})+$/.test(x) ? x.replace(/,/g, "") : x.replace(",", ".");
  else if (point >= 0 && /^\d{1,3}(?:\.\d{3})+$/.test(x)) x = x.replace(/\./g, "");
  const v = Number(x);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/* ---------- L'annonce, vue par une des sociétés qu'elle concerne ---------- */
export function lireOperation(a, siren) {
  const acte = json(a.acte) || {},
    texte = [acte.descriptif].flat().filter(Boolean).join(" ");
  const acheteurs = liste(json(a.listepersonnes)?.personne),
    vendeurs = liste(json(a.listeprecedentproprietaire)?.personne);
  const numero = (p) => chiffres(p?.numeroImmatriculation?.numeroIdentification),
    ici = acheteurs.find((p) => numero(p) === siren);
  const nous =
    ici?.denomination ||
    vendeurs.find((p) => numero(p) === siren)?.denomination ||
    (acheteurs.length === 1 && !numero(acheteurs[0]) ? acheteurs[0].denomination : "") ||
    "";
  const categorie = String(acte.vente?.categorieVente || "").slice(0, 160);
  const projet = lireProjet(texte, siren, nous);
  if (projet) return { categorie, ...projet };
  const vend = vendeurs.some((p) => numero(p) === siren) && !ici,
    enFace = (vend ? acheteurs : vendeurs).filter((p) => numero(p) !== siren),
    p = enFace[0];
  const fonds = liste(json(a.listeetablissements)?.etablissement),
    origine = fonds
      .map((f) => f?.origineFonds)
      .filter(Boolean)
      .join(" ; ");
  const activite = texteSansPersonne(fonds.map((f) => f?.activite).find(Boolean));
  const nom = p?.denomination && p.typePersonne !== "pp" ? nomPropre(p.denomination, p.typePersonne === "pm") : null,
    S = numero(p); // « pp » : l'annonce dit elle-même que c'est quelqu'un
  return {
    categorie,
    achat: true,
    role: vend ? "vend" : "achete",
    autre: p ? { nom, siren: sirenValide(S) ? S : null, ...(p.typePersonne === "pp" || (!nom && p.nom) ? { personne: true } : {}) } : null,
    prix: lireMontant(origine) ?? lireMontant(texte),
    apport: /^apport/i.test(categorie) || /\bapport\b/i.test(origine),
    activite: activite ? raccourcir(activite) : null,
  };
}
// Une activité tient en une ligne : la première phrase, sans les formules d'usage.
function raccourcir(t, max = 110) {
  let x = t
    .replace(/\s*"\s*/g, " ")
    .replace(/^["«\s:]+|["»\s.;,:]+$/g, "")
    .trim();
  for (let i = 0; i < 4; i++)
    x = x
      .replace(
        /^(?:un[e]?\s+|l[ae]\s+|l['’]|partiellement\s+|en France\s+)*(?:(?:achat|cession|vente|exploitation)\s+(?:de\s+|d['’])(?:la\s+|une?\s+|l['’])?)?(?:partie d'activit[ée] concern[ée]e|fonds(?: de commerce)?(?: artisanal)?|branche(?: compl[èe]te(?: et autonome)?)?(?: d'activit[ée]s?)?|partie de son fonds de commerce|constituant|relati(?:f|ve)s?|dans le domaine|p[ôo]le|activit[ée]s?)\s*(?:de la |de l['’]|du |des |de |d['’]|à l['’]|à la |aux? |le |:)?\s*/i,
        "",
      )
      .replace(/^(?:exploitation|commercialisation)\s+(?:de la |de l['’]|du |des |de |d['’])(?=\p{L})/iu, (m) => m)
      .trim();
  if (/^(?:s'appliquant|la clientèle|le droit)/i.test(x)) return null;
  if (x.length <= max) return x || null;
  const coupe = x.slice(0, max),
    bout = Math.max(coupe.lastIndexOf(", "), coupe.lastIndexOf(" ; "), coupe.lastIndexOf(". "));
  return bout > 40 ? coupe.slice(0, bout) : `${coupe.slice(0, coupe.lastIndexOf(" "))}…`;
}
