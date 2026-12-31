// Suivre, avancer, prévoir, écarter. De vrais formulaires et de vraies pages : tout marche sans JavaScript.
// Quand il y en a, « Écarter » et « Prévoir » s'ouvrent sur place, à partir du modèle posé une fois en bas de page.
import { direCondition, direEcart, direRetour } from "../phrases.mjs";
import { ETAPES, MOTIFS, NOM_ETAPE, PROVENANCES } from "../suivi.mjs";
import { ajouterJours, dateCourte, dateLongue, de as deNom } from "../outils.mjs";
import { Html, h } from "../web.mjs";
import { champJeton, champRetour, fenetre, gabarit, ici, icone, lienCompte } from "./commun.mjs";

const CHOIX = ETAPES.filter(([cle]) => cle !== "ecartee"),
  coche = (v) => (v ? new Html(" selected") : "");
const vers = (ctx, s, quoi) => `/societe/${s.siren}/${quoi}?retour=${encodeURIComponent(ici(ctx))}`;

export function actions(ctx, s, suivi, { retour = null, court = false } = {}) {
  if (ctx.u?.visiteur)
    return h`<div class="actions"><a class="bouton petit suivre" href="${lienCompte(ctx, { suivre: s.siren })}">${fenetre()}Suivre<span class="sr"> ${s.nom}</span></a></div>`;
  const etat = !suivi ? "libre" : suivi.statut !== "ecartee" ? "suivie" : retour ? "revenue" : "ecartee",
    nom = h`<span class="sr"> ${s.nom}</span>`;
  const form = (corps, classe = "") =>
    h`<form${classe ? new Html(` class="${classe}"`) : ""} method="post" action="/societe/${s.siren}/suivre" data-direct>${champJeton(ctx)}${champRetour(ctx)}${court ? new Html('<input type="hidden" name="court" value="1">') : ""}${corps}</form>`;
  const ecarter = (texte = "Écarter") =>
    h`<a class="bouton petit discret" href="${vers(ctx, s, "ecarter")}" data-panneau="ecarter">${texte}${nom}</a>`;
  // la prochaine étape s'écrit sur le bouton lui-même : appuyer dessus la change
  const prevu =
    suivi?.suite || suivi?.echeance
      ? `${suivi.suite || "À revoir"}${suivi.echeance ? `, ${dateCourte(suivi.echeance, ctx.aujourdhui)}` : ""}`
      : "";
  const prevoir = h`<a class="bouton petit discret${prevu ? " prevu" : ""}" href="${vers(ctx, s, "prevoir")}" data-panneau="prevoir" data-valeurs="${JSON.stringify({ suite: suivi?.suite || "", echeance: suivi?.echeance || "", qui: suivi?.qui || "", provenance: suivi?.source || "veilleur" })}">${prevu ? h`${icone("calendrier")}${prevu}` : "Prévoir"}${nom}</a>`;
  return h`<div class="actions" data-actions="${s.siren}" data-etat="${etat}" data-nom="${s.nom}">${
    etat === "libre"
      ? h`${form(h`<button class="bouton petit suivre" name="etape" value="a_regarder">${fenetre()}Suivre${nom}</button>`)}${ecarter()}`
      : etat === "suivie"
        ? h`${form(h`<span class="choix-etape">${fenetre(true)}<label class="sr" for="st-${s.siren}">Étape ${deNom(s.nom)}</label><select id="st-${s.siren}" name="etape" data-envoi>${CHOIX.map(([cle, titre]) => h`<option value="${cle}"${coche(suivi.statut === cle)}>${titre}</option>`)}<option value="retirer">Ne plus suivre</option></select></span><button class="bouton petit sans-js">Enregistrer</button>`)}${court ? "" : prevoir}${ecarter()}`
        : h`${etat === "revenue" ? "" : h`<p class="actions-dit"><strong>${direEcart(suivi)}.</strong> ${direCondition(suivi)}</p>`}${form(h`<button class="bouton petit suivre" name="etape" value="a_regarder">${fenetre()}Reprendre${nom}</button>`)}${ecarter(etat === "revenue" ? "Écarter à nouveau" : "Changer le motif")}${etat === "revenue" ? "" : form(h`<button class="bouton petit discret" name="annuler" value="1">Annuler${nom}</button>`)}`
  }</div>`;
}

const RACCOURCIS = [
  [7, "1 semaine"],
  [30, "1 mois"],
  [90, "3 mois"],
  [365, "1 an"],
];
const SUITES = [
  "Appeler",
  "Relancer",
  "Écrire",
  "Rencontrer",
  "Envoyer le NDA",
  "Demander le teaser",
  "Lire l'IM",
  "Lire les statuts sur l'INPI",
  "Envoyer une LOI",
  "Revoir quand les comptes paraissent",
];
// Le bouton caché et inactif en tête : sans lui, la touche Entrée choisirait le premier motif de la liste.
function formEcarter(ctx, siren, retour, suivi) {
  return h`<form class="panneau-corps" method="post" action="/societe/${siren}/suivre" data-direct><button hidden disabled></button>${champJeton(ctx)}<input type="hidden" name="retour" value="${retour}">
    <fieldset><legend>Pourquoi l'écarter ?</legend><p>Veilleur continue de la lire. Le motif décide de ce qui la fera revenir.</p>
      <div class="motifs">${MOTIFS.map((m) => h`<button name="motif" value="${m.cle}"${suivi?.motif === m.cle ? new Html(' aria-pressed="true"') : ""}><strong>${m.nom}</strong><span>${m.revient ? h`Revient ${m.revient}` : "Ne revient jamais"}</span></button>`)}</div></fieldset>
    <details class="replie"><summary><span>Préciser</span>${icone("chevron")}</summary><div class="champs-courts">
      <div class="champ"><label for="p-ecartee">Écartée depuis le</label><input id="p-ecartee" type="date" name="ecartee" max="${ctx.aujourdhui}" min="2010-01-01"><p>Si c'était il y a longtemps, Veilleur dit tout de suite si elle a une raison de revenir.</p></div>
      <div class="champ"><label for="p-retour">La revoir le</label><input id="p-retour" type="date" name="quand" min="${ctx.aujourdhui}"></div>
      <div class="champ"><label for="p-precision">En quelques mots</label><input id="p-precision" name="precision" maxlength="160" autocomplete="off"></div></div></details></form>`;
}
function formPrevoir(ctx, siren, retour, suivi, membres) {
  return h`<form class="panneau-corps" method="post" action="/societe/${siren}/prevoir" data-direct>${champJeton(ctx)}<input type="hidden" name="retour" value="${retour}">
    <div class="champ"><label for="p-suite">Prochaine étape</label><input id="p-suite" name="suite" list="p-suites" maxlength="140" value="${suivi?.suite || ""}" placeholder="Appeler, relancer, lire l'IM" autocomplete="off"><datalist id="p-suites">${SUITES.map((t) => h`<option value="${t}">`)}</datalist></div>
    <div class="champ"><label for="p-echeance">Pour le</label><input id="p-echeance" type="date" name="echeance" value="${suivi?.echeance || ""}"><div class="raccourcis avec-js">${RACCOURCIS.map(([j, t]) => h`<button type="button" class="bouton petit" data-date="${ajouterJours(ctx.aujourdhui, j)}">${t}</button>`)}</div></div>
    <div class="champ"><label for="p-qui">Qui s'en occupe</label><select id="p-qui" name="qui"><option value="">Personne</option>${[...membres].map(([id, nom]) => h`<option value="${id}"${coche(suivi?.qui === id)}>${nom}</option>`)}</select></div>
    <div class="champ"><label for="p-provenance">D'où elle vient</label><select id="p-provenance" name="provenance">${PROVENANCES.map(([cle, nom]) => h`<option value="${cle}"${coche((suivi?.source || "veilleur") === cle)}>${nom}</option>`)}</select></div>
    <button class="bouton plein">Enregistrer</button></form>`;
}
// Posés une fois par page, vides de tout nom : veilleur.js les remplit avec la société dont on a pressé le bouton.
export const modelesSuivi = (ctx, membres) =>
  ctx.u?.visiteur
    ? ""
    : h`<template id="m-ecarter">${formEcarter(ctx, "", ici(ctx), null)}</template><template id="m-prevoir">${formPrevoir(ctx, "", ici(ctx), null, membres)}</template>`;

export const pageEcarter = (ctx, s, suivi, retour) =>
  gabarit(ctx, {
    titre: `Écarter ${s.nom}`,
    actif: "societes",
    classe: "p-etroit",
    corps: h`<p class="retour"><a href="${retour}">${icone("retour")}Revenir</a></p><header class="page-tete"><h1>Écarter ${s.nom}</h1></header>${formEcarter(ctx, s.siren, retour, suivi)}`,
  });
export const pagePrevoir = (ctx, s, suivi, retour, membres) =>
  gabarit(ctx, {
    titre: `Prévoir, ${s.nom}`,
    actif: "lundi",
    classe: "p-etroit",
    corps: h`<p class="retour"><a href="${retour}">${icone("retour")}Revenir</a></p><header class="page-tete"><h1>${s.nom}</h1><p>${NOM_ETAPE[suivi.statut]}, suivie depuis le ${dateLongue(suivi.depuis)}.</p></header>${formPrevoir(ctx, s.siren, retour, suivi, membres)}`,
  });

// « Elle fait maintenant 3,2 M€ d'EBE. Écartée en mars 2025 : trop petite, à 0,6 M€ en 2023. »
export const phraseRetour = (g, lien = "") => {
  const d = direRetour(g.suivi, g.retour);
  return h`<p><strong>${d.titre}.</strong> ${d.suite} ${lien}</p>`;
};
