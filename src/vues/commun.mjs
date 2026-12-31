// Le cadre de toutes les pages et les petites pièces communes.
import { EN_LIGNE } from "../config.mjs";
import { comptesVieux } from "../criteres.mjs";
import { nomMetier } from "../metiers.mjs";
import { direEvenement, titreFait } from "../phrases.mjs";
import { lienAnnonce } from "../sources/bodacc.mjs";
import { colonne, dateCourte, dateLongue, millions, variation } from "../outils.mjs";
import { Html, fichier, h, page } from "../web.mjs";

/* ---------- Icônes : dessinées, même trait partout ---------- */
const TRACES = {
  loupe: '<circle cx="9" cy="9" r="5.25"/><path d="m13 13 3.75 3.75"/>',
  oui: '<path d="m4.500 10.500 3.750 3.750 7.250-8.500"/>',
  non: '<path d="m6 6 8 8m0-8-8 8"/>',
  inconnu: '<path d="M6 10h8"/>',
  dehors: '<path d="M8.500 5H5v10h10v-3.500M11.500 4H16v4.500M16 4l-6.500 6.500"/>',
  ecarter: '<circle cx="10" cy="10" r="6.250"/><path d="m5.750 5.750 8.500 8.500"/>',
  plus: '<path d="M10 4.500v11M4.500 10h11"/>',
  sortir: '<path d="M10 3.500v9m-3.750-3.500L10 12.750 13.750 9M4 16.500h12"/>',
  chevron: '<path d="m6.500 8.250 3.500 3.500 3.500-3.500"/>',
  monter: '<path d="M10 15.500v-11M5.750 8.750 10 4.500l4.250 4.250"/>',
  descendre: '<path d="M10 4.500v11m4.250-4.250L10 15.500l-4.250-4.250"/>',
  lune: '<path d="M16 11.600A6.500 6.500 0 1 1 8.400 4a5.200 5.200 0 0 0 7.600 7.600z"/>',
  soleil:
    '<circle cx="10" cy="10" r="3"/><path d="M10 3v1.500M10 15.500V17M3 10h1.500M15.500 10H17M5.050 5.050l1.050 1.050M13.900 13.900l1.050 1.050M14.950 5.050 13.900 6.100M6.100 13.900l-1.050 1.050"/>',
  auto: '<circle cx="10" cy="10" r="6"/><path d="M10 4a6 6 0 0 1 0 12z" fill="currentColor"/>',
  alerte: '<path d="M10 4 3.500 15.500h13zM10 8.500v3.250M10 13.600v.1"/>',
  horloge: '<circle cx="10" cy="10" r="6.250"/><path d="M10 6.500V10l2.500 1.500"/>',
  retour: '<path d="M15.500 10h-11M8.750 5.750 4.500 10l4.250 4.250"/>',
  lien: '<path d="M8.500 11.500 11.500 8.500M9 6.500l1.800-1.800a3.200 3.200 0 0 1 4.500 4.500L13.500 11M11 13.500l-1.800 1.800a3.200 3.200 0 0 1-4.500-4.500L6.500 9"/>',
  vers: '<path d="M4.500 10h11M11.250 5.750 15.500 10l-4.250 4.250"/>',
  imprimer: '<path d="M6.500 7.500v-4h7v4M6.500 14H4V7.500h12V14h-2.500M6.500 12h7v4.500h-7z"/>',
  appel:
    '<path d="M7.200 3.800 5 4.300c-.6 5.900 4.800 11.300 10.700 10.700l.5-2.200-3-1.700-1.500 1.300c-1.700-.8-3.300-2.400-4.100-4.100l1.300-1.500z"/>',
  calendrier: '<path d="M4 5.500h12v10.500H4zM4 8.750h12M7.250 3.750v3M12.750 3.750v3"/>',
  personne: '<circle cx="10" cy="7" r="2.750"/><path d="M4.500 16c.6-3 2.700-4.500 5.500-4.500s4.900 1.500 5.500 4.500"/>',
  revenir: '<path d="M4.250 8.250h8a3.750 3.750 0 0 1 0 7.500H8M7.250 5.250l-3 3 3 3"/>',
};
export const icone = (nom, classe = "") =>
  new Html(`<svg class="icone ${classe}" viewBox="0 0 20 20" aria-hidden="true" focusable="false">${TRACES[nom]}</svg>`);
// La fenêtre : allumée quand quelque chose s'est passé, éteinte quand Veilleur regarde encore sans rien dire.
export const fenetre = (allumee = false, texte = "") =>
  h`<span class="fenetre${allumee ? " allumee" : ""}"${texte ? new Html(` title="${texte}"`) : new Html(' aria-hidden="true"')}>${texte ? h`<span class="sr">${texte}</span>` : ""}</span>`;
export const neuf = h`<span class="neuf" title="Depuis votre dernière visite">Nouveau</span>`;
export const marque = h`<span class="marque-mot" aria-hidden="true">Ve<i>ı</i>lleur</span>`;

export const champJeton = (ctx) => h`<input type="hidden" name="jeton" value="${ctx.jeton || ""}">`;
export const champRetour = (ctx, ancre = "") => h`<input type="hidden" name="retour" value="${ici(ctx) + ancre}">`;
// L'adresse de la page, sans le message d'une action précédente.
export const ici = (ctx) => {
  const p = new URLSearchParams(ctx.url.search);
  for (const k of ["ok", "erreur", "sur"]) p.delete(k);
  const t = p.toString();
  return ctx.url.pathname + (t ? `?${t}` : "");
};

// Ce qui demande un compte y mène, et l'on revient où l'on était, le geste fait.
export const lienCompte = (ctx, plus = {}) => `${ctx.compte}?${new URLSearchParams({ suite: ici(ctx), ...plus })}`;
export const direCompte = (ctx) => (ctx.compte === "/premier-compte" ? "Créer un compte" : "Se connecter");
export const pourGarder = (ctx, titre, texte) =>
  h`<div class="creux"><h3>${titre}</h3><p>${texte}</p><a class="bouton pas-imprime" href="${lienCompte(ctx)}">${direCompte(ctx)}</a></div>`;

const MESSAGES = {
  suivie: "Société suivie. Ses mouvements arriveront chaque matin.",
  statut: "Étape enregistrée.",
  ecartee: "Société écartée.",
  retiree: "Société retirée de votre suivi.",
  annulee: "C'est annulé.",
  prevu: "Prochaine étape enregistrée.",
  note: "Note ajoutée.",
  noteoff: "Note supprimée.",
  criteres: "Critères enregistrés. La page du matin en tient déjà compte.",
  ajoutee: "Société ajoutée. Son passé a été relu.",
  incomplete: "Société ajoutée. Une source n'a pas répondu : la prochaine nuit lira ce qui manque.",
  liee: "Société liée. Ses mouvements apparaîtront sur cette fiche.",
  deliee: "Lien retiré.",
  controle: "Vérification enregistrée.",
  mdp: "Mot de passe changé. Les autres appareils sont déconnectés.",
  membre: "Accès retiré.",
  suspendu: "Espace suspendu. Personne ne peut plus y entrer.",
  rouvert: "Espace rouvert.",
  dossier: "Dossier enregistré.",
  espace: "Espace créé.",
  lecture: "La lecture est lancée. Elle dure de vingt secondes à quelques minutes.",
  occupe: "Une lecture est déjà en cours.",
  nom: "Nom enregistré.",
  extension: "Compteur public enregistré. Il sera relevé chaque nuit.",
  bienvenue: "Bienvenue. Vos critères de départ sont en place, vous pouvez les ajuster.",
  acte: "PDF déposé.",
  acte_deja: "Ce document est déjà là.",
  acte_ok: "Enregistré, calculs refaits.",
  acte_noms: "Enregistré. Veilleur ne garde aucun nom de personne : il a gardé leur nombre.",
  acte_valide: "C'est validé. Les chiffres sont sur la fiche, aucun PDF n'est gardé.",
  acte_rouvert: "Tableau rouvert. Il quitte la fiche tant que vous ne l'avez pas validé de nouveau.",
  acte_efface: "Document effacé.",
};
const ERREURS = {
  acte_sans_pdf: "Choisissez un PDF.",
  acte_pas_pdf: "Ce fichier n'est pas un PDF.",
  acte_coupe: "Ce PDF est incomplet, son téléchargement s'est sans doute arrêté en route. Téléchargez-le de nouveau.",
  acte_lourd: "Ce PDF est trop lourd.",
  acte_plein: "Trop de PDF attendent d'être relus. Validez ou effacez les plus anciens.",
  acte_vide: "Remplissez au moins une ligne avant de valider.",
  acte_rempli: "Ce tableau contient déjà des chiffres. Effacez ce document, puis déposez-le sous le bon nom.",
  acte_ecart: "Un calcul ne tombe pas juste. Corrigez le tableau, ou cochez la case qui dit que l'écart est normal.",
  acte_lecture: "L'IA lit encore ce document. Attendez qu'elle ait fini.",
  acte_en_cours: "L'IA lit déjà ce document.",
  acte_valide: "Ce document est déjà validé. Rouvrez le tableau pour le corriger.",
  acte_eteinte: "La lecture par l'IA est éteinte.",
  acte_protege: "Ce PDF est protégé : l'IA ne peut pas l'ouvrir.",
  acte_long: "Ce PDF est trop long pour l'IA.",
  acte_plafond: "Les lectures du mois sont toutes faites. Le compte repart le 1er.",
  inconnue: "Aucune société trouvée avec ce numéro.",
  personne: "Ce numéro est celui d'une entreprise individuelle. Veilleur ne suit que des sociétés, jamais une personne.",
  source: "Le registre ne répond pas pour le moment. Réessayez dans une minute.",
  mdp: "Le mot de passe actuel ne correspond pas.",
  faible: "Le nouveau mot de passe doit faire au moins 12 caractères et ne pas être trop simple.",
  vide: "Il manque du texte.",
  courriel: "Cette adresse n'est pas valable, ou elle a déjà un compte.",
  extension: "Cette extension n'existe pas.",
  dernier: "Il faut garder au moins une personne responsable.",
  motif: "Choisissez un motif pour écarter cette société.",
};
function annonce(ctx) {
  const ok = ctx.message?.texte || MESSAGES[ctx.url.searchParams.get("ok")],
    non = ERREURS[ctx.url.searchParams.get("erreur")];
  const annuler = ctx.message?.annuler
    ? h`<form method="post" action="/societe/${ctx.message.annuler}/suivre">${champJeton(ctx)}${champRetour(ctx)}<button class="lien-bouton" name="annuler" value="1">Annuler</button></form>`
    : "";
  return ok
    ? h`<div class="annonce annonce-ok" role="status">${icone("oui")}<p>${ok}</p>${annuler}</div>`
    : non
      ? h`<div class="annonce annonce-non" role="alert">${icone("alerte")}<p>${non}</p></div>`
      : "";
}

const THEMES = [
  ["auto", "Comme l'appareil", "auto"],
  ["clair", "Clair", "soleil"],
  ["sombre", "Sombre", "lune"],
];
const choixTheme = (ctx) =>
  h`<form class="theme" method="post" action="/theme">${champJeton(ctx)}${champRetour(ctx)}<fieldset><legend>Affichage</legend>${THEMES.map(([cle, nom, ic]) => h`<button name="theme" value="${cle}" aria-pressed="${ctx.theme === cle ? "true" : "false"}">${icone(ic)}${nom}</button>`)}</fieldset></form>`;

const NAV = [
  ["matin", "/matin", "Ce matin"],
  ["lundi", "/lundi", "Lundi"],
  ["societes", "/societes", "Sociétés"],
  ["criteres", "/criteres", "Critères"],
  ["nuits", "/nuits", "Nuits"],
];
function barre(ctx, actif) {
  const { u } = ctx;
  return h`<header class="barre"><div class="barre-dedans">
    <a class="marque" href="/matin" aria-label="Veilleur, page du matin">${marque}</a>
    <nav class="nav" aria-label="Principale">${NAV.map(([cle, lien, nom]) => h`<a href="${lien}"${actif === cle ? h` aria-current="page">${nom}<i class="souligne"></i>` : h`>${nom}`}</a>`)}</nav>
    <form class="recherche" role="search" action="/societes">${icone("loupe")}<input type="search" name="q" value="${actif === "societes" ? ctx.url.searchParams.get("q") || "" : ""}" placeholder="Nom ou SIREN" aria-label="Chercher une société" autocomplete="off" maxlength="80"><kbd aria-hidden="true">/</kbd></form>
    ${
      u.visiteur
        ? h`<details class="menu"><summary aria-label="Compte et affichage"><span class="initiales" aria-hidden="true">${icone("personne")}</span></summary>
      <div class="menu-boite"><p class="menu-qui"><strong>Vous visitez sans compte</strong><span>Il n'en faut un que pour garder : suivre une société, l'écarter, la noter.</span></p>
        <a href="${lienCompte(ctx)}">${direCompte(ctx)}</a><a href="/sources">Sources et limites</a>
        ${choixTheme(ctx)}</div></details>`
        : h`<details class="menu"><summary aria-label="Votre compte"><span class="initiales" aria-hidden="true">${u.nom
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((m) => m[0])
            .join("")
            .toUpperCase()}</span></summary>
      <div class="menu-boite"><p class="menu-qui"><strong>${u.nom}</strong><span>${u.espace_nom}</span></p>
        <a href="/equipe">Équipe et compte</a><a href="/liste">Coller votre liste</a><a href="/mot">Mot du matin</a>${u.editeur ? h`<a href="/admin">Clients</a>` : ""}<a href="/sources">Sources et limites</a>
        ${choixTheme(ctx)}
        <form method="post" action="/deconnexion">${champJeton(ctx)}<button class="menu-bouton">Se déconnecter</button></form></div></details>`
    }
  </div></header>`;
}
// Les espaces insécables du français, dans les textes seulement (jamais dans une zone de saisie) : ponctuation, milliers, dates, unités.
const MOIS =
    "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre|janv\\.|févr\\.|avr\\.|juil\\.|sept\\.|oct\\.|nov\\.|déc\\.",
  DATE = new RegExp(`(\\d|1er) (${MOIS})( (?=\\d{4}))?`, "g");
const lier = (x) =>
  x
    .replace(/ ([:;?!»%€])/g, "\u00a0$1")
    .replace(/« /g, "«\u00a0")
    .replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u202f")
    .replace(/(\d) (?=M€|Md€|k€)/g, "$1\u00a0")
    .replace(DATE, (_, j, m, a) => `${j}\u00a0${m}${a ? "\u00a0" : ""}`);
const typo = (t) =>
  t
    .split(/(<textarea[\s\S]*?<\/textarea>)/)
    .map((m, i) => (i % 2 ? m : m.replace(/>[^<]+</g, lier)))
    .join("");

export function gabarit(
  ctx,
  { titre, actif = "", corps, classe = "", avant = "", statut = 200, public: publique = false, modeles = "", vivante = false },
) {
  const html = h`<!doctype html>
<html lang="fr" data-theme="${ctx.theme || "auto"}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${titre} · Veilleur</title>
<meta name="theme-color" content="#10141d">${publique && EN_LIGNE ? "" : new Html('<meta name="robots" content="noindex">')}
<link rel="icon" href="${fichier("icone.svg")}" type="image/svg+xml"><link rel="preload" href="${fichier("hanken.woff2")}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${fichier("style.css")}"><noscript><link rel="stylesheet" href="${fichier("sans-js.css")}"></noscript><script src="${fichier("veilleur.js")}" defer blocking="render"></script></head>
<body class="${classe}"><a class="saut" href="#contenu">Aller au contenu</a>
${ctx.u ? barre(ctx, actif) : ""}${avant}<main id="contenu" tabindex="-1"${vivante ? new Html(" data-vivante") : ""}>${annonce(ctx)}${corps}</main>
${ctx.u ? h`<footer class="pied"><p>Sources : BODACC, registre national des entreprises, comptes déposés à l'INPI, et cinq autres sources publiques. <a href="/sources">Ce que Veilleur voit, et ce qu'il ne voit pas</a></p></footer>` : ""}${modeles}
</body></html>`;
  return page(typo(html.t), statut);
}
export const morceau = (html) => page(typo(h`<div>${html}</div>`.t)); // un bout de page, renvoyé seul après un clic

/* ---------- Où se trouvent les PDF ---------- */
const dehors = (url, texte) => h`<a href="${url}" target="_blank" rel="noopener noreferrer">${texte}</a>`;
export const pagePappers = (s) =>
  `https://www.pappers.fr/entreprise/${
    (s.nom || "")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "societe"
  }-${s.siren}`;
export const pageInpi = (s) => `https://data.inpi.fr/entreprises/${s.siren}`;
export const ouTrouver = (s) =>
  h`sur ${dehors(pagePappers(s), "Pappers")}, gratuit et sans compte, ou sur ${dehors(pageInpi(s), "data.inpi.fr")}, gratuit avec un compte. Les plus récents ne sont parfois que chez ${dehors("https://www.infogreffe.fr", "Infogreffe")}, qui les vend quelques euros`;

/* ---------- Pièces communes ---------- */
export const metierNom = nomMetier;
// « Président de SAS » : le registre écrit la fonction en toutes lettres, sauf quand il ne la connaît pas.
export const fonction = (o) =>
  !o.qualite || o.qualite === "Autre"
    ? "fonction non précisée"
    : o.qualite.toLowerCase().replace(/\b(sas|sasu|sarl|sa|snc)\b/g, (x) => x.toUpperCase());
export const lieu = (s) =>
  [metierNom(s), s.ville, s.groupe_ca ? `groupe à ${millions(s.groupe_ca)} de CA en ${s.groupe_le.slice(0, 4)}` : ""]
    .filter(Boolean)
    .join(", ");
export const preuve = (id, texte = "annonce") =>
  h`<a class="preuve" href="${lienAnnonce(id)}" target="_blank" rel="noopener noreferrer">${texte}${icone("dehors")}<span class="sr">(nouvel onglet)</span></a>`;
export const quand = (j, aujourdhui) => h`<time datetime="${j}" title="${dateLongue(j)}">${dateCourte(j, aujourdhui)}</time>`;
export const vide = (t) => h`<span class="vide">${t || "non publié"}</span>`;
// Pourquoi un montant manque : gardé confidentiel par la société, ou illisible dans le fichier public.
export const manque = (s) => (s.masque === 2 || s.masque === 0 ? "non publié" : "confidentiel");
export const an = (c) => (c ? c.slice(0, 4) : "");
// Le haut d'une colonne de comptes : l'exercice, et sa durée quand ce n'est pas une année.
export const enTete = (e) =>
  h`${colonne(e.cloture)}${e.mois ? h`<span class="meta">${e.mois} mois${e.mois > 12 ? "\u00a0?" : ""}</span>` : ""}`;

// Les mêmes chiffres en une ligne : « CA 28,4 M€ (+30 %), EBE 15,4 M€, comptes 2024 ».
export const enUneLigne = (s) =>
  [
    s.ca != null ? `CA ${millions(s.ca)}${s.croissance != null ? ` (${variation(s.croissance)})` : ""}` : "",
    s.ebe != null ? `EBE ${millions(s.ebe)}` : s.ebit != null ? `EBIT ${millions(s.ebit)}` : "",
    s.ca == null && s.rn != null ? `résultat net ${millions(s.rn)}` : "",
  ]
    .filter(Boolean)
    .join(", ") + (s.cloture && (s.ca != null || s.rn != null) ? `, comptes ${an(s.cloture)}${s.mois ? ` sur ${s.mois} mois` : ""}` : "") ||
  "comptes non publiés";

export function fait(e, aujourdhui, { suite = true } = {}) {
  const d = direEvenement(e);
  return h`<li class="fait${e.poids === 3 ? " fait-fort" : ""}">${quand(e.date, aujourdhui)}<div><p><strong>${titreFait(e)}.</strong> ${suite && d.suite ? h`${d.suite} ` : ""}${e.annonce ? preuve(e.annonce) : ""}</p></div></li>`;
}
// Trois chiffres, toujours les mêmes et dans le même ordre, avec l'année des comptes.
export function chiffres(s, aujourdhui) {
  const vieux = aujourdhui && comptesVieux(s, aujourdhui),
    gain =
      s.ebe != null
        ? ["EBE", s.ebe]
        : s.ebit != null
          ? ["EBIT", s.ebit]
          : s.ca == null && s.rn != null
            ? ["Résultat net", s.rn]
            : ["EBE", null];
  return h`<dl class="chiffres${vieux ? " chiffres-vieux" : ""}">
    <div><dt>CA${s.ca != null ? ` ${an(s.cloture)}${s.mois ? `, ${s.mois} mois` : ""}` : ""}</dt><dd>${s.ca != null ? millions(s.ca) : vide(manque(s))}</dd></div>
    <div><dt>Croissance</dt><dd>${s.croissance != null ? variation(s.croissance) : s.ca != null && (s.mois || s.mois_avant || (Array.isArray(s.cloche) && s.cloche.some((c) => c.code === "perimetre"))) ? "n.s." : vide("inconnue")}</dd></div>
    <div><dt>${gain[0]}</dt><dd>${gain[1] != null ? millions(gain[1]) : vide(s.ca != null ? "inconnu" : manque(s))}</dd></div></dl>`;
}

const ETATS = { oui: ["oui", "rempli"], non: ["non", "non rempli"], inconnu: ["inconnu", "inconnu"] };
export const listeCriteres = (x) =>
  h`<ul class="criteres">${x.details.map((d) => h`<li class="critere critere-${d.etat}">${icone(ETATS[d.etat][0])}<span>${d.nom}<span class="sr"> : ${ETATS[d.etat][1]}</span></span><span class="critere-valeur">${d.valeur || "donnée absente"}</span></li>`)}</ul>`;
const survol = (x) => x.details.map((d) => `${d.nom} : ${ETATS[d.etat][1]}`).join("\n");
export const compteCriteres = (x) =>
  x?.total
    ? h`<span class="compte-criteres${x.manque ? "" : " compte-plein"}" title="${survol(x)}">${x.manque ? "" : icone("oui")}${x.oui} critère${x.oui > 1 ? "s" : ""} sur ${x.total}</span>`
    : "";
export const compteCourt = (x) =>
  x?.total
    ? h`<span class="compte-criteres${x.manque ? "" : " compte-plein"}" title="${survol(x)}">${x.manque ? "" : icone("oui")}${x.oui} sur ${x.total}</span>`
    : "";
