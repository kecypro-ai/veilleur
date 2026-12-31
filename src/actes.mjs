// Les actes déposés au greffe. Une personne dépose le PDF, l'IA ou elle-même remplit le tableau, des calculs le vérifient, une personne valide.
// Ce qui entre ici vient d'un document que personne n'a contrôlé : chaque champ est relu et borné, et aucun nom de personne n'est gardé.
import crypto from "node:crypto";
import zlib from "node:zlib";
import { citeUnePersonne, nomDePartie, PERSONNE, sembleUnePersonne, texteSansPersonne } from "./noms.mjs";
import {
  ajouterJours,
  auMoins,
  casse,
  dateLongue,
  de as deNom,
  ecartJours,
  entier,
  euros,
  instant,
  jourValide,
  moisAnnee,
  montant,
  part,
  pluriel,
  sirenValide,
} from "./outils.mjs";
import { SANS_PRIX } from "./phrases.mjs";
import { jugerUnite } from "./liasse.mjs";
import { serieComplete } from "./serie.mjs";

export const TAILLE_MAX = 15e6,
  PAGES_MAX = 120,
  JOURS_GARDE = 30,
  OPERATIONS_MAX = 12,
  LIGNES_MAX = 40,
  CLAUSES_MAX = 12;
const RESERVE_MAX = 100e6; // les PDF en attente d'une équipe, tous ensemble

/* ---------- Ce qu'on relève : une seule liste pour le tableau, la lecture par l'IA et les contrôles ---------- */
// sens : +1 le capital monte, -1 il baisse. qui : le titre des lignes.
export const SENS = [
  {
    cle: "souscription",
    nom: "Actions nouvelles payées en argent",
    sens: 1,
    qui: "Qui souscrit",
    aide: "augmentation de capital en numéraire",
  },
  {
    cle: "apport",
    nom: "Actions nouvelles contre un apport",
    sens: 1,
    qui: "Qui apporte",
    aide: "apport en nature, fusion, échange de titres",
  },
  {
    cle: "conversion",
    nom: "Dette changée en actions",
    sens: 1,
    qui: "Qui convertit",
    aide: "compensation de créances, conversion d'obligations",
  },
  {
    cle: "exercice",
    nom: "Bons ou options exercés",
    sens: 1,
    qui: "Qui exerce",
    aide: "exercice de BSPCE, BSA ou options, attribution gratuite d'actions : souvent des salariés, à un prix fixé d'avance",
  },
  {
    cle: "incorporation",
    nom: "Réserves ou prime mises au capital",
    sens: 1,
    qui: "",
    aide: "incorporation de réserves, de bénéfices ou de primes : aucun argent n'entre",
  },
  {
    cle: "rachat",
    nom: "Actions rachetées puis annulées",
    sens: -1,
    qui: "Qui vend",
    aide: "réduction de capital par rachat puis annulation d'actions",
  },
  {
    cle: "autre",
    nom: "Autre opération sur le capital",
    sens: 0,
    qui: "Qui",
    aide: "réduction pour effacer des pertes, division de la valeur nominale, changement de catégorie",
  },
];
export const PAR_SENS = new Map(SENS.map((x) => [x.cle, x]));
export const CHAMPS = [
  { cle: "date", nom: "Date de la décision", sorte: "jour", aide: "date où l'opération est réalisée, à défaut décidée, AAAA-MM-JJ" },
  { cle: "actions", nom: "Nombre d'actions", sorte: "entier", aide: "nombre d'actions créées, ou annulées pour un rachat" },
  {
    cle: "prix",
    nom: "Prix d'une action",
    sorte: "euros",
    indice: "prime comprise",
    aide: "prix payé pour une action, prime comprise, en euros",
  },
  {
    cle: "montant",
    nom: "Montant payé en tout",
    sorte: "euros",
    indice: "prime comprise",
    aide: "somme totale payée pour ces actions, prime comprise, en euros",
  },
  { cle: "capital_avant", nom: "Capital avant", sorte: "euros", aide: "capital social avant l'opération, en euros" },
  { cle: "capital_apres", nom: "Capital après", sorte: "euros", aide: "capital social après l'opération, en euros" },
  {
    cle: "nominal",
    nom: "Valeur nominale",
    sorte: "euros",
    indice: "d'une action",
    aide: "valeur nominale d'une action après l'opération, en euros",
  },
  {
    cle: "total",
    nom: "Actions en tout, après",
    sorte: "entier",
    aide: "nombre total d'actions composant le capital après l'opération, toutes catégories",
  },
  {
    cle: "categorie",
    nom: "Catégorie",
    sorte: "texte",
    indice: "Actions A, ordinaires…",
    aide: "catégorie des actions, telle qu'elle est écrite",
  },
  {
    cle: "preference",
    nom: "Donnent des droits en plus",
    sorte: "ouinon",
    aide: "vrai si ce sont des actions de préférence, faux si ce sont des actions ordinaires",
  },
  { cle: "page", nom: "Page du PDF", sorte: "page", aide: "page du fichier où se lisent ces chiffres, la première étant 1" },
];
export const CLAUSES = [
  ["agrement", "Agrément", "une vente d'actions doit être acceptée"],
  ["preemption", "Préemption", "les actionnaires en place passent avant un acheteur"],
  ["inalienabilite", "Actions bloquées", "interdiction de vendre pendant un temps"],
  ["sortie_conjointe", "Sortie conjointe", "un actionnaire peut vendre avec un autre, aux mêmes conditions"],
  ["sortie_forcee", "Sortie forcée", "un actionnaire peut être obligé de vendre avec les autres"],
  ["liquidation", "Partage du prix de vente", "certaines actions sont servies avant les autres"],
  ["gouvernance", "Accord des investisseurs", "des décisions leur sont soumises"],
  ["autre", "Autre clause", "autre clause qui change ce que vaut ou ce que peut faire une action"],
];
export const NOM_CLAUSE = new Map(CLAUSES.map(([cle, nom]) => [cle, nom]));

/* ---------- Un nombre écrit par quelqu'un ---------- */
// « 5 045 872,17 € », « 1.389 », « 917.43 » : l'espace et le point par groupes de trois séparent les milliers, la virgule les centimes.
export function lireNombre(t) {
  if (typeof t === "number") return Number.isFinite(t) ? t : null;
  let x = String(t ?? "").replace(/[\s€'’]|EUR(?:OS?)?/gi, "");
  if (!x) return null;
  const virgule = x.lastIndexOf(","),
    point = x.lastIndexOf(".");
  if (virgule >= 0 && point >= 0) x = virgule > point ? x.replace(/\./g, "").replace(",", ".") : x.replace(/,/g, "");
  else if (virgule >= 0) x = x.split(",").length > 2 ? x.replace(/,/g, "") : x.replace(",", ".");
  else if (/^[1-9]\d{0,2}(?:\.\d{3})+$/.test(x)) x = x.replace(/\./g, "");
  return /^\d+(?:\.\d+)?$/.test(x) ? Number(x) : null;
}

// L'état des échéances des comptes annuels (imprimé 2057) : la seule page qui dit à qui la société doit, et à qui elle prête. Le fichier public ne l'a pas.
export const DETTES = [
  { cle: "cloture", nom: "Comptes clos le", sorte: "jour", aide: "date de clôture de l'exercice, AAAA-MM-JJ" },
  {
    cle: "groupe",
    nom: "Groupe et associés",
    indice: "dettes",
    sorte: "solde",
    aide: "montant brut de la ligne « Groupe et associés » du tableau des dettes",
  },
  {
    cle: "divers",
    nom: "Emprunts et dettes financières divers",
    sorte: "solde",
    aide: "montant brut de la ligne « Emprunts et dettes financières divers »",
  },
  { cle: "autres", nom: "Autres dettes", sorte: "solde", aide: "montant brut de la ligne « Autres dettes »" },
  { cle: "total", nom: "Total des dettes", sorte: "solde", aide: "montant brut du total du tableau des dettes" },
  {
    cle: "personnes",
    nom: "Dus à des associés, personnes physiques",
    indice: "en renvoi",
    sorte: "solde",
    aide: "montant des emprunts et dettes contractés auprès des associés personnes physiques, écrit en renvoi sous le tableau",
  },
  {
    cle: "prete",
    nom: "Groupe et associés",
    indice: "créances",
    sorte: "solde",
    aide: "montant brut de la ligne « Groupe et associés » du tableau des créances",
  },
  { cle: "page", nom: "Page du PDF", sorte: "page", aide: "page du fichier où se trouve ce tableau, la première étant 1" },
];
// La composition du capital social (imprimé 2059-F des mêmes comptes) : la seule page publique qui dise qui détient une SAS. Les sociétés y sont nommées ; des personnes, on ne garde que le nombre.
export const ACTIONNAIRES = [
  { cle: "cloture", nom: "Comptes clos le", sorte: "jour", aide: "date de clôture de l'exercice, AAAA-MM-JJ" },
  {
    cle: "morales",
    nom: "Sociétés actionnaires",
    indice: "case P1",
    sorte: "compte",
    aide: "case P1 : nombre d'associés ou actionnaires personnes morales",
  },
  {
    cle: "actions_morales",
    nom: "Leurs actions",
    indice: "case P3",
    sorte: "compte",
    aide: "case P3 : nombre de parts ou d'actions des personnes morales",
  },
  {
    cle: "physiques",
    nom: "Personnes actionnaires",
    indice: "case P2",
    sorte: "compte",
    aide: "case P2 : nombre d'associés ou actionnaires personnes physiques",
  },
  {
    cle: "actions_physiques",
    nom: "Leurs actions",
    indice: "case P4",
    sorte: "compte",
    aide: "case P4 : nombre de parts ou d'actions des personnes physiques",
  },
  { cle: "total", nom: "Actions en tout", indice: "case P6", sorte: "compte", aide: "case P6 : nombre total de parts ou d'actions" },
  {
    cle: "nominal",
    nom: "Valeur nominale",
    indice: "d'une action",
    sorte: "euros",
    aide: "valeur nominale d'une action en euros, si l'annexe des comptes l'écrit",
  },
  { cle: "page", nom: "Page du PDF", sorte: "page", aide: "page du fichier où se trouve l'imprimé 2059-F, la première étant 1" },
];
export const DETENTEURS_MAX = 20;
/* ---------- Tout ce qui entre passe ici ---------- */
const nombreEntre = (v, min, max) => {
  const n = lireNombre(v);
  return n != null && n >= min && n <= max ? n : null;
};
const court = (t, n) => {
  const x = String(t ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);
  return x || null;
};
const LIRE = {
  jour: (v) => (jourValide(v) && v >= "1950-01-01" ? v : null),
  entier: (v) => {
    const n = nombreEntre(v, 1, 1e12);
    return n != null && Number.isInteger(n) ? n : null;
  },
  compte: (v) => {
    const n = nombreEntre(v, 0, 1e12);
    return n != null && Number.isInteger(n) ? n : null;
  },
  pourcent: (v) => nombreEntre(String(v ?? "").replace("%", ""), 0, 100),
  solde: (v) => nombreEntre(v, 0, 1e12),
  euros: (v) => nombreEntre(v, 1e-6, 1e11),
  page: (v) => {
    const n = nombreEntre(v, 1, 2000);
    return n != null && Number.isInteger(n) ? n : null;
  },
  texte: (v) => {
    const t = court(v, 60);
    return t && !PERSONNE.test(t) && !sembleUnePersonne(t, false) && !citeUnePersonne(t) ? t : null;
  },
  ouinon: (v) => (v === true || v === "oui" ? true : v === false || v === "non" ? false : null),
};
const PLUSIEURS = /^(?:(\d{1,4})\s*)?(?:personnes?(?:\s+physiques?)?|salari[ée]e?s?|fondateurs?|particuliers?)\.?$/i;
export const direLigne = (l) =>
  l.qui === "societe"
    ? l.nom
    : l.qui === "personnes"
      ? l.combien
        ? pluriel(l.combien, "personne physique", "personnes physiques")
        : "personnes physiques"
      : "";
// Un souscripteur : une société garde son nom, des personnes ne gardent que leur nombre.
function lireLigne(l, tus) {
  const nom = court(l.nom, 90),
    actions = LIRE.entier(l.actions),
    page = LIRE.page(l.page),
    m = PLUSIEURS.exec(nom || "");
  if (m || (l.qui === "personnes" && !nom)) {
    const n = m?.[1] ? Number(m[1]) : LIRE.entier(l.combien);
    return m || n || actions ? { qui: "personnes", combien: n && n <= 9999 ? n : null, actions, page } : null;
  }
  if (!nom) return actions ? { qui: "inconnu", actions, page } : null;
  const garde = l.qui === "personnes" ? null : nomDePartie(nom); // ni l'IA ni une saisie ne prouvent que c'est une société
  if (garde) return { qui: "societe", nom: garde, actions, page };
  tus.n++;
  return { qui: "personnes", combien: LIRE.entier(l.combien) || 1, actions, page };
}
// Un actionnaire nommé est toujours une société. Le nom d'une personne n'entre pas : ses actions sont déjà dans le total des personnes.
function lireDetenteur(l, tus) {
  const nom = court(l?.nom, 90),
    num = String(l?.siren ?? "").replace(/\D/g, ""),
    siren = sirenValide(num) ? num : null;
  if (!nom && !siren) return null;
  const garde = nom && nomDePartie(nom, !!siren);
  if (nom && !garde) {
    tus.n++;
    return null;
  } // un numéro SIREN bien formé, lui, le prouve
  return { nom: garde || `Société ${siren}`, siren, actions: LIRE.entier(l.actions), part: LIRE.pourcent(l.part) };
}
function lireActionnaires(x, cloture, tus) {
  if (!x || typeof x !== "object") return null;
  const a = {
    ...Object.fromEntries(ACTIONNAIRES.map((c) => [c.cle, LIRE[c.sorte](x[c.cle])])),
    lignes: (Array.isArray(x.lignes) ? x.lignes : [])
      .slice(0, DETENTEURS_MAX)
      .map((l) => lireDetenteur(l, tus))
      .filter(Boolean),
  };
  if (!a.lignes.length && ["actions_morales", "actions_physiques", "total"].every((k) => !a[k])) return null;
  return { ...a, cloture: a.cloture || cloture || null };
}
// Rend un contenu sûr, et le nombre de noms de personnes qu'il a fallu taire.
export function nettoyer(x) {
  const tus = { n: 0 },
    comptes = x?.genre === "comptes",
    liste = (v) => (Array.isArray(v) && !comptes ? v : []); // un acte ou des comptes, jamais les deux
  const operations = liste(x?.operations)
    .slice(0, OPERATIONS_MAX)
    .filter((o) => PAR_SENS.has(o?.sens))
    .map((o) => {
      const extrait = court(o.extrait, 300);
      return {
        sens: o.sens,
        ...Object.fromEntries(CHAMPS.map((c) => [c.cle, LIRE[c.sorte](o[c.cle])])),
        extrait: texteSansPersonne(extrait),
        lignes: liste(o.lignes)
          .slice(0, LIGNES_MAX)
          .map((l) => lireLigne(l || {}, tus))
          .filter(Boolean),
      };
    });
  const clauses = liste(x?.clauses)
    .slice(0, CLAUSES_MAX)
    .filter((c) => NOM_CLAUSE.has(c?.type))
    .map((c) => ({ type: c.type, resume: texteSansPersonne(court(c.resume, 240)), page: LIRE.page(c.page) }))
    .filter((c) => c.resume);
  const siren = String(x?.siren ?? "")
      .replace(/\D/g, "")
      .slice(0, 9),
    lues =
      comptes && x.dettes && typeof x.dettes === "object"
        ? Object.fromEntries(DETTES.map((c) => [c.cle, LIRE[c.sorte](x.dettes[c.cle])]))
        : null;
  const dettes = lues && DETTES.some((c) => c.sorte === "solde" && lues[c.cle] != null) ? lues : null,
    actionnaires = comptes ? lireActionnaires(x.actionnaires, lues?.cloture, tus) : null;
  if (dettes && !dettes.cloture) dettes.cloture = actionnaires?.cloture ?? null;
  return {
    contenu: { genre: comptes ? "comptes" : "acte", siren: sirenValide(siren) ? siren : null, operations, clauses, dettes, actionnaires },
    tus: tus.n,
  };
}
const remplie = (o) => CHAMPS.some((k) => k.cle !== "page" && o[k.cle] != null) || o.lignes.length > 0;
export const estVide = (c) => !c.clauses.length && !c.dettes && !c.actionnaires && !c.operations.some(remplie);
export const sansVides = (c) => ({ ...c, operations: c.operations.filter(remplie) });

// Le tableau tel que la page l'envoie : o0_actions, o0_l2_nom, c1_resume…
export function lireTableau(f) {
  const v = (k) => f.get(k) ?? "",
    operations = [],
    clauses = [];
  for (let i = 0; i < OPERATIONS_MAX && f.has(`o${i}_sens`); i++) {
    const lignes = [];
    for (let j = 0; j < LIGNES_MAX && f.has(`o${i}_l${j}_nom`); j++)
      lignes.push({ nom: v(`o${i}_l${j}_nom`), actions: v(`o${i}_l${j}_actions`), page: v(`o${i}_l${j}_page`) });
    operations.push({
      sens: v(`o${i}_sens`),
      ...Object.fromEntries(CHAMPS.map((c) => [c.cle, v(`o${i}_${c.cle}`)])),
      extrait: v(`o${i}_extrait`),
      lignes,
    });
  }
  for (let i = 0; i < CLAUSES_MAX && f.has(`c${i}_type`); i++)
    clauses.push({ type: v(`c${i}_type`), resume: v(`c${i}_resume`), page: v(`c${i}_page`) });
  const lignes = [];
  for (let j = 0; j < DETENTEURS_MAX && f.has(`a_l${j}_nom`); j++)
    lignes.push({ nom: v(`a_l${j}_nom`), siren: v(`a_l${j}_siren`), actions: v(`a_l${j}_actions`), part: v(`a_l${j}_part`) });
  return {
    siren: v("siren"),
    actionnaires: { ...Object.fromEntries(ACTIONNAIRES.map((c) => [c.cle, v(`a_${c.cle}`)])), lignes },
    operations,
    clauses,
    dettes: Object.fromEntries(DETTES.map((c) => [c.cle, v(`d_${c.cle}`)])),
  };
}
// Ce qu'une personne a tapé et que Veilleur n'a pas compris : mieux vaut le dire que l'effacer en silence.
export function illisibles(brut) {
  const l = [],
    voir = (nom, sorte, x) => {
      if (String(x ?? "").trim() && LIRE[sorte](x) == null) l.push(`${nom} : « ${court(x, 30)} »`);
    };
  for (const o of brut.operations) {
    for (const c of CHAMPS) if (["jour", "entier", "euros", "page"].includes(c.sorte)) voir(c.nom, c.sorte, o[c.cle]);
    o.lignes.forEach((x, i) => {
      voir(`Actions, ligne ${i + 1}`, "entier", x.actions);
      voir(`Page, ligne ${i + 1}`, "page", x.page);
    });
  }
  for (const c of DETTES) voir(`${c.nom}${c.indice ? `, ${c.indice}` : ""}`, c.sorte, brut.dettes?.[c.cle]);
  for (const c of ACTIONNAIRES) voir(`${c.nom}${c.indice ? `, ${c.indice}` : ""}`, c.sorte, brut.actionnaires?.[c.cle]);
  (brut.actionnaires?.lignes || []).forEach((x, i) => {
    voir(`Actions, actionnaire ${i + 1}`, "entier", x.actions);
    voir(`Part, actionnaire ${i + 1}`, "pourcent", x.part);
    if (x.siren?.trim() && !sirenValide(x.siren.replace(/\D/g, ""))) l.push(`SIREN, actionnaire ${i + 1} : « ${court(x.siren, 30)} »`);
  });
  brut.clauses.forEach((c, i) => voir(`Page, clause ${i + 1}`, "page", c.page));
  return l;
}

/* ---------- Le PDF ---------- */
const TROUVER = {
    pages: /\/Type\s{0,20}\/Pages(?![A-Za-z])/g,
    page: /\/Type\s{0,20}\/Page(?![A-Za-z])/g,
    flux: /\/Type\s{0,20}\/ObjStm(?![A-Za-z])/g,
  },
  REPERES = 500,
  AUTOUR = 20_000,
  BLOC_MAX = 4e6,
  OUVERT_MAX = 12e6;
const trouver = (motif, t, combien) => {
  const l = [];
  motif.lastIndex = 0;
  for (let m; l.length < combien && (m = motif.exec(t));) l.push(m.index);
  return l;
};
// Le nombre de pages annoncé par l'arbre des pages, qu'il soit écrit en clair ou rangé dans un bloc compressé. Rien si on ne le trouve pas.
// Tout est borné : un fichier fabriqué pour ça ne doit pas occuper le serveur.
export function pagesPdf(corps) {
  const brut = corps.toString("latin1"),
    morceaux = [brut];
  let ouvert = 0,
    passe = 0;
  for (const i of trouver(TROUVER.flux, brut, REPERES)) {
    if (ouvert > OUVERT_MAX) break;
    const ou = i < passe ? -1 : brut.slice(i, i + 2000).indexOf("stream");
    if (ou < 0) continue;
    const debut = i + ou + (brut.startsWith("\r\n", i + ou + 6) ? 8 : 7),
      fin = brut.indexOf("endstream", debut);
    if (fin < 0) break; // plus aucun bloc n'est fermé après celui-ci
    passe = fin;
    try {
      const t = zlib
        .inflateSync(corps.subarray(debut, fin), { maxOutputLength: BLOC_MAX, finishFlush: zlib.constants.Z_SYNC_FLUSH })
        .toString("latin1");
      ouvert += t.length;
      morceaux.push(t);
    } catch (e) {
      ouvert += e.code === "ERR_BUFFER_TOO_LARGE" ? BLOC_MAX : fin - debut;
    } // un bloc abîmé ou trop gros : on compte sans lui
  }
  let arbre = 0,
    feuilles = 0,
    reste = REPERES;
  for (const t of morceaux) {
    const l = trouver(TROUVER.pages, t, reste);
    reste -= l.length;
    for (const i of l) {
      // l'objet qui porte ce mot : de son ouverture à sa fermeture
      const avant = t.slice(Math.max(0, i - AUTOUR), i),
        apres = t.slice(i, i + AUTOUR),
        a = Math.max(avant.lastIndexOf("obj"), avant.lastIndexOf(">>"), 0),
        z = [apres.indexOf("endobj"), apres.indexOf(">>")].filter((n) => n >= 0).sort((x, y) => x - y)[0] ?? apres.length;
      arbre = Math.max(arbre, Number(/\/Count\s{1,20}(\d{1,5})/.exec(avant.slice(a) + apres.slice(0, z))?.[1] || 0));
    }
    feuilles += trouver(TROUVER.page, t, 5000 - feuilles).length;
  }
  return arbre || feuilles || null;
}
export const estPdf = (corps) => corps.subarray(0, 5).toString("latin1") === "%PDF-";
const protege = (corps) => /\/Encrypt\s{0,20}(?:\d{1,10}\s{1,20}\d{1,5}\s{1,20}R|<<)/.test(corps.toString("latin1"));

/* ---------- Ranger, valider, effacer ---------- */
const COLONNES =
  "a.id, a.espace, a.siren, a.empreinte, a.taille, a.pages, a.protege, a.depot, a.etat, a.lance, a.erreur, a.lu, a.contenu, a.accepte, a.cout, a.par, a.cree, a.valide_par, a.valide, (SELECT p.depuis FROM acte_pdf p WHERE p.acte = a.id) AS pdf_depuis";
const ouvrirActe = (a) =>
  a
    ? {
        ...a,
        pdf: !!a.pdf_depuis,
        protege: !!a.protege,
        lu: a.lu ? JSON.parse(a.lu) : null,
        contenu: { genre: "acte", dettes: null, actionnaires: null, ...JSON.parse(a.contenu) },
      }
    : null;
const vierge = (genre) =>
  JSON.stringify({
    genre: genre === "comptes" ? "comptes" : "acte",
    siren: null,
    operations: [],
    clauses: [],
    dettes: null,
    actionnaires: null,
  });
export const lireActe = (b, espace, siren, id) =>
  ouvrirActe(b.un(`SELECT ${COLONNES} FROM acte a WHERE a.espace = ? AND a.siren = ? AND a.id = ?`, espace, siren, id));
export const lireValides = (b, espace) =>
  Map.groupBy(
    b.tous(`SELECT ${COLONNES} FROM acte a WHERE a.espace = ? AND a.etat = 'valide' ORDER BY a.id`, espace).map(ouvrirActe),
    (a) => a.siren,
  );
export const listerActes = (b, espace, siren) =>
  b
    .tous(
      `SELECT ${COLONNES} FROM acte a WHERE a.espace = ? AND a.siren = ? ORDER BY coalesce(a.depot, substr(a.cree, 1, 10)) DESC, a.id DESC`,
      espace,
      siren,
    )
    .map(ouvrirActe);
export const lirePdf = (b, acte) => {
  const x = b.un("SELECT corps FROM acte_pdf WHERE acte = ?", acte.id);
  return x ? Buffer.from(x.corps) : null;
};

export function deposer(b, { espace, siren, par, corps, depot, genre }) {
  if (!corps?.length) return { erreur: "sans_pdf" };
  if (corps.length > TAILLE_MAX) return { erreur: "lourd" };
  if (!estPdf(corps)) return { erreur: "pas_pdf" };
  if (corps.lastIndexOf("%%EOF") < 0) return { erreur: "coupe" };
  const empreinte = crypto.createHash("sha256").update(corps).digest("hex"),
    deja = b.un("SELECT id, etat FROM acte WHERE espace = ? AND siren = ? AND empreinte = ?", espace, siren, empreinte);
  return b.transaction(() => {
    // déjà là, ou déjà validé : rien à ranger. Validé puis rouvert : le redéposer remet le PDF à côté du tableau.
    if (deja && (deja.etat === "valide" || b.un("SELECT 1 FROM acte_pdf WHERE acte = ?", deja.id))) return { id: deja.id, deja: true };
    if (
      b.valeur("SELECT coalesce(sum(length(p.corps)), 0) FROM acte_pdf p JOIN acte a ON a.id = p.acte WHERE a.espace = ?", espace) +
        corps.length >
      RESERVE_MAX
    )
      return { erreur: "plein" };
    const jour = jourValide(depot) || null;
    const id =
      deja?.id ??
      Number(
        b.faire(
          "INSERT INTO acte (espace, siren, empreinte, taille, pages, protege, depot, etat, contenu, par, cree) VALUES (?,?,?,?,?,?,?,'a_lire',?,?,?)",
          espace,
          siren,
          empreinte,
          corps.length,
          pagesPdf(corps),
          protege(corps) ? 1 : 0,
          jour,
          vierge(genre),
          par,
          instant(),
        ).lastInsertRowid,
      );
    b.faire("INSERT INTO acte_pdf (acte, corps, depuis) VALUES (?,?,?)", id, corps, instant());
    return { id, deja: !!deja };
  });
}
// Sans PDF : la personne a l'acte sous les yeux et remplit le tableau.
export const commencer = (b, { espace, siren, par, genre }) =>
  Number(
    b.faire(
      "INSERT INTO acte (espace, siren, empreinte, taille, etat, contenu, par, cree) VALUES (?,?,?,0,'a_relire',?,?,?)",
      espace,
      siren,
      `main-${crypto.randomUUID()}`,
      vierge(genre),
      par,
      instant(),
    ).lastInsertRowid,
  );
export const enregistrer = (b, acte, contenu, depot) =>
  b.faire(
    "UPDATE acte SET contenu = ?, depot = ?, etat = 'a_relire', erreur = NULL WHERE id = ? AND espace = ?",
    JSON.stringify(contenu),
    jourValide(depot) || null,
    acte.id,
    acte.espace,
  );
// Les pages effacées sont remises à zéro dans le fichier, pas seulement oubliées.
function effacerPdf(b, ou, ...p) {
  b.db.exec("PRAGMA secure_delete = ON");
  try {
    return b.faire(`DELETE FROM acte_pdf WHERE ${ou}`, ...p).changes;
  } finally {
    b.db.exec("PRAGMA secure_delete = OFF");
  }
}
export function valider(b, acte, par, accepte) {
  b.faire(
    "UPDATE acte SET etat = 'valide', erreur = NULL, accepte = ?, valide_par = ?, valide = ? WHERE id = ? AND espace = ?",
    accepte ? 1 : 0,
    par,
    instant(),
    acte.id,
    acte.espace,
  );
  effacerPdf(b, "acte = ?", acte.id); // s'il échoue, la nuit s'en charge : l'acte est déjà validé
}
export const rouvrir = (b, acte) =>
  b.faire(
    "UPDATE acte SET etat = 'a_relire', accepte = 0, valide_par = NULL, valide = NULL WHERE id = ? AND espace = ?",
    acte.id,
    acte.espace,
  );
export function effacer(b, acte) {
  effacerPdf(b, "acte = ?", acte.id);
  b.faire("DELETE FROM acte WHERE id = ? AND espace = ?", acte.id, acte.espace);
}
// Chaque nuit : un PDF que personne n'a relu ne reste pas plus d'un mois.
export const oublierVieux = (b, aujourdhui) =>
  effacerPdf(b, "depuis < ? OR acte IN (SELECT id FROM acte WHERE etat = 'valide')", ajouterJours(aujourdhui, -JOURS_GARDE));
export const oublierEspace = (b, espace) => effacerPdf(b, "acte IN (SELECT id FROM acte WHERE espace = ?)", espace);

/* ---------- Les calculs ---------- */
const oui = (texte) => ({ etat: "oui", texte }),
  non = (texte) => ({ etat: "non", texte }),
  inconnu = (texte) => ({ etat: "inconnu", texte });
const FIN = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 8 });
export const exact = (n) => (Number.isInteger(n) ? entier(n) : FIN.format(n)); // « 0,001 », « 917,4312 » : tel qu'il est écrit dans l'acte
const eur = (n) => `${exact(n)}\u00a0€`,
  rond = (x) => euros(Math.round(x * 100) / 100),
  CENTIME = 0.011,
  A_PEU_PRES = 0.0005;
// Dans un même acte, les comptes tombent au centime. Un écart minuscule vient d'une valeur nominale arrondie, ou d'un chiffre mal lu : on le montre sans trancher.
const comparer = (a, b, debut, juste, faux) => {
  const d = Math.abs(a - b);
  return d <= CENTIME
    ? oui(`${debut}, ${juste}.`)
    : d <= A_PEU_PRES * Math.abs(b)
      ? inconnu(`${debut}, ${juste}, à ${rond(d)} près : un arrondi, ou un chiffre mal lu.`)
      : non(`${debut}, ${faux}.`);
};
// Un prix écrit au centime est arrondi d'un demi-centime au plus, et l'erreur se multiplie par le nombre d'actions. L'écart se dit : sur dix millions d'actions, il ferait 50 000 €.
const arrondi = (x) => 0.5 * 10 ** -Math.max(2, (String(x).split(".")[1] || "").length);
const actionsDe = (o) => pluriel(o.actions, "action"),
  somme = (l) => l.reduce((s, x) => s + x, 0);

// Une opération, relue avec ses propres chiffres.
function relireOperation(o, pages) {
  const l = [],
    sens = PAR_SENS.get(o.sens).sens,
    delta = o.capital_avant != null && o.capital_apres != null ? o.capital_apres - o.capital_avant : null;
  if (sens && delta != null && Math.sign(delta) !== sens)
    l.push(
      non(
        `Le capital ${delta > 0 ? "monte" : delta < 0 ? "baisse" : "ne bouge pas"}, de ${euros(o.capital_avant)} à ${euros(o.capital_apres)} : ce n'est pas ce que fait cette opération.`,
      ),
    );
  else if (sens && delta != null && o.actions && o.nominal) {
    l.push(
      comparer(
        o.actions * o.nominal,
        Math.abs(delta),
        `${actionsDe(o)} de ${eur(o.nominal)} font ${rond(o.actions * o.nominal)}`,
        "l'écart entre les deux capitaux",
        `alors que le capital change de ${rond(Math.abs(delta))}`,
      ),
    );
  } else if (sens && o.sens !== "incorporation")
    l.push(inconnu("Le capital avant et après, la valeur nominale ou le nombre d'actions manque : leur accord n'est pas vérifiable."));
  if (o.actions && o.prix && o.montant) {
    const t = `${actionsDe(o)} à ${eur(o.prix)} font ${rond(o.actions * o.prix)}`,
      d = Math.abs(o.actions * o.prix - o.montant),
      possible = d <= 1 + o.actions * arrondi(o.prix) && d <= 0.01 * o.montant;
    l.push(
      d <= 1
        ? oui(`${t}, le montant écrit.`)
        : possible
          ? inconnu(`${t}, le montant écrit, à ${rond(d)} près : un arrondi, ou un chiffre mal lu.`)
          : non(`${t}, alors que l'acte dit ${euros(o.montant)}.`),
    );
  }
  if (o.total && o.nominal && o.capital_apres)
    l.push(
      comparer(
        o.total * o.nominal,
        o.capital_apres,
        `${pluriel(o.total, "action")} de ${eur(o.nominal)} font ${rond(o.total * o.nominal)}`,
        "le capital après",
        `alors que le capital après est de ${euros(o.capital_apres)}`,
      ),
    );
  if (o.lignes.length && o.actions) {
    const n = somme(o.lignes.map((x) => x.actions || 0));
    l.push(
      o.lignes.some((x) => !x.actions)
        ? inconnu("Le nombre d'actions de chacun n'est pas partout écrit : la somme n'est pas vérifiable.")
        : n === o.actions
          ? oui(`Les ${o.lignes.length > 1 ? `${o.lignes.length} lignes font` : "actions de la seule ligne font"} bien ${actionsDe(o)}.`)
          : non(`Les lignes font ${pluriel(n, "action")}, alors que l'opération en compte ${entier(o.actions)}.`),
    );
  }
  if (pages && o.page > pages) l.push(non(`La page ${o.page} n'existe pas : le PDF en a ${pages}.`));
  return l;
}
// L'acte entier, comparé à ce que Veilleur sait déjà par ailleurs : les annonces légales et les bilans, qui ne se copient pas.
const AVANT = 60,
  APRES = 300,
  ACCORD = 0.12;
function relireAilleurs(contenu, f, depot) {
  const l = [],
    O = contenu.operations,
    s = f.s;
  if (contenu.siren)
    l.push(
      contenu.siren === s.siren
        ? oui(`Le numéro écrit dans le document est bien celui ${deNom(s.nom)}.`)
        : non(`Le numéro écrit dans le document n'est pas celui ${deNom(s.nom)} : vérifiez que c'est le bon document.`),
    );
  for (let i = 1; i < O.length; i++)
    if (O[i - 1].capital_apres != null && O[i].capital_avant != null)
      l.push(
        Math.abs(O[i - 1].capital_apres - O[i].capital_avant) <= CENTIME
          ? oui(`L'opération ${i + 1} part du capital où finit la ${i === 1 ? "première" : `${i}e`}.`)
          : non(
              `L'opération ${i + 1} part de ${euros(O[i].capital_avant)}, alors que la précédente finit à ${euros(O[i - 1].capital_apres)}.`,
            ),
      );
  for (let i = 1; i < O.length; i++) {
    const [p, o] = [O[i - 1], O[i]],
      sens = PAR_SENS.get(o.sens).sens;
    if (!sens || !p.total || !o.total || !o.actions) continue;
    const n = p.total + sens * o.actions,
      t = `${pluriel(p.total, "action")}, ${sens > 0 ? "plus" : "moins"} ${entier(o.actions)}`;
    l.push(
      n === o.total
        ? oui(`${t}, font bien les ${entier(o.total)} de l'opération ${i + 1}.`)
        : non(`${t}, font ${entier(n)}, alors que l'opération ${i + 1} en compte ${entier(o.total)}.`),
    );
  }
  const bouge = O.filter((o) => o.capital_apres != null),
    fin = bouge.at(-1),
    jours = [...O.map((o) => o.date), depot].filter(Boolean).sort();
  const autour = (d) => jours.length && d >= ajouterJours(jours[0], -AVANT) && d <= ajouterJours(jours.at(-1), APRES);
  if (fin) {
    const annonces = f.evenements.filter((e) => ["capital_hausse", "capital_baisse", "capital_croise"].includes(e.nature)),
      memes = (e) => Math.abs(e.detail.apres - fin.capital_apres) < 1,
      juste = annonces.find((e) => memes(e) && (!jours.length || autour(e.date))); // une annonce arrondit souvent à l'euro
    const pres = annonces
      .filter((e) => autour(e.date))
      .sort((x, y) => Math.abs(ecartJours(jours.at(-1), x.date)) - Math.abs(ecartJours(jours.at(-1), y.date)))[0];
    if (juste)
      l.push({
        ...oui(`L'annonce légale du ${dateLongue(juste.date)} donne le même capital, ${euros(juste.detail.apres)}.`),
        annonce: juste.annonce,
      });
    else if (pres)
      l.push({
        ...non(`L'annonce légale du ${dateLongue(pres.date)} dit ${euros(pres.detail.apres)}, l'acte finit à ${euros(fin.capital_apres)}.`),
        annonce: pres.annonce,
      });
    else
      l.push(
        inconnu(
          jours.length
            ? "Aucune annonce de capital autour de cette date : rien à comparer."
            : "Sans date, l'acte ne peut pas être rapproché des annonces légales.",
        ),
      );
  }
  const payees = O.filter((o) => o.sens === "souscription"),
    argent = payees.length && payees.every((o) => montantDe(o)) ? somme(payees.map(montantDe)) : null;
  if (argent) {
    // l'entrée que raconte cet acte se reconnaît à son capital ; sinon, la plus proche en montant
    const proches = f.s.entrees.filter((x) => autour(x.date)),
      sienne = fin && hausseDe(fin, f),
      e = proches.includes(sienne)
        ? sienne
        : proches.sort((x, y) => Math.abs((x.argent || 0) - argent) - Math.abs((y.argent || 0) - argent))[0];
    if (e?.argent)
      l.push(
        Math.abs(e.argent / argent - 1) <= ACCORD
          ? oui(`Le bilan suivant montre ${montant(e.argent)} entrés, l'acte ${montant(argent)} : ça colle.`)
          : non(`Le bilan suivant montre ${montant(e.argent)} entrés, l'acte ${montant(argent)}.`),
      );
    else
      l.push(
        inconnu(
          `L'argent entré n'a pas pu être comparé au bilan. ${e ? SANS_PRIX[e.raison] || "" : "Aucune hausse du capital d'au moins 3 % autour de cette date."}`.trim(),
        ),
      );
  }
  return l;
}
// Les dettes lues dans les comptes complets, face au bilan public du même jour. Le formulaire range les mêmes sommes autrement : ensemble, elles doivent redonner les mêmes cases.
// accord : « juste » si tout redonne le bilan public, « faux » si quelque chose le contredit, « libre » s'il n'y avait rien à comparer. prete_accord : pareil pour ce que le groupe lui doit.
function comparerDettes(d, comptes) {
  // ce formulaire est celui de la société seule : les comptes de son groupe, bien plus gros, n'ont rien à y faire
  const seule = (l) => (l || []).filter((x) => x.bilan !== "K"),
    sociaux = comptes && { ...comptes, exercices: seule(comptes.exercices), liasses: seule(comptes.liasses) };
  const b = d.cloture && sociaux ? serieComplete(sociaux).find((e) => e.cloture === d.cloture)?.detail || null : null,
    trois = [d.groupe, d.divers, d.autres],
    lues = somme(trois.map((x) => x || 0)),
    cases = b?.divers != null && b.autresDettes != null ? b.divers + b.autresDettes : null;
  const ronds = DETTES.every((c) => c.sorte !== "solde" || !((d[c.cle] || 0) % 1000)),
    marge = (y) => Math.max(2, 1e-4 * Math.abs(y), ronds ? 1500 : 0),
    pareil = (x, y) => Math.abs(x - y) <= marge(y); // en milliers d'euros, chaque ligne est arrondie
  const total = b?.totalDettes != null && d.total != null ? pareil(d.total, b.totalDettes) : null,
    lignes = cases == null || trois.some((x) => x == null) ? null : pareil(lues, cases),
    trop = d.personnes != null && d.groupe != null && d.divers != null && d.personnes > d.groupe + d.divers + marge(d.groupe + d.divers),
    prete = b?.creances != null && d.prete != null ? d.prete <= b.creances + marge(b.creances) : null;
  return {
    b,
    lues,
    cases,
    total,
    lignes,
    trop,
    prete,
    accord: total === false || lignes === false || trop ? "faux" : lignes ? "juste" : "libre",
    prete_accord: prete == null ? "libre" : prete ? "juste" : "faux",
  };
}
function relireDettes(d, f, pages) {
  if (!d) return [];
  const l = [],
    x = comparerDettes(d, f.comptes),
    { b } = x;
  if (!d.cloture) l.push(non("Il manque la date de clôture : sans elle, ces montants ne se comparent à rien et n'iront pas sur la fiche."));
  else if (!b) l.push(inconnu(`Aucun bilan public au ${dateLongue(d.cloture)} : rien à comparer.`));
  if (x.total != null)
    l.push(
      x.total
        ? oui(`Le total des dettes est celui du bilan public : ${euros(b.totalDettes)}.`)
        : non(`Le total des dettes est de ${euros(b.totalDettes)} au bilan public, pas de ${euros(d.total)}.`),
    );
  if (x.cases != null)
    l.push(
      x.lignes == null
        ? inconnu(
            "Il manque une de ces trois lignes : groupe et associés, emprunts divers, autres dettes. Leur somme ne peut pas être comparée au bilan public.",
          )
        : x.lignes
          ? oui(
              `Groupe, emprunts divers et autres dettes font ${euros(x.lues)}, comme les cases « divers » et « autres dettes » du bilan public.`,
            )
          : non(
              `Groupe, emprunts divers et autres dettes font ${euros(x.lues)}, alors que les cases « divers » et « autres dettes » du bilan public font ${euros(x.cases)}.`,
            ),
    );
  if (x.trop)
    l.push(
      non(
        `${euros(d.personnes)} dus à des associés, personnes physiques : c'est plus que les lignes du groupe et des emprunts divers réunies.`,
      ),
    );
  if (x.prete != null && d.prete)
    l.push(
      x.prete
        ? oui(`Les ${euros(d.prete)} que le groupe lui doit tiennent dans les « autres créances » du bilan public, ${euros(b.creances)}.`)
        : non(
            `Le groupe lui devrait ${euros(d.prete)}, plus que les « autres créances » du bilan public, ${euros(b.creances)}. Normal seulement si une partie a été dépréciée.`,
          ),
    );
  if (pages && d.page > pages) l.push(non(`La page ${d.page} n'existe pas : le PDF en a ${pages}.`));
  return l;
}
// Qui la détient : les totaux de la page entre eux, puis avec le capital du bilan public, qui vient d'un autre formulaire.
function relireActionnaires(a, f, pages) {
  if (!a) return [];
  const l = [],
    sommeLignes = somme(a.lignes.map((x) => x.actions || 0)),
    P3 = a.actions_morales,
    P4 = a.actions_physiques;
  if (!a.cloture)
    l.push(non("Il manque la date de clôture : sans elle, on ne sait pas de quand date cette liste, et elle n'ira pas sur la fiche."));
  if (P3 != null && P4 != null && a.total != null)
    l.push(
      P3 + P4 === a.total
        ? oui(`${entier(P3)} actions aux sociétés et ${entier(P4)} aux personnes font bien ${entier(a.total)}.`)
        : non(
            `${entier(P3)} actions aux sociétés et ${entier(P4)} aux personnes font ${entier(P3 + P4)}, alors que la page dit ${entier(a.total)}.`,
          ),
    );
  if (a.lignes.length && a.morales != null && a.lignes.length > a.morales)
    l.push(non(`${pluriel(a.lignes.length, "société est nommée", "sociétés sont nommées")}, alors que la page en compte ${a.morales}.`));
  if (a.lignes.length && P3 != null) {
    const reste = P3 - sommeLignes,
      autres = a.morales != null ? a.morales - a.lignes.length : null;
    l.push(
      a.lignes.some((x) => !x.actions)
        ? inconnu("Le nombre d'actions de chaque société n'est pas partout écrit : leur somme n'est pas vérifiable.")
        : !reste
          ? oui(`Les sociétés nommées ont bien ${entier(P3)} actions à elles toutes.`)
          : reste < 0 || autres === 0
            ? non(`Les sociétés nommées ont ${entier(sommeLignes)} actions, alors que la page en compte ${entier(P3)}.`)
            : inconnu(
                `Il reste ${entier(reste)} actions à ${autres ? pluriel(autres, "société que la page ne nomme pas", "sociétés que la page ne nomme pas") : "des sociétés que la page ne nomme pas"} : le formulaire ne détaille que les plus gros.`,
              ),
    );
  }
  const parts = a.total ? a.lignes.filter((x) => x.actions && x.part != null) : [],
    fausses = parts.filter((x) => Math.abs((100 * x.actions) / a.total - x.part) > 0.06);
  if (fausses.length)
    for (const x of fausses)
      l.push(
        non(
          `${casse(x.nom)} : ${entier(x.actions)} actions sur ${entier(a.total)} font ${part(x.actions / a.total, 1)}, pas ${String(x.part).replace(".", ",")} %.`,
        ),
      );
  else if (parts.length)
    l.push(
      oui(
        parts.length > 1
          ? "Les parts écrites sont bien celles que donnent les nombres d'actions."
          : "La part écrite est bien celle que donne le nombre d'actions.",
      ),
    );
  if (a.total && a.nominal && a.cloture) {
    const calcule = a.total * a.nominal,
      capitalDe = (x) => x.lignes[x.bilan === "S" ? "120" : "DA"],
      liasse = f.comptes?.liasses?.find((x) => x.cloture === a.cloture && x.bilan !== "K" && capitalDe(x) != null),
      unite = liasse ? jugerUnite(liasse, f.comptes.capitaux || []).ub : 1,
      bilan = liasse ? capitalDe(liasse) * unite : null,
      annonce = f.comptes?.capitaux?.findLast((c) => c.date <= a.cloture)?.capital ?? null,
      dit = `${entier(a.total)} actions de ${eur(a.nominal)} font ${rond(calcule)}`;
    if (bilan != null)
      l.push(
        Math.abs(calcule - bilan) <= unite
          ? oui(`${dit}, le capital du bilan public.`)
          : non(`${dit}, alors que le bilan public donne un capital de ${euros(bilan)}.`),
      );
    else if (annonce != null)
      l.push(
        Math.abs(calcule - annonce) < 1
          ? oui(`${dit}, le capital des annonces légales à cette date.`)
          : inconnu(`${dit}. Les annonces légales donnaient ${euros(annonce)} : le capital a pu bouger entre les deux.`),
      );
    else l.push(inconnu("Aucun capital public à cette date : le nombre d'actions ne peut pas être vérifié."));
  } else if (a.total) l.push(inconnu("Avec la valeur nominale d'une action, le nombre total se comparerait au capital du bilan public."));
  if (pages && a.page > pages) l.push(non(`La page ${a.page} n'existe pas : le PDF en a ${pages}.`));
  return l;
}
// La dernière liste d'actionnaires lue et validée, prête à montrer : les plus gros d'abord, puis ce que la page ne nomme pas.
export function detention(f) {
  const a = f.actes
    .filter((x) => x.etat === "valide" && x.contenu.actionnaires?.cloture)
    .sort(
      (x, y) =>
        y.contenu.actionnaires.cloture.localeCompare(x.contenu.actionnaires.cloture) || String(y.valide).localeCompare(String(x.valide)),
    )[0];
  if (!a) return null;
  const c = a.contenu.actionnaires,
    base = c.total || null,
    L = c.lignes
      .map((x) => ({
        nom: casse(x.nom),
        siren: x.siren,
        actions: x.actions,
        part: x.actions && base ? x.actions / base : x.part != null ? x.part / 100 : null,
      }))
      .sort((x, y) => (y.part || 0) - (x.part || 0));
  const reste =
      c.actions_morales != null && c.lignes.every((x) => x.actions) ? c.actions_morales - somme(c.lignes.map((x) => x.actions)) : 0,
    autres = c.morales != null ? c.morales - c.lignes.length : 0;
  if (reste > 0)
    L.push({
      nom:
        autres > 0
          ? pluriel(
              autres,
              L.length ? "autre société, non nommée" : "société, non nommée",
              L.length ? "autres sociétés, non nommées" : "sociétés, non nommées",
            )
          : "Autres sociétés, non nommées",
      actions: reste,
      part: base ? reste / base : null,
    });
  if (c.actions_physiques)
    L.push({
      nom: c.physiques ? pluriel(c.physiques, "personne physique", "personnes physiques") : "Personnes physiques",
      actions: c.actions_physiques,
      part: base ? c.actions_physiques / base : null,
    });
  const depuis = f.evenements
    .filter((e) => ["capital_hausse", "capital_baisse", "capital_croise"].includes(e.nature) && e.date > c.cloture)
    .sort((x, y) => (x.date < y.date ? 1 : -1));
  return { cloture: c.cloture, page: c.page, total: base, lignes: L, de: a, depuis };
}
// Tous les contrôles d'un acte : ceux de chaque opération, puis ceux de l'ensemble.
export function controler(acte, f) {
  const operations = acte.contenu.operations.map((o) => relireOperation(o, acte.pages)),
    ensemble = relireAilleurs(acte.contenu, f, acte.depot),
    dettes = relireDettes(acte.contenu.dettes, f, acte.pages),
    actionnaires = relireActionnaires(acte.contenu.actionnaires, f, acte.pages),
    tous = [...operations.flat(), ...dettes, ...actionnaires, ...ensemble];
  for (const c of acte.contenu.clauses)
    if (acte.pages && c.page > acte.pages) {
      const x = non(`Une clause cite la page ${c.page}, qui n'existe pas : le PDF en a ${acte.pages}.`);
      ensemble.push(x);
      tous.push(x);
    }
  const faux = tous.filter((x) => x.etat === "non");
  // la marque des écarts montrés : accepter ceux-là n'accepte pas ceux qui viendraient après
  return {
    operations,
    dettes,
    actionnaires,
    ensemble,
    faux: faux.length,
    justes: tous.filter((x) => x.etat === "oui").length,
    marque: crypto
      .createHash("sha256")
      .update(faux.map((x) => x.texte).join("\n"))
      .digest("hex")
      .slice(0, 16),
  };
}

/* ---------- Ce que l'acte apprend ---------- */
const prixDe = (o) => o.prix ?? (o.montant && o.actions ? o.montant / o.actions : null);
export const montantDe = (o) => o.montant ?? (o.prix && o.actions ? o.prix * o.actions : null);
const enTout = (o) => {
  if (o.total) return o.total;
  const n =
    o.nominal ||
    (o.capital_avant != null && o.capital_apres != null && o.actions ? Math.abs(o.capital_apres - o.capital_avant) / o.actions : null);
  return n && o.capital_apres ? o.capital_apres / n : null;
};
// Le prix de toute la société, au prix payé dans l'acte : seulement quand quelqu'un a payé en argent, ou s'est fait racheter.
// Plusieurs opérations du même jour ne font qu'une annonce légale : le nombre d'actions se compte après la dernière (« fin »).
export function tirer(o, fin = o) {
  const n = enTout(o),
    nFin = enTout(fin),
    prix = ["souscription", "rachat"].includes(o.sens) ? prixDe(o) : null,
    avant = n && o.actions && o.sens === "rachat" ? n + o.actions : n;
  return {
    ...o,
    prix_action: prix,
    verse: montantDe(o),
    part: o.actions && avant && o.actions <= avant ? o.actions / avant : null,
    valeur: prix && nFin ? prix * nFin : null,
    ...(prix && n && o.sens === "rachat" && o.actions ? { valeur_avant: prix * (n + o.actions) } : {}),
  };
}
// Un chiffre qui ne colle pas dans l'opération, et le prix de la société n'est pas calculé.
// La hausse de capital que Veilleur supposait, et que cette opération raconte : le même capital à l'arrivée.
const hausseDe = (o, f) =>
  o.capital_apres == null
    ? null
    : f.s.entrees.find((e) => {
        const v = f.evenements.find((x) => x.annonce === e.annonce && x.detail?.apres != null);
        return v && Math.abs(v.detail.apres - o.capital_apres) < 1;
      }) || null;
const suiteDuJour = (O, i) => {
  const l = [O[i]];
  for (
    let j = i + 1;
    j < O.length &&
    O[i].date &&
    O[j].date === O[i].date &&
    PAR_SENS.get(O[i].sens).sens === 1 &&
    PAR_SENS.get(O[j].sens).sens === 1 &&
    O[j].capital_avant != null &&
    l.at(-1).capital_apres != null &&
    Math.abs(O[j].capital_avant - l.at(-1).capital_apres) <= CENTIME;
    j++
  )
    l.push(O[j]);
  return l;
};
// Des actions gratuites, créées le même jour avec des réserves, partagent la société sans rien y ajouter : le prix payé juste avant elles se multiplie par les actions d'avant.
const avantGratuites = (L) => {
  const i = L.findIndex((o, k) => k && o.sens === "incorporation" && (o.actions || !enTout(o) || enTout(o) > enTout(L[k - 1])));
  return i < 0 ? L.at(-1) : L[i - 1];
};
// L'annonce légale de cette baisse du capital, quand l'acte raconte le rachat : même capital à l'arrivée, quelques mois au plus après.
const baisseDe = (o, f, jour) =>
  o.sens !== "rachat" || o.capital_apres == null
    ? null
    : f.evenements.find(
        (e) =>
          e.nature === "capital_baisse" &&
          !e.liee &&
          Math.abs(e.detail.apres - o.capital_apres) < 1 &&
          (!jour || (e.date >= ajouterJours(jour, -AVANT) && e.date <= ajouterJours(jour, APRES))),
      ) || null;
export const appris = (acte, f = null) =>
  acte.contenu.operations.map((o, i, O) => {
    const jours = suiteDuJour(O, i),
      x = tirer(o, avantGratuites(jours)),
      sur = !jours.some((p) => relireOperation(p, acte.pages).some((c) => c.etat === "non")),
      jour = o.date || acte.depot;
    return {
      ...x,
      valeur: sur ? x.valeur : null,
      ...(sur ? {} : { valeur_avant: null }),
      hausse: f && hausseDe(jours.at(-1), f),
      baisse: f && baisseDe(o, f, jour),
      acte: acte.id,
      jour,
    };
  });
// Toutes les opérations des actes validés, la plus récente d'abord ; dans un même acte, l'ordre de l'acte.
export const lus = (f) =>
  f.actes
    .filter((a) => a.etat === "valide")
    .flatMap((a) => appris(a, f).map((o) => ({ ...o, de: a })))
    .sort((x, y) => (y.jour || "").localeCompare(x.jour || ""));
// Les dettes lues dans des comptes complets et validées, la dernière clôture d'abord, chacune avec ce que vaut sa comparaison au bilan public.
export const dettesLues = (actes, comptes) =>
  actes
    .filter((a) => a.etat === "valide" && a.contenu.dettes?.cloture)
    .map((a) => {
      const d = a.contenu.dettes,
        { b, accord, prete_accord } = comparerDettes(d, comptes);
      return { ...d, acte: a.id, valide: a.valide, public: !!b, accord, prete_accord };
    })
    .sort((x, y) => y.cloture.localeCompare(x.cloture) || String(y.valide).localeCompare(String(x.valide)));
// Le dernier prix lu dans un acte. Il remplace celui que les bilans laissaient supposer, sauf si celui-ci est plus récent et parle d'autre chose.
export function prixLu(f, l = lus(f)) {
  const p = l.filter((o) => o.valeur && o.jour);
  if (!p.length) return null;
  return !f.s.prix || p[0].jour >= f.s.prix_le || p.some((o) => o.hausse?.prix === f.s.prix) ? p[0] : null;
}
// Qui a souscrit lors de la hausse que Veilleur prenait pour l'entrée d'un investisseur, si un acte validé le nomme.
export function souscripteursLus(f, l = lus(f)) {
  const ops = l.filter((o) => o.hausse && o.hausse.date === f.s.inv_depuis),
    op = ops.find((o) => o.lignes.some((x) => x.qui === "societe")) || ops[0],
    noms = op ? op.lignes.filter((x) => x.qui === "societe").map((x) => casse(x.nom)) : [];
  return noms.length
    ? {
        op,
        noms,
        qui: noms.length > 3 ? `${noms.slice(0, 2).join(", ")} et ${noms.length - 2} autres` : enListe(noms),
        ont: noms.length > 1 ? "ont" : "a",
      }
    : null;
}
// Ce qu'un acte validé dit d'une baisse du capital remplace, partout où elle se montre, ce que Veilleur en supposait.
export const direRachat = (o) =>
  `${pluriel(o.actions, "action rachetée", "actions rachetées")}${o.prix_action ? ` à ${euros(o.prix_action)}` : ""}${o.verse ? `, soit ${montant(o.verse)}` : ""}, d'après l'acte.`;
export function eclairer(evenements, actesValides, s) {
  if (!actesValides?.length || !evenements.some((e) => e.nature === "capital_baisse" && !e.liee)) return evenements;
  const f = { s: { ...s, entrees: [] }, evenements, actes: actesValides },
    dits = new Map(
      lus(f)
        .filter((o) => o.baisse && o.actions)
        .map((o) => [o.baisse.id, direRachat(o)]),
    );
  return dits.size ? evenements.map((e) => (dits.has(e.id) ? { ...e, dit: dits.get(e.id) } : e)) : evenements;
}
export const resumerActes = (f) => {
  const l = lus(f);
  return { prix: prixLu(f, l), souscripteurs: souscripteursLus(f, l), rachats: l.filter((o) => o.baisse && o.actions) };
};
// Combien de valeurs lues par l'IA une personne a changées.
export function corrections(acte) {
  if (!acte.lu) return null;
  const memes = acte.lu.operations.length === acte.contenu.operations.length; // une opération retirée décale les autres : on ne compte plus
  let lues = 0,
    changees = 0;
  acte.lu.operations.forEach((o, i) => {
    for (const c of CHAMPS)
      if (o[c.cle] != null) {
        lues++;
        if (memes && acte.contenu.operations[i][c.cle] !== o[c.cle]) changees++;
      }
  });
  for (const c of DETTES)
    if (acte.lu.dettes?.[c.cle] != null) {
      lues++;
      if (acte.contenu.dettes?.[c.cle] !== acte.lu.dettes[c.cle]) changees++;
    }
  for (const c of ACTIONNAIRES)
    if (acte.lu.actionnaires?.[c.cle] != null) {
      lues++;
      if (acte.contenu.actionnaires?.[c.cle] !== acte.lu.actionnaires[c.cle]) changees++;
    }
  return { lues, changees: memes ? changees : null };
}
// Une opération en deux phrases, la même sur la page de l'acte, la fiche et la fiche d'appel.
const enListe = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} et ${l.at(-1)}` : l[0] || "");
// Le calcul fait avec les bilans, puis le vrai prix : l'écart se dit, dans un sens comme dans l'autre.
const comparerPrix = (calcule, vrai) => {
  const d = 1 - calcule / vrai;
  return `Calculé avec les bilans : au moins ${auMoins(calcule)}. Lu dans l'acte : ${montant(vrai)}. ${Math.abs(d) < 0.005 ? "Les deux tombent au même prix" : `Le calcul était ${part(Math.abs(d))} ${d > 0 ? "en dessous" : "au-dessus"}`}.`;
};
const TITRES = {
  souscription: "Argent entré",
  apport: "Apport",
  conversion: "Dette changée en actions",
  exercice: "Bons ou options exercés",
  incorporation: "Réserves mises au capital",
  rachat: "Actions rachetées",
  autre: "Autre opération",
};
export function direOperation(o) {
  const argent = o.verse ? montant(o.verse) : "",
    nouvelles = o.part
      ? `${part(o.part, 1)} d'actions nouvelles`
      : o.actions
        ? pluriel(o.actions, "action nouvelle", "actions nouvelles")
        : "",
    rachetees = o.part ? `${part(o.part, 1)} des actions` : o.actions ? actionsDe(o) : "";
  const passe =
      o.capital_avant != null && o.capital_apres != null ? `le capital passe de ${euros(o.capital_avant)} à ${euros(o.capital_apres)}` : "",
    sans = "l'acte ne donne pas le prix";
  const suite = {
    souscription:
      argent && nouvelles ? `${argent} payés pour ${nouvelles}` : argent ? `${argent} payés` : nouvelles ? `${nouvelles}, ${sans}` : passe,
    apport: nouvelles ? `${nouvelles} contre un apport${argent ? ` évalué à ${argent}` : ""}` : passe,
    conversion: nouvelles ? `${nouvelles}${argent ? ` à la place d'une dette de ${argent}` : ""}` : passe,
    exercice: nouvelles ? `${nouvelles}${argent ? ` pour ${argent}` : ""}` : passe,
    incorporation: passe ? `${passe}, sans argent` : nouvelles,
    rachat: argent && rachetees ? `${argent} versés pour ${rachetees}` : rachetees ? `${rachetees}, ${sans}` : passe,
    autre: passe || nouvelles,
  }[o.sens];
  const gens = o.lignes.filter((l) => l.qui !== "inconnu"),
    tout = o.actions && o.lignes.every((l) => l.actions) && somme(o.lignes.map((l) => l.actions)) === o.actions && o.lignes.length > 1;
  const noms = gens.map((l) => `${l.qui === "societe" ? casse(l.nom) : direLigne(l)}${tout ? ` (${part(l.actions / o.actions)})` : ""}`),
    liste = enListe(noms);
  return {
    titre: `${TITRES[o.sens]}${o.jour ? ` en ${moisAnnee(o.jour)}` : ""}`,
    suite,
    qui: liste ? `${PAR_SENS.get(o.sens).qui || "Qui"} : ${liste}.` : "",
    prix: !o.valeur
      ? ""
      : o.valeur_avant
        ? `${montant(o.valeur_avant)} pour toute la société avant le rachat, ${montant(o.valeur)} après`
        : `${montant(o.valeur)} pour toute la société, au prix de l'acte`,
    avant: o.valeur && !o.valeur_avant && o.hausse?.prix ? comparerPrix(o.hausse.prix, o.valeur) : "",
    calcule: o.valeur && !o.valeur_avant && o.hausse?.prix ? `calculé avec les bilans : au moins ${auMoins(o.hausse.prix)}` : "",
    note: o.preference && o.valeur ? "Ces actions donnent des droits en plus : les autres valent sans doute moins." : "",
  };
}
