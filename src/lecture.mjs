// Lit une annonce légale brute (BODACC) et n'en garde que des faits sur des SOCIÉTÉS.
// Règle absolue : aucun nom de personne physique ne sort de ce fichier.

import { nomDeSociete, reparer, texteSansPersonne } from "./noms.mjs";
import { lireOperation } from "./operations.mjs";
import { lireModification } from "./fusions.mjs";
import { jourEcrit } from "./outils.mjs";

const json = (x) => {
  if (x == null || typeof x === "object") return x ?? null;
  try {
    return JSON.parse(x);
  } catch {
    return null;
  }
};
export const sirensDe = (a) => [
  ...new Set(
    (Array.isArray(a.registre) ? a.registre : String(a.registre || "").split(","))
      .map((r) => r.replace(/\D/g, ""))
      .filter((r) => r.length === 9),
  ),
];
export const sirenDe = (a) => sirensDe(a)[0] || null;
export const VENTE = "Ventes et cessions";

const ROLES = [
  ["president", /^pr[ée]sident(?:e)?(?: de (?:la )?(?:sas|soci[ée]t[ée])(?: par actions simplifi[ée]e)?)?$/i],
  ["suppleant", /commissaire aux comptes suppl[ée]ant/i],
  ["commissaire", /commissaire aux comptes/i],
  ["conseil", /administrateur|membre d|censeur|vice|pr[ée]sident d|observateur|conseil/i],
  ["direction", /directeur|g[ée]n[ée]ral|directoire/i],
  ["gerant", /g[ée]rant/i],
  ["associe", /associ[ée]/i],
];
export const roleDe = (t) => (ROLES.find(([, r]) => r.test(t.trim())) || ["autre"])[0];
// Du plus long au plus court : sert quand l'annonce colle le rôle et le nom sans deux-points.
const DEBUT_ROLE =
  /^((?:Pr[ée]sident(?:e)?(?: du (?:conseil(?: d'administration| de surveillance| de direction)?|directoire|comit[ée](?: [a-zéè' ]+?)?))?|Vice-pr[ée]sident[^A-Z]*|Directeur g[ée]n[ée]ral(?: d[ée]l[ée]gu[ée])?|Directeur|Administrateur(?: repr[ée]sentant [a-zéè' ]+)?|Membre d[ue] [a-zéè' ]+?|Commissaire aux comptes(?: titulaire| suppl[ée]ant)?|G[ée]rant(?:e)?|Associ[ée](?: en nom| commandit[ée]| [a-zéè' ]+?)?|Liquidateur|Censeur|Observateur|Responsable (?:en France(?: et [àa] l'[ée]tranger)?|[àa] l'[ée]tranger)|Personne ayant le pouvoir [a-zéèàê' ]+?soci[ée]t[ée])(?: et (?:Administrateur|Membre du Directoire|Directeur g[ée]n[ée]ral))?)\s+(?=[A-ZÀ-Ý0-9&"(])/;

const COUPE =
  /\s*;\s*|,\s*(?=(?:nomination|modification) d)|,\s*(?=[A-ZÉ][^,;:]{2,80} partant\s*:)|[,.]\s+(?=(?:Pr[ée]sident|Vice-[Pp]r[ée]sident|Directeur|Administrateur|G[ée]rant|(?:Co-c|C)ommissaire|Membre|Associ[ée]|Responsable|Liquidateur|Censeur|Observateur|Contr[ôo]leur)[^,;:.]{0,80}\s?:\s)|(?<!\b(?:et|du|de la|de))\s+(?=(?:Pr[ée]sident|Vice-[Pp]r[ée]sident|Directeur|Administrateur|G[ée]rant|(?:Co-c|C)ommissaire|Membre|Associ[ée]|Responsable|Liquidateur|Censeur|Observateur|Contr[ôo]leur)[^,;:.A-ZÀ-Ý]{0,80}\s?:\s)/;

// « Président : X ; Directeur général partant : Y » → [{ sens, role, nom }] ; nom = null pour une personne.
export function lireAdministration(brut) {
  let t = reparer(String(brut || ""))
    .replace(/&quot;?/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&(?:apos|#0?39);/g, "'")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return [];
  // « X devient président représenté(e) par DUPONT Jean nom d'usage : DUPONT. » : la phrase ne se lit qu'une fois le représentant retiré
  if (/\sdevient\s/.test(t))
    t = t.replace(/\s+repr[ée]sent[ée](?:\(e\)|e)?s? par\s.*?(?=(?<!(?<!\p{L})(?:MM?|Mr|Mme|Mlle|Dr|Me|\p{Lu}))\.\s+\p{Lu}|\.?$)/gu, ""); // le point de « M. » ne finit pas la phrase
  const sortie = [];
  const garder = (sens, role, noms) => {
    const r = roleDe(role);
    if (r === "suppleant") return;
    // ancien format : « administrateurs : DUPONT (Jean), ALPHA (SAS), MARTIN (Paul) »
    const liste = /\)\s*,/.test(noms) ? noms.split(/(?<=\))\s*,\s*/).map((x) => (/\)\s*$/.test(x) ? x : "")) : [noms];
    for (const nom of liste) sortie.push({ sens, role: r, nom: nom ? nomDeSociete(nom) : null });
  };
  if (/\s(?:n'est plus|devient|reste)\s/.test(t)) {
    for (const m of t.matchAll(/(?:^|\.\s+)(.+?)\s(n'est plus|devient|reste)\s([^.;:]+)(?=\.|;|$)/g))
      garder(m[2] === "devient" ? "arrive" : m[2] === "reste" ? "est" : "part", m[3], m[1]);
    if (sortie.length) return sortie;
  }
  for (const s of t
    .split(COUPE)
    .map((x) => x.trim())
    .filter(Boolean)) {
    let m;
    if ((m = /^nomination (?:du |de l'|de la |des )(.+?)\s*:\s*(.+)$/i.exec(s))) garder("arrive", m[1], m[2]);
    else if ((m = /^modification (?:du |de l'|de la |des )(.+)$/i.exec(s))) {
      const r = DEBUT_ROLE.exec(m[1]);
      if (r) garder("est", r[1], m[1].slice(r[0].length));
    } else if ((m = /^(.+?) partant\s*:\s*(.+)$/i.exec(s))) garder("part", m[1], m[2]);
    else if ((m = /^partant\s+(.+?)\s*:\s*(.+)$/i.exec(s))) garder("part", m[1], m[2]);
    else if ((m = /^([^:]{3,90}?)\s*:\s*(.+)$/.exec(s))) garder("est", m[1], m[2]);
  }
  return sortie;
}

const numeroAnnonce = (p) =>
  p?.numeroParution && p?.numeroAnnonce
    ? `${(/BODACC\s*([ABC])/i.exec(p.nomPublication || "") || [, ""])[1]}${p.numeroParution}${p.numeroAnnonce}`
    : null;

const personnes = (x) => {
  const p = json(x)?.personne;
  return p == null ? [] : Array.isArray(p) ? p : [p];
};
const numeroDe = (p) => String(p?.numeroImmatriculation?.numeroIdentification || "").replace(/\D/g, "");

// Une vente ou une fusion concerne plusieurs sociétés : une entrée pour chacune, vue de son côté.
export function lireAnnonces(a) {
  const L = a.familleavis_lib === VENTE ? sirensDe(a).map((s, i) => lireAnnonce(a, s, i ? `~${s}` : "")) : [lireAnnonce(a)];
  return L.filter(Boolean);
}

// L'annonce brute → { id, siren, date, famille, type, precedente, faits }, ou null si elle ne concerne pas une société.
export function lireAnnonce(a, siren = sirenDe(a), suite = "") {
  if (!siren) return null;
  const vente = a.familleavis_lib === VENTE,
    precedente = numeroAnnonce(json(a.parutionavisprecedent));
  const base = {
    id: a.id + suite,
    siren,
    date: a.dateparution.slice(0, 10),
    famille: a.familleavis_lib,
    type: a.typeavis || "annonce",
    precedente: precedente && precedente + suite,
  };
  // dans une vente, la personne citée est souvent l'acheteur : ni son nom ni son capital ne sont ceux du vendeur
  const P = personnes(a.listepersonnes),
    p = P.find((x) => numeroDe(x) === siren) || (vente ? null : P[0]);
  const faits = {};
  if ((p || personnes(a.listeprecedentproprietaire).find((x) => numeroDe(x) === siren))?.typePersonne === "pp") return null;
  if (p?.denomination) faits.nom = String(p.denomination).slice(0, 160);
  if (p?.formeJuridique) faits.forme = String(p.formeJuridique).slice(0, 120);
  const montant = Number(
    String(p?.capital?.montantCapital ?? "")
      .replace(/\s/g, "")
      .replace(",", "."),
  );
  if (montant > 0 && (!p.capital.devise || /^(EUR|€|euros?)$/i.test(p.capital.devise))) faits.capital = montant;
  if (p?.capital?.capitalVariable) faits.variable = true;
  if (p?.administration) {
    const l = lireAdministration(p.administration);
    if (l.length) faits.admin = l;
  }
  const mod = json(a.modificationsgenerales)?.descriptif;
  if (mod) {
    const t = reparer(String(mod));
    faits.objet = [
      "capital",
      "administration",
      "forme juridique",
      "dénomination",
      "siège",
      "activité",
      "dissolution",
      "fusion",
      "apport",
      "scission",
      "transmission universelle",
      "cessation",
    ].filter((m) => t.toLowerCase().includes(m));
    if (/\(augmentation\)|augmentation (?:du|de) capital/i.test(t)) faits.sens = "hausse";
    if (/\(diminution\)|réduction (?:du|de) capital|diminution (?:du|de) capital/i.test(t)) faits.sens = "baisse";
    const faite = /fusion|scission|apport partiel|universelle/i.test(t) && lireModification(t, siren);
    if (faite) faits.faite = faite;
    const texte = texteSansPersonne(t);
    if (texte) faits.texte = texte;
  }
  const d = json(a.depot);
  if (d?.dateCloture)
    faits.depot = {
      cloture: d.dateCloture.slice(0, 10),
      confidentiel: /confidentialit/i.test(d.descriptif || ""),
      consolide: /consolid/i.test(d.typeDepot || ""),
    };
  const j = json(a.jugement);
  if (j && (j.nature || j.famille))
    faits.jugement = {
      famille: j.famille || "",
      nature: (j.nature || j.famille || "").slice(0, 160),
      date: jourEcrit(j.date),
      type: j.type || "",
    };
  const acte = json(a.acte);
  if (acte && vente) faits.acte = lireOperation(a, siren);
  if (acte?.immatriculation?.categorieImmatriculation)
    faits.acte = { categorie: String(acte.immatriculation.categorieImmatriculation).slice(0, 160) };
  return { ...base, faits };
}
